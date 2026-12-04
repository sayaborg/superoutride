/**
 * A lap on its model ([Original road data](../../../docs/original-road-data.md#a-lap-on-its-model)): a curve table's
 * lap, each run's intervals one factor longer or shorter and its corners at the course's turn scale, closed nearest its
 * model; how such a lap is laid, laid on its model and measured, and the procedure that solves it.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { requireInput } from '../../authoring/authoring-error.js';
import { contractUnmet } from './conversion-errors.js';
import { round1, round3 } from './conversion.js';
import { curveRuns, type CurveInterval, type CurveRun } from './curve-plan.js';
import type { CourseModel } from './course-models.js';
import {
  ACTIVE_CHANGES,
  BROKEN,
  CEILING,
  constrainedLeastSquares,
  DAMPING,
  FALL,
  FLOOR,
  GROW,
  RESTORED,
  RESTORES,
  restore,
  solveLinear,
  type Linearized,
  type Solved,
} from './least-squares.js';

/**
 * What a lap on its model is solved from: its curve table from its start, its model, its road's width and least radius.
 * A table whose records are of their own lengths gives each its length, in its original's units; a table's intervals
 * are otherwise alike.
 */
export interface LapInputs {
  readonly values: readonly number[];
  readonly lengths?: readonly number[];
  readonly model: CourseModel;
  readonly roadWidth: number;
  readonly leastLaneRadius: number;
}

/**
 * A lap's answer: its turn scale, where its start lies on its model (metres from its start line) and its runs' factors,
 * doublings, in its runs' order.
 */
export interface LapAnswer {
  readonly turnScale: number;
  readonly start: number;
  readonly factors: readonly number[];
}

/** The distance term's unit, metres: one run doubled or halved weighs as the whole lap this far off (K, 2026-12-04). */
const UNIT = 60;
/** How closed a lap must be: its heading, radians, and its position and length, metres. */
const CLOSED_HEADING = 1e-9;
const CLOSED_PLACE = 1e-6;
/** The distance term's points: the middles of an interval's pieces, as few alike as no longer at its table's length. */
const PIECE = 10;
/** The lap's road is seen on itself along chords no longer than this, metres. */
const CHORD = 2;
/** Chords whose directions' sine is no more than this are taken as parallel. */
const PARALLEL = 1e-9;
/** Pairs of chords whose distances lie within this of each other's, metres, are reached together. */
const TIE = 1e-3;
/**
 * The starts: where the lap's start lies, `STARTS` places alike round its model, each fitted with its runs' doublings
 * within `START_FACTORS` and its start within its model's length over `START_REACH` of its place; the `TAKEN` of least
 * departure that differ, two differing where some run's doublings differ by more than `DISTINCT.factor` or their starts
 * lie farther apart than `DISTINCT.start` metres.
 */
const STARTS = 12;
const START_FACTORS = [-1, 1] as const;
const START_REACH = 8;
const TAKEN = 3;
const DISTINCT = { factor: 0.02, start: 20 } as const;
/**
 * While a lap is solved, each island of its pairs of chords within `REACH` road widths, not reached through pairs as
 * near from where it runs on or crosses, is kept by its nearest pair a share `MARGIN` beyond its road width, and a step
 * is taken only where the lap keeps off itself, a lap whose end misses its start by no more than `REACH` road widths
 * seen closed by a chord across the miss. It is solved in rounds, its end's miss of its start (which its start's fit
 * leaves) closed by `CLOSE` metres a round or its share `CLOSE_SHARE`, the more, until the miss is closed and the sum
 * moves by less than `CALM.share` of itself `CALM.rounds` rounds in a row, or for `CALM.most`.
 */
const REACH = 2;
const MARGIN = 2e-3;
/**
 * Where the lap crosses itself more times than its model, each two of its crossings within `LENS` chords of each other
 * along both stretches bound a lens, the first stretch's point deepest within it held on its outer side, beyond the
 * road width, of the second's chords from `LENS_ASIDE` before the lens to as many after.
 */
const LENS = 100;
const LENS_ASIDE = 5;
const CLOSE = 15;
const CLOSE_SHARE = 1 / 16;
/**
 * A round's closing that would leave the lap on itself is halved, at most this many times, else the round closes none.
 */
const CLOSE_HALVINGS = 6;
const CALM = { share: 1e-8, rounds: 3, most: 200 } as const;
/** The least turn scale solved. */
const SCALE_LEAST = 0.1;
/** A start's fit's steps at most, a round's, and the share of the cost a step must lower it by. */
const SOLVER = { start: 500, round: 100, costTolerance: 1e-12 } as const;
/** The last closing's Newton's steps, and how near 0 its closure is brought, in units of `UNIT`. */
const CLOSE_ROUNDS = 8;
const CLOSED_EXACT = 1e-12;
/** The report's least distance of the lap from itself is sought this far at most, metres. */
const FARTHEST = 2000;

/**
 * The procedure's numbers, every one an answer depends on beside its inputs, and its rule; the answers' digest holds
 * them.
 */
const PROCEDURE = {
  rule: "K 2026-12-04: distances along the lap laid where least, in 60 m, and changes; itself by the lap's alone; a solve its limit ends gives no answer",
  UNIT,
  CLOSED_HEADING,
  CLOSED_PLACE,
  PIECE,
  CHORD,
  PARALLEL,
  TIE,
  STARTS,
  START_FACTORS,
  START_REACH,
  TAKEN,
  DISTINCT,
  REACH,
  MARGIN,
  LENS,
  LENS_ASIDE,
  CLOSE,
  CLOSE_SHARE,
  CLOSE_HALVINGS,
  CALM,
  SCALE_LEAST,
  SOLVER,
  CLOSE_ROUNDS,
  CLOSED_EXACT,
  leastSquares: { DAMPING, GROW, FALL, FLOOR, CEILING, RESTORED, RESTORES, ACTIVE_CHANGES, BROKEN },
};

/**
 * The SHA-256 of what a lap is solved from: its table's values and lengths, its model's geometry, its road's width and
 * least radius, and the procedure's numbers (`PROCEDURE`), so that an answer solved by another rule or procedure is
 * stale.
 */
export function lapDigest(inputs: LapInputs): string {
  return createHash('sha256')
    .update(
      JSON.stringify({
        table: inputs.values,
        lengths: inputs.lengths,
        model: inputs.model.geometry,
        roadWidth: inputs.roadWidth,
        leastLaneRadius: inputs.leastLaneRadius,
        procedure: PROCEDURE,
      }),
    )
    .digest('hex');
}

/** Points within the lap's intervals: each one's interval and its share of the interval's length from its start. */
interface Pieces {
  readonly interval: Int32Array;
  readonly share: Float64Array;
}

/** Points laid: their places, headings and distances along; with derivatives, theirs by each variable, point-major. */
interface Poses {
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly h: Float64Array;
  readonly s: Float64Array;
  readonly d?: {
    readonly x: Float64Array;
    readonly y: Float64Array;
    readonly h: Float64Array;
    readonly s: Float64Array;
  };
}

