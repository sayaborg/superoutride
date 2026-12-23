import { FORMAT_STEP_METERS } from '../../src/course/course-coordinate-domain.js';
import { readCourseDocument, readRepeatElement, REPEATED_LISTS } from '../../src/course/course-document.js';
import type { CourseJoints } from '../../src/course/course-geometry.js';
import { courseElementLeaves, expansionWork, type RepeatDocument } from '../../src/course/course-repeat.js';
import { COURSE_DOCUMENT_LIMITS } from '../../src/course/course-limits.js';
import { admit } from '../../src/core/admission.js';
import type { CourseChange } from './course-edits.js';
import {
  createSectionPlan,
  lineAt,
  readCourseSection,
  referableLines,
  type LateralTarget,
  type ResolvedLine,
  type SectionStructure,
  type CourseElement,
} from './course-structure.js';
import { valueAt, withValue, type Json } from './json-pointer.js';
import { computedValue, withNormalizedPositions } from './course-joints.js';

/**
 * An operation that changes how part of a course is written, always one an author chooses: the new document, each
 * changed value, and how far any resolved point or line of the Section moves (`shift`, metres; 0 when the course
 * resolves the same), or why it cannot be made.
 */
export type CourseFormResult =
  | {
      readonly ok: true;
      readonly document: Json;
      readonly changes: readonly CourseChange[];
      readonly shift: number;
    }
  | CourseFormRefusal;
interface CourseFormRefusal {
  readonly ok: false;
  readonly reason: string;
  readonly pointer?: string;
}

/** The refusal a reading's first diagnostic makes, at its Pointer (`otherwise` where it has none). */
const refusedBy = (
  [first]: readonly { readonly message: string; readonly path?: string }[],
  otherwise: string,
): CourseFormRefusal => ({ ok: false, reason: first!.message, pointer: first!.path || otherwise });

/**
 * Why `edited`, made from `document` by an operation, is not taken: a course that admits stays one that admits, else the
 * format's diagnostic. A draft that does not admit is changed as it is.
 */
export function admissionLost(document: Json, edited: Json): CourseFormRefusal | null {
  const read = readCourseDocument(edited);
  return read.ok || !readCourseDocument(document).ok ? null : refusedBy(read.diagnostics, '');
}

/** The Section list a list's Pointer is, or is a repeat's elements within, where elements may repeat; else null. */
export function repeatedList(pointer: string): keyof typeof REPEATED_LISTS | null {
  const [, name] = /^\/sections\/\d+\/(\w+)(?:\/\d+\/elements)*$/.exec(pointer) ?? [];
  return name !== undefined && Object.hasOwn(REPEATED_LISTS, name) ? (name as keyof typeof REPEATED_LISTS) : null;
}

type JsonRecord = { [key: string]: Json };
const isRecord = (value: Json | undefined): value is JsonRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isPosition = (value: Json | undefined): value is { joint: string; offset: number } =>
  isRecord(value) &&
  typeof value.joint === 'string' &&
  typeof value.offset === 'number' &&
  Object.keys(value).length === 2;

/** Every Position in a value moved `ds` along its Section, as a repeat's copy is (`offset` + ds, the joint kept). */
function shiftedPositions(value: Json, ds: number): Json {
  if (ds === 0) return value;
  if (isPosition(value)) return { joint: value.joint, offset: value.offset + ds };
  if (Array.isArray(value)) return value.map((item) => shiftedPositions(item, ds));
  if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shiftedPositions(v, ds)]));
  return value;
}

/**
 * A value's Positions resolved on its Section's ruler (m), in order, and the value with each Position blanked and its
 * fields in one order whatever order they are written in: what else it is. Null when a Position names no joint of the
 * Section.
 */
function positionsOf(value: Json, joints: CourseJoints): { stations: number[]; rest: string } | null {
  const stations: number[] = [];
  let resolved = true;
  const strip = (v: Json): Json => {
    if (isPosition(v)) {
      const station = joints.stations.get(v.joint);
      if (station === undefined) resolved = false;
      else stations.push(station + v.offset);
      return {};
    }
    if (Array.isArray(v)) return v.map(strip);
    if (isRecord(v))
      return Object.fromEntries(
        Object.keys(v)
          .sort()
          .map((k) => [k, strip(v[k]!)]),
      );
    return v;
  };
  const rest = JSON.stringify(strip(value));
  return resolved ? { stations, rest } : null;
}

