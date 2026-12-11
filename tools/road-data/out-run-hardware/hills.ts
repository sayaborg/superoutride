/**
 * OUTRUN's hills as its screen shows them ([Original road data](../../../docs/original-road-data.md#hills)): the road's top
 * row along a stage, from its height points and height tables, by the original's rule, at its clock. Only the lines'
 * distances are fitted, to the stripes the original draws (`readLineDistances`).
 */
import { romDiffers } from '../shared/conversion-errors.js';
import { phaseGains, phaseUnit, stripePeriod, type ProgramClock, type HeightCounts } from './clock.js';
import { driveTable, level, levelWords, procedureTick } from './height-procedure.js';
import { instruction, word } from '../cpu/program-words.js';
import type { HeightTable, WidthHeightPoint } from './road-tables.js';
import { GAME_CAMERA, originalRowsARow } from '../shared/screen-measure.js';
import { SCREEN_ROWS } from '../sega-16/display.js';

/**
 * How far up a far layer stands, road units (OUTRUN's clouds, TURBO OUTRUN's far strip): its row stays the level road's
 * top above the eye at every depth (the horizon's row on a level road, its row × (1 − z / lines)); standing twice as
 * far, twice that, above the original's eye, the bottom row less the level top (`roadTop` of the level horizon: 151,
 * the eye 72).
 */
export function farUp(clock: ProgramClock): number {
  const top = roadTop(clock, clock.heights.level, [], 0);
  return 2 * top + (clock.heights.bottomRow - top);
}

/** A segment's slope is held at this, 16.16 rows a line (one row a line), by every kind's lines but kind 4's. */
export const SLOPE_LIMIT = 0x10000;

/**
 * The road's top row: its `lines` (512, the clock's) in seven segments, near to far, `s0 = 255(1 − f)`, `s1 = (256 + 255f)/2`, and the rest
 * halved in turn (R/2, R/4, R/8, R/16, R/16); segment 0's slope `base × 16`, each further segment's its predecessor's
 * plus `increments[k − 1]`, each held at `limit` (S 0x2044) before the next increment is added. Each line's row is
 * the bottom row less the slopes summed from the nearest line, ÷ 65536; the top is the least.
 */
export function roadTop(
  clock: ProgramClock,
  base: number,
  increments: readonly number[],
  f: number,
  limit = SLOPE_LIMIT,
): number {
  const slopes = segmentSlopes(base, increments, limit);
  const { bottomRow } = clock.heights;
  let sum = 0,
    top = bottomRow;
  segmentLengths(clock.lines, f).forEach((length, k) => {
    // Within a segment rows change linearly: the extremes lie at its ends.
    sum += slopes[k]! * length;
    top = Math.min(top, bottomRow - sum / 65536);
  });
  return top;
}

/** The seven segments' lengths in lines, near to far, at the share `f`. */
function segmentLengths(lines: number, f: number): number[] {
  const s0 = 255 * (1 - f),
    s1 = (256 + 255 * f) / 2,
    rest = lines - s0 - s1;
  return [s0, s1, rest / 2, rest / 4, rest / 8, rest / 16, rest / 16];
}

/** The seven segments' slopes: segment 0's `base × 16`, each further one its predecessor's plus its increment, held at `limit`. */
function segmentSlopes(base: number, increments: readonly number[], limit: number): number[] {
  let slope = base * 16;
  return Array.from({ length: 7 }, (_, k) => {
    if (k > 0) slope += increments[k - 1] ?? 0;
    return (slope = Math.min(slope, limit));
  });
}

/** The stripes' phases, a period: each line's word at each, its low byte 0xFF where the line's stripe is drawn. */
const STRIPE_PHASES = 32;
const STRIPE_ON = 0xff;
/** The law's L is sought between the farthest line and this many lines, to this fineness. */
const MOST_L = 4096;
const L_FINENESS = 1e-9;

/**
 * Line `k`'s stripe from the nearest (line 0), of `lines`, in the stripe table at `stripes`: the centre, phases from 0
 * below the period, between its on edge and its off edge, the phases whose word's low byte is 0xFF; one run of them, or
 * the conversion stops.
 */
