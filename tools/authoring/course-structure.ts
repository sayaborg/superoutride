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
import { compileCoursePhysicalContent } from '../../src/course/compiler/course-physical-content.js';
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
  | 'wall'
  | 'wall-strip'
  | 'wall-strip-knot'
  | 'sprite'
  | 'object'
  | 'environment'
  | 'ceiling'
  | 'crossing'
  | 'weather'
  | 'gate'
  | 'grid-slot'
  | 'lane'
  | 'median'
  | 'width-knot'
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
  | { readonly form: 'absolute'; readonly value: number }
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

/** A resolved line along a Section: its vertices, each written in the document or derived (inherited, interpolated). */
export type ResolvedLine = readonly { readonly s: number; readonly l: number; readonly authored: boolean }[];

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
  /** Each lateral field (`lateral`, `left`, `right`) as written and resolved; an open edge is absent. */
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
  readonly sections: readonly SectionStructure[];
  readonly links: readonly {
    readonly pointer: string;
    readonly id: string;
    readonly from: { readonly section: string; readonly lane: string };
    readonly to: string;
  }[];
  readonly entry: string | null;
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
  const sections = list(document.sections).map(
    (section, i) => readSection(record(section) as unknown as SectionDocument, `/sections/${i}`).structure,
  );
  const first = admitted.ok ? null : admitted.diagnostics[0];
  return {
    sections,
    links: list(document.links).map((link, i) => {
      const v = record(link);
      return {
        pointer: `/links/${i}`,
        id: String(v.id ?? ''),
        from: record(v.from) as unknown as CourseStructure['links'][number]['from'],
        to: String(v.to ?? ''),
      };
    }),
    entry: typeof document.entry === 'string' ? document.entry : null,
    admission: first
      ? { code: first.code, message: first.message, pointer: ('path' in first ? first.path : '') ?? '' }
      : null,
  };
}

/**
 * One Section's form, plan and profile, read alone: what a view redraws while an edit is pending. Through `memo`, a
 * reading `kept` (a search's original document) keeps its context in the memo for as long as the memo lasts.
 */
export function readCourseSection(value: unknown, index: number, memo: SectionReadingMemo | null = null, kept = false) {
  return readSection(
    record(list(record(value).sections)[index]) as unknown as SectionDocument,
    `/sections/${index}`,
    memo,
    kept,
  );
}

/** The Section's lists whose items read alone, each from itself and the Section's other fields. */
const ITEM_LISTS: ReadonlySet<string> = new Set(['strips', 'walls', 'sprites', 'environments', 'weather', 'gates']);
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
 * what it changes) reads again only what changed; the reading equals one made without the memo, element for element.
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
  return { plan, planProblem, lanes, boundaries, boundaryProblem, courseLines };
}

/**
 * A Section's plan as the compiler builds it: its ruler `length`, plan segments and joint stations, the plan point and
 * heading of (s, l), and the station nearest a plan point. Null with the problem when the plan does not compile.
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
      /** The station and lateral of the plan point nearest `(x, z)` on the Section's ruler. */
      nearest(x: number, z: number) {
        let best = { s: 0, l: 0, distanceSquared: Infinity };
        for (const interval of candidates) {
          interval.project({ x, z }, interval.start, interval.end, candidate);
          if (candidate.distanceSquared < best.distanceSquared)
            best = { s: candidate.s, l: candidate.l, distanceSquared: candidate.distanceSquared };
        }
        return { s: best.s, l: best.l };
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
    return { profile: compileCoursePhysicalContent(section, plan.length, resolve, pointer).height, problem: null };
  } catch (error) {
    return { profile: null, problem: problemOf(error, `${pointer}/profile`) };
  }
}