/** The Section a Pointer is in: its index and Pointer. */
function sectionOf(pointer: string) {
  const match = /^\/sections\/(0|[1-9][0-9]*)(?=\/|$)/.exec(pointer);
  return match ? { index: Number(match[1]), pointer: match[0] } : null;
}

/** The parent array and index of an array item's Pointer. */
function itemOf(document: Json, pointer: string) {
  const at = pointer.lastIndexOf('/');
  const parent = pointer.slice(0, at),
    index = pointer.slice(at + 1);
  const list = valueAt(document, parent);
  return Array.isArray(list) && /^(0|[1-9][0-9]*)$/.test(index) && Number(index) < list.length
    ? { parent, list, index: Number(index) }
    : null;
}

/** The stations a change can move anything at, as `[from, to]`. */
export type Reach = readonly [number, number];

/**
 * The greatest lateral difference of two lines along one ruler, at either's vertices (within `reach`); a line that starts
 * or ends elsewhere moves by at least that distance.
 */
export function lineShift(a: ResolvedLine, b: ResolvedLine, reach: Reach | null = null): number {
  if (!a.length || !b.length) return a.length === b.length ? 0 : Infinity;
  let shift = Math.max(Math.abs(a[0]!.at.s - b[0]!.at.s), Math.abs(a.at(-1)!.at.s - b.at(-1)!.at.s));
  for (const [from, to] of [
    [a, b],
    [b, a],
  ] as const)
    for (const vertex of from) {
      if (reach && (vertex.at.s < reach[0] || vertex.at.s > reach[1])) continue;
      const l = lineAt(to, vertex.at.s);
      if (l !== null) shift = Math.max(shift, Math.abs(l - vertex.l));
    }
  return shift;
}

/**
 * A measured shift as form and cleaning operations report it: one within `FORMAT_STEP_METERS`, the format's step,
 * is none: lengths that differ by less are the same.
 */
export const readShift = (shift: number) => (shift <= FORMAT_STEP_METERS ? 0 : shift);

/**
 * How far one element's written Positions move along the road between two readings, every one of them (a weather
 * stretch's end as its start), by `distance` between two stations: along the one ruler, unless told otherwise.
 */
export function stationShift(
  a: CourseElement,
  b: CourseElement,
  distance = (s: number, other: number) => Math.abs(s - other),
): number {
  let shift = 0;
  for (const [field, { s }] of Object.entries(a.positions)) {
    const other = b.positions[field]?.s ?? null;
    if (s !== null && other !== null) shift = Math.max(shift, distance(s, other));
    else if (s !== other) return Infinity;
  }
  return shift;
}

/** Whether two readings of an element resolve the same of it: where one lacks what the other has, its move is unknown. */
export function resolveAlike(a: CourseElement, b: CourseElement): boolean {
  const lines = Object.keys(a.lines);
  return (
    (a.x === null) === (b.x === null) &&
    (a.y === null) === (b.y === null) &&
    Object.entries(a.laterals).every(([field, { l }]) => (l === null) === ((b.laterals[field]?.l ?? null) === null)) &&
    lines.length === Object.keys(b.lines).length &&
    lines.every((key) => b.lines[key])
  );
}

/**
 * How far a Section's resolved elements move from one reading to another, pair by pair in their order (repeats as
 * expanded): plan points, stations, heights of the profile and resolved lines. Infinity when it is unknown: the readings
 * do not pair up (an element is added or removed), or one resolves what the other does not (`resolveAlike`).
 */
