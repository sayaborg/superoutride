/**
 * A heading table's plan ([Plan from a heading table](../../../docs/original-road-data.md#plan-from-a-heading-table)):
 * its runs, each the headings one line holds within `RUN_UNITS` of the table's unit, as arcs at their lines' rates,
 * and turns between them over the positions between them.
 */
import { contractUnmet } from './conversion-errors.js';
import { RUN_UNITS } from './shared-constants.js';

/**
 * A run of a table: its entries `from` to `to` and its line, its minimax one, in the table's own numbers: `rise` over
 * `run` its slope, a hull edge's differences, and `middle` its value at `from`'s position times `run`.
 */
export interface TableRun {
  readonly from: number;
  readonly to: number;
  readonly rise: number;
  readonly run: number;
  readonly middle: number;
}

/**
 * A run's line's value `x` positions past its first, in the table's own numbers: one division, so that lines meeting
 * exactly in those numbers give one value.
 */
export const runValue = (r: TableRun, x: number) => (r.middle + r.rise * x) / r.run;

/**
 * The rounding of a table's own numbers `own` and of the lines through them, 10⁻¹² of the largest (a double holds
 * about 16 digits, a line's value a few roundings of them): two values of a line closer than it are one, so that no turn
 * or change of grade of rounding's size is laid, however a unit scales the table.
 */
export const tableRounding = (own: readonly number[]) => 1e-12 * Math.max(1, ...own.map(Math.abs));

/** A plan element over positions `[from, to]`: a straight, or an arc turning `turn` radians (left positive). */
export interface PlanElement {
  readonly from: number;
  readonly to: number;
  readonly turn: number;
}

const TURN = 2 * Math.PI;

/** A path's headings, radians counterclockwise in its vectors' (x, y), each its vector's, unwrapped. */
export function pathHeadings(path: { readonly x: readonly number[]; readonly y: readonly number[] }): number[] {
  const out: number[] = [];
  path.x.forEach((x, i) => {
    const a = Math.atan2(path.y[i]!, x);
    out.push(i === 0 ? a : out[i - 1]! + ((((a - out[i - 1]!) % TURN) + 1.5 * TURN) % TURN) - TURN / 2);
  });
  return out;
}

type Point = readonly [number, number];
const cross = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/**
 * Points in increasing x as their lower and upper hulls, and their minimax line: the slope, among the hulls' edges',
 * at which the points' vertical spread is least, and the line through the middle of that spread. A point alone has the
 * level line through it.
 */
class Hull {
  private constructor(
    private readonly lower: readonly Point[],
    private readonly upper: readonly Point[],
  ) {}

  static of(point: Point) {
    return new Hull([point], [point]);
  }

  with(point: Point): Hull {
    const add = (chain: readonly Point[], sign: number) => {
      const out = [...chain];
      while (out.length >= 2 && sign * cross(out.at(-2)!, out.at(-1)!, point) <= 0) out.pop();
      out.push(point);
      return out;
    };
    return new Hull(add(this.lower, 1), add(this.upper, -1));
  }

  /**
   * The points' vertical spread about the line of slope `rise` over `run` (a hull edge's own differences), times `run`,
   * and that line's middle value at x = 0 times `run`: in the points' own numbers, exact where they are integers.
   */
  private spread(rise: number, run: number) {
    const high = Math.max(...this.upper.map(([x, y]) => y * run - rise * x));
    const low = Math.min(...this.lower.map(([x, y]) => y * run - rise * x));
    return { scaled: high - low, middle: (high + low) / 2 };
  }

  /**
   * Whether some line holds every point within `reach` of it: the least spread at most twice `reach`, compared on the
   * points' own numbers.
   */
  holds(reach: number): boolean {
    return this.slopes().some(([rise, run]) => this.spread(rise, run).scaled <= 2 * reach * run);
  }

  /** The hulls' edges' slopes as their differences, a level one's run 1; a point alone's the level slope. */
  private slopes(): (readonly [number, number])[] {
    const edges = [this.lower, this.upper].flatMap((chain) =>
      chain.slice(1).map((p, i) => [p[1] - chain[i]![1], p[1] === chain[i]![1] ? 1 : p[0] - chain[i]![0]] as const),
    );
    return edges.length ? edges : [[0, 1]];
  }

  /** The minimax line: its slope's differences and its middle value at x = 0 times its run. */
  line(): { rise: number; run: number; middle: number } {
    let best: { rise: number; run: number; scaled: number; middle: number } | null = null;
    for (const [rise, run] of this.slopes()) {
      const s = this.spread(rise, run);
      if (!best || s.scaled * best.run < best.scaled * run) best = { rise, run, ...s };
    }
    return { rise: best!.rise, run: best!.run, middle: best!.middle };
  }
}