function readSection(
  section: SectionDocument,
  pointer: string,
  memo: SectionReadingMemo | null = null,
  keep = false,
): { structure: SectionStructure; plan: SectionPlan | null; profile: ProfileReader | null } {
  const elements: CourseElement[] = [];
  const id = String(section.id ?? '');
  // The context, kept in the memo by the Section's fields but its item lists and profile, and the road height by the
  // profile.
  let context: KeptContext | null = null;
  if (memo) {
    const key = `${pointer} ${Object.entries(section)
      .filter(([field]) => !ITEM_LISTS.has(field) && field !== 'profile')
      .map(([field, value]) => `${field}${memo.id(value)}`)
      .join(' ')}`;
    const kept = memo.contexts.get(key) ?? {
      ...readSectionContext(section, pointer),
      heights: new Map(),
      parts: new Map(),
    };
    memo.contexts.delete(key);
    memo.contexts.set(key, kept);
    if (keep) memo.kept.add(key);
    for (const old of memo.contexts.keys())
      if (memo.contexts.size > MEMO_CONTEXTS + memo.kept.size && !memo.kept.has(old)) memo.contexts.delete(old);
    context = kept;
  }
  const { plan, planProblem, lanes, boundaries, boundaryProblem, courseLines } =
    context ?? readSectionContext(section, pointer);
  const profileKey = memo?.id(section.profile) ?? '';
  if (context && !context.heights.has(profileKey))
    context.heights.set(profileKey, createSectionProfile(section, pointer, plan).profile);
  const height = context ? context.heights.get(profileKey)! : createSectionProfile(section, pointer, plan).profile;
  const heightAt = (s: number | null) => (height && s !== null ? height.sample(s) : null);
  const parts = context?.parts ?? null;
  /**
   * The elements `read` adds, kept in the memo by `key` (the part, the place and the objects read); kept at another
   * road height, each takes its `y` at this one.
   */
  const kept = (key: string, read: () => void) => {
    if (!parts) return read();
    const found = parts.get(key);
    if (found) {
      if (found.height === height) elements.push(...found.elements);
      else
        for (const e of found.elements) {
          const y = heightAt(e.s);
          elements.push(Object.is(y, e.y) ? e : { ...e, y });
        }
      return;
    }
    const from = elements.length;
    read();
    parts.set(key, { height, elements: elements.slice(from) });
  };
  /** The key of an expanded item: its place, offset, repetitions and the list's top-level item it is in. */
  const leafKey = (items: unknown, at: string, path: string, offset: number, copies: readonly CourseRepeatCopy[]) => {
    if (!memo) return '';
    const top = list(items)[Number(path.slice(at.length + 1).split('/')[0])];
    return `${path} ${offset} ${copies.map((copy) => `${copy.path}:${copy.index}`).join(',')} ${memo.id(top)}`;
  };
  const length = plan?.length ?? null;
  const world = (s: number | null, l: number | null) => {
    if (!plan || s === null) return { x: null, z: null };
    const point = plan.toWorld(s, l ?? 0);
    return { x: point.x, z: point.z };
  };
  const resolve = (at: CoursePosition, path: string) => {
    if (!plan) throw new CourseInputError('invalid_plan', path, planProblem?.message ?? 'The plan does not compile');
    return resolveCoursePosition(at, plan.joints, path);
  };

  /** One element: its written positions and laterals resolved at the element's station. */
  const add = (
    kind: CourseElementKind,
    at: string,
    source: Record<string, unknown>,
    options: {
      offset?: number;
      copies?: readonly CourseRepeatCopy[];
      positions?: readonly string[];
      laterals?: readonly string[];
      values?: Record<string, unknown>;
      lines?: Record<string, ResolvedLine>;
      point?: 'authored' | 'derived';
      derivedFrom?: string;
      station?: { s: number; l: number };
      /** The plan point, where it is not the station's (s, l). */
      planPoint?: { x: number; z: number };
      problem?: Problem | null;
    } = {},
  ) => {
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
        problem ??= { code: 'unreadable', message: 'A lateral is a number or a reference', pointer: `${at}/${field}` };
        continue;
      }
      let l: number | null = null;
      if (s !== null)
        try {
          l = resolveCourseLateral(written, s, courseLines, `${at}/${field}`);
        } catch (error) {
          problem ??= problemOf(error, `${at}/${field}`);
        }
      laterals[field] =
        typeof written === 'number'
          ? { form: 'absolute', value: written, l }
          : 'lane' in written
            ? { form: 'lane', lane: written.lane, side: written.side, offset: Number(written.offset), l }
            : { form: 'reference', boundary: String(written.boundary), offset: Number(written.offset), l };
    }
    const l = options.station?.l ?? Object.values(laterals)[0]?.l ?? null;
    const copies = (options.copies ?? []).map((copy) => {
      const repeat = record(valueAt(section as unknown as Json, copy.path.slice(pointer.length)));
      return { ...copy, count: Number(repeat.count), every: Number(repeat.every) };
    });
    elements.push({
      kind,
      pointer: at,
      section: id,
      copies,
      point: options.point ?? 'authored',
      derivedFrom: options.derivedFrom ?? null,
      positions,
      laterals,
      s,
      l,
      y: heightAt(s),
      ...(options.planPoint ?? world(s, l)),
      lines: options.lines ?? {},
      values: options.values ?? {},
      problem,
    });
  };

  // The plan: each written element at its start, its joint, and the Section's end.
  kept('plan', () => {
    list(section.plan).forEach((element, i) => {
      const v = record(element);
      const s = plan?.stations.get(String(v.id)) ?? null;
      add(
        'plan',
        `${pointer}/plan/${i}`,
        {},
        {
          values: { id: v.id, kind: v.kind, length: v.length, radius: v.radius, turn: v.turn },
          ...(s === null
            ? {
                problem: planProblem ?? {
                  code: 'invalid_plan',
                  message: 'Unresolved plan element',
                  pointer: `${pointer}/plan/${i}`,
                },
              }
            : { station: { s, l: 0 } }),
        },
      );
    });
    if (plan) {
      add(
        'plan-end',
        `${pointer}/plan`,
        {},
        { point: 'derived', derivedFrom: `${pointer}/plan`, station: { s: plan.length, l: 0 } },
      );
      // Each arc whose radius can be set with its tangents' meeting point kept: there, a handle for its radius.
      list(section.plan).forEach((element, i) => {
        const v = record(element);
        const start = plan.stations.get(String(v.id));
        const length = Number(v.length),
          radius = Number(v.radius);
        if (!arcKeepsTangentPoint(section.plan, i) || start === undefined) return;
        const from = plan.toWorld(start, 0),
          reach = radius * Math.tan(length / radius / 2);
        add(
          'tangent-point',
          `${pointer}/plan/${i}`,
          {},
          {
            point: 'derived',
            derivedFrom: `${pointer}/plan/${i}`,
            station: { s: start + length / 2, l: 0 },
            planPoint: { x: from.x + reach * Math.sin(from.heading), z: from.z + reach * Math.cos(from.heading) },
          },
        );
      });
    }
  });
  // The profile: written PVIs and the vertical curve ends they derive.
  kept(`profile ${profileKey}`, () =>
    list(section.profile).forEach((node, i) => {
      const at = `${pointer}/profile/${i}`;
      const v = record(node);
      add('pvi', at, v, { positions: ['at'], values: { y: v.y, curveLength: v.curveLength } });
      const pvi = elements.at(-1)!;
      if (pvi.s !== null && Number(v.curveLength) > 0)
        for (const s of [pvi.s - Number(v.curveLength) / 2, pvi.s + Number(v.curveLength) / 2])
          add('curve-end', at, {}, { point: 'derived', derivedFrom: at, station: { s, l: 0 } });
    }),
  );
  // Boundaries: written knots, and every vertex the compiler resolves, written or inherited.
  kept('boundaries', () =>
    list(section.boundaries).forEach((boundary, i) => {
      const at = `${pointer}/boundaries/${i}`;
      const v = record(boundary);
      const compiled = boundaries.get(String(v.id));
      const knots = list(v.knots).map((knot) => record(knot));
      const own = new Set<number>();
      knots.forEach((knot, k) => {
        add('boundary-knot', `${at}/knots/${k}`, knot, {
          positions: ['at'],
          laterals: ['lateral'],
          values: { boundary: v.id },
        });
        const s = elements.at(-1)!.s;
        if (s !== null) own.add(s);
      });
      const line: ResolvedLine = (compiled?.vertices ?? []).map((vertex) => ({
        s: vertex.at.s,
        l: vertex.l,
        authored: own.has(vertex.at.s),
      }));
      add('boundary', at, v, {
        values: { id: v.id },
        lines: { line },
        station: line[0] ? { s: line[0].s, l: line[0].l } : undefined,
        problem: compiled ? null : (boundaryProblem ?? null),
      });
      for (const vertex of line)
        if (!vertex.authored)
          add('boundary-vertex', at, {}, { point: 'derived', derivedFrom: at, station: { s: vertex.s, l: vertex.l } });
    }),
  );
  // Road Strips and their decorations, each repetition resolved at its own stations.
  const repeats = (elementsAt: unknown, path: string) => {
    const visit = (items: readonly unknown[], at: string) =>
      items.forEach((item, i) => {
        const v = record(item);
        if (v.kind !== 'repeat') return;
        add('repeat', `${at}/${i}`, v, { values: { every: v.every, count: v.count } });
        visit(list(v.elements), `${at}/${i}/elements`);
      });
    visit(list(elementsAt), path);
  };
  const expand = (
    items: unknown,
    at: string,
    each: (source: Record<string, unknown>, offset: number, path: string, copies: readonly CourseRepeatCopy[]) => void,
  ) => {
    try {
      expandCourseElements(
        list(items) as RepeatElement<object>[],
        at,
        expansionWork(COURSE_DOCUMENT_LIMITS.stripExpansion),
        (source, offset, path, _repeated, copies) => each(record(source), offset, path, copies),
      );
    } catch (error) {
      add('repeat', at, {}, { problem: problemOf(error, at) });
    }
  };
  /** The two edges of a Strip (its edges at its start and end), resolved as the Strip compiler resolves them. */
  const edges = (knots: readonly Record<string, unknown>[], stations: readonly (number | null)[], at: string) => {
    const lines: Record<string, ResolvedLine> = {};
    for (const side of ['left', 'right'] as const) {
      const line: { s: number; l: number; authored: boolean }[] = [];
      for (let k = 1; k < knots.length; k++) {
        const a = knots[k - 1]![side] as Lateral | null,
          b = knots[k]![side] as Lateral | null,
          start = stations[k - 1],
          end = stations[k];
        if (a === null || b === null || start === null || start === undefined || end === null || end === undefined)
          continue;
        try {
          const resolved = resolveLateralInterval(
            a,
            b,
            start,
            end,
            courseLineLookup(courseLines),
            `${at}/${side}`,
            `${at}/${side}`,
          );
          for (const vertex of resolved.vertices.slice(line.length && k > 1 ? 1 : 0))
            line.push({ s: vertex.at.s, l: vertex.l, authored: vertex.at.s === start || vertex.at.s === end });
        } catch {
          // The knot's own element carries the problem.
        }
      }
      if (line.length) lines[side] = line;
    }
    return lines;
  };
  repeats(section.strips, `${pointer}/strips`);
  expand(section.strips, `${pointer}/strips`, (source, offset, path, copies) =>
    kept(`strip ${leafKey(section.strips, `${pointer}/strips`, path, offset, copies)}`, () => {
      const kind = String(source.kind);
      if (kind === 'strip') {
        const before = elements.length;
        add('strip', path, source, {
          offset,
          copies,
          positions: ['start', 'end'],
          laterals: ['left', 'right'],
          values: { color: source.color, material: source.material },
        });
        const strip = elements[before]!;
        elements[before] = {
          ...strip,
          lines: edges([source, source], [strip.positions.start?.s ?? null, strip.positions.end?.s ?? null], path),
        };
      } else if (kind === 'text')
        add(kind, path, source, {
          offset,
          copies,
          positions: ['at'],
          laterals: ['lateral'],
          values: { text: source.text, color: source.color },
        });
    }),
  );
  // Walls: the Boundary line they follow and their color Strips.
  list(section.walls).forEach((wall, i) => {
    const at = `${pointer}/walls/${i}`;
    kept(`wall ${at} ${memo?.id(wall)}`, () => {
      const v = record(wall);
      const boundary = boundaries.get(String(v.boundary));
      add('wall', at, v, { positions: ['start', 'end'], values: { boundary: v.boundary, solid: v.solid !== null } });
      const element = elements.at(-1)!;
      const from = element.positions.start?.s,
        to = element.positions.end?.s;
      if (boundary && typeof from === 'number' && typeof to === 'number')
        try {
          elements[elements.length - 1] = {
            ...element,
            lines: {
              line: [from, ...boundary.vertices.map((vertex) => vertex.at.s).filter((s) => s > from && s < to), to].map(
                (s) => ({
                  s,
                  l: resolveCourseLateral({ boundary: boundary.id, offset: 0 }, s, courseLines, at),
                  authored: s === from || s === to,
                }),
              ),
            },
          };
        } catch (error) {
          // A wall its Boundary does not cover keeps no line, with the problem.
          elements[elements.length - 1] = {
            ...element,
            problem: element.problem ?? problemOf(error, `${at}/boundary`),
          };
        }
      repeats(v.strips, `${at}/strips`);
      expand(v.strips, `${at}/strips`, (source, offset, path, copies) => {
        list(source.knots).forEach((knot, k) => {
          const kv = record(knot);
          add('wall-strip-knot', `${path}/knots/${k}`, kv, {
            offset,
            copies,
            positions: ['at'],
            values: { bottom: kv.bottom, top: kv.top },
          });
        });
        add('wall-strip', path, source, { offset, copies, values: { color: source.color } });
      });
    });
  });
  // Sprites: each placement, its body making it an object.
  repeats(section.sprites, `${pointer}/sprites`);
  expand(section.sprites, `${pointer}/sprites`, (source, offset, path, copies) =>
    kept(`sprite ${leafKey(section.sprites, `${pointer}/sprites`, path, offset, copies)}`, () =>
      add(source.body ? 'object' : 'sprite', path, source, {
        offset,
        copies,
        positions: ['at'],
        laterals: ['lateral'],
        values: { image: source.image, palette: source.palette },
      }),
    ),
  );
  repeats(section.environments, `${pointer}/environments`);
  expand(section.environments, `${pointer}/environments`, (source, offset, path, copies) =>
    kept(`environment ${leafKey(section.environments, `${pointer}/environments`, path, offset, copies)}`, () =>
      add('environment', path, source, { offset, copies, positions: ['at'], values: { name: source.name } }),
    ),
  );
  // Ceilings, crossings and weather: each one at its written Positions, so what is said of them opens where it is written.
  list(section.ceilings).forEach((ceiling, i) =>
    kept(`ceiling ${i} ${memo?.id(ceiling)}`, () => {
      const v = record(ceiling);
      add('ceiling', `${pointer}/ceilings/${i}`, v, {
        positions: ['start', 'end'],
        laterals: ['left', 'right'],
        values: { height: v.height, color: v.color },
      });
    }),
  );
  list(section.crossings).forEach((crossing, i) =>
    kept(`crossing ${i} ${memo?.id(crossing)}`, () => {
      const v = record(crossing);
      add('crossing', `${pointer}/crossings/${i}`, v, {
        positions: ['at'],
        laterals: ['lateral'],
        values: { vehicle: v.vehicle },
      });
    }),
  );
  list(section.weather).forEach((weather, i) =>
    kept(`weather ${i} ${memo?.id(weather)}`, () => {
      const v = record(weather);
      add('weather', `${pointer}/weather/${i}`, v, { positions: ['start', 'end'], values: { falling: v.falling } });
    }),
  );
  list(section.gates).forEach((gate, i) => {
    const at = `${pointer}/gates/${i}`;
    kept(`gate ${i} ${memo?.id(gate)}`, () => {
      const v = record(gate);
      if (v.kind === 'start')
        for (const grid of ['grid', 'bikeGrid'] as const)
          list(v[grid]).forEach((slot, k) =>
            add('grid-slot', `${at}/${grid}/${k}`, record(slot), {
              positions: ['at'],
              laterals: ['lateral'],
              values: { grid, slot: k },
            }),
          );
      else add('gate', at, v, { positions: ['at'], values: { kind: v.kind, id: v.id } });
    });
  });
  // Lanes and medians: each lane's edges and centre and each median's edges, derived; their written widths (a list's
  // values at their Positions); and the roads, derived where the lanes touch.
  const path = (vertices: CompiledBoundary['vertices']): ResolvedLine =>
    vertices.map((vertex) => ({ s: vertex.at.s, l: vertex.l, authored: false }));
  const lineOf = (line: CompiledBoundary) => path(line.vertices);
  kept('lanes', () => {
    list(section.lanes).forEach((written, i) => {
      const at = `${pointer}/lanes/${i}`;
      const v = record(written);
      const element = lanes.elements[i];
      if (element?.kind === 'lane') {
        const lane = element.lane;
        add('lane', at, v, {
          values: { id: lane.id, width: v.width, center: lane === lanes.center },
          lines: { lane: lineOf(lane.center), edgeLeft: lineOf(lane.left), edgeRight: lineOf(lane.right) },
          station: { s: 0, l: courseBoundaryAt(lane.center, 0) },
        });
      } else if (element?.kind === 'median') {
        const left = (lanes.elements[i - 1] as { lane: CompiledLane }).lane,
          right = (lanes.elements[i + 1] as { lane: CompiledLane }).lane;
        add('median', at, v, {
          values: { width: v.width },
          lines: { edgeLeft: lineOf(left.right), edgeRight: lineOf(right.left) },
          station: { s: 0, l: (courseBoundaryAt(left.right, 0) + courseBoundaryAt(right.left, 0)) / 2 },
        });
      } else
        add(v.kind === 'median' ? 'median' : 'lane', at, v, {
          values: { id: v.id, width: v.width },
          problem: boundaryProblem,
        });
      // A width written as values at Positions: each value, at the middle of what it widens.
      if (Array.isArray(v.width) && element)
        list(v.width).forEach((knot, k) => {
          const kv = record(knot);
          const middle = (s: number) =>
            element.kind === 'lane'
              ? courseBoundaryAt(element.lane.center, s)
              : (courseBoundaryAt((lanes.elements[i - 1] as { lane: CompiledLane }).lane.right, s) +
                  courseBoundaryAt((lanes.elements[i + 1] as { lane: CompiledLane }).lane.left, s)) /
                2;
          let station: { s: number; l: number } | undefined;
          try {
            const s = resolve(kv.at as unknown as CoursePosition, `${at}/width/${k}/at`).s;
            station = { s, l: middle(s) };
          } catch {
            // The Position's problem is read with it.
          }
          add('width-knot', `${at}/width/${k}`, kv, {
            positions: ['at'],
            values: { width: kv.width },
            ...(station ? { station } : {}),
          });
        });
    });
    // Roads: where the lanes wider than zero touch. Between the stations where any width changes slope the roads stay the
    // same lanes; a road runs on while the next stretch has a road of the same lanes.
    if (lanes !== NO_LANES && plan) {
      const stations = lanes.center.left.vertices.map((vertex) => vertex.at.s);
      type Point = ResolvedLine[number];
      type Run = { lanes: readonly CompiledLane[]; left: Point[]; right: Point[] };
      const point = (line: CompiledBoundary, s: number) => ({ s, l: courseBoundaryAt(line, s), authored: false });
      const emit = (run: Run) =>
        add(
          'road',
          `${pointer}/lanes`,
          {},
          {
            point: 'derived',
            derivedFrom: `${pointer}/lanes`,
            values: { lanes: run.lanes.map((lane) => lane.id).join(' ') },
            lines: { roadLeft: run.left, roadRight: run.right },
            station: { s: run.left[0]!.s, l: (run.left[0]!.l + run.right[0]!.l) / 2 },
          },
        );
      let open = new Map<string, Run>();
      for (let k = 0; k + 1 < stations.length; k++) {
        const [a, b] = [stations[k]!, stations[k + 1]!];
        const next = new Map<string, Run>();
        for (const road of courseRoadsAt(lanes, (a + b) / 2)) {
          const key = road.lanes.map((lane) => lane.id).join(' ');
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
    }
  });
  return { structure: { id, pointer, length, elements }, plan, profile: height };
}
