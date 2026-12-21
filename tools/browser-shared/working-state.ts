import { contentDigest } from '../../src/core/content-digest.js';

/** A changed file of the working state. */
export interface WorkingFile {
  /** Its bytes, or null when the file is deleted. */
  readonly bytes: Uint8Array<ArrayBuffer> | null;
  /** The file's SHA-256 in the build the state belongs to; null for a file that build does not have. */
  readonly base: string | null;
  /** The state's revision when the file was last written; a file the state does not hold is at revision 0. */
  readonly revision: number;
  /** What the file holds: its bytes' SHA-256, or `deleted`. */
  readonly content: string;
}

/**
 * One build's working state: the changes every editing page open on that build shares. `revision` counts its writes,
 * and is what every write is checked against: one is taken only while the state is at the revision its writer made it
 * from. It never goes back: a state discarded or removed keeps its record, empty, at its next revision. `saved` is the
 * content of each changed file when the state was last saved as an archive or opened from one (a path it does not name
 * was the build's own).
 */
export interface WorkingState {
  readonly commit: string;
  readonly files: ReadonlyMap<string, WorkingFile>;
  readonly revision: number;
  readonly saved: Readonly<Record<string, string>>;
}

/** Whether the state holds content not in the archive last saved or opened. */
export function unsaved(state: WorkingState): boolean {
  const saved = Object.entries(state.saved);
  return (
    saved.length !== state.files.size || saved.some(([path, content]) => state.files.get(path)?.content !== content)
  );
}

/** A write to one path: the new bytes and content, or `build` to return the file to the build's own. */
export interface WorkingWrite {
  readonly path: string;
  readonly bytes: Uint8Array<ArrayBuffer> | null | 'build';
  /** The new content (`WorkingFile.content`); ignored for `build`. */
  readonly content: string;
  readonly base: string | null;
}

/**
 * A write taken, at a new revision, or refused: the state is at `revision`, past the one its writer expected, and
 * `paths` are the files it holds that were written since (none when what changed was a file returned to the build's).
 */
export type WriteResult =
  | { readonly ok: true; readonly revision: number }
  | { readonly ok: false; readonly revision: number; readonly paths: readonly string[] };

/** What a page tells the build's others: files written, or the state replaced (every page's history is void). */
export type WorkingMessage =
  { readonly type: 'changed'; readonly paths: readonly string[] } | { readonly type: 'reset' };

/** The working states' record format: a build's record and its files' records carry it. */
export const WORKING_STATE_FORMAT = Object.freeze({ format: 'superoutride.working-state', version: 1 } as const);

/**
 * A build's working state whose stored records this reader does not admit: whether its own record is one, and the
 * paths of its files' records that are.
 */
export class BrokenWorkingState extends Error {
  constructor(
    commit: string,
    readonly records: { readonly state: boolean; readonly paths: readonly string[] },
  ) {
    super(`build ${commit.slice(0, 7)}`);
  }
}

/** What the page is told of the database itself: an older page holds a raise of its version, or a newer page raised it. */
export interface WorkingStateEvents {
  /** An open page of the version before holds the database; this page waits until that page closes. */
  blocked(): void;
  /** A page of a newer version raised the database's version: this page's connection closed and it keeps nothing. */
  closed(): void;
}

interface StateRecord {
  readonly format: string;
  readonly version: number;
  readonly commit: string;
  readonly revision: number;
  readonly saved: Readonly<Record<string, string>>;
}

interface FileRecord extends WorkingFile {
  readonly format: string;
  readonly version: number;
  readonly commit: string;
  readonly path: string;
}

/** One transaction's reads and writes over the stored records. */
interface Transaction {
  state(commit: string): Promise<StateRecord | undefined>;
  states(): Promise<StateRecord[]>;
  files(commit: string): Promise<FileRecord[]>;
  file(commit: string, path: string): Promise<FileRecord | undefined>;
  putState(record: StateRecord): void;
  putFile(record: FileRecord): void;
  deleteFile(commit: string, path: string): void;
}