function lineStripeCentre(sub: Uint8Array, stripes: number, lines: number, k: number): number {
  const on = Array.from(
    { length: STRIPE_PHASES },
    (_, p) => (word(sub, stripes + 2 * (lines * p + lines - 1 - k)) & 0xff) === STRIPE_ON,
  );
  const starts = on.flatMap((x, p) => (x && !on.at(p - 1) ? [p] : []));
  const ends = on.flatMap((x, p) => (!x && on.at(p - 1) ? [p] : []));
  if (starts.length !== 1 || ends.length !== 1) throw romDiffers(`Line ${k}'s stripe is not one run`);
  return ((starts[0]! + ends[0]! + (ends[0]! < starts[0]! ? STRIPE_PHASES : 0)) / 2) % STRIPE_PHASES;
}

/** The stripe table's address in the sub program's `lea $109EE.l, a0` at `at`. */
function stripeTable(sub: Uint8Array, at: number): number {
  const [high, low] = instruction(sub, at, [0x41f9, null, null], "the stripes' address");
  return high! * 0x10000 + low!;
}

/**
 * Where the stripes' periods begin, metres along P from GO ([Hills](../../../docs/original-road-data.md#hills), A
 * line's distance): the phase word is 0 at GO, and the nearest line, where the car's picture stands, shows its stripe
 * (each pair's second word) over half a period about its centre in the stripe table the sub program copies to the road
 * at `at`; a period begins with the other half (each pair's first word), a quarter period past that centre.
 */
export function readStripeStart(sub: Uint8Array, at: number, clock: ProgramClock): number {
  const centre = lineStripeCentre(sub, stripeTable(sub, at), clock.lines, 0);
  return ((centre + STRIPE_PHASES / 4) / STRIPE_PHASES) * stripePeriod(clock);
}

/**
 * The lines' distances ahead of the car, positions, near to far, the farthest line (at the horizon) left out
 * ([Hills](../../../docs/original-road-data.md#hills), A line's distance): read from the stripes the sub program copies to
 * the road at `at` (`lea $109EE.l, a0`), 32 phases of a word for each of `lines` lines, far to near. Each line's stripe,
 * centred between its on and off edges, lies its distance ahead in phase units modulo the period; unwrapped near to far,
 * each line the least distance at or beyond the last, read while it lies under half a period beyond it. The stripes are
 * drawn in whole phases, many near lines alike; the distances are the law ln(L / (L − k)) / a for line k, L and a the
 * least squares' over the lines read.
 */
export function readLineDistances(sub: Uint8Array, at: number, lines: number, clock: ProgramClock): Float64Array {
  const stripes = stripeTable(sub, at);
  const read: number[] = [];
  let last = 0;
  for (let k = 0; k < lines - 1; k++) {
    const ahead = (STRIPE_PHASES - lineStripeCentre(sub, stripes, lines, k)) % STRIPE_PHASES;
    const beyond = (ahead - last + STRIPE_PHASES) % STRIPE_PHASES;
    if (k > 0 && beyond >= STRIPE_PHASES / 2) break;
    read.push(k === 0 ? 0 : read[k - 1]! + beyond);
    last = ahead;
  }
  // At each L the least squares' a is direct; L the golden sections', the squares' sum dipping once between its bounds.
  const units = read.map((u) => u * phaseUnit(clock));
  const fit = (L: number) => {
    const g = units.map((_, k) => Math.log(L / (L - k)));
    const a = g.reduce((s, x) => s + x * x, 0) / g.reduce((s, x, k) => s + x * units[k]!, 0);
    return { L, a, cost: g.reduce((s, x, k) => s + (x / a - units[k]!) ** 2, 0) };
  };
  const golden = (Math.sqrt(5) - 1) / 2;
  let lower = lines - 1,
    upper = MOST_L;
  while (upper - lower > L_FINENESS * upper) {
    const x = upper - golden * (upper - lower),
      y = lower + golden * (upper - lower);
    if (fit(x).cost <= fit(y).cost) upper = y;
    else lower = x;
  }
  const { L, a } = fit((lower + upper) / 2);
  if (!(L - (lines - 1) > 1 && MOST_L - L > 1)) throw romDiffers("The lines' distances fit no law");
  return Float64Array.from({ length: lines - 1 }, (_, k) => Math.log(L / (L - k)) / a);
}

/** A far ground's color: the index of the ground's palette word it is drawn in, from `beyond` metres ahead. */
export interface FarColor {
  readonly index: number;
  readonly beyond: number;
}