/** ∫₀ᵘ e^{iκs} ds and ∫₀ᵘ s e^{iκs} ds, by their series where κu is small. */
function along(u: number, k: number) {
  const z = k * u;
  if (Math.abs(z) < 0.5) {
    // L = u Σ (iz)^m / (m+1)!, J = u² Σ (iz)^m / (m! (m+2)).
    let [lx, ly, jx, jy] = [0, 0, 0, 0];
    let [px, py] = [1, 0];
    for (let m = 0; m < 16; m++) {
      lx += px / (m + 1);
      ly += py / (m + 1);
      jx += px / (m + 2);
      jy += py / (m + 2);
      [px, py] = [(-py * z) / (m + 1), (px * z) / (m + 1)];
    }
    return { lx: u * lx, ly: u * ly, jx: u * u * jx, jy: u * u * jy };
  }
  const [c, s] = [Math.cos(z), Math.sin(z)];
  return { lx: s / k, ly: (1 - c) / k, jx: (u * s) / k + (c - 1) / (k * k), jy: (-u * c) / k + s / (k * k) };
}

/**
 * The nearest points of two chords, a to b and c to d: their distance and the shares along each, 0 where they cross.
 */
function chordsApart(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number,
): { d: number; s: number; t: number } {
  const [ux, uy, vx, vy] = [bx - ax, by - ay, dx - cx, dy - cy];
  const cross = ux * vy - uy * vx;
  // Chords all but parallel cross nowhere their ends do not tell.
  if (Math.abs(cross) > PARALLEL * Math.hypot(ux, uy) * Math.hypot(vx, vy)) {
    const [wx, wy] = [cx - ax, cy - ay];
    const s = (wx * vy - wy * vx) / cross;
    const t = (wx * uy - wy * ux) / cross;
    if (s >= 0 && s <= 1 && t >= 0 && t <= 1) return { d: 0, s, t };
  }
  // Chords that do not meet are nearest at an end of one.
  let best = { d: Infinity, s: 0, t: 0 };
  let t = onto(ax, ay, cx, cy, vx, vy);
  if (distanceOnto < best.d) best = { d: distanceOnto, s: 0, t };
  t = onto(bx, by, cx, cy, vx, vy);
  if (distanceOnto < best.d) best = { d: distanceOnto, s: 1, t };
  t = onto(cx, cy, ax, ay, ux, uy);
  if (distanceOnto < best.d) best = { d: distanceOnto, s: t, t: 0 };
  t = onto(dx, dy, ax, ay, ux, uy);
  if (distanceOnto < best.d) best = { d: distanceOnto, s: t, t: 1 };
  return best;
}

/** The distance `onto` last found. */
let distanceOnto = 0;

/** The share along the chord from o by e nearest p; its distance in `distanceOnto`. */
function onto(px: number, py: number, ox: number, oy: number, ex: number, ey: number): number {
  const length = ex * ex + ey * ey;
  const share = length > 0 ? Math.max(0, Math.min(1, ((px - ox) * ex + (py - oy) * ey) / length)) : 0;
  distanceOnto = Math.hypot(px - ox - share * ex, py - oy - share * ey);
  return share;
}

/** A pair of chords of a closed polyline, the earlier and the later, and their distance. */
interface Cell {
  readonly i: number;
  readonly j: number;
  readonly d: number;
}

/**
 * The pairs of a closed polyline's chords within `reach` of each other, and how each is reached. A pair of a chord and
 * itself or the next is where the road runs on; a pair of chords that cross, where it crosses, if it crosses no more
 * than `crossings` times; each other pair is reached, through pairs as near, from such a pair or not. Its figures: how
 * many times the polyline crosses; whether every pair nearer than `width` is reached so; the pairs within `reach` that
 * are not, all pairs within it taken; the least distance at which some pair is not (`Infinity`, none within `reach`);
 * where `width` is less than `reach`, the nearest pair of each island as it is found, taken in order of distance; and
 * the pairs of chords that cross.
 * An `open` polyline (a lap not yet closed) has no chord from its last point to its first, its ends beside each other.
 */
function onItself(x: Float64Array, y: Float64Array, width: number, reach: number, crossings: number, open = false) {
  const n = x.length;
  // The buckets are as wide as the reach and the longest chord but the last, which closes the polyline as far as an
  // unclosed lap's end lies from its start, and is measured against every other.
  let longest = 0;
  for (let k = 0; k + 1 < n; k++) longest = Math.max(longest, Math.hypot(x[k + 1]! - x[k]!, y[k + 1]! - y[k]!));
  const size = reach + longest;
  const gx = new Int32Array(n);
  const gy = new Int32Array(n);
  const grid = new Map<number, number[]>();
  for (let k = 0; k + 1 < n; k++) {
    gx[k] = Math.floor((x[k]! + x[k + 1]!) / 2 / size);
    gy[k] = Math.floor((y[k]! + y[k + 1]!) / 2 / size);
    const key = gx[k]! * 1e7 + gy[k]!;
    const list = grid.get(key);
    if (list) list.push(k);
    else grid.set(key, [k]);
  }
  // The pairs, row by row: each chord's with the later chords within reach, the row's start in `rows`.
  const [ci, cj, cd] = [[] as number[], [] as number[], [] as number[]];
  const rows = new Int32Array(n + 1);
  let crossed = 0;
  // An open polyline's ends lie beside each other across its miss, its chords two apart there beside.
  const beside = open
    ? (i: number, j: number) => j - i <= 1 || i + (n - 2 - j) <= 1
    : (i: number, j: number) => j - i <= 1 || (i === 0 && j === n - 1);
  const pair = (i: number, j: number) => {
    const [i1, j1] = [i + 1, (j + 1) % n];
    const { d } = chordsApart(x[i]!, y[i]!, x[i1]!, y[i1]!, x[j]!, y[j]!, x[j1]!, y[j1]!);
    if (d >= reach) return;
    ci.push(i);
    cj.push(j);
    cd.push(d);
    if (d === 0 && !beside(i, j)) crossed++;
  };
  for (let i = 0; i + 1 < n; i++) {
    rows[i] = ci.length;
    for (let ox = -1; ox <= 1; ox++)
      for (let oy = -1; oy <= 1; oy++)
        for (const j of grid.get((gx[i]! + ox) * 1e7 + gy[i]! + oy) ?? []) if (j > i) pair(i, j);
    if (!open) pair(i, n - 1);
  }
  rows[n - 1] = rows[n] = ci.length;
  const count = ci.length;
  const at = (a: number, b: number) => {
    const [i, j] = a < b ? [a, b] : [b, a];
    for (let k = rows[i]!; k < rows[i + 1]!; k++) if (cj[k] === j) return k;
    return -1;
  };
  const crossingsReach = crossed <= crossings;
  const parent = Int32Array.from({ length: count }, (_, k) => k);
  const seeded = new Uint8Array(count);
  const done = new Uint8Array(count);
  const find = (k: number) => {
    let r = k;
    while (parent[r] !== r) r = parent[r]!;
    while (parent[k] !== r) {
      const next = parent[k]!;
      parent[k] = r;
      k = next;
    }
    return r;
  };
  // How many components no pair where the road runs on or crosses reaches.
  let alone = 0;
  const join = (a: number, b: number) => {
    const [ra, rb] = [find(a), find(b)];
    if (ra === rb) return;
    const both = seeded[ra]! | seeded[rb]!;
    alone -= 1 - seeded[ra]! + (1 - seeded[rb]!) - (1 - both);
    const [lo, hi] = ra < rb ? [ra, rb] : [rb, ra];
    parent[hi] = lo;
    seeded[lo] = both;
  };
  // The pairs each nearest in a component not reached when it was found, each the nearest pair of an island.
  const births: Cell[] = [];
  const add = (k: number) => {
    const [i, j] = [ci[k]!, cj[k]!];
    let joined = false;
    done[k] = 1;
    seeded[k] = beside(i, j) || (cd[k] === 0 && crossingsReach) ? 1 : 0;
    alone += 1 - seeded[k]!;
    for (let di = -1; di <= 1; di++)
      for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue;
        const [a, b] = [(i + di + n) % n, (j + dj + n) % n];
        if (a === b) continue;
        const other = at(a, b);
        if (other >= 0 && done[other]) {
          join(k, other);
          joined = true;
        }
      }
    if (!joined && !seeded[k]) births.push({ i, j, d: cd[k]! });
  };
  let meets: boolean | undefined;
  let island = Infinity;
  if (width >= reach) {
    // All pairs at once: which components are reached at the reach.
    for (let k = 0; k < count; k++) add(k);
  } else {
    // Each pair in order of distance, those within `TIE` of the first of a batch together.
    const order = Array.from({ length: count }, (_, k) => k).sort((a, b) => cd[a]! - cd[b]! || a - b);
    for (let p = 0; p < count;) {
      const level = cd[order[p]!]!;
      if (meets === undefined && level >= width) meets = alone === 0;
      let q = p;
      for (; q < count; q++) {
        const d = cd[order[q]!]!;
        if (d > level + TIE || (level < width && d >= width)) break;
        add(order[q]!);
      }
      if (alone > 0 && island === Infinity) island = level;
      p = q;
    }
  }
  const apart: Cell[] = [];
  for (let k = 0; k < count; k++) if (!seeded[find(k)]) apart.push({ i: ci[k]!, j: cj[k]!, d: cd[k]! });
  const crossing: [number, number][] = [];
  for (let k = 0; k < count; k++) if (cd[k] === 0 && !beside(ci[k]!, cj[k]!)) crossing.push([ci[k]!, cj[k]!]);
  return { crossed, meets: meets ?? alone === 0, apart, island, births, crossing };
}

