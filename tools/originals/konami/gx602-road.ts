/**
 * The road layer of KONAMI's WEC LE MANS 24 board (GX602), its hardware as MAME's driver at 148ff819 describes it ([WEC
 * LE MANS 24 road data](../../../docs/originals/wec-le-mans-24/road-data.md#its-road)). Its two road ROMs answer 256
 * lines of 512 pixels, each a pen of 3 bits in three planes; the board's wiring, with no key, orders them ([Rules of
 * the originals](../../../docs/originals/README.md#rules-of-the-originals)). A line's pens take their colours from one
 * of two sets, picked by its row's colour word, and pens 3 and 4 are drawn again raised over the road, a kerb that
 * stands.
 */
import { romDiffers } from '../shared/conversion-errors.js';

/** The road picture: its lines and each line's pixels. */
export const ROAD_LINES = 256;
export const LINE_PIXELS = 512;
/** The road ROMs' bytes: 32 KiB and 16 KiB laid one after the other, three planes of 16 KiB. */
const ROAD_BYTES = 0xc000;
const PLANE_BYTES = 0x4000;
/**
 * The wiring of the road's address lines: bit 15 − k of a byte's place in the ROMs is bit `ADDRESS_LINES[k]` of its
 * address.
 */
const ADDRESS_LINES = Object.freeze([15, 14, 7, 12, 4, 2, 5, 6, 13, 8, 9, 11, 3, 10, 1, 0]);
/** A byte's pixels, left to right: the bit each takes, 7 less this. */
const PIXEL_BITS = Object.freeze([0, 7, 6, 5, 4, 3, 2, 1]);

/** The road picture's pens, `LINE_PIXELS` a line from line 0, from the road ROMs `roms` in their order. */
export function gx602RoadLines(roms: readonly Uint8Array[]): Uint8Array {
  const rom = new Uint8Array(ROAD_BYTES);
  let at = 0;
  for (const part of roms) rom.set(part, (at += part.length) - part.length);
  if (at !== ROAD_BYTES) throw romDiffers(`The road ROMs are not ${ROAD_BYTES} bytes`);
  const byte = (address: number) => {
    let place = 0;
    ADDRESS_LINES.forEach((line, k) => (place |= ((address >> line) & 1) << (15 - k)));
    return rom[place]!;
  };
  const pens = new Uint8Array(ROAD_LINES * LINE_PIXELS);
  for (let address = 0; address < PLANE_BYTES; address++) {
    const planes = [byte(address), byte(PLANE_BYTES + address), byte(2 * PLANE_BYTES + address)];
    for (let x = 0; x < 8; x++) {
      const bit = 7 - PIXEL_BITS[x]!;
      pens[8 * address + x] =
        (((planes[2]! >> bit) & 1) << 2) | (((planes[1]! >> bit) & 1) << 1) | ((planes[0]! >> bit) & 1);
    }
  }
  return pens;
}

/** A line's runs of one pen, left to right: each its first and last pixel and its pen. */
export function lineRuns(pens: Uint8Array, line: number): { from: number; to: number; pen: number }[] {
  const row = pens.subarray(line * LINE_PIXELS, (line + 1) * LINE_PIXELS);
  const runs: { from: number; to: number; pen: number }[] = [];
  row.forEach((pen, x) => {
    const last = runs.at(-1);
    if (last && last.pen === pen) last.to = x;
    else runs.push({ from: x, to: x, pen });
  });
  return runs;
}

/**
 * Each pen's palette entries in the two colour sets, the set its row's colour word's bit 0 picks: as the road lies
 * flat, a pen drawn raised takes its highest drawing's (pen 3 its top, pen 4 its middle).
 */
export const ROAD_PEN_ENTRIES: readonly (readonly [number, number])[] = Object.freeze([
  [0x3f1, 0x3f0],
  [0x3f3, 0x3f2],
  [0x3f5, 0x3f4],
  [0x3f7, 0x3f6],
  [0x3f9, 0x3f8],
  [0x3fb, 0x3fb],
  [0x3fd, 0x3fc],
  [0x7ff, 0x7fe],
]);
