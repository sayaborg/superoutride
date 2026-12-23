/**
 * A board course's Section's strips ([Original road data](../../../docs/original-road-data.md#two-roads)): each stretch
 * between two changes of its pictures, its roads' pictures one over the other and its streets' along their lines.
 */
import type { CoursePosition, Lateral, StripDocument } from '../../../src/course/course-document.js';
import type { RoadSpan } from '../shared/road-layout.js';
import type { Material } from '../shared/road-surface.js';
import { micrometre } from '../shared/section-writing.js';
import { knotsWithin } from '../shared/slanted-lines.js';
import type { BoardPictures } from './board-pictures.js';
import type { BoardPlan } from './board-plan.js';
import { LIMIT_UNITS, type BoardStage, type ColoredRun } from './board-stage.js';
import { LINE_TOLERANCE, type BoardStreets } from './board-streets.js';
import { byPaint, laysOwnBand, mostCommon, sidesOf, stretchStrips } from './picture-strips.js';
import type { RoadNumber } from './road-tables.js';

/** A board course as it is laid along: its stage, its roads, streets and pictures, and its stations. */
export interface LaidBoard {
  readonly stage: BoardStage;
  readonly road: BoardPlan;
  readonly streets: BoardStreets;
  readonly pictures: BoardPictures;
  /** Where the course's road begins, a position's station and a station's position. */
  readonly back: number;
  station(p: number): number;
  positionOf(s: number): number;
}

/** A line drawn along a street within a Section: the Boundaries its picture is read from, and where a line across lies. */
export type StreetReading = BoardStreets['lined'][number] & {
  readonly boundaries: readonly {
    readonly id: string;
    readonly knots: readonly { readonly at: CoursePosition; readonly lateral: number }[];
  }[];
  /** The Lateral `x` units right of the street's centre. */
  place(x: number): Lateral;
};

/**
 * How far within the limits a crossing's road's material and outermost bands end, units: a unit, as a road's elsewhere,
 * and as far again as its lines may lie from their true places, so that only the limits bound its union.
 */
export const crossingMargin = (unit: number) => 1 + Math.ceil((2 * LINE_TOLERANCE) / unit);

/**
 * The lines a crossing's pictures are read from within a Section over `span`, each a Boundary within `LINE_TOLERANCE` of
 * its true line, and each edge's line and offset from it.
 */
export function streetReadings(
  { stage: { unit }, streets: { lined, readingOver }, station, positionOf }: LaidBoard,
  span: RoadSpan,
  positionAt: (s: number) => CoursePosition,
): StreetReading[] {
  const [pa, pb] = [Math.max(0, positionOf(span.from)), positionOf(span.to)];
  return lined
    .filter((d) => d.from < pb - 1e-6 && d.to > pa + 1e-6)
    .map((d) => {
      const [a, b] = [Math.max(d.from, pa), Math.min(d.to, pb)];
      const within = (p: number) => Math.min(Math.max(p, a), b - 1e-9);
      const reading = readingOver(d, a, b);
      const boundaries = reading.lines.map((r, k) => ({
        id: `${d.id}-${k}`,
        knots: knotsWithin(
          (s) => d.line.lateral(within(positionOf(s)), r / unit) * unit,
          station(a),
          station(b),
          LINE_TOLERANCE,
        ).map(([s, v]) => ({ at: positionAt(s), lateral: micrometre(v) })),
      }));
      const place = (x: number): Lateral => {
        const { line, offset } = reading.read(x * unit);
        return { boundary: boundaries[line]!.id, offset: micrometre(offset) };
      };
      return { ...d, boundaries, place };
    });
}

/** Road `road`'s Lateral `x` units right of its centre: P's, or road 1's from its Boundary. */
export const roadLateral = (road: RoadNumber, x: number, unit: number): Lateral =>
  road === 2 ? micrometre(x * unit) : { boundary: 'road-1-centre', offset: micrometre(x * unit) };

