import { FORMAT_STEP_METERS } from '../../src/course/course-coordinate-domain.js';
import { courseBoundaryAt } from '../../src/course/course-boundaries.js';
import { readCourseDocument } from '../../src/course/course-document.js';
import type { CourseJoints } from '../../src/course/course-geometry.js';
import type { CourseChange } from './course-edits.js';
import {
  createSectionPlan,
  readCourseSection,
  referableLines,
  type LateralTarget,
  type ResolvedLine,
  type SectionStructure,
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
  | { readonly ok: false; readonly reason: string; readonly pointer?: string };

/** A Strip list, a Section's or a wall's, or a repeat's elements within one: later Strips overwrite earlier ones. */
const ORDERED_LIST = /\/strips(?:\/(?:0|[1-9][0-9]*)\/elements)*$/;

type JsonRecord = { [key: string]: Json };
const isRecord = (value: Json | undefined): value is JsonRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isPosition = (value: Json | undefined): value is { joint: string; offset: number } =>
  isRecord(value) &&
  typeof value.joint === 'string' &&
  typeof value.offset === 'number' &&
  Object.keys(value).length === 2;
const isRepeat = (value: Json | undefined): value is JsonRecord & { every: number; count: number; elements: Json[] } =>
  isRecord(value) &&
  value.kind === 'repeat' &&
  typeof value.every === 'number' &&
  typeof value.count === 'number' &&
  Array.isArray(value.elements);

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

/** A line's lateral at `s` by the course's own interpolation, or null outside it. */
function lineAt(line: ResolvedLine, s: number): number | null {
  if (line.length < 2 || s < line[0]!.s || s > line.at(-1)!.s)
    return line.length === 1 && s === line[0]!.s ? line[0]!.l : null;
  return courseBoundaryAt({ id: '', vertices: line.map((v) => ({ at: { s: v.s }, l: v.l })) }, s);
}

/** The greatest lateral difference of two lines where both exist, at either's vertices. */
function lineShift(a: ResolvedLine, b: ResolvedLine): number {
  let shift = 0;
  for (const [from, to] of [
    [a, b],
    [b, a],
  ] as const)
    for (const vertex of from) {
      const l = lineAt(to, vertex.s);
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
 * How far a Section's resolved elements move from one reading to another, pair by pair in their order (repeats as
 * expanded): plan points, stations where there is no plan point, heights of the profile and resolved lines. Null when
 * the readings do not pair up (an element is added or removed).
 */
export function sectionShift(before: SectionStructure, after: SectionStructure): number | null {
  const leaves = (s: SectionStructure) => s.elements.filter((e) => e.kind !== 'repeat');
  const a = leaves(before),
    b = leaves(after);
  if (a.length !== b.length || a.some((e, i) => e.kind !== b[i]!.kind)) return null;
  let shift = 0;
  a.forEach((e, i) => {
    const f = b[i]!;
    if (e.x !== null && f.x !== null) shift = Math.max(shift, Math.hypot(e.x - f.x, e.z! - f.z!));
    else if (e.s !== null && f.s !== null) shift = Math.max(shift, Math.abs(e.s - f.s));
    if (e.y !== null && f.y !== null) shift = Math.max(shift, Math.abs(e.y - f.y));
    for (const [key, line] of Object.entries(e.lines)) {
      const other = f.lines[key];
      if (other) shift = Math.max(shift, lineShift(line, other));
    }
  });
  return shift;
}

/**
 * A form result whose shift is measured, the Section read before and after, with its Positions measured from their
 * nearest joints.
 */
function measured(document: Json, edited: Json, section: number, edits: CourseChange[]): CourseFormResult {
  const { document: next, changes } = withNormalizedPositions(document, edited, edits);
  const shift = sectionShift(
    readCourseSection(document, section).structure,
    readCourseSection(next, section).structure,
  );
  if (shift === null) throw new Error('A form operation must keep its Section readings paired');
  return { ok: true, document: next, changes, shift: readShift(shift) };
}

/**
 * Explode a repeat into the single elements it stands for, in place: each copy is the repeat's elements with every
 * Position moved by its index × `every`, as the course expands it. A repeat inside becomes `count` repeats, one level at
 * a time.
 */
export function explodeCourseRepeat(document: Json, pointer: string): CourseFormResult {
  const repeat = valueAt(document, pointer);
  const item = itemOf(document, pointer);
  const section = sectionOf(pointer);
  if (!isRepeat(repeat) || !item || !section) return { ok: false, reason: `${pointer} is not a repeat` };
  const copies = Array.from({ length: repeat.count }, (_, k) =>
    repeat.elements.map((element) => shiftedPositions(element, k * repeat.every)),
  ).flat();
  const next = withValue(document, item.parent, [
    ...item.list.slice(0, item.index),
    ...copies,
    ...item.list.slice(item.index + 1),
  ]);
  return measured(document, next, section.index, [
    { pointer, before: repeat, after: undefined },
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
 * steps equal at the written precision (`computedValue`) combine. A course that admitted and would not admit with the
 * repeat (a list that takes none, too deep a nesting) is refused with the format's diagnostic. The shift is every form
 * operation's.
 */
export function combineCourseElements(document: Json, pointers: readonly string[], tolerance = 0): CourseFormResult {
  if (pointers.length < 2) return { ok: false, reason: 'Combine needs at least two elements' };
  if (!(tolerance >= 0)) return { ok: false, reason: 'The tolerance must be 0 or more' };
  const items = pointers.map((pointer) => itemOf(document, pointer));
  const parent = items[0]?.parent;
  if (!sectionOf(pointers[0]!) || items.some((item) => !item || item.parent !== parent))
    return { ok: false, reason: 'Combine needs elements of one list' };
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
  if (ORDERED_LIST.test(parent!)) {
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
  // Where a repeat may stand, and how deep, is the format's: a course that admitted must still admit.
  const combined = readCourseDocument(next);
  if (!combined.ok && readCourseDocument(document).ok) {
    const first = combined.diagnostics[0]!;
    return { ok: false, reason: first.message, pointer: ('path' in first ? first.path : undefined) ?? parent! };
  }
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

/** A seam as written: the Section the road leaves, the lane it leaves by, and the Section it enters. */
export interface WrittenSeam {
  readonly from: string;
  readonly lane: string;
  readonly to: string;
}

const seamName = (seam: WrittenSeam) => `${seam.from} → ${seam.to} (lane ${seam.lane})`;

/** The seams a document's Sections are written with, in order: each to the next, a circuit's last to its first. */
function writtenSeams(document: Json): WrittenSeam[] {
  const sections = (isRecord(document) && Array.isArray(document.sections) ? document.sections : []).filter(isRecord);
  return sections.flatMap((section, i) => {
    const next = sections[(i + 1) % sections.length];
    const exit = section.exit;
    return isRecord(exit) && next ? [{ from: String(section.id), lane: String(exit.lane), to: String(next.id) }] : [];
  });
}

/**
 * Move the Section at `index` to `to` in the course's order. The order is the road, so the move is a change of road:
 * each Section keeps the lane it leaves by, a linear course's new last Section leaves by none and its former last by
 * its centre lane. The result names the seams the move removes and the ones it makes; whether the new seams meet is
 * the compiler's to say.
 */
export function moveCourseSection(
  document: Json,
  index: number,
  to: number,
):
  | {
      readonly ok: true;
      readonly document: Json;
      readonly seams: { readonly removed: readonly string[]; readonly made: readonly string[] };
    }
  | { readonly ok: false; readonly reason: string } {
  const sections = isRecord(document) && Array.isArray(document.sections) ? document.sections : null;
  if (!sections || !sections.every(isRecord)) return { ok: false, reason: 'The course has no Section list' };
  if (![index, to].every((i) => Number.isInteger(i) && i >= 0 && i < sections.length) || index === to)
    return { ok: false, reason: `Section ${index} cannot move to ${to}` };
  const order = sections.slice() as JsonRecord[];
  const [moved] = order.splice(index, 1);
  order.splice(to, 0, moved!);
  const linear = isRecord(document) && document.kind === 'LINEAR';
  const reordered = order.map((section, i) => {
    if (!linear) return section;
    const last = i === order.length - 1;
    if (last) return { ...section, exit: null };
    return section.exit === null ? { ...section, exit: { lane: String(section.centerLane) } } : section;
  });
  const next = withValue(document, '/sections', reordered);
  const before = writtenSeams(document).map(seamName),
    after = writtenSeams(next).map(seamName);
  return {
    ok: true,
    document: next,
    seams: { removed: before.filter((s) => !after.includes(s)), made: after.filter((s) => !before.includes(s)) },
  };
}
