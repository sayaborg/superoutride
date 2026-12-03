/**
 * The grades' rule's solve ([Original road data](../../../docs/original-road-data.md#profile-from-the-originals-screen),
 * Solve and PVIs): a piece's grades on its cells' borders, free within `GRADE_LIMIT` over its stretch and 0 at its ends
 * (a lap's free at its start and the same at its end, an open piece's free at its end),
 * solved from level by the box minimiser (`minimiseInBox`); then its vertical curves taken away one move at a time to
 * one, solved again after each; the piece the fewest within half a row of the best look.
 */
import { minimiseInBox } from './box-minimiser.js';
import { GRADE_LIMIT, PVI_ROWS, LOOK_PLACES } from './shared-constants.js';
import type { Measure } from './screen-measure.js';

/** The solve's tolerances and limits: the first solve's iterations and each later one's, evaluations twice these. */
const FIRST_ITERATIONS = 3000;
const LATER_ITERATIONS = 300;
const COST_TOLERANCE = 1e-13;
const GRADIENT_TOLERANCE = 1e-9;
const MEMORY = 30;
/** The moves' weighing: the Gauss–Newton matrix's ridge, relative to its mean diagonal. */
const RIDGE = 1e-9;

/** A run of cells [from, to]: a vertical curve (its grade linear along it) or a straight (one grade). */
export interface Element {
  readonly from: number;
  readonly to: number;
  readonly curve: boolean;
}

/** A solved piece on the way: its vertical curves, its look, its grades on the piece's borders and its elements. */
export interface Solved {
  readonly curves: number;
  readonly look: number;
  readonly grades: Float64Array;
  readonly elements: readonly Element[];
}

/**
 * A matrix by its rows' entries that are not 0, in column order, `columns` wide. A product leaves those 0 out: each sum
 * starts at +0 and so is never −0, and a finite value times 0 adds ±0 to it, which changes no bit.
 */
interface Entries {
  readonly start: Int32Array;
  readonly column: Int32Array;
  readonly value: Float64Array;
  readonly columns: number;
}
const entriesOf = (m: readonly Float64Array[], columns: number): Entries => {
  const start = new Int32Array(m.length + 1);
  const column: number[] = [],
    value: number[] = [];
  m.forEach((row, i) => {
    for (let j = 0; j < row.length; j++)
      if (row[j] !== 0) {
        column.push(j);
        value.push(row[j]!);
      }
    start[i + 1] = column.length;
  });
  return { start, column: Int32Array.from(column), value: Float64Array.from(value), columns };
};

/** A matrix's product with a vector, and its transpose's: each sum taken in the rows' order, then the columns'. */
const times = (m: Entries, v: ArrayLike<number>) => {
  const out = new Float64Array(m.start.length - 1);
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    for (let q = m.start[i]!; q < m.start[i + 1]!; q++) sum += m.value[q]! * v[m.column[q]!]!;
    out[i] = sum;
  }
  return out;
};
const timesTransposed = (m: Entries, v: ArrayLike<number>) => {
  const out = new Float64Array(m.columns);
  for (let i = 0; i < m.start.length - 1; i++)
    for (let q = m.start[i]!; q < m.start[i + 1]!; q++) out[m.column[q]!]! += m.value[q]! * v[i]!;
  return out;
};
/** A dense matrix's product with a vector whose entries not 0 are `at`, each sum in the columns' order. */
const timesAt = (m: readonly Float64Array[], v: ArrayLike<number>, at: readonly number[]) =>
  Float64Array.from(m, (row) => {
    let sum = 0;
    for (const j of at) sum += row[j]! * v[j]!;
    return sum;
  });
/** The places of a vector's entries that are not 0, ascending. */
const nonZero = (v: ArrayLike<number>) => {
  const at: number[] = [];
  for (let j = 0; j < v.length; j++) if (v[j] !== 0) at.push(j);
  return at;
};

