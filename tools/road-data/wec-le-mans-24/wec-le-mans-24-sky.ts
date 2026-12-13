/**
 * WEC LE MANS 24's sky's bands ([WEC LE MANS 24 road data](../../../docs/wec-le-mans-24-road-data.md#its-sky)): its back
 * layer's clouds or bank of cloud and its front layer's scenery, as its main program lays them in a race on its layers'
 * pages from the layer ROMs' tiles, and its times of day, each found by the instructions that read it.
 */
import { instruction, word } from '../cpu/program-words.js';
import { romDiffers } from '../shared/conversion-errors.js';
import { rgb555Of } from '../konami/gx602-palette.js';
import { TILE, tileGroup, tileOf } from '../konami/gx602-tiles.js';
import { TRANSPARENT, type SkyBand } from '../shared/sky-baking.js';
import { codeWords } from './wec-le-mans-24-road-picture.js';

/** The screen's width in pixels; its middle column is half of it. */
const SCREEN_WIDTH = 320;
/** The screen's row of the horizon on a level road: the road's 112 rows above the screen's last of 224 (S 0x1540). */
const HORIZON_ROW = 112;
/** A layer page's tiles a row, and its bytes a row (a word a tile). */
const PAGE_COLUMNS = 64;
const PAGE_ROW_BYTES = 2 * PAGE_COLUMNS;
/** A layer page's bytes, from the pages' base (0x100000). */
const PAGE_BYTES = 0x1000;
const PAGES = 0x100000;

/** A time of day the program steps its colours to: its time and whether its back layer shows its bank of cloud. */
export interface TimeOfDay {
  readonly time: number;
  readonly overcast: boolean;
}

/**
 * Its times of day in the order its program steps through them (M 0x443C): the table it loads (`lea`), a byte a step,
 * its low four bits its time's word offset (twice its time), its bit 7 its bank of cloud (M 0x4484, M 0x448C); each
 * time once, from the first, until the table comes back to its first step.
 */
export function timesOfDay(main: Uint8Array): TimeOfDay[] {
  const [d] = instruction(main, 0x4454, [0x41fa, null], "the times' steps (lea)");
  instruction(main, 0x4484, [0x1210, 0xc27c, 0x0080], "a step's bank of cloud, its bit 7 (and.w)");
  const table = 0x4456 + d!;
  const times: TimeOfDay[] = [];
  for (let k = 0; ; k++) {
    const step = main[table + k]!;
    if ((step & 0x0f) % 2) throw romDiffers("A time's word offset is odd");
    if (k > 0 && step === main[table]! && main[table + k - 1] !== step) return times;
    const time = { time: (step & 0x0f) / 2, overcast: (step & 0x80) !== 0 };
    if (!times.some((t) => t.time === time.time)) times.push(time);
  }
}

/**
 * The program's steps of its times of day from its race's start (M 0x443C): its first `count` entries of the table it
 * loads (`timesOfDay`), each a time and its bank of cloud; step k runs from entry k to entry k + 1.
 */
export function timeSteps(main: Uint8Array, count: number): TimeOfDay[] {
  const [d] = instruction(main, 0x4454, [0x41fa, null], "the times' steps (lea)");
  const table = 0x4456 + d!;
  return Array.from({ length: count }, (_, k) => {
    const step = main[table + k]!;
    if ((step & 0x0f) % 2) throw romDiffers("A time's word offset is odd");
    return { time: (step & 0x0f) / 2, overcast: (step & 0x80) !== 0 };
  });
}

/** A layer's place on its page: the long the program loads (`lea`) less the pages' base, its column and row. */
function pagePlace(main: Uint8Array, at: number, what: string) {
  const [high, low] = instruction(main, at, [0x4bf9, null, null], what);
  const place = ((high! << 16) | low!) - PAGES;
  return { row: (place % PAGE_BYTES) / PAGE_ROW_BYTES, column: (place % PAGE_ROW_BYTES) / 2 };
}

/** The long a `lea` at `at` loads. */
function leaLong(main: Uint8Array, at: number, what: string) {
  const [high, low] = instruction(main, at, [0x49f9, null, null], what);
  return (high! << 16) | low!;
}

/** The count a `moveq #n,d7` at `at` sets, plus one. */
function rowCount(main: Uint8Array, at: number, what: string) {
  const [op] = instruction(main, at, [null], what);
  if ((op! & 0xff00) !== 0x7e00) throw romDiffers(`The program at 0x${at.toString(16)} is not ${what}`);
  return (op! & 0xff) + 1;
}

/**
 * A layer's tile words laid as a band: `columns` × `rows` tiles, each `wordAt` its column and row (row 0 the top),
 * coloured at `time`, its tiles' groups taking their palette from the colour code of their number (M 0x4502, M 0x462A):
 * the code's words after its first; its top row the screen's `top` (its layers' vertical scroll 0 in a race, M 0x4900),
 * its `middle` the column at the screen's middle at its start.
 */
