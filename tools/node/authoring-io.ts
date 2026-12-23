import { COURSE_DOCUMENT_LIMITS } from '../../src/course/course-limits.js';
import { readFile, readdir, mkdir, writeFile, rename, rm, realpath } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { compileRunInputs, type Compilation } from '../authoring/compile-content.js';
import { pathsUnder, splitContentPath, type ContentStore } from '../authoring/content-store.js';
import { coursePath, imageNameOfPath, imagePath, readContentPlaces } from '../authoring/content-places.js';
import { savedCourseDocument } from '../authoring/course-edits.js';
import type { Json } from '../authoring/json-pointer.js';
import { CONTENT_ROOT, openContent, openContentToRead } from './node-content-store.js';
import { formatSavedJson } from '../../src/content/saved-json.js';
import { fileURLToPath } from 'node:url';
import { courseFileId } from '../authoring/course-file-id.js';
import { AuthoringError, requireInput, type AuthoringDiagnostic } from '../authoring/authoring-error.js';

/** The options a command takes, by name: a flag, or an option taking a value. */
export type OptionKinds = Readonly<Record<string, 'flag' | 'value'>>;
/** Options that each take a value, by name. */
export const valueOptions = (names: readonly string[]): OptionKinds =>
  Object.fromEntries(names.map((name) => [name, 'value' as const]));

/**
 * A command's options as given, by name: a flag's value is `yes`. Every tool reads its options here, so an option not
 * of the command, one given twice and a value missing are refused alike, naming the argument.
 */
export function options(args: readonly string[], kinds: OptionKinds): ReadonlyMap<string, string> {
  const result = new Map<string, string>();
  for (let i = 0; i < args.length; i++) {
    const name = args[i]!,
      kind = Object.hasOwn(kinds, name) ? kinds[name] : undefined;
    requireInput(
      kind !== undefined,
      `/arguments/${i}`,
      `${name} is not an option of this command, which takes ${Object.keys(kinds).join(', ') || 'none'}`,
    );
    requireInput(!result.has(name), `/arguments/${i}`, `${name} is given twice`);
    if (kind === 'flag') result.set(name, 'yes');
    else {
      const value = args[++i];
      requireInput(value !== undefined && !value.startsWith('--'), `/arguments/${i}`, `${name} takes a value`);
      result.set(name, value);
    }
  }
  return result;
}

/** Where a number may lie: at least `min`, at most `max`, and a whole number where `whole`. */
export interface NumberRange {
  readonly min?: number;
  readonly max?: number;
  readonly whole?: boolean;
}

/** `range` in words: "a whole number at least 1 and at most 4". */
function described({ min = -Infinity, max = Infinity, whole = false }: NumberRange): string {
  const bounds = [Number.isFinite(min) ? `at least ${min}` : '', Number.isFinite(max) ? `at most ${max}` : '']
    .filter(Boolean)
    .join(' and ');
  return `a ${whole ? 'whole' : 'finite'} number${bounds ? ` ${bounds}` : ''}`;
}

/** A number as an option writes it: decimal digits, a point and an exponent, signed; never `NaN`, `Infinity` or hex. */
const DECIMAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

/**
 * The number `text` writes as an option does, in `range`, or refused at `location`, naming the text. Every tool reads its
 * numbers here, so NaN, an infinity and a number out of its range are refused alike.
 */
export function numberText(text: string, location: string, range: NumberRange = {}): number {
  const { min = -Infinity, max = Infinity, whole = false } = range;
  const value = DECIMAL.test(text) ? Number(text) : NaN;
  requireInput(
    Number.isFinite(value) && value >= min && value <= max && (!whole || Number.isInteger(value)),
    location,
    `Expected ${described(range)}, not ${text}`,
  );
  return value;
}

