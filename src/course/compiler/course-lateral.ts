import type { StripEdgeLine } from '../strip-slabs.js';
import { COURSE_DOCUMENT_LIMITS } from '../course-limits.js';
import { type Lateral, type CoursePosition, type SectionDocument } from '../course-document.js';
import type { CompiledCoursePosition } from '../course-geometry.js';
import { boundaryEdgeAt, courseBoundaryAt, type CompiledBoundary } from '../course-boundaries.js';
import { courseLineOf, type CompiledLanes, type CourseLines } from '../course-lanes.js';
import { requireCourse } from '../course-diagnostics.js';

/** The line a Lateral reference reads: a Boundary or a lane's; undefined when the reference names none. */
export type LineLookup = (reference: Exclude<Lateral, number>, path: string) => CompiledBoundary | undefined;

/** References must cover the whole interval in which their expression is evaluated. */
function lateralBoundary(lateral: Lateral, start: number, end: number, lookup: LineLookup, path: string) {
  if (typeof lateral === 'number') return null;
  const field = 'boundary' in lateral ? `${path}/boundary` : `${path}/lane`;
  const boundary = lookup(lateral, field);
  requireCourse(
    boundary !== undefined,
    field,
    'boundary' in lateral ? 'Unknown Section Boundary' : 'Unknown lane',
    'unresolved_reference',
  );
  requireCourse(
    boundary.vertices[0]!.at.s <= start && boundary.vertices.at(-1)!.at.s >= end,
    field,
    `Boundary must cover the referenced interval [${start}, ${end}]`,
    'invalid_boundary',
  );
  return boundary;
}

/** Whether two references read the same line at the same offset. */
function sameReference(a: Lateral, b: Lateral): boolean {
  if (typeof a === 'number' || typeof b === 'number' || a.offset !== b.offset) return false;
  if ('boundary' in a) return 'boundary' in b && a.boundary === b.boundary;
  return 'lane' in b && a.lane === b.lane && a.side === b.side;
}

function lateralAt(lateral: Lateral, boundary: CompiledBoundary | null, s: number): number {
  return typeof lateral === 'number' ? lateral : courseBoundaryAt(boundary!, s, lateral.offset);
}

function checkedLateral(l: number, path: string): number {
  requireCourse(
    Number.isFinite(l) && Math.abs(l) <= COURSE_DOCUMENT_LIMITS.lateralMeters,
    path,
    `Resolved lateral position must be within +/-${COURSE_DOCUMENT_LIMITS.lateralMeters} m`,
    'invalid_numeric_domain',
  );
  return l;
}

/** The lookup of a Section's compiled lines. */
export function courseLineLookup(lines: CourseLines): LineLookup {
  return (reference) => courseLineOf(reference, (id) => lines.boundaries.get(id), lines.lanes);
}

/** Sprites, each expanded row instance and grid slots publish only their resolved l. */
export function resolveCourseLateral(lateral: Lateral, s: number, lines: CourseLines, path: string): number {
  const boundary = lateralBoundary(lateral, s, s, courseLineLookup(lines), path);
  return checkedLateral(lateralAt(lateral, boundary, s), path);
}

/** The stations of a Boundary's vertices inside an interval, from the edge holding its start on. */
function stationsInside(boundary: CompiledBoundary | null, start: number, end: number): number[] {
  const stations: number[] = [];
  if (boundary === null) return stations;
  for (let i = boundaryEdgeAt(boundary.vertices, start) + 1; boundary.vertices[i]!.at.s < end; i++)
    stations.push(boundary.vertices[i]!.at.s);
  return stations;
}

/**
 * Shared Boundary/Strip knot rule; references are sampled before the authored endpoint blend. `lines` makes the
 * interval's lines, one from each vertex to the next, which a Strip's edges alone read.
 */