export function sectionShift(before: SectionStructure, after: SectionStructure): number {
  const leaves = (s: SectionStructure) => s.elements.filter((e) => e.kind !== 'repeat');
  const a = leaves(before),
    b = leaves(after);
  if (a.length !== b.length || a.some((e, i) => e.kind !== b[i]!.kind || !resolveAlike(e, b[i]!))) return Infinity;
  let shift = 0;
  a.forEach((e, i) => {
    const f = b[i]!;
    if (e.x !== null && f.x !== null) shift = Math.max(shift, Math.hypot(e.x - f.x, e.z! - f.z!));
    shift = Math.max(shift, stationShift(e, f));
    if (e.y !== null && f.y !== null) shift = Math.max(shift, Math.abs(e.y - f.y));
    for (const [key, line] of Object.entries(e.lines)) shift = Math.max(shift, lineShift(line, f.lines[key]!));
  });
  return shift;
}

/**
 * A form result whose shift is measured, the Section read before and after, with its Positions measured from their
 * nearest joints; refused when a course that admitted no longer would (`admissionLost`), and when the shift is unknown,
 * at what no longer resolves.
 */
function measured(document: Json, edited: Json, section: number, edits: CourseChange[]): CourseFormResult {
  const { document: next, changes } = withNormalizedPositions(document, edited, edits);
  const lost = admissionLost(document, next);
  if (lost) return lost;
  const before = readCourseSection(document, section).structure,
    after = readCourseSection(next, section).structure;
  const shift = sectionShift(before, after);
  if (!Number.isFinite(shift)) {
    const had = new Set(before.elements.map((e) => e.problem?.pointer));
    const problem = after.elements.find((e) => e.problem && !had.has(e.problem.pointer))?.problem;
    return problem
      ? { ok: false, reason: problem.message, pointer: problem.pointer }
      : { ok: false, reason: `Section ${section} reads only in part, so its move cannot be measured` };
  }
  return { ok: true, document: next, changes, shift: readShift(shift) };
}

/**
 * Explode a repeat into the single elements it stands for, in place: each copy is the repeat's elements with every
 * Position moved by its index × `every`, as the course expands it. A repeat inside becomes `count` repeats, one level at
 * a time. The repeat alone is read as the format reads it, whatever else the document holds, and it is exploded only
 * where its list has room for the copies and all it stands for, the repeats inside expanded, is within what a course
 * expands: both are counted before anything is copied.
 */
export function explodeCourseRepeat(document: Json, pointer: string): CourseFormResult {
  const before = valueAt(document, pointer);
  const item = itemOf(document, pointer);
  const section = sectionOf(pointer);
  const list = item && repeatedList(item.parent);
  if (!isRecord(before) || before.kind !== 'repeat' || !list || !section)
    return { ok: false, reason: `${pointer} is not a repeat` };
  const most = REPEATED_LISTS[list];
  const read = admit('', () => readRepeatElement(before, pointer, most, (value) => value as JsonRecord));
  if (!read.ok) return refusedBy(read.diagnostics, pointer);
  const repeat = read.value as RepeatDocument<JsonRecord>;
  const entries = item.list.length - 1 + repeat.count * repeat.elements.length;
  if (entries > most)
    return {
      ok: false,
      reason: `Exploded, ${item.parent} would hold ${entries} elements; at most ${most} are admitted`,
      pointer: `${pointer}/count`,
    };
  const expanded = admit('', () => {
    const leaves = courseElementLeaves([repeat], item.parent, expansionWork(COURSE_DOCUMENT_LIMITS.stripExpansion));
    while (!leaves.next().done);
  });
  if (!expanded.ok) return { ok: false, reason: expanded.diagnostics[0]!.message, pointer: `${pointer}/count` };
  const copies = Array.from({ length: repeat.count }, (_, k) =>
    repeat.elements.map((element) => shiftedPositions(element as Json, k * repeat.every)),
  ).flat();
  const next = withValue(document, item.parent, [
    ...item.list.slice(0, item.index),
    ...copies,
    ...item.list.slice(item.index + 1),
  ]);
  return measured(document, next, section.index, [
    { pointer, before, after: undefined },
    ...copies.map((copy, i) => ({ pointer: `${item.parent}/${item.index + i}`, before: undefined, after: copy })),
  ]);
}