/** Option `name`'s number in `range`; `otherwise` when it is not given, and refused when neither is. */
export function numberOption(
  opts: ReadonlyMap<string, string>,
  name: string,
  range: NumberRange = {},
  otherwise?: number,
): number {
  const text = opts.get(name);
  requireInput(text !== undefined || otherwise !== undefined, `/arguments/${name}`, `${name} is required`);
  return text === undefined ? otherwise! : numberText(text, `/arguments/${name}`, range);
}

/** Option `name`'s numbers, separated by commas, each in `range`; null when it is not given. */
export function numberListOption(
  opts: ReadonlyMap<string, string>,
  name: string,
  range: NumberRange = {},
): number[] | null {
  const text = opts.get(name);
  return text === undefined ? null : text.split(',').map((part) => numberText(part, `/arguments/${name}`, range));
}

/**
 * What option `name` names among `candidates`, each by its name (`nameOf`): every candidate where the option is not
 * given; given, those it names, and none is refused, naming what it could name. A check therefore never passes on
 * nothing.
 */
export function namedOption<T>(
  opts: ReadonlyMap<string, string>,
  name: string,
  candidates: readonly T[],
  nameOf: (candidate: T) => string,
): readonly T[] {
  const named = opts.get(name);
  if (named === undefined) return candidates;
  const chosen = candidates.filter((candidate) => nameOf(candidate) === named);
  requireInput(
    chosen.length > 0,
    `/arguments/${name}`,
    `${name} ${named} names nothing; it names one of ${[...new Set(candidates.map(nameOf))].join(', ')}`,
  );
  return chosen;
}
/** An authoring JSON file outside `content/`, or one of it that the command has open (`openCourseContent`). */
async function jsonFile(file: string): Promise<unknown> {
  const bytes = await readFile(file);
  requireInput(
    bytes.length <= COURSE_DOCUMENT_LIMITS.jsonBytes,
    file,
    `Authoring JSON exceeds ${COURSE_DOCUMENT_LIMITS.jsonBytes} bytes`,
  );
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (error) {
    throw new AuthoringError([{ kind: 'tool', code: 'parse_failure', path: file, message: (error as Error).message }]);
  }
}
/** The authoring core's result, or an AuthoringError carrying its diagnostics. */
export function requireCompiled<T>(result: Compilation<T>): T {
  if (!result.ok) throw new AuthoringError(result.diagnostics);
  return result.value;
}

