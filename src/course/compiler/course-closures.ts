import { courseBoundaryAt, type CompiledBoundary } from '../course-boundaries.js';
import { FORK_BARRIER, type CourseDocument, type CoursePosition, type SpriteDocument } from '../course-document.js';
import { compileCourseGeometry, nearestCourseJoint, resolveCoursePosition } from '../course-geometry.js';
import { courseLane } from '../course-lanes.js';
import { COURSE_DOCUMENT_LIMITS } from '../course-limits.js';
import { compileCourseLanes } from './course-lanes.js';
import { compileCourseBoundaries } from './course-lateral.js';
import { compileCourseParting } from './course-parting.js';

/**
 * The barricades of a parting ([Barricades](../../../docs/specifications/courses.md#barricades)), metres: a row stands
 * every `row`; a lane more is closed every `rowsALane` rows; `rowsPast` rows stand past the parting. One stands in each
 * closed lane it fits in, `width` wide, and past the parting one in each `lane` across the road not taken.
 */
const BARRICADES = Object.freeze({ row: 12, rowsALane: 3, rowsPast: 2, width: 2.4, lane: 3.5 });

/** What closes in one Section: the station each closed lane is closed from, by its ID, and the barricades standing there. */
export interface SectionClosures {
  readonly closed: ReadonlyMap<string, number>;
  readonly barricades: readonly SpriteDocument[];
}

/**
 * The closed lanes and the barricades of `document`'s Sections, by index: where the roads part, the lanes before it that
 * lie beyond the parting's line, lateral 0 at its Section's start, on the side not taken.
 */
export function compileCourseClosures(document: CourseDocument): ReadonlyMap<number, SectionClosures> {
  const { row, rowsALane, rowsPast, width, lane: across } = BARRICADES;
  const closures = new Map<number, { closed: Map<string, number>; barricades: SpriteDocument[] }>();
  const laid = new Map<number, ReturnType<typeof lay>>();
  const lay = (index: number) => {
    const section = document.sections[index]!,
      path = `/sections/${index}`;
    const { length, joints } = compileCourseGeometry(section, path);
    const resolve = (at: CoursePosition, path: string) => resolveCoursePosition(at, joints, path);
    const lanes = compileCourseLanes(section, resolve, length, `${path}/lanes`);
    const all = lanes.elements.flatMap((element) => (element.kind === 'lane' ? [element.lane] : []));
    const lines = () => compileCourseBoundaries(section.boundaries, lanes, resolve, `${path}/boundaries`);
    return { section, path, length, joints, lanes, all, lines };
  };
  const sectionAt = (index: number) => {
    const section = laid.get(index) ?? lay(index);
    laid.set(index, section);
    return section;
  };
  const closuresOf = (index: number) => {
    const found = closures.get(index) ?? { closed: new Map<string, number>(), barricades: [] };
    closures.set(index, found);
    return found;
  };
  document.sections.forEach(({ parting }, fork) => {
    // The compiler of the course refuses one at its first Section.
    if (!parting || fork === 0) return;
    const beyond = parting.side === 'left' ? 1 : -1;
    const image = FORK_BARRIER[parting.side];
    const stand = (index: number, s: number, lateral: number) => {
      const { joints } = sectionAt(index);
      const joint = nearestCourseJoint(joints, s);
      const at = { joint, offset: s - joints.stations.get(joint)! };
      closuresOf(index).barricades.push(
        Object.freeze({ kind: 'sprite', image, palette: 'original', at, lateral, groundOffset: 0 }),
      );
    };
    /** The lanes of Section `index` at station `s` beyond its lateral `line`, the outermost first. */
    const lanesBeyond = (index: number, s: number, line: number) =>
      sectionAt(index)
        .all.filter(
          (lane) => courseBoundaryAt(lane.width, s) > 0 && beyond * (courseBoundaryAt(lane.center, s) - line) > 0,
        )
        .sort((a, b) => beyond * (courseBoundaryAt(b.center, s) - courseBoundaryAt(a.center, s)));
    // Back from the parting over all the rows can reach: each Section with its start and end, metres from the parting,
    // and the lateral the parting's line lies at in it.
    const farthest = row * rowsALane * COURSE_DOCUMENT_LIMITS.lanes;
    const before: { index: number; start: number; end: number; line: number }[] = [];
    for (let index = fork - 1, end = 0, line = 0; index >= 0 && end > -farthest; index--) {
      const { section, lanes, length } = sectionAt(index);
      const exit = section.exit && courseLane(lanes, section.exit.lane);
      // The course's Links refuse a Section that names no lane to leave by.
      if (!exit) return;
      line += courseBoundaryAt(exit.center, length) - courseBoundaryAt(sectionAt(index + 1).lanes.center.center, 0);
      before.push({ index, start: end - length, end, line });
      end -= length;
    }
    const at = (d: number) => before.find(({ start }) => start <= d);
    // The lanes that close are those a row before the parting; lane `k`, from the outermost, closes `from(k)` from it.
    const last = at(-row);
    const count = last ? lanesBeyond(last.index, -row - last.start, last.line).length : 0;
    const from = (k: number) => (1 - rowsALane * (count - k)) * row;
    for (const { index, start, end, line } of before) {
      if (end <= from(0)) break;
      const rows = new Set<number>();
      for (let d = from(0); d < end; d += row) if (d >= start) rows.add(d);
      const { closed } = closuresOf(index);
      for (const d of new Set([Math.max(start, from(0)), ...rows, end]))
        for (const [k, lane] of lanesBeyond(index, d - start, line).entries()) {
          if (k >= count || from(k) > d) break;
          if (!closed.has(lane.id)) closed.set(lane.id, Math.max(0, from(k) - start));
          if (rows.has(d) && courseBoundaryAt(lane.width, d - start) >= width)
            stand(index, d - start, courseBoundaryAt(lane.center, d - start));
        }
    }
    // Past it the lanes beyond its line are closed over its Section; the road not taken's rows stand across it, clear of
    // the open lanes.
    const { all, path, lines } = sectionAt(fork);
    const leading = lanesBeyond(fork, 0, 0);
    for (const lane of leading) closuresOf(fork).closed.set(lane.id, 0);
    const { roadNotTaken } = compileCourseParting(parting, lines(), `${path}/parting`);
    for (let s = 0; s <= rowsPast * row && s < roadNotTaken.end; s += row) {
      const outward = (edges: readonly CompiledBoundary[]) => edges.map((edge) => beyond * courseBoundaryAt(edge, s));
      const open = all.filter((lane) => !leading.includes(lane) && courseBoundaryAt(lane.width, s) > 0);
      const inner = Math.max(
        Math.min(...outward(roadNotTaken.edges)),
        ...outward(open.flatMap(({ left, right }) => [left, right])),
      );
      const room = Math.max(...outward(roadNotTaken.edges)) - inner;
      const abreast = Math.floor(room / across);
      for (let i = 0; i < abreast; i++) stand(fork, s, beyond * (inner + (room * (i + 0.5)) / abreast));
    }
  });
  return closures;
}
