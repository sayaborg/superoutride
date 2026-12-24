import { COURSE_DOCUMENT_LIMITS } from '../../src/course/course-limits.js';
import { CourseInputError } from '../../src/course/course-diagnostics.js';
import {
  readCourseDocument,
  type CoursePosition,
  type Lateral,
  type SectionDocument,
} from '../../src/course/course-document.js';
import { compileCourseGeometry, resolveCoursePosition } from '../../src/course/course-geometry.js';
import {
  compileCourseBoundaries,
  courseLineLookup,
  resolveCourseLateral,
  resolveLateralInterval,
} from '../../src/course/compiler/course-lateral.js';
import { courseBoundaryAt, type CompiledBoundary } from '../../src/course/course-boundaries.js';
import {
  expandCourseElements,
  expansionWork,
  type CourseRepeatCopy,
  type RepeatElement,
} from '../../src/course/course-repeat.js';
import { createPlanCoordinateReader } from '../../src/course/geometry/plan-coordinate-reader.js';
import { createPlanCoordinateSample } from '../../src/course/geometry/plan-coordinate.js';
import { valueAt, type Json } from './json-pointer.js';
import type { ProfileReader } from '../../src/course/geometry/profile.js';
import { compileCourseHeight } from '../../src/course/compiler/course-physical-content.js';
import { compileCourseLanes } from '../../src/course/compiler/course-lanes.js';
import {
  courseRoadsAt,
  type CompiledLane,
  type CompiledLanes,
  type CourseLines,
} from '../../src/course/course-lanes.js';

/** The lanes of a Section whose lanes do not compile: none, so lane references do not resolve. */
const NO_LANES: CompiledLanes = Object.freeze({
  elements: [],
  center: undefined as unknown as CompiledLane,
});

/**
 * A course's form: every element an author draws or edits, where it is in the document (its JSON Pointer), where it
 * resolves (Section, s, l, height, plan x and z), and how it is written: the joint its position is measured from, whether
 * a lateral is a number or a Boundary reference, which repetition of which `repeat` it is, and whether a point is
 * written in the document or derived from it. Positions, repetitions, laterals and Boundaries resolve through the
 * course compiler's own functions. A document admission or compilation rejects is read as far as it goes; an element
 * that does not resolve carries the reason.
 */

export type CourseElementKind =
  | 'plan'
  | 'plan-end'
  | 'tangent-point'
  | 'pvi'
  | 'curve-end'
  | 'boundary'
  | 'boundary-knot'
  | 'boundary-vertex'
  | 'repeat'
  | 'strip'
  | 'text'
  | 'sprite'
  | 'object'
  | 'environment'
  | 'crossing'
  | 'weather'
  | 'gate'
  | 'grid-slot'
  | 'lane'
  | 'median'
  | 'width-knot'
  | 'center-lateral'
  | 'center-lateral-knot'
  | 'road';

/** A Position as written and as resolved: `offset` metres from joint `joint`, at station `s` (null when unresolved). */
export interface WrittenPosition {
  readonly joint: string;
  readonly offset: number;
  readonly s: number | null;
}

/**
 * A lateral as written and as resolved at its element's station: a number, a Boundary reference plus offset, or a lane's
 * line plus offset.
 */
export type WrittenLateral = (
  | {
      readonly form: 'absolute';
      readonly value: number;
      /** Whether the format takes a reference in its place. */
      readonly referable: boolean;
    }
  | { readonly form: 'reference'; readonly boundary: string; readonly offset: number }
  | {
      readonly form: 'lane';
      readonly lane: string;
      readonly side: 'left' | 'center' | 'right';
      readonly offset: number;
    }
) & { readonly l: number | null };

/** A line a lateral can refer to: a Boundary, or a lane's left edge, centre or right edge. */
export type LateralTarget =
  { readonly boundary: string } | { readonly lane: string; readonly side: 'left' | 'center' | 'right' };

/**
 * The lines of a Section a lateral can refer to, each with its name, its target and its resolved line: every
 * Boundary, then every lane's left edge, centre and right edge.
 */
export function referableLines(section: SectionStructure) {
  const found: { name: string; target: LateralTarget; line: ResolvedLine; pointer: string }[] = [];
  for (const e of section.elements)
    if (e.kind === 'boundary' && e.lines.line)
      found.push({
        name: `Boundary ${String(e.values.id)}`,
        target: { boundary: String(e.values.id) },
        line: e.lines.line,
        pointer: e.pointer,
      });
  for (const e of section.elements)
    if (e.kind === 'lane')
      for (const [side, key] of [
        ['left', 'edgeLeft'],
        ['center', 'lane'],
        ['right', 'edgeRight'],
      ] as const)
        if (e.lines[key])
          found.push({
            name: `lane ${String(e.values.id)} ${side}`,
            target: { lane: String(e.values.id), side },
            line: e.lines[key]!,
            pointer: e.pointer,
          });
  return found;
}

