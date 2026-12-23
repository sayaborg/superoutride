import { lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { CONTENT_PATH, type ContentStore } from '../authoring/content-store.js';
import { AuthoringError } from '../authoring/authoring-error.js';
import { contentWriter, type ContentWriter } from '../authoring/content-places.js';

/** The repository's `content/` directory. */
export const CONTENT_ROOT = new URL('../../content/', import.meta.url);

/** `content/` opened to read (`openContentToRead`), until it is disposed or the process ends. */
export interface ReadContent extends Disposable {
  /** The files as they are, no command writing them. */
  readonly store: ContentStore;
}

/**
 * Open the files under `root` for `command` to read: the one way a command that writes nothing there reads them. It opens
 * them before its first reading and holds them until its last, so everything it reads is of one version. Any number of
 * commands read at once; while one has them open to write, this one is refused, naming it. While the record of a change
 * set stopped part way lies there it is refused too, saying so: reading mends nothing.
 */
export function openContentToRead(command: string, root: URL = CONTENT_ROOT): ReadContent {
  const directory = fileURLToPath(root);
  const close = hold(directory, command, 'read');
  const journal = path.join(directory, JOURNAL);
  if (existsSync(journal)) {
    close();
    throw unsettled(
      journal,
      `A change of ${shown(directory)} was stopped part way; the next command that writes it settles it first`,
    );
  }
  return Object.freeze({ store: directoryStore(root), [Symbol.dispose]: close });
}

/**
 * The files of a directory, as they are. A command reads `content/` through what it opened (`openContent`,
 * `openContentToRead`); only a worker of a command that has it open reads it so.
 */
export function directoryStore(root: URL): ContentStore {
  const files = async (directory: string, recursive: boolean) => {
    const at = fileURLToPath(new URL(directory ? `${directory}/` : './', root));
    // A directory that is absent holds nothing; whatever else cannot be listed is a failure.
    if (!existsSync(at)) return [];
    return (
      (await readdir(at, { withFileTypes: true, recursive }))
        .filter((entry) => entry.isFile())
        .map((entry) => path.relative(at, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
        // A name starting with a dot is the system's, a holder's or a change set's, never content. Every other is
        // listed, one no content may have too (`CONTENT_PATH`), for the compile to refuse (`requireKnownPlaces`).
        .filter((file) => !/(^|\/)\./.test(file))
        .sort()
    );
  };
  return Object.freeze({
    read: async (path: string) => new Uint8Array(await readFile(new URL(path, root))),
    list: (directory: string) => files(directory, false),
    paths: async (directory: string) => (await files(directory, true)).map((file) => path.posix.join(directory, file)),
  });
}

/** A change of one file under the root: its new bytes, or null to remove it. */
export interface ContentChange {
  readonly path: string;
  readonly bytes: Uint8Array | null;
}

/** The file system calls a change set makes, which a test may fail at will. */
export interface ChangeFiles {
  lstat(file: string): Promise<{ isFile(): boolean; isDirectory(): boolean }>;
  mkdir(directory: string): Promise<unknown>;
  writeFile(file: string, bytes: Uint8Array | string): Promise<void>;
  readFile(file: string): Promise<Uint8Array>;
  rename(from: string, to: string): Promise<void>;
  rm(file: string): Promise<void>;
}

const nodeFiles: ChangeFiles = {
  lstat,
  mkdir: (directory) => mkdir(directory, { recursive: true }),
  writeFile,
  readFile,
  rename,
  rm: (file) => rm(file, { force: true }),
};

/** The record of a change set being applied, beside its files under the root, until the set is done or undone. */
const JOURNAL = '.content-changes.json';

/**
 * One file's step of a change set, each a path under the root: the file, where its new bytes wait (`staged`; null for a
 * removal), and where it is kept as it was while the set is applied (`kept`; null for a file that was not there).
 */
interface JournalEntry {
  readonly file: string;
  readonly staged: string | null;
  readonly kept: string | null;
}

interface Journal {
  /** `applying` until every file has taken its place, then `applied`. */
  readonly state: 'applying' | 'applied';
  readonly entries: readonly JournalEntry[];
}

/** Whether `value` is a record as `applyChanges` writes it: nothing else says what may be put back or removed. */
function isJournal(value: unknown): value is Journal {
  const { state, entries } = (value ?? {}) as Partial<Journal>;
  if ((state !== 'applying' && state !== 'applied') || !Array.isArray(entries)) return false;
  const beside = (name: unknown, file: string, ending: string) =>
    name === null ||
    (typeof name === 'string' &&
      name.startsWith(`${file}.`) &&
      name.endsWith(ending) &&
      /^[0-9a-f-]{36}$/.test(name.slice(file.length + 1, -ending.length)));
  return (
    entries.every((entry: Partial<JournalEntry> | null) => {
      const { file, staged, kept } = entry ?? {};
      return (
        typeof file === 'string' &&
        CONTENT_PATH.test(file) &&
        beside(staged, file, '.new') &&
        beside(kept, file, '.old') &&
        (staged !== null || kept !== null)
      );
    }) && new Set(entries.map(({ file }: JournalEntry) => file)).size === entries.length
  );
}

/** An I/O failure at a file, as a diagnostic naming it and its code, its cause kept. */
export const ioFailure = (file: string, what: string, error: unknown) => {
  const named = path.isAbsolute(file) ? path.relative(process.cwd(), file) : file;
  return new AuthoringError(
    [
      {
        kind: 'tool',
        code: 'io_failed',
        path: `/${named}`,
        message: `${named} cannot be ${what} (${(error as NodeJS.ErrnoException).code ?? error})`,
      },
    ],
    { cause: error },
  );
};

/** The lock every command that opens `content/` holds (`hold`), and the names of the files saying who holds it. */
const LOCK = '.content-lock';
const HOLDER = /^\.content-holder-(\d+)-/;

/** `content/` opened to write (`openContent`), until it is disposed or the process ends. */
export interface OpenContent extends Disposable {
  /** The files as they are, no other command reading or writing them. */
  readonly store: ContentStore;
  /**
   * Apply a change set of the writer's own files: all of it, or, whatever fails or stops it, none. One is applied at a
   * time: another asked for before it is done is refused, and changes nothing.
   */
  apply(changes: readonly ContentChange[]): Promise<void>;
}

/**
 * Open the files under `root` for `command` to write, as `writer`: the one way anything is written there. A command opens
 * them before it reads what its changes are made from, so nothing another command writes comes between. A command
 * writes alone: while others have them open, to read or to write, this one is refused, naming them. A change set that one before left
 * unfinished (its process ended while applying) is settled here, before anything is read: undone, or finished when it was
 * marked applied.
 */
export async function openContent(
  command: string,
  writer: ContentWriter,
  root: URL = CONTENT_ROOT,
  files: ChangeFiles = nodeFiles,
): Promise<OpenContent> {
  const directory = fileURLToPath(root);
  const release = hold(directory, command, 'write');
  let open = true,
    applying = false;
  const close = () => {
    open = false;
    release();
  };
  try {
    await settleUnfinished(path.join(directory, JOURNAL), files);
  } catch (error) {
    close();
    throw error;
  }
  return Object.freeze({
    store: directoryStore(root),
    async apply(changes: readonly ContentChange[]) {
      if (!open) throw new Error(`${command} no longer has ${shown(directory)} open to write`);
      if (applying) throw new Error(`${command} is still applying a change set of ${shown(directory)}`);
      const refused = changes.flatMap(({ path: file }) => {
        const message = !CONTENT_PATH.test(file)
          ? `${file} is not a path under content/`
          : contentWriter(file) !== writer
            ? `${file} is written by the ${contentWriter(file)} alone, not by ${command}`
            : null;
        return message === null ? [] : [{ kind: 'tool', code: 'invalid_input', path: `/${file}`, message }];
      });
      if (refused.length) throw new AuthoringError(refused);
      applying = true;
      try {
        await applyChanges(changes, directory, files);
      } catch (error) {
        // What could not be undone or finished is settled by the next opening alone, so nothing is written over its record.
        if (error instanceof UnsettledError) close();
        throw error;
      } finally {
        applying = false;
      }
    },
    [Symbol.dispose]: close,
  });
}

/**
 * Hold `directory` for `command` to read, with any others that read it, or to write, alone; or refuse, naming the commands
 * that hold it. It is a lock of the operating system's (SQLite's, on a file kept for it), which goes with the process
 * that took it however that ends, so none is ever left behind. Each holder's name lies beside the lock while it holds it;
 * one whose process was killed leaves its name, which the next to write clears. Returns its release.
 */
function hold(directory: string, command: string, to: 'read' | 'write'): () => void {
  const name = path.join(directory, `.content-holder-${process.pid}-${randomUUID()}`);
  // A command refused the right to write keeps readers out while it asks, so a reader asks for a moment.
  let lock: DatabaseSync | null = null;
  const release = () => {
    if (!lock) return;
    const held = lock;
    lock = null;
    process.off('exit', release);
    // The lock goes whether or not the name does.
    try {
      rmSync(name, { force: true });
    } finally {
      held.close();
    }
  };
  try {
    lock = new DatabaseSync(path.join(directory, LOCK), { timeout: to === 'read' ? 500 : 0 });
    // The lock to read is taken by the transaction's first reading and held until its end.
    lock.exec(to === 'read' ? 'BEGIN; SELECT 1 FROM sqlite_master' : 'BEGIN EXCLUSIVE');
    if (to === 'write') for (const { file } of holders(directory)) rmSync(file, { force: true });
    writeFileSync(name, `${command} (process ${process.pid}) has ${shown(directory)} open to ${to}`);
    process.on('exit', release);
    return release;
  } catch (error) {
    release();
    if ((error as { errcode?: number }).errcode !== SQLITE_BUSY) throw ioFailure(directory, `opened to ${to}`, error);
    const names = holders(directory).flatMap(({ file, process }) => (runs(process) ? (textOf(file) ?? []) : []));
    // A holder's name is not there for the moment between its lock and its writing.
    if (!names.length) names.push(`Another command has ${shown(directory)} open`);
    throw new AuthoringError([
      {
        kind: 'tool',
        code: 'content_in_use',
        path: `/${path.relative(process.cwd(), directory)}`,
        message: `${names.join('; ')}: run ${command} again when it is closed`,
      },
    ]);
  }
}
const SQLITE_BUSY = 5;

/** The files naming a holder of `directory`, each with its process. */
const holders = (directory: string) =>
  readdirSync(directory).flatMap((entry) => {
    const [, process] = HOLDER.exec(entry) ?? [];
    return process === undefined ? [] : [{ file: path.join(directory, entry), process: Number(process) }];
  });

/** Whether process `id` is running, this user's or another's. */
function runs(id: number): boolean {
  try {
    return process.kill(id, 0);
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** The text of `file`, or null when it has gone. */
function textOf(file: string): string | null {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

/** A file or directory as a message names it. */
const shown = (file: string) => path.relative(process.cwd(), file) || '.';

/** The refusal of a command that finds the record `journal` and cannot go on for it. */
const unsettled = (journal: string, message: string) =>
  new AuthoringError([{ kind: 'tool', code: 'content_unsettled', path: `/${shown(journal)}`, message }]);

/** A change set whose record is still there: it could not be undone, or not finished. */
class UnsettledError extends AuthoringError {}

/**
 * Apply a change set to the files under `directory`. The file system does not change several files at once, so the set
 * keeps a record of itself (`.content-changes.json` there) and each replaced or removed file as it was, until it is done:
 *
 * 1. Every path is checked: named once, not inside another changed path, and each a file or nothing, under directories
 *    or nothing. A failure writes nothing.
 * 2. The record is written, then each new file beside its place.
 * 3. Each file in turn is set aside and its new one takes its place, or for a removal is set aside alone.
 * 4. The record marks the set applied, and the files set aside go.
 *
 * A failure in 2 or 3 undoes the set: every file set aside is put back, every new one removed, and the files are as they
 * were (but for directories made for new files).
 *
 * Failures are diagnostics naming the file (`io_failed`, or `invalid_input` for a path that is not a file).
 */
async function applyChanges(changes: readonly ContentChange[], directory: string, files: ChangeFiles): Promise<void> {
  const journal = path.join(directory, JOURNAL);
  const at = (file: string) => path.join(directory, file);
  const exists = async (file: string) => {
    try {
      return await files.lstat(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw ioFailure(file, 'read', error);
    }
  };
  const notAFile = (file: string, what: string) =>
    new AuthoringError([
      { kind: 'tool', code: 'invalid_input', path: `/${file}`, message: `${file} is ${what}, not a file to change` },
    ]);
  // 1. Each path once, none inside another, each a file or nothing under directories or nothing.
  const paths = new Set<string>();
  for (const { path: file } of changes) {
    if (paths.has(file)) throw notAFile(file, 'named twice in one change set');
    paths.add(file);
  }
  const directories = new Set<string>();
  const entries: JournalEntry[] = [];
  for (const { path: file, bytes } of changes) {
    const target = at(file);
    // A directory seen before was checked with all above it.
    for (let parent = path.posix.dirname(file); parent !== '.'; parent = path.posix.dirname(parent)) {
      if (paths.has(parent)) throw notAFile(parent, `the directory of ${file} in the same change set`);
      if (directories.has(parent)) break;
      directories.add(parent);
      const found = await exists(at(parent));
      if (found && !found.isDirectory()) throw notAFile(parent, `the directory of ${file}`);
    }
    const found = await exists(target);
    if (found && !found.isFile()) throw notAFile(file, found.isDirectory() ? 'a directory' : 'not a regular file');
    if (!found && !bytes) continue;
    const id = randomUUID();
    entries.push({ file, staged: bytes ? `${file}.${id}.new` : null, kept: found ? `${file}.${id}.old` : null });
  }

  // 2, 3. Under the record, the new files beside their places, then each file set aside and replaced.
  const bytesOf = new Map(changes.map((change) => [change.path, change.bytes]));
  try {
    await writeJournal(journal, { state: 'applying', entries }, files);
    for (const entry of entries) {
      if (!entry.staged) continue;
      await files.mkdir(path.dirname(at(entry.file))).catch((error: unknown) => {
        throw ioFailure(path.dirname(at(entry.file)), 'made a directory', error);
      });
      await files.writeFile(at(entry.staged), bytesOf.get(entry.file)!).catch((error: unknown) => {
        throw ioFailure(at(entry.file), 'written', error);
      });
    }
    for (const entry of entries) {
      if (entry.kept)
        await files.rename(at(entry.file), at(entry.kept)).catch((error: unknown) => {
          throw ioFailure(at(entry.file), entry.staged ? 'replaced' : 'removed', error);
        });
      if (entry.staged)
        await files.rename(at(entry.staged), at(entry.file)).catch((error: unknown) => {
          throw ioFailure(at(entry.file), 'written', error);
        });
    }
    await writeJournal(journal, { state: 'applied', entries }, files);
  } catch (error) {
    // Undone here; an undoing that fails too is left for the next opening to settle, and said.
    await undo(journal, entries, files).catch((undoing: unknown) => {
      throw new UnsettledError(
        [
          ...(error as AuthoringError).diagnostics,
          ...ioFailure(journal, 'undone (the next command that writes undoes it first)', undoing).diagnostics,
        ],
        { cause: error },
      );
    });
    throw error;
  }
  // 4. Applied: what was set aside goes.
  await finish(journal, entries, files).catch((error: unknown) => {
    throw new UnsettledError(
      ioFailure(journal, 'finished (the next command that writes finishes it)', error).diagnostics,
      {
        cause: error,
      },
    );
  });
}

/** The JSON value of a record's `text`, or undefined where it is none. */
function parsed(text: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(text)) ?? undefined;
  } catch {
    return undefined;
  }
}

async function writeJournal(file: string, journal: Journal, files: ChangeFiles) {
  try {
    await files.writeFile(`${file}.new`, JSON.stringify(journal));
    await files.rename(`${file}.new`, file);
  } catch (error) {
    await files.rm(`${file}.new`).catch(() => undefined);
    throw ioFailure(file, 'written', error);
  }
}

/**
 * Undo a change set from what lies on the disk, whatever step it stopped at: each file set aside is put back, each new
 * file where nothing was is removed, every new file waiting is removed, and the record goes last. Undoing again after
 * a failure here goes on from where it stopped.
 */
async function undo(journal: string, entries: readonly JournalEntry[], files: ChangeFiles) {
  const at = (file: string) => path.join(path.dirname(journal), file);
  const there = (file: string) =>
    files.lstat(file).then(
      () => true,
      (error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return false;
        throw error;
      },
    );
  for (const entry of [...entries].reverse()) {
    if (entry.kept) {
      if (await there(at(entry.kept))) await files.rename(at(entry.kept), at(entry.file));
    } else if (entry.staged && !(await there(at(entry.staged)))) await files.rm(at(entry.file));
    if (entry.staged) await files.rm(at(entry.staged));
  }
  await files.rm(`${journal}.new`);
  await files.rm(journal);
}

/** A change set applied: the files set aside, then the record, go. */
async function finish(journal: string, entries: readonly JournalEntry[], files: ChangeFiles) {
  for (const entry of entries) if (entry.kept) await files.rm(path.join(path.dirname(journal), entry.kept));
  await files.rm(journal);
}

/**
 * A change set left unfinished under the root: undone when it was still applying, finished when it was applied. A record
 * that is not one (`isJournal`) is refused, and nothing is touched, itself included.
 */
async function settleUnfinished(journal: string, files: ChangeFiles) {
  const text = await files.readFile(journal).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null;
    throw ioFailure(journal, 'read', error);
  });
  const found = text === null ? null : parsed(text);
  if (found !== null && !isJournal(found))
    throw unsettled(
      journal,
      `${shown(journal)} is not the record of a change set, so what it left is not known: nothing was changed`,
    );
  try {
    // A record stopped while it was written is no record.
    await files.rm(`${journal}.new`);
    if (!found) return;
    if (found.state === 'applied') await finish(journal, found.entries, files);
    else await undo(journal, found.entries, files);
  } catch (error) {
    throw ioFailure(journal, 'settled (a change set left unfinished)', error);
  }
}
