import { contentDigest } from '../../src/core/content-digest.js';
import type { ContentStore } from './content-store.js';

/**
 * One completed stage: its value, and what it read to make it: each file's digest by path, each directory's listing,
 * and the keys of the earlier stages it used. Its key names that record.
 */
export interface CompileStage<T = unknown> {
  readonly key: string;
  readonly value: T;
  /** Each file read, `[path, SHA-256]`, and each directory listed, `[directory, its names as JSON]`, by path. */
  readonly reads: readonly (readonly [string, string])[];
  readonly lists: readonly (readonly [string, string])[];
  readonly uses: readonly string[];
}

/** Each completed stage by name, which a later compile may reuse. */
export type CompileStages = ReadonlyMap<string, CompileStage>;

/**
 * The stages of one compile. A stage runs on a store that records what it reads; it never writes. Given the stages of
 * a `previous` compile, a stage takes its earlier value when everything that earlier stage read is unchanged (each
 * file's bytes, each directory's names) and it uses the same earlier stages; otherwise it runs. So what a stage made
 * is current by what it read, never by a list of inputs kept beside it. A stage that fails is not kept.
 */
export function createStageRunner(previous: CompileStages | undefined, base: ContentStore) {
  const next = new Map<string, CompileStage>();
  const run = async <T>(
    name: string,
    uses: readonly CompileStage[],
    make: (store: ContentStore) => Promise<T> | T,
  ): Promise<CompileStage<T>> => {
    const usedKeys = uses.map((stage) => stage.key);
    const earlier = previous?.get(name);
    if (earlier && (await unchanged(earlier, usedKeys, base))) {
      next.set(name, earlier);
      return earlier as CompileStage<T>;
    }
    const reads = new Map<string, string>(),
      lists = new Map<string, string>();
    const recording: ContentStore = Object.freeze({
      async read(path: string) {
        const bytes = await base.read(path);
        reads.set(path, await contentDigest(bytes));
        return bytes;
      },
      async list(directory: string) {
        const names = await base.list(directory);
        lists.set(directory, JSON.stringify(names));
        return names;
      },
      write(): Promise<void> {
        throw new Error(`Stage ${name} writes; a stage only reads`);
      },
    });
    const value = await make(recording);
    const record = {
      reads: sortedPairs(reads),
      lists: sortedPairs(lists),
      uses: Object.freeze(usedKeys),
    };
    const key = await contentDigest(new TextEncoder().encode(JSON.stringify([name, record])));
    const stage = Object.freeze({ key, value, ...record });
    next.set(name, stage);
    return stage;
  };
  return Object.freeze({ run, stages: () => Object.freeze(new Map(next)) as CompileStages });
}

const sortedPairs = (map: ReadonlyMap<string, string>) =>
  Object.freeze([...map].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map((pair) => Object.freeze(pair)));

/** Whether `stage` read the same files and listings in `store` and used the stages named by `uses`. */
async function unchanged(stage: CompileStage, uses: readonly string[], store: ContentStore): Promise<boolean> {
  if (stage.uses.length !== uses.length || stage.uses.some((key, i) => key !== uses[i])) return false;
  for (const [directory, names] of stage.lists) if (JSON.stringify(await store.list(directory)) !== names) return false;
  for (const [path, digest] of stage.reads) {
    // A file that no longer reads makes the stage run again, which meets the failure itself.
    const bytes = await store.read(path).catch(() => null);
    if (bytes === null || (await contentDigest(bytes)) !== digest) return false;
  }
  return true;
}
