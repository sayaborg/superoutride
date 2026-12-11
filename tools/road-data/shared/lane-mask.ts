/**
 * Lanes by a mask ([Lanes by a mask](../../../docs/original-road-data.md#lanes-by-a-mask)): a road whose original sets
 * its lane slots by a mask's bits, laid as OUTRUN's lanes, each its slot's width where its bit is set, each side's
 * edge moving straight over the stretch its original takes, each lane's width straight between its points.
 */
import { contractUnmet } from './conversion-errors.js';
import { levelBeyond } from './piecewise-linear.js';

/** An original's lane slots and how its road's edges move when its mask changes. */
export interface MaskLanes {
  /** The slots' lanes, left to right. */
  readonly names: readonly string[];
  /** Each slot's bit in the mask. */
  readonly bits: readonly number[];
  /** The index of the first slot right of P: P lies between slot `centre − 1` and slot `centre`. */
  readonly centre: number;
  /** A slot's width, metres. */
  readonly width: number;
  /** Whether a change's stretch ends where its record starts (`ending`) or starts there (`starting`). */
  readonly placement: 'ending' | 'starting';
  /**
   * Whether a change's length is a lane's, a side's edge moving a lane over it toward the newest mask's lanes from
   * where it stands, or its whole stretch's.
   */
  readonly perLane: boolean;
}

/** A change to mask `mask` at its record's start `at` (a station, metres), of length `length`; of none a jump. */
export interface MaskChange {
  readonly mask: number;
  readonly at: number;
  readonly length: number;
}

/**
 * A lane's width from station `from` (metres) to the next piece's, which a jump starts: straight between its `knots`
 * `[station, width]`, the first at `from`, level beyond them.
 */
export interface WidthPiece {
  readonly from: number;
  readonly knots: readonly (readonly [number, number])[];
  readonly width: (station: number) => number;
}

type Knot = [number, number];

/** A piece of a lane's width through `knots`, straight between them, level beyond them. */
function widthPiece(knots: readonly Knot[]): WidthPiece {
  const from = knots[0]![0];
  if (knots.length === 1) return { from, knots, width: () => knots[0]![1] };
  const line = levelBeyond(
    knots.map(([s, w]) => [s - from, w] as const),
    knots.at(-1)![0] - from,
  );
  return { from, knots, width: (s) => line.at(s - from) };
}

/** How many slots of `lanes` are set in `mask` on each side, left and right, the slots set lying outward from P. */
function sidesOf(lanes: MaskLanes, mask: number): [number, number] {
  const set = lanes.bits.map((bit) => (mask & (1 << bit)) !== 0);
  const side = (from: number, step: number) => {
    let count = 0;
    for (let k = from; k >= 0 && k < set.length; k += step) {
      if (!set[k]) break;
      count++;
    }
    for (let k = from + step * count; k >= 0 && k < set.length; k += step)
      if (set[k]) throw contractUnmet(`The lane mask 0x${mask.toString(16)} sets a lane beyond one it does not`);
    return count;
  };
  return [side(lanes.centre - 1, -1), side(lanes.centre, 1)];
}

/**
 * Each lane's width along the road, mask `first` from station `start`, then each change in `changes` in order, each
 * side's edge moving straight from the old mask's lanes to the new's over the change's stretch, each lane's width
 * straight as the edge crosses it, straight between its points. A jump lies at one of `cuts`
 * (Sections' cuts), where its lanes' next pieces start, or the conversion stops.
 */
export function laneWidths(
  lanes: MaskLanes,
  start: number,
  first: number,
  changes: readonly MaskChange[],
  cuts: readonly number[],
) {
  if (lanes.perLane) return movingEdges(lanes, start, first, changes, cuts);
  let sides = sidesOf(lanes, first);
  const slot = (k: number): [side: 0 | 1, from: number] =>
    k < lanes.centre ? [0, lanes.centre - 1 - k] : [1, k - lanes.centre];
  const widthOf = (k: number, counts: readonly number[]) => {
    const [side, i] = slot(k);
    return i < counts[side]! ? lanes.width : 0;
  };
  const runs = lanes.names.map((_, k): Knot[][] => [[[start, widthOf(k, sides)]]]);
  for (const change of changes) {
    const next = sidesOf(lanes, change.mask);
    lanes.names.forEach((_, k) => {
      const [side, i] = slot(k);
      const [n0, n1] = [sides[side]!, next[side]!];
      if (widthOf(k, sides) === widthOf(k, next)) return;
      const total = lanes.perLane ? change.length * Math.abs(n1 - n0) : change.length;
      const from = lanes.placement === 'ending' ? change.at - total : change.at;
      // The fractions of the stretch over which the side's edge crosses this lane.
      const [f0, f1] = n1 > n0 ? [i - n0, i + 1 - n0] : [n0 - i - 1, n0 - i];
      const [s0, s1] = [from + (total * f0) / Math.abs(n1 - n0), from + (total * f1) / Math.abs(n1 - n0)];
      const run = runs[k]!;
      const knots = run.at(-1)!;
      const [last, value] = knots.at(-1)!;
      if (s0 < last) throw contractUnmet(`Lane ${lanes.names[k]}'s mask changes overlap at ${s0} m`);
      if (s1 === s0) {
        if (!cuts.includes(s0)) throw contractUnmet(`Lane ${lanes.names[k]}'s mask jumps at ${s0} m, inside a Section`);
        run.push([[s0, widthOf(k, next)]]);
        return;
      }
      if (s0 > last) knots.push([s0, value]);
      knots.push([s1, widthOf(k, next)]);
    });
    sides = next;
  }
  return lanes.names.map((lane, k) => ({
    lane,
    pieces: runs[k]!.map(widthPiece),
  }));
}

