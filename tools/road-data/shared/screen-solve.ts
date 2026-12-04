/**
 * The grades' rule's solve ([Original road data](../../../docs/original-road-data.md#profile-from-the-originals-screen),
 * Solve and PVIs): a piece's grades on its cells' borders, free within `GRADE_LIMIT` over its stretch and 0 at its ends,
 * solved from level by the box minimiser (`minimiseInBox`); then its vertical curves taken away one move at a time to
 * one, solved again after each; the piece the fewest within half a row of the best look.
 */
import { minimiseInBox, type BoxOptions, type CostWithGradient } from './box-minimiser.js';
import { GRADE_LIMIT, PVI_ROWS, LOOK_PLACES, SAME_GRADE, SAME_HEIGHT } from './shared-constants.js';
import { heightsOf, type Measure } from './screen-measure.js';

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
 * the groups holding the first and last borders are 0, or, `closed` (a lap), one group and free; the rest are the
 * unknowns, `columns` of them. `roots` names each knot's group, `column` each free group's unknown, and `map` gives every
 * border's grade from the unknowns (`entries`, its entries that are not 0).
 */
function structure(elements: readonly Element[], borders: number, closed = false) {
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
  const fixed = new Set(closed ? [] : [roots[0]!, roots.at(-1)!]);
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
  ).x;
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
 * `closed` (a lap, repeated from its start), its grade at its start free and its end's the same.
 */
