/**
 * A Section's centre lane on CHASE H.Q.'s and TOP SPEED's roads, P between their lanes c and d: one of the two, its
 * centre half its width from P on its side.
 */
import { contractUnmet } from '../shared/conversion-errors.js';
import type { WidthPiece } from '../shared/lane-mask.js';

/** A lane's width along a course (`laneWidths`). */
export interface LaneAlong {
  readonly lane: string;
  readonly pieces: readonly WidthPiece[];
}

/** The lanes beside P, and the side of P each lies on, right 1. */
const SIDES = Object.freeze({ c: -1, d: 1 });
export type LaneBesideP = keyof typeof SIDES;

/** A lane's width at station `s`, at a cut the one after it, or with `before` the one before it. */
export const laneWidthAt = ({ pieces }: LaneAlong, s: number, before = false) =>
  ([...pieces].reverse().find((p) => p.from <= s + (before ? -1e-9 : 1e-9)) ?? pieces[0]!).width(s);

/**
 * The centre lane of the Sections of a course `name` that start at station `from`, which the Link before continues, and
 * its side of P: the first of `order` wide all the way from there to the next of `cuts`, within which every such Section
 * ends, or to the course's end `length`. Where neither lane beside P is, the conversion stops.
 */
export function centreLaneFrom(
  name: string,
  lanes: readonly LaneAlong[],
  order: readonly LaneBesideP[],
  cuts: readonly number[],
  length: number,
  from: number,
) {
  const to = cuts.find((c) => c > from + 1e-6) ?? length;
  // A lane's width is straight between its points.
  const wide = (along: LaneAlong) =>
    [from, ...along.pieces.flatMap((p) => p.knots.map(([s]) => s)).filter((s) => s > from && s < to), to].every(
      (s) => laneWidthAt(along, s, s === to) > 0,
    );
  const lane = order.find((l) => wide(lanes.find((along) => along.lane === l)!));
  if (!lane) throw contractUnmet(`${name} has neither lane beside P wide all the way from ${from} m to ${to} m`);
  return { lane, side: SIDES[lane] };
}