/** A side's edge along the road: its stations and its lanes out from P there, straight between, a jump two at one. */
type Edge = [station: number, lanes: number][];

/** Where edge `edge` stands at station `s`, its last point's lanes beyond it. */
function edgeAt(edge: Edge, s: number): number {
  for (let j = edge.length - 1; j > 0; j--) {
    const [s1, e1] = edge[j]!,
      [s0, e0] = edge[j - 1]!;
    if (s >= s1) return e1;
    if (s >= s0) return e0 + ((e1 - e0) * (s - s0)) / (s1 - s0);
  }
  return edge[0]![1];
}

/**
 * Each lane's width along the road where a side's edge moves a lane over a change's length (`perLane`): from where it
 * stands at a change's start toward the change's mask's lanes, a newer change taking over one still moving; a change
 * of no length a jump. Each lane's width goes straight as the edge crosses it, straight between its points; a jump
 * lies at one of `cuts`, where the lane's next piece starts, or the conversion stops.
 */
function movingEdges(
  lanes: MaskLanes,
  start: number,
  first: number,
  changes: readonly MaskChange[],
  cuts: readonly number[],
) {
  const [left, right] = sidesOf(lanes, first);
  const edges: [Edge, Edge] = [[[start, left]], [[start, right]]];
  for (const change of changes) {
    const next = sidesOf(lanes, change.mask);
    edges.forEach((edge, side) => {
      const [last] = edge.at(-1)!;
      const from =
        lanes.placement === 'ending'
          ? change.at - change.length * Math.abs(next[side]! - edgeAt(edge, last))
          : change.at;
      if (from < last && lanes.placement === 'ending')
        throw contractUnmet(`The mask's changes on a side overlap at ${from} m`);
      const stands = edgeAt(edge, from);
      if (stands === next[side]) return;
      while (edge.length > 1 && edge.at(-1)![0] > from) edge.pop();
      if (edge.at(-1)![0] < from) edge.push([from, stands]);
      edge.push([from + change.length * Math.abs(next[side]! - stands), next[side]!]);
    });
  }
  return lanes.names.map((lane, k) => {
    const [side, i] = k < lanes.centre ? [0, lanes.centre - 1 - k] : [1, k - lanes.centre];
    const width = (e: number) => lanes.width * Math.min(1, Math.max(0, e - i));
    const edge = edges[side]!;
    const runs: Knot[][] = [[[edge[0]![0], width(edge[0]![1])]]];
    for (let j = 1; j < edge.length; j++) {
      const [[s0, e0], [s1, e1]] = [edge[j - 1]!, edge[j]!];
      const knots = runs.at(-1)!;
      if (s1 === s0) {
        if (width(e1) === width(e0)) continue;
        if (!cuts.includes(s0)) throw contractUnmet(`Lane ${lane}'s mask jumps at ${s0} m, inside a Section`);
        runs.push([[s0, width(e1)]]);
        continue;
      }
      // The points where the edge crosses the lane's sides within the stretch, then its end.
      const crossings = [i, i + 1]
        .filter((c) => (c - e0) * (c - e1) < 0)
        .map((c) => s0 + ((s1 - s0) * (c - e0)) / (e1 - e0))
        .sort((a, b) => a - b);
      for (const s of [...crossings, s1])
        knots.push([
          s,
          width(
            edgeAt(
              [
                [s0, e0],
                [s1, e1],
              ],
              s,
            ),
          ),
        ]);
    }
    // A point within a level run, or ending the last, adds nothing to the line.
    const pieces = runs.map((knots) =>
      widthPiece(
        knots.filter(
          ([, v], j) => j === 0 || v !== knots[j - 1]![1] || (j < knots.length - 1 && knots[j + 1]![1] !== v),
        ),
      ),
    );
    return { lane, pieces };
  });
}

/**
 * Stations `stations` (increasing) with every point of `lanes`' widths strictly between the first and the last, in
 * order: where a Section writes its lanes, so that each lane's width is written at its points, straight between.
 */
export function withLanePoints(
  stations: readonly number[],
  lanes: readonly { readonly pieces: readonly WidthPiece[] }[],
): number[] {
  const [first, last] = [stations[0]!, stations.at(-1)!];
  const points = lanes.flatMap((l) => l.pieces.flatMap((p) => p.knots.map(([s]) => s)));
  const all = [...stations, ...points.filter((s) => s > first + 1e-9 && s < last - 1e-9)].sort((a, b) => a - b);
  return all.filter((s, i) => i === 0 || s - all[i - 1]! > 1e-9);
}