/** The line a reference lateral reads, for people: `Boundary <id>` or `lane <id> <side>`. */
export function lateralLineName(lateral: Exclude<WrittenLateral, { form: 'absolute' }>): string {
  return lateral.form === 'reference' ? `Boundary ${lateral.boundary}` : `lane ${lateral.lane} ${lateral.side}`;
}

/**
 * A resolved line along a Section: its vertices as the course's own interpolation reads them, each written in the
 * document or derived (inherited, interpolated).
 */
export type ResolvedLine = readonly (CompiledBoundary['vertices'][number] & { readonly authored: boolean })[];

/** A line's lateral at `s` by the course's own interpolation, or null outside it. */
export function lineAt(line: ResolvedLine, s: number): number | null {
  if (!line.length || s < line[0]!.at.s || s > line.at(-1)!.at.s) return null;
  return line.length === 1 ? line[0]!.l : courseBoundaryAt({ id: '', vertices: line }, s);
}

/** The Pointer of an element's `field`; an element that is itself its value has it in the field `''`. */
export const fieldPointer = (pointer: string, field: string) => (field ? `${pointer}/${field}` : pointer);

export interface CourseElement {
  readonly kind: CourseElementKind;
  /** The element in the document; a repeated element's is its one authored record. */
  readonly pointer: string;
  readonly section: string;
  /** The repetitions enclosing this copy, outermost first, with each `repeat`'s count and spacing; empty if none. */
  readonly copies: readonly (CourseRepeatCopy & { readonly count: number; readonly every: number })[];
  /** Written in the document (plan element, PVI, knot, placement) or derived from it (Section end, curve end, inherited vertex). */
  readonly point: 'authored' | 'derived';
  /** The written element a derived point comes from. */
  readonly derivedFrom: string | null;
  /** Each Position field (`at`, `start`, `end`) as written and resolved. */
  readonly positions: Readonly<Record<string, WrittenPosition>>;
  /** Each lateral field (`lateral`, `left`, `right`; `fieldPointer`) as written and resolved; an open edge is absent. */
  readonly laterals: Readonly<Record<string, WrittenLateral>>;
  /** Where the element resolves; null when it does not. */
  readonly s: number | null;
  readonly l: number | null;
  readonly y: number | null;
  readonly x: number | null;
  readonly z: number | null;
  /** Resolved lines: a Boundary's vertices, a Strip's `left` and `right` edges, a wall's line. */
  readonly lines: Readonly<Record<string, ResolvedLine>>;
  /** Other written values that identify the element (`id`, `kind`, `color`, `image`, `boundary`, `every`...). */
  readonly values: Readonly<Record<string, unknown>>;
  /** Why the element did not resolve. */
  readonly problem: { readonly code: string; readonly message: string; readonly pointer: string } | null;
}

export interface SectionStructure {
  readonly id: string;
  readonly pointer: string;
  /** The Section's length; null when its plan does not compile. */
  readonly length: number | null;
  readonly elements: readonly CourseElement[];
}

export interface CourseStructure {
  /** The course's kind as written (`CIRCUIT` or `LINEAR`), null when it writes none. */
  readonly kind: string | null;
  /**
   * The Sections in order, each with the side its road takes at the parting it begins at and the lane it leaves by for
   * the next, as written (null: none).
   */
  readonly sections: readonly (SectionStructure & {
    readonly parting: string | null;
    readonly exit: { readonly pointer: string; readonly lane: string } | null;
  })[];
  /** The document admission's diagnostic, when it rejects the document; the form is read as far as it goes. */
  readonly admission: { readonly code: string; readonly message: string; readonly pointer: string } | null;
}

type Problem = NonNullable<CourseElement['problem']>;
const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

/**
 * Whether the plan element at `index` of a Section's `plan` is an arc whose radius can be set with its tangents' meeting
 * point kept: less than half a circle, between straights on both sides, the one before keeping where the meeting point
 * lies and the one after keeping what follows where it was.
 */
export function arcKeepsTangentPoint(plan: unknown, index: number): boolean {
  const elements = list(plan);
  const kind = (i: number) => (elements[i] as { kind?: unknown } | undefined)?.kind;
  const arc = elements[index] as { kind?: unknown; length?: unknown; radius?: unknown } | undefined;
  return (
    kind(index) === 'arc' &&
    Number(arc!.length) / Number(arc!.radius) < Math.PI &&
    kind(index - 1) === 'straight' &&
    kind(index + 1) === 'straight'
  );
}

