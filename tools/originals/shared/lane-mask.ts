/**
 * Lanes by a mask ([Lanes by a mask](../../../docs/original-road-data.md#lanes-by-a-mask)): a road whose original sets
 * its lane slots by a mask's bits, laid as OUTRUN's lanes, each its slot's width where its bit is set, each side's
 * edge moving by its original's shape over the stretch its original takes, each lane's width straight between its
 * points.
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
  /**
   * How far a side's edge has moved over a change's stretch: points `[share of the stretch, share of the move]`, from
   * `[0, 0]` to `[1, 1]`, the edge straight between them.
   */
  readonly shape: readonly (readonly [number, number])[];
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
  const [last, value] = knots.at(-1)!;
  const line = levelBeyond(
    knots.map(([s, w]) => [s - from, w] as const),
    last - from,
  );
  return { from, knots, width: (s) => (s >= last ? value : line.at(s - from)) };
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
 * A stretch of road, stations `from` to `to`, whose second half is its first seen in a mirror, up to station `until`
 * (`to` where it reaches its end).
 */
export interface MirroredStretch {
  readonly from: number;
  readonly to: number;
  readonly until: number;
}

/** A stretch of road, stations `from` to `to`, whose edges are those from station `source` on, as far. */
export interface CopiedStretch {
  readonly from: number;
  readonly to: number;
  readonly source: number;
}

/**
 * Each lane's width along the road, mask `first` from station `start`, then each change in `changes` in order: each
 * side's edge moving from where it stands at the change's stretch's start to the change's mask's lanes, by the
 * original's shape over the stretch (its length a lane's where `perLane`, a newer change taking over one still moving),
 * a change of no length a jump; and over the second half of each stretch of `mirrored` up to its `until`, which no
 * change lies within, each edge where it stood as far from the stretch's start. Each lane's width goes straight as the edge crosses it,
 * straight between its points; a jump lies at one of `cuts` (Sections' cuts), where the lane's next piece starts, or
 * the conversion stops.
 */
export function laneWidths(
  lanes: MaskLanes,
  start: number,
  first: number,
  changes: readonly MaskChange[],
  cuts: readonly number[],
  mirrored: readonly MirroredStretch[] = [],
  copied: readonly CopiedStretch[] = [],
) {
  const [left, right] = sidesOf(lanes, first);
  const edges: [Edge, Edge] = [[[start, left]], [[start, right]]];
  const stretch = (change: MaskChange, lanesMoved: number) =>
    lanes.perLane ? change.length * lanesMoved : change.length;
  const middle = (m: MirroredStretch) => (m.from + m.to) / 2;
  for (const m of mirrored)
    if (changes.some((c) => c.at > middle(m) && c.at < m.until))
      throw contractUnmet(`A mask's change lies within the mirrored half from ${middle(m)} m to ${m.until} m`);
  // Each mirrored stretch's second half, once its first is laid: each edge cut at the middle, then its points from the
  // stretch's start to the middle seen in the mirror.
  const pending = [...mirrored].sort((a, b) => a.from - b.from);
  const mirror = (before: number) => {
    while (pending.length && pending[0]!.until <= before) {
      const m = pending.shift()!;
      const mid = middle(m);
      for (const edge of edges) {
        const atMiddle = edgeAt(edge, mid);
        const firstHalf = edge.filter(([s]) => s >= m.from && s < mid);
        const atUntil = edgeAt(edge, m.from + m.to - m.until);
        while (edge.length > 1 && edge.at(-1)![0] > mid) edge.pop();
        if (edge.at(-1)![0] < mid) edge.push([mid, atMiddle]);
        for (const [s, e] of [...firstHalf].reverse()) {
          const seen = m.from + m.to - s;
          if (seen > mid && seen < m.until) edge.push([seen, e]);
        }
        if (edge.at(-1)![0] < m.until) edge.push([m.until, atUntil]);
      }
    }
  };
  for (const change of changes) {
    mirror(change.at);
    const next = sidesOf(lanes, change.mask);
    edges.forEach((edge, side) => {
      const [last] = edge.at(-1)!;
      const from =
        lanes.placement === 'ending'
          ? change.at - stretch(change, Math.abs(next[side]! - edgeAt(edge, last)))
          : change.at;
      if (from < last && lanes.placement === 'ending')
        throw contractUnmet(`The mask's changes on a side overlap at ${from} m`);
      const stands = edgeAt(edge, from);
      // What was still to come of an older change is cut first, wherever the newer one leaves the edge to go.
      while (edge.length > 1 && edge.at(-1)![0] > from) edge.pop();
      if (edge.at(-1)![0] < from) edge.push([from, stands]);
      if (stands === next[side]) return;
      const length = stretch(change, Math.abs(next[side]! - stands));
      if (length === 0) edge.push([from, next[side]!]);
      else
        for (const [t, f] of lanes.shape.slice(1)) edge.push([from + length * t, stands + (next[side]! - stands) * f]);
    });
  }
  mirror(Infinity);
  // Each copied stretch's edges, once its source is laid: its source's points, as far from its start.
  for (const c of copied)
    for (const edge of edges) {
      const length = c.to - c.from;
      const [atFrom, atTo] = [edgeAt(edge, c.source), edgeAt(edge, c.source + length)];
      const inside = edge
        .filter(([s]) => s > c.source && s < c.source + length)
        .map(([s, e]): [number, number] => [s - c.source + c.from, e]);
      const [before, after] = [edge.filter(([s]) => s < c.from), edge.filter(([s]) => s > c.to)];
      edge.splice(0, edge.length, ...before, [c.from, atFrom], ...inside, [c.to, atTo], ...after);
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
      // The points where the edge crosses the lane's sides within the stretch, its width there exact, then its end.
      const crossings = [i, i + 1]
        .filter((c) => (c - e0) * (c - e1) < 0)
        .map((c): Knot => [s0 + ((s1 - s0) * (c - e0)) / (e1 - e0), width(c)])
        .sort((a, b) => a[0] - b[0]);
      knots.push(...crossings, [s1, width(e1)]);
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
