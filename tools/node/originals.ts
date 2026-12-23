import { readdir, readFile } from 'node:fs/promises';
import type { ContentStore } from '../authoring/content-store.js';

/**
 * Local originals ([Development](../../docs/guide/development.md#local-originals)): assets converted from an original's
 * ROMs, each under `reference-media/originals/` at the path of the published file it replaces in a local build. Git
 * ignores the directory, so they never reach Git, a PR or Pages.
 */
export const ORIGINALS_ROOT = new URL('../../reference-media/originals/', import.meta.url);
/** The environment variable `npm run build:originals` sets for the build's steps. */
export const ORIGINALS_VARIABLE = 'SUPEROUTRIDE_ORIGINALS';
/** The file a build that used the originals writes beside its delivery, listing them; DEV reads it. */
export const ORIGINALS_INDEX = 'originals.json';

/** Whether this build uses the originals: asked for by `ORIGINALS_VARIABLE`, refused in CI. */
export function originalsRequested(): boolean {
  if (process.env[ORIGINALS_VARIABLE] !== '1') return false;
  if (process.env.CI) throw new Error('A CI build does not use the local originals');
  return true;
}

/** Every file under `directory` of the originals' `root`, its path from the root. */
async function filesUnder(root: URL, directory: string): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(new URL(directory, root), { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  const nested = await Promise.all(
    entries.map((entry) =>
      entry.isDirectory() ? filesUnder(root, `${directory}${entry.name}/`) : [`${directory}${entry.name}`],
    ),
  );
  return nested.flat().sort();
}

/**
 * The originals that replace published files: each file under the originals' root whose path `published` holds, by
 * that path, told by its listing alone. A file with no published counterpart is left out: the originals replace, they add nothing.
 */
export async function readOriginals(
  published: ContentStore,
  root: URL = ORIGINALS_ROOT,
): Promise<Map<string, Uint8Array<ArrayBuffer>>> {
  const originals = new Map<string, Uint8Array<ArrayBuffer>>();
  const replaceable = new Set(await published.paths(''));
  for (const path of await filesUnder(root, ''))
    if (replaceable.has(path)) originals.set(path, new Uint8Array(await readFile(new URL(path, root))));
  return originals;
}