/** The problem a resolution raised: a course input error's code and pointer, else an unreadable value. */
function problemOf(error: unknown, pointer: string): Problem {
  if (error instanceof CourseInputError) return { code: error.code, message: error.message, pointer: error.path };
  if (error instanceof TypeError || error instanceof RangeError)
    return { code: 'unreadable', message: error.message, pointer };
  throw error;
}

/** Read a course document's form. */
export function readCourseStructure(value: unknown): CourseStructure {
  const admitted = readCourseDocument(value);
  const document = record(value);
  const sections = list(document.sections).map((section, i) => {
    const pointer = `/sections/${i}`;
    const { exit, parting } = record(section);
    return {
      ...readSection(record(section) as unknown as SectionDocument, pointer).structure,
      parting: parting ? String(record(parting).side ?? '') : null,
      exit: exit ? { pointer: `${pointer}/exit`, lane: String(record(exit).lane ?? '') } : null,
    };
  });
  const first = admitted.ok ? null : admitted.diagnostics[0];
  return {
    kind: typeof document.kind === 'string' ? document.kind : null,
    sections,
    admission: first
      ? { code: first.code, message: first.message, pointer: ('path' in first ? first.path : '') ?? '' }
      : null,
  };
}

/**
 * One Section's form, plan and profile, read alone: what a view redraws while an edit is pending. Through `memo`, a
 * reading `kept` (a search's original document) keeps its context in the memo for as long as the memo lasts.
 */
export function readCourseSection(value: unknown, index: number, memo?: SectionReadingMemo, kept = false) {
  return readSection(
    record(list(record(value).sections)[index]) as unknown as SectionDocument,
    `/sections/${index}`,
    memo,
    kept,
  );
}

/** The Section's lists whose items read alone, each from itself and the Section's other fields. */
const ITEM_LISTS: ReadonlySet<string> = new Set(['strips', 'sprites', 'environments', 'weather', 'gates']);
/**
 * The contexts a memo keeps besides those it keeps for good, the latest first used: a change of a Section's other
 * fields reads it whole again.
 */
const MEMO_CONTEXTS = 4;

/**
 * Readings of Sections kept to read them again after changes (`createSectionReadingMemo`). A reading's context (its
 * plan, lanes and Boundaries, read from the Section's fields but its item lists and profile) is kept by those fields'
 * objects, its road height by the profile's, and what each item, each plan, profile, Boundary and lane part makes by
 * the context, the item's object and its place, with the height it was made at. The road height reaches an element
 * only as its `y`: a part made at another height takes each element again with its `y` at this one, the same element
 * where that is the same. A document that shares its objects with one read before (`applyCourseChanges` copies only
 * what it changes) reads again only what changed; the reading equals one made with a new memo, element for element.
 */
export interface SectionReadingMemo {
  /** An object's number in the memo, or a primitive value written out: two are equal only for the same input. */
  id(value: unknown): string;
  readonly contexts: Map<string, KeptContext>;
  /** The contexts kept for good (`readCourseSection`'s `kept`), never given up for newer ones. */
  readonly kept: Set<string>;
}

/** A context kept in a memo: its road heights by profile, and its parts' elements with the height they were made at. */
interface KeptContext extends SectionContext {
  readonly heights: Map<string, ProfileReader | null>;
  readonly parts: Map<string, { readonly height: ProfileReader | null; readonly elements: readonly CourseElement[] }>;
}

/** A memo of Section readings, for one run of readings of documents that share their objects. */
export function createSectionReadingMemo(): SectionReadingMemo {
  const ids = new WeakMap<object, number>();
  let next = 0;
  return {
    id(value) {
      if (typeof value !== 'object' || value === null) return `=${JSON.stringify(value) ?? 'undefined'}`;
      let id = ids.get(value);
      if (id === undefined) ids.set(value, (id = next++));
      return `#${id}`;
    },
    contexts: new Map(),
    kept: new Set(),
  };
}

/** What a Section's elements resolve against: its plan and lines. */
interface SectionContext {
  readonly plan: SectionPlan | null;
  readonly planProblem: Problem | null;
  /** A written position's station on the plan; refused, at `path`, when the plan does not compile. */
  readonly resolve: (at: CoursePosition, path: string) => ReturnType<typeof resolveCoursePosition>;
  readonly lanes: CompiledLanes;
  readonly boundaries: ReadonlyMap<string, CompiledBoundary>;
  readonly boundaryProblem: Problem | null;
  readonly courseLines: CourseLines;
}