/**
 * The free grades of a chain of elements over `borders` + 1 borders: a straight ties its ends' grades into one group;
 * the groups holding the first and last borders are 0, or, `closed` (a lap), one group and free, or, `open` (a road that
 * ends), the last free; the rest are the unknowns, `columns` of them. `roots` names each knot's group, `column` each free group's unknown, and `map` gives every
 * border's grade from the unknowns (`entries`, its entries that are not 0).
 */
function structure(elements: readonly Element[], borders: number, closed = false, open = false) {
  const knots = [elements[0]!.from, ...elements.map((e) => e.to)];
  const group = knots.map((_, i) => i);
  const find = (i: number): number => {
    while (group[i] !== i) i = group[i] = group[group[i]!]!;
    return i;
  };
  const join = (i: number, j: number) => {
    const a = find(i),
      b = find(j);
    group[Math.max(a, b)] = Math.min(a, b);
  };
  elements.forEach((e, k) => {
    if (!e.curve) join(k, k + 1);
  });
  if (closed) join(0, knots.length - 1);
  const roots = knots.map((_, i) => find(i));
  const fixed = new Set(closed ? [] : open ? [roots[0]!] : [roots[0]!, roots.at(-1)!]);
  const free = [...new Set(roots)].filter((r) => !fixed.has(r)).sort((a, b) => a - b);
  const column = new Map(free.map((r, c) => [r, c]));
  const map = Array.from({ length: borders + 1 }, () => new Float64Array(free.length));
  elements.forEach((e, k) => {
    const ra = roots[k]!,
      rb = roots[k + 1]!;
    for (let j = e.from; j <= e.to; j++) {
      if (j === e.to && k + 1 < elements.length) continue;
      const [wa, wb] = e.curve ? [(e.to - j) / (e.to - e.from), (j - e.from) / (e.to - e.from)] : [1, 0];
      for (const [r, w] of [
        [ra, wa],
        [rb, wb],
      ] as const)
        if (w && column.has(r)) map[j]![column.get(r)!]! += w;
    }
  });
  return { knots, roots, column, map, entries: entriesOf(map, free.length), columns: free.length };
}

/** The unknowns from grades: each free group's mean grade at its knots. */
function unknownsFrom(g: Float64Array, s: ReturnType<typeof structure>): Float64Array {
  const sums = new Float64Array(s.columns),
    counts = new Float64Array(s.columns);
  s.roots.forEach((r, i) => {
    const c = s.column.get(r);
    if (c === undefined) return;
    sums[c]! += g[s.knots[i]!]!;
    counts[c]! += 1;
  });
  return sums.map((sum, c) => sum / counts[c]!);
}

/** A piece's borders laid on the measure's: `tile` maps them (identity where absent). */
type Tile = (pieceGrades: Float64Array) => Float64Array;

/** The unknowns solved within the limit from `v`, by the measure's cost through `map` and `tile`. */
function solveUnknowns(
  measure: Measure,
  v: Float64Array,
  map: Entries,
  tile: Tile,
  tileTransposed: Tile,
  iterations: number,
): Float64Array {
  if (!map.columns) return new Float64Array(0);
  return minimiseInBox(
    (x) => {
      const { cost, gradient } = measure.cost(tile(times(map, x)));
      return { cost, gradient: timesTransposed(map, tileTransposed(gradient)) };
    },
    v,
    {
      lower: -GRADE_LIMIT,
      upper: GRADE_LIMIT,
      iterations,
      evaluations: 2 * iterations,
      costTolerance: COST_TOLERANCE,
      gradientTolerance: GRADIENT_TOLERANCE,
      memory: MEMORY,
    },
  );
}

/**
 * The one move the linearised fit says costs least: (L v)² / (L P Lᵀ), L the move's condition on the unknowns and
 * P = (JᵀJ + ridge)⁻¹. A vertical curve made straight, or two touching ones made one; of equal values the earlier, a
 * straight before a join; none weighable, the first curve made straight.
 */