/**
 * The far ground's colors ([The far ground's colors](../../../docs/original-road-data.md#the-far-grounds-colors)), nearest
 * first: of the stripes the sub program copies to the road at `at` (`lea $109EE.l, a0`), 32 phases of a word for each of
 * the clock's lines, far to near, the farthest lines whose word's high byte, the index of the ground's palette word the
 * line is drawn in, is the same at every phase. Each run of them in one index begins below its nearest line's row on the
 * level road (`levelWords` at the heights' procedure's base), counted from the farthest line's, the horizon's, and seen
 * by this game's camera as the grades are read (`GAME_CAMERA` on the original's rows, `originalRowsARow`).
 */
export function readFarColors(sub: Uint8Array, at: number, clock: ProgramClock): FarColor[] {
  const stripes = stripeTable(sub, at);
  const { lines } = clock;
  const index = (line: number, phase: number) => sub[stripes + 2 * (lines * phase + line)]!;
  const far: number[] = [];
  for (let line = 0; line < lines; line++) {
    const first = index(line, 0);
    if (Array.from({ length: STRIPE_PHASES }, (_, p) => index(line, p)).some((i) => i !== first)) break;
    far.push(first);
  }
  if (!far.length || new Set(far).size !== far.filter((i, line) => far[line + 1] !== i).length)
    throw romDiffers("The far ground's colors are not runs of lines, one for each color");
  const words = levelWords(clock.heights.level);
  // A line's original rows below the farthest's: their level words' difference, in sixteenths of a row.
  const below = (line: number) => (words[lines - 1]! - words[lines - 1 - line]!) / clock.heights.rowWords;
  const seen = originalRowsARow(SCREEN_ROWS) * GAME_CAMERA.focal * GAME_CAMERA.eye;
  return far
    .flatMap((i, line) => (far[line + 1] === i ? [] : [{ index: i, beyond: seen / below(line + 1) }]))
    .reverse();
}

/** Where both sub programs clear the road's rows: `lea $80000.l, a0`, then the rows' count. */
const ROAD_ROWS = 0x116e;

/**
 * The heights' procedure's counts from a sub program, its procedure starting at `start` (OUTRUN's S 0x1B12, TURBO
 * OUTRUN's S 0x1A5E), each instruction checked: the share count's gain, `muls.w #$c` in each kind's tick (S 0x1C48,
 * 0x1D08, 0x1DCA, 0x1ED2); the share's end, `cmpi.w #$ff` (S 0x1C74, 0x1DF6, 0x1EE6); kinds 1 and 2's, `cmpi.w #$fe`
 * (S 0x1D6C); kind 3's slide, `move.w #4, d3` (S 0x1DCE), over its first `cmpi.w #6` entries (S 0x1DE0); the count's
 * start again, `move.w #1, $718` (S 0x1CD0); the level horizon's base, `move.l #$240, $732` (S 0x1B3A). The road's
 * last row is its rows' count less one, `move.w #$df, d0` as the program clears the road's 224 rows (S 0x1174 in both);
 * the horizon's row the main program reads is counted from the row below, 0xE0 less a line's word shifted down by 4,
 * `asr.w #4, d0`, `neg.w d0`, `addi.w #$e0, d0` (S 0x14BA): a word is sixteenths of a row (`rowWords`, 2 to the shift).
 * Addresses are OUTRUN's.
 */
export function readHeightCounts(sub: Uint8Array, start: number): HeightCounts {
  const at = (offset: number, words: readonly (number | null)[], what: string) =>
    instruction(sub, start + offset, words, what)[0]!;
  const gains = [0x136, 0x1f6, 0x2b8, 0x3c0].map((o) => at(o, [0xc3fc, null], "the share count's gain"));
  const ends = [0x162, 0x2e4, 0x3d4].map((o) => at(o, [0x0c41, null], "the share's end"));
  if (new Set(gains).size !== 1 || new Set(ends).size !== 1)
    throw romDiffers("The heights' procedure counts its kinds' shares unlike one another");
  const [shift] = instruction(sub, start - 0x658, [null, 0x4440, 0x0640, 0x00e0], "the horizon's row");
  if ((shift! & 0xf1ff) !== 0xe040) throw romDiffers("The horizon's row is not its word shifted down (asr.w #n, d0)");
  return {
    gain: gains[0]!,
    end: ends[0]!,
    rampEnd: at(0x25a, [0x0c6d, null, 0x0530], "kinds 1 and 2's share's end"),
    slide: at(0x2bc, [0x363c, null], "kind 3's slide"),
    slideEntries: at(0x2ce, [0x0c6d, null, 0x0710], "kind 3's entries slid"),
    restart: at(0x1be, [0x3b7c, null, 0x0718], "the share count's start"),
    level: instruction(sub, start + 0x28, [0x2b7c, 0x0000, null, 0x0732], "the level horizon's base")[0]!,
    bottomRow: instruction(sub, ROAD_ROWS, [0x41f9, 0x0008, 0x0000, 0x303c, null], "the road's rows")[0]!,
    rowWords: 1 << ((shift! >> 9) & 7 || 8),
  };
}