/** A heading table: its headings (radians), each at its position, the positions increasing. */
export interface HeadingTable {
  readonly positions: readonly number[];
  readonly headings: readonly number[];
}

/** Headings one a position from position 0. */
export const evenly = (headings: readonly number[]): HeadingTable => ({
  positions: headings.map((_, i) => i),
  headings,
});

/**
 * A table's runs in its order, from its own numbers `own` at `positions` (its values over its unit): a run takes the
 * next value while some line holds every value of it within `RUN_UNITS` of them, and ends at the first it cannot take;
 * its line is its minimax one. The test is made on the table's own numbers, each line's slope its hull edge's
 * differences, so that it is exact where they are integers (a power of two's unit scales them exactly).
 */
export function tableRuns(positions: readonly number[], own: readonly number[]): TableRun[] {
  const runs: TableRun[] = [];
  for (let from = 0; from < own.length;) {
    let hull = Hull.of([0, own[from]!]);
    let to = from;
    while (to + 1 < own.length) {
      const next = hull.with([positions[to + 1]! - positions[from]!, own[to + 1]!]);
      if (!next.holds(RUN_UNITS)) break;
      hull = next;
      to++;
    }
    runs.push({ from, to, ...hull.line() });
    from = to + 1;
  }
  return runs;
}

/** A turn between runs: over the table's entries `[a, b]`, from run `left`'s line at `a` to run `right`'s at `b`. */
interface Join {
  readonly a: number;
  readonly b: number;
  readonly left: number;
  readonly right: number;
}

/**
 * A table's plan, its positions `metres` apart, its elements turning at radii no less than `least(from, to, side)`, the
 * least the course format lets the lanes on a curve's inside `side` keep over positions `[from, to]`
 * (`leastLaneRadius`):
 * - each run an arc at its line's rate between the turns either side of it, a run of no slope a straight; a run whose
 *   arc would turn tighter than `least` is taken into those turns, as one;
 * - two runs joined by a turn over the step between them, or over the fewest more, one more on each side a round,
 *   taken from the runs beside it, where its radius would be less than `least`; a turn that takes a run's whole arc,
 *   or overlaps the next turn, joins with it, the runs beyond it the ones it turns between;
 * - each element turning from the heading the elements before it reach to its end's on the lines (an arc's end on its
 *   run's line, a turn's on the next run's); straights one after another one.
 * The runs, the plan, its start heading, the heading its last element leaves unturned, and its widened turns (each
 * over table positions `[from, to]`).
 */
