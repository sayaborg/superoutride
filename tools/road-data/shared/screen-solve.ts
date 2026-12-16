/**
 * The screens' rule's solve ([Original road data](../../../docs/original-road-data.md#profile-from-the-originals-screen),
 * Rule): a piece is the flattest road this game allows within its width of the best look (L*), L* and the road each
 * solved by rounds of an augmented Lagrangian over the box minimiser (`minimiseInBox`). */
import { minimiseInBox, type BoxOptions, type CostWithGradient } from './box-minimiser.js';
import { LOOK_PLACES, SAME_GRADE, SAME_HEIGHT } from './shared-constants.js';
import { heightsOf, type Measure } from './screen-measure.js';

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

/**
 * The flattest road's solve's constants, each with its reason. A bound is met within `BOUND_TOLERANCE` of its unit (the
 * look's a row, a bend's the grade a crest's radius turns through in a cell): far below the half row the look is held
 * to. The bends' bounds are held `BEND_MARGIN` of that unit inside the radii, so that a road settled within the
 * tolerance, its grades written to 1e-9, keeps the radii, and the vertical curves' rule leaves it as it is. A stage
 * settles as `settled` has it; a bound's penalty grows `GROWTH` times where a round leaves its violation above a quarter
 * of the round before's; a stage unsettled after `ROUNDS` rounds is not solved.
 * The penalties start at `LOOK_PENALTY` and `BEND_PENALTY` times the start's flatness (at least 1) over their units'
 * squares; the inner solves are the box minimiser's at `INNER`, its iterations and evaluations `INNER_LEAST`'s, or
 * `INNER_PER_CELL`'s times the piece's cells where more, one at its limit leaving its stage not solved.
 */
const BOUND_TOLERANCE = 1e-4;
const BEND_MARGIN = 2 * BOUND_TOLERANCE;
const GROWTH = 10;
const ROUNDS = 60;
const LOOK_PENALTY = 10;
const BEND_PENALTY = 1e-4;
const INNER = { costTolerance: 1e-13, gradientTolerance: 1e-9, memory: 30 };
/**
 * An inner solve's least limits and its limits a cell of its piece, past `INNER_CELLS` cells: its unknowns are a grade a
 * cell, and the iterations a solve takes grow with them. Its 3,000 iterations and 6,000 evaluations before held every
 * piece of OUTRUN, TURBO OUTRUN, ENDURO RACER and FINAL LAP 2, the most a piece took a cell 27.5 iterations and 59.9
 * evaluations (OUTRUN's table 103, 1,402 and 3,057 over 51 cells): so they held a piece of 100 cells at least. A piece
 * of 100 cells or fewer keeps them, a longer one's grow by them over 100 a cell (K, 2026-12-05): a limit is a safety
 * net, not what settles an answer, so it is not cut to a short piece's need.
 */
const INNER_LEAST = { iterations: 3000, evaluations: 6000 };
const INNER_CELLS = 100;
const INNER_PER_CELL = {
  iterations: INNER_LEAST.iterations / INNER_CELLS,
  evaluations: INNER_LEAST.evaluations / INNER_CELLS,
};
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

/**
 * The box minimiser's point from `x` at `INNER` over a piece of `cells` cells, or, at its limit, `UnsettledSolve` with
 * what `left` gives of it.
 */