/** The variables' places after the runs' doublings: the turn scale, the start, and the stage's own. */
const enum At {
  Scale = 0,
  Start = 1,
  /** Headings: their departures' mean. Distances: the lap's turn, then its shift along x and y. */
  Own = 2,
}

/**
 * A stage's problem: the headings fitted or the distances; whether the lap keeps off itself; where its end is to lie
 * from its start, metres (else on it); and its variables held.
 */
interface Stage {
  readonly headings: boolean;
  readonly itself?: boolean;
  readonly gap?: readonly [number, number];
  readonly held: ReadonlyMap<number, number>;
}

/** A stage solved: where it ends, its steps, and whether its last solve's limit ended it. */
interface Stepped {
  readonly v: Float64Array;
  readonly steps: number;
  readonly limited: boolean;
}

/** A curve table's lap on its model: its runs, a value's curvature at turn scale 1, and its laying. */
class ModelLap {
  readonly runs: readonly CurveRun[];
  /** Each interval's run. */
  readonly runOf: Int32Array;
  readonly n: number;
  /** How many runs. */
  readonly R: number;
  /** Each interval's own length, its original's units (1 where its table's intervals are alike). */
  readonly own: Float64Array;
  /** The lap's mean interval: its model's length over its table's, metres a unit of its own length. */
  readonly mean: number;
  /** A value's curvature at turn scale 1, a metre: the table's turns' sum of magnitudes at its mean is its model's. */
  readonly unit: number;
  /** The greatest turn scale whose tightest arc keeps its lanes' least radius. */
  readonly most: number;
  /** The distance term's points and each one's share of its interval's length. */
  readonly pieces: Pieces;
  readonly weights: Float64Array;
  /** How many times its model crosses itself. */
  readonly crossings: number;
  constructor(readonly inputs: LapInputs) {
    const { values, lengths, model } = inputs;
    this.n = values.length;
    if (lengths && !(lengths.length === this.n && lengths.every((l) => Number.isFinite(l) && l > 0)))
      throw contractUnmet("A curve table's lengths are its intervals' own, each more than 0");
    this.own = Float64Array.from(lengths ?? values.map(() => 1));
    this.mean = model.length / this.own.reduce((sum, l) => sum + l, 0);
    this.runs = curveRuns(values);
    this.R = this.runs.length;
    this.runOf = new Int32Array(this.n);
    this.runs.forEach((run, k) => {
      for (let j = 0; j < run.count; j++) this.runOf[(run.from + j) % this.n] = k;
    });
    const modelTurn = model.path.elements.reduce((sum, e) => sum + Math.abs(e.turn), 0);
    this.unit = modelTurn / values.reduce((sum, v, i) => sum + Math.abs(v) * this.own[i]!, 0) / this.mean;
    let most = 1 / (this.unit * Math.max(...values.map(Math.abs)) * inputs.leastLaneRadius);
    while (this.tightest(most) < inputs.leastLaneRadius) most *= 1 - Number.EPSILON;
    this.most = most;
    const counts = Array.from(this.own, (l) => Math.max(1, Math.ceil((this.mean * l) / PIECE)));
    this.pieces = ModelLap.shares(counts, (m, k) => (k + 0.5) / m);
    this.weights = Float64Array.from(this.pieces.interval, (i) => 1 / counts[i]!);
    const steps = Math.ceil(model.length / CHORD);
    const points = Array.from({ length: steps }, (_, k) => model.path.pose((k * model.length) / steps));
    const [mx, my] = [Float64Array.from(points, (p) => p.x), Float64Array.from(points, (p) => p.y)];
    this.crossings = onItself(mx, my, 0, Number.MIN_VALUE, Infinity).crossed;
  }

  /** Points `counts[i]` an interval, the k-th at `share(count, k)` of its length. */
  static shares(counts: readonly number[], share: (count: number, k: number) => number): Pieces {
    const interval: number[] = [];
    const shares: number[] = [];
    counts.forEach((m, i) => {
      for (let k = 0; k < m; k++) {
        interval.push(i);
        shares.push(share(m, k));
      }
    });
    return { interval: Int32Array.from(interval), share: Float64Array.from(shares) };
  }

  /** The tightest radius at turn scale `scale`, whatever the runs' lengths. */
  tightest(scale: number): number {
    return 1 / (scale * this.unit * Math.max(...this.inputs.values.map(Math.abs)));
  }

  /** The intervals' lengths at the runs' doublings `a`, metres. */
  lengths(a: ArrayLike<number>): Float64Array {
    return Float64Array.from(this.own, (l, i) => this.mean * l * 2 ** a[this.runOf[i]!]!);
  }

  /**
   * The intervals as laid at `answer`: their values and lengths, and the curve plan's scale, radians a value a metre.
   */
  intervals(answer: LapAnswer): { intervals: CurveInterval[]; scale: number } {
    const lengths = this.lengths(answer.factors);
    return {
      intervals: this.inputs.values.map((value, i) => ({ value, length: lengths[i]! })),
      scale: answer.turnScale * this.unit,
    };
  }

  /** The ends of the lap's chords at the runs' doublings `a`: each interval in as few alike as are no longer. */
  chords(a: ArrayLike<number>): Pieces {
    const counts = Array.from(this.lengths(a), (l) => Math.max(1, Math.ceil(l / CHORD)));
    return ModelLap.shares(counts, (m, k) => k / m);
  }