function reduceOne(
  measure: Measure,
  elements: readonly Element[],
  v: Float64Array,
  s: ReturnType<typeof structure>,
  tile: Tile,
): Element[] {
  const g = tile(times(s.entries, v));
  const H = measure.gaussNewton(g);
  // The unknowns' matrix: (tile · map)ᵀ H (tile · map).
  const columns = Array.from({ length: s.columns }, (_, c) => tile(Float64Array.from(s.map, (row) => row[c]!)));
  const at = columns.map(nonZero);
  const Hv = columns.map((a, c) => {
    const Ha = timesAt(H, a, at[c]!);
    return Float64Array.from(columns, (b, d) => {
      let sum = 0;
      for (const j of at[d]!) sum += b[j]! * Ha[j]!;
      return sum;
    });
  });
  const trace = Hv.reduce((sum, row, i) => sum + row[i]!, 0);
  const P = inverse(Hv.map((row, i) => row.map((x, j) => (i === j ? x + (RIDGE * trace) / Hv.length : x))));
  if (!P) throw new Error("The moves' matrix is singular");
  const condition = (terms: readonly (readonly [number, number])[]) => {
    const L = new Float64Array(s.columns);
    for (const [k, w] of terms) {
      const c = s.column.get(s.roots[k]!);
      if (c !== undefined) L[c]! += w;
    }
    return L;
  };
  const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => {
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
    return sum;
  };
  let best: { value: number; kind: 'straight' | 'join'; i: number } | null = null;
  const weigh = (L: Float64Array, kind: 'straight' | 'join', i: number) => {
    const den = dot(L, timesAt(P, L, nonZero(L)));
    if (!(den > 0)) return;
    const value = dot(L, v) ** 2 / den;
    if (best === null || value < best.value) best = { value, kind, i };
  };
  elements.forEach((e, i) => {
    if (!e.curve) return;
    weigh(
      condition([
        [i, 1],
        [i + 1, -1],
      ]),
      'straight',
      i,
    );
    if (elements[i + 1]?.curve) {
      const a = s.knots[i]!,
        b = s.knots[i + 1]!,
        c = s.knots[i + 2]!;
      weigh(
        condition([
          [i + 1, 1],
          [i, -(c - b) / (c - a)],
          [i + 2, -(b - a) / (c - a)],
        ]),
        'join',
        i,
      );
    }
  });
  const move = (best as { kind: 'straight' | 'join'; i: number } | null) ?? {
    kind: 'straight' as const,
    i: elements.findIndex((e) => e.curve),
  };
  const next = elements.map((e) => ({ ...e }));
  if (move.kind === 'straight') next[move.i] = { ...next[move.i]!, curve: false };
  else next.splice(move.i, 2, { from: next[move.i]!.from, to: next[move.i + 1]!.to, curve: true });
  const tidy: Element[] = [];
  for (const e of next) {
    const last = tidy.at(-1);
    if (last && !last.curve && !e.curve) tidy[tidy.length - 1] = { ...last, to: e.to };
    else tidy.push(e);
  }
  return tidy;
}

/** `x` rounded to `places` decimals, half to even on the exact value. */
export function round(x: number, places: number): number {
  const exact = Math.abs(x).toFixed(100);
  const point = exact.indexOf('.');
  const kept = exact.slice(0, point + 1 + places),
    rest = exact.slice(point + 1 + places);
  const digits = BigInt(kept.replace('.', ''));
  const half = rest[0]! > '5' || (rest[0] === '5' && /[1-9]/.test(rest.slice(1)));
  const tie = rest[0] === '5' && !/[1-9]/.test(rest.slice(1));
  const up = half || (tie && digits % 2n === 1n);
  const n = digits + (up ? 1n : 0n);
  const text = n.toString().padStart(places + 1, '0');
  const value = Number(`${text.slice(0, text.length - places)}.${text.slice(text.length - places)}`);
  return x < 0 ? -value : value;
}

/** A look rounded as the pieces are compared. */
const rounded = (look: number) => round(look, LOOK_PLACES);

