/**
 * A lap on its model ([Original road data](../../../docs/original-road-data.md#a-lap-on-its-model)): a curve table's
 * lap, each run's intervals one factor longer or shorter and its corners at the course's turn scale, closed nearest its
 * model; how such a lap is laid, laid on its model and measured, and its answer as kept. The research solves it
 * (`tools/originals/research/shared/model-lap-solve.ts`).
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { requireInput } from '../../authoring/authoring-error.js';
import { contractUnmet } from './conversion-errors.js';
import { round1, round3 } from './conversion.js';
import { curveRuns, type CurveInterval, type CurveLap, type CurveRun } from './curve-plan.js';
import type { CourseModel } from './course-models.js';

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

/**
 * The procedure that solves a lap: its rule and its numbers, every one an answer depends on beside its inputs; the
 * answers' digest holds them (`lapDigest`).
 */
export const LAP_PROCEDURE = {
  rule: "K 2026-12-04: distances along the lap laid where least, in 60 m, and changes; itself by the lap's alone; a solve its limit ends gives no answer",
  /**
   * The distance term's unit, metres: one run doubled or halved weighs as the whole lap this far off (K, 2026-12-04).
   */
  UNIT: 60,
  /** How closed a lap must be: its heading, radians, and its position and length, metres. */
  CLOSED_HEADING: 1e-9,
  CLOSED_PLACE: 1e-6,
  /**
   * The distance term's points: the middles of an interval's pieces, as few alike as no longer at its table's length.
   */
  PIECE: 10,
  /** The lap's road is seen on itself along chords no longer than this, metres. */
  CHORD: 2,
  /** Chords whose directions' sine is no more than this are taken as parallel. */
  PARALLEL: 1e-9,
  /** Pairs of chords whose distances lie within this of each other's, metres, are reached together. */
  TIE: 1e-3,
  /**
   * The starts: where the lap's start lies, `STARTS` places alike round its model, each fitted with its runs' doublings
   * within `START_FACTORS` and its start within its model's length over `START_REACH` of its place; the `TAKEN` of
   * least departure that differ, two differing where some run's doublings differ by more than `DISTINCT.factor` or
   * their starts lie farther apart than `DISTINCT.start` metres.
   */
  STARTS: 12,
  START_FACTORS: [-1, 1],
  START_REACH: 8,
  TAKEN: 3,
  DISTINCT: { factor: 0.02, start: 20 },
  /**
   * While a lap is solved, each island of its pairs of chords within `REACH` road widths, not reached through pairs as
   * near from where it runs on or crosses, is kept by its nearest pair a share `MARGIN` beyond its road width, and a
   * step is taken only where the lap keeps off itself, a lap whose end misses its start by no more than `REACH` road
   * widths seen closed by a chord across the miss.
   */
  REACH: 2,
  MARGIN: 2e-3,
  /**
   * Where the lap crosses itself more times than its model, each two of its crossings within `LENS` chords of each
   * other along both stretches bound a lens, the first stretch's point deepest within it held on its outer side, beyond
   * the road width, of the second's chords from `LENS_ASIDE` before the lens to as many after.
   */
  LENS: 100,
  LENS_ASIDE: 5,
  /**
   * It is solved in rounds, its end's miss of its start (which its start's fit leaves) closed by `CLOSE` metres a round
   * or its share `CLOSE_SHARE`, the more, until the miss is closed and the sum moves by less than `CALM.share` of
   * itself `CALM.rounds` rounds in a row, or for `CALM.most`. A round's closing that would leave the lap on itself is
   * halved, at most `CLOSE_HALVINGS` times, else the round closes none.
   */
  CLOSE: 15,
  CLOSE_SHARE: 1 / 16,
  CLOSE_HALVINGS: 6,
  CALM: { share: 1e-8, rounds: 3, most: 200 },
  /** The least turn scale solved. */
  SCALE_LEAST: 0.1,
  /** A start's fit's steps at most, a round's, and the share of the cost a step must lower it by. */
  SOLVER: { start: 500, round: 100, costTolerance: 1e-12 },
  /** The last closing's Newton's steps, and how near 0 its closure is brought, in units of `UNIT`. */
  CLOSE_ROUNDS: 8,
  CLOSED_EXACT: 1e-12,
  /**
   * The least squares' (`tools/originals/research/shared/least-squares.ts`): the damping's start, its growth on a step refused
   * and its fall on one taken, and its floor and ceiling; how near 0 the constraints are brought after a step, and in
   * at most how many Newton's steps; how many times at most a step's active set changes, and beyond what a linearized
   * inequality is broken.
   */
  leastSquares: {
    DAMPING: 1e-3,
    GROW: 10,
    FALL: 0.3,
    FLOOR: 1e-12,
    CEILING: 1e12,
    RESTORED: 1e-12,
    RESTORES: 8,
    ACTIVE_CHANGES: 50,
    BROKEN: 1e-12,
  },
} as const;
const { UNIT, CLOSED_HEADING, CLOSED_PLACE, PIECE, CHORD, PARALLEL, TIE } = LAP_PROCEDURE;
/** The report's least distance of the lap from itself is sought this far at most, metres. */
const FARTHEST = 2000;