/**
 * A road's runs with what the road over it, its runs `over`, paints at every place of a stretch left out, clear: the
 * original's second road covers its first wherever its pen is not clear (MAME's description). `shifts` are how far
 * right of this road's centre the other's lies along the stretch, units.
 */
function uncovered(runs: readonly ColoredRun[], over: readonly ColoredRun[], shifts: readonly number[]) {
  const [least, most] = [Math.min(...shifts), Math.max(...shifts)];
  const painted: [number, number][] = [];
  for (const { run } of over) {
    if (run.pen === null) continue;
    const last = painted.at(-1);
    if (last && last[1] === run.from) last[1] = run.to;
    else painted.push([run.from, run.to]);
  }
  const covers = painted.map(([from, to]) => [from + most, to + least] as const).filter(([from, to]) => to > from);
  return runs.flatMap((r) => {
    const pieces: ColoredRun[] = [];
    let from = r.run.from;
    for (const [a0, b0] of covers) {
      const [a1, b1] = [Math.max(a0, from), Math.min(b0, r.run.to)];
      if (b1 <= a1) continue;
      if (a1 > from) pieces.push({ ...r, run: { ...r.run, from, to: a1 } });
      pieces.push({
        run: { ...r.run, from: a1, to: b1, pen: null, paint: 'clear' },
        colors: r.colors.map(() => null),
        material: null,
      });
      from = b1;
    }
    if (from < r.run.to) pieces.push({ ...r, run: { ...r.run, from } });
    return pieces;
  });
}

/**
 * The strips of the Section over `span`, its streets' lines `readings` and road 1's centre at `road1Knots` (metres right
 * of P at stations): each stretch's in order, cut where either road's picture changes or one is drawn or not.
 */