  /** The model `u` metres from its start line, counted on round its loop: its point, heading and curvature. */
  model(u: number) {
    const { length, turns, path } = this.inputs.model;
    const laps = Math.floor(u / length);
    const at = u - laps * length;
    const elements = path.elements;
    let [lo, hi] = [0, elements.length - 1];
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (elements[mid]!.start <= at) lo = mid;
      else hi = mid - 1;
    }
    const pose = path.pose(at);
    const e = elements[lo]!;
    return { x: pose.x, y: pose.y, heading: pose.heading + 2 * Math.PI * turns * laps, curvature: e.turn / e.length };
  }

  /**
   * The lap at the runs' doublings `a` and turn scale `scale`, laid from the origin heading along x: its intervals'
   * ends and the points `pieces` name; with `derivatives`, theirs by each doubling and the turn scale.
   */
  lay(a: ArrayLike<number>, scale: number, pieces: Pieces | undefined, derivatives: boolean) {
    const { n, R } = this;
    const D = R + 1;
    const values = this.inputs.values;
    const lengths = this.lengths(a);
    const make = (count: number): Poses => {
      const f = (size: number) => new Float64Array(size);
      return {
        x: f(count),
        y: f(count),
        h: f(count),
        s: f(count),
        ...(derivatives ? { d: { x: f(count * D), y: f(count * D), h: f(count * D), s: f(count * D) } } : {}),
      };
    };
    // The point `share` of interval i's length along it into `into` at k, from its start, `ends`' i-th.
    const place = (ends: Poses, i: number, share: number, into: Poses, k: number) => {
      const r = this.runOf[i]!;
      const l = lengths[i]!;
      const c = this.unit * values[i]!;
      const kappa = scale * c;
      const u = share * l;
      const { lx, ly, jx, jy } = along(u, kappa);
      const h = ends.h[i]!;
      const [cos, sin] = [Math.cos(h), Math.sin(h)];
      into.x[k] = ends.x[i]! + cos * lx - sin * ly;
      into.y[k] = ends.y[i]! + sin * lx + cos * ly;
      into.h[k] = h + kappa * u;
      into.s[k] = ends.s[i]! + u;
      const d = into.d;
      if (!d) return;
      const e = ends.d!;
      const [px, py] = [into.x[k]! - ends.x[i]!, into.y[k]! - ends.y[i]!];
      const [tx, ty] = [Math.cos(into.h[k]!), Math.sin(into.h[k]!)];
      // e^{ih} i J: the place's derivative by the curvature.
      const [kx, ky] = [-cos * jy - sin * jx, -sin * jy + cos * jx];
      for (let q = 0; q < D; q++) {
        const [from, to] = [i * D + q, k * D + q];
        const du = q === r ? Math.LN2 * u : 0;
        const dk = q === R ? c : 0;
        const dh = e.h[from]!;
        d.x[to] = e.x[from]! - dh * py + tx * du + kx * dk;
        d.y[to] = e.y[from]! + dh * px + ty * du + ky * dk;
        d.h[to] = dh + kappa * du + u * dk;
        d.s[to] = e.s[from]! + du;
      }
    };
    const ends = make(n + 1);
    for (let i = 0; i < n; i++) place(ends, i, 1, ends, i + 1);
    const points = pieces ? make(pieces.interval.length) : undefined;
    if (pieces && points)
      for (let k = 0; k < pieces.interval.length; k++) place(ends, pieces.interval[k]!, pieces.share[k]!, points, k);
    return { ends, points, lengths };
  }

  /**
   * What the lap must meet exactly, in units of `UNIT`: its turning its model's and its length its model's, and with
   * `place` its end at its start; and their derivatives by each doubling and the turn scale where laid with them.
   */
  closure(ends: Poses, place: boolean): { values: Float64Array; columns?: Float64Array[] } {
    const { n, R } = this;
    const { model } = this.inputs;
    const turn = model.length / (2 * Math.PI * UNIT);
    const count = place ? 4 : 2;
    const values = Float64Array.from(
      [
        (ends.h[n]! - 2 * Math.PI * model.turns) * turn,
        (ends.s[n]! - model.length) / UNIT,
        ends.x[n]! / UNIT,
        ends.y[n]! / UNIT,
      ].slice(0, count),
    );
    const d = ends.d;
    const columns = d
      ? Array.from({ length: R + 1 }, (_, q) => {
          const at = n * (R + 1) + q;
          return Float64Array.from(
            [d.h[at]! * turn, d.s[at]! / UNIT, d.x[at]! / UNIT, d.y[at]! / UNIT].slice(0, count),
          );
        })
      : undefined;
    return { values, ...(columns ? { columns } : {}) };
  }

  /**
   * A stage's residuals and closure over all its variables. With `headings`, the points' headings' departures from
   * their model's as far along, less their mean (a variable), each weighted by its share of the lap, the lap's turning
   * and length closed. Else the points' distances from their model's as far along, the lap turned and shifted (three
   * variables), in units of `UNIT`, each weighted by its share of the lap; and the runs' doublings; the whole closure;
   * and with `itself`, what keeps it off itself.
   */
  problem(stage: Stage) {
    const { R } = this;
    const D = R + 1;
    const count = R + 2 + (stage.headings ? 1 : 3);
    const length = this.inputs.model.length;
    const width = this.inputs.roadWidth;
    const { interval } = this.pieces;
    const points = interval.length;
    const residuals: Linearized = (v, jacobian) => {
      const a = v.subarray(0, R);
      const scale = v[R + At.Scale]!;
      const start = v[R + At.Start]!;
      const laid = this.lay(a, scale, this.pieces, jacobian);
      const p = laid.points!;
      const size = stage.headings ? points : 2 * points + R;
      const values = new Float64Array(size);
      const columns = jacobian ? Array.from({ length: count }, () => new Float64Array(size)) : undefined;
      const [cos, sin] = stage.headings ? [1, 0] : [Math.cos(v[R + At.Own]!), Math.sin(v[R + At.Own]!)];
      for (let k = 0; k < points; k++) {
        const i = interval[k]!;
        const r = this.runOf[i]!;
        // A point's weight is its piece's length, its share of the lap; its derivative by its run's doubling, ln 2 / 2.
        const g = Math.sqrt((this.weights[k]! * laid.lengths[i]!) / length);
        const m = this.model(start + p.s[k]!);
        if (stage.headings) {
          const value = g * (p.h[k]! - m.heading - v[R + At.Own]!);
          values[k] = value;
          if (!columns) continue;
          for (let q = 0; q < D; q++)
            columns[q]![k] =
              g * (p.d!.h[k * D + q]! - m.curvature * p.d!.s[k * D + q]!) + (q === r ? 0.5 * Math.LN2 * value : 0);
          columns[R + At.Start]![k] = -g * m.curvature;
          columns[R + At.Own]![k] = -g;
          continue;
        }
        const e = g / UNIT;
        const [qx, qy] = [cos * p.x[k]! - sin * p.y[k]!, sin * p.x[k]! + cos * p.y[k]!];
        const [vx, vy] = [e * (qx + v[R + At.Own + 1]! - m.x), e * (qy + v[R + At.Own + 2]! - m.y)];
        values[2 * k] = vx;
        values[2 * k + 1] = vy;
        if (!columns) continue;
        const [mx, my] = [Math.cos(m.heading), Math.sin(m.heading)];
        for (let q = 0; q < D; q++) {
          const [dx, dy, ds] = [p.d!.x[k * D + q]!, p.d!.y[k * D + q]!, p.d!.s[k * D + q]!];
          const w = q === r ? 0.5 * Math.LN2 : 0;
          columns[q]![2 * k] = e * (cos * dx - sin * dy - mx * ds) + w * vx;
          columns[q]![2 * k + 1] = e * (sin * dx + cos * dy - my * ds) + w * vy;
        }
        columns[R + At.Start]![2 * k] = -e * mx;
        columns[R + At.Start]![2 * k + 1] = -e * my;
        columns[R + At.Own]![2 * k] = -e * qy;
        columns[R + At.Own]![2 * k + 1] = e * qx;
        columns[R + At.Own + 1]![2 * k] = e;
        columns[R + At.Own + 2]![2 * k + 1] = e;
      }
      if (!stage.headings)
        for (let q = 0; q < R; q++) {
          values[2 * points + q] = a[q]!;
          if (columns) columns[q]![2 * points + q] = 1;
        }
      return { values, ...(columns ? { columns } : {}) };
    };
    const constraints: Linearized = (v, jacobian) => {
      const { ends } = this.lay(v.subarray(0, R), v[R + At.Scale]!, undefined, jacobian);
      const c = this.closure(ends, !stage.headings);
      if (stage.gap) {
        c.values[2] = c.values[2]! - stage.gap[0] / UNIT;
        c.values[3] = c.values[3]! - stage.gap[1] / UNIT;
      }
      const columns = c.columns
        ? Array.from({ length: count }, (_, q) => (q < D ? c.columns![q]! : new Float64Array(c.values.length)))
        : undefined;
      return { values: c.values, ...(columns ? { columns } : {}) };
    };
    // Each island's nearest pair of chords a share `MARGIN` beyond the road width, in road widths; and whether the lap
    // keeps off itself, its chords' crossings no more than its model's.
    const chordsAt = (v: Float64Array, derivatives: boolean) => {
      const a = v.subarray(0, R);
      return this.lay(a, v[R + At.Scale]!, this.chords(a), derivatives).points!;
    };
    // A lap whose end misses its start by more than the reach is open; one nearer is seen closed by a chord.
    const open = (at: Poses) => Math.hypot(at.x.at(-1)! - at.x[0]!, at.y.at(-1)! - at.y[0]!) > REACH * width;
    const inequalities: Linearized = (v, jacobian) => {
      const at = chordsAt(v, jacobian);
      const nv = at.x.length;
      const { births, crossed, crossing } = onItself(at.x, at.y, 0, REACH * width, this.crossings, open(at));
      const kept = births.filter((b) => b.d > 0);
      const lenses = crossed > this.crossings ? this.lenses(at, crossing) : [];
      const values = Float64Array.from(
        [...kept.map((b) => b.d), ...lenses.map((l) => l.depth)],
        (d) => (d - width * (1 + MARGIN)) / width,
      );
      if (!jacobian) return { values };
      const columns = Array.from({ length: count }, () => new Float64Array(values.length));
      const dd = at.d!;
      lenses.forEach(({ k, j, share, sign, nx, ny }, l) => {
        const j1 = (j + 1) % nv;
        const moved = (m: number, q: number) => dd.x[m * D + q]! * nx + dd.y[m * D + q]! * ny;
        for (let q = 0; q < D; q++)
          columns[q]![kept.length + l] =
            (sign * (moved(k, q) - (1 - share) * moved(j, q) - share * moved(j1, q))) / width;
      });
      kept.forEach(({ i, j }, m) => {
        const [i1, j1] = [(i + 1) % nv, (j + 1) % nv];
        const near = chordsApart(at.x[i]!, at.y[i]!, at.x[i1]!, at.y[i1]!, at.x[j]!, at.y[j]!, at.x[j1]!, at.y[j1]!);
        // The distance's derivative is along the nearest points' difference.
        const ux = (at.x[i]! + near.s * (at.x[i1]! - at.x[i]!) - at.x[j]! - near.t * (at.x[j1]! - at.x[j]!)) / near.d;
        const uy = (at.y[i]! + near.s * (at.y[i1]! - at.y[i]!) - at.y[j]! - near.t * (at.y[j1]! - at.y[j]!)) / near.d;
        const moved = (k: number, share: number, q: number) => share * (dd.x[k * D + q]! * ux + dd.y[k * D + q]! * uy);
        for (let q = 0; q < D; q++)
          columns[q]![m] =
            (moved(i, 1 - near.s, q) + moved(i1, near.s, q) - moved(j, 1 - near.t, q) - moved(j1, near.t, q)) / width;
      });
      return { values, columns };
    };
    const feasible = (v: Float64Array) => {
      // A step whose lengths ran far off its model's keeps nothing.
      const lengths = this.lengths(v.subarray(0, R));
      if (!(lengths.reduce((sum, l) => sum + l, 0) <= 2 * length)) return false;
      const at = chordsAt(v, false);
      return onItself(at.x, at.y, width, width, this.crossings, open(at)).apart.length === 0;
    };
    return { residuals, constraints, count, keeps: stage.itself ? { inequalities, feasible } : undefined };
  }

  /**
   * One stage solved from `v`, its held variables kept: a variable that ends beyond its bounds (the turn scale's
   * greatest, and `bounds`' own) is held at the bound it passed and the stage solved again, until none does.
   */
  stage(v: Float64Array, stage: Stage, bounds: ReadonlyMap<number, readonly [number, number]> = new Map()): Stepped {
    const limits = new Map(bounds);
    const scale = this.R + At.Scale;
    const [lo, hi] = limits.get(scale) ?? [-Infinity, Infinity];
    limits.set(scale, [Math.max(SCALE_LEAST, lo), Math.min(this.most, hi)]);
    let held = new Map(stage.held);
    let solved = this.solveHeld(v, stage);
    let steps = solved.steps;
    for (let round = 0; round < solved.x.length; round++) {
      const x = solved.x;
      const passed = [...limits].filter(([k, [lo, hi]]) => !held.has(k) && (x[k]! < lo || x[k]! > hi));
      if (!passed.length) break;
      const at = Float64Array.from(x);
      held = new Map(held);
      for (const [k, [lo, hi]] of passed) held.set(k, (at[k] = Math.min(hi, Math.max(lo, at[k]!))));
      solved = this.solveHeld(at, { ...stage, held });
      steps += solved.steps;
    }
    return { v: solved.x, steps, limited: solved.limited };
  }

  /** One stage solved from `v` with its held variables kept. */
  private solveHeld(v: Float64Array, stage: Stage): Solved {
    const { residuals, constraints, count, keeps } = this.problem(stage);
    const free = Array.from({ length: count }, (_, k) => k).filter((k) => !stage.held.has(k));
    const full = (x: Float64Array) => {
      const out = Float64Array.from(v);
      free.forEach((k, m) => (out[k] = x[m]!));
      stage.held.forEach((value, k) => (out[k] = value));
      return out;
    };
    const restrict =
      (f: Linearized): Linearized =>
      (x, jacobian) => {
        const r = f(full(x), jacobian);
        return { values: r.values, ...(r.columns ? { columns: free.map((k) => r.columns![k]!) } : {}) };
      };
    const x0 = Float64Array.from(free, (k) => v[k]!);
    const iterations = stage.headings ? SOLVER.start : SOLVER.round;
    const options = { iterations, costTolerance: SOLVER.costTolerance };
    const restricted = keeps && {
      inequalities: restrict(keeps.inequalities),
      feasible: (x: Float64Array) => keeps.feasible(full(x)),
    };
    const solved = constrainedLeastSquares(restrict(residuals), restrict(constraints), x0, options, restricted);
    return { ...solved, x: full(solved.x) };
  }

  /**
   * The lenses of the chords `at`, each two of its crossings `crossing` of one stretch of the lap with another within
   * `LENS` chords of each other along both: the point of the first stretch between them deepest on the side of the
   * second its stretch lies on outside them, how far on the side it should lie it lies (its depth, negative within),
   * the chord of the second it is nearest, the share along it, the side, and the chord's unit normal.
   */
  lenses(at: Poses, crossing: readonly (readonly [number, number])[]) {
    const nv = at.x.length;
    const lenses: { k: number; j: number; share: number; sign: number; nx: number; ny: number; depth: number }[] = [];
    // The signed distance of point k from the chords from..to of the other stretch, nearest first.
    const side = (k: number, from: number, to: number) => {
      let best = { d: Infinity, j: from, share: 0, signed: 0, nx: 0, ny: 0 };
      for (let j = Math.max(0, from); j <= Math.min(nv - 2, to); j++) {
        const [ax, ay, bx, by] = [at.x[j]!, at.y[j]!, at.x[j + 1]!, at.y[j + 1]!];
        const share = onto(at.x[k]!, at.y[k]!, ax, ay, bx - ax, by - ay);
        if (distanceOnto < best.d) {
          const length = Math.hypot(bx - ax, by - ay) || 1;
          const [nx, ny] = [-(by - ay) / length, (bx - ax) / length];
          const signed = (at.x[k]! - ax) * nx + (at.y[k]! - ay) * ny;
          best = { d: distanceOnto, j, share, signed, nx, ny };
        }
      }
      return best;
    };
    const used = new Set<number>();
    crossing.forEach(([i, j], a) => {
      if (used.has(a)) return;
      // Its partner: the nearest other crossing of the same two stretches.
      let partner = -1;
      let gap = Infinity;
      crossing.forEach(([p, q], b) => {
        if (b === a || used.has(b) || Math.abs(p - i) > LENS || Math.abs(q - j) > LENS) return;
        if (Math.abs(p - i) + Math.abs(q - j) < gap) [partner, gap] = [b, Math.abs(p - i) + Math.abs(q - j)];
      });
      if (partner < 0) return;
      used.add(a).add(partner);
      const [p, q] = crossing[partner]!;
      const [lo, hi] = [Math.min(i, p), Math.max(i, p)];
      const [from, to] = [Math.min(j, q) - LENS_ASIDE, Math.max(j, q) + LENS_ASIDE];
      const outside = side(lo, from, to).signed;
      const sign = outside < 0 ? -1 : 1;
      let deepest: (ReturnType<typeof side> & { k: number }) | undefined;
      for (let k = lo + 1; k <= hi; k++) {
        const s = side(k, from, to);
        if (!deepest || sign * s.signed < sign * deepest.signed) deepest = { ...s, k };
      }
      if (deepest)
        lenses.push({
          k: deepest.k,
          j: deepest.j,
          share: deepest.share,
          sign,
          nx: deepest.nx,
          ny: deepest.ny,
          depth: sign * deepest.signed,
        });
    });
    return lenses;
  }

  /** The lap laid where its distances from its model are least: its turn and shift, and those distances. */
  laidOnModel(answer: LapAnswer) {
    const { points, lengths } = this.lay(answer.factors, answer.turnScale, this.pieces, false);
    const p = points!;
    const count = this.pieces.interval.length;
    const w = Float64Array.from(this.pieces.interval, (i, k) => this.weights[k]! * lengths[i]!);
    const m = Array.from(p.s, (s) => this.model(answer.start + s));
    let [total, px, py, mx, my] = [0, 0, 0, 0, 0];
    for (let k = 0; k < count; k++) {
      total += w[k]!;
      px += w[k]! * p.x[k]!;
      py += w[k]! * p.y[k]!;
      mx += w[k]! * m[k]!.x;
      my += w[k]! * m[k]!.y;
    }
    [px, py, mx, my] = [px / total, py / total, mx / total, my / total];
    // The turn that brings the lap's points nearest the model's: the argument of Σ w (m − m̄) conj(p − p̄).
    let [re, im] = [0, 0];
    for (let k = 0; k < count; k++) {
      const [ax, ay, cx, cy] = [p.x[k]! - px, p.y[k]! - py, m[k]!.x - mx, m[k]!.y - my];
      re += w[k]! * (cx * ax + cy * ay);
      im += w[k]! * (cy * ax - cx * ay);
    }
    const turn = Math.atan2(im, re);
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const shift = [mx - (cos * px - sin * py), my - (sin * px + cos * py)] as const;
    const distances = Array.from({ length: count }, (_, k) =>
      Math.hypot(
        cos * p.x[k]! - sin * p.y[k]! + shift[0] - m[k]!.x,
        sin * p.x[k]! + cos * p.y[k]! + shift[1] - m[k]!.y,
      ),
    );
    const mean = distances.reduce((sum, d, k) => sum + w[k]! * d * d, 0) / total;
    return { turn, shift, distances, mean };
  }

  /** The two terms: the distances' mean, in units of `UNIT` squared, and the runs' squared doublings' sum. */
  terms(answer: LapAnswer) {
    return {
      distance: this.laidOnModel(answer).mean / UNIT ** 2,
      change: answer.factors.reduce((sum, a) => sum + a * a, 0),
    };
  }

  /** The runs' doublings moved least so that the lap closes exactly: Newton's steps on the closure, least in norm. */
  close(v: Float64Array): Float64Array {
    const { R } = this;
    let q: Float64Array = Float64Array.from(v);
    for (let round = 0; round < CLOSE_ROUNDS; round++) {
      const c = this.closure(this.lay(q.subarray(0, R), q[R + At.Scale]!, undefined, true).ends, true);
      if (c.values.every((x) => Math.abs(x) <= CLOSED_EXACT)) break;
      const rows = [0, 1, 2, 3].map((m) => Float64Array.from({ length: R }, (_, k) => c.columns![k]![m]!));
      const normal = rows.map((a) => Float64Array.from(rows, (b) => a.reduce((sum, x, k) => sum + x * b[k]!, 0)));
      const y = solveLinear(normal, c.values);
      if (!y) break;
      q = Float64Array.from(q, (x, k) => (k < R ? x - rows.reduce((sum, row, m) => sum + row[k]! * y[m]!, 0) : x));
    }
    return q;
  }

  /** The answer of the variables `v`: its start counted on its model from its start line. */
  answer(v: Float64Array): LapAnswer {
    const { R } = this;
    const length = this.inputs.model.length;
    return {
      turnScale: v[R + At.Scale]!,
      start: ((v[R + At.Start]! % length) + length) % length,
      factors: Array.from(v.subarray(0, R)),
    };
  }

  /**
   * The starts: at each of `STARTS` places round its model, the lap's headings fitted to its model's from its table's
   * lengths and the turn scale at which it turns as its model does, its turning and length closed; with their
   * departures' means, least first.
   */
  starts(): { v: Float64Array; departure: number; steps: number; limited: boolean }[] {
    const { R } = this;
    const { model } = this.inputs;
    const values = this.inputs.values;
    const turning = values.reduce((sum, value, i) => sum + this.unit * value * this.mean * this.own[i]!, 0);
    const scale = Math.min(model.turns === 0 ? 1 : Math.abs((2 * Math.PI * model.turns) / turning), this.most);
    const stage = { headings: true, held: new Map<number, number>() };
    const { residuals } = this.problem(stage);
    const fitted = Array.from({ length: STARTS }, (_, k) => {
      const v = new Float64Array(R + 3);
      v[R + At.Scale] = scale;
      v[R + At.Start] = (k * model.length) / STARTS;
      // The departures' mean from 0: each point's departure at its weight, its residual times its weight's root.
      const departures = residuals(v, false).values;
      v[R + At.Own] = departures.reduce(
        (sum, r, m) =>
          sum + r * Math.sqrt((this.weights[m]! * this.mean * this.own[this.pieces.interval[m]!]!) / model.length),
        0,
      );
      const bounds = new Map<number, readonly [number, number]>(
        Array.from({ length: R }, (_, q) => [q, START_FACTORS] as const),
      );
      const reach = model.length / START_REACH;
      bounds.set(R + At.Start, [v[R + At.Start]! - reach, v[R + At.Start]! + reach]);
      const solved = this.stage(v, stage, bounds);
      const departure = residuals(solved.v, false).values.reduce((sum, r) => sum + r * r, 0);
      return { v: solved.v, departure, steps: solved.steps, limited: solved.limited };
    });
    return fitted.sort((a, b) => a.departure - b.departure);
  }

  /**
   * The lap solved from a start: laid where its distances are least, the distances' and changes' sum keeping off
   * itself, in rounds that close it; closed exactly at last.
   */
  solveFrom(start: Float64Array): { answer: LapAnswer; rounds: number; steps: number; limited: boolean } {
    const { R, n } = this;
    const laid = this.laidOnModel(this.answer(start));
    let v: Float64Array = new Float64Array(R + 5);
    v.set(start.subarray(0, R + 2));
    v[R + At.Own] = laid.turn;
    v[R + At.Own + 1] = laid.shift[0];
    v[R + At.Own + 2] = laid.shift[1];
    let [last, calm] = [Infinity, 0];
    let [rounds, steps, limited] = [0, 0, true];
    for (let round = 0; round < CALM.most; round++) {
      // The end's miss of the start, closed a round by `CLOSE` metres or its share `CLOSE_SHARE`, the more, and by half
      // as much in turn where a lap that keeps off itself would not once closed so far.
      const { ends } = this.lay(v.subarray(0, R), v[R + At.Scale]!, undefined, false);
      const miss = Math.hypot(ends.x[n]!, ends.y[n]!);
      const kept = this.problem({ headings: false, itself: true, held: new Map() }).keeps!.feasible(v);
      let keep = miss > 0 ? 1 : 0;
      let gap: readonly [number, number] = [ends.x[n]!, ends.y[n]!];
      for (let halving = 0; halving <= CLOSE_HALVINGS && miss > 0; halving++) {
        const share = Math.max(0, 1 - Math.max(CLOSE / miss, CLOSE_SHARE) / 2 ** halving);
        const at: readonly [number, number] = [share * ends.x[n]!, share * ends.y[n]!];
        const { constraints, keeps } = this.problem({ headings: false, itself: true, gap: at, held: new Map() });
        const closed = kept ? restore(constraints, v, keeps) : undefined;
        if (kept && !(closed && keeps!.feasible(closed))) continue;
        [keep, gap] = [share, at];
        break;
      }
      const before = v;
      const solved = this.stage(v, { headings: false, itself: true, gap, held: new Map() });
      v = solved.v;
      [rounds, steps] = [round + 1, steps + solved.steps];
      // A round that moves nothing ends the rounds: the next would move nothing either. The rounds end so, or calm,
      // only where the round's own solve ended before its limit.
      const moved = !v.every((x, k) => x === before[k]);
      const { distance, change } = this.terms(this.answer(v));
      const sum = distance + change;
      calm = keep === 0 && Math.abs(last - sum) < CALM.share * Math.max(1, sum) ? calm + 1 : 0;
      last = sum;
      if ((!moved || calm >= CALM.rounds) && !solved.limited) {
        limited = false;
        break;
      }
    }
    return { answer: this.answer(this.close(v)), rounds, steps, limited };
  }
}