function readSectionContext(section: SectionDocument, pointer: string): SectionContext {
  // The plan: joint stations, the ruler and the coordinate reader that places (s, l) in the plan.
  const { plan, problem: planProblem } = createSectionPlan(section, pointer);
  const resolve = (at: CoursePosition, path: string) => {
    if (!plan) throw new CourseInputError('invalid_plan', path, planProblem?.message ?? 'The plan does not compile');
    return resolveCoursePosition(at, plan.joints, path);
  };
  // The lanes, then the Boundaries, resolve together, as the compiler resolves them; on failure each knot still reads
  // alone.
  let lanes: CompiledLanes = NO_LANES;
  let boundaries: ReadonlyMap<string, CompiledBoundary> = new Map();
  let boundaryProblem: Problem | null = null;
  try {
    if (plan) lanes = compileCourseLanes(section, resolve, plan.length, `${pointer}/lanes`);
  } catch (error) {
    boundaryProblem = problemOf(error, `${pointer}/lanes`);
  }
  try {
    boundaries = new Map(
      compileCourseBoundaries(
        list(section.boundaries) as SectionDocument['boundaries'],
        lanes,
        resolve,
        `${pointer}/boundaries`,
      ).map((boundary) => [boundary.id, boundary]),
    );
  } catch (error) {
    boundaryProblem ??= problemOf(error, `${pointer}/boundaries`);
  }
  const courseLines: CourseLines = { boundaries, lanes };
  return { plan, planProblem, resolve, lanes, boundaries, boundaryProblem, courseLines };
}

/**
 * A Section's plan as the compiler builds it: its ruler `length`, plan segments and joint stations, the plan point and
 * heading of (s, l), and how far a plan point is from its centreline. Null with the problem when the plan does not compile.
 */
export function createSectionPlan(section: SectionDocument, pointer: string) {
  let geometry: ReturnType<typeof compileCourseGeometry>;
  try {
    geometry = compileCourseGeometry(section, pointer);
  } catch (error) {
    return { plan: null, problem: problemOf(error, `${pointer}/plan`) };
  }
  const reader = createPlanCoordinateReader(geometry.segments, geometry.length, (_s, out) => {
    out.left = -COURSE_DOCUMENT_LIMITS.lateralMeters;
    out.right = COURSE_DOCUMENT_LIMITS.lateralMeters;
    return out;
  });
  const sample = createPlanCoordinateSample();
  const candidate = { s: 0, l: 0, isFoot: false, distanceSquared: 0 };
  const candidates = reader.projectionCandidates(0, geometry.length);
  return {
    plan: Object.freeze({
      length: geometry.length,
      segments: geometry.segments,
      stations: geometry.joints.stations,
      joints: geometry.joints,
      toWorld(s: number, l: number) {
        const point = reader.toWorld(s, l, sample);
        return { x: point.x, z: point.z, heading: point.heading };
      },
      /** The distance from `(x, z)` to the nearest point of the Section's centreline. */
      distanceTo(x: number, z: number) {
        let least = Infinity;
        for (const interval of candidates) {
          interval.project({ x, z }, interval.start, interval.end, candidate);
          least = Math.min(least, candidate.distanceSquared);
        }
        return Math.sqrt(least);
      },
    }),
    problem: null,
  };
}
export type SectionPlan = NonNullable<ReturnType<typeof createSectionPlan>['plan']>;

/** A Section's road height as the compiler builds it from the PVIs, or null with the problem. */
export function createSectionProfile(section: SectionDocument, pointer: string, plan: SectionPlan | null) {
  if (!plan) return { profile: null, problem: null };
  try {
    const resolve = (at: CoursePosition, path: string) => resolveCoursePosition(at, plan.joints, path);
    return { profile: compileCourseHeight(section, plan.length, resolve, pointer), problem: null };
  } catch (error) {
    return { profile: null, problem: problemOf(error, `${pointer}/profile`) };
  }
}

/** The context of a Section's reading, kept in the memo by the Section's fields but its item lists and profile. */
function sectionContext(section: SectionDocument, pointer: string, memo: SectionReadingMemo, keep: boolean) {
  const key = `${pointer} ${Object.entries(section)
    .filter(([field]) => !ITEM_LISTS.has(field) && field !== 'profile')
    .map(([field, value]) => `${field}${memo.id(value)}`)
    .join(' ')}`;
  const context: KeptContext = memo.contexts.get(key) ?? {
    ...readSectionContext(section, pointer),
    heights: new Map(),
    parts: new Map(),
  };
  memo.contexts.delete(key);
  memo.contexts.set(key, context);
  if (keep) memo.kept.add(key);
  for (const old of memo.contexts.keys())
    if (memo.contexts.size > MEMO_CONTEXTS + memo.kept.size && !memo.kept.has(old)) memo.contexts.delete(old);
  return context;
}

