/**
 * FINAL LAP 2's skies ([FINAL LAP 2 road data](../../../docs/final-lap-2-road-data.md#its-skies)): its back layer,
 * face 0's picture and ground as the master lays them, and its front, face 1's band, a section's columns as the slave
 * draws them, each in its course's colors, laid as a section's sky.
 */
import { instruction, word } from '../cpu/program-words.js';
import { romDiffers } from '../shared/conversion-errors.js';
import { TRANSPARENT, type SkyBands, type SkyLayer } from '../shared/sky-baking.js';
import { HIDDEN, LAYER_TILE, layerColors, layerTilePixels } from '../namco-system-2/tiles.js';
import type { FinalLap2 } from './final-lap-2-rom.js';
import { inData, INTERVAL_UNITS, long, readPaletteLoad } from './final-lap-2-road.js';
import { BACK_REPEATS, BACK_ROWS, FRONT_ROWS } from './final-lap-2-constants.js';

/** A layer's tile map: 64 tiles a row, 64 rows, a word a tile. */
const MAP_TILES = 64;
const MAP_ROW_BYTES = 2 * MAP_TILES;
const MAP_PIXELS = MAP_TILES * LAYER_TILE;
/** The back layer's pixels: its picture's `BACK_REPEATS` times. */
export const BACK_WIDTH = MAP_PIXELS * BACK_REPEATS;
/** A section's list among a block's first 16 words; a list's end. */
const SECTIONS = 16;
const LIST_END = 0xffff;

/** A course's colors, `register`'s 256 from the race's palette set for course `c` (the master's 0x52A8). */
export function layerPalette(p: FinalLap2, c: number, register: number): number[] {
  const [set] = instruction(
    p.master,
    0x52a8,
    [0x3039, 0x0040, 0xd000, 0x0240, 0x0003, 0x0640, null, 0x6100, 0xe492],
    "the race's palette set",
  );
  instruction(p.master, 0x3750, [0x4bf9, 0x0000, 0x37d4], "the palette sets' lists");
  return readPaletteLoad(p, long(p.master, 0x37d4 + 8 * (c + set!) + 4), layerColors(register));
}

/**
 * A layer's pixels from tile words, `words[row][column]`, in `colors`: RGB555, or `TRANSPARENT` where hidden or where a
 * column has no word (`null`).
 */
function layerPixels(
  p: FinalLap2,
  words: readonly (readonly (number | null)[])[],
  colors: readonly number[],
): Int32Array {
  const width = words[0]!.length * LAYER_TILE;
  const pixels = new Int32Array(width * words.length * LAYER_TILE).fill(TRANSPARENT);
  const tiles = new Map<number, Int16Array>();
  words.forEach((row, r) =>
    row.forEach((w, column) => {
      if (w === null) return;
      let tile = tiles.get(w);
      if (!tile) tiles.set(w, (tile = layerTilePixels(p.characters, p.tileMask, w)));
      for (let y = 0; y < LAYER_TILE; y++)
        for (let x = 0; x < LAYER_TILE; x++) {
          const pen = tile[y * LAYER_TILE + x]!;
          pixels[(r * LAYER_TILE + y) * width + column * LAYER_TILE + x] = pen === HIDDEN ? TRANSPARENT : colors[pen]!;
        }
    }),
  );
  return pixels;
}

/**
 * The back layer's tile words: face 0 as the master's 0x2E1E lays it, its picture's rows 60 to 63 and 0 to 13 a run
 * of tiles from course c's first (its table at 0x2F3C), 64 a row, then rows 14 to 27 one tile each, the codes that
 * follow; and its color register (its 0x2E80).
 */
function backWords(p: FinalLap2, c: number) {
  const [register] = instruction(p.master, 0x2e80, [0x33fc, null, 0x0042, 0x0030], "face 0's colors");
  instruction(p.master, 0x2ee0, [0x303b, 0x005a], "face 0's first tiles");
  const [pictureFirst, pictureWords] = instruction(
    p.master,
    0x2ee4,
    [0x41f9, 0x0040, null, 0x3e3c, null],
    "face 0's picture from row 60",
  );
  const [restWords] = instruction(p.master, 0x2ef6, [0x41f9, 0x0040, 0x0000, 0x3e3c, null], "face 0's picture on");
  const [groundRows, groundColumns] = instruction(
    p.master,
    0x2f08,
    [0x3e3c, null, 0x323c, null, 0x30c0],
    "face 0's ground",
  );
  const { first, picture, ground } = BACK_ROWS;
  if (
    pictureFirst! !== first * MAP_ROW_BYTES ||
    pictureWords! + 1 + restWords! + 1 !== picture * MAP_TILES ||
    groundRows! + 1 !== ground ||
    groundColumns! + 1 !== MAP_TILES
  )
    throw romDiffers("Face 0's rows are not `BACK_ROWS`");
  const start = word(p.master, 0x2f3c + 2 * c);
  const rows = Array.from({ length: picture }, (_, r) =>
    Array.from({ length: MAP_TILES }, (_, x) => start + MAP_TILES * r + x),
  );
  for (let r = 0; r < ground; r++) rows.push(new Array<number>(MAP_TILES).fill(start + MAP_TILES * picture + r));
  return { rows, register: register! };
}

