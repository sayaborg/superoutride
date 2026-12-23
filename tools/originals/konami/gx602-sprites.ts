/**
 * The sprites of KONAMI's WEC LE MANS 24 board (GX602), its hardware as MAME's driver at 148ff819 describes it ([WEC LE
 * MANS 24 road data](../../../docs/originals/wec-le-mans-24/road-data.md#its-sprites)). Its sixteen sprite ROMs answer
 * one 2 MiB space of pixel bytes, each two 4-bit pens, the high one first, pens 0 and 15 not drawn. The board's wiring,
 * with no key, orders them ([Rules of the originals](../../../docs/originals/README.md#rules-of-the-originals)): the
 * space's address lines go to the ROMs' in another order, and a byte's bits 0–6 come reversed. A sprite's address is
 * its first pixel's index over 8; its picture is its width's pixels a row, row after row.
 */
import { romDiffers } from '../shared/conversion-errors.js';

/** The sprite ROMs, each 128 KiB, and the space they answer: 2 MiB of bytes, 4 Mi pens. */
export const SPRITE_ROMS = 16;
const ROM_BYTES = 0x20000;
const SPACE_BYTES = SPRITE_ROMS * ROM_BYTES;

/**
 * The wiring of the space's address lines: line k of a pixel byte's address drives bit `ADDRESS_LINES[k]` of its place in
 * the ROMs laid one after the other in their order (bits 17–20 the ROM, 0–16 its byte).
 */
const ADDRESS_LINES = Object.freeze([20, 19, 0, 1, 10, 3, 11, 9, 8, 13, 6, 5, 2, 4, 14, 7, 12, 15, 16, 17, 18]);

/** A pixel byte as the board reads a ROM's byte: its bit 7 kept, its bits 0–6 reversed. */
function pixelByte(rom: number): number {
  let out = rom & 0x80;
  for (let bit = 0; bit < 7; bit++) out |= ((rom >> bit) & 1) << (6 - bit);
  return out;
}

/** The pens of the sprite space, a byte a pen, from the sprite ROMs `roms` in their order. */
export function gx602SpritePens(roms: readonly Uint8Array[]): Uint8Array {
  if (roms.length !== SPRITE_ROMS || roms.some((rom) => rom.length !== ROM_BYTES))
    throw romDiffers(`The sprite ROMs are not ${SPRITE_ROMS} of ${ROM_BYTES} bytes`);
  const pens = new Uint8Array(2 * SPACE_BYTES);
  for (let at = 0; at < SPACE_BYTES; at++) {
    let place = 0;
    ADDRESS_LINES.forEach((line, k) => (place |= ((at >> k) & 1) << line));
    const byte = pixelByte(roms[place >> 17]![place & (ROM_BYTES - 1)]!);
    pens[2 * at] = byte >> 4;
    pens[2 * at + 1] = byte & 0xf;
  }
  return pens;
}

/** Pens a sprite's address counts in. */
export const ADDRESS_PENS = 8;

/** The pens a picture at sprite address `address`, `width` × `height`, holds row by row in the sprite pens `pens`. */
export function spritePicture(pens: Uint8Array, address: number, width: number, height: number): Uint8Array {
  const from = address * ADDRESS_PENS;
  if (from + width * height > pens.length)
    throw romDiffers(`The picture at sprite address 0x${address.toString(16)} lies past the sprite ROMs`);
  return pens.subarray(from, from + width * height);
}

/** Whether a sprite's pen is drawn: 0 and 15 are not. */
export const drawnPen = (pen: number): boolean => pen !== 0 && pen !== 15;