/**
 * The SHA-256 of what a lap is solved from: its table's values and lengths, its model's geometry, its road's width and
 * least radius, and the procedure (`LAP_PROCEDURE`), so that an answer solved by another rule or procedure is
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
        procedure: LAP_PROCEDURE,
      }),
    )
    .digest('hex');
}

/** Points within the lap's intervals: each one's interval and its share of the interval's length from its start. */
export interface Pieces {
  readonly interval: Int32Array;
  readonly share: Float64Array;
}

/** Points laid: their places, headings and distances along; with derivatives, theirs by each variable, point-major. */
export interface Poses {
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
export function chordsApart(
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
  const ends = [
    { ...onto(ax, ay, cx, cy, vx, vy), s: 0 },
    { ...onto(bx, by, cx, cy, vx, vy), s: 1 },
    { ...onto(cx, cy, ax, ay, ux, uy), t: 0 },
    { ...onto(dx, dy, ax, ay, ux, uy), t: 1 },
  ].map(({ d, share, s = share, t = share }: { d: number; share: number; s?: number; t?: number }) => ({ d, s, t }));
  return ends.reduce((best, end) => (end.d < best.d ? end : best));
}

/** The share along the chord from o by e nearest p, and its distance from p. */
export function onto(px: number, py: number, ox: number, oy: number, ex: number, ey: number) {
  const length = ex * ex + ey * ey;
  const share = length > 0 ? Math.max(0, Math.min(1, ((px - ox) * ex + (py - oy) * ey) / length)) : 0;
  return { share, d: Math.hypot(px - ox - share * ex, py - oy - share * ey) };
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
export function onItself(
  x: Float64Array,
  y: Float64Array,
  width: number,
  reach: number,
  crossings: number,
  open = false,
) {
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

/** A curve table's lap on its model: its runs, a value's curvature at turn scale 1, and its laying. */
export class ModelLap {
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

/** The lap `lap` at `answer` measured. */
export function measureLap(lap: ModelLap, answer: LapAnswer): LapMeasure {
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
 * A lap as the answers' file keeps it: its course, its model, the digest of its inputs and the procedure that solved it
 * (`lapDigest`), and its answer.
 */
export interface KeptLap extends LapAnswer {
  readonly course: string;
  readonly model: string;
  readonly inputs: string;
}

const LAPS_FILE = '/tools/originals/shared/model-laps.json';
/** The command that solves the laps again. */
export const SOLVE_AGAIN = 'npm run research -- model-laps';

let kept: ReadonlyMap<string, KeptLap> | undefined;

/** Admit the answers' file: its shape, one lap a course, each a turn scale, a start and factors. */
function admitLaps(document: unknown): ReadonlyMap<string, KeptLap> {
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

/** Admit the answers' file as holding exactly the laps of `courses`, in their order. */
export function admitLapsOf(document: unknown, courses: readonly string[]): ReadonlyMap<string, KeptLap> {
  const laps = admitLaps(document);
  const kept = [...laps.keys()];
  requireInput(
    kept.join() === courses.join(),
    `${LAPS_FILE}/laps`,
    `It keeps the laps of ${kept.join(', ')}; the courses with a model are ${courses.join(', ')}`,
  );
  return laps;
}

/**
 * Course `course`'s lap on its model as solved: its answer from the answers' file, where it was solved from these
 * inputs by this procedure (its digest the same); else the conversion stops, naming the command that solves it again.
 */
export function solvedLap(course: string, inputs: LapInputs): LapAnswer {
  kept ??= admitLaps(JSON.parse(readFileSync(new URL('./model-laps.json', import.meta.url), 'utf8')));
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
export function courseOnModel(course: string, name: string, inputs: LapInputs): CurveLap {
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
