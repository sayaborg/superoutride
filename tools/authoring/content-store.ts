/**
 * The authored documents and files under `content/`, addressed by paths relative to it (`courses/<id>.course.json`).
 * Each platform supplies one implementation; the authoring core reads through this shape alone, and nothing writes
 * through it: a command writes what it opened to write (`openContent`).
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
 * The one rule for a path under `content/`: relative, of safe segments, none starting with a dot, so no path leaves
 * `content/`.
 */
export const CONTENT_PATH = /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*(?:\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)*$/;

/**
 * The one rule for where a path under `content/` lies: its directory, empty at the root, and its file's name there.
 * Every store lists, and every tool groups paths, by it.
 */
export function splitContentPath(path: string): { readonly directory: string; readonly name: string } {
  const slash = path.lastIndexOf('/');
  return { directory: path.slice(0, Math.max(slash, 0)), name: path.slice(slash + 1) };
}

/** The paths of `paths` under `directory` (empty at the root), at any depth, sorted. */
export const pathsUnder = (paths: Iterable<string>, directory: string): string[] =>
  [...paths].filter((path) => !directory || path.startsWith(`${directory}/`)).sort();
