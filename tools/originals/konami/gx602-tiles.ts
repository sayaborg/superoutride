/**
 * The tile layers of KONAMI's WEC LE MANS 24 board (GX602), its hardware as MAME's driver at 148ff819 describes it
 * ([WEC LE MANS 24 road data](../../../docs/originals/wec-le-mans-24/road-data.md#its-sky)). Its three layer ROMs
 * answer tiles of 8 × 8 pixels, each a pen of 3 bits in three planes, the first ROM its bit 2, pen 0 not drawn; the
 * board's wiring, with no key, orders them ([Rules of the
 * originals](../../../docs/originals/README.md#rules-of-the-originals)). A tile word names its tile and its colours: a
 * group of 8 palette entries.
 */
import { romDiffers } from '../shared/conversion-errors.js';

/** A tile's side in pixels. */
export const TILE = 8;
/** The layer ROMs' bytes: three of 32 KiB laid one after the other, a plane each. */
const LAYER_BYTES = 0x18000;
const PLANE_BYTES = 0x8000;
/**
 * The wiring of the layers' address lines: bit 16 − k of a byte's place in the ROMs is bit `ADDRESS_LINES[k]` of its
 * address.
 */
const ADDRESS_LINES = Object.freeze([16, 15, 12, 7, 14, 4, 2, 5, 6, 13, 8, 9, 11, 3, 10, 1, 0]);
/** A byte's pixels, left to right: the bit each takes, 7 less this. */
const PIXEL_BITS = Object.freeze([0, 7, 6, 5, 4, 3, 2, 1]);

/** The tiles' pens, 64 a tile row by row from tile 0, from the layer ROMs `roms` in their order. */
export function gx602TilePens(roms: readonly Uint8Array[]): Uint8Array {
  const rom = new Uint8Array(LAYER_BYTES);
  let at = 0;
  for (const part of roms) rom.set(part, (at += part.length) - part.length);
  if (at !== LAYER_BYTES) throw romDiffers(`The layer ROMs are not ${LAYER_BYTES} bytes`);
  const byte = (address: number) => {
    let place = 0;
    ADDRESS_LINES.forEach((line, k) => (place |= ((address >> line) & 1) << (16 - k)));
    return rom[place]!;
  };
  // A plane's byte is a tile's row: the tile's 8 bytes from its number times 8.
  const pens = new Uint8Array(PLANE_BYTES * TILE);
  for (let address = 0; address < PLANE_BYTES; address++) {
    const planes = [byte(address), byte(PLANE_BYTES + address), byte(2 * PLANE_BYTES + address)];
    for (let x = 0; x < TILE; x++) {
      const bit = 7 - PIXEL_BITS[x]!;
      pens[TILE * address + x] =
        (((planes[0]! >> bit) & 1) << 2) | (((planes[1]! >> bit) & 1) << 1) | ((planes[2]! >> bit) & 1);
    }
  }
  return pens;
}

/** A tile word's tile, its bits 0–11. */
export const tileOf = (word: number) => word & 0xfff;

/** A tile word's group of 8 palette entries: its bits 12–15, plus 8 times its bits 8–11. */
export const tileGroup = (word: number) => ((word >> 5) & 0x78) + (word >> 12);
