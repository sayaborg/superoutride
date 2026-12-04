/**
 * A least-squares solver for [a lap on its model](../../../docs/original-road-data.md#a-lap-on-its-model): Levenberg's
 * and Marquardt's damped Gauss–Newton method (Levenberg 1944, Marquardt 1963) on a residual vector and its Jacobian,
 * the damping scaled by the normal matrix's diagonal, equality constraints met by each step's linearized system with
 * Lagrange's multipliers (the KKT system) and the step brought back onto them by Newton's steps least in norm, and
 * inequality constraints by each step's linearization, those it would break held as equalities and those whose
 * multipliers pull the wrong way let go in turn (an active set); a step is taken where the cost falls and, once the
 * solve is where its feasibility holds, it still holds. It is deterministic: its sums run in one order, and it stops
 * after a fixed number of iterations or where a step no longer lowers the cost by a fixed share.
 */

/** Values at x, and with `jacobian` their Jacobian, a column a variable. */
export type Linearized = (
  x: Float64Array,
  jacobian: boolean,
) => { readonly values: Float64Array; readonly columns?: readonly Float64Array[] };

/** When the solver stops. */
export interface LeastSquaresOptions {
  /** Iterations, each one Jacobian. */
  readonly iterations: number;
  /** Stop where an accepted step lowers the cost by at most this share of it. */
  readonly costTolerance: number;
}

/** The damping's start, its growth on a step refused and its fall on one taken, and its floor and ceiling. */
export const DAMPING = 1e-3;
export const GROW = 10;
export const FALL = 0.3;
export const FLOOR = 1e-12;
export const CEILING = 1e12;
/** How near 0 the constraints are brought after a step, and in at most how many Newton's steps. */
export const RESTORED = 1e-12;
export const RESTORES = 8;
/** A step's active set changes at most this many times, and a linearized inequality is broken beyond this. */
export const ACTIVE_CHANGES = 50;
export const BROKEN = 1e-12;

/** Half the sum of r's squares, summed in order. */
export function halfSquares(r: Float64Array): number {
  let sum = 0;
  for (let i = 0; i < r.length; i++) sum += r[i]! * r[i]!;
  return sum / 2;
}

/** The sum of a[i] b[i]. */
function dot(a: Float64Array, b: Float64Array) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
}

/** x solving A x = b by Gauss's elimination with partial pivoting, or undefined where A is singular. */
export function solveLinear(a: readonly Float64Array[], b: Float64Array): Float64Array | undefined {
  const n = b.length;
  const m = a.map((row, i) => Float64Array.from([...row, b[i]!]));
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(m[i]![k]!) > Math.abs(m[p]![k]!)) p = i;
    if (!(Math.abs(m[p]![k]!) > 0)) return undefined;
    [m[k], m[p]] = [m[p]!, m[k]!];
    for (let i = k + 1; i < n; i++) {
      const f = m[i]![k]! / m[k]![k]!;
      if (f === 0) continue;
      for (let j = k; j <= n; j++) m[i]![j] = m[i]![j]! - f * m[k]![j]!;
    }
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let sum = m[i]![n]!;
    for (let j = i + 1; j < n; j++) sum -= m[i]![j]! * x[j]!;
    x[i] = sum / m[i]![i]!;
  }
  return x;
}

/**
 * Newton's steps least in norm that bring `constraints` to within `RESTORED` of 0 from x, or undefined; from where the
 * feasibility of `keeps` holds, each step also keeping its linearized inequalities and its feasibility still holding.
 */