/** A lap as measured: whether it meets the rule, and the report's figures. */
export interface LapMeasure {
  /** Its closure: its turning's departure, radians, its length's, its end's from its start, metres. */
  readonly closure: readonly number[];
  readonly crossings: number;
  readonly modelCrossings: number;
  /** Whether its road lies within its road width of itself only where it runs on and where it crosses. */
  readonly itself: boolean;
  /** The least distance at which it lies from itself but where it runs on and crosses, metres. */
  readonly leastApart: number;
  readonly tightest: number;
  /** Its two terms: its distances' mean, in units of 60 m squared, and its changes' sum, doublings squared. */
  readonly terms: { readonly distance: number; readonly change: number };
  readonly sum: number;
  readonly meets: boolean;
  /** Its points' distances from their model's as far along, the lap laid where their mean is least, metres. */
  readonly distances?: { readonly root: number; readonly most: number };
  /** The runs' changes of length, corners' and straights', shares of their table's: median, most and least. */
  readonly changes?: { readonly corners: Changes; readonly straights: Changes };
}

/** A median, a most and a least. */
export interface Changes {
  readonly median: number;
  readonly most: number;
  readonly least: number;
}

function changesOf(values: readonly number[]): Changes {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  const median = sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2;
  return { median, most: sorted.at(-1)!, least: sorted[0]! };
}

