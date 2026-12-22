import { contentDigest } from '../../src/core/content-digest.js';
import { readonlyMap } from '../../src/core/admission.js';
import type { ContentStore } from './content-store.js';

/**
 * One completed stage: its value, and what it read to make it: each file's digest by path, each directory's listing,
 * whether each file it asked after is held, and the keys of the earlier stages whose values it read. Its key names that record. Reading `value` while another
 * stage runs records this stage among that one's uses; reading it outside any stage records nothing.
 */
export interface CompileStage<T = unknown> {
  readonly key: string;
  readonly value: T;
  /**
   * Each file read, `[path, its SHA-256 or how reading it failed]`, and each directory listed, `[directory, its names
   * as JSON or how listing it failed]`, by path; `trees` is each directory whose every file's path was listed.
   */
  readonly reads: readonly (readonly [string, string])[];
  readonly lists: readonly (readonly [string, string])[];
  readonly trees: readonly (readonly [string, string])[];
  /** Each path it asked whether the store holds, `[path, 'held' or 'absent' or how asking failed]`, by path. */
  readonly holds: readonly (readonly [string, string])[];
  /** Each earlier stage whose value it read, `[name, key]`, by name. */
  readonly uses: readonly (readonly [string, string])[];
}

/** Each completed stage by name, which a later compile may reuse. */
export type CompileStages = ReadonlyMap<string, CompileStage>;

/**
 * The stages of one compile, run one at a time. A stage runs on a store that records what it reads, a read or listing
 * that fails included. The earlier stages whose values it reads are recorded as it reads them. Given
 * the stages of a `previous` compile, a stage takes its earlier value when everything that earlier stage read is
 * unchanged (each file's bytes or failure, each directory's names, each file held or absent) and every stage it read is this compile's of the
 * same key; otherwise it runs. So what a stage made is current by what it read, never by a list kept beside it. A stage
 * that fails is not kept.
 */
export function createStageRunner(previous: CompileStages | undefined, base: ContentStore) {
  const next = new Map<string, CompileStage>();
  let running: { readonly name: string; readonly uses: Map<string, string> } | null = null;
  const completed = <T>(name: string, record: Omit<CompileStage, 'value'>, value: T): CompileStage<T> =>
    Object.freeze({
      ...record,
      get value() {
        running?.uses.set(name, record.key);
        return value;
      },
    });
  const run = async <T>(name: string, make: (store: ContentStore) => Promise<T> | T): Promise<CompileStage<T>> => {
    if (running) throw new Error(`Stage ${name} started while ${running.name} runs; stages run one at a time`);
    // The stage holds the run from its first step to its last, deciding whether it is reused included.
    const uses = new Map<string, string>();
    running = { name, uses };
    try {
      const earlier = previous?.get(name);
      if (earlier && (await unchanged(earlier, next, base))) {
        // Taken anew, so that reading its value records its use in this compile.
        const { key, reads, lists, trees, holds, uses } = earlier;
        const stage = completed(name, { key, reads, lists, trees, holds, uses }, earlier.value as T);
        next.set(name, stage);
        return stage;
      }
      const reads = new Map<string, string>(),
        lists = new Map<string, string>(),
        trees = new Map<string, string>(),
        holds = new Map<string, string>();
      const recordListing = async (kind: 'list' | 'paths', directory: string, into: Map<string, string>) => {
        const { names, record, error } = await listing(base, kind, directory);
        into.set(directory, record);
        if (!names) throw error;
        return names;
      };
      const recording: ContentStore = Object.freeze({
        async read(path: string) {
          const { bytes, record, error } = await reading(base, path);
          reads.set(path, record);
          if (!bytes) throw error;
          return bytes;
        },
        list: (directory: string) => recordListing('list', directory, lists),
        paths: (directory: string) => recordListing('paths', directory, trees),
        async holds(path: string) {
          const { held, record, error } = await holding(base, path);
          holds.set(path, record);
          if (held === null) throw error;
          return held;
        },
      });
      const value = await make(recording);
      const record = {
        reads: sortedPairs(reads),
        lists: sortedPairs(lists),
        trees: sortedPairs(trees),
        holds: sortedPairs(holds),
        uses: sortedPairs(uses),
      };
      const key = await contentDigest(new TextEncoder().encode(JSON.stringify([name, record])));
      const stage = completed(name, { key, ...record }, value);
      next.set(name, stage);
      return stage;
    } finally {
      running = null;
    }
  };
  return Object.freeze({ run, stages: (): CompileStages => readonlyMap(next) });
}

