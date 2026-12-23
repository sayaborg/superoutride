/**
 * The single admission toolkit for authored formats. Readers check JSON value shapes and throw one
 * expected-error type addressed by a JSON Pointer; `admit` attaches the document and returns a result.
 * Semantic checks stay with each format and report through the same error. Admission stops at the
 * first failure.
 */

import type { WorkSlices } from './work-slices.js';

/** Shape-level codes shared by every authored format; formats add their own semantic codes. */
export type AdmissionCode =
  | 'invalid_shape'
  | 'unsupported_feature'
  | 'invalid_numeric_domain'
  | 'invalid_value'
  | 'resource_limit'
  | 'duplicate_id'
  | 'unresolved_reference'
  | 'unsupported_format'
  | 'unsupported_version';

export interface AdmissionDiagnostic<Code extends string = AdmissionCode> {
  readonly kind: 'input';
  readonly code: Code;
  /** Delivered document path or authoring file; empty when the caller supplied none. */
  readonly document: string;
  /** JSON Pointer into the document; empty means the root. */
  readonly path: string;
  readonly message: string;
}

export type AdmissionResult<T, D = AdmissionDiagnostic<string>> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly diagnostics: readonly D[] };

/** Expected authored-content failure. Other exceptions are internal faults and propagate. */
export class AdmissionError<Code extends string = AdmissionCode> extends Error {
  readonly code: Code;
  readonly path: string;
  constructor(code: Code, path: string, message: string) {
    super(message);
    this.code = code;
    this.path = path;
  }
}

export function requireAdmission<Code extends string = AdmissionCode>(
  condition: boolean,
  code: Code,
  path: string,
  message: string,
): asserts condition {
  if (!condition) throw new AdmissionError(code, path, message);
}

/** Read one document; only admission errors become diagnostics, and no partial product is published. */
export function admit<T>(document: string, read: () => T): AdmissionResult<T, AdmissionDiagnostic<string>> {
  try {
    return Object.freeze({ ok: true as const, value: read() });
  } catch (error) {
    if (!(error instanceof AdmissionError)) throw error;
    return Object.freeze({ ok: false as const, diagnostics: Object.freeze([admissionDiagnostic(error, document)]) });
  }
}

function admissionDiagnostic<Code extends string>(
  error: AdmissionError<Code>,
  document: string,
): AdmissionDiagnostic<Code> {
  return Object.freeze({
    kind: 'input' as const,
    code: error.code,
    document,
    path: error.path,
    message: error.message,
  });
}

/** RFC 6901 reference token. */
function pointerToken(key: string): string {
  return key.replaceAll('~', '~0').replaceAll('/', '~1');
}

/** A slash-separated field path relative to a record, without a leading slash, as a JSON Pointer. */
export function relativePointer(path: string, base = ''): string {
  return `${base}/${path.split('/').map(pointerToken).join('/')}`;
}

// ---------------------------------------------------------------- Shape readers

/** A JSON object: not an array, and with the plain object prototype or none. */
function isJsonObject(value: unknown): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value))
  );
}

/** A plain JSON object with exactly these fields, and any of the `optional` ones. */
export function readRecord(
  value: unknown,
  path: string,
  fields: readonly string[],
  optional: readonly string[] = [],
): Record<string, unknown> {
  if (!isJsonObject(value)) throw new AdmissionError('invalid_shape', path, 'Expected a JSON object');
  for (const key of Object.keys(value))
    if (!fields.includes(key) && !optional.includes(key))
      throw new AdmissionError('unsupported_feature', `${path}/${pointerToken(key)}`, `Unknown field ${key}`);
  for (const key of fields)
    if (!Object.hasOwn(value, key))
      throw new AdmissionError('invalid_shape', `${path}/${pointerToken(key)}`, `Missing required field ${key}`);
  return value;
}

