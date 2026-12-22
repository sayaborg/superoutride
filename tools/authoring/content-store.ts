import { formatSavedJson } from '../../src/content/saved-json.js';

/**
 * The authored documents and files under `content/`, addressed by paths relative to it (`courses/<id>.course.json`).
 * Each platform supplies one implementation; the authoring core reads and edits through this shape alone.
 */
export interface ContentStore {
  /** The bytes saved at `path`; an absent file rejects with the platform's error. */
  read(path: string): Promise<Uint8Array<ArrayBuffer>>;
  /**
   * The names of the files directly inside `directory` (`''` the root, `splitContentPath`), sorted; none when the
   * directory is absent.
   */
  list(directory: string): Promise<readonly string[]>;
  /** The paths of every file under `directory` (`''` the root), at any depth, sorted; none when it is absent. */
  paths(directory: string): Promise<readonly string[]>;
  /** Save `bytes` at `path`, replacing any file there. */
  write(path: string, bytes: Uint8Array<ArrayBuffer>): Promise<void>;
}

/**
 * The bytes saved at `path`, or null when the store holds no file there. Absence is read from the store's listing, so
 * a file that is there but cannot be read rejects: a failed read is never taken for an absent file.
 */
export async function readIfPresent(store: ContentStore, path: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const { directory, name } = splitContentPath(path);
  return (await store.list(directory)).includes(name) ? store.read(path) : null;
}

/**
 * The one rule for where a path under `content/` lies: its directory, empty at the root, and its file's name there.
 * Every store lists, and every tool groups paths, by it.
 */
export function splitContentPath(path: string): { readonly directory: string; readonly name: string } {
  const slash = path.lastIndexOf('/');
  return { directory: path.slice(0, Math.max(slash, 0)), name: path.slice(slash + 1) };
}

/** The names of the files of `paths` directly inside `directory` (empty at the root), sorted. */
export function namesIn(paths: Iterable<string>, directory: string): string[] {
  const names: string[] = [];
  for (const path of paths) {
    const split = splitContentPath(path);
    if (split.directory === directory) names.push(split.name);
  }
  return names.sort();
}

/** The paths of `paths` under `directory` (empty at the root), at any depth, sorted. */
export const pathsUnder = (paths: Iterable<string>, directory: string): string[] =>
  [...paths].filter((path) => !directory || path.startsWith(`${directory}/`)).sort();

/**
 * The one edit: replace the document at `path` with an admitted value, saved in the repository's JSON layout. The
 * authoring core compiles the edited store again; selection, undo and views belong to its callers.
 */
export function replaceDocument(store: ContentStore, path: string, value: unknown): Promise<void> {
  return store.write(path, new TextEncoder().encode(formatSavedJson(value)));
}