/**
 * A piece's way from every cell of its stretch [a, b) a vertical curve down to one: its grades on the measure's borders,
 * or, `repeats` given, on its stretch's own, repeated that many times along the measure's (the road level past them);
 * `closed` (a lap, repeated from its start), its grade at its start free and its end's the same; `open` (its road ends
 * with it), its grade at its end free and held past it.
 */
export function solvePiece(
  measure: Measure,
  a: number,
  b: number,
  repeats?: number,
  closed = false,
  open = false,
): Solved[] {
  const borders = repeats ? b : measure.edges;
  const tile: Tile = repeats
    ? (gc) =>
        Float64Array.from({ length: measure.edges + 1 }, (_, e) =>
          e < repeats * b ? gc[e % b]! : e === repeats * b ? gc[b]! : 0,
        )
    : (g) => g;
  const tileTransposed: Tile = repeats
    ? (g) => {
        const gc = new Float64Array(b + 1);
        for (let e = 0; e <= Math.min(repeats * b, measure.edges); e++) gc[e < repeats * b ? e % b : b]! += g[e]!;
        return gc;
      }
    : (g) => g;
  let elements: Element[] = [
    ...(a > 0 ? [{ from: 0, to: a, curve: false }] : []),
    ...Array.from({ length: b - a }, (_, j) => ({ from: a + j, to: a + j + 1, curve: true })),
    ...(b < borders ? [{ from: b, to: borders, curve: false }] : []),
  ];
  let s = structure(elements, borders, closed, open);
  let v = solveUnknowns(measure, new Float64Array(s.columns), s.entries, tile, tileTransposed, FIRST_ITERATIONS);
  const way: Solved[] = [];
  for (;;) {
    const grades = times(s.entries, v);
    const curves = elements.filter((e) => e.curve).length;
    way.push({ curves, look: rounded(measure.look(tile(grades))), grades, elements });
    if (curves <= 1) return way;
    elements = reduceOne(measure, elements, v, s, tile);
    s = structure(elements, borders, closed, open);
    v = solveUnknowns(measure, unknownsFrom(grades, s), s.entries, tile, tileTransposed, LATER_ITERATIONS);
  }
}

/** The piece: of the way, the fewest vertical curves within `PVI_ROWS` of the best look; and the best look. */
export function choosePiece(way: readonly Solved[]): { readonly piece: Solved; readonly best: number } {
  const best = Math.min(...way.map((p) => p.look));
  const piece = way
    .filter((p) => p.look <= best + PVI_ROWS)
    .reduce((chosen, p) => (p.curves < chosen.curves ? p : chosen));
  return { piece, best };
}

/** A dense square matrix's inverse by elimination with partial pivoting, null where it is singular. */
function inverse(a: readonly Float64Array[]): Float64Array[] | null {
  const n = a.length;
  const m = a.map((row) => Float64Array.from(row));
  const inv = Array.from({ length: n }, (_, i) => Float64Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)));
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r]![c]!) > Math.abs(m[p]![c]!)) p = r;
    if (!(Math.abs(m[p]![c]!) > 0)) return null;
    [m[c], m[p]] = [m[p]!, m[c]!];
    [inv[c], inv[p]] = [inv[p]!, inv[c]!];
    const pivot = m[c]![c]!;
    for (let k = 0; k < n; k++) {
      m[c]![k]! /= pivot;
      inv[c]![k]! /= pivot;
    }
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = m[r]![c]!;
      if (f === 0) continue;
      for (let k = 0; k < n; k++) {
        m[r]![k]! -= f * m[c]![k]!;
        inv[r]![k]! -= f * inv[c]![k]!;
      }
    }
  }
  return inv;
}

/**
 * The flattest road's solve's constants, each with its reason. A bound is met within `BOUND_TOLERANCE` of its unit (the
 * look's a row, a bend's the grade a crest's radius turns through in a cell): far below the half row the look is held
 * to and below what the file's grades, written to 1e-9, can show of a bend. The rounds end when every bound is met and
 * the flatness changes by at most `SETTLED` of itself in a round; a bound's penalty grows `GROWTH` times where a round
 * leaves its violation above a quarter of the round before's; after `ROUNDS` rounds a bound unmet stops the solve.
 * The penalties start at `LOOK_PENALTY` and `BEND_PENALTY` times the start's flatness (at least 1) over their units'
 * squares; the inner solves are the box minimiser's at `INNER`.
 */