/**
 * Why a page keeps the records in its memory alone: IndexedDB does not open in this browser, or a page of a newer
 * build has raised the database's version past this page's.
 */
export type InPageReason = 'unavailable' | 'newer';

/** Where the records are kept: IndexedDB, or this page's memory when IndexedDB cannot open (`inPage` says why). */
interface Backend {
  readonly inPage: InPageReason | null;
  run<T>(write: boolean, work: (transaction: Transaction) => Promise<T>): Promise<T>;
}

const DATABASE = 'superoutride-working-state';

function request<T>(target: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    target.onsuccess = () => resolve(target.result);
    target.onerror = () => reject(target.error);
  });
}

/** The store keeping version 1's records (a build's files inside its one record) until a page converts them. */
const VERSION_1_STORE = 'version-1';

async function indexedBackend(events: WorkingStateEvents): Promise<Backend> {
  const opening = indexedDB.open(DATABASE, 2);
  opening.onupgradeneeded = ({ oldVersion }) => {
    const database = opening.result;
    // A raise keeps the version before's records: version 1's store is renamed and its records converted on opening.
    if (oldVersion === 1) opening.transaction!.objectStore('states').name = VERSION_1_STORE;
    database.createObjectStore('states', { keyPath: 'commit' });
    database.createObjectStore('files', { keyPath: ['commit', 'path'] }).createIndex('commit', 'commit');
  };
  opening.onblocked = () => events.blocked();
  const database = await request(opening);
  database.onversionchange = () => {
    database.close();
    events.closed();
  };
  await convertVersion1(database);
  return {
    inPage: null,
    async run<T>(write: boolean, work: (transaction: Transaction) => Promise<T>): Promise<T> {
      const transaction = database.transaction(['states', 'files'], write ? 'readwrite' : 'readonly');
      const done = new Promise<void>((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        // An abort (no space left, say) or a failure keeps nothing of the transaction.
        transaction.onabort = () => reject(transaction.error ?? new Error('The working state write was aborted'));
        transaction.onerror = () => reject(transaction.error ?? new Error('The working state write failed'));
      });
      const states = transaction.objectStore('states'),
        files = transaction.objectStore('files');
      let result: T;
      try {
        result = await work({
          state: (commit) => request(states.get(commit)) as Promise<StateRecord | undefined>,
          states: () => request(states.getAll()) as Promise<StateRecord[]>,
          files: (commit) => request(files.index('commit').getAll(commit)) as Promise<FileRecord[]>,
          file: (commit, path) => request(files.get([commit, path])) as Promise<FileRecord | undefined>,
          putState: (record) => void states.put(record),
          putFile: (record) => void files.put(record),
          deleteFile: (commit, path) => void files.delete([commit, path]),
        });
      } catch (error) {
        // A failure inside the work keeps none of its writes.
        transaction.abort();
        await done.catch(() => undefined);
        throw error;
      }
      await done;
      return result;
    },
  };
}

/**
 * Convert version 1's records, if any, into this version's: each build's files as its state's, unsaved (no archive is
 * known to hold them), unless that build already has a state of this version, which is kept and the old one dropped.
 * The other builds' converted states are then offered as any other build's are.
 */