export function sectionStrips(
  board: LaidBoard,
  span: RoadSpan,
  positionAt: (s: number) => CoursePosition,
  readings: readonly StreetReading[],
  road1Knots: readonly (readonly [number, number])[],
): StripDocument[] {
  const { stage, back, station, positionOf } = board;
  const { unit, clearGround } = stage;
  const { shownIn, leavesAt, roads } = board.road;
  const { pictureOf } = board.streets;
  const { cutsAt, drawn, pictured, runsOf } = board.pictures;
  const margin = crossingMargin(unit);
  const stripe = { period: stage.stripePeriod * unit, zero: back, unit };
  const lateral = (road: RoadNumber, x: number) => roadLateral(road, x, unit);

  const stretch = (a: number, b: number): StripDocument[] => {
    const at = (Math.max(positionOf(a), 0) + positionOf(b)) / 2;
    const { whole, band, over: laidOver } = stretchStrips({ a, b, positionAt }, stripe);
    // Each road's centre at the stretch's ends and at road 1's knots between, as its Boundary lays it there.
    const centresOf = (road: RoadNumber) =>
      road === 2
        ? [0]
        : [a, ...road1Knots.filter(([s]) => s > a && s < b).map(([s]) => s), b].map((s) =>
            shownIn(Math.max(0, positionOf(s)), positionOf(span.to)),
          );
    // The original's second road over its first, whichever is P.
    const [under, over] = roads.original(2, at) === 2 ? ([1, 2] as const) : ([2, 1] as const);
    const shown = (road: RoadNumber): readonly ColoredRun[] =>
      road === over || !pictured(over, at)
        ? runsOf(road, at)
        : uncovered(
            runsOf(road, at),
            runsOf(over, at),
            centresOf(over).flatMap((o) => centresOf(road).map((r) => o - r)),
          );
    /** A road's picture's strips: its clear runs' alone (`clear`), or its painted ones'. */
    const layer = (road: RoadNumber, clear: boolean): StripDocument[] => {
      if (!pictured(road, at)) return [];
      // The road not taken's picture has no material: the car never reaches it.
      const away = road === 1 && at >= leavesAt;
      const groundOf = (material: Material | null) => (away ? null : (material ?? clearGround));
      // Beside a street's half in its picture its neighbouring runs of one paint are one, so that both keep within
      // the format's; beside a plain one, as it is.
      const own = shown(road);
      const beside = readings.some((d) => !d.course && !d.plain && d.from <= at && at <= d.to);
      const runs = (beside ? byPaint(own) : own).map(({ run, colors, material }) => ({
        colors,
        ground: groundOf(material),
        width: run.to - run.from,
        clear: run.pen === null,
        left: lateral(road, run.from),
        right: lateral(road, run.to),
        run,
      }));
      // Its inner runs of this layer that are painted: the most common of them across, its stripe and ground, is laid
      // beneath each stretch of them, and each over it only where it differs, so that a picture keeps within the
      // format's active strips.
      const onBase = (k: number) =>
        k > 0 && k < runs.length - 1 && runs[k]!.clear === clear && runs[k]!.colors[0] !== null;
      const base = mostCommon(runs.filter((_, k) => onBase(k)));
      // Its runs whose material is not the one beneath, laying no band of their own.
      const bare = runs.map(
        (run, k) => base !== null && onBase(k) && !laysOwnBand(run.colors, base.colors) && run.ground !== base.ground,
      );
      return runs.flatMap(({ run, colors, ground, left, right, clear: isClear }, k) => {
        if (isClear !== clear) return [];
        if (base && onBase(k)) {
          let last = k;
          while (onBase(last + 1)) last++;
          // The most common run beneath the stretch of runs from here, where it starts.
          const beneath = onBase(k - 1) ? [] : band(base.colors, base.ground, left, runs[last]!.right);
          // Its material where it is not the one beneath: on its own band where it lays one, else laid alone, once
          // over each run of neighbours of that material that lay none.
          const joins = (j: number) => bare[j] && runs[j]!.ground === ground;
          let end = k;
          if (joins(k) && !joins(k - 1)) while (joins(end + 1)) end++;
          const grounding = !joins(k) || joins(k - 1) ? [] : [whole(left, runs[end]!.right, null, ground)];
          return [
            ...beneath,
            ...grounding,
            ...laidOver(colors, base.colors, ground === base.ground ? null : ground, left, right),
          ];
        }
        const [first, last] = [k === 0, k === runs.length - 1];
        const colored = band(colors, first || last ? null : ground, first ? null : left, last ? null : right);
        // An outer run's material out to within a unit of the picture's end, inside the limits, whose ground reaches on;
        // none where the road over it leaves the run nothing within that unit.
        const [inner, outer] = first ? [1 - LIMIT_UNITS, run.to] : [run.from, LIMIT_UNITS - 1];
        const reaching =
          (first || last) && !away && inner < outer
            ? [whole(lateral(road, inner), lateral(road, outer), null, ground)]
            : [];
        return [...reaching, ...colored];
      });
    };
    // A street's picture along its line where two cross, the two drawn alike (K, 2026-11-28), its runs in three
    // groups: its sides (`sides`: its runs outside its carriageway and its edges, and its outermost line on each
    // side where it has lines on both, its edge lines), its carriageway's surface (`surface`: each stretch of it
    // between its sides, the most common of its runs laid beneath the stretch and each other over it where it
    // differs), and its paint within its edges (`inner`: its other lines, lane lines and rails). The course's
    // outermost runs reach out on their sides as its road's do elsewhere, their material within its limits; a half
    // the course does not take has no material.
    const streetLayers = (d: StreetReading) => {
      const drawnRuns = pictureOf(d, at).filter(({ run, colors }) => run.pen !== null && colors[0] !== null);
      const isSide = sidesOf(drawnRuns);
      const runs = drawnRuns.map(({ run, colors, material }, k) => ({
        colors,
        ground: d.course ? (material ?? clearGround) : null,
        width: run.to - run.from,
        group: isSide[k] ? 'sides' : run.paint !== 'line' ? 'surface' : 'inner',
        left: d.place(run.from),
        right: d.place(run.to),
      }));
      const sides = runs.flatMap(({ colors, ground, left, right, group }, k) => {
        if (group !== 'sides') return [];
        if (d.course && k === 0)
          return [whole(d.place(margin - LIMIT_UNITS), right, null, ground), ...band(colors, null, null, right)];
        if (d.course && k === runs.length - 1)
          return [whole(left, d.place(LIMIT_UNITS - margin), null, ground), ...band(colors, null, left, null)];
        return band(colors, ground, left, right);
      });
      const inner = runs.flatMap((r) => (r.group === 'inner' ? band(r.colors, r.ground, r.left, r.right) : []));
      // Its carriageway's stretches between its sides.
      const stretches: (typeof runs)[] = [];
      runs.forEach((r, k) => {
        if (r.group === 'sides') return;
        if (k > 0 && runs[k - 1]!.group !== 'sides') stretches.at(-1)!.push(r);
        else stretches.push([r]);
      });
      const surface = stretches.flatMap((run) => {
        const surfaces = run.filter((r) => r.group === 'surface');
        const base = mostCommon(surfaces);
        if (!base) return [];
        return [
          ...band(base.colors, base.ground, run[0]!.left, run.at(-1)!.right),
          ...surfaces.flatMap(({ colors, ground, left, right }) => [
            ...(ground === base.ground ? [] : [whole(left, right, null, ground)]),
            ...laidOver(colors, base.colors, null, left, right),
          ]),
        ];
      });
      return { ends: d.ends, sides, surface, inner };
    };
    const here = readings.filter((d) => d.from <= at && at <= d.to);
    const halves = here.filter((d) => !d.course).map(streetLayers);
    const taken = here.filter((d) => d.course).map(streetLayers);
    // Within a crossing's turn, its two streets alike: their sides, then their carriageways' surfaces, then their
    // paint within their edges, so that each one's lines run on across the other's carriageway and its sides stop
    // at it; at a T the street the course comes on ends at the other's near edge, its paint beneath the other's
    // surface.
    const crossed = (streets: readonly ReturnType<typeof streetLayers>[]) => {
      const crossing = streets.filter((d) => !d.ends);
      return [
        ...streets.flatMap((d) => d.sides),
        ...streets.filter((d) => d.ends).flatMap((d) => [...d.surface, ...d.inner]),
        ...crossing.flatMap((d) => d.surface),
        ...crossing.flatMap((d) => d.inner),
      ];
    };
    if (taken.length) return crossed([...taken, ...halves]);
    // A road not pictured as the two part in height: its ground's color, its outer runs' on each side of its centre,
    // in its place beneath all, with no material (K, 2026-12-11).
    const grounds = ([1, 2] as const).flatMap((road) => {
      if (!drawn(road, at) || pictured(road, at)) return [];
      const runs = runsOf(road, at);
      const [left, right] = [runs[0]!, runs.at(-1)!];
      return [
        ...(left.run.pen === null ? [] : band(left.colors, null, null, lateral(road, 0))),
        ...(right.run.pen === null ? [] : band(right.colors, null, lateral(road, 0), null)),
      ];
    });
    // Its streets that cross one another, then the road over's clear runs, the picture of the road beneath over them, or
    // none, then the road over's own.
    return [...grounds, ...crossed(halves), ...layer(over, true), ...layer(under, false), ...layer(over, false)];
  };

  const ends = [span.from, ...cutsAt.map(station).filter((s) => s > span.from + 1e-6 && s < span.to - 1e-6), span.to];
  return ends.slice(0, -1).flatMap((a, j) => {
    const b = ends[j + 1]!;
    return b - a > 1e-3 ? stretch(a, b) : [];
  });
}
