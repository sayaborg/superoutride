import { contentDigest } from '../../src/core/content-digest.js';
import type { ContentStore } from './content-store.js';

/**
 * What was read of a content store, by path: each file's SHA-256, each directory's names as JSON (`list`) and each
 * directory's every path as JSON (`paths`); or, of one that could not be read, how it failed.
 */
export type StoreRecord = Readonly<Record<keyof ContentStore, ReadonlyMap<string, string>>>;

/**
 * `base` with a record of all that is read through it, failures included. What is read twice and was another the first
 * time changed meanwhile, and is refused, so a record is of one content.
 */
export function recordingStore(base: ContentStore): { readonly store: ContentStore; readonly record: StoreRecord } {
  const record = { read: new Map<string, string>(), list: new Map<string, string>(), paths: new Map<string, string>() };
  const store = checkedStore(base, (kind, path, found) => {
    if (!record[kind].has(path)) record[kind].set(path, found);
    return record[kind].get(path);
  });
  return { store, record };
}

/** `base` as it was `recorded`: a file or listing that is another now, or that the record lacks, is refused. */
export const storeAsRecorded = (base: ContentStore, recorded: StoreRecord): ContentStore =>
  checkedStore(base, (kind, path) => recorded[kind].get(path));

/** `base`, refusing each read whose digest, names or failure is not what `expected` says of it. */
function checkedStore(
  base: ContentStore,
  expected: (kind: keyof ContentStore, path: string, found: string) => string | undefined,
): ContentStore {
  const checked =
    <T>(
      kind: keyof ContentStore,
      read: (path: string) => Promise<T>,
      recordOf: (value: T) => Promise<string> | string,
    ) =>
    async (path: string) => {
      const [settled] = await Promise.allSettled([read(path)]);
      const found = settled.status === 'fulfilled' ? await recordOf(settled.value) : failure(settled.reason);
      if (found !== expected(kind, path, found))
        throw new Error(`content/${path} is not what it was when it was first read; run again`);
      if (settled.status === 'rejected') throw settled.reason;
      return settled.value;
    };
  return Object.freeze({
    read: checked('read', base.read, contentDigest),
    list: checked('list', base.list, JSON.stringify),
    paths: checked('paths', base.paths, JSON.stringify),
  });
}

/** How a failed read is recorded: its error's code, else its message. */
const failure = (error: unknown) =>
  `failed: ${(error as { code?: unknown } | null)?.code ?? (error instanceof Error ? error.message : String(error))}`;