/** A table's run along a stage: from its point's position, where its hold begins and ends and its end, positions. */
export interface TableRun {
  /** The table's number, its point's value. */
  readonly number: number;
  readonly table: HeightTable;
  readonly start: number;
  /** Kinds 1 to 3: where the hold begins and ends; else the run's end. */
  readonly rise: number;
  readonly holdEnd: number;
  readonly end: number;
}

/** A table by its number from `tables`, table 0 (the level one the procedure starts between tables) among them. */
function tableOf(tables: ReadonlyMap<number, HeightTable>) {
  return (n: number) => {
    const table = tables.get(n);
    if (!table) throw new RangeError(`Height table ${n} was not read`);
    return table;
  };
}

/**
 * The tables a road's height points run (`driveTable`), in their order where they are taken (`takenAt`): each starts
 * its table there, unless a table is still running (the point is dropped: the original's 0x260066 holds its table's
 * number while it runs); a hold counted at `kmh` there.
 */
export function tableRuns(
  points: readonly WidthHeightPoint[],
  tables: ReadonlyMap<number, HeightTable>,
  kmh: (position: number) => number,
  clock: ProgramClock,
): TableRun[] {
  const runs: TableRun[] = [];
  const read = tableOf(tables);
  // A point naming table 0 asks for nothing: table 0 is the level one the procedure runs between tables.
  for (const point of points.filter((p) => p.kind === 0 && p.value !== 0)) {
    if (runs.length && point.position < runs.at(-1)!.end) continue;
    const start = point.position,
      number = point.value;
    const run = driveTable(number, read, clock, (x) => kmh(start + x), clock.heights.level);
    runs.push({
      number,
      table: read(number),
      start,
      rise: start + run.holdStart,
      holdEnd: start + run.holdEnd,
      end: start + run.end,
    });
  }
  return runs;
}

/**
 * The grade a raised horizon's base is read as (K, 2026-12-05): kind 4's base 0x360 against the level 0x240 (table 131's
 * word, S 0x219E), a long uniform climb of 13.36 % ([Hills](../../../docs/original-road-data.md#hills)).
 */
export const RAISED = Object.freeze({ base: 0x360, grade: 0.1336 });

/**
 * A long climb: a kind 4 table raising the horizon's base, read as a uniform grade (`RAISED`), its grade rising over
 * its table's run (`rises`, from where the table starts to where the base reaches its word) and falling over the run of
 * the one that brings the base back (`falls`), road positions.
 */
export interface Climb {
  readonly grade: number;
  readonly rises: readonly [number, number];
  readonly falls: readonly [number, number];
}

/**
 * A road's climbs at a steady `kmh`, tick by tick as the originals run (the original's code run so gives the same
 * positions): each stretch from its position 0 (its end the next one's start, `resets`), its 16.16 position advancing
 * kmh × step a tick to the road's `end`; the main program takes one of its points a tick where the stretch's whole
 * position reaches it (M 0xB862), a height point asking for its table where none is asked (0x260066, `$66`); then the
 * procedure's tick (`procedureTick`) at the phase word's gain. A kind 4 table rises where it starts (the table running,
 * $722, becomes it) and its base, moved, ends the rise; the next one that brings the base back to the level falls.
 */
