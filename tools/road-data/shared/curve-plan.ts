/**
 * A plan from a curve table ([Plan from a curve table](../../../docs/original-road-data.md#plan-from-a-curve-table)):
 * each interval an arc of the curvature its value gives, a straight where its value is 0, neighbours alike one piece;
 * a circuit's lap each of its rings turned once round, and a road's that closes no lap turned as its original's
 * farthest sky layer turns.
 */
import type { PathPiece } from './course-path.js';
import { contractUnmet } from './conversion-errors.js';

/** A curve table's interval: its value and its length, metres. */
export interface CurveInterval {
  readonly value: number;
  readonly length: number;
}

/**
 * A lap from its curve table: its intervals in its table's order, its turn scale, radians a value a metre, and its
 * length.
 */
export interface CurveLap {
  readonly intervals: readonly CurveInterval[];
  readonly scale: number;
  readonly length: number;
  /** A lap on its model's figures, for its course's report. */
  readonly report?: Readonly<Record<string, unknown>>;
}

/** A curve table's interval as planned: turning `scale` radians a value a metre of it (left positive). */
export interface PlannedInterval extends CurveInterval {
  readonly scale: number;
}

/**
 * A curve table's plan: each interval an arc turning its `scale` radians a value a metre of it, a straight where the
 * value is 0; neighbouring intervals of one value and one scale one piece.
 */
export function curvePlan(intervals: readonly PlannedInterval[]): PathPiece[] {
  const pieces: { value: number; length: number; scale: number }[] = [];
  for (const { value, length, scale } of intervals) {
    if (!(length > 0)) throw contractUnmet('A curve table interval has no length');
    const last = pieces.at(-1);
    if (last && last.value === value && last.scale === scale) last.length += length;
    else pieces.push({ value, length, scale });
  }
  return pieces.map(({ value, length, scale }) => ({ length, turn: value * scale * length }));
}

/** A lap's ring: where it starts and ends, metres from its table's start, and its scale. */
export interface LapRing {
  readonly from: number;
  readonly to: number;
  readonly scale: number;
}

/**
 * A circuit's lap from its curve table, its values left positive, of `rings` rings ([Plan from a curve
 * table](../../../docs/original-road-data.md#plan-from-a-curve-table)): its intervals as they are, each its clock's
 * length, each ring turned once round, its scale 2π over the magnitude of its values' sum times their lengths. A lap of
 * one ring is its whole table; a lap of two (a figure eight) its left ring, the run of intervals, read round, whose
 * values times lengths sum the most, and its right ring the rest. Its heading closes; its place and height need not.
 * With its rings, their intervals in its table's order, and its length.
 */
export function lapRings(intervals: readonly CurveInterval[], rings: 1 | 2) {
  const n = intervals.length;
  const turning = intervals.map(({ value, length }) => value * length);
  const bounds: [number, number][] = rings === 1 ? [[0, n]] : leftRing(turning);
  const starts = [0];
  for (const { length } of intervals) starts.push(starts.at(-1)! + length);
  const planned = new Array<PlannedInterval>(n);
  const laid = bounds.map(([from, to]): LapRing => {
    let sum = 0;
    for (let i = from; i < to; i++) sum += turning[i % n]!;
    if (sum === 0) throw contractUnmet('A ring of a lap turns none');
    const scale = (2 * Math.PI) / Math.abs(sum);
    for (let i = from; i < to; i++) planned[i % n] = { ...intervals[i % n]!, scale };
    return { from: starts[from % n]!, to: starts[to % n || n]!, scale };
  });
  return { intervals: planned, rings: laid, length: starts.at(-1)! };
}

/**
 * A figure eight's two rings from its intervals' turns (left positive), read round: the left one the run whose turns
 * sum the most, the shortest of equal sums (no straight at its ends), and the right one the rest; each turning its own
 * way.
 */
function leftRing(turning: readonly number[]): [number, number][] {
  const n = turning.length;
  let [best, from, count] = [-Infinity, 0, 0];
  for (let a = 0; a < n; a++) {
    let sum = 0;
    for (let k = 1; k < n; k++) {
      sum += turning[(a + k - 1) % n]!;
      if (sum > best || (sum === best && k < count)) [best, from, count] = [sum, a, k];
    }
  }
  const rest = turning.reduce((sum, t) => sum + t, 0) - best;
  if (!(best > 0 && rest < 0)) throw contractUnmet("A figure eight's rings do not turn either way");
  return [
    [from, from + count],
    [from + count, from + n],
  ];
}

/** A run of a curve table read round as a loop: its first interval, its count and its sign (0 a straight). */
export interface CurveRun {
  readonly from: number;
  readonly count: number;
  readonly sign: number;
}

/**
 * A curve table's runs read round as a loop: each the most intervals in turn of one sign, values of one sign a corner
 * and zeros a straight; the table's start parts no run, so a run across it is one, starting before it.
 */
export function curveRuns(values: readonly number[]): CurveRun[] {
  const n = values.length;
  const sign = (i: number) => Math.sign(values[((i % n) + n) % n]!);
  if (values.every((_, i) => sign(i) === sign(0))) return [{ from: 0, count: n, sign: sign(0) }];
  let first = 0;
  while (sign(first - 1) === sign(first)) first--;
  const runs: CurveRun[] = [];
  for (let i = first; i < first + n;) {
    let count = 1;
    while (i + count < first + n && sign(i + count) === sign(i)) count++;
    runs.push({ from: ((i % n) + n) % n, count, sign: sign(i) });
    i += count;
  }
  return runs;
}

/**
 * The plan of a road that closes no lap from its curve table: each value the pixels its original's farthest sky layer
 * turns over an interval of `length` metres, of `turn` pixels a turn, so that the road turns as the sky does; `sign` 1
 * where its original turns a positive value left, −1 where right. The table is not read round: its start and its end
 * part it.
 */
export function skyTurnPlan(values: readonly number[], length: number, turn: number, sign: 1 | -1): PathPiece[] {
  const scale = (2 * Math.PI) / (turn * length);
  return curvePlan(values.map((value) => ({ value: sign * value, length, scale })));
}
