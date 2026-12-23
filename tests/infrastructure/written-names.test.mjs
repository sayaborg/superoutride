import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

/** What the documents and the code's comments name is there: a file and a command by its name, a version nowhere. */
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
  encoding: 'utf8',
  maxBuffer: 1 << 28,
})
  .split('\0')
  .filter((file) => file && existsSync(file));
const code = files.filter((file) => /\.(ts|mjs)$/.test(file));
const COMMENT = /\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm;
const written = files
  .filter((file) => /^(docs|src|tests|tools)\/.*\.(md|ts|mjs)$|^[^/]+\.md$/.test(file))
  .map((file) => {
    const text = readFileSync(file, 'utf8');
    return { file, text: file.endsWith('.md') ? text : (text.match(COMMENT) ?? []).join('\n') };
  });
const found = (pattern) =>
  written.flatMap(({ file, text }) => [...text.matchAll(pattern)].map((match) => ({ file, name: match[1] })));

test('a source file named in a document or a comment is in the repository', () => {
  const named = found(/`((?:[\w-]+\/)*[\w.-]+\.(?:ts|mjs))`/g);
  assert.ok(named.length > 0);
  assert.deepEqual(
    named.filter(({ name }) => !code.some((file) => file === name || file.endsWith(`/${name}`))),
    [],
  );
});

test('a command named in a document or a comment is a script of the package, and the guide lists every script', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
  const named = found(/npm run ([\w:-]+)/g);
  assert.ok(named.length > 0);
  assert.deepEqual(
    named.filter(({ name }) => !(name in scripts)),
    [],
  );
  const guide = readFileSync('docs/guide/development.md', 'utf8');
  const listed = guide.slice(guide.indexOf('\n## Commands'), guide.indexOf('\n### Driving scenarios'));
  assert.deepEqual(
    Object.keys(scripts).filter((name) => !new RegExp(`\`npm (run )?${name}[ \`]`).test(listed)),
    [],
  );
});

test("a format's or a conversion's version is its constant's alone", () => {
  assert.deepEqual(
    [
      ...found(/(superoutride\.[\w-]+["'`]?,?\s+(?:\*\s+)?version:? \d+)/g),
      ...found(/\/\/ (Version \d+)/g),
      ...found(/((?:conversion's|course format|listing)\s+version \d+)/g),
    ],
    [],
  );
});