function layerBand(
  main: Uint8Array,
  tiles: Uint8Array,
  time: number,
  layer: { columns: number; rows: number; top: number; middle: number; wordAt: (c: number, r: number) => number },
): SkyBand {
  instruction(main, 0x4900, [0x426e, 0x0112], "the back layer's vertical scroll cleared ($112)");
  const width = layer.columns * TILE;
  const pixels = new Int32Array(width * layer.rows * TILE).fill(TRANSPARENT);
  const groups = new Map<number, number[]>();
  const coloursOf = (group: number) => {
    if (!groups.has(group)) groups.set(group, codeWords(main, group, time, 8).map(rgb555Of));
    return groups.get(group)!;
  };
  for (let row = 0; row < layer.rows; row++)
    for (let column = 0; column < layer.columns; column++) {
      const tileWord = layer.wordAt(column, row);
      const colours = coloursOf(tileGroup(tileWord));
      const at = TILE * TILE * tileOf(tileWord);
      for (let y = 0; y < TILE; y++)
        for (let x = 0; x < TILE; x++) {
          const pen = tiles[at + TILE * y + x]!;
          if (pen) pixels[(row * TILE + y) * width + column * TILE + x] = colours[pen]!;
        }
    }
  return {
    width,
    pixels,
    bottom: (layer.top + layer.rows) * TILE - 1 - HORIZON_ROW,
    middle: layer.middle % width,
  };
}

/**
 * The back layer's clouds (M 0x4AD4), its page in a race but at its bank of cloud's time: its rows, from its table at the
 * long the program loads, each 0x100 bytes, a tile word a column, laid on its page from the row it loads, as many as
 * its count. Each row's scroll at the race's start is its speed word times the turn the program sets then (M 0x4888,
 * `move.w` to $E4) over 65,536, over 16 pixels (M 0x4B36); the board shows a layer's pixel its scroll plus the
 * program's offset (M 0x4816, 0xB0) less the board's (MAME's description, 0xB0) at the screen's left: its middle column
 * that plus half the screen.
 */
export function cloudBand(main: Uint8Array, tiles: Uint8Array, time: number): SkyBand {
  const table = leaLong(main, 0x4ad4, "the clouds' table (lea)");
  const { row: top } = pagePlace(main, 0x4ada, "the clouds' first row's place (lea)");
  const rows = rowCount(main, 0x4b04, "the clouds' rows less one (moveq)");
  instruction(main, 0x4b4c, [0xdafc, PAGE_ROW_BYTES], "a page's row (adda.w)");
  const [rowBytes] = instruction(main, 0x4b50, [0xd8fc, null], "a cloud row's bytes (adda.w)");
  const [turn] = instruction(main, 0x4888, [0x3d7c, null, 0x00e4], "the turn at the race's start (move.w to $E4)");
  instruction(main, 0x4b36, [0xe84a], "a row's scroll in pixels, its value over 16 (lsr.w #4)");
  const [speeds] = instruction(main, 0x4ae0, [0x41fa, null], "the rows' speeds at the race's start (lea)");
  const speed = word(main, 0x4ae2 + speeds!);
  for (let row = 1; row < rows; row++)
    if (word(main, 0x4ae2 + speeds! + 2 * row) !== speed) throw romDiffers("The clouds' rows start at speeds apart");
  const scroll = ((speed * turn!) >> 16) >> 4;
  return layerBand(main, tiles, time, {
    columns: rowBytes! / 2,
    rows,
    top,
    middle: scroll + SCREEN_WIDTH / 2,
    wordAt: (c, r) => word(main, table + r * rowBytes! + 2 * c),
  });
}

/**
 * The back layer's bank of cloud (M 0x4D5C), its page at its overcast time (M 0x4966): its columns from the long the
 * program loads, each its rows' words from its last row up (`suba.w` a page's row, M 0x4E66), as many as its count
 * (M 0x4E62), its columns' bytes the program's step (M 0x4DEA, `addi.w`) to the end at which it comes round (M 0x4DEE,
 * `cmp.w`), laid from the page's row its place names. The race starts it at its first column, its scroll 0 (M 0x48B2),
 * at the screen's left: its middle column half the screen.
 */
export function cloudBankBand(main: Uint8Array, tiles: Uint8Array, time: number): SkyBand {
  const table = leaLong(main, 0x4d62, "the bank's table (lea)");
  const { row: last } = pagePlace(main, 0x4d5c, "the bank's last row's place (lea)");
  const rows = rowCount(main, 0x4e62, "the bank's rows less one (moveq)");
  instruction(main, 0x4e66, [0x96fc, PAGE_ROW_BYTES], "a page's row up (suba.w)");
  const [step] = instruction(main, 0x4dea, [0x0640, null], "a column's bytes (addi.w)");
  const [end] = instruction(main, 0x4dee, [0xb07c, null], "the columns' end (cmp.w)");
  instruction(main, 0x48b2, [0x2d40, 0x080c], "its scroll cleared at the race's start (move.l to $80C)");
  if (step! !== 2 * rows || end! % step!) throw romDiffers("The bank's columns are not its rows' words");
  return layerBand(main, tiles, time, {
    columns: end! / step!,
    rows,
    top: last + 1 - rows,
    middle: SCREEN_WIDTH / 2,
    wordAt: (c, r) => word(main, table + c * step! + 2 * (rows - 1 - r)),
  });
}