const BOUND_TOLERANCE = 1e-4;
const SETTLED = 1e-6;
const GROWTH = 10;
const ROUNDS = 60;
const LOOK_PENALTY = 10;
const BEND_PENALTY = 1e-4;
const INNER = { iterations: 3000, evaluations: 6000, costTolerance: 1e-13, gradientTolerance: 1e-9, memory: 30 };

/** A piece's stretch on its measure: as `PieceFrames` gives it. */
export interface PieceShape {
  readonly a: number;
  readonly b: number;
  readonly repeats?: number;
  readonly closed?: boolean;
  readonly open?: boolean;
}

/** How fast a road's grade may change, a metre: falling over a crest, rising through a dip. */
export interface GradeRates {
  readonly fall: number;
  readonly rise: number;
}

/**
 * A piece's unknowns: its grades on its stretch's borders that are free, each within `GRADE_LIMIT`. Its own borders are
 * the measure's or, `repeats` given, its stretch's, laid that many times along the measure's, the road level past them.
 * Its grade is 0 at its ends and outside them; a lap's (`closed`) is free at its start and its end's the same; an open
 * piece's (its road ends with it) is free at its end and held past it. `toG` gives the measure's borders' grades,
 * `toX` a gradient by them as the unknowns', `fromG` the unknowns from the measure's grades, and `own` the piece's
 * stretch's grades.
 */
function unknowns(shape: PieceShape, edges: number) {
  const { a, b, repeats, closed = false, open = false } = shape;
  const borders = repeats ? b : edges;
  // The piece's own border of each unknown, and the own borders holding it.
  const first = closed ? a : a + 1;
  const n = (open ? b : b - 1) - first + 1;
  const ownOf = (g: Float64Array) => {
    const o = new Float64Array(borders + 1);
    for (let i = 0; i < n; i++) o[first + i] = g[i]!;
    if (closed) o[b] = o[a]!;
    if (open) for (let j = b + 1; j <= borders; j++) o[j] = o[b]!;
    return o;
  };
  const tile = (o: Float64Array) =>
    repeats
      ? Float64Array.from({ length: edges + 1 }, (_, e) =>
          e < repeats * b ? o[e % b]! : e === repeats * b ? o[b]! : 0,
        )
      : o;
  const tileTransposed = (v: Float64Array) => {
    if (!repeats) return v;
    const o = new Float64Array(b + 1);
    for (let e = 0; e <= Math.min(repeats * b, edges); e++) o[e < repeats * b ? e % b : b]! += v[e]!;
    return o;
  };
  const toG = (x: Float64Array) => tile(ownOf(x));
  const toX = (v: Float64Array) => {
    const o = tileTransposed(v);
    const x = new Float64Array(n);
    for (let i = 0; i < n; i++) x[i] = o[first + i]!;
    if (closed) x[0]! += o[b]!;
    if (open) for (let j = b + 1; j <= borders; j++) x[n - 1]! += o[j]!;
    return x;
  };
  const fromG = (g: Float64Array) =>
    Float64Array.from({ length: n }, (_, i) => Math.min(GRADE_LIMIT, Math.max(-GRADE_LIMIT, g[first + i]!)));
  const own = (g: Float64Array) => ownOf(fromG(g)).slice(a, b + 1);
  return { n, toG, toX, fromG, own };
}

/** ∫ g² along a stretch's grades `o`, linear in each cell `cell` long, and its gradient by them. */
function flatnessOf(o: Float64Array, cell: number) {
  let q = 0;
  const gradient = new Float64Array(o.length);
  for (let j = 0; j + 1 < o.length; j++) {
    const [u, v] = [o[j]!, o[j + 1]!];
    q += (cell / 3) * (u * u + u * v + v * v);
    gradient[j]! += (cell / 3) * (2 * u + v);
    gradient[j + 1]! += (cell / 3) * (u + 2 * v);
  }
  return { q, gradient };
}

