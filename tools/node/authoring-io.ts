import { COURSE_DOCUMENT_LIMITS } from '../../src/course/course-limits.js';
import { readFile, mkdir, writeFile, rename, rm, realpath } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { courseImageNames, readCourseDocumentBytes } from '../../src/course/course-document.js';
import { compileContent, type Compilation } from '../authoring/compile-content.js';
import { pathsUnder, splitContentPath, type ContentStore } from '../authoring/content-store.js';
import {
  contentWriter,
  coursePath,
  imageNameOfPath,
  imagePath,
  readContentPlaces,
} from '../authoring/content-places.js';
import { savedCourseDocument } from '../authoring/course-edits.js';
import type { Json } from '../authoring/json-pointer.js';
import { CONTENT_ROOT, createNodeContentStore, openContent, requireSettled } from './node-content-store.js';
import { formatSavedJson } from '../../src/content/saved-json.js';
import { fileURLToPath } from 'node:url';
import { readCourseImages } from '../authoring/read-course-images.js';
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

const within = (value: unknown, { min = -Infinity, max = Infinity, whole = false }: NumberRange): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= min &&
  value <= max &&
  (!whole || Number.isInteger(value));

/**
 * `value`, a number of a tool's input (an option's or a request's): finite and in `range`, or refused at `location`.
 * Every tool reads its numbers here, so NaN, an infinity and a number out of its range are refused alike.
 */
export function number(value: unknown, location: string, range: NumberRange = {}): number {
  requireInput(within(value, range), location, `Expected ${described(range)}`);
  return value;
}

/** A number as an option writes it: decimal digits, a point and an exponent, signed; never `NaN`, `Infinity` or hex. */
const DECIMAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

/** The number `text` writes as an option does, in `range`, or refused at `location`, naming the text. */
export function numberText(text: string, location: string, range: NumberRange = {}): number {
  const value = DECIMAL.test(text) ? Number(text) : NaN;
  requireInput(within(value, range), location, `Expected ${described(range)}, not ${text}`);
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
/** An authoring JSON file; one under `content/` is not read while a change set lies there unsettled. */
export async function jsonFile(file: string): Promise<{ bytes: Buffer; value: unknown }> {
  if ((await pathInContent(file)) !== null) await requireSettled();
  const bytes = await readFile(file);
  requireInput(
    bytes.length <= COURSE_DOCUMENT_LIMITS.jsonBytes,
    file,
    `Authoring JSON exceeds ${COURSE_DOCUMENT_LIMITS.jsonBytes} bytes`,
  );
  try {
    return { bytes, value: JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) };
  } catch (error) {
    throw new AuthoringError([{ kind: 'tool', code: 'parse_failure', path: file, message: (error as Error).message }]);
  }
}
/** The authoring core's result, or an AuthoringError carrying its diagnostics. */
export function requireCompiled<T>(result: Compilation<T>): T {
  if (!result.ok) throw new AuthoringError(result.diagnostics);
  return result.value;
}

/**
 * The repository's content store with `file` as the course of its name, in the place a course of that name lies (the
 * hand-made one where none does), and, before either place's images, the saved images of `imagesDirectory`.
 */
async function courseFileStore(file: string, imagesDirectory: string): Promise<ContentStore> {
  const content = createNodeContentStore(),
    id = courseFileId(file),
    target = coursePath(await readContentPlaces(content), id),
    { directory, name } = splitContentPath(target);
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
      const names = await content.list(listed);
      return listed === directory && !names.includes(name) ? [...names, name].sort() : names;
    },
    paths: async (listed: string) => {
      const paths = await content.paths(listed);
      return pathsUnder(paths.includes(target) ? paths : [...paths, target], listed);
    },
    holds: async (wanted: string) => wanted === target || content.holds(wanted),
  });
}

/**
 * Compile the content with the course document `file` (its images from `imagesDirectory`, by default the `images`
 * directory beside its directory) through the authoring core: the compiled course, its admitted document and saved
 * image inputs, and the compiled content.
 */
export async function loadCourse(file: string, imagesDirectory?: string) {
  const store = await courseFileStore(file, imagesDirectory ?? path.resolve(path.dirname(file), '../images'));
  const content = requireCompiled(await compileContent(store));
  const id = courseFileId(file),
    places = await readContentPlaces(store);
  const document = readCourseDocumentBytes(await store.read(coursePath(places, id)), file);
  if (!document.ok) throw new AuthoringError(document.diagnostics);
  const images = await readCourseImages(courseImageNames(document.value), (name) =>
    store.read(imagePath(places, name.slice(0, -'.json'.length))),
  );
  return {
    document: document.value,
    course: content.courses.find((course) => course.id === id)!,
    images,
    materials: content.materials,
    content,
  };
}
/** Where the course command writes an edited document, open from before the document is read until it is disposed. */
export interface CourseOutput extends Disposable {
  write(document: Json): Promise<void>;
}

/**
 * Open the course command's `--out`, before it reads the document it edits; none is null. A file under `content/` is a
 * change of the content like any command's (`openContent`), so only an author's; any other file is written alone.
 */
export async function openCourseOutput(file: string | undefined): Promise<CourseOutput | null> {
  if (file === undefined) return null;
  const bytes = (document: Json) => new TextEncoder().encode(formatSavedJson(savedCourseDocument(document)));
  const saved = await pathInContent(file);
  if (saved === null)
    return { write: (document) => atomicWrite(path.resolve(file), bytes(document)), [Symbol.dispose]() {} };
  requireInput(
    contentWriter(saved) === 'author',
    '/arguments/--out',
    `content/${saved} is written by the ${contentWriter(saved)} alone`,
  );
  const content = await openContent('npm run course', 'author');
  return {
    write: (document) => content.apply([{ path: saved, bytes: bytes(document) }]),
    [Symbol.dispose]: () => content[Symbol.dispose](),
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
async function pathInContent(file: string): Promise<string | null> {
  const within = path.relative(await realPath(fileURLToPath(CONTENT_ROOT)), await realPath(path.resolve(file)));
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