/** A JSON object used as a name-keyed dictionary; each name is a nonempty trimmed string. */
export function readDictionary<T>(
  value: unknown,
  path: string,
  read: (value: unknown, path: string, name: string) => T,
): Readonly<Record<string, T>> {
  if (!isJsonObject(value)) throw new AdmissionError('invalid_shape', path, 'Expected a JSON object of named entries');
  return Object.freeze(
    Object.fromEntries(
      Object.entries(value).map(([name, entry]) => {
        const at = `${path}/${pointerToken(name)}`;
        requireAdmission(
          !!name.trim() && name === name.trim(),
          'invalid_value',
          at,
          'Expected a nonempty trimmed name',
        );
        return [name, read(entry, at, name)];
      }),
    ),
  );
}

export function readString(
  value: unknown,
  path: string,
  {
    maxLength = Infinity,
    pattern,
    patternMessage,
  }: { maxLength?: number; pattern?: RegExp; patternMessage?: string } = {},
): string {
  if (typeof value !== 'string' || !value.trim() || value !== value.trim())
    throw new AdmissionError('invalid_shape', path, 'Expected a nonempty string without surrounding whitespace');
  if (value.length > maxLength)
    throw new AdmissionError('resource_limit', path, `String exceeds ${maxLength} code units`);
  if (pattern && !pattern.test(value))
    throw new AdmissionError('invalid_value', path, patternMessage ?? `Expected ${pattern}`);
  return value;
}

export function readBoolean(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') throw new AdmissionError('invalid_shape', path, 'Expected a boolean');
  return value;
}

/** A finite number within the stated domain; negative zero reads as zero. */
export function readNumber(
  value: unknown,
  path: string,
  {
    min = -Infinity,
    max = Infinity,
    exclusiveMin = false,
    exclusiveMax = false,
    integer = false,
  }: { min?: number; max?: number; exclusiveMin?: boolean; exclusiveMax?: boolean; integer?: boolean } = {},
): number {
  if (typeof value !== 'number') throw new AdmissionError('invalid_shape', path, 'Expected a number');
  if (
    !Number.isFinite(value) ||
    (exclusiveMax ? value >= max : value > max) ||
    (exclusiveMin ? value <= min : value < min)
  )
    throw new AdmissionError(
      'invalid_numeric_domain',
      path,
      `Expected a finite number in ${exclusiveMin ? '(' : '['}${min}, ${max}${exclusiveMax ? ')' : ']'}`,
    );
  if (integer && !Number.isInteger(value))
    throw new AdmissionError('invalid_numeric_domain', path, 'Expected an integer');
  return Object.is(value, -0) ? 0 : value;
}

/** Each of `keys` of an admitted record at `path`, read by `read` at its own pointer, under its name. */
export function readFields<K extends string, T>(
  record: Record<string, unknown>,
  keys: readonly K[],
  path: string,
  read: (value: unknown, path: string) => T,
): Record<K, T> {
  return Object.fromEntries(keys.map((key) => [key, read(record[key], `${path}/${key}`)])) as Record<K, T>;
}

/** Each of `keys` of an admitted record, read as a number (`readFields`). */
export const readNumbers = <K extends string>(
  record: Record<string, unknown>,
  keys: readonly K[],
  path: string,
): Record<K, number> => readFields(record, keys, path, (value, at) => readNumber(value, at));

/** One of `allowed`: a value that is not a string is `invalid_shape`, a string not allowed `invalid_value`. */
export function readEnum<T extends string>(value: unknown, allowed: readonly T[], path: string): T {
  if (typeof value !== 'string') throw new AdmissionError('invalid_shape', path, 'Expected a string');
  if (!allowed.includes(value as T))
    throw new AdmissionError('invalid_value', path, `Expected one of ${allowed.join(', ')}`);
  return value as T;
}

/** The bounds an admitted array's length keeps. */
export interface ArrayLimits {
  readonly min?: number;
  readonly max?: number;
  readonly length?: number;
}

