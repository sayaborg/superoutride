import { formatSavedJson } from '../../src/content/saved-json.js';

/**
 * The authored documents and files under `content/`, addressed by paths relative to it (`courses/<id>.course.json`).
 * Each platform supplies one implementation; the authoring core reads and edits through this shape alone.
 */
export interface ContentStore {
  /** The bytes saved at `path`; an absent file rejects with the platform's error. */
  read(path: string): Promise<Uint8Array<ArrayBuffer>>;
  /** The names of the files directly inside `directory`, sorted; none when the directory is absent. */
  list(directory: string): Promise<readonly string[]>;
  /** Save `bytes` at `path`, replacing any file there. */
  write(path: string, bytes: Uint8Array<ArrayBuffer>): Promise<void>;
}

/** The directory part of a path under `content/`, empty at the root. */
export function directoryOf(path: string): string {
  const slash = path.lastIndexOf('/');
  return slash < 0 ? '' : path.slice(0, slash);
}

/**
 * The bytes saved at `path`, or null when the store holds no file there. Absence is read from the store's listing, so
 * a file that is there but cannot be read rejects: a failed read is never taken for an absent file.
 */
export async function readIfPresent(store: ContentStore, path: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const directory = directoryOf(path);
  const name = directory ? path.slice(directory.length + 1) : path;
  return (await store.list(directory)).includes(name) ? store.read(path) : null;
}

/**
 * The one edit: replace the document at `path` with an admitted value, saved in the repository's JSON layout. The
 * authoring core compiles the edited store again; selection, undo and views belong to its callers.
 */
export function replaceDocument(store: ContentStore, path: string, value: unknown): Promise<void> {
  return store.write(path, new TextEncoder().encode(formatSavedJson(value)));
}