export function restore(constraints: Linearized, x0: Float64Array, given?: Keeps): Float64Array | undefined {
  let x = x0;
  const n = x0.length;
  const keeps = given?.feasible(x0) ? given : undefined;
  const identity = Array.from({ length: n }, (_, i) => Float64Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  const rowsOf = (columns: readonly Float64Array[], m: number) =>
    Array.from({ length: m }, (_, k) => Float64Array.from(columns, (col) => col[k]!));
  for (let k = 0; k < RESTORES; k++) {
    const c = constraints(x, true);
    if (c.values.every((v) => Math.abs(v) <= RESTORED)) return x;
    const g = keeps?.inequalities(x, true);
    const delta = activeStep(
      identity,
      new Float64Array(n),
      rowsOf(c.columns!, c.values.length),
      c.values,
      g ? rowsOf(g.columns!, g.values.length) : [],
      g?.values ?? new Float64Array(0),
    );
    if (!delta) return undefined;
    x = Float64Array.from(x, (v, j) => v + delta[j]!);
    if (keeps && !keeps.feasible(x)) return undefined;
  }
  return constraints(x, false).values.every((v) => Math.abs(v) <= RESTORED) ? x : undefined;
}

/** What a solve may also keep: inequalities, each value at least 0, and where its feasibility holds. */
export interface Keeps {
  readonly inequalities: Linearized;
  readonly feasible: (x: Float64Array) => boolean;
}

/**
 * The step δ least in ½ δᵀ H δ + fᵀ δ where A δ = −a and G δ ≥ −g: the equalities and the inequalities held as
 * equalities solved in one KKT system, the inequality its step breaks most held next, and one held whose multiplier
 * pulls the wrong way let go, until neither is, at most `ACTIVE_CHANGES` times; undefined where a system is singular.
 */
function activeStep(
  h: readonly Float64Array[],
  f: Float64Array,
  a: readonly Float64Array[],
  av: Float64Array,
  g: readonly Float64Array[],
  gv: Float64Array,
): Float64Array | undefined {
  const n = f.length;
  const held: number[] = [];
  let delta: Float64Array | undefined;
  for (let change = 0; change <= ACTIVE_CHANGES; change++) {
    const rows = [...a, ...held.map((k) => g[k]!)];
    const values = [...av, ...held.map((k) => gv[k]!)];
    const m = rows.length;
    // [H, Aᵀ; A, 0] [δ; ν] = [−f; −a]
    const system = Array.from({ length: n + m }, (_, i) => {
      const row = new Float64Array(n + m);
      if (i < n) {
        row.set(h[i]!);
        for (let k = 0; k < m; k++) row[n + k] = rows[k]![i]!;
      } else row.set(rows[i - n]!.subarray(0, n));
      return row;
    });
    const solved = solveLinear(system, Float64Array.from([...Array.from(f, (v) => -v), ...values.map((v) => -v)]));
    if (!solved) return undefined;
    delta = solved.subarray(0, n);
    // The inequality the step breaks most, held next.
    let worst = -1;
    let most = BROKEN;
    for (let k = 0; k < g.length; k++) {
      if (held.includes(k)) continue;
      const broken = -(gv[k]! + dot(g[k]!, delta));
      if (broken > most) [worst, most] = [k, broken];
    }
    if (worst >= 0) {
      held.push(worst);
      continue;
    }
    // A held inequality pulls the wrong way where its multiplier is positive (H δ + f + Gᵀν = 0, ν ≤ 0 holding it).
    let loose = -1;
    let pull = 0;
    held.forEach((_, w) => {
      const nu = solved[n + a.length + w]!;
      if (nu > pull) [loose, pull] = [w, nu];
    });
    if (loose < 0) return delta;
    held.splice(loose, 1);
  }
  return delta;
}

/** A solve's end: where it ends, its iterations, and whether its iterations' limit ended it rather than its own stop. */
export interface Solved {
  readonly x: Float64Array;
  readonly steps: number;
  readonly limited: boolean;
}

/**
 * The x near `x0` least in half the squares of `residuals` where `constraints` are 0: damped Gauss–Newton steps each
 * meeting the constraints' linearization, each brought back onto them by `restore` before its cost is weighed. It ends
 * where a step lowers the cost by at most its tolerance's share or no step lowers it; a solve that runs its iterations
 * out is limited, its x no answer.
 */
export function constrainedLeastSquares(
  residuals: Linearized,
  constraints: Linearized,
  x0: Float64Array,
  options: LeastSquaresOptions,
  keeps?: Keeps,
): Solved {
  const n = x0.length;
  let x = restore(constraints, x0, keeps) ?? Float64Array.from(x0);
  let cost = halfSquares(residuals(x, false).values);
  let damping = DAMPING;
  // Once where its feasibility holds, the solve steps only where it still does.
  let feasible = keeps?.feasible(x) ?? false;
  for (let iteration = 0; iteration < options.iterations; iteration++) {
    const r = residuals(x, true);
    const c = constraints(x, true);
    const [columns, constraintColumns] = [r.columns!, c.columns!];
    const m = c.values.length;
    const normal = columns.map((a) => Float64Array.from(columns, (b) => dot(a, b)));
    const gradient = Float64Array.from(columns, (a) => dot(a, r.values));
    const rows = Array.from({ length: m }, (_, k) => Float64Array.from(constraintColumns, (col) => col[k]!));
    const kept = keeps?.inequalities(x, true);
    const keptRows = kept
      ? Array.from({ length: kept.values.length }, (_, k) => Float64Array.from(kept.columns!, (col) => col[k]!))
      : [];
    let taken = false;
    while (!taken && damping <= CEILING) {
      const h = normal.map((row, i) => {
        const out = Float64Array.from(row);
        out[i] = row[i]! * (1 + damping) + 1e-300;
        return out;
      });
      const delta = activeStep(h, gradient, rows, c.values, keptRows, kept?.values ?? new Float64Array(0));
      const next =
        delta &&
        restore(
          constraints,
          Float64Array.from(x, (v, i) => v + delta[i]!),
        );
      const ok = next && (!feasible || keeps!.feasible(next));
      const nextCost = ok ? halfSquares(residuals(next, false).values) : Infinity;
      if (ok && nextCost < cost) {
        const fell = cost - nextCost;
        [x, cost, taken] = [next, nextCost, true];
        feasible ||= keeps?.feasible(x) ?? false;
        damping = Math.max(damping * FALL, FLOOR);
        if (fell <= options.costTolerance * cost) return { x, steps: iteration + 1, limited: false };
      } else damping *= GROW;
    }
    if (!taken) return { x, steps: iteration + 1, limited: false };
  }
  void n;
  return { x, steps: options.iterations, limited: true };
}
