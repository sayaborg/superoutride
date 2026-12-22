/**
 * A board course's plan ([Original road data](../../../docs/original-road-data.md#two-roads)): its two roads laid from their tables, road 2
 * as P and road 1 beside it, and road 1's centre as it is driven and as it is drawn.
 */
import { contractUnmet } from '../shared/conversion-errors.js';
import { straightThrough } from '../shared/piecewise-linear.js';
import { LIMIT_UNITS, type BoardCourseRoads, type BoardStage } from './board-stage.js';
import { rightAngled, twoRoadPlan } from './road-plan.js';
import type { RoadNumber, RoadPlanRecord } from './road-tables.js';

/** Road 1's centre is taken every this many positions where it parts from P. */
export const SAMPLE = 500;
/** A turn's inside read at this many even steps over it, and the plan laid at most this many times to keep it. */
export const INSIDE_SAMPLES = 8;
const PLAN_PASSES = 8;
/** The radius a crossing's centreline rounds its corner at where its table leaves room, metres (K, 2026-11-27). */
const CROSSING_RADIUS = 100;

/**
 * Stage `stage`'s two roads as they are laid: P and the other (`road1`) with their records (`records`, road 1's and road
 * 2's), the course's road (`heldOn`: the road the original holds the car on, as the course's), road 1's centre from P
 * where cars drive it (`lateral1`, at `knots`) and as it is drawn (`shown1`), which ends at `notTakenEnd` where it leaves
 * P for good at `leavesAt`, its stations beyond there `notTaken`.
 */
