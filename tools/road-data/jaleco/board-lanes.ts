/**
 * A board course's lanes over its two roads and the grid that stands on them ([Original road data](../../../docs/original-road-data.md#two-roads)).
 */
import type { StartGrids } from '../shared/grid-rule.js';
import { PiecewiseLinear } from '../shared/piecewise-linear.js';
import { micrometre } from '../shared/section-writing.js';
import type { DrivenLanes } from '../shared/two-roads.js';
import { INSIDE_SAMPLES, type BoardPlan } from './board-plan.js';
import { LIMIT_UNITS, type BoardStage } from './board-stage.js';

/** The lanes over both roads, left to right. */
export const LANE_NAMES = ['a', 'b', 'c', 'm', 'd', 'e', 'f'] as const;

/**
 * Stage `stage`'s lanes along P, its two roads laid as `road`: each one's width (`laneAt`, metres), the lane the course's
 * road is driven by (`courseLane`) and its centre (`laneCentre`, units across P), and its grid at a station (`stand`).
 */
export function boardLanes(stage: BoardStage, road: BoardPlan) {
  const { end, unit: UNIT, grid, lanes } = stage;
  const { plan, lateral1, heldOn } = road;
  // The grid: the own car's slot (the first) and the others', each on its road (laterals units across).
  const slotLateral = (k: number) => {
    const slot = grid[k]!;
    return (slot.road === 1 ? lateral1.at(slot.position) : 0) + slot.lateral;
  };
  const ownLateral = slotLateral(0) * UNIT;
  // The lanes along P, road 1's and road 2's, metres.
  const along = lanes.lanesAlong(lateral1, new PiecewiseLinear([{ from: 0, to: end, a: 0, b: 0 }]));
  const laneAt = (lane: keyof DrivenLanes, p: number) => along.widths[lane].at(p) * UNIT;
  // The lane the course's road is driven by at `p`, its Section's Link leaving by it: b, the left road's, but e, the
  // right road's, where the course takes the right road where the roads part, so that a line keeps to the course's
  // road; the side road 1 lies on in a parting is where it lies farthest from P.
  const partingAt = (p: number) => plan.beside.partings.find((g) => g.from <= p && p < g.to);
  const courseLane = (p: number): 'b' | 'e' => {
    const g = partingAt(p);
    if (!g) return 'b';
    const samples = Array.from({ length: INSIDE_SAMPLES + 1 }, (_, k) =>
      lateral1.at(Math.min(g.from + ((g.to - g.from) * k) / INSIDE_SAMPLES, end)),
    );
    const road1Right = samples.reduce((x, y) => (Math.abs(y) > Math.abs(x) ? y : x)) > 0;
    return (heldOn(p) === 1) === road1Right ? 'e' : 'b';
  };
  /** Lane `lane`'s centre at `p`, units across P: b's, or e's, from b's across the lanes between. */
  const laneCentre = (lane: 'b' | 'e', p: number) =>
    along.centreLane.at(p) +
    (lane === 'b'
      ? 0
      : along.widths.b.at(p) / 2 +
        along.widths.c.at(p) +
        along.widths.m.at(p) +
        along.widths.d.at(p) +
        along.widths.e.at(p) / 2);
  const leftEdge = (p: number) => (along.centreLane.at(p) - along.widths.a.at(p) - along.widths.b.at(p) / 2) * UNIT;
  const rightEdge = (p: number) => leftEdge(p) + LANE_NAMES.reduce((sum, l) => sum + laneAt(l, p), 0);
  const stand = (s: number): StartGrids => {
    const lefts = LANE_NAMES.filter((l) => laneAt(l, grid[0]!.position) > 0);
    let x = leftEdge(grid[0]!.position);
    let own = lefts[0]!;
    for (const l of lefts) {
      if (ownLateral >= x) own = l;
      x += laneAt(l, grid[0]!.position);
    }
    const k = lefts.indexOf(own);
    const pair = k + 1 < lefts.length ? [own, lefts[k + 1]!] : [lefts[k - 1]!, own];
    const boundary =
      leftEdge(grid[0]!.position) +
      lefts.slice(0, lefts.indexOf(pair[1]!)).reduce((sum, l) => sum + laneAt(l, grid[0]!.position), 0);
    return {
      origin: { s, lateral: micrometre(ownLateral) },
      originals: {
        car: {
          places: grid.map((slot, j) => ({
            ahead: (slot.position - grid[0]!.position) * UNIT,
            right: slotLateral(j) * UNIT - ownLateral,
          })),
        },
      },
      limits: [
        ownLateral - leftEdge(grid[0]!.position) + LIMIT_UNITS * UNIT,
        rightEdge(grid[0]!.position) - ownLateral + LIMIT_UNITS * UNIT,
      ],
      lanes: [pair[0]!, pair[1]!],
      meet: boundary - ownLateral,
      laneWidth: Math.min(...pair.map((l) => laneAt(l as keyof DrivenLanes, grid[0]!.position))),
    };
  };
  return { laneAt, courseLane, laneCentre, stand };
}
