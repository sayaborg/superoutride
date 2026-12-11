/**
 * WEC LE MANS 24's lap closed with no model (Stage WE-0c-3, a trial on K's branch `codex/wec-study-tools`, never main):
 * the curve table's runs each one factor longer or shorter and its corners at one turn scale, its lengths from the
 * original's clock, closed in heading and place at the table's own length, least in its runs' squared doublings. It is
 * the rule of a lap on its model (`tools/road-data/shared/model-lap.ts`) with its model's terms taken out, copied here
 * because that module cannot be called without them; the shared modules are not changed.
 *
 *   node --import tsx tools/research/wec-closed-lap.ts <arcs.json> <out.json> [N] [A | B | BA | B@scale | probe]
 *     arcs.json: the table's records as the study read them (research output outside git), each {f, R, len}: its side
 *     bit 0x8000, its radius in road positions (0 a straight) and its length in road positions; N its lanes (3).
 *     Answer A (the lap may cross and meet itself) from the table as it is at the scale that turns it once, every
 *     factor 1; with `A`, from other scales too. Then answer B (it keeps off itself, crossing nowhere, by the rule's
 *     islands and lenses) from the table as it is (`B`), from answer A (`BA`), or from the doublings least in norm
 *     that turn it once at `scale`, its end open (`B@scale`); `probe` prints which scales give such a start that keeps
 *     off itself (`PROBE=lo,hi,by`). It writes the laps solved, laid, to out.json; `TRACE` prints each round.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { curveRuns, type CurveRun } from '../road-data/shared/curve-plan.js';
import { metresAPosition } from '../road-data/shared/road-position.js';
import { constrainedLeastSquares, restore, solveLinear, type Linearized } from '../road-data/shared/least-squares.js';
import { leastLaneRadius } from '../../src/course/plan-clearance.js';

/** The original's clock: 360 km/h shown gains 225 positions a tick of 1/30 s. */
const METRES = metresAPosition(360, 1 / 30, 225);
/** A road lane's width, metres. */
const LANE = 3.6;
/** The constants of `model-lap.ts`, as there. */
const UNIT = 60;
const CHORD = 2;
const PARALLEL = 1e-9;
const TIE = 1e-3;
const REACH = 2;
const MARGIN = 2e-3;
const LENS_ASIDE = 5;
const CLOSE = 15;
const CLOSE_SHARE = 1 / 16;
const CLOSE_HALVINGS = 6;
const CALM = { share: 1e-8, rounds: 3, most: 400 } as const;
const SCALE_LEAST = 0.1;
const SOLVER = { round: 100, costTolerance: 1e-12 } as const;
const CLOSE_ROUNDS = 8;
const CLOSED_EXACT = 1e-12;
const FARTHEST = 2000;
/** `model-lap.ts`' lens, 100 chords (`LENS` in the environment to try another). */
const LENS = Number(process.env.LENS ?? 100);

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
interface Pieces {
  readonly interval: Int32Array;
  readonly share: Float64Array;
}