function measureLap(lap: ModelLap, answer: LapAnswer): LapMeasure {
  const { inputs, n } = lap;
  const { ends } = lap.lay(answer.factors, answer.turnScale, undefined, false);
  const closure = [
    ends.h[n]! - 2 * Math.PI * inputs.model.turns,
    ends.s[n]! - inputs.model.length,
    ends.x[n]!,
    ends.y[n]!,
  ];
  const closed =
    closure.every(Number.isFinite) &&
    Math.abs(closure[0]!) <= CLOSED_HEADING &&
    closure.slice(1).every((v) => Math.abs(v) <= CLOSED_PLACE);
  const laid = lap.laidOnModel(answer);
  const terms = { distance: laid.mean / UNIT ** 2, change: answer.factors.reduce((sum, a) => sum + a * a, 0) };
  const tightest = lap.tightest(answer.turnScale);
  const modelCrossings = lap.crossings;
  // A lap that does not close is measured no further.
  if (!closed)
    return {
      closure,
      crossings: NaN,
      modelCrossings,
      itself: false,
      leastApart: NaN,
      tightest,
      terms,
      sum: NaN,
      meets: false,
    };
  const { points } = lap.lay(answer.factors, answer.turnScale, lap.chords(answer.factors), false);
  const width = inputs.roadWidth;
  let reach = 2 * width;
  let seen = onItself(points!.x, points!.y, width, reach, modelCrossings);
  const { meets: itself, crossed } = seen;
  while (seen.island === Infinity && reach < FARTHEST) {
    reach = Math.min(FARTHEST, reach * 4);
    seen = onItself(points!.x, points!.y, width, reach, modelCrossings);
  }
  const shares = (sign: boolean) =>
    lap.runs.flatMap((run, k) => ((run.sign !== 0) === sign ? [2 ** answer.factors[k]! - 1] : []));
  return {
    closure,
    crossings: crossed,
    modelCrossings,
    itself,
    leastApart: seen.island,
    tightest,
    terms,
    sum: terms.distance + terms.change,
    meets: crossed === modelCrossings && itself && tightest >= inputs.leastLaneRadius,
    distances: { root: Math.sqrt(laid.mean), most: Math.max(...laid.distances) },
    changes: { corners: changesOf(shares(true)), straights: changesOf(shares(false)) },
  };
}