async function convertVersion1(database: IDBDatabase) {
  if (!database.objectStoreNames.contains(VERSION_1_STORE)) return;
  const old = (await request(
    database.transaction(VERSION_1_STORE, 'readonly').objectStore(VERSION_1_STORE).getAll(),
  )) as {
    commit: string;
    version: number;
    files: Record<string, { bytes: Uint8Array<ArrayBuffer> | null; base: string | null }>;
  }[];
  if (!old.length) return;
  // Digests first: a transaction does not live across other work.
  const converted = await Promise.all(
    old.map(async (record) => ({
      commit: record.commit,
      revision: record.version,
      files: await Promise.all(
        Object.entries(record.files).map(async ([path, file]) => ({
          path,
          bytes: file.bytes,
          base: file.base,
          content: file.bytes ? await contentDigest(file.bytes) : 'deleted',
        })),
      ),
    })),
  );
  const transaction = database.transaction(['states', 'files', VERSION_1_STORE], 'readwrite');
  const states = transaction.objectStore('states'),
    files = transaction.objectStore('files');
  for (const record of converted) {
    transaction.objectStore(VERSION_1_STORE).delete(record.commit);
    if (await request(states.get(record.commit))) continue;
    states.put({ ...WORKING_STATE_FORMAT, commit: record.commit, revision: record.revision, saved: {} });
    for (const file of record.files)
      files.put({ ...WORKING_STATE_FORMAT, commit: record.commit, revision: record.revision, ...file });
  }
  await new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? new Error('Version 1 records could not be converted'));
  });
}

/**
 * The records in this page's memory, kept as IndexedDB keeps them: one transaction at a time, in the order asked, and a
 * transaction that fails keeps none of its writes.
 */
function memoryBackend(inPage: InPageReason): Backend {
  let states = new Map<string, StateRecord>(),
    files = new Map<string, FileRecord>();
  const key = (commit: string, path: string) => `${commit}\n${path}`;
  let turn: Promise<unknown> = Promise.resolve();
  return {
    inPage,
    run<T>(_write: boolean, work: (transaction: Transaction) => Promise<T>): Promise<T> {
      const done = turn.then(async () => {
        const nextStates = new Map(states),
          nextFiles = new Map(files);
        const result = await work({
          state: async (commit) => nextStates.get(commit),
          states: async () => [...nextStates.values()],
          files: async (commit) => [...nextFiles.values()].filter((file) => file.commit === commit),
          file: async (commit, path) => nextFiles.get(key(commit, path)),
          putState: (record) => void nextStates.set(record.commit, record),
          putFile: (record) => void nextFiles.set(key(record.commit, record.path), record),
          deleteFile: (commit, path) => void nextFiles.delete(key(commit, path)),
        });
        states = nextStates;
        files = nextFiles;
        return result;
      });
      turn = done.catch(() => undefined);
      return done;
    },
  };
}

const admitted = (record: { readonly format?: unknown; readonly version?: unknown } | undefined) =>
  !record || (record.format === WORKING_STATE_FORMAT.format && record.version === WORKING_STATE_FORMAT.version);

function liveFile(record: FileRecord): WorkingFile {
  return Object.freeze({ bytes: record.bytes, base: record.base, revision: record.revision, content: record.content });
}

async function readState(transaction: Transaction, commit: string): Promise<WorkingState> {
  const record = await transaction.state(commit);
  const files = await transaction.files(commit);
  if (!admitted(record) || !files.every(admitted))
    throw new BrokenWorkingState(commit, {
      state: !admitted(record),
      paths: files.filter((file) => !admitted(file)).map((file) => file.path),
    });
  return Object.freeze({
    commit,
    files: new Map(files.map((file) => [file.path, liveFile(file)] as const)),
    revision: record?.revision ?? 0,
    saved: Object.freeze({ ...(record?.saved ?? {}) }),
  });
}

/**
 * What a removal of a build's state is checked against: its records as they stand (a broken one's included), each
 * write changing it.
 */
const markOf = (record: StateRecord | undefined, files: readonly FileRecord[]) =>
  JSON.stringify([
    record ? [record.format, record.version, record.revision] : null,
    files.map((file) => [file.path, file.format, file.version, file.revision]).sort(),
  ]);

/** The revision after every one a build's records name, broken ones' whole numbers among them. */
const nextRevision = (record: StateRecord | undefined, files: readonly FileRecord[]) =>
  Math.max(0, ...[record, ...files].map((held) => (held && Number.isSafeInteger(held.revision) ? held.revision : 0))) +
  1;