/** What a compile read, over all its stages: the content it was made from, by path (`CompileStage`). */
export type StoreRecord = Readonly<Record<'reads' | 'lists' | 'trees' | 'holds', ReadonlyMap<string, string>>>;

/** The record of all `stages` read; a file or listing two stages read differently changed during the compile. */
export function storeRecord(stages: CompileStages): StoreRecord {
  const merged = (kind: keyof StoreRecord) => {
    const found = new Map<string, string>();
    for (const stage of stages.values())
      for (const [path, record] of stage[kind]) {
        if ((found.get(path) ?? record) !== record) throw changed(path);
        found.set(path, record);
      }
    return found;
  };
  return { reads: merged('reads'), lists: merged('lists'), trees: merged('trees'), holds: merged('holds') };
}

/** `base` as it was `recorded`: a file, a listing or a file's absence that is another now, or that the record lacks, is refused. */
export function storeAsRecorded(base: ContentStore, recorded: StoreRecord): ContentStore {
  const listed = async (kind: 'list' | 'paths', directory: string, records: ReadonlyMap<string, string>) => {
    const { names, record, error } = await listing(base, kind, directory);
    if (record !== records.get(directory)) throw changed(directory);
    if (!names) throw error;
    return names;
  };
  return Object.freeze({
    async read(path: string) {
      const { bytes, record, error } = await reading(base, path);
      if (record !== recorded.reads.get(path)) throw changed(path);
      if (!bytes) throw error;
      return bytes;
    },
    list: (directory: string) => listed('list', directory, recorded.lists),
    paths: (directory: string) => listed('paths', directory, recorded.trees),
    async holds(path: string) {
      const { held, record, error } = await holding(base, path);
      if (record !== recorded.holds.get(path)) throw changed(path);
      if (held === null) throw error;
      return held;
    },
  });
}

const changed = (path: string) => new Error(`content/${path} is not what it was when it was first read; run again`);

const sortedPairs = (map: ReadonlyMap<string, string>) =>
  Object.freeze([...map].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map((pair) => Object.freeze(pair)));

/** How a failed read or listing is recorded: its error's code, else its message. */
const failure = (error: unknown) =>
  `failed: ${(error as { code?: unknown } | null)?.code ?? (error instanceof Error ? error.message : String(error))}`;

/** Read `path`: its bytes and their digest, or the error and how it failed. */
async function reading(store: ContentStore, path: string) {
  try {
    const bytes = await store.read(path);
    return { bytes, record: await contentDigest(bytes), error: null };
  } catch (error) {
    return { bytes: null, record: failure(error), error };
  }
}

/** List `directory`, its files or every path under it: the names and them as JSON, or the error and how it failed. */
async function listing(store: ContentStore, kind: 'list' | 'paths', directory: string) {
  try {
    const names = await store[kind](directory);
    return { names, record: JSON.stringify(names), error: null };
  } catch (error) {
    return { names: null, record: failure(error), error };
  }
}

/** Ask whether `store` holds `path`: the answer and its record, or the error and how it failed. */
async function holding(store: ContentStore, path: string) {
  try {
    const held = await store.holds(path);
    return { held, record: held ? 'held' : 'absent', error: null };
  } catch (error) {
    return { held: null, record: failure(error), error };
  }
}

/**
 * Whether `stage` read the same in `store` as when it ran, each file's bytes or failure, each listing and
 * whether each file asked after is held, and each stage it read is among this compile's `done` stages with the same key.
 */
async function unchanged(stage: CompileStage, done: CompileStages, store: ContentStore): Promise<boolean> {
  if (stage.uses.some(([name, key]) => done.get(name)?.key !== key)) return false;
  for (const [kind, listed] of [
    ['list', stage.lists],
    ['paths', stage.trees],
  ] as const)
    for (const [directory, record] of listed)
      if ((await listing(store, kind, directory)).record !== record) return false;
  for (const [path, record] of stage.holds) if ((await holding(store, path)).record !== record) return false;
  for (const [path, record] of stage.reads) if ((await reading(store, path)).record !== record) return false;
  return true;
}