/**
 * Course c's front as the programs draw it: its block of lists (the slave's 0x2030: its block for the course from its
 * 0xB016, a section's list at its offset among the block's first 16 words, a column's id the word at its section's
 * list's index, its tile words from 0x212000 + 16 × the id, a word a row of face 1's rows 8 to 15), face 1's color
 * register (the master's 0x2E90), and its sections' starts, positions of the lap (the master's 0x64E0: a word each from
 * the long at 0x157D2 + 4c, the position over 4 where the next section begins, 0 ending it; section 0 from position 0).
 */
export function finalLap2Front(p: FinalLap2, c: number) {
  const [register] = instruction(p.master, 0x2e90, [0x33fc, null, 0x0042, 0x0032], "face 1's colors");
  const [tableHigh, tableLow] = instruction(p.slave, 0x2030, [0x41f9, null, null], "the front's lists");
  const [columnsHigh, columnsLow, rowAt] = instruction(
    p.slave,
    0x2064,
    [0x41f9, null, null, 0x0280, 0x0000, 0xffff, 0xe988, 0xd1c0, 0x43f9, 0x0040, null],
    "a front column's tiles",
  );
  const [rows, stride] = instruction(p.slave, 0x2088, [null, 0x3298, 0xd2fc, null], "a front column's rows");
  if (rowAt! !== 0x2000 + FRONT_ROWS.first * MAP_ROW_BYTES || rows! !== 0x7e00 + FRONT_ROWS.count - 1)
    throw romDiffers("Face 1's band is not `FRONT_ROWS`");
  if (stride! !== MAP_ROW_BYTES) throw romDiffers("A front column's rows are not a map row apart");
  const [startsHigh, startsLow] = instruction(
    p.master,
    0x64e0,
    [0x2239, 0x0040, 0x9014, 0xe489, 0x49f9, null, null, 0x3039, 0x0040, 0xd000, 0xe548, 0x2874, 0x0000],
    "the front's sections",
  );
  instruction(p.master, 0x64fa, [0x3039, 0x0040, 0x9060, 0xd040, 0x3034, 0x0000, 0x6712], "a section's change");
  const block = inData(p, long(p.slave, ((tableHigh! << 16) | tableLow!) + 4 * c));
  const columns = inData(p, (columnsHigh! << 16) | columnsLow!);
  const offsets = Array.from({ length: SECTIONS }, (_, k) => word(p.data, block + 2 * k));
  // The lists lie from the offsets' end to the last list's end.
  let end = block + Math.max(...offsets);
  while (word(p.data, end) !== LIST_END) end += 2;
  const starts = [0];
  for (let at = long(p.master, ((startsHigh! << 16) | startsLow!) + 4 * c); word(p.master, at) !== 0; at += 2)
    starts.push(4 * word(p.master, at));
  return {
    register: register!,
    /** Each section's start, a position of the lap, section 0's at 0. */
    starts,
    /** Section `section`'s list: its offset in the block. */
    list: (section: number) => offsets[section]!,
    /** The lists' words, from the end of the block's offsets to the last list's end. */
    listed: (end - block) / 2 - SECTIONS,
    /** Section `section`'s index `index`'s address, or none (`null`) outside the lists or on their end. */
    address: (section: number, index: number) => {
      const at = block + offsets[section]! + 2 * index;
      return at >= block + 2 * SECTIONS && at < end && word(p.data, at) !== LIST_END ? at : null;
    },
    /** The tile words, a row each, of the columns whose ids lie at `addresses`, a column none where its address is. */
    words: (addresses: readonly (number | null)[]) =>
      Array.from({ length: FRONT_ROWS.count }, (_, r) =>
        addresses.map((at) => (at === null ? null : word(p.data, columns + 16 * word(p.data, at) + 2 * r))),
      ),
  };
}
export type FinalLap2Front = ReturnType<typeof finalLap2Front>;

/**
 * How the front moves: the master's 0x6560 adds the curve table's value under the car times its advance (`$108(a6)`,
 * the position's gain a frame) to a sum each frame and scrolls face 1 by three quarters of the sum over 512, pixels;
 * the slave's 0x1FBC draws a column each 8 pixels the scroll moves, the index's at the right edge (0x2030) and the
 * index less 41's at the left (0x2096); the master's 0x652E sets the index to 38 where the lap's section 0 begins again.
 * So an interval of the curve table, its value v, moves the front v × 256 × 3 / 4 / 512 / 8 columns, the index
 * growing as the road turns right; the screen's middle lies midway between the edges' columns, 20 left of the index.
 */