export function solvePiece(measure: Measure, a: number, b: number, repeats?: number, closed = false): Solved[] {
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
  let s = structure(elements, borders, closed);
  let v = solveUnknowns(measure, new Float64Array(s.columns), s.entries, tile, tileTransposed, FIRST_ITERATIONS);
  const way: Solved[] = [];
  for (;;) {
    const grades = times(s.entries, v);
    const curves = elements.filter((e) => e.curve).length;
    way.push({ curves, look: rounded(measure.look(tile(grades))), grades, elements });
    if (curves <= 1) return way;
    elements = reduceOne(measure, elements, v, s, tile);
    s = structure(elements, borders, closed);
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
 * to. The bends' bounds are held `BEND_MARGIN` of that unit inside the radii, so that a road settled within the
 * tolerance, its grades written to 1e-9, keeps the radii, and the vertical curves' rule leaves it as it is. A stage
 * settles as `settled` has it; a bound's penalty grows `GROWTH` times where a round leaves its violation above a quarter
 * of the round before's; a stage unsettled after `ROUNDS` rounds is not solved.
 * The penalties start at `LOOK_PENALTY` and `BEND_PENALTY` times the start's flatness (at least 1) over their units'
 * squares; the inner solves are the box minimiser's at `INNER`, one at its limit leaving its stage not solved.
 */
const BOUND_TOLERANCE = 1e-4;
const BEND_MARGIN = 2 * BOUND_TOLERANCE;
const GROWTH = 10;
const ROUNDS = 60;
const LOOK_PENALTY = 10;
const BEND_PENALTY = 1e-4;
const INNER = { iterations: 3000, evaluations: 6000, costTolerance: 1e-13, gradientTolerance: 1e-9, memory: 30 };
/** A traced solve's line every this many inner iterations, besides each round's end. */
const TRACE_EVERY = 100;

/**
 * A stage of a solve as it leaves it, to watch it and to continue it: a line at each round's end and every
 * `TRACE_EVERY` inner iterations; its state at each round's end (`save`), from which it continues as it would have
 * gone on (`load`), as each round's inner solve starts afresh from its point.
 */
export interface StageTrace {
  readonly line: (entry: Readonly<Record<string, number>>) => void;
  readonly load: () => RoundState | undefined;
  readonly save: (state: RoundState) => void;
}

/**
 * A stage's state at a round's start: its round, its unknowns, its own values (multipliers, penalties, what the last
 * round left; none for an infinite or undefined one) and its bends' multipliers and penalty.
 */
export interface RoundState {
  readonly round: number;
  readonly x: readonly number[];
  readonly values: Readonly<Record<string, number | null>>;
  readonly bends?: { readonly mu: readonly number[]; readonly rho: number };
}

/** A value as a state keeps it, and back: an infinite or undefined one as none. */
const kept = (v: number) => (Number.isFinite(v) ? v : null);
const unkept = (v: number | null | undefined, none: number) => (typeof v === 'number' ? v : none);

/** How far apart two stretches' roads lie: the most their grades, and their heights along the stretch, differ. */
export function apart(o: Float64Array, p: Float64Array, cell: number): { grade: number; height: number } {
  const [h, k] = [heightsOf(o, cell), heightsOf(p, cell)];
  let [grade, height] = [0, 0];
  for (let j = 0; j < o.length; j++) {
    grade = Math.max(grade, Math.abs(o[j]! - p[j]!));
    height = Math.max(height, Math.abs(h[j]! - k[j]!));
  }
  return { grade, height };
}

/** Whether two stretches' roads are one: their grades within `SAME_GRADE`, their heights within `SAME_HEIGHT`. */
export function sameRoad(o: Float64Array, p: Float64Array, cell: number): boolean {
  const { grade, height } = apart(o, p, cell);
  return grade <= SAME_GRADE && height <= SAME_HEIGHT;
}

/**
 * Whether a stage of the solve has settled in a round, from `before` to `after` (measure's grades) with its bounds'
 * worst violation `violation`: every bound met within `BOUND_TOLERANCE`, its stretch's road the round's start's
 * (`sameRoad`) and its look within half the last place L* is written to (`LOOK_PLACES`) of the start's.
 */
function settled(
  measure: Measure,
  own: (g: Float64Array) => Float64Array,
  before: Float64Array,
  after: Float64Array,
  violation: number,
) {
  return (
    violation <= BOUND_TOLERANCE &&
    sameRoad(own(before), own(after), measure.cell) &&
    Math.abs(measure.look(after) - measure.look(before)) < 0.5 * 10 ** -LOOK_PLACES
  );
}

/** A stage of the solve that did not settle, and what it left: not solved, its road not to be taken. */
export class UnsettledSolve extends Error {
  constructor(
    message: string,
    readonly left: Readonly<Record<string, number>>,
  ) {
    super(message);
  }
}

/** The box minimiser's point from `x` at `INNER`, or, at its limit, `UnsettledSolve` with what `left` gives of it. */
function inner(
  cost: CostWithGradient,
  x: Float64Array,
  progress: BoxOptions['progress'],
  stage: string,
  round: number,
  left: (x: Float64Array) => Record<string, number>,
): Float64Array {
  const result = minimiseInBox(cost, x, {
    ...INNER,
    lower: -GRADE_LIMIT,
    upper: GRADE_LIMIT,
    ...(progress && { progress }),
  });
  if (!result.limited) return result.x;
  const at = left(result.x);
  throw new UnsettledSolve(
    `${stage}'s round ${round} reached the inner solve's limit (${INNER.iterations} iterations, ` +
      `${INNER.evaluations} evaluations): ${Object.entries(at)
        .map(([k, v]) => `${k} ${v}`)
        .join(', ')}`,
    { round, ...at },
  );
}

/** A piece's stretch on its measure: as `PieceFrames` gives it. */
export interface PieceShape {
  readonly a: number;
  readonly b: number;
  readonly repeats?: number;
  readonly closed?: boolean;
}

/** How fast a road's grade may change, a metre: falling over a crest, rising through a dip. */
export interface GradeRates {
  readonly fall: number;
  readonly rise: number;
}

/**
 * A piece's unknowns: its grades on its stretch's borders that are free, each within `GRADE_LIMIT`. Its own borders are
 * the measure's or, `repeats` given, its stretch's, laid that many times along the measure's, the road level past them.
 * Its grade is 0 at its ends and outside them; a lap's (`closed`) is free at its start and its end's the same. `toG` gives the measure's borders' grades,
 * `toX` a gradient by them as the unknowns', `fromG` the unknowns from the measure's grades, and `own` the piece's
 * stretch's grades.
 */
function unknowns(shape: PieceShape, edges: number) {
  const { a, b, repeats, closed = false } = shape;
  const borders = repeats ? b : edges;
  // The piece's own border of each unknown, and the own borders holding it.
  const first = closed ? a : a + 1;
  const n = b - first;
  const ownOf = (g: Float64Array) => {
    const o = new Float64Array(borders + 1);
    for (let i = 0; i < n; i++) o[first + i] = g[i]!;
    if (closed) o[b] = o[a]!;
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
    return x;
  };
  const fromG = (g: Float64Array) =>
    Float64Array.from({ length: n }, (_, i) => Math.min(GRADE_LIMIT, Math.max(-GRADE_LIMIT, g[first + i]!)));
  const own = (g: Float64Array) => ownOf(fromG(g)).slice(a, b + 1);
  return { n, toG, toX, fromG, own };
}

/** ∫ g² along a stretch's grades `o`, linear in each cell `cell` long, and its gradient by them. */
export function flatnessOf(o: Float64Array, cell: number) {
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
 * its cells the grade falls by at most `fall` and rises by at most `rise` times the cell's length, less `BEND_MARGIN` of
 * the unit. Its multipliers and penalty are kept from round to round; `term` adds its value and gradient (by the
 * stretch's grades), `update` gives the worst violation in its unit and moves the multipliers.
 */
function bendBounds(rates: GradeRates, cells: number, cell: number, scale: number) {
  const unit = rates.fall * cell;
  const [fall, rise] = [rates.fall * cell - BEND_MARGIN * unit, rates.rise * cell - BEND_MARGIN * unit];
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
  /** The worst violation in its unit, the multipliers kept. */
  const violation = (o: Float64Array) => {
    let worst = 0;
    for (let k = 0; k < mu.length; k++) worst = Math.max(worst, -slack(o, k) / unit);
    return worst;
  };
  const state = () => ({ mu: Array.from(mu), rho });
  const restore = (s: { readonly mu: readonly number[]; readonly rho: number }) => {
    mu.set(s.mu);
    rho = s.rho;
  };
  return { term, update, violation, state, restore, grow: () => (rho *= GROWTH) };
}

/** A solved piece by the flattest road's rule: its grades on the measure's borders, its look, and L*. */
export interface Flattest {
  readonly grades: Float64Array;
  readonly look: number;
  readonly best: number;
}

/**
 * The best look within the allowed roads from `start` (level where none): the measure's whole cost least within the
 * box, the piece's ends and, `rates` given, the bends' bounds; its grades and its look.
 */
export function bestLook(
  measure: Measure,
  shape: PieceShape,
  rates?: GradeRates,
  start?: Float64Array,
  trace?: StageTrace,
) {
  const u = unknowns(shape, measure.edges);
  const { a, b } = shape;
  const cell = measure.cell;
  const bends = rates
    ? bendBounds(rates, b - a, cell, Math.max(measure.cost(u.toG(new Float64Array(u.n))).cost, 1))
    : null;
  const cost: CostWithGradient = (y) => {
    const g = u.toG(y);
    const { cost, gradient } = measure.cost(g);
    const ownGradient = new Float64Array(b - a + 1);
    const extra = bends ? bends.term(u.own(g), ownGradient) : 0;
    const all = u.toX(gradient);
    addOwn(all, ownGradient, u, shape, measure.edges);
    return { cost: cost + extra, gradient: all };
  };
  // What a road leaves, as a trace's line and an unsettled solve have it.
  const left = (y: Float64Array) => {
    const g = u.toG(y);
    return {
      look: measure.look(g),
      bendViolation: bends ? bends.violation(u.own(g)) : 0,
      q: flatnessOf(u.own(g), cell).q,
    };
  };
  let [x, first, last]: [Float64Array, number, number] = [start ? u.fromG(start) : new Float64Array(u.n), 0, Infinity];
  const saved = trace?.load();
  if (saved) {
    [x, first, last] = [Float64Array.from(saved.x), saved.round, unkept(saved.values.last, Infinity)];
    if (bends && saved.bends) bends.restore(saved.bends);
  }
  for (let round = first; round < ROUNDS; round++) {
    const before = u.toG(x);
    x = inner(
      cost,
      x,
      trace && { every: TRACE_EVERY, call: (y) => trace.line({ round, ...left(y) }) },
      'The best look',
      round,
      left,
    );
    const g = u.toG(x);
    const violation = bends ? bends.update(u.own(g)) : 0;
    trace?.line({ round, end: 1, ...left(x), bendViolation: violation });
    if (settled(measure, u.own, before, g, violation)) return { grades: g, look: measure.look(g) };
    if (bends && violation > BOUND_TOLERANCE && violation > last / 4) bends.grow();
    last = violation;
    trace?.save({
      round: round + 1,
      x: Array.from(x),
      values: { last: kept(last) },
      ...(bends && { bends: bends.state() }),
    });
  }
  throw new UnsettledSolve(`The best look has not settled within ${ROUNDS} rounds`, { round: ROUNDS, ...left(x) });
}

/**
 * A gradient by the stretch's own grades added to one by the unknowns: each own border [a, b] maps to its unknown (a
 * lap's end to its start's).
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
 * `start` (the measure's borders' grades). The look's bound is held by an augmented Lagrangian on how far the look's
 * squares pass the bound's, row by row (`lookAbove`), in the start's squares at the bound; each round solves the
 * unknowns in the box, then moves the multipliers.
 */
export function flattestWithin(
  measure: Measure,
  shape: PieceShape,
  best: number,
  start: Float64Array,
  rates?: GradeRates,
  trace?: StageTrace,
): Float64Array {
  const u = unknowns(shape, measure.edges);
  const { a, b } = shape;
  const cell = measure.cell;
  const target = best + PVI_ROWS;
  let x: Float64Array = u.fromG(start);
  const scale = Math.max(flatnessOf(u.own(u.toG(x)), cell).q, 1);
  const bends = rates ? bendBounds(rates, b - a, cell, scale) : null;
  // The look's bound's unit: the start's squares, were each of its rows at the bound.
  const g0 = u.toG(x);
  const unit = (target * target * measure.lookAbove(g0, 0).cost) / measure.look(g0) ** 2;
  let [mu, rho] = [0, LOOK_PENALTY * scale];
  let [lastLook, lastBends] = [Infinity, Infinity];
  let first = 0;
  const saved = trace?.load();
  if (saved) {
    const v = saved.values;
    [first, x, mu, rho] = [saved.round, Float64Array.from(saved.x), v.mu!, v.rho!];
    [lastLook, lastBends] = [unkept(v.lastLook, Infinity), unkept(v.lastBends, Infinity)];
    if (bends && saved.bends) bends.restore(saved.bends);
  }
  // What a road leaves, as a trace's line and an unsettled solve have it: the look's and the bends' violations and ∫ g².
  const left = (y: Float64Array) => {
    const g = u.toG(y);
    const look = measure.look(g);
    return {
      look,
      lookViolation: Math.max(0, look - target),
      bendViolation: bends ? bends.violation(u.own(g)) : 0,
      q: flatnessOf(u.own(g), cell).q,
    };
  };
  for (let round = first; round < ROUNDS; round++) {
    const before = u.toG(x);
    x = inner(
      (y) => {
        const g = u.toG(y);
        const o = u.own(g);
        const { q, gradient: ownGradient } = flatnessOf(o, cell);
        const extra = bends ? bends.term(o, ownGradient) : 0;
        const { cost, gradient } = measure.lookAbove(g, target);
        const p = Math.max(0, mu + (rho * cost) / unit);
        const all = u.toX(Float64Array.from(gradient, (v) => (p * v) / unit));
        addOwn(all, ownGradient, u, shape, measure.edges);
        return { cost: q + (p * p - mu * mu) / (2 * rho) + extra, gradient: all };
      },
      x,
      trace && { every: TRACE_EVERY, call: (y) => trace.line({ round, ...left(y) }) },
      'The flattest road',
      round,
      left,
    );
    const g = u.toG(x);
    const look = measure.look(g);
    mu = Math.max(0, mu + (rho * measure.lookAbove(g, target).cost) / unit);
    const bendViolation = bends ? bends.update(u.own(g)) : 0;
    const lookViolation = Math.max(0, look - target);
    trace?.line({ round, end: 1, look, lookViolation, bendViolation, q: flatnessOf(u.own(g), cell).q });
    if (settled(measure, u.own, before, g, Math.max(lookViolation, bendViolation))) return g;
    if (lookViolation > BOUND_TOLERANCE && lookViolation > lastLook / 4) rho *= GROWTH;
    if (bends && bendViolation > BOUND_TOLERANCE && bendViolation > lastBends / 4) bends.grow();
    [lastLook, lastBends] = [lookViolation, bendViolation];
    trace?.save({
      round: round + 1,
      x: Array.from(x),
      values: { mu, rho, lastLook: kept(lastLook), lastBends: kept(lastBends) },
      ...(bends && { bends: bends.state() }),
    });
  }
  throw new UnsettledSolve(`The flattest road has not settled within ${ROUNDS} rounds`, { round: ROUNDS, ...left(x) });
}

/**
 * The rule's piece on its measure: L* and the flattest road from level within half a row of it. L* is the least of the
 * best looks from three starts, level, the best look's road without the vertical radii (where there are) and the
 * flattest road (the best look has more than one valley, and a start nearer the answer can find a lower one): where the
 * flattest road's best look rounds below L*, it is L*, and the flattest road is solved again within half a row of it,
 * until its best look does not. Each start's best look is kept (`looks`), and
 * the best look's road (`road`) for a second start. A stage that does not settle leaves `UnsettledSolve` naming it.
 */
export function flattestRoad(
  measure: Measure,
  shape: PieceShape,
  rates?: GradeRates,
  trace?: (stage: string) => StageTrace,
): {
  readonly best: number;
  readonly road: Float64Array;
  readonly grades: Float64Array;
  readonly looks: Readonly<Record<string, number>>;
} {
  const named = <T>(stage: string, solve: () => T): T => {
    try {
      return solve();
    } catch (error) {
      if (error instanceof UnsettledSolve) throw new UnsettledSolve(`${stage}: ${error.message}`, error.left);
      throw error;
    }
  };
  const level = new Float64Array(measure.edges + 1);
  const looks: Record<string, number> = {};
  let chosen = named('the best look from level', () => bestLook(measure, shape, rates, level, trace?.('best')));
  looks['level'] = chosen.look;
  if (rates) {
    const free = named('the best look without vertical radii', () =>
      bestLook(measure, shape, undefined, level, trace?.('best without radii')),
    );
    looks['without vertical radii (unbounded)'] = free.look;
    const fromFree = named('the best look from the road without vertical radii', () =>
      bestLook(measure, shape, rates, free.grades, trace?.('best from without radii')),
    );
    looks['road without vertical radii'] = fromFree.look;
    if (fromFree.look < chosen.look) chosen = fromFree;
  }
  let best = round(chosen.look, LOOK_PLACES);
  for (let k = 1; ; k++) {
    const grades = named(`the flattest road from level within L* ${best}`, () =>
      flattestWithin(measure, shape, best, level, rates, trace?.(`level within ${best}`)),
    );
    const again = named(`the best look from the flattest road within L* ${best}`, () =>
      bestLook(measure, shape, rates, grades, trace?.(`best from the flattest within ${best}`)),
    );
    looks[`flattest road ${k}`] = again.look;
    if (round(again.look, LOOK_PLACES) >= best) return { best, road: chosen.grades, grades, looks };
    [chosen, best] = [again, round(again.look, LOOK_PLACES)];
  }
}