const channelName = (commit: string) => `${DATABASE}:${commit}`;

/**
 * The working state of the build `commit`, kept in the browser's IndexedDB and written on every edit, so it outlives
 * the page; when IndexedDB cannot open, kept in this page alone (`inPage` says why). Each write is one transaction, so
 * pages writing at once take turns, and writes only the files it changes; a BroadcastChannel tells the other pages of
 * the same build which paths changed.
 */
export async function openWorkingState(commit: string, events: WorkingStateEvents) {
  const backend = await indexedBackend(events).catch((error: unknown) =>
    memoryBackend(error instanceof DOMException && error.name === 'VersionError' ? 'newer' : 'unavailable'),
  );
  const channel = new BroadcastChannel(channelName(commit));
  const listeners = new Set<(message: WorkingMessage) => void>();
  channel.onmessage = ({ data }: MessageEvent<WorkingMessage>) => listeners.forEach((listener) => listener(data));
  // The writing page has its state already: only the others hear (a channel does not deliver to its sender).
  const tell = (message: WorkingMessage) => channel.postMessage(message);
  const stateRecord = (revision: number, saved: Readonly<Record<string, string>>): StateRecord => ({
    ...WORKING_STATE_FORMAT,
    commit,
    revision,
    saved,
  });
  const fileRecord = (path: string, file: Omit<WorkingFile, 'revision'>, revision: number): FileRecord => ({
    ...WORKING_STATE_FORMAT,
    commit,
    path,
    bytes: file.bytes,
    base: file.base,
    content: file.content,
    revision,
  });

  // Why a write made from `expected` is refused: the state is past it, with the files written since; null to take it.
  const refusal = async (transaction: Transaction, expected: number) => {
    const at = (await transaction.state(commit))?.revision ?? 0;
    if (at === expected) return null;
    const since = (await transaction.files(commit)).filter((file) => file.revision > expected);
    return { ok: false as const, revision: at, paths: since.map((file) => file.path) };
  };

  return Object.freeze({
    /** Why the state lives in this page alone, or null when it outlives the page (IndexedDB opened). */
    inPage: backend.inPage,
    /** The whole state; records this reader does not admit throw `BrokenWorkingState`. */
    read: () => backend.run(false, (transaction) => readState(transaction, commit)),
    /** The state's revision and saved content, and the files at `paths` (null where the state does not hold them). */
    readPaths: (paths: readonly string[]) =>
      backend.run(false, async (transaction) => {
        const record = await transaction.state(commit);
        const files = new Map<string, WorkingFile | null>();
        for (const path of paths) {
          const file = await transaction.file(commit, path);
          if (!admitted(file)) throw new BrokenWorkingState(commit, { state: false, paths: [path] });
          files.set(path, file ? liveFile(file) : null);
        }
        return { revision: record?.revision ?? 0, saved: Object.freeze({ ...(record?.saved ?? {}) }), files };
      }),
    /**
     * Apply `writes` together when the state is still at `expected`, the revision its writer made them from, else none of
     * them. A file written as the build's own leaves the state.
     */
    async write(writes: readonly WorkingWrite[], expected: number): Promise<WriteResult> {
      const result = await backend.run(true, async (transaction) => {
        const refused = await refusal(transaction, expected);
        if (refused) return refused;
        const record = await transaction.state(commit);
        const revision = expected + 1;
        for (const write of writes)
          if (write.bytes === 'build') transaction.deleteFile(commit, write.path);
          else transaction.putFile(fileRecord(write.path, { ...write, bytes: write.bytes }, revision));
        transaction.putState(stateRecord(revision, record?.saved ?? {}));
        return { ok: true as const, revision };
      });
      if (result.ok) tell({ type: 'changed', paths: writes.map((write) => write.path) });
      return result;
    },
    /**
     * Replace the whole state with `files` when it is still at `expected`, else leave it: every page's history is void
     * after it, and `saved` marks its content saved (an archive opened, a discard).
     */
    async replace(
      files: readonly (WorkingWrite & { readonly bytes: Uint8Array<ArrayBuffer> | null })[],
      expected: number,
      saved: boolean,
    ): Promise<WriteResult> {
      const result = await backend.run(true, async (transaction) => {
        const refused = await refusal(transaction, expected);
        if (refused) return refused;
        const revision = expected + 1;
        for (const file of await transaction.files(commit)) transaction.deleteFile(commit, file.path);
        for (const file of files) transaction.putFile(fileRecord(file.path, file, revision));
        const content = Object.fromEntries(files.map((file) => [file.path, file.content]));
        transaction.putState(stateRecord(revision, saved ? content : {}));
        return { ok: true as const, revision };
      });
      if (result.ok) tell({ type: 'reset' });
      return result;
    },
    /**
     * Mark `saved` (each archived path's content) as the content an archive holds: what was written after the archive
     * was made stays unsaved. It changes no file, so the revision stays.
     */
    async markSaved(saved: Readonly<Record<string, string>>) {
      await backend.run(true, async (transaction) => {
        const record = await transaction.state(commit);
        transaction.putState(stateRecord(record?.revision ?? 0, saved));
      });
      tell({ type: 'changed', paths: [] });
    },
    /**
     * The other builds' states this browser holds with files, each with its count of files and its mark (what a removal
     * is checked against); broken ones flagged.
     */
    others: () =>
      backend.run(false, async (transaction) => {
        const found: { commit: string; count: number; broken: boolean; mark: string }[] = [];
        for (const record of await transaction.states()) {
          if (record.commit === commit) continue;
          const files = await transaction.files(record.commit);
          const broken = !admitted(record) || !files.every(admitted);
          if (files.length || broken)
            found.push({ commit: record.commit, count: files.length, broken, mark: markOf(record, files) });
        }
        return found;
      }),
    /** Another build's state, read whole, with its mark. */
    readOther: (other: string) =>
      backend.run(false, async (transaction) => ({
        state: await readState(transaction, other),
        mark: markOf(await transaction.state(other), await transaction.files(other)),
      })),
    /**
     * Remove another build's files, broken or not, if its records are still those K was asked about (`mark`, from
     * `others` or `readOther`), telling its pages it was replaced. False when they changed meanwhile. The state's record
     * stays, empty, at its next revision: a write or a removal made from what was read before is refused as any other.
     */
    async removeOther(other: string, mark: string) {
      const removed = await backend.run(true, async (transaction) => {
        const record = await transaction.state(other),
          files = await transaction.files(other);
        if (markOf(record, files) !== mark) return false;
        for (const file of files) transaction.deleteFile(other, file.path);
        transaction.putState({
          ...WORKING_STATE_FORMAT,
          commit: other,
          revision: nextRevision(record, files),
          saved: {},
        });
        return true;
      });
      if (removed) {
        const theirs = new BroadcastChannel(channelName(other));
        theirs.postMessage({ type: 'reset' } satisfies WorkingMessage);
        theirs.close();
      }
      return removed;
    },
    /**
     * Remove the records of this build's state a page found broken (`seen`), those still unadmitted alone, so what
     * another page wrote meanwhile stays. The state's revision goes on from where it was.
     */
    async removeBroken(seen: BrokenWorkingState['records']) {
      await backend.run(true, async (transaction) => {
        const files = await transaction.files(commit);
        for (const file of files)
          if (seen.paths.includes(file.path) && !admitted(file)) transaction.deleteFile(commit, file.path);
        const record = await transaction.state(commit);
        if (seen.state && !admitted(record)) transaction.putState(stateRecord(nextRevision(record, files), {}));
      });
      tell({ type: 'reset' });
    },
    /** Hear the other pages' writes and replacements. */
    subscribe(listener: (message: WorkingMessage) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
}