/** The lap of `inputs` at `answer`: its intervals for its plan, and its measure. */
export function lapOnModel(inputs: LapInputs, answer: LapAnswer) {
  const lap = new ModelLap(inputs);
  if (answer.factors.length !== lap.runs.length) throw contractUnmet("A lap's answer has a factor for each run");
  return { ...lap.intervals(answer), measure: measureLap(lap, answer) };
}

/**
 * A start solved from: its headings' departures' mean, radians squared, its fit's steps and whether their limit ended
 * it; the lap it reached and its measure, its rounds and their steps, and whether it is solved: its fit ended before
 * its limit, and its rounds ended, calm or moving nothing, before theirs, by a round whose own solve ended before its
 * limit. A start not solved gives no answer.
 */
export interface LapStart {
  readonly departure: number;
  readonly fit: { readonly steps: number; readonly limited: boolean };
  readonly answer: LapAnswer;
  readonly measure: LapMeasure;
  readonly rounds: number;
  readonly steps: number;
  readonly solved: boolean;
}

/**
 * The lap of `inputs` solved by the procedure: from the `TAKEN` starts of least departure in heading that differ, each
 * solved to its least sum; of those solved that meet the rule, the one whose two terms' sum is least (of equal ones
 * the earliest). With every start solved from.
 */