export function climbsAlong(
  points: readonly WidthHeightPoint[],
  resets: readonly number[],
  end: number,
  tables: ReadonlyMap<number, HeightTable>,
  clock: ProgramClock,
  kmh: number,
): Climb[] {
  const read = tableOf(tables);
  const s = level(clock.heights.level);
  const gains = phaseGains(clock, kmh);
  const moves: { from: number; to: number; base: number }[] = [];
  let moving: number | null = null;
  const starts = [0, ...resets.filter((r) => r < end)];
  starts.forEach((from, k) => {
    const to = Math.min(starts[k + 1] ?? end, end);
    const own = points.filter((p) => p.position >= from && p.position < to);
    let next = 0;
    for (let at = 0; from + Math.floor(at / 65536) < to;) {
      at += kmh * clock.step;
      const position = at / 65536;
      if (next < own.length && own[next]!.position - from <= Math.floor(position)) {
        const point = own[next++]!;
        if (point.kind === 0 && s.pending === 0) s.pending = point.value;
      }
      const [base, table] = [s.base, s.table];
      procedureTick(s, gains.next().value, clock.heights, read);
      if (s.table !== table && s.kind === 4) moving = from + position;
      if (s.base !== base) {
        moves.push({ from: moving ?? from + position, to: from + position, base: s.base });
        moving = null;
      }
    }
  });
  const climbs: Climb[] = [];
  for (let k = 0; k < moves.length; k += 2) {
    const [rise, fall] = [moves[k]!, moves[k + 1]];
    if (rise.base !== RAISED.base || fall?.base !== clock.heights.level)
      throw romDiffers(`A kind 4 table moves the horizon's base to 0x${rise.base.toString(16)} and not back`);
    climbs.push({ grade: RAISED.grade, rises: [rise.from, rise.to], falls: [fall.from, fall.to] });
  }
  return climbs;
}

/** The climbs' grade at road position `position`: rising linearly over each one's rise and falling over its fall. */
export function climbGrade(climbs: readonly Climb[], position: number): number {
  const part = ([from, to]: readonly [number, number]) => Math.min(1, Math.max(0, (position - from) / (to - from)));
  return climbs.reduce((sum, c) => sum + c.grade * (part(c.rises) - part(c.falls)), 0);
}

/**
 * The climbs' grade beneath a stretch from road position `from`, `length` positions long, at each of its `borders`
 * evenly apart; none where it is asked for no borders and a climb meets it.
 */
export function climbBeneath(
  climbs: readonly Climb[],
  from: number,
  length: number,
  borders: number,
): number[] | undefined {
  if (borders === 0) return climbs.some((c) => from < c.falls[1] && from + length > c.rises[0]) ? undefined : [];
  return Array.from({ length: borders }, (_, i) => climbGrade(climbs, from + (i * length) / (borders - 1)));
}

/** A window's rows, nearest line first: its words are `rowWords`ths of a row above the bottom row. */
export const rowsOf = (words: Int16Array, { bottomRow, rowWords }: HeightCounts) =>
  Float64Array.from(words, (w) => bottomRow - w / rowWords);

/**
 * The road's rows along a stage at each of `positions` (ascending): its tables run by `tableRuns`, each window the
 * procedure's (`driveTable`), the base a kind 4 table leaves kept; before the first, the level road.
 */
export function rowsAlong(
  points: readonly WidthHeightPoint[],
  tables: ReadonlyMap<number, HeightTable>,
  positions: readonly number[],
  kmh: (position: number) => number,
  clock: ProgramClock,
): Float64Array[] {
  const read = tableOf(tables);
  const runs = tableRuns(points, tables, kmh, clock);
  const { level: levelBase } = clock.heights;
  let base = levelBase,
    next = 0;
  const out: Float64Array[] = [];
  const level = (b: number) => rowsOf(levelWords(b), clock.heights);
  while (next < positions.length && (!runs.length || positions[next]! < runs[0]!.start)) {
    out.push(level(base));
    next++;
  }
  runs.forEach((run, k) => {
    const until = runs[k + 1]?.start ?? Infinity;
    const asked: number[] = [];
    while (next + asked.length < positions.length && positions[next + asked.length]! < until)
      asked.push(positions[next + asked.length]! - run.start);
    const driven = driveTable(run.number, read, clock, (x) => kmh(run.start + x), base, asked);
    driven.windows.forEach((w) => out.push(rowsOf(w, clock.heights)));
    next += asked.length;
    base = driven.base;
  });
  return out;
}

/** The road's top along a stage at each of `positions` (ascending): the least of its rows (`rowsAlong`). */
export function hillsAlong(
  points: readonly WidthHeightPoint[],
  tables: ReadonlyMap<number, HeightTable>,
  positions: readonly number[],
  kmh: (position: number) => number,
  clock: ProgramClock,
): Float64Array {
  return Float64Array.from(rowsAlong(points, tables, positions, kmh, clock), (rows) => Math.min(...rows));
}
