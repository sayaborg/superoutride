/**
 * The plan of JALECO's driving board's two roads ([Original road
 * data](../../../docs/originals/README.md#plan-from-a-tables-arcs), [CISCO HEAT road
 * data](../../../docs/originals/cisco-heat/road-data.md#its-plan)): each road's table of arcs laid by the shared rule,
 * road 2 P and road 1 beside it from its own table.
 */
import {
  arcPlan,
  crossingStreets,
  meetingsWithP,
  onesWithP,
  secondRoad,
  type ArcPlanLimits,
  type ArcRecord,
  type ArcTurn,
} from '../shared/arc-plan.js';
import { ANGLE_RADIANS, TURN_UNITS, type RoadPlanRecord } from './road-tables.js';

/**
 * A plan record as the shared rule reads it, its heading left positive in a plane whose x runs along heading 0: the
 * table's heading turns right, its +6 lies a quarter turn to the right.
 */
export const arcRecord = (r: RoadPlanRecord): ArcRecord => ({
  start: r.start,
  radius: r.radius,
  side: r.side,
  heading: -r.heading * ANGLE_RADIANS,
  x: r.x,
  y: -r.y,
});

/**
 * A stage's plan to `end`: road 2's table laid as P (K, 2026-11-09), and road 1 beside it from its own table, each
 * record checked within `limits` but where road 1 jumps back onto P and where each changes road (`changes`: its records
 * from there the other road's), no arc tighter than `least` (metres, `leastLaneRadius`) at `metres` a position; and the
 * streets that cross at a turn of P's (`streets`).
 */
export function twoRoadPlan(
  road1: readonly RoadPlanRecord[],
  road2: readonly RoadPlanRecord[],
  end: number,
  metres: number,
  least: (from: number, to: number, side: 'left' | 'right') => number,
  limits: ArcPlanLimits,
  changes: readonly number[] = [],
) {
  const [p, q] = [road2, road1].map((records) => records.map(arcRecord));
  const pPlan = arcPlan(p!, end, metres, least, limits, changes);
  const qPlan = arcPlan(q!, end, metres, least, limits, [...meetingsWithP(p!, q!, end), ...changes]);
  return {
    p: pPlan,
    road1: qPlan,
    beside: secondRoad(p!, pPlan, q!, qPlan, end),
    streets: (turn: ArcTurn) => crossingStreets(p!, pPlan, turn),
  };
}

/** Where a stage's two roads lie at one place to `end`: the runs of road 1's records one with road 2's (`onesWithP`). */
export const roadsTogether = (road1: readonly RoadPlanRecord[], road2: readonly RoadPlanRecord[], end: number) =>
  onesWithP(road2.map(arcRecord), road1.map(arcRecord), end);

/**
 * A turn the original shows at right angles (K, 2026-11-15): about the start of the record at `at`, to `side`, laid as
 * two straight streets crossing at `degrees` (K, 2026-11-27), the street it leaves drawn on ahead of it unless it is a T
 * (`ahead`).
 */
export interface RightAngle {
  readonly at: number;
  readonly side: 'left' | 'right';
  readonly degrees: number;
  readonly ahead: boolean;
}

/**
 * A road's records with each right angle turned by its degrees to its side: the records from its record on turned about
 * that record's start, so that the plan lays the corner as a turn about it and the road on from it as its tables run.
 */
export function rightAngled(
  records: readonly RoadPlanRecord[],
  angles: readonly RightAngle[],
): readonly RoadPlanRecord[] {
  const units = TURN_UNITS;
  let out = records;
  for (const angle of angles) {
    const k = out.findIndex((r) => r.start === angle.at);
    if (k < 1) throw new RangeError(`No record starts a right angle at ${angle.at}`);
    const by = ((angle.side === 'right' ? 1 : -1) * units * angle.degrees) / 360;
    const [px, py] = [out[k]!.x, out[k]!.y];
    const [c, s] = [Math.cos(by * ANGLE_RADIANS), Math.sin(by * ANGLE_RADIANS)];
    out = out.map((r, i) =>
      i < k
        ? r
        : {
            ...r,
            heading: (((r.heading + by) % units) + units) % units,
            x: px + (r.x - px) * c - (r.y - py) * s,
            y: py + (r.x - px) * s + (r.y - py) * c,
          },
    );
  }
  return out;
}