/**
 * The bends' bounds on a stretch's grades, held by an augmented Lagrangian (Powell–Hestenes–Rockafellar): along each of
 * its cells the grade falls by at most `fall` and rises by at most `rise` times the cell's length. Its multipliers and
 * penalty are kept from round to round; `term` adds its value and gradient (by the stretch's grades), `update` gives
 * the worst violation in its unit and moves the multipliers.
 */
function bendBounds(rates: GradeRates, cells: number, cell: number, scale: number) {
  const unit = rates.fall * cell;
  const [fall, rise] = [rates.fall * cell, rates.rise * cell];
  const mu = new Float64Array(2 * cells);
  let rho = (BEND_PENALTY * scale) / (unit * unit);
  // The slack of bound k: the fall's on cell k / 2 (even k), the rise's (odd k).
  const slack = (o: Float64Array, k: number) => {
    const d = o[(k >> 1) + 1]! - o[k >> 1]!;
    return k & 1 ? rise - d : fall + d;
  };
  const term = (o: Float64Array, gradient: Float64Array) => {
    let q = 0;
    for (let k = 0; k < mu.length; k++) {
      const p = Math.max(0, mu[k]! - rho * slack(o, k));
      q += (p * p - mu[k]! ** 2) / (2 * rho);
      // d slack / d o: the fall's +1 at the cell's end, −1 at its start; the rise's the other way.
      const sign = k & 1 ? 1 : -1;
      gradient[(k >> 1) + 1]! += sign * p;
      gradient[k >> 1]! -= sign * p;
    }
    return q;
  };
  const update = (o: Float64Array) => {
    let worst = 0;
    for (let k = 0; k < mu.length; k++) {
      const s = slack(o, k);
      worst = Math.max(worst, -s / unit);
      mu[k] = Math.max(0, mu[k]! - rho * s);
    }
    return worst;
  };
  return { term, update, grow: () => (rho *= GROWTH) };
}

/** A solved piece by the flattest road's rule: its grades on the measure's borders, its look, and L*. */
export interface Flattest {
  readonly grades: Float64Array;
  readonly look: number;
  readonly best: number;
}

/**
 * The best look within the allowed roads (the solve's first stage): the measure's whole cost least within the box, the
 * piece's ends and, `rates` given, the bends' bounds, from level; its grades and its look.
 */
export function bestLook(measure: Measure, shape: PieceShape, rates?: GradeRates) {
  const u = unknowns(shape, measure.edges);
  const { a, b } = shape;
  const cell = measure.cell;
  const bends = rates
    ? bendBounds(rates, b - a, cell, Math.max(measure.cost(u.toG(new Float64Array(u.n))).cost, 1))
    : null;
  let x: Float64Array = new Float64Array(u.n);
  const inner = () =>
    minimiseInBox(
      (y) => {
        const g = u.toG(y);
        const { cost, gradient } = measure.cost(g);
        const ownGradient = new Float64Array(b - a + 1);
        const extra = bends ? bends.term(u.own(g), ownGradient) : 0;
        const all = u.toX(gradient);
        addOwn(all, ownGradient, u, shape, measure.edges);
        return { cost: cost + extra, gradient: all };
      },
      x,
      { ...INNER, lower: -GRADE_LIMIT, upper: GRADE_LIMIT },
    );
  x = inner();
  if (bends) {
    let last = Infinity;
    for (let round = 0; ; round++) {
      const violation = bends.update(u.own(u.toG(x)));
      if (violation <= BOUND_TOLERANCE) break;
      if (round + 1 >= ROUNDS)
        throw new Error(`The best look's bends stay ${violation} of their unit past their bounds`);
      if (violation > last / 4) bends.grow();
      last = violation;
      x = inner();
    }
  }
  const grades = u.toG(x);
  return { grades, look: measure.look(grades) };
}

