import { pathsUnder, splitContentPath, type ContentStore } from './content-store.js';

/**
 * A content store seen through changes: a changed path reads its new bytes, a deleted one reads as absent, every other
 * path reads from `base`. The caller owns `changes`, and what it adds to them is seen.
 */
export function createLayeredStore(
  base: ContentStore,
  changes: ReadonlyMap<string, Uint8Array<ArrayBuffer> | null>,
): ContentStore {
  return Object.freeze({
    async read(path: string) {
      const changed = changes.get(path);
      if (changed === null) throw new Error(`Deleted content: ${path}`);
      return changed ?? base.read(path);
    },
    async list(directory: string) {
      const names = new Set(await base.list(directory));
      for (const [path, bytes] of changes) {
        const { directory: within, name } = splitContentPath(path);
        if (within !== directory) continue;
        if (bytes === null) names.delete(name);
        else names.add(name);
      }
      return [...names].sort();
    },
    async paths(directory: string) {
      const paths = new Set(await base.paths(directory));
      for (const [path, bytes] of changes)
        if (bytes === null) paths.delete(path);
        else paths.add(path);
      return pathsUnder(paths, directory);
    },
    async holds(path: string) {
      const changed = changes.get(path);
      return changed === undefined ? base.holds(path) : changed !== null;
    },
  });
}