export function resolveLateralInterval(
  a: Lateral,
  b: Lateral,
  start: number,
  end: number,
  lookup: LineLookup,
  aPath: string,
  bPath: string,
) {
  const left = lateralBoundary(a, start, end, lookup, aPath);
  const right = lateralBoundary(b, start, end, lookup, bPath);
  const vertices = [...new Set([start, ...stationsInside(left, start, end), ...stationsInside(right, start, end), end])]
    .sort((a, b) => a - b)
    .map((s) => {
      const av = lateralAt(a, left, s),
        bv = lateralAt(b, right, s);
      return Object.freeze({
        at: Object.freeze({ s }),
        l:
          s === end
            ? checkedLateral(bv, bPath)
            : checkedLateral(s === start ? av : av + (bv - av) * ((s - start) / (end - start)), aPath),
      });
    });
  const lines = (): StripEdgeLine[] => {
    // Following one reference, the interval's inner vertices are the Boundary's own, and its lines the Boundary's edges.
    const own = typeof a !== 'number' && sameReference(a, b) ? { offset: a.offset, vertices: left!.vertices } : null;
    const first = own ? boundaryEdgeAt(own.vertices, start) : 0;
    return vertices.slice(1).map((next, i) => {
      if (!own) return Object.freeze({ start: vertices[i]!.at.s, end: next.at.s, from: vertices[i]!.l, to: next.l });
      const from = own.vertices[first + i]!,
        to = own.vertices[first + i + 1]!;
      return Object.freeze({
        start: from.at.s,
        end: to.at.s,
        from: from.l + own.offset,
        to: to.l + own.offset,
        anchored: true as const,
      });
    });
  };
  return { vertices, lines };
}

/** Resolve the acyclic Section graph before material or rendering compilation. */
export function compileCourseBoundaries(
  sources: SectionDocument['boundaries'],
  lanes: CompiledLanes,
  resolve: (at: CoursePosition, path: string) => CompiledCoursePosition,
  path: string,
): readonly CompiledBoundary[] {
  const table = new Map(sources.map((source, i) => [source.id, { source, path: `${path}/${i}` }]));
  const compiled = new Map<string, CompiledBoundary>();
  const visiting = new Set<string>();
  const lookup: LineLookup = (reference, referencePath) =>
    courseLineOf(reference, (id) => compile(id, referencePath), lanes);
  let vertexCount = 0;
  const compile = (id: string, referencePath: string): CompiledBoundary | undefined => {
    const ready = compiled.get(id);
    if (ready) return ready;
    const entry = table.get(id);
    if (!entry) return undefined;
    requireCourse(!visiting.has(id), referencePath, 'Boundary references must be acyclic', 'invalid_boundary');
    visiting.add(id);
    const at = `${entry.path}/knots`;
    const authored = entry.source.knots.map((knot, i) => ({
      at: resolve(knot.at, `${at}/${i}/at`),
      lateral: knot.lateral,
    }));
    requireCourse(authored.length >= 2, at, 'Boundary needs at least two knots', 'invalid_boundary');
    for (let i = 1; i < authored.length; i++)
      requireCourse(
        authored[i]!.at.s > authored[i - 1]!.at.s,
        `${at}/${i}`,
        'Resolved knots must be strictly increasing',
        'invalid_boundary',
      );
    const vertices: CompiledBoundary['vertices'][number][] = [];
    for (let i = 1; i < authored.length; i++) {
      const a = authored[i - 1]!,
        b = authored[i]!;
      const resolved = resolveLateralInterval(
        a.lateral,
        b.lateral,
        a.at.s,
        b.at.s,
        lookup,
        `${at}/${i - 1}/lateral`,
        `${at}/${i}/lateral`,
      );
      const added = resolved.vertices.length - (i === 1 ? 0 : 1);
      requireCourse(
        vertexCount + added <= COURSE_DOCUMENT_LIMITS.boundaryVertices,
        at,
        'Resolved Boundary vertices exceed the Section limit',
        'resource_limit',
      );
      vertexCount += added;
      vertices.push(...resolved.vertices.slice(i === 1 ? 0 : 1));
    }
    const boundary = Object.freeze({ id, vertices: Object.freeze(vertices) });
    compiled.set(id, boundary);
    visiting.delete(id);
    return boundary;
  };
  return Object.freeze(sources.map((source, i) => compile(source.id, `${path}/${i}`)!));
}