/**
 * A gradient by the stretch's own grades added to one by the unknowns: each own border [a, b] maps to its unknown (a
 * lap's end to its start's, an open piece's end held past it adds nothing more within the stretch).
 */
function addOwn(
  x: Float64Array,
  ownGradient: Float64Array,
  u: ReturnType<typeof unknowns>,
  shape: PieceShape,
  edges: number,
) {
  const { a, b } = shape;
  const borders = shape.repeats ? b : edges;
  const o = new Float64Array(borders + 1);
  o.set(ownGradient, a);
  // The unknowns' share of the own borders: toX without the tiling.
  const first = shape.closed ? a : a + 1;
  for (let i = 0; i < u.n; i++) x[i]! += o[first + i]!;
  if (shape.closed) x[0]! += o[b]!;
}

/**
 * The flattest road within half a row of the best look (the solve's second stage): ∫ g² along the stretch least with
 * the look within `best` + `PVI_ROWS`, within the box, the piece's ends and, `rates` given, the bends' bounds, from
 * `start` (the measure's borders' grades). The look's bound is held by an augmented Lagrangian on its squares, their
 * rows' count held at the last round's road; each round solves the unknowns in the box, then moves the multipliers.
 */
export function flattestWithin(
  measure: Measure,
  shape: PieceShape,
  best: number,
  start: Float64Array,
  rates?: GradeRates,
): Float64Array {
  const u = unknowns(shape, measure.edges);
  const { a, b } = shape;
  const cell = measure.cell;
  const target = best + PVI_ROWS;
  let x: Float64Array = u.fromG(start);
  const scale = Math.max(flatnessOf(u.own(u.toG(x)), cell).q, 1);
  const bends = rates ? bendBounds(rates, b - a, cell, scale) : null;
  const count = (g: Float64Array) => measure.hillCost(g).cost / measure.look(g) ** 2;
  let rows = count(u.toG(x));
  let [mu, rho] = [0, LOOK_PENALTY * scale];
  let [lastLook, lastBends, lastQ] = [Infinity, Infinity, NaN];
  for (let round = 0; round < ROUNDS; round++) {
    const bound = target * target * rows;
    x = minimiseInBox(
      (y) => {
        const g = u.toG(y);
        const o = u.own(g);
        const { q, gradient: ownGradient } = flatnessOf(o, cell);
        const extra = bends ? bends.term(o, ownGradient) : 0;
        const { cost, gradient } = measure.hillCost(g);
        const c = (bound - cost) / bound;
        const p = Math.max(0, mu - rho * c);
        const all = u.toX(Float64Array.from(gradient, (v) => (p * v) / bound));
        addOwn(all, ownGradient, u, shape, measure.edges);
        return { cost: q + (p * p - mu * mu) / (2 * rho) + extra, gradient: all };
      },
      x,
      { ...INNER, lower: -GRADE_LIMIT, upper: GRADE_LIMIT },
    );
    const g = u.toG(x);
    const look = measure.look(g);
    mu = Math.max(0, mu - (rho * (bound - measure.hillCost(g).cost)) / bound);
    const bendViolation = bends ? bends.update(u.own(g)) : 0;
    const lookViolation = Math.max(0, look - target);
    const q = flatnessOf(u.own(g), cell).q;
    rows = count(g);
    if (lookViolation <= BOUND_TOLERANCE && bendViolation <= BOUND_TOLERANCE && Math.abs(q - lastQ) <= SETTLED * q)
      return g;
    if (lookViolation > BOUND_TOLERANCE && lookViolation > lastLook / 4) rho *= GROWTH;
    if (bends && bendViolation > BOUND_TOLERANCE && bendViolation > lastBends / 4) bends.grow();
    [lastLook, lastBends, lastQ] = [lookViolation, bendViolation, q];
  }
  throw new Error(`The flattest road's bounds are not met within ${ROUNDS} rounds`);
}
