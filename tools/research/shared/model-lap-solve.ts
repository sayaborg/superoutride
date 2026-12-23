/**
 * A lap on its model solved ([Original road data](../../../docs/original-road-data.md#a-lap-on-its-model)): the
 * procedure (`LAP_PROCEDURE`) that finds a curve table's lap closed nearest its model.
 */
import {
  chordsApart,
  LAP_PROCEDURE,
  measureLap,
  ModelLap,
  onItself,
  onto,
  type LapAnswer,
  type LapInputs,
  type LapMeasure,
  type Poses,
} from '../../road-data/shared/model-lap.js';
import { constrainedLeastSquares, restore, solveLinear, type Linearized, type Solved } from './least-squares.js';

const {
  UNIT,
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
} = LAP_PROCEDURE;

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

/** A curve table's lap on its model as solved: what a stage of it holds least and exactly, and its rounds. */
class SolvedLap extends ModelLap {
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
        const { share, d } = onto(at.x[k]!, at.y[k]!, ax, ay, bx - ax, by - ay);
        if (d < best.d) {
          const length = Math.hypot(bx - ax, by - ay) || 1;
          const [nx, ny] = [-(by - ay) / length, (bx - ax) / length];
          const signed = (at.x[k]! - ax) * nx + (at.y[k]! - ay) * ny;
          best = { d, j, share, signed, nx, ny };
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

/**
 * A start solved from: its headings' departures' mean, radians squared, its fit's steps and whether their limit ended
 * it; where it did not, the lap it reached and its measure, its rounds and their steps, and whether it is solved: its
 * rounds ended, calm or moving nothing, before their limit, by a round whose own solve ended before its own. A start not
 * solved gives no answer, so one whose fit ran out goes no further.
 */
export interface LapStart {
  readonly departure: number;
  readonly fit: { readonly steps: number; readonly limited: boolean };
  readonly lap?: {
    readonly answer: LapAnswer;
    readonly measure: LapMeasure;
    readonly rounds: number;
    readonly steps: number;
    readonly solved: boolean;
  };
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
  const lap = new SolvedLap(inputs);
  const { R } = lap;
  const length = inputs.model.length;
  const taken: ReturnType<SolvedLap['starts']> = [];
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
    const fit = { steps, limited };
    if (limited) return { departure, fit };
    const { answer, rounds, steps: roundSteps, limited: ranOut } = lap.solveFrom(v);
    return {
      departure,
      fit,
      lap: { answer, measure: measureLap(lap, answer), rounds, steps: roundSteps, solved: !ranOut },
    };
  });
  let best: { answer: LapAnswer; measure: LapMeasure } | undefined;
  for (const { lap } of starts)
    if (lap?.solved && lap.measure.meets && (!best || lap.measure.sum < best.measure.sum)) best = lap;
  return { best, starts };
}
