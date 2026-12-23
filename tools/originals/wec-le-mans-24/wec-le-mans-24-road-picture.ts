/**
 * WEC LE MANS 24's road picture ([WEC LE MANS 24 road
 * data](../../../docs/originals/wec-le-mans-24/road-data.md#its-road)): its road across at the road ROMs' nearest line,
 * its bands each a pen's colours in the two sets, its scale across, the player's lateral limit, and the colours its
 * main program gives the road, the ground and the sky in a race, each found by the instructions that read it.
 */
import { instruction, long, word } from '../cpu/program-words.js';
import { romDiffers } from '../shared/conversion-errors.js';
import { LANE_METRES, TRACK_LANES } from '../shared/shared-constants.js';
import type { Band, CrossSection, Material } from '../shared/road-surface.js';
import { isKerb } from '../shared/ground-material.js';
import { rgb555Of } from '../konami/gx602-palette.js';
import { LINE_PIXELS, lineRuns, ROAD_LINES, ROAD_PEN_ENTRIES } from '../konami/gx602-road.js';

/** The longs at which the main program holds its road's and sky's colour codes' offsets and words (M 0x45A8, M 0x45C2). */
const OFFSETS_AT = 0xd008;
const WORDS_AT = 0xd00c;
/** A colour code's offsets: one a time of day, eight words. */
const TIME_WORDS = 8;
/** The palette entries a race's road colours (15 words, M 0x45D0) and sky colours (16 words, M 0x461E) fill. */
const ROAD_ENTRIES = { first: 0x3f0, count: 15 };
const SKY_ENTRIES = { first: 0x7f0, count: 16 };
/**
 * The kerbs' pens: black and white by turns along the road, pens 3 and 4 drawn raised (MAME's description), 6 beside
 * them. The track lies between the kerbs' inner edges.
 */
const KERB_PENS: ReadonlySet<number> = new Set([3, 4, 6]);
/** The track's surface's pen, the widest across its nearest line. */
const SURFACE_PEN = 0;
/** The ground's pen. */
const GROUND_PEN = 7;
/** The time of day its kerbs are read at, of its main program's five: day, as its course reads its ground. */
export const DAY = 0;

/** Colour code `code`'s `count` palette words at time of day `time` (M 0x4596). */
export function codeWords(main: Uint8Array, code: number, time: number, count: number): number[] {
  const offset = word(main, long(main, OFFSETS_AT) + 2 * (TIME_WORDS * code + time));
  const at = long(main, WORDS_AT) + offset;
  return Array.from({ length: count }, (_, k) => word(main, at + 2 * k));
}

/**
 * The colour codes of a race's road and sky: the road's the 127th of the codes the main program sets at its start
 * (M 0x4502: 0x8000 to 0x807D, then the road's), the sky's the one it sets without clouds (M 0x44A4); a code's bit 15
 * marks it to be loaded.
 */
function raceCodes(main: Uint8Array) {
  instruction(main, 0x4502, [0x4bee, 0x0880, 0x7e7d], "the codes' words ($880) and their count less one (0x7D)");
  const [road] = instruction(main, 0x4514, [0x3afc, null], "the road's code ($97C)");
  instruction(main, 0x4596, [0x302e, 0x097c], "the road's code read ($97C)");
  const [sky] = instruction(main, 0x44a4, [0x3d7c, null, 0x09fe], "the sky's code without clouds ($9FE)");
  return { road: road & 0xff, sky: sky & 0xff };
}

/**
 * The palette's colours (RGB555) a race's road and sky take at time of day `time`, by entry: the road's code's words at
 * 0x3F0 on, the sky's at 0x7F0 on.
 */