export function headingPlan(
  table: HeadingTable,
  unit: number,
  metres: number,
  least: (from: number, to: number, side: 'left' | 'right') => number,
) {
  const { positions } = table;
  const own = table.headings.map((h) => h / unit);
  const runs = tableRuns(positions, own);
  const rounding = tableRounding(own);
  // A run's line at position `x`, in the table's own numbers; turns are their differences, times `unit`.
  const line = (r: number, x: number) => runValue(runs[r]!, x - positions[runs[r]!.from]!);
  const last = positions.length - 1;
  const inside = (turn: number) => (turn > 0 ? 'left' : 'right');
  const sharp = (r: number) => {
    const [a, b] = [positions[runs[r]!.from]!, positions[runs[r]!.to]!];
    const rate = (runs[r]!.rise / runs[r]!.run) * unit;
    return rate !== 0 && Math.abs(rate) * least(a, b, inside(rate)) >= metres;
  };
  if (sharp(0) || sharp(runs.length - 1))
    throw contractUnmet("A table's first or last run turns too sharply for its lanes");
  /** The plan the turns `joins` make, and the heading its last element leaves unturned. */
  const laid = (joins: readonly Join[]) => {
    const ends: { from: number; to: number; heading: number }[] = [];
    let [at, run] = [positions[0]!, 0];
    for (const j of joins) {
      const [a, b] = [positions[j.a]!, positions[j.b]!];
      if (a > at) ends.push({ from: at, to: a, heading: line(run, a) });
      ends.push({ from: a, to: b, heading: line(j.right, b) });
      [at, run] = [b, j.right];
    }
    if (positions[last]! > at) ends.push({ from: at, to: positions[last]!, heading: line(run, positions[last]!) });
    let heading = line(0, positions[0]!);
    const elements: PlanElement[] = [];
    for (const e of ends) {
      // A turn of rounding's size is none, and the heading stays.
      if (Math.abs(e.heading - heading) <= rounding) e.heading = heading;
      const turn = (e.heading - heading) * unit;
      heading = e.heading;
      const before = elements.at(-1);
      if (turn === 0 && before?.turn === 0) elements[elements.length - 1] = { ...before, to: e.to };
      else elements.push({ from: e.from, to: e.to, turn });
    }
    return { elements, unturned: (line(run, positions[last]!) - heading) * unit };
  };
  // The turns between runs, a sharp run's taken into those either side of it.
  let joins: Join[] = [];
  for (let k = 1; k < runs.length; k++) {
    const before = joins.at(-1);
    if (before && sharp(k - 1)) joins[joins.length - 1] = { ...before, b: runs[k]!.from, right: k };
    else joins.push({ a: runs[k - 1]!.to, b: runs[k]!.from, left: k - 1, right: k });
  }
  const span = (j: Join) => [positions[j.a]!, positions[j.b]!] as const;
  const turnOf = (j: Join) => (line(j.right, positions[j.b]!) - line(j.left, positions[j.a]!)) * unit;
  for (;;) {
    const keeps = joins.map(
      (j) => Math.abs(turnOf(j)) * least(...span(j), inside(turnOf(j))) < (span(j)[1] - span(j)[0]) * metres,
    );
    if (keeps.every(Boolean)) break;
    const wider = joins.map((j, k) => (keeps[k] ? j : { ...j, a: j.a - 1, b: j.b + 1 }));
    if (!wider.every((j) => j.a >= 0 && j.b <= last))
      throw contractUnmet('A turn needs more positions than its table has for its lanes');
    joins = [];
    for (const j of wider) {
      const before = joins.at(-1);
      if (before && j.a <= before.b) joins[joins.length - 1] = { ...before, b: j.b, right: j.right };
      else joins.push(j);
    }
  }
  return {
    runs,
    ...laid(joins),
    start: line(0, positions[0]!) * unit,
    widened: joins
      .filter((j) => j.b - j.a > 1 || j.right !== j.left + 1)
      .map((j) => ({ from: positions[j.a]!, to: positions[j.b]! })),
  };
}

/**
 * The plan's fidelity to its table ([Plan from a heading table](../../../docs/original-road-data.md#plan-from-a-heading-table)),
 * laid from heading `start`, at each of the table's positions: its heading less the table's, and how far it lies from
 * the line the table's headings build (each step along its ends' mean heading), metres. The most of each, the positions
 * whose heading departs by more than `resolution`, and the most of each over every widened turn's positions.
 */
export function planFidelity(
  { positions, headings }: HeadingTable,
  elements: readonly PlanElement[],
  start: number,
  metres: number,
  resolution: number,
  widened: readonly { readonly from: number; readonly to: number }[] = [],
) {
  const heading: number[] = [];
  const drift: number[] = [];
  // The plan and the table's line, walked one step of the table at a time; each arc's step by its chord.
  let [x, y, h, px, py, k] = [0, 0, start, 0, 0, 0];
  for (let i = 0; i < positions.length; i++) {
    const p = positions[i]!;
    if (i > 0) {
      const q = positions[i - 1]!;
      const e = elements[k]!;
      const d = (p - q) * metres;
      const turn = (e.turn * (p - q)) / (e.to - e.from);
      const chord = turn === 0 ? d : (2 * Math.sin(turn / 2) * d) / turn;
      [x, y] = [x + chord * Math.cos(h + turn / 2), y + chord * Math.sin(h + turn / 2)];
      h += turn;
      const mean = (headings[i - 1]! + headings[i]!) / 2;
      [px, py] = [px + d * Math.cos(mean), py + d * Math.sin(mean)];
    }
    while (k + 1 < elements.length && elements[k]!.to <= p) k++;
    heading.push(Math.abs(h - headings[i]!));
    drift.push(Math.hypot(x - px, y - py));
  }
  const within = (from: number, to: number, values: readonly number[]) =>
    Math.max(...values.filter((_, i) => positions[i]! >= from && positions[i]! <= to));
  return {
    heading: Math.max(...heading),
    beyond: positions.flatMap((position, i) => (heading[i]! > resolution ? [{ position, by: heading[i]! }] : [])),
    drift: Math.max(...drift),
    turns: widened.map(({ from, to }) => ({
      from,
      to,
      heading: within(from, to, heading),
      drift: within(from, to, drift),
    })),
  };
}