/**
 * Combine elements of one list into a repeat. They must be a block repeated at one spacing: one element (taken in station
 * order) or several (taken in list order), each copy the same, whatever order its fields are written in, but for its
 * Positions, whose stations on the Section's ruler step by `every` whatever joints they are measured from. The repeat
 * holds the first block and takes the place of the first element in the list; its Positions are then measured from
 * their nearest joints. In a Strip list, whose order decides which Strip overwrites which, the elements must stand
 * together: one between them is refused at its Pointer. With a tolerance, steps within it are evened out; with 0, only
 * steps equal at the written precision (`computedValue`) combine. A list that takes no repeat is refused. The shift is
 * every form operation's.
 */
export function combineCourseElements(document: Json, pointers: readonly string[], tolerance = 0): CourseFormResult {
  if (pointers.length < 2) return { ok: false, reason: 'Combine needs at least two elements' };
  if (!(tolerance >= 0)) return { ok: false, reason: 'The tolerance must be 0 or more' };
  const items = pointers.map((pointer) => itemOf(document, pointer));
  const parent = items[0]?.parent;
  if (!sectionOf(pointers[0]!) || items.some((item) => !item || item.parent !== parent))
    return { ok: false, reason: 'Combine needs elements of one list' };
  if (!repeatedList(parent!)) return { ok: false, reason: `${parent} takes no repeat`, pointer: parent! };
  if (new Set(pointers).size !== pointers.length) return { ok: false, reason: 'An element is chosen twice' };
  const list = items[0]!.list;
  const section = sectionOf(pointers[0]!)!;
  const { plan } = createSectionPlan(valueAt(document, section.pointer) as never, section.pointer);
  if (!plan) return { ok: false, reason: `The plan of ${section.pointer} does not compile` };
  const listed: { index: number; value: Json; stations: number[]; rest: string }[] = [];
  for (const item of items) {
    const positions = positionsOf(list[item!.index]!, plan.joints);
    if (!positions)
      return { ok: false, reason: `A Position of ${parent}/${item!.index} names no joint of its Section` };
    listed.push({ index: item!.index, value: list[item!.index]!, ...positions });
  }
  listed.sort((a, b) => a.index - b.index);
  if (listed.some((r) => !r.stations.length)) return { ok: false, reason: 'Every element needs a Position' };
  // Later Strips overwrite earlier ones.
  if (repeatedList(parent!) === 'strips') {
    const between = listed.findIndex((r, i) => i > 0 && r.index !== listed[i - 1]!.index + 1);
    if (between > 0) {
      const pointer = `${parent}/${listed[between - 1]!.index + 1}`;
      return {
        ok: false,
        reason: `${pointer} stands between the chosen Strips, whose order decides which overwrites which`,
        pointer,
      };
    }
  }
  const byStation = [...listed].sort((a, b) => a.stations[0]! - b.stations[0]!);
  // The shortest block that repeats: copy k of block element j is element j moved k × every.
  const count = listed.length;
  let best: { block: typeof listed; copies: number; every: number } | null = null;
  for (let size = 1; size < count && !best; size++) {
    if (count % size) continue;
    const records = size === 1 ? byStation : listed;
    const block = records.slice(0, size);
    if (records.some((r, i) => r.rest !== block[i % size]!.rest)) continue;
    const copies = count / size;
    // How far the copies' stations stray from even steps of `every`: with no tolerance, only steps equal to the written
    // precision count.
    const deviation = (every: number) => {
      let most = 0;
      records.forEach((record, i) =>
        record.stations.forEach((station, j) => {
          const expected = block[i % size]!.stations[j]! + Math.floor(i / size) * every;
          most = Math.max(
            most,
            tolerance === 0
              ? computedValue(station) === computedValue(expected)
                ? 0
                : Infinity
              : Math.abs(station - expected),
          );
        }),
      );
      return most;
    };
    // The spacing: the first step (its floating-point noise dropped), or the mean step.
    const step = records[size]!.stations[0]! - block[0]!.stations[0]!,
      mean = (records[count - size]!.stations[0]! - block[0]!.stations[0]!) / (copies - 1);
    const every = [Number(step.toPrecision(12)), step, computedValue(mean), mean].reduce((a, b) =>
      deviation(b) < deviation(a) ? b : a,
    );
    if (every > 0 && deviation(every) <= tolerance) best = { block, copies, every };
  }
  if (!best)
    return {
      ok: false,
      reason:
        tolerance === 0
          ? 'The elements are not one block repeated exactly at one spacing'
          : 'The elements are not one block repeated at one spacing within the tolerance',
    };
  const repeat = { kind: 'repeat', every: best.every, count: best.copies, elements: best.block.map((r) => r.value) };
  const at = listed[0]!.index;
  const chosen = new Set(listed.map((r) => r.index));
  const next = withValue(
    document,
    parent!,
    list.flatMap((value, i) => (i === at ? [repeat] : chosen.has(i) ? [] : [value])),
  );
  return measured(document, next, section.index, [
    ...listed.map((r) => ({ pointer: `${parent}/${r.index}`, before: r.value, after: undefined })),
    { pointer: `${parent}/${at}`, before: undefined, after: repeat },
  ]);
}

