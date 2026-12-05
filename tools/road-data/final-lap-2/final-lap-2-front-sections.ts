/**
 * FINAL LAP 2's front by sections ([FINAL LAP 2 road data](../../../docs/final-lap-2-road-data.md#its-skies)): each
 * section's sky's front, a turn of its list's columns about those its section shows, and where along the lap as laid
 * each section's sky comes in and over how far.
 */
import type { CurveInterval } from '../shared/curve-plan.js';
import { tally } from '../shared/read-account.js';
import { screenTurn, turnedBy } from '../shared/sky-turn.js';
import { SCREEN_COLUMNS } from '../namco-system-2/display.js';
import { LAYER_TILE } from '../namco-system-2/tiles.js';
import type { FinalLap2Front } from './final-lap-2-backgrounds.js';
import { INTERVAL_UNITS, LAP_UNITS } from './final-lap-2-road.js';

/** A position step at which the index and the heading are sampled along the lap. */
const SAMPLE_UNITS = 16;
/** The screen's columns of the front: its width over a column's. */
const SCREEN_FRONT_COLUMNS = SCREEN_COLUMNS / LAYER_TILE;
/** A lap's turn below this, radians, is none: the lap crosses itself. */
const NO_TURN = 1e-6;

/** How the front moves, as `frontMotion` reads it. */
interface FrontMotion {
  readonly left: number;
  readonly columnsAValue: number;
  readonly middle: number;
  readonly line: number;
}

/** A section's front: its first column's index, its columns' addresses, the index range it shows and its middle. */
export interface SectionFront {
  readonly section: number;
  readonly from: number;
  readonly indices: readonly [number, number];
  readonly first: number;
  readonly columns: readonly (number | null)[];
  /** The front's pixel the screen's middle shows at the line's heading. */
  readonly middle: number;
}

/**
 * Course `front`'s sections' fronts on its lap as laid (its `intervals` in its table's order, left positive, turning
 * `scale` radians a value a metre): the index along the lap as the master moves it, from `motion.line` where section 0
 * begins, the curve table's values by `motion.columnsAValue`; the front's columns a turn, round, the lap's index over
 * its turn a radian (a lap that turns none, crossing itself, its values' turns over its values each taken whole); each
 * section's turn of its list's columns about the middle of those its list's sections show, the middle's index at the
 * line's heading; and each
 * section's change, from where its section begins (its position on the lap) until the heading has turned as far as the
 * screen's columns of the front, or the next change begins.
 */