/** A Section read as its parts in document order; each part makes its own elements. */
function readSection(
  section: SectionDocument,
  pointer: string,
  memo = createSectionReadingMemo(),
  keep = false,
): { structure: SectionStructure; plan: SectionPlan | null; profile: ProfileReader | null } {
  const id = String(section.id ?? '');
  const { plan, planProblem, resolve, lanes, boundaries, boundaryProblem, courseLines, heights, parts } =
    sectionContext(section, pointer, memo, keep);
  const length = plan?.length ?? null;
  const profileKey = memo.id(section.profile);
  if (!heights.has(profileKey)) heights.set(profileKey, createSectionProfile(section, pointer, plan).profile);
  const height = heights.get(profileKey)!;
  const heightAt = (s: number | null) => (height && s !== null ? height.sample(s) : null);
  /**
   * The elements `read` makes, kept in the memo by `key` (the part, the place and the objects read); kept at another
   * road height, each takes its `y` at this one.
   */
  const part = (key: string, read: () => readonly CourseElement[]): readonly CourseElement[] => {
    const found = parts.get(key);
    if (!found) {
      const elements = read();
      parts.set(key, { height, elements });
      return elements;
    }
    if (found.height === height) return found.elements;
    return found.elements.map((e) => {
      const y = heightAt(e.s);
      return Object.is(y, e.y) ? e : { ...e, y };
    });
  };
  const world = (s: number | null, l: number | null) => {
    if (!plan || s === null) return { x: null, z: null };
    const point = plan.toWorld(s, l ?? 0);
    return { x: point.x, z: point.z };
  };

  /** One element: its written positions and laterals resolved at the element's station. */
  const element = (
    kind: CourseElementKind,
    at: string,
    source: Record<string, unknown>,
    options: {
      offset?: number;
      copies?: readonly CourseRepeatCopy[];
      positions?: readonly string[];
      laterals?: readonly string[];
      /** Whether the format takes a reference in the laterals' place. */
      referable?: boolean;
      values?: Record<string, unknown>;
      lines?: Record<string, ResolvedLine>;
      station?: { s: number; l?: number };
      /** The plan point, where it is not the station's (s, l). */
      planPoint?: { x: number; z: number };
      problem?: Problem | null;
    } = {},
  ): CourseElement => {
    let problem: Problem | null = options.problem ?? null;
    const positions: Record<string, WrittenPosition> = {};
    for (const field of options.positions ?? []) {
      const written = record(source[field]);
      let s: number | null = null;
      try {
        s = resolve(written as unknown as CoursePosition, `${at}/${field}`).s + (options.offset ?? 0);
        if (length !== null && (s < 0 || s > length))
          throw new CourseInputError('invalid_position', `${at}/${field}`, 'Repeated Position is outside its Section');
      } catch (error) {
        problem ??= problemOf(error, `${at}/${field}`);
        s = null;
      }
      positions[field] = { joint: String(written.joint ?? ''), offset: Number(written.offset), s };
    }
    const s = options.station?.s ?? Object.values(positions)[0]?.s ?? null;
    const laterals: Record<string, WrittenLateral> = {};
    for (const field of options.laterals ?? []) {
      const written = source[field] as Lateral | null | undefined;
      if (written === null || written === undefined) continue;
      // A draft's lateral that is neither a number nor a reference is said where it is written, and read as none.
      if (typeof written !== 'number' && (typeof written !== 'object' || Array.isArray(written))) {
        const pointer = fieldPointer(at, field);
        problem ??= { code: 'unreadable', message: 'A lateral is a number or a reference', pointer };
        continue;
      }
      let l: number | null = null;
      if (s !== null)
        try {
          l = resolveCourseLateral(written, s, courseLines, fieldPointer(at, field));
        } catch (error) {
          problem ??= problemOf(error, fieldPointer(at, field));
        }
      laterals[field] =
        typeof written === 'number'
          ? { form: 'absolute', value: written, referable: options.referable ?? true, l }
          : 'lane' in written
            ? { form: 'lane', lane: written.lane, side: written.side, offset: Number(written.offset), l }
            : { form: 'reference', boundary: String(written.boundary), offset: Number(written.offset), l };
    }
    const l = options.station?.l ?? Object.values(laterals)[0]?.l ?? null;
    const copies = (options.copies ?? []).map((copy) => {
      const repeat = record(valueAt(section as unknown as Json, copy.path.slice(pointer.length)));
      return { ...copy, count: Number(repeat.count), every: Number(repeat.every) };
    });
    return {
      kind,
      pointer: at,
      section: id,
      copies,
      point: 'authored',
      derivedFrom: null,
      positions,
      laterals,
      s,
      l,
      y: heightAt(s),
      ...(options.planPoint ?? world(s, l)),
      lines: options.lines ?? {},
      values: options.values ?? {},
      problem,
    };
  };
  /** A point derived from the written element at `at`. */
  const derived = (
    kind: CourseElementKind,
    at: string,
    station: { s: number; l: number },
    options: Pick<NonNullable<Parameters<typeof element>[3]>, 'values' | 'lines' | 'planPoint'> = {},
  ): CourseElement => ({ ...element(kind, at, {}, { ...options, station }), point: 'derived', derivedFrom: at });

  // The plan: each written element at its start, its joint, and the Section's end.
  const readPlan = () => {
    const written = list(section.plan).map((item, i) => {
      const v = record(item);
      const at = `${pointer}/plan/${i}`;
      const s = plan?.stations.get(String(v.id));
      return element(
        'plan',
        at,
        {},
        {
          values: { id: v.id, kind: v.kind, length: v.length, radius: v.radius, turn: v.turn },
          ...(s === undefined
            ? { problem: planProblem ?? { code: 'invalid_plan', message: 'Unresolved plan element', pointer: at } }
            : { station: { s, l: 0 } }),
        },
      );
    });
    if (!plan) return written;
    // Each arc whose radius can be set with its tangents' meeting point kept: there, a handle for its radius.
    const tangentPoints = written.flatMap(({ pointer, s, values }, i) => {
      if (!arcKeepsTangentPoint(section.plan, i) || s === null) return [];
      const length = Number(values.length),
        radius = Number(values.radius);
      const from = plan.toWorld(s, 0),
        reach = radius * Math.tan(length / radius / 2);
      const planPoint = { x: from.x + reach * Math.sin(from.heading), z: from.z + reach * Math.cos(from.heading) };
      return [derived('tangent-point', pointer, { s: s + length / 2, l: 0 }, { planPoint })];
    });
    return [...written, derived('plan-end', `${pointer}/plan`, { s: plan.length, l: 0 }), ...tangentPoints];
  };
  // The profile: written PVIs and the vertical curve ends they derive.
  const readProfile = () =>
    list(section.profile).flatMap((node, i) => {
      const at = `${pointer}/profile/${i}`;
      const v = record(node);
      const pvi = element('pvi', at, v, { positions: ['at'], values: { y: v.y, curveLength: v.curveLength } });
      const half = Number(v.curveLength) / 2;
      if (pvi.s === null || !(half > 0)) return [pvi];
      return [pvi, ...[pvi.s - half, pvi.s + half].map((s) => derived('curve-end', at, { s, l: 0 }))];
    });
  // Boundaries: written knots, and every vertex the compiler resolves, written or inherited.
  const readBoundaries = () =>
    list(section.boundaries).flatMap((boundary, i) => {
      const at = `${pointer}/boundaries/${i}`;
      const v = record(boundary);
      const compiled = boundaries.get(String(v.id));
      const knots = list(v.knots).map((knot, k) =>
        element('boundary-knot', `${at}/knots/${k}`, record(knot), {
          positions: ['at'],
          laterals: ['lateral'],
          values: { boundary: v.id },
        }),
      );
      const own = new Set(knots.map((knot) => knot.s));
      const line: ResolvedLine = (compiled?.vertices ?? []).map((vertex) => ({
        ...vertex,
        authored: own.has(vertex.at.s),
      }));
      return [
        ...knots,
        element('boundary', at, v, {
          values: { id: v.id },
          lines: { line },
          station: line[0] ? { s: line[0].at.s, l: line[0].l } : undefined,
          problem: compiled ? null : boundaryProblem,
        }),
        ...line
          .filter((vertex) => !vertex.authored)
          .map((vertex) => derived('boundary-vertex', at, { s: vertex.at.s, l: vertex.l })),
      ];
    });

  /** Every `repeat` written in a list, each before those within it. */
  const repeats = (items: readonly unknown[], at: string): CourseElement[] =>
    items.flatMap((item, i) => {
      const v = record(item);
      if (v.kind !== 'repeat') return [];
      return [
        element('repeat', `${at}/${i}`, v, { values: { every: v.every, count: v.count } }),
        ...repeats(list(v.elements), `${at}/${i}/elements`),
      ];
    });
  /**
   * A list whose items may repeat: its `repeat`s, then each copy of each item, read at its own stations. A copy is a
   * part by its place, offset, repetitions and the list's top-level item it is in.
   */
  const expanded = (
    field: 'strips' | 'sprites' | 'environments',
    read: (
      v: Record<string, unknown>,
      at: string,
      copy: { readonly offset: number; readonly copies: readonly CourseRepeatCopy[] },
    ) => CourseElement[],
  ) => {
    const at = `${pointer}/${field}`,
      items = list(section[field]);
    const elements = repeats(items, at);
    try {
      expandCourseElements(
        items as RepeatElement<object>[],
        at,
        expansionWork(COURSE_DOCUMENT_LIMITS.stripExpansion),
        (source, offset, path, _repeated, copies) => {
          const top = items[Number(path.slice(at.length + 1).split('/')[0])];
          const key = `${path} ${offset} ${copies.map((copy) => `${copy.path}:${copy.index}`).join(',')} ${memo.id(top)}`;
          elements.push(...part(key, () => read(record(source), path, { offset, copies })));
        },
      );
    } catch (error) {
      elements.push(element('repeat', at, {}, { problem: problemOf(error, at) }));
    }
    return elements;
  };
  /**
   * The two edges of a Strip from `start` to `end`, resolved as the Strip compiler resolves them: one that does not
   * resolve all along has no line, and is the problem.
   */
  const edges = (source: Record<string, unknown>, start: number | null, end: number | null, at: string) => {
    const lines: Record<string, ResolvedLine> = {};
    let problem: Problem | null = null;
    if (start === null || end === null) return { lines, problem };
    for (const side of ['left', 'right'] as const) {
      const edge = source[side] as Lateral | null;
      if (edge === null) continue;
      const path = `${at}/${side}`;
      try {
        const { vertices } = resolveLateralInterval(edge, edge, start, end, courseLineLookup(courseLines), path, path);
        lines[side] = vertices.map((v) => ({ ...v, authored: v.at.s === start || v.at.s === end }));
      } catch (error) {
        problem ??= problemOf(error, path);
      }
    }
    return { lines, problem };
  };
  // Road Strips and their decorations.
  const readStrip: Parameters<typeof expanded>[1] = (v, at, copy) => {
    if (v.kind === 'text')
      return [
        element('text', at, v, {
          ...copy,
          positions: ['at'],
          laterals: ['lateral'],
          values: { text: v.text, color: v.color },
        }),
      ];
    if (v.kind !== 'strip') return [];
    const strip = element('strip', at, v, {
      ...copy,
      positions: ['start', 'end'],
      laterals: ['left', 'right'],
      values: { color: v.color, material: v.material },
    });
    const { lines, problem } = edges(v, strip.positions.start!.s, strip.positions.end!.s, at);
    return [{ ...strip, lines, problem: strip.problem ?? problem }];
  };

  /** A list whose items are each written once, at their own Positions. */
  const listed = (
    field: 'crossings' | 'weather' | 'gates',
    read: (v: Record<string, unknown>, at: string) => CourseElement[],
  ) =>
    list(section[field]).flatMap((item, i) => {
      const at = `${pointer}/${field}/${i}`;
      return part(`${at} ${memo.id(item)}`, () => read(record(item), at));
    });
  const readGate = (v: Record<string, unknown>, at: string) =>
    v.kind === 'start'
      ? (['grid', 'bikeGrid'] as const).flatMap((grid) =>
          list(v[grid]).map((slot, k) =>
            element('grid-slot', `${at}/${grid}/${k}`, record(slot), {
              positions: ['at'],
              laterals: ['lateral'],
              values: { grid, slot: k },
            }),
          ),
        )
      : [element('gate', at, v, { positions: ['at'], values: { kind: v.kind, id: v.id } })];

  // The centre lane's centre: its number, or each of its values at Positions.
  const readCenter = () => {
    const at = `${pointer}/centerLateral`,
      center: unknown = section.centerLateral;
    return Array.isArray(center)
      ? center.map((knot, k) =>
          element('center-lateral-knot', `${at}/${k}`, record(knot), {
            positions: ['at'],
            laterals: ['lateral'],
            referable: false,
          }),
        )
      : [element('center-lateral', at, { '': center }, { laterals: [''], referable: false, station: { s: 0 } })];
  };
  // Lanes and medians: each lane's edges and centre and each median's edges, derived; and their written widths (a
  // list's values at their Positions), each at the middle of what it widens.
  const readLanes = () =>
    list(section.lanes).flatMap((written, i) => {
      const at = `${pointer}/lanes/${i}`;
      const v = record(written);
      const compiled = lanes.elements[i];
      if (!compiled)
        return [
          element(v.kind === 'median' ? 'median' : 'lane', at, v, {
            values: { id: v.id, width: v.width },
            problem: boundaryProblem,
          }),
        ];
      const lineOf = (line: CompiledBoundary): ResolvedLine =>
        line.vertices.map((vertex) => ({ ...vertex, authored: false }));
      const widened = (
        middle: (s: number) => number,
        values: Record<string, unknown>,
        lines: Record<string, ResolvedLine>,
      ) => [
        element(compiled.kind, at, v, {
          values,
          lines,
          station: { s: 0, l: middle(0) },
        }),
        ...list(v.width).map((knot, k) => {
          const width = record(knot);
          // The lanes compile only where every width's Position resolves.
          const { s } = resolve(width.at as CoursePosition, `${at}/width/${k}/at`);
          return element('width-knot', `${at}/width/${k}`, width, {
            positions: ['at'],
            values: { width: width.width },
            station: { s, l: middle(s) },
          });
        }),
      ];
      if (compiled.kind === 'lane') {
        const { lane } = compiled;
        return widened(
          (s) => courseBoundaryAt(lane.center, s),
          { id: lane.id, width: v.width, center: lane === lanes.center },
          { lane: lineOf(lane.center), edgeLeft: lineOf(lane.left), edgeRight: lineOf(lane.right) },
        );
      }
      const { right: left } = (lanes.elements[i - 1] as { lane: CompiledLane }).lane,
        { left: right } = (lanes.elements[i + 1] as { lane: CompiledLane }).lane;
      return widened(
        (s) => (courseBoundaryAt(left, s) + courseBoundaryAt(right, s)) / 2,
        { width: v.width },
        { edgeLeft: lineOf(left), edgeRight: lineOf(right) },
      );
    });
  // Roads: where the lanes wider than zero touch. Between the stations where any width changes slope the roads stay the
  // same lanes; a road runs on while the next stretch has a road of the same lanes.
  const readRoads = () => {
    if (lanes === NO_LANES) return [];
    const roads: CourseElement[] = [];
    const stations = lanes.center.left.vertices.map((vertex) => vertex.at.s);
    type Point = ResolvedLine[number];
    type Run = { lanes: readonly CompiledLane[]; left: Point[]; right: Point[] };
    const point = (line: CompiledBoundary, s: number) => ({
      at: { s },
      l: courseBoundaryAt(line, s),
      authored: false,
    });
    const emit = ({ lanes, left, right }: Run) =>
      roads.push(
        derived(
          'road',
          `${pointer}/lanes`,
          { s: left[0]!.at.s, l: (left[0]!.l + right[0]!.l) / 2 },
          { values: { lanes: lanes.map((lane) => lane.id) }, lines: { roadLeft: left, roadRight: right } },
        ),
      );
    let open = new Map<string, Run>();
    for (let k = 0; k + 1 < stations.length; k++) {
      const [a, b] = [stations[k]!, stations[k + 1]!];
      const next = new Map<string, Run>();
      for (const road of courseRoadsAt(lanes, (a + b) / 2)) {
        // A lane's id may hold any character within it, so no text of the ids joined tells two roads apart.
        const key = JSON.stringify(road.lanes.map((lane) => lane.id));
        const run = open.get(key) ?? {
          lanes: road.lanes,
          left: [point(road.lanes[0]!.left, a)],
          right: [point(road.lanes.at(-1)!.right, a)],
        };
        run.left.push(point(road.lanes[0]!.left, b));
        run.right.push(point(road.lanes.at(-1)!.right, b));
        next.set(key, run);
      }
      for (const [key, run] of open) if (!next.has(key)) emit(run);
      open = next;
    }
    for (const run of open.values()) emit(run);
    return roads;
  };

  const elements = [
    ...part('plan', readPlan),
    ...part(`profile ${profileKey}`, readProfile),
    ...part('boundaries', readBoundaries),
    ...expanded('strips', readStrip),
    // Sprites: each placement, its body making it an object.
    ...expanded('sprites', (v, at, copy) => [
      element(v.body ? 'object' : 'sprite', at, v, {
        ...copy,
        positions: ['at'],
        laterals: ['lateral'],
        values: { image: v.image, palette: v.palette },
      }),
    ]),
    ...expanded('environments', (v, at, copy) => [
      element('environment', at, v, { ...copy, positions: ['at'], values: { name: v.name } }),
    ]),
    ...listed('crossings', (v, at) => [
      element('crossing', at, v, {
        positions: ['at'],
        laterals: ['lateral'],
        referable: false,
        values: { vehicle: v.vehicle },
      }),
    ]),
    ...listed('weather', (v, at) => [
      element('weather', at, v, { positions: ['start', 'end'], values: { falling: v.falling } }),
    ]),
    ...listed('gates', readGate),
    ...part('lanes', () => [...readCenter(), ...readLanes(), ...readRoads()]),
  ];
  return { structure: { id, pointer, length, elements }, plan, profile: height };
}