export function solveLap(inputs: LapInputs): {
  readonly best: { readonly answer: LapAnswer; readonly measure: LapMeasure } | undefined;
  readonly starts: readonly LapStart[];
} {
  const lap = new ModelLap(inputs);
  const { R } = lap;
  const length = inputs.model.length;
  const taken: ReturnType<ModelLap['starts']> = [];
  for (const fitted of lap.starts()) {
    const differs = (o: Float64Array) => {
      const gap = Math.abs(fitted.v[R + At.Start]! - o[R + At.Start]!) % length;
      return (
        Math.min(gap, length - gap) > DISTINCT.start ||
        fitted.v.subarray(0, R).some((a, k) => Math.abs(a - o[k]!) > DISTINCT.factor)
      );
    };
    if (taken.every((t) => differs(t.v))) taken.push(fitted);
    if (taken.length === TAKEN) break;
  }
  const starts: LapStart[] = taken.map(({ v, departure, steps, limited }) => {
    const solved = lap.solveFrom(v);
    return {
      departure,
      fit: { steps, limited },
      answer: solved.answer,
      measure: measureLap(lap, solved.answer),
      rounds: solved.rounds,
      steps: solved.steps,
      solved: !limited && !solved.limited,
    };
  });
  let best: { answer: LapAnswer; measure: LapMeasure } | undefined;
  for (const { answer, measure, solved } of starts)
    if (solved && measure.meets && (!best || measure.sum < best.measure.sum)) best = { answer, measure };
  return { best, starts };
}

/**
 * A lap as the answers' file keeps it: its course, its model, the digest of its inputs and the procedure that solved it
 * (`lapDigest`), and its answer.
 */
export interface KeptLap extends LapAnswer {
  readonly course: string;
  readonly model: string;
  readonly inputs: string;
}

const LAPS_FILE = '/tools/road-data/shared/model-laps.json';
/** The command that solves the laps again. */
export const SOLVE_AGAIN = 'npm run road-data -- model-laps';

let kept: ReadonlyMap<string, KeptLap> | undefined;

/** The answers' file, admitted once: its shape, one lap a course, each a turn scale, a start and factors. */
function readLaps(): ReadonlyMap<string, KeptLap> {
  const document: unknown = JSON.parse(readFileSync(new URL('./model-laps.json', import.meta.url), 'utf8'));
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
  const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
  requireInput(isRecord(document) && Array.isArray(document.laps), LAPS_FILE, 'Its shape');
  const laps = new Map<string, KeptLap>();
  document.laps.forEach((lap: unknown, k) => {
    const at = `${LAPS_FILE}/laps/${k}`;
    requireInput(
      isRecord(lap) &&
        typeof lap.course === 'string' &&
        typeof lap.model === 'string' &&
        typeof lap.inputs === 'string' &&
        finite(lap.turnScale) &&
        lap.turnScale > 0 &&
        finite(lap.start) &&
        Array.isArray(lap.factors) &&
        lap.factors.every(finite),
      at,
      'A lap: its course, model, inputs, turn scale, start and factors',
    );
    requireInput(!laps.has(lap.course), `${at}/course`, 'One lap a course');
    laps.set(
      lap.course,
      Object.freeze({
        course: lap.course,
        model: lap.model,
        inputs: lap.inputs,
        turnScale: lap.turnScale,
        start: lap.start,
        factors: Object.freeze([...(lap.factors as number[])]),
      }),
    );
  });
  return laps;
}

/**
 * Course `course`'s lap on its model as solved: its answer from the answers' file, where it was solved from these
 * inputs by this procedure (its digest the same); else the conversion stops, naming the command that solves it again.
 */
export function solvedLap(course: string, inputs: LapInputs): LapAnswer {
  kept ??= readLaps();
  const lap = kept.get(course);
  requireInput(lap, LAPS_FILE, `The answers' file holds no lap of ${course}: solve it (${SOLVE_AGAIN})`);
  requireInput(
    lap.model === inputs.model.id && lap.inputs === lapDigest(inputs),
    LAPS_FILE,
    `${course}'s lap was solved from other inputs or by another procedure than its table, model, road width, least radius and the procedure now: solve it again (${SOLVE_AGAIN})`,
  );
  return lap;
}

/**
 * Course `course`'s lap on its model as solved (`solvedLap`), which must meet the rule, `name` naming it where it does
 * not: its intervals from its model's start, their scale, its length and its report's figures.
 */
export function courseOnModel(course: string, name: string, inputs: LapInputs) {
  const answer = solvedLap(course, inputs);
  const { intervals, scale, measure } = lapOnModel(inputs, answer);
  if (!measure.meets)
    throw contractUnmet(`${name}'s lap on its model does not meet its rule: ${JSON.stringify(measure)}`);
  const report = {
    model: inputs.model.id,
    turnScale: round3(answer.turnScale),
    start: round1(answer.start > inputs.model.length / 2 ? answer.start - inputs.model.length : answer.start),
    terms: { distance: round3(measure.terms.distance), change: round3(measure.terms.change) },
    distances: { root: round1(measure.distances!.root), most: round1(measure.distances!.most) },
    crossings: measure.crossings,
    leastApart: round1(measure.leastApart),
    tightest: round1(measure.tightest),
    changes: Object.fromEntries(
      Object.entries(measure.changes!).map(([kind, v]) => [
        kind,
        { median: round3(v.median), most: round3(v.most), least: round3(v.least) },
      ]),
    ),
  };
  return { intervals, scale, length: inputs.model.length, report };
}
