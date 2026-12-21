import GithubSlugger from 'github-slugger';
import { Lexer, type Token, type Tokens } from 'marked';
import path from 'node:path';

/**
 * The links rule: every relative link in a Markdown document (an inline link or image, or a link definition) names a
 * file or directory that exists inside the repository, and a fragment on a link to a Markdown document names one of
 * its headings by GitHub's anchor. The documents are read by a CommonMark and GitHub Flavored Markdown reader, so code
 * holds no links, a destination may hold balanced parentheses or angle brackets, and a query is no part of the path.
 * Links with a scheme (`https:`, `mailto:`) are not checked, nor fragments on files other than Markdown.
 */

/** What a repository path names: a file, a directory, or nothing. */
export type Entry = 'file' | 'directory' | null;

/** A link where it is written: its document, 1-based line and destination. */
interface Link {
  readonly line: number;
  readonly target: string;
}

/** Every token within a token: inline tokens, list items and table cells. */
function children(token: Token): Token[] {
  switch (token.type) {
    case 'list':
      return (token as Tokens.List).items;
    case 'table': {
      const table = token as Tokens.Table;
      return [...table.header, ...table.rows.flat()].flatMap((cell) => cell.tokens);
    }
    default:
      return 'tokens' in token && Array.isArray(token.tokens) ? token.tokens : [];
  }
}

/** A document's link definitions' and inline links' destinations, each at the line where it is written. */
function links(text: string): Link[] {
  const found: Link[] = [];
  const lineAt = (offset: number) => text.slice(0, offset).split('\n').length;
  let blockStart = 0;
  for (const block of Lexer.lex(text)) {
    let cursor = blockStart;
    const visit = (token: Token) => {
      const inline = (token.type === 'link' || token.type === 'image') && token.raw.includes('](');
      if (token.type === 'def' || inline) {
        const at = text.indexOf(token.raw, cursor);
        if (at >= 0) cursor = at + token.raw.length;
        found.push({ line: lineAt(at >= 0 ? at : blockStart), target: (token as Tokens.Def | Tokens.Link).href });
      }
      children(token).forEach(visit);
    };
    visit(block);
    blockStart += block.raw.length;
  }
  return found;
}

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

/** Text with its character references (`&amp;`, `&#39;`, `&#x2014;`) as the characters they name. */
function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#x([0-9a-f]+)|#([0-9]+)|([a-z]+));/gi,
    (entity, hex?: string, decimal?: string, name?: string) =>
      hex
        ? String.fromCodePoint(Number.parseInt(hex, 16))
        : decimal
          ? String.fromCodePoint(Number.parseInt(decimal, 10))
          : (ENTITIES[name!.toLowerCase()] ?? entity),
  );
}

/** A heading's text as GitHub's page shows it: the text of its inline tokens, code included and tags left out. */
function shownText(tokens: readonly Token[]): string {
  return tokens
    .map((token) => {
      if (token.type === 'html') return '';
      const inner = children(token);
      if (inner.length > 0) return shownText(inner);
      return decodeEntities('text' in token ? String(token.text) : '');
    })
    .join('');
}

/** A document's heading anchors, a repeated one numbered from its second occurrence as GitHub numbers it. */
function anchors(text: string): Set<string> {
  const slugger = new GithubSlugger();
  const found = new Set<string>();
  const visit = (token: Token) => {
    if (token.type === 'heading') found.add(slugger.slug(shownText((token as Tokens.Heading).tokens)));
    else children(token).forEach(visit);
  };
  Lexer.lex(text).forEach(visit);
  return found;
}

/**
 * The broken links of the documents, each `file:line: target: reason`. Paths are the repository's, `/`-separated;
 * `entry` says what a path names and `read` gives a Markdown file's text where `documents` does not hold it.
 */
export function brokenLinks(
  documents: ReadonlyMap<string, string>,
  entry: (file: string) => Entry,
  read: (file: string) => string,
): string[] {
  const anchorsOf = new Map<string, Set<string>>();
  const broken: string[] = [];
  for (const [file, text] of documents) {
    for (const { line, target } of links(text)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
      const report = (reason: string) => broken.push(`${file}:${line}: ${target}: ${reason}`);
      const hash = target.indexOf('#');
      const beforeFragment = hash < 0 ? target : target.slice(0, hash);
      const pathPart = beforeFragment.split('?')[0]!;
      let resolved: string;
      try {
        const decoded = decodeURI(pathPart);
        resolved = path.posix.normalize(
          decoded.startsWith('/')
            ? decoded.slice(1) || '.'
            : decoded === ''
              ? file
              : path.posix.join(path.posix.dirname(file), decoded),
        );
      } catch {
        report('malformed path');
        continue;
      }
      if (resolved === '..' || resolved.startsWith('../')) {
        report('outside the repository');
        continue;
      }
      const kind = entry(resolved.replace(/\/$/, '') || '.');
      if (kind === null) {
        report('no such file');
        continue;
      }
      if (hash < 0 || kind !== 'file' || !resolved.endsWith('.md')) continue;
      let anchor: string;
      try {
        anchor = decodeURIComponent(target.slice(hash + 1));
      } catch {
        report('malformed fragment');
        continue;
      }
      let known = anchorsOf.get(resolved);
      if (!known) anchorsOf.set(resolved, (known = anchors(documents.get(resolved) ?? read(resolved))));
      if (!known.has(anchor)) report(`no heading #${anchor} in ${resolved}`);
    }
  }
  return broken;
}
