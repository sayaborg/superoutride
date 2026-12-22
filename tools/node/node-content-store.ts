import { lstat, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import type { ContentStore } from '../authoring/content-store.js';
import { AuthoringError } from '../authoring/authoring-error.js';
import { CONTENT_PATH } from '../authoring/authored-index.js';

/** The repository's `content/` directory. */
export const CONTENT_ROOT = new URL('../../content/', import.meta.url);

/** The content store over a directory of the file system; a write is a change set of one file. */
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
    async paths(directory: string) {
      try {
        const entries = await readdir(new URL(directory ? `${directory}/` : './', root), { recursive: true });
        const files = [];
        for (const entry of entries) {
          const found = path.posix.join(directory, entry.split(path.sep).join('/'));
          // A name starting with a dot is the system's or a change set's, never content (`CONTENT_PATH`).
          if (CONTENT_PATH.pattern.test(found) && (await lstat(new URL(found, root))).isFile()) files.push(found);
        }
        return files.sort();
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
        throw error;
      }
    },
    write: (path: string, bytes: Uint8Array<ArrayBuffer>) => applyContentChanges([{ path, bytes }], root),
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

/**
 * Apply a change set to the files under `root`: all of it, or, whatever fails or stops it, none. The file system does
 * not change several files at once, so the set keeps a record of itself (`.content-changes.json` in the root) and each
 * replaced or removed file as it was, until it is done:
 *
 * 1. A set left unfinished before (a process ended while applying) is first undone, or finished when it was applied,
 *    its own files cleaned away.
 * 2. Every path is checked: named once, not inside another changed path, and each a file or nothing, under directories
 *    or nothing. A failure writes nothing.
 * 3. The record is written, then each new file beside its place.
 * 4. Each file in turn is set aside and its new one takes its place, or for a removal is set aside alone.
 * 5. The record marks the set applied, and the files set aside go.
 *
 * A failure in 3 or 4 undoes the set: every file set aside is put back, every new one removed, and the root is as it
 * was (but for directories made for new files).
 *
 * Failures are diagnostics naming the file (`io_failed`, or `invalid_input` for a path that is not a file).
 */
export async function applyContentChanges(
  changes: readonly ContentChange[],
  root: URL = CONTENT_ROOT,
  files: ChangeFiles = nodeFiles,
): Promise<void> {
  const directory = fileURLToPath(root);
  const journal = path.join(directory, JOURNAL);
  await settleUnfinished(journal, files);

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
  // 2. Each path once, none inside another, each a file or nothing under directories or nothing.
  const paths = changes.map((change) => change.path);
  for (const [i, file] of paths.entries()) {
    if (paths.indexOf(file) !== i) throw notAFile(file, 'named twice in one change set');
    const inside = paths.find((other) => file.startsWith(`${other}/`));
    if (inside) throw notAFile(inside, `the directory of ${file} in the same change set`);
  }
  const entries: JournalEntry[] = [];
  for (const { path: file, bytes } of changes) {
    const target = at(file);
    for (let parent = path.dirname(file); parent !== '.'; parent = path.dirname(parent)) {
      const found = await exists(at(parent));
      if (found && !found.isDirectory()) throw notAFile(parent, `the directory of ${file}`);
    }
    const found = await exists(target);
    if (found && !found.isFile()) throw notAFile(file, found.isDirectory() ? 'a directory' : 'not a regular file');
    if (!found && !bytes) continue;
    const id = randomUUID();
    entries.push({ file, staged: bytes ? `${file}.${id}.new` : null, kept: found ? `${file}.${id}.old` : null });
  }

  // 3, 4. Under the record, the new files beside their places, then each file set aside and replaced.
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
    // Undone here; an undoing that fails too is left for the next change set to undo first, and said.
    await undo(journal, entries, files).catch((undoing: unknown) => {
      throw new AuthoringError(
        [
          ...(error as AuthoringError).diagnostics,
          ...ioFailure(journal, 'undone (the next change set undoes it first)', undoing).diagnostics,
        ],
        { cause: error },
      );
    });
    throw error;
  }
  // 5. Applied: what was set aside goes.
  await finish(journal, entries, files);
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

/** A change set left unfinished under the root: undone when it was still applying, finished when it was applied. */
async function settleUnfinished(journal: string, files: ChangeFiles) {
  let text: Uint8Array;
  try {
    // A record stopped while it was written is no record.
    await files.rm(`${journal}.new`);
    text = await files.readFile(journal);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw ioFailure(journal, 'read', error);
  }
  const found = JSON.parse(new TextDecoder().decode(text)) as Journal;
  try {
    if (found.state === 'applied') await finish(journal, found.entries, files);
    else await undo(journal, found.entries, files);
  } catch (error) {
    throw ioFailure(journal, `settled (a change set left unfinished)`, error);
  }
}