/** The names in a directory; none when it is absent. */
export async function directoryNames(directory: string): Promise<readonly string[]> {
  try {
    return await readdir(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

/**
 * `content` with `file` as the course of its name, in the place a course of that name lies (the
 * hand-made one where none does), and, before either place's images, the saved images of `imagesDirectory`.
 */
async function courseFileStore(content: ContentStore, file: string, imagesDirectory: string): Promise<ContentStore> {
  const places = await readContentPlaces(content),
    target = coursePath(places, courseFileId(file));
  // An image of the directory that `content/` has not joins the hand-made place, where a name without a place lies.
  const joined = [
    target,
    ...(await directoryNames(imagesDirectory))
      .filter((name) => name.endsWith('.json'))
      .map((name) => imagePath(places, name.slice(0, -'.json'.length))),
  ];
  return Object.freeze({
    async read(wanted: string) {
      if (wanted === target) return new Uint8Array(await readFile(file));
      const image = imageNameOfPath(wanted);
      if (image !== null)
        try {
          return new Uint8Array(await readFile(path.join(imagesDirectory, `${image}.json`)));
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        }
      return content.read(wanted);
    },
    list: async (listed: string) => {
      const here = joined.map(splitContentPath).filter(({ directory }) => directory === listed);
      return [...new Set([...(await content.list(listed)), ...here.map(({ name }) => name)])].sort();
    },
    paths: async (listed: string) => pathsUnder(new Set([...(await content.paths(listed)), ...joined]), listed),
  });
}

/**
 * Compile the course document `file` (its images from `imagesDirectory`, by default the `images` directory beside its
 * directory) over `content` through the authoring core, with what a run of it reads and no other course.
 */
export async function loadCourse(content: ContentStore, file: string, imagesDirectory?: string) {
  const store = await courseFileStore(content, file, imagesDirectory ?? path.resolve(path.dirname(file), '../images'));
  const compiled = requireCompiled(await compileRunInputs(store, [courseFileId(file)]));
  return { course: compiled.courses[0]!, content: compiled };
}
/** `content/` as the course command has it open, from before it reads its document until it is disposed. */
export interface CourseContent extends Disposable {
  readonly store: ContentStore;
  /** The course document `file`, of `content/` or not. */
  document(file: string): Promise<unknown>;
  /** Write the edited document to `--out`; without one nothing is written. */
  write(document: Json): Promise<void>;
}

/**
 * Open `content/` (or `root`, in its place) for the course command, before it reads its document: to write where its
 * `--out` lies there, which is a change of the content like any command's (`openContent`), else to read. What it writes
 * there is a course where that course lies (`coursePath`) and nothing else; and only an author's. An `--out` elsewhere
 * is written alone.
 */
export async function openCourseContent(out?: string, root: URL = CONTENT_ROOT): Promise<CourseContent> {
  const bytes = (document: Json) => new TextEncoder().encode(formatSavedJson(savedCourseDocument(document)));
  const saved = out === undefined ? null : await pathInContent(out, root);
  if (saved === null)
    return {
      ...openContentToRead('npm run course', root),
      document: jsonFile,
      async write(document) {
        if (out !== undefined) await atomicWrite(path.resolve(out), bytes(document));
      },
    };
  const content = await openContent('npm run course', 'author', root);
  try {
    const place = coursePath(await readContentPlaces(content.store), courseFileId(saved));
    requireInput(
      saved === place,
      '/arguments/--out',
      `content/${saved} is no course's place: a course of that name lies at content/${place}`,
    );
  } catch (error) {
    content[Symbol.dispose]();
    throw error;
  }
  return {
    ...content,
    document: jsonFile,
    write: (document) => content.apply([{ path: saved, bytes: bytes(document) }]),
  };
}

/**
 * A tool's output `file` (a file or a directory of files), resolved; refused when it lies in `content/`, where only
 * commands that open it write (`openContent`). Every tool resolves its output here before it does anything, so a refused
 * output changes nothing.
 */
export async function outsideContent(file: string): Promise<string> {
  const destination = path.resolve(file);
  requireInput(
    (await pathInContent(file)) === null,
    '/arguments/--out',
    `${destination} lies in content/, which no tool's output is written to`,
  );
  return destination;
}

/**
 * The path of `file` under `content/` (empty for `content/` itself), or null where it lies outside. It is told by the
 * path the file system resolves to, its existing part's symbolic links followed, so neither a name such as `..x` nor a
 * link finds a way in.
 */
async function pathInContent(file: string, root: URL = CONTENT_ROOT): Promise<string | null> {
  const within = path.relative(await realPath(fileURLToPath(root)), await realPath(path.resolve(file)));
  return within === '..' || within.startsWith(`..${path.sep}`) || path.isAbsolute(within)
    ? null
    : within.split(path.sep).join('/');
}

/** `file` with the symbolic links of its longest existing part followed, the rest as written. */
async function realPath(file: string): Promise<string> {
  try {
    return await realpath(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    const parent = path.dirname(file);
    return parent === file ? file : path.join(await realPath(parent), path.basename(file));
  }
}
export async function atomicWrite(file: string, data: string | Uint8Array) {
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, data);
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
}
/**
 * End a command that failed: expected content and input errors print their diagnostics as JSON alone; any other error
 * is an internal fault and prints with its stack.
 */
export function reportError(input: unknown) {
  const error = input as Error & { diagnostics?: readonly AuthoringDiagnostic[]; diagnostic?: AuthoringDiagnostic };
  const diagnostics = error?.diagnostics ?? (error?.diagnostic ? [error.diagnostic] : null);
  if (diagnostics) console.log(JSON.stringify({ ok: false, diagnostics }));
  else console.error(input);
  process.exitCode = 1;
}