export function layBoardPlan(stage: BoardStage) {
  const { name, end, unit: UNIT } = stage;
  // How far the course reaches across, both sides' limits: no arc nor turn of its plan bends tighter, so that its road
  // never comes near itself where it turns (the plan's least radius, `leastLaneRadius` in its rule).
  const reach = LIMIT_UNITS * UNIT * 2;
  // A right angle's turn at `CROSSING_RADIUS`, or as near it as its table leaves room but no tighter than every other
  // turn (`radii`, once its plan's partings are known; before, that least, for the plan that finds them).
  const radii = new Map<number, number>();
  const leastAt = (from: number, to: number) => {
    const corner = stage.rightAngles.find((a) => from <= a.at && a.at <= to);
    return corner ? (radii.get(corner.at) ?? reach) : reach;
  };
  const planOf = (one: readonly RoadPlanRecord[], p: readonly RoadPlanRecord[], changes: readonly number[] = []) =>
    twoRoadPlan(one, p, end, UNIT, leastAt, stage.planLimits, changes);
  // Its roads' records, each right angle turned by its degrees.
  const tabled = stage.roads.map((r) => rightAngled(r.plan, stage.rightAngles)) as [
    readonly RoadPlanRecord[],
    readonly RoadPlanRecord[],
  ];
  // Its plan: road 2 as P, road 1 beside it; but where the course is on road 1 after road 1 has left P for good, P is
  // road 1 from the first of its records there, road 2 the other road from there.
  const leftAt = (planned: ReturnType<typeof planOf>) =>
    planned.beside.partings.find((g) => !g.meets)?.from ?? Infinity;
  const first = planOf(tabled[0], tabled[1]);
  const onto = stage.held.find((h) => h.road === 1 && h.to > leftAt(first) && h.from < end);
  const switchAt = onto
    ? (tabled[0].find((r) => r.start >= Math.max(onto.from, leftAt(first)))?.start ?? Infinity)
    : Infinity;
  const original = (road: RoadNumber, p: number): RoadNumber => (p >= switchAt ? (road === 1 ? 2 : 1) : road);
  const [road1, road2] = ([1, 2] as const).map((road) => ({
    plan: [
      ...tabled[road - 1]!.filter((r) => r.start < switchAt),
      ...tabled[2 - road]!.filter((r) => r.start >= switchAt),
    ],
  })) as [{ plan: RoadPlanRecord[] }, { plan: RoadPlanRecord[] }];
  const records = switchAt < Infinity ? ([road1.plan, road2.plan] as const) : ([tabled[0], tabled[1]] as const);
  // A crossing's radius: its centreline's turn reaches no nearer than its table's straight either side of its corner
  // runs, with one heading, and than the Sections' cuts its plan and holds make there.
  const cutsNear = [
    0,
    end,
    ...stage.rightAngles.map((a) => a.at),
    ...first.beside.partings.flatMap((g) => [g.from, g.to]),
    ...stage.held.flatMap((h) => [h.from, h.to]),
    ...stage.cuts,
  ];
  for (const corner of stage.rightAngles) {
    const p = records[1];
    const i = p.findIndex((r) => r.start === corner.at);
    const straightOn = (a: RoadPlanRecord, b: RoadPlanRecord) =>
      a.radius === 0 && b.radius === 0 && a.heading === b.heading;
    let j = i - 1;
    while (j > 0 && straightOn(p[j - 1]!, p[j]!)) j--;
    let k = i;
    while (k + 1 < p.length && straightOn(p[k]!, p[k + 1]!)) k++;
    const room = Math.min(
      p[i - 1]!.radius === 0 ? corner.at - p[j]!.start : 0,
      p[i]!.radius === 0 ? (p[k + 1]?.start ?? end) - corner.at : 0,
      ...cutsNear.filter((c) => c !== corner.at).map((c) => Math.abs(c - corner.at)),
    );
    // A turn of `degrees` over `room` whole positions either side, one spare, bends at this radius.
    const angle = (corner.degrees * Math.PI) / 180;
    radii.set(corner.at, Math.max(reach, Math.min(CROSSING_RADIUS, (2 * (room - 1) * UNIT) / angle)));
  }
  // Where P changes road, each road's plan goes on from where it reaches, its jump from the table reported.
  const roadChanges = switchAt < Infinity ? [switchAt] : [];
  const once = planOf(...records, roadChanges);
  // The road the original holds the car on, where it does, as the course's road: P or the other.
  const heldOn = (p: number): RoadNumber => original(stage.held.find((h) => h.from <= p && p < h.to)?.road ?? 2, p);
  // The other road, where it leaves P and never meets it again, is the road not taken from where the course is on P
  // after it.
  const leaving = once.beside.partings.find((g) => !g.meets);
  const leavesAt = leaving
    ? ([leaving.from, ...stage.held.flatMap((h) => [h.from, h.to]), switchAt]
        .filter((p) => p >= leaving.from && p < end)
        .sort((a, b) => a - b)
        .find((p) => heldOn(p) === 2) ?? Infinity)
    : Infinity;
  // No turn bends tighter than the course reaches on its inside there: its reach, or its limit beyond road 1's centre
  // where road 1 lies on that side of P before it is the road not taken, so that no limit folds past a turn's centre.
  // Road 1 lies as P turns, so the plan is laid again until its elements keep (its partings are its tables').
  const insideOf = (laid: typeof once) => (from: number, to: number, side: 'left' | 'right') => {
    let most = 0;
    for (const g of laid.beside.partings) {
      const [a, b] = [Math.max(g.from, from), Math.min(g.to, to, leavesAt)];
      for (let k = 0; k <= INSIDE_SAMPLES && a <= b; k++) {
        const lateral = laid.beside.lateralAt(a + ((b - a) * k) / INSIDE_SAMPLES) * UNIT;
        most = Math.max(most, side === 'left' ? -lateral : lateral);
      }
    }
    return Math.max(leastAt(from, to), LIMIT_UNITS * UNIT + most);
  };
  let plan = once;
  for (let pass = 0; ; pass++) {
    if (pass === PLAN_PASSES) throw contractUnmet(`${name}'s plan does not keep its turns' least radii`);
    const next = twoRoadPlan(...records, end, UNIT, insideOf(plan), stage.planLimits, roadChanges);
    const keeps =
      JSON.stringify([next.p.elements, next.road1.elements]) === JSON.stringify([plan.p.elements, plan.road1.elements]);
    plan = next;
    if (keeps) break;
  }
  // Road 1's centre, units across from P: where it parts and meets P again, its own; where it leaves, P's.
  const knots = [
    ...new Set([
      0,
      end,
      ...road1.plan.map((r) => r.start),
      ...road2.plan.map((r) => r.start),
      ...plan.beside.partings.flatMap((g) =>
        g.meets
          ? [
              ...Array.from({ length: Math.ceil((g.to - g.from) / SAMPLE) + 1 }, (_, k) =>
                Math.min(g.to, g.from + k * SAMPLE),
              ),
              // A road that jumps back onto P where it meets it: its own centre to a position before.
              ...(g.jumps ? [g.to - 1] : []),
            ]
          : // A road that leaves: its own centre to where it is the road not taken.
            Array.from({ length: Math.ceil((Math.min(leavesAt, end) - g.from) / SAMPLE) + 1 }, (_, k) =>
              Math.min(leavesAt, end, g.from + k * SAMPLE),
            ),
      ),
    ]),
  ]
    .filter((p) => p >= 0 && p <= end)
    .sort((a, b) => a - b);
  const lateral1 = straightThrough(knots.map((p) => [p, p >= leavesAt ? 0 : plan.beside.lateralAt(p)] as const));
  // A road that leaves P and never meets it again, the road not taken (K, 2026-11-09), drawn as far as it heads within
  // 60° of P, where its lateral is taken across P; its lanes none of the course's.
  const notTaken: number[] = [];
  if (leavesAt < end)
    for (let p = leavesAt; p <= end && plan.beside.takenAt(p); p += SAMPLE) notTaken.push(p, plan.beside.lateralAt(p));
  const notTakenEnd = notTaken.length ? notTaken[notTaken.length - 2]! : leavesAt;
  const shown1 = straightThrough([
    ...knots.filter((p) => p < leavesAt).map((p) => [p, lateral1.at(p)] as const),
    ...Array.from({ length: notTaken.length / 2 }, (_, k) => [notTaken[2 * k]!, notTaken[2 * k + 1]!] as const),
    ...(notTakenEnd < end ? [[end, 0] as const] : []),
  ]);
  // Where road 1 jumps back onto P, its picture is drawn at its own centre to the cut there, never sweeping to P.
  const jumpsBack = plan.beside.partings.filter((g) => g.jumps).map((g) => g.to);
  /** Road 1's drawn centre at `p` in a Section ending at `to`: its own to a jump back at its end. */
  const shownIn = (p: number, to: number) =>
    jumpsBack.includes(p) && p >= to - 1e-6 ? lateral1.at(p - 1) : shown1.at(p);
  const roads: BoardCourseRoads = { switchAt, course: (p) => original(heldOn(p), p), original };
  return {
    reach,
    plan,
    records: [road1.plan, road2.plan] as const,
    knots,
    lateral1,
    shown1,
    shownIn,
    jumpsBack,
    leavesAt,
    notTaken,
    notTakenEnd,
    heldOn,
    roads,
  };
}
/** A board course's plan as laid. */
export type BoardPlan = ReturnType<typeof layBoardPlan>;
