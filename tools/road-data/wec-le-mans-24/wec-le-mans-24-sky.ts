/**
 * WEC LE MANS 24's sky's bands ([WEC LE MANS 24 road data](../../../docs/wec-le-mans-24-road-data.md#its-sky)): its back
 * layer's clouds, as its main program lays them in a race on the back layer's page from the layer ROMs' tiles, each
 * found by the instructions that read it.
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

/**
 * The back layer's clouds (M 0x4AD4): its rows, from its table at the long the program loads (`lea`), each 0x100 bytes,
 * a tile word a column, laid on its page from the row it loads (`lea`), as many as its count (`moveq`) plus one. Each
 * row's scroll at the race's start is its speed word times the turn the program sets then (M 0x4888, `move.w` to
 * $E4) over 65,536, over 16 pixels (M 0x4B36); the board shows a layer's pixel its scroll plus the program's offset (M
 * 0x4816, 0xB0) less the board's (MAME's description, 0xB0) at the screen's left: its middle column that plus half the
 * screen. Its tiles' groups take their palette from the colour code of their number (M 0x4502, M 0x462A): the code's
 * words after its first, at `time`. Its vertical scroll is 0 in a race (M 0x4900), so its rows lie on the screen's.
 */
export function cloudBand(main: Uint8Array, tiles: Uint8Array, time: number): SkyBand {
  const [high, low] = instruction(main, 0x4ad4, [0x49f9, null, null], "the clouds' table (lea)");
  const [pageHigh, pageLow] = instruction(main, 0x4ada, [0x4bf9, null, null], "the clouds' first row's place (lea)");
  const [rowsLess] = instruction(main, 0x4b04, [null], "the clouds' rows less one (moveq)");
  instruction(main, 0x4b4c, [0xdafc, PAGE_ROW_BYTES], "a page's row (adda.w)");
  const [rowBytes] = instruction(main, 0x4b50, [0xd8fc, null], "a cloud row's bytes (adda.w)");
  const [turn] = instruction(main, 0x4888, [0x3d7c, null, 0x00e4], "the turn at the race's start (move.w to $E4)");
  instruction(main, 0x4b36, [0xe84a], "a row's scroll in pixels, its value over 16 (lsr.w #4)");
  if ((rowsLess! & 0xff00) !== 0x7e00) throw romDiffers("The clouds' row count is no moveq to d7");
  const rows = (rowsLess! & 0xff) + 1;
  const [speeds] = instruction(main, 0x4ae0, [0x41fa, null], "the rows' speeds at the race's start (lea)");
  instruction(main, 0x4900, [0x426e, 0x0112], "the back layer's vertical scroll cleared ($112)");
  const table = (high! << 16) | low!;
  const place = ((pageHigh! << 16) | pageLow!) - PAGES;
  const columns = rowBytes! / 2;
  const top = (place % PAGE_BYTES) / PAGE_ROW_BYTES;
  const speed = word(main, 0x4ae2 + speeds!);
  for (let row = 1; row < rows; row++)
    if (word(main, 0x4ae2 + speeds! + 2 * row) !== speed) throw romDiffers("The clouds' rows start at speeds apart");
  const scroll = ((speed * turn!) >> 16) >> 4;
  const width = columns * TILE;
  const pixels = new Int32Array(width * rows * TILE).fill(TRANSPARENT);
  const groups = new Map<number, number[]>();
  const coloursOf = (group: number) => {
    if (!groups.has(group)) groups.set(group, codeWords(main, group, time, 8).map(rgb555Of));
    return groups.get(group)!;
  };
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const tileWord = word(main, table + row * rowBytes! + 2 * column);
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
    bottom: (top + rows) * TILE - 1 - HORIZON_ROW,
    middle: (scroll + SCREEN_WIDTH / 2) % width,
  };
}