function along(u: number, k: number) {
  const z = k * u;
  if (Math.abs(z) < 0.5) {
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

let distanceOnto = 0;
function onto(px: number, py: number, ox: number, oy: number, ex: number, ey: number): number {
  const length = ex * ex + ey * ey;
  const share = length > 0 ? Math.max(0, Math.min(1, ((px - ox) * ex + (py - oy) * ey) / length)) : 0;
  distanceOnto = Math.hypot(px - ox - share * ex, py - oy - share * ey);
  return share;
}

function chordsApart(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) {
  const [ux, uy, vx, vy] = [bx - ax, by - ay, dx - cx, dy - cy];
  const cross = ux * vy - uy * vx;
  if (Math.abs(cross) > PARALLEL * Math.hypot(ux, uy) * Math.hypot(vx, vy)) {
    const [wx, wy] = [cx - ax, cy - ay];
    const s = (wx * vy - wy * vx) / cross;
    const t = (wx * uy - wy * ux) / cross;
    if (s >= 0 && s <= 1 && t >= 0 && t <= 1) return { d: 0, s, t };
  }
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

interface Cell {
  readonly i: number;
  readonly j: number;
  readonly d: number;
}

/** `model-lap.ts`' `onItself`, as there. */
function onItself(x: Float64Array, y: Float64Array, width: number, reach: number, crossings: number, open = false) {
  const n = x.length;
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
  const [ci, cj, cd] = [[] as number[], [] as number[], [] as number[]];
  const rows = new Int32Array(n + 1);
  let crossed = 0;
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
  let islandAt: Cell | undefined;
  if (width >= reach) {
    for (let k = 0; k < count; k++) add(k);
  } else {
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
      if (alone > 0 && island === Infinity) {
        island = level;
        islandAt = births.at(-1);
      }
      p = q;
    }
  }
  const apart: Cell[] = [];
  for (let k = 0; k < count; k++) if (!seeded[find(k)]) apart.push({ i: ci[k]!, j: cj[k]!, d: cd[k]! });
  const crossing: [number, number][] = [];
  for (let k = 0; k < count; k++) if (cd[k] === 0 && !beside(ci[k]!, cj[k]!)) crossing.push([ci[k]!, cj[k]!]);
  return { crossed, meets: meets ?? alone === 0, apart, island, islandAt, births, crossing };
}

/** A stage: whether the lap keeps off itself, where its end is to lie from its start (else on it). */
interface Stage {
  readonly itself: boolean;
  readonly gap?: readonly [number, number];
}

class ClosedLap {
  readonly runs: readonly CurveRun[];
  readonly runOf: Int32Array;
  readonly n: number;
  readonly R: number;
  readonly own: Float64Array;
  readonly length: number;
  readonly unit = 1 / METRES;
  readonly most: number;
  readonly width: number;
  constructor(
    readonly values: readonly number[],
    lengths: readonly number[],
    readonly lanes: number,
  ) {
    this.n = values.length;
    this.own = Float64Array.from(lengths);
    this.length = METRES * this.own.reduce((sum, l) => sum + l, 0);
    this.runs = curveRuns(values);
    this.R = this.runs.length;
    this.runOf = new Int32Array(this.n);
    this.runs.forEach((run, k) => {
      for (let j = 0; j < run.count; j++) this.runOf[(run.from + j) % this.n] = k;
    });
    this.width = lanes * LANE;
    const least = leastLaneRadius(this.width / 2);
    this.most = 1 / (this.unit * Math.max(...values.map(Math.abs)) * least);
  }

  tightest(scale: number) {
    return 1 / (scale * this.unit * Math.max(...this.values.map(Math.abs)));
  }

  lengths(a: ArrayLike<number>) {
    return Float64Array.from(this.own, (l, i) => METRES * l * 2 ** a[this.runOf[i]!]!);
  }

  chords(a: ArrayLike<number>): Pieces {
    const interval: number[] = [];
    const share: number[] = [];
    this.lengths(a).forEach((l, i) => {
      const m = Math.max(1, Math.ceil(l / CHORD));
      for (let k = 0; k < m; k++) {
        interval.push(i);
        share.push(k / m);
      }
    });
    return { interval: Int32Array.from(interval), share: Float64Array.from(share) };
  }

  /** `model-lap.ts`' `lay`, its variables the doublings and the turn scale. */
  lay(a: ArrayLike<number>, scale: number, pieces: Pieces | undefined, derivatives: boolean) {
    const { n, R } = this;
    const D = R + 1;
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
    const place = (ends: Poses, i: number, share: number, into: Poses, k: number) => {
      const r = this.runOf[i]!;
      const l = lengths[i]!;
      const c = this.unit * this.values[i]!;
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

  /** Its turning once clockwise round, its length the table's, and its end on its start (less `gap`). */
  closure(ends: Poses, gap: readonly [number, number] = [0, 0]) {
    const { n, R } = this;
    const turn = this.length / (2 * Math.PI * UNIT);
    const values = Float64Array.from([
      (ends.h[n]! + 2 * Math.PI) * turn,
      (ends.s[n]! - this.length) / UNIT,
      (ends.x[n]! - gap[0]) / UNIT,
      (ends.y[n]! - gap[1]) / UNIT,
    ]);
    const d = ends.d;
    const columns = d
      ? Array.from({ length: R + 1 }, (_, q) => {
          const at = n * (R + 1) + q;
          return Float64Array.from([d.h[at]! * turn, d.s[at]! / UNIT, d.x[at]! / UNIT, d.y[at]! / UNIT]);
        })
      : undefined;
    return { values, ...(columns ? { columns } : {}) };
  }

  chordsAt(v: Float64Array, derivatives: boolean) {
    const a = v.subarray(0, this.R);
    return this.lay(a, v[this.R]!, this.chords(a), derivatives).points!;
  }

  open(at: Poses) {
    return Math.hypot(at.x.at(-1)! - at.x[0]!, at.y.at(-1)! - at.y[0]!) > REACH * this.width;
  }

  /** `model-lap.ts`' `lenses`, its two crossings of a lens anywhere along the lap (`LENS`). */
  lenses(at: Poses, crossing: readonly (readonly [number, number])[]) {
    const nv = at.x.length;
    const lenses: { k: number; j: number; share: number; sign: number; nx: number; ny: number; depth: number }[] = [];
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

  /** What keeps the lap off itself: each island's nearest pair and each lens beyond the road width, in road widths. */
  keptApart: Linearized = (v, jacobian) => {
    const { R, width } = this;
    const D = R + 1;
    const at = this.chordsAt(v, jacobian);
    const nv = at.x.length;
    const { births, crossed, crossing } = onItself(at.x, at.y, 0, REACH * width, 0, this.open(at));
    const kept = births.filter((b) => b.d > 0);
    const lenses = crossed > 0 ? this.lenses(at, crossing) : [];
    const values = Float64Array.from(
      [...kept.map((b) => b.d), ...lenses.map((l) => l.depth)],
      (d) => (d - width * (1 + MARGIN)) / width,
    );
    if (!jacobian) return { values };
    const columns = Array.from({ length: D }, () => new Float64Array(values.length));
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
      const ux = (at.x[i]! + near.s * (at.x[i1]! - at.x[i]!) - at.x[j]! - near.t * (at.x[j1]! - at.x[j]!)) / near.d;
      const uy = (at.y[i]! + near.s * (at.y[i1]! - at.y[i]!) - at.y[j]! - near.t * (at.y[j1]! - at.y[j]!)) / near.d;
      const moved = (k: number, share: number, q: number) => share * (dd.x[k * D + q]! * ux + dd.y[k * D + q]! * uy);
      for (let q = 0; q < D; q++)
        columns[q]![m] =
          (moved(i, 1 - near.s, q) + moved(i1, near.s, q) - moved(j, 1 - near.t, q) - moved(j1, near.t, q)) / width;
    });
    return { values, columns };
  };

  feasible(v: Float64Array) {
    if (!(this.lengths(v.subarray(0, this.R)).reduce((sum, l) => sum + l, 0) <= 2 * this.length)) return false;
    const at = this.chordsAt(v, false);
    return onItself(at.x, at.y, this.width, this.width, 0, this.open(at)).apart.length === 0;
  }

  /** A stage's residuals (the doublings alone), closure and what it keeps. */
  problem(stage: Stage) {
    const { R } = this;
    const D = R + 1;
    const residuals: Linearized = (v, jacobian) => {
      const values = Float64Array.from(v.subarray(0, R));
      if (!jacobian) return { values };
      const columns = Array.from({ length: D }, (_, q) => {
        const col = new Float64Array(R);
        if (q < R) col[q] = 1;
        return col;
      });
      return { values, columns };
    };
    const constraints: Linearized = (v, jacobian) => {
      const { ends } = this.lay(v.subarray(0, R), v[R]!, undefined, jacobian);
      return this.closure(ends, stage.gap);
    };
    const keeps = stage.itself
      ? { inequalities: this.keptApart, feasible: (v: Float64Array) => this.feasible(v) }
      : undefined;
    return { residuals, constraints, keeps };
  }

  /** One stage: the turn scale held at its least or greatest where it would pass it, and solved again. */
  stage(v: Float64Array, stage: Stage) {
    const { residuals, constraints, keeps } = this.problem(stage);
    const options = { iterations: SOLVER.round, costTolerance: SOLVER.costTolerance };
    let solved = constrainedLeastSquares(residuals, constraints, v, options, keeps);
    const scale = solved.x[this.R]!;
    if (scale > this.most || scale < SCALE_LEAST) {
      const held = Math.min(this.most, Math.max(SCALE_LEAST, scale));
      const R = this.R;
      const free =
        (f: Linearized): Linearized =>
        (x, jacobian) => {
          const full = Float64Array.from([...x, held]);
          const r = f(full, jacobian);
          return { values: r.values, ...(r.columns ? { columns: r.columns.slice(0, R) } : {}) };
        };
      const k = keeps && {
        inequalities: free(keeps.inequalities),
        feasible: (x: Float64Array) => keeps.feasible(Float64Array.from([...x, held])),
      };
      const again = constrainedLeastSquares(free(residuals), free(constraints), v.slice(0, R), options, k);
      solved = { ...again, x: Float64Array.from([...again.x, held]) };
    }
    return solved;
  }

  miss(v: Float64Array) {
    const { ends } = this.lay(v.subarray(0, this.R), v[this.R]!, undefined, false);
    return [ends.x[this.n]!, ends.y[this.n]!] as const;
  }

  /** `model-lap.ts`' rounds: the end's miss closed round by round, each round solved, until calm; closed at last. */
  solve(start: Float64Array, stage: Omit<Stage, 'gap'>) {
    let v: Float64Array = Float64Array.from(start);
    let [last, calm, rounds, steps, limited] = [Infinity, 0, 0, 0, true];
    for (let round = 0; round < CALM.most; round++) {
      const [ex, ey] = this.miss(v);
      const miss = Math.hypot(ex, ey);
      const kept = stage.itself ? this.feasible(v) : false;
      let keep = miss > 0 ? 1 : 0;
      let gap: readonly [number, number] = [ex, ey];
      for (let halving = 0; halving <= CLOSE_HALVINGS && miss > 0; halving++) {
        const share = Math.max(0, 1 - Math.max(CLOSE / miss, CLOSE_SHARE) / 2 ** halving);
        const at: readonly [number, number] = [share * ex, share * ey];
        const { constraints, keeps } = this.problem({ ...stage, gap: at });
        const closed = kept ? restore(constraints, v, keeps) : undefined;
        if (kept && !(closed && keeps!.feasible(closed))) continue;
        [keep, gap] = [share, at];
        break;
      }
      const before = v;
      const solved = this.stage(v, { ...stage, gap });
      v = solved.x;
      [rounds, steps] = [round + 1, steps + solved.steps];
      const moved = !v.every((x, k) => x === before[k]);
      if (process.env.TRACE) {
        const m = this.measure(v);
        console.log(
          `  round ${round}: miss ${miss.toFixed(1)} m, scale ${v[this.R]!.toFixed(4)}, change ${m.change.toFixed(4)}, crossings ${m.crossings}, steps ${solved.steps}`,
        );
      }
      const sum = this.problem(stage)
        .residuals(v, false)
        .values.reduce((s, r) => s + r * r, 0);
      calm = keep === 0 && Math.abs(last - sum) < CALM.share * Math.max(1, sum) ? calm + 1 : 0;
      last = sum;
      if ((!moved || calm >= CALM.rounds) && !solved.limited) {
        limited = false;
        break;
      }
    }
    return { v: this.close(v), rounds, steps, limited };
  }

  close(v: Float64Array): Float64Array {
    const { R } = this;
    let q: Float64Array = Float64Array.from(v);
    for (let round = 0; round < CLOSE_ROUNDS; round++) {
      const c = this.closure(this.lay(q.subarray(0, R), q[R]!, undefined, true).ends);
      if (c.values.every((x) => Math.abs(x) <= CLOSED_EXACT)) break;
      const rows = [0, 1, 2, 3].map((m) => Float64Array.from({ length: R }, (_, k) => c.columns![k]![m]!));
      const normal = rows.map((a) => Float64Array.from(rows, (b) => a.reduce((sum, x, k) => sum + x * b[k]!, 0)));
      const y = solveLinear(normal, c.values);
      if (!y) break;
      q = Float64Array.from(q, (x, k) => (k < R ? x - rows.reduce((sum, row, m) => sum + row[k]! * y[m]!, 0) : x));
    }
    return q;
  }

  /** The lap at `v` measured: its closure, crossings and where, least distance from itself, tightest arc, change. */
  measure(v: Float64Array) {
    const { R, n, width } = this;
    const { ends } = this.lay(v.subarray(0, R), v[R]!, undefined, false);
    const closure = [ends.h[n]! + 2 * Math.PI, ends.s[n]! - this.length, ends.x[n]!, ends.y[n]!];
    const at = this.chordsAt(v, false);
    let reach = 2 * width;
    let seen = onItself(at.x, at.y, width, reach, Infinity);
    const { meets, crossed, crossing } = seen;
    while (seen.island === Infinity && reach < FARTHEST) {
      reach = Math.min(FARTHEST, reach * 4);
      seen = onItself(at.x, at.y, width, reach, Infinity);
    }
    const along = (k: number) => at.s[k]!;
    return {
      closure,
      crossings: crossed,
      at: crossing.map(([i, j]) => [along(i), along(j)]),
      itself: meets,
      leastApart: seen.island,
      leastApartAt: seen.islandAt ? [along(seen.islandAt.i), along(seen.islandAt.j)] : undefined,
      tightest: this.tightest(v[R]!),
      leastLaneRadius: leastLaneRadius(width / 2),
      change: Array.from(v.subarray(0, R)).reduce((s, a) => s + a * a, 0),
    };
  }

  /** The lap's points every `step` metres, and its intervals' starts. */
  laid(v: Float64Array) {
    const at = this.chordsAt(v, false);
    const { ends } = this.lay(v.subarray(0, this.R), v[this.R]!, undefined, false);
    return {
      points: Array.from(at.x, (x, k) => [x, at.y[k]!, at.s[k]!]),
      starts: Array.from({ length: this.n + 1 }, (_, i) => [ends.x[i]!, ends.y[i]!, ends.s[i]!, ends.h[i]!]),
    };
  }
}

const [arcsPath, outPath, lanesArg, only] = process.argv.slice(2);
if (!arcsPath || !outPath) throw new TypeError('Usage: wec-closed-lap.ts <arcs.json> <out.json> [N]');
const records = JSON.parse(readFileSync(arcsPath, 'utf8')) as { f: number; R: number; len: number }[];
const values = records.map((r) => (r.R ? (r.f & 0x8000 ? -1 : 1) / r.R : 0));
const lap = new ClosedLap(
  values,
  records.map((r) => r.len),
  Number(lanesArg ?? 3),
);
const { R } = lap;
const net = values.reduce((s, v, i) => s + v * lap.own[i]!, 0);
const once = (-2 * Math.PI) / net;
console.log(
  `${lap.n} intervals, ${R} runs, length ${lap.length.toFixed(2)} m, net ${((net * 180) / Math.PI).toFixed(1)}°, scale once ${once.toFixed(5)}, most ${lap.most.toFixed(3)}`,
);
const asIs = Float64Array.from({ length: R + 1 }, (_, q) => (q === R ? once : 0));
const out: Record<string, unknown> = {
  metres: METRES,
  runs: lap.runs,
  asIs: { v: Array.from(asIs), measure: lap.measure(asIs), ...lap.laid(asIs) },
};
const timed = <T>(f: () => T) => {
  const t = performance.now();
  const r = f();
  return { ...r, seconds: (performance.now() - t) / 1000 };
};
const report = (
  name: string,
  r: { v: Float64Array; rounds: number; steps: number; limited: boolean; seconds: number },
) => {
  const m = lap.measure(r.v);
  console.log(
    `${name}: scale ${r.v[R]!.toFixed(5)}, change ${m.change.toFixed(4)}, rounds ${r.rounds}, steps ${r.steps}, limited ${r.limited}, ${r.seconds.toFixed(1)} s, closure ${m.closure.map((c) => c.toExponential(1)).join(' ')}, crossings ${m.crossings}, itself ${m.itself}, least apart ${m.leastApart.toFixed(1)}`,
  );
  return { ...r, v: Array.from(r.v), measure: m, ...lap.laid(r.v) };
};
// Answer A: nothing kept off; from the table as it is at the scale that turns it once, then from other scales.
out.A = report(
  'A',
  timed(() => lap.solve(asIs, { itself: false })),
);
out.otherA =
  only !== 'A'
    ? []
    : [0.6, 0.8, 1, 1.5, 2, 3].map((scale) =>
        report(
          `A from scale ${scale}`,
          timed(() =>
            lap.solve(
              Float64Array.from(asIs, (x, q) => (q === R ? scale : x)),
              { itself: false },
            ),
          ),
        ),
      );
if (only === 'A') {
  writeFileSync(outPath, JSON.stringify(out));
  process.exit(0);
}
// Answer B: kept off itself, crossing nowhere, by the rule's own lenses and islands; from the table as it is (only
// 'B'), or from answer A (only 'BA').
/** The doublings least in norm that turn the lap once at its table's length at `scale`, its end left where it falls. */
const turnedOnce = (scale: number) => {
  let w = Float64Array.from(asIs, (x, q) => (q === R ? scale : x));
  for (let k = 0; k < 30; k++) {
    const [ex, ey] = lap.miss(w);
    const turned = restore(lap.problem({ itself: false, gap: [ex, ey] }).constraints, w);
    if (turned) return turned;
    w = turned ?? w;
  }
  return w;
};
if (only === 'probe') {
  const [lo, hi, by] = (process.env.PROBE ?? '0.2,3,0.05').split(',').map(Number) as [number, number, number];
  for (let scale = lo; scale <= hi + 1e-9; scale += by) {
    const w = turnedOnce(scale);
    const m = lap.measure(w);
    console.log(
      `scale ${scale.toFixed(2)}: change ${m.change.toFixed(3)}, heading ${m.closure[0]!.toExponential(1)}, miss ${Math.hypot(m.closure[2]!, m.closure[3]!).toFixed(0)}, crossings ${m.crossings}, feasible ${lap.feasible(w)}`,
    );
  }
  process.exit(0);
}
const from =
  only === 'BA'
    ? Float64Array.from((out.A as { v: number[] }).v)
    : only?.startsWith('B@')
      ? turnedOnce(Number(only.slice(2)))
      : asIs;
if (only?.startsWith('B@')) out.Bstart = { v: Array.from(from), measure: lap.measure(from), ...lap.laid(from) };
out.B = report(
  'B',
  timed(() => lap.solve(from, { itself: true })),
);
writeFileSync(outPath, JSON.stringify(out));