/** The element at a Pointer in a Section's reading, its first copy when repeated. */
function elementAt(document: Json, pointer: string) {
  const section = sectionOf(pointer);
  if (!section) return null;
  const read = readCourseSection(document, section.index);
  const element = read.structure.elements.find((e) => e.pointer === pointer && e.point === 'authored');
  return element ? { section, read, element } : null;
}

/**
 * Bind an absolute lateral to a line: a Boundary, or a lane's edge or centre, its offset giving the same lateral at the
 * element's station; between knots the lateral then follows the line.
 */
export function bindCourseLateral(
  document: Json,
  pointer: string,
  field: string,
  target: LateralTarget,
): CourseFormResult {
  const found = elementAt(document, pointer);
  const lateral = found?.element.laterals[field];
  if (!found || !lateral) return { ok: false, reason: `${pointer} has no lateral ${field}` };
  if (lateral.form !== 'absolute') return { ok: false, reason: `${pointer}/${field} is already a reference` };
  if (!lateral.referable) return { ok: false, reason: `${pointer}/${field} is written as a number alone` };
  const line = referableLines(found.read.structure).find((candidate) =>
    'boundary' in target
      ? 'boundary' in candidate.target && candidate.target.boundary === target.boundary
      : 'lane' in candidate.target && candidate.target.lane === target.lane && candidate.target.side === target.side,
  );
  if (!line)
    return {
      ok: false,
      reason: `No line ${'boundary' in target ? target.boundary : `lane ${target.lane} ${target.side}`} in this Section`,
    };
  if ('boundary' in target && pointer.startsWith(`${line.pointer}/`))
    return { ok: false, reason: 'A Boundary cannot refer to itself' };
  const s = found.element.s;
  const at = s === null ? null : lineAt(line.line, s);
  if (at === null) return { ok: false, reason: `${line.name} does not reach the element's station` };
  const after = { ...target, offset: computedValue(lateral.value - at) };
  const next = withValue(document, `${pointer}/${field}`, after);
  return measured(document, next, found.section.index, [
    { pointer: `${pointer}/${field}`, before: lateral.value, after },
  ]);
}

/**
 * Unbind a reference lateral: it becomes the absolute number it resolves to at the element's station. Between knots, a
 * line that followed its Boundary then runs straight: that is the shift.
 */
export function unbindCourseLateral(document: Json, pointer: string, field: string): CourseFormResult {
  const found = elementAt(document, pointer);
  const lateral = found?.element.laterals[field];
  if (!found || !lateral) return { ok: false, reason: `${pointer} has no lateral ${field}` };
  if (lateral.form === 'absolute') return { ok: false, reason: `${pointer}/${field} is already absolute` };
  if (lateral.l === null) return { ok: false, reason: `${pointer}/${field} does not resolve` };
  const before = valueAt(document, `${pointer}/${field}`);
  const after = computedValue(lateral.l);
  const next = withValue(document, `${pointer}/${field}`, after);
  return measured(document, next, found.section.index, [{ pointer: `${pointer}/${field}`, before, after }]);
}