export function sectionFronts(
  front: FinalLap2Front,
  motion: FrontMotion,
  intervals: readonly CurveInterval[],
  scale: number,
) {
  const turns = intervals.map(({ value, length }) => value * scale * length);
  // The lap's index (right growing) and heading (left growing) at position u, from position 0.
  const prefix = (values: readonly number[]) => {
    const sums = [0];
    for (const v of values) sums.push(sums.at(-1)! + v);
    const lap = sums.at(-1)!;
    return (u: number) => {
      const laps = Math.floor(u / LAP_UNITS);
      const at = u - laps * LAP_UNITS;
      const i = Math.floor(at / INTERVAL_UNITS);
      return laps * lap + sums[i]! + values[i]! * ((at % INTERVAL_UNITS) / INTERVAL_UNITS);
    };
  };
  const index = (
    (sum) => (u: number) =>
      motion.line - motion.columnsAValue * sum(u)
  )(prefix(intervals.map((i) => i.value)));
  const heading = prefix(turns);
  // Columns a radian: a lap's index over its turn, where it turns; a lap that turns none (one crossing itself) by its
  // values' turns taken whole, as its lap is raised.
  const sum = (values: readonly number[]) => values.reduce((n, v) => n + v, 0);
  const net = sum(turns);
  const columnsARadian =
    Math.abs(net) > NO_TURN
      ? (motion.columnsAValue * sum(intervals.map((i) => i.value))) / net
      : (motion.columnsAValue * sum(intervals.map((i) => Math.abs(i.value)))) / sum(turns.map(Math.abs));
  const columnsATurn = Math.round(2 * Math.PI * columnsARadian);
  const { starts } = front;
  // The index range each section shows; a list's, those of the sections that draw it.
  const ranges = starts.map((from, section) => {
    const to = starts[section + 1] ?? LAP_UNITS;
    let [lo, hi] = [Infinity, -Infinity];
    for (let u = from; u < to; u += SAMPLE_UNITS) [lo, hi] = [Math.min(lo, index(u)), Math.max(hi, index(u))];
    return [lo, hi] as const;
  });
  const fronts: SectionFront[] = starts.map((from, section) => {
    const drawn = starts.flatMap((_, k) => (front.list(k) === front.list(section) ? [ranges[k]!] : []));
    const [lo, hi] = [Math.min(...drawn.map((r) => r[0])), Math.max(...drawn.map((r) => r[1]))];
    const first = Math.round((lo + hi) / 2 - motion.middle - columnsATurn / 2);
    return {
      section,
      from,
      indices: ranges[section]!,
      first,
      columns: Array.from({ length: columnsATurn }, (_, k) => front.address(section, first + k)),
      middle: LAYER_TILE * (motion.line - motion.middle - first),
    };
  });
  // A section whose screen shows more columns than a turn, two of its lists' columns a turn apart differing, has two
  // skies (K, 2026-12-05): the turn of its columns on its start's side, and the turn on its end's side, coming in at
  // once where the screen's middle column is the middle of the columns both hold, which the index passes once; one
  // passing it more often keeps its one sky. The screen shows the index's column to the index less the left edge's.
  const tiles = (section: number, k: number) => front.words([front.address(section, k)]).join();
  const turnFrom = (f: SectionFront, first: number): SectionFront => ({
    ...f,
    first,
    columns: Array.from({ length: columnsATurn }, (_, k) => front.address(f.section, first + k)),
    middle: LAYER_TILE * (motion.line - motion.middle - first),
  });
  const splits = fronts.flatMap((f) => {
    const to = starts[f.section + 1] ?? LAP_UNITS;
    const [lo, hi] = [Math.floor(f.indices[0]) - motion.left, Math.ceil(f.indices[1])];
    const beyond = Array.from({ length: Math.max(0, hi - lo + 1 - columnsATurn) }, (_, k) => lo + k);
    if (
      !beyond.some(
        (k) =>
          front.address(f.section, k) !== null &&
          front.address(f.section, k + columnsATurn) !== null &&
          tiles(f.section, k) !== tiles(f.section, k + columnsATurn),
      )
    )
      return [];
    const target = (lo + hi) / 2 + motion.middle;
    const passes: number[] = [];
    for (let u = f.from; u + SAMPLE_UNITS <= to; u += SAMPLE_UNITS) {
      const [a, b] = [index(u) - target, index(u + SAMPLE_UNITS) - target];
      if (a === 0 || a * b < 0) passes.push(u + (SAMPLE_UNITS * a) / (a - b));
    }
    if (passes.length !== 1) return [];
    const [high, low] = [turnFrom(f, hi - columnsATurn + 1), turnFrom(f, lo)];
    return [
      index(f.from) > target
        ? { first: high, second: low, at: passes[0]! }
        : { first: low, second: high, at: passes[0]! },
    ];
  });
  for (const { first } of splits) fronts[first.section] = first;
  const seconds = splits.map(({ second, at }) => ({ at, front: second }));
  // Each change: its start, and the positions over which the heading turns the screen's columns.
  // The front, its columns a turn at `columnsARadian`, scrolled by the screen's columns.
  const reach = screenTurn(SCREEN_FRONT_COLUMNS, 2 * Math.PI * columnsARadian);
  const changes = starts.map((from, section) => ({
    section,
    from,
    to: turnedBy(heading, from, starts[section + 1] ?? LAP_UNITS, reach, SAMPLE_UNITS),
  }));
  return { columnsATurn, columnsARadian, fronts, seconds, changes };
}

/**
 * Course `front`'s lists' words as its sections' skies (`planned`) take them: placed, a column a sky takes or one whose
 * tiles repeat, a turn on or back, a column a sky takes; off the course, a column no section's screen shows (from its
 * index's least, less the left edge's columns, to its most); the rest, columns a section's screen shows that a sky of
 * a turn has no room for, unread.
 */
export function frontWords(
  front: FinalLap2Front,
  motion: FrontMotion,
  planned: Pick<ReturnType<typeof sectionFronts>, 'columnsATurn' | 'fronts' | 'seconds'>,
) {
  const taken = new Set(
    [...planned.fronts, ...planned.seconds.map((s) => s.front)].flatMap((f) =>
      f.columns.filter((at): at is number => at !== null),
    ),
  );
  const tiles = (at: number) => front.words([at]).join();
  const turn = 2 * planned.columnsATurn;
  const words = Array.from({ length: front.listed }, (_, i) => front.address(0, i));
  const first = words[0]!;
  return tally(
    words.filter((at): at is number => at !== null),
    (at) => {
      if (taken.has(at) || [at - turn, at + turn].some((other) => taken.has(other) && tiles(other) === tiles(at)))
        return 'placed';
      const shown = planned.fronts.some(({ section, indices: [lo, hi] }) => {
        const k = (at - first) / 2 - (front.list(section) - front.list(0)) / 2;
        return k >= Math.floor(lo) - motion.left && k <= Math.ceil(hi);
      });
      return shown ? 'unread' : 'off-course';
    },
  );
}
