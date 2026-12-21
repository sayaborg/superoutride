import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brokenLinks } from './links.js';

/**
 * The links check: the [links rule](links.ts) over the repository's Markdown (tracked, and untracked but not ignored).
 * Each broken link is printed on one line, `file:line: target: reason`; the command exits 1 if there is one.
 */
const USAGE = 'Usage: npm run check:links';
const root = fileURLToPath(new URL('../..', import.meta.url));

if (process.argv.length !== 2) {
  console.error(USAGE);
  process.exit(2);
}

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z', '*.md'], {
  cwd: root,
  encoding: 'utf8',
})
  .split('\0')
  .filter((file) => file && existsSync(path.join(root, file)));
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const broken = brokenLinks(
  new Map(files.map((file) => [file, read(file)])),
  (file) => {
    const absolute = path.join(root, file);
    return existsSync(absolute) ? (statSync(absolute).isDirectory() ? 'directory' : 'file') : null;
  },
  read,
);
for (const line of broken) console.log(line);
if (broken.length > 0) process.exitCode = 1;
