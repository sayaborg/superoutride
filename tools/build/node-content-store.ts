import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import type { ContentStore } from '../authoring/content-store.js';

/** The repository's `content/` directory. */
export const CONTENT_ROOT = new URL('../../content/', import.meta.url);

/** The content store over a directory of the file system; a write replaces its file atomically. */
export function createNodeContentStore(root: URL = CONTENT_ROOT): ContentStore {
  return Object.freeze({
    read: async (path: string) => new Uint8Array(await readFile(new URL(path, root))),
    async list(directory: string) {
      try {
        return (await readdir(new URL(directory ? `${directory}/` : './', root), { withFileTypes: true }))
          .filter((entry) => entry.isFile())
          .map((entry) => entry.name)
          .sort();
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
      }
    },
    async write(path: string, bytes: Uint8Array<ArrayBuffer>) {
      const target = new URL(path, root),
        temporary = new URL(`${path}.${randomUUID()}.tmp`, root);
      await mkdir(new URL('./', target), { recursive: true });
      try {
        await writeFile(temporary, bytes);
        await rename(temporary, target);
      } finally {
        await rm(temporary, { force: true });
      }
    },
  });
}

/**
 * Apply changes to the files under `root`, each a path and its new bytes or null to remove it, all or nothing as far as
 * the file system allows: every new file is written beside its target first, and only when all are written does each
 * take its place and each removal happen; a failure before then leaves `root` as it was.
 */
export async function applyContentChanges(
  changes: readonly { readonly path: string; readonly bytes: Uint8Array<ArrayBuffer> | null }[],
  root: URL = CONTENT_ROOT,
): Promise<void> {
  const staged: { readonly temporary: URL; readonly target: URL }[] = [];
  try {
    for (const { path, bytes } of changes) {
      if (!bytes) continue;
      const target = new URL(path, root),
        temporary = new URL(`${path}.${randomUUID()}.tmp`, root);
      await mkdir(new URL('./', target), { recursive: true });
      staged.push({ temporary, target });
      await writeFile(temporary, bytes);
    }
  } catch (error) {
    await Promise.all(staged.map(({ temporary }) => rm(temporary, { force: true })));
    throw error;
  }
  for (const { temporary, target } of staged) await rename(temporary, target);
  for (const { path, bytes } of changes) if (!bytes) await rm(new URL(path, root), { force: true });
}