function inner(
  cost: CostWithGradient,
  x: Float64Array,
  cells: number,
  bounds: Pick<BoxOptions, 'lower' | 'upper'>,
  progress: BoxOptions['progress'],
  stage: string,
  round: number,
  left: (x: Float64Array) => Record<string, number>,
): Float64Array {
  const limits = {
    iterations: Math.max(INNER_LEAST.iterations, Math.ceil(INNER_PER_CELL.iterations * cells)),
    evaluations: Math.max(INNER_LEAST.evaluations, Math.ceil(INNER_PER_CELL.evaluations * cells)),
  };
  const result = minimiseInBox(cost, x, {
    ...INNER,
    ...limits,
    ...bounds,
    ...(progress && { progress }),
  });
  if (!result.limited) return result.x;
  const at = left(result.x);
  throw new UnsettledSolve(
    `${stage}'s round ${round} reached the inner solve's limit (${limits.iterations} iterations, ` +
      `${limits.evaluations} evaluations): ${Object.entries(at)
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
  /**
   * The long climbs the piece lies on, one at each place it runs, each its grade at each of the piece's own borders
   * (`a` to `b`): the piece's grade and each climb's together within its limit. None where it lies on none.
   */
  readonly beneath?: readonly (readonly number[])[];
}

/** How fast a road's grade may change, a metre: falling over a crest, rising through a dip. */
export interface GradeRates {
  readonly fall: number;
  readonly rise: number;
}

/**
 * The roads a piece may take: its grade within ±`limit` with the climbs beneath it and, `rates` given, bending no faster
 * than them.
 */
export interface AllowedRoads {
  readonly limit: number;
  readonly rates?: GradeRates;
}

/**
 * A piece's unknowns: its grades on its stretch's borders that are free, each within `limit` with the climb
 * beneath it (`lower`, `upper`). Its own borders are
 * the measure's or, `repeats` given, its stretch's, laid that many times along the measure's, the road level past them.
 * Its grade is 0 at its ends and outside them; a lap's (`closed`) is free at its start and its end's the same. `toG` gives the measure's borders' grades,
 * `toX` a gradient by them as the unknowns', `fromG` the unknowns from the measure's grades, and `own` the piece's
 * stretch's grades.
 */
function unknowns(shape: PieceShape, edges: number, limit: number) {
  const { a, b, repeats, closed = false, beneath } = shape;
  const borders = repeats ? b : edges;
  // The piece's own border of each unknown, and the own borders holding it.
  const first = closed ? a : a + 1;
  const n = b - first;
  const climbs = beneath ?? [[]];
  const under = (i: number) => climbs.map((c) => c[first + i - a] ?? 0);
  const lower = Float64Array.from({ length: n }, (_, i) => Math.max(...under(i).map((c) => -limit - c)));
  const upper = Float64Array.from({ length: n }, (_, i) => Math.min(...under(i).map((c) => limit - c)));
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
    Float64Array.from({ length: n }, (_, i) => Math.min(upper[i]!, Math.max(lower[i]!, g[first + i]!)));
  const own = (g: Float64Array) => ownOf(fromG(g)).slice(a, b + 1);
  return { n, toG, toX, fromG, own, bounds: { lower, upper } };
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

/**
 * The best look within the allowed roads (`allowed`) from `start` (level where none): the measure's whole cost least
 * within the box, the piece's ends and, its rates given, the bends' bounds; its grades and its look.
 */
export function bestLook(
  measure: Measure,
  shape: PieceShape,
  allowed: AllowedRoads,
  start?: Float64Array,
  trace?: StageTrace,
) {
  const { rates } = allowed;
  const u = unknowns(shape, measure.edges, allowed.limit);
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
      shape.b - shape.a,
      u.bounds,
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
 * The flattest road within `width` rows of the best look (the solve's second stage): ∫ g² along the stretch least with
 * the look within `best` + `width`, within the allowed roads (`allowed`): the box, the piece's ends and, its rates
 * given, the bends' bounds, from
 * `start` (the measure's borders' grades). The look's bound is held by an augmented Lagrangian on how far the look's
 * squares pass the bound's, row by row (`lookAbove`), in the start's squares at the bound; each round solves the
 * unknowns in the box, then moves the multipliers.
 */
export function flattestWithin(
  measure: Measure,
  shape: PieceShape,
  best: number,
  width: number,
  start: Float64Array,
  allowed: AllowedRoads,
  trace?: StageTrace,
): Float64Array {
  const { rates } = allowed;
  const u = unknowns(shape, measure.edges, allowed.limit);
  const { a, b } = shape;
  const cell = measure.cell;
  const target = best + width;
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
      b - a,
      u.bounds,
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
 * The rule's piece on its measure: L* and the flattest road from level within `width` rows of it (its original's). L* is the least of the
 * best looks from three starts, level, the best look's road without the vertical radii (where there are) and the
 * flattest road (the best look has more than one valley, and a start nearer the answer can find a lower one): where the
 * flattest road's best look rounds below L*, it is L*, and the flattest road is solved again within `width` of it,
 * until its best look does not. Each start's best look is kept (`looks`), and
 * the best look's road (`road`) for a second start. A stage that does not settle leaves `UnsettledSolve` naming it.
 */
export function flattestRoad(
  measure: Measure,
  shape: PieceShape,
  width: number,
  allowed: AllowedRoads,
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
  let chosen = named('the best look from level', () => bestLook(measure, shape, allowed, level, trace?.('best')));
  looks['level'] = chosen.look;
  if (allowed.rates) {
    const free = named('the best look without vertical radii', () =>
      bestLook(measure, shape, { limit: allowed.limit }, level, trace?.('best without radii')),
    );
    looks['without vertical radii (unbounded)'] = free.look;
    const fromFree = named('the best look from the road without vertical radii', () =>
      bestLook(measure, shape, allowed, free.grades, trace?.('best from without radii')),
    );
    looks['road without vertical radii'] = fromFree.look;
    if (fromFree.look < chosen.look) chosen = fromFree;
  }
  let best = round(chosen.look, LOOK_PLACES);
  for (let k = 1; ; k++) {
    const grades = named(`the flattest road from level within L* ${best}`, () =>
      flattestWithin(measure, shape, best, width, level, allowed, trace?.(`level within ${best}`)),
    );
    const again = named(`the best look from the flattest road within L* ${best}`, () =>
      bestLook(measure, shape, allowed, grades, trace?.(`best from the flattest within ${best}`)),
    );
    looks[`flattest road ${k}`] = again.look;
    if (round(again.look, LOOK_PLACES) >= best) return { best, road: chosen.grades, grades, looks };
    [chosen, best] = [again, round(again.look, LOOK_PLACES)];
  }
}