function requireArray(value: unknown, path: string, { min = 0, max = Infinity, length }: ArrayLimits): unknown[] {
  if (!Array.isArray(value)) throw new AdmissionError('invalid_shape', path, 'Expected an array');
  if (value.length > max) throw new AdmissionError('resource_limit', path, `At most ${max} entries are admitted`);
  if (value.length < min) throw new AdmissionError('invalid_shape', path, `Expected at least ${min} entries`);
  if (length !== undefined && value.length !== length)
    throw new AdmissionError('invalid_shape', path, `Expected exactly ${length} entries`);
  return value as unknown[];
}

export function readArray<T>(
  value: unknown,
  path: string,
  read: (value: unknown, path: string) => T,
  limits: ArrayLimits = {},
): readonly T[] {
  return Object.freeze(Array.from(requireArray(value, path, limits), (item, index) => read(item, `${path}/${index}`)));
}

/**
 * `readArray` in steps: it yields after each entry, so admission sliced between them can pause there
 * (`admitInSlices`). Its value is `readArray`'s.
 */
export function* readArraySteps<T>(
  value: unknown,
  path: string,
  read: (value: unknown, path: string) => T,
  limits: ArrayLimits = {},
): Generator<void, readonly T[]> {
  const items = requireArray(value, path, limits),
    result: T[] = [];
  for (let index = 0; index < items.length; index++) {
    result.push(read(items[index], `${path}/${index}`));
    yield;
  }
  return Object.freeze(result);
}

/** Admission steps run through at once: their value, as a reader returns it. */
export function throughSteps<T>(steps: Iterator<void, T>): T {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** `admit` of admission steps, pausing between them whenever `slices` is due. */
export async function admitInSlices<T>(
  document: string,
  steps: Iterator<void, T>,
  slices: WorkSlices,
): Promise<AdmissionResult<T, AdmissionDiagnostic<string>>> {
  try {
    for (;;) {
      const step = steps.next();
      if (step.done) return Object.freeze({ ok: true as const, value: step.value });
      if (slices.due()) await slices.pause();
    }
  } catch (error) {
    if (!(error instanceof AdmissionError)) throw error;
    return Object.freeze({ ok: false as const, diagnostics: Object.freeze([admissionDiagnostic(error, document)]) });
  }
}

/** An array of records whose `id` values are unique within it. */
export function readIdentified<T extends { readonly id: string }>(
  value: unknown,
  path: string,
  read: (value: unknown, path: string) => T,
  options: { min?: number; max?: number } = {},
): readonly T[] {
  const seen = new Set<string>();
  return readArray(
    value,
    path,
    (item, at) => {
      const result = read(item, at);
      if (seen.has(result.id))
        throw new AdmissionError('duplicate_id', `${at}/id`, `Duplicate ID ${JSON.stringify(result.id)} in ${path}`);
      seen.add(result.id);
      return result;
    },
    options,
  );
}

/** A versioned document root: format and version are checked before the current schema's fields. */
export function readDocument(
  value: unknown,
  fields: readonly string[],
  format: string,
  version: number,
): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    throw new AdmissionError('invalid_shape', '', 'Expected a JSON object');
  readHeader(value as Record<string, unknown>, format, version);
  return readRecord(value, '', fields);
}

/** Format identity: the format field names the reader, the version field its one admitted version. */
function readHeader(record: Record<string, unknown>, format: string, version: number): void {
  if (record.format !== format) throw new AdmissionError('unsupported_format', '/format', `Expected ${format}`);
  if (record.version !== version)
    throw new AdmissionError('unsupported_version', '/version', `Expected ${format} version ${version}`);
}

/** Objects this helper has frozen together with everything they own. */
const deeplyFrozen = new WeakSet<object>();

/**
 * The one recursive freeze: a value and every object it owns, a cycle ending where it began. A part frozen by an
 * earlier call is not walked again; objects frozen only shallowly elsewhere are. A Map, a Set and a typed array cannot
 * be frozen, and a value that owns one is refused whole (`TypeError`), nothing of it frozen: a Map is published through
 * `readonlyMap`, a typed array as its owner states.
 */