export function raceColours(main: Uint8Array, time: number): (entry: number) => number {
  const codes = raceCodes(main);
  const road = codeWords(main, codes.road, time, ROAD_ENTRIES.count);
  const sky = codeWords(main, codes.sky, time, SKY_ENTRIES.count);
  return (entry) => {
    const [words, first] = entry >= SKY_ENTRIES.first ? [sky, SKY_ENTRIES.first] : [road, ROAD_ENTRIES.first];
    const w = words[entry - first];
    if (w === undefined) throw new Error(`Palette entry 0x${entry.toString(16)} is not the road's or the sky's`);
    return rgb555Of(w);
  };
}

/**
 * The sky's colours by row up from the horizon, each its palette entry, as the sub program lays them (S 0x17B2): from the
 * screen's top (its 224 rows, S 0x1792) each colour its rows in turn (cmpi.w), the last down to the horizon; on its
 * level road, its road's 112 rows (S 0x1540), the last's rows are those left. The last entry stands for every row
 * above.
 */
export function skyRows(sub: Uint8Array): number[] {
  const [lastRow] = instruction(sub, 0x1792, [0x0641, null], "the screen's last row (addi.w)");
  const [roadRows] = instruction(sub, 0x1540, [0x3c3c, null], "the road's rows less one (move.w)");
  instruction(sub, 0x17b2, [0x41f9, 0x0007, 0x1400], "the rows' colour words (lea)");
  const steps: { entry: number; rows: number }[] = [];
  let at = 0x17b8;
  for (;;) {
    const [high, low] = instruction(sub, at, [0x203c, null, null], "a colour's word twice (move.l)");
    if (high !== low || (low & 0xfff0) !== 0xf0) throw romDiffers("A sky's colour word is not 0xF0 on");
    const entry = SKY_ENTRIES.first + (low & 0xf);
    if (word(sub, at + 6) === 0x30c0) {
      const left = lastRow + 1 - (roadRows + 1) - steps.reduce((sum, s) => sum + s.rows, 0);
      if (left < 1) throw romDiffers("The sky's last colour has no row on its level road");
      steps.push({ entry, rows: left });
      break;
    }
    const [rows] = instruction(sub, at + 6, [0x0c41, null], "a colour's rows (cmpi.w)");
    // Its rows taken off the count (subq.w or subi.w), then written two a long (move.l d0, (a0)+).
    const taken = word(sub, at + 14) === 0x0441 ? 4 : 2;
    if (taken === 4) instruction(sub, at + 14, [0x0441, rows], "a colour's rows taken (subi.w)");
    else if (word(sub, at + 14) !== (0x5141 | ((rows & 7) << 9)) || rows > 8)
      throw romDiffers(`The program at 0x${(at + 14).toString(16)} is not a colour's rows taken (subq.w)`);
    for (let k = 0; k < rows / 2; k++)
      instruction(sub, at + 14 + taken + 2 * k, [0x20c0], "a colour's two rows (move.l)");
    steps.push({ entry, rows });
    at += 14 + taken + rows;
    if (steps.length > SKY_ENTRIES.count) throw romDiffers("The sky's colours do not end");
  }
  return [...steps]
    .reverse()
    .flatMap(({ entry, rows }, k) => (k === steps.length - 1 ? [entry] : Array(rows).fill(entry)));
}

/**
 * The nearest line's `runs` as bands, one shape at every one of the `times`: neighbours of one material and one color at
 * all of them are one band, each otherwise its own, whatever two share at one time. A band's edges are `at`'s; the bands
 * at a time are that shape in its colors.
 */
export function timedBands(
  runs: readonly { readonly from: number; readonly to: number; readonly pen: number }[],
  times: readonly number[],
  colorsOf: (pen: number, time: number) => readonly number[],
  materialOf: (pen: number) => Material,
  at: (x: number) => number,
): (time: number) => Band[] {
  const alike = (a: number, b: number) =>
    materialOf(a) === materialOf(b) &&
    times.every((time) => colorsOf(a, time).every((c, k) => c === colorsOf(b, time)[k]));
  const shape: { pen: number; left: number; right: number }[] = [];
  for (const run of runs) {
    const last = shape.at(-1);
    if (last && alike(last.pen, run.pen)) last.right = at(run.to + 1);
    else shape.push({ pen: run.pen, left: at(run.from), right: at(run.to + 1) });
  }
  return (time) =>
    shape.map(({ pen, left, right }) => ({ left, right, colors: colorsOf(pen, time), material: materialOf(pen) }));
}