export function frontMotion(p: FinalLap2) {
  instruction(
    p.master,
    0x6560,
    [0x3028, 0x002a, 0xc1ee, 0x0108, 0xd0b9, 0x0040, 0x9050, 0x23c0, 0x0040, 0x9050, 0xe080, 0xe280],
    "the front's scroll sum",
  );
  const [share] = instruction(p.master, 0x6578, [0x3200, 0xc1fc, null, 0xe480], "the front's share");
  const [pixels] = instruction(p.slave, 0x1fbc, [0x0c79, null, 0x0040, 0x9058], "a front column's pixels");
  const [left] = instruction(p.slave, 0x20c4, [0x0440, null], "the left edge's column");
  const [line] = instruction(p.master, 0x652e, [0x33fc, null, 0x0040, 0x9062], 'the index at the line');
  return {
    /** Columns a curve table interval's value moves the front. */
    columnsAValue: (INTERVAL_UNITS * share!) / 4 / 512 / pixels!,
    /** The index less the column whose middle the screen's middle shows, by the edges' columns' middles. */
    middle: (left! - 1) / 2,
    /** The columns the screen's left edge lies left of the index. */
    left: left!,
    /** The index where the lap's section 0 begins. */
    line: line!,
  };
}

/**
 * Where the front's bottom row lies, rows below the horizon: the master's 0x65A6 sets face 1's y scroll 0xF0 less the
 * horizon's row and face 0's one more, MONACO's (course 1) face 1 sixteen more than the others', so that, the two
 * layers' display offsets the same, the band's top lies (its first row less the picture's, in pixels, plus face 0's y
 * less face 1's) below the picture's top, the picture's last row the last above the horizon.
 */
function frontBottom(p: FinalLap2, c: number): number {
  const [monaco, monacoMore] = instruction(
    p.master,
    0x65b4,
    [
      0x0640,
      0x00f0,
      0x33c0,
      0x0040,
      0x9026,
      0x5240,
      0x33c0,
      0x0040,
      0x9022,
      0x0c79,
      null,
      0x0040,
      0xd000,
      0x660a,
      0x0640,
      null,
    ],
    "the faces' y scrolls",
  );
  // Face 1's y less face 0's: −1, or MONACO's face 0's + 0xF.
  const later = c === monaco! ? monacoMore! : -1;
  const top = ((((FRONT_ROWS.first - BACK_ROWS.first) * LAYER_TILE - later) % MAP_PIXELS) + MAP_PIXELS) % MAP_PIXELS;
  return top + FRONT_ROWS.count * LAYER_TILE - 1 - BACK_ROWS.picture * LAYER_TILE;
}

/** One color of `pixels`' row `row` (of `width`), which must be one color, the ramp's. */
function rowColor(pixels: Int32Array, width: number, row: number, what: string): number {
  const color = pixels[row * width]!;
  for (let x = 0; x < width; x++)
    if (pixels[row * width + x] !== color || color === TRANSPARENT) throw romDiffers(`${what} is not one color`);
  return color;
}

/**
 * Course c's ground's color: its back layer's last row's, one color, which its sky's ramp takes below the back layer
 * and its ground beyond the road's picture takes (K, 2026-11-05).
 */
export function groundColor(p: FinalLap2, c: number): number {
  const back = backWords(p, c);
  const pixels = layerPixels(p, back.rows, layerPalette(p, c, back.register));
  return rowColor(pixels, MAP_PIXELS, back.rows.length * LAYER_TILE - 1, "The ground's last row");
}

/**
 * Course c's sky bands with its front's `columns` (their ids' addresses, `finalLap2Front`, a column none where none),
 * `middle` the front's pixel the screen's middle shows at the line's heading: its back layer, face 0's picture and
 * ground three times a turn, its bottom row the ground's last, its middle 0; its front over it; over the picture's top
 * row's color above them and below the back layer its last row's.
 */
export function finalLap2Sky(
  p: FinalLap2,
  c: number,
  front: FinalLap2Front,
  columns: readonly (number | null)[],
  middle: number,
): SkyBands {
  const back = backWords(p, c);
  const backTile = layerPixels(p, back.rows, layerPalette(p, c, back.register));
  const backWidth = BACK_WIDTH;
  const height = back.rows.length * LAYER_TILE;
  const backPixels = new Int32Array(backWidth * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < backWidth; x++) backPixels[y * backWidth + x] = backTile[y * MAP_PIXELS + (x % MAP_PIXELS)]!;
  const backLayer: SkyLayer = {
    width: backWidth,
    pixels: backPixels,
    bottom: BACK_ROWS.ground * LAYER_TILE - 1,
  };
  const frontLayer: SkyLayer = {
    width: columns.length * LAYER_TILE,
    pixels: layerPixels(p, front.words(columns), layerPalette(p, c, front.register)),
    bottom: frontBottom(p, c),
  };
  const ramp = {
    rows: [rowColor(backPixels, backWidth, 0, "The picture's top row")],
    below: groundColor(p, c),
  };
  return {
    layers: [
      { ...backLayer, middle: 0 },
      { ...frontLayer, middle },
    ],
    facing: 0,
    ramp,
  };
}