export function deepFreeze<T>(value: T): T {
  const owned = new Set<object>();
  const visit = (part: unknown): void => {
    if (part === null || typeof part !== 'object' || deeplyFrozen.has(part) || owned.has(part)) return;
    if (part instanceof Map || part instanceof Set || ArrayBuffer.isView(part))
      throw new TypeError(`deepFreeze cannot freeze a ${part.constructor.name}`);
    owned.add(part);
    Object.values(part).forEach(visit);
  };
  visit(value);
  for (const part of owned) deeplyFrozen.add(Object.freeze(part));
  return value;
}

/**
 * The read-only boundary of a published Map: a frozen view of its own copy of the entries it was given, with
 * `ReadonlyMap`'s reads and no write, so neither its reader nor the giver's map can change it. Its values are published
 * as they are.
 */
export class ReadonlyMapView<K, V> implements ReadonlyMap<K, V> {
  readonly #map: Map<K, V>;
  constructor(entries: Iterable<readonly [K, V]>) {
    this.#map = new Map(entries);
    Object.freeze(this);
  }
  get size() {
    return this.#map.size;
  }
  get(key: K) {
    return this.#map.get(key);
  }
  has(key: K) {
    return this.#map.has(key);
  }
  keys() {
    return this.#map.keys();
  }
  values() {
    return this.#map.values();
  }
  entries() {
    return this.#map.entries();
  }
  forEach(callback: (value: V, key: K, map: ReadonlyMap<K, V>) => void, thisArg?: unknown) {
    this.#map.forEach((value, key) => callback.call(thisArg, value, key, this));
  }
  [Symbol.iterator]() {
    return this.#map.entries();
  }
}
Object.freeze(ReadonlyMapView.prototype);

/** A published Map's read-only view (`ReadonlyMapView`). */
export const readonlyMap = <K, V>(entries: Iterable<readonly [K, V]>): ReadonlyMap<K, V> =>
  new ReadonlyMapView(entries);

// ---------------------------------------------------------------- Relative domain paths

/**
 * Expected authored-domain rejection raised by compilers below the document boundary. Paths are
 * slash-separated fields relative to the supplied record, without a leading slash.
 */
export class DefinitionDomainError extends RangeError {
  constructor(
    readonly path: string,
    message: string,
  ) {
    super(message);
  }
}

/** Refuse a definition at `path` unless `condition` holds. */
export function requireDefinition(condition: boolean, path: string, message: string): asserts condition {
  if (!condition) throw new DefinitionDomainError(path, message);
}

/** Refuse `record` at the first of its `fields` that is not finite and above 0. */
export function requirePositive<K extends string>(record: Readonly<Record<K, number>>, fields: readonly K[]): void {
  for (const field of fields)
    requireDefinition(record[field] > 0 && record[field] < Infinity, field, `${field} must be finite and > 0`);
}

/** Translate nested or derived inputs to the caller's record; unexpected failures propagate. */
export function withDefinitionPath<T>(
  compile: () => T,
  locate: ((path: string) => string) | Readonly<Record<string, string>>,
): T {
  try {
    return compile();
  } catch (error) {
    if (!(error instanceof DefinitionDomainError)) throw error;
    const path = typeof locate === 'function' ? locate(error.path) : locate[error.path];
    if (!path) throw new Error(`Unmapped definition field: ${error.path}`, { cause: error });
    throw new DefinitionDomainError(path, error.message);
  }
}

/** The document boundary: a relative domain error becomes an admission error at its JSON Pointer. */
export function admitDomain<T>(
  compile: () => T,
  locate: (path: string) => string = (path) => relativePointer(path),
): T {
  try {
    return compile();
  } catch (error) {
    if (!(error instanceof DefinitionDomainError)) throw error;
    throw new AdmissionError('invalid_value', locate(error.path), error.message);
  }
}