/**
 * The road across in its colours at each of the `times` it is drawn at (`colours`: its bands and its ground's beyond
 * them), its scale, and the player's lateral limit, metres, from the main and sub programs and its road.
 */
export function wecLeMans24RoadPicture(main: Uint8Array, sub: Uint8Array, road: Uint8Array, times: readonly number[]) {
  const words = new Map([DAY, ...times].map((time) => [time, raceColours(main, time)]));
  const colorsOf = (pen: number, time: number) => ROAD_PEN_ENTRIES[pen]!.map(words.get(time)!);
  const nearest = ROAD_LINES - 1;
  const runs = lineRuns(road, nearest);
  const kerbs = runs.filter((r) => KERB_PENS.has(r.pen));
  const left = kerbs.filter((r) => r.to < LINE_PIXELS / 2).at(-1);
  const right = kerbs.find((r) => r.from >= LINE_PIXELS / 2);
  if (!left || !right) throw romDiffers('The road has no kerb either side at its nearest line');
  const pixel = (TRACK_LANES['wec-le-mans-24'] * LANE_METRES) / (right.from - left.to - 1);
  const middle = LINE_PIXELS / 2;
  // Each run its pen's colours in the two sets; a kerb's pen `KERB` where its day's two colours are a kerb's
  // (`isKerb`), whatever the time, so that its material holds.
  const day = (pen: number) => colorsOf(pen, DAY) as [number, number];
  const bands = timedBands(
    runs,
    times,
    colorsOf,
    (pen) => (KERB_PENS.has(pen) && isKerb(day(pen), day(SURFACE_PEN)) ? 'KERB' : 'ASPHALT'),
    (x) => (x - middle) * pixel,
  );
  const colours = (time: number): { crossSection: CrossSection; ground: readonly number[] } => ({
    crossSection: { bands: bands(time), edge: middle * pixel },
    ground: colorsOf(GROUND_PEN, time),
  });
  const held = lateralLimit(main, sub);
  const limit = held.pixels * pixel;
  // A lateral unit of the car's, which its objects share (M 0x9AB4 compares the two), metres.
  return { colours, pixel, limit, unit: limit / held.units };
}

/**
 * The player's lateral limit, the nearest row's road pixels from the road's middle: the main program holds its lateral
 * within ±0x180 (M 0x91A2) and gives the sub program 0x120/256 of it (M 0x91D8); the sub program moves its rows' road by
 * the lateral times 512/65,536 a row, adding up from the horizon over its 112 rows (S 0x1530), so the nearest row by
 * 112 times that.
 */
function lateralLimit(main: Uint8Array, sub: Uint8Array): { pixels: number; units: number } {
  const [half, range] = instruction(main, 0x91a2, [0xd27c, null, 0xb27c, null], 'the lateral held (add.w, cmp.w)');
  if (range !== 2 * half) throw romDiffers('The lateral is not held either side alike');
  const [toSub] = instruction(main, 0x91d8, [0xc3fc, null, 0xe081], "the sub program's lateral (muls.w, asr.l #8)");
  instruction(sub, 0x1530, [0x3039, 0x0007, 0x3864, 0x48c0, 0xe180, 0xd080], 'the lateral times 512 (asl.l #8, add.l)');
  const [rows] = instruction(sub, 0x1540, [0x3c3c, null], "the road's rows less one (move.w)");
  return { pixels: ((rows + 1) * ((half * toSub) / 256) * 512) / 65536, units: half };
}
