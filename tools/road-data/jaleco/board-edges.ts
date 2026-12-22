/**
 * A board course's edges ([Original road data](../../../docs/original-road-data.md#two-roads)): its limits either side,
 * the outermost bands its ground reaches out from, and where its road is open at a side.
 */
import { groundMaterial } from '../shared/ground-material.js';
import type { ProgramLimits } from '../shared/program-limits.js';
import type { RoadSpan, SectionParts } from '../shared/road-layout.js';
import { knotsWithin } from '../shared/slanted-lines.js';
import type { BoardPictures } from './board-pictures.js';
import type { BoardPlan } from './board-plan.js';
import { LIMIT_UNITS, type BoardStage } from './board-stage.js';
import { LINE_TOLERANCE, type BoardStreets } from './board-streets.js';
import { crossingMargin, roadLateral, type LaidBoard, type StreetReading } from './board-strips.js';
import { byPaint } from './picture-strips.js';
import type { RoadNumber } from './road-tables.js';

/**
 * The positions a board course's limits are given at: road 1's centre's knots, and where two streets cross, those within
 * `LINE_TOLERANCE` of the street the course is on.
 */
export function limitStops(unit: number, { knots }: BoardPlan, { crossings, bend }: BoardStreets): number[] {
  const crossingStops = crossings.flatMap((x) =>
    (
      [
        [x.from, x.corner.at],
        [x.corner.at, x.to],
      ] as const
    ).flatMap(([a, b]) =>
      [-1, 1].flatMap((side) =>
        knotsWithin((p) => bend(Math.min(p, b - 1e-9), side * LIMIT_UNITS) * unit, a, b, LINE_TOLERANCE).map(
          ([p]) => p,
        ),
      ),
    ),
  );
  return [...new Set([...knots, ...crossingStops])].sort((a, b) => a - b);
}

/**
 * The limits of a Section ending at position `to`, at `stops`: `LIMIT_UNITS` beyond the outermost road's centre on each
 * side, road 1's held up to a jump back or to where it is the road not taken at the Section's end, as its picture is, so
 * that they jump only at its ends.
 */
export function limitsTo(
  { stage: { unit, clearGround }, road, streets: { bend }, station }: LaidBoard,
  stops: readonly number[],
  to: number,
): ProgramLimits {
  const { leavesAt, jumpsBack, lateral1, plan } = road;
  const side = (way: -1 | 1): [number, number][] => {
    const knots = stops.map((p): [number, number] => {
      const atEnd = p >= to - 1e-6;
      const road1 =
        p < leavesAt
          ? [jumpsBack.includes(p) && atEnd ? lateral1.at(p - 1) : lateral1.at(p)]
          : p === leavesAt && atEnd
            ? [plan.beside.lateralAt(p)]
            : [];
      return [station(p), bend(p, way * (Math.max(0, ...road1.map((c) => way * c)) + LIMIT_UNITS)) * unit];
    });
    return [[0, knots[0]![1]], ...knots];
  };
  return { left: side(-1), right: side(1), ground: clearGround };
}

/**
 * The outermost bands of the Section over `span`, its streets' lines `readings`, which its ground's material reaches out
 * from: the outer road's outer runs on each side, or within a crossing's turn its street's.
 */
export function outermostBands(
  { stage, road, streets: { bend }, pictures: { drawn, runsOf }, positionOf }: LaidBoard,
  span: RoadSpan,
  readings: readonly StreetReading[],
): SectionParts['outermost'] {
  const { unit, clearGround } = stage;
  const { lateral1, leavesAt, roads } = road;
  const mid = (Math.max(positionOf(span.from), 0) + positionOf(span.to)) / 2;
  const centreOf = (r: RoadNumber) => (r === 1 ? lateral1.at(mid) : 0);
  const roadsDrawn = ([1, 2] as const).filter((r) => drawn(r, mid) && !(r === 1 && mid >= leavesAt));
  const along = readings.find((d) => d.course && d.from <= mid && mid <= d.to);
  const edge = along ? crossingMargin(unit) : 1;
  const outer = (side: -1 | 1) => {
    const outerRoad = roadsDrawn.reduce((r, q) => (side * (centreOf(q) - centreOf(r)) > 0 ? q : r));
    const runs = along ? byPaint(stage.runsOf(roads.original(2, mid), along.picture, mid)) : runsOf(outerRoad, mid);
    const { run, colors } = side < 0 ? runs[0]! : runs.at(-1)!;
    const [from, to] = side < 0 ? [edge - LIMIT_UNITS, run.to] : [run.from, LIMIT_UNITS - edge];
    const place = (x: number) => (along ? along.place(x) : roadLateral(outerRoad, x, unit));
    const shown = [...new Set(colors.filter((c): c is number => c !== null))];
    return {
      band: {
        left: bend(mid, centreOf(outerRoad) + from) * unit,
        right: bend(mid, centreOf(outerRoad) + to) * unit,
        colors: [colors[0] ?? 0],
        material: shown.length === 0 ? clearGround : groundMaterial(shown),
      },
      left: place(from),
      right: place(to),
    };
  };
  return [outer(-1), outer(1)];
}

/**
 * Where a board course's road is open at a side, positions: every road drawn there has no picture out to that side, its
 * outer run clear, so that the far view shows below the horizon; read in each stretch its pictures are cut into, outside
 * the turns where two streets cross.
 */
export function openEdgesOf(
  { end }: BoardStage,
  { crossingAt }: BoardStreets,
  { cutsAt, drawn, runsOf }: BoardPictures,
) {
  const openEdges: { from: number; to: number; side: -1 | 1 }[] = [];
  const bounds = [0, ...cutsAt, end];
  for (const side of [-1, 1] as const)
    bounds.slice(0, -1).forEach((from, k) => {
      const to = bounds[k + 1]!;
      const at = (from + to) / 2;
      const open = (road: RoadNumber) => runsOf(road, at).at(side < 0 ? 0 : -1)!.run.pen === null;
      if (crossingAt(at) || !([1, 2] as const).filter((road) => drawn(road, at)).every(open)) return;
      const last = openEdges.at(-1);
      if (last && last.side === side && last.to === from) last.to = to;
      else openEdges.push({ from, to, side });
    });
  return openEdges;
}
