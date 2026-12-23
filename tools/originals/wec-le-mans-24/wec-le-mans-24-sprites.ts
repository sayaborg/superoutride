/**
 * WEC LE MANS 24's sprites' tables ([WEC LE MANS 24 road
 * data](../../../docs/originals/wec-le-mans-24/road-data.md#its-sprites)): its pictures, each a list of sizes its main
 * program draws one of (M 0x819C), and its colours, each a colour code's fourteen pens at a time of day, which its main
 * program puts in a sprite's palette (M 0x46CA).
 */
import { long, sword, word } from '../cpu/program-words.js';
import { romDiffers } from '../shared/conversion-errors.js';
import { rgb555Of } from '../konami/gx602-palette.js';
import { spritePicture } from '../konami/gx602-sprites.js';

/** The long at which the main program holds its pictures' table, and how many pictures it draws (M 0x8320). */
const PICTURES_AT = 0x30000;
export const PICTURES = 0x1b5;

/** One size of a picture: its pens across and down, and its sprite address (the board's bank and address). */
export interface PictureSize {
  readonly width: number;
  readonly height: number;
  readonly address: number;
}

/** A picture: its width at its scale's unit (its sizes' reference), and its sizes in its table's order. */
export interface Picture {
  readonly width: number;
  readonly sizes: readonly PictureSize[];
}

/** A size's sprite address: its bank's low four bits over its address's low 15 (its bit 15 the board's mirror). */
const ADDRESS_BITS = 15;
const BANKS = 16;

/** Picture `picture` of the main program `main`. */
export function picture(main: Uint8Array, picture: number): Picture {
  if (!(Number.isInteger(picture) && picture >= 0 && picture < PICTURES))
    throw romDiffers(`WEC LE MANS 24 draws pictures 0 to 0x${(PICTURES - 1).toString(16)}`);
  const table = long(main, PICTURES_AT);
  const at = table + sword(main, table + 2 * picture);
  const sizes = Array.from({ length: word(main, at) + 1 }, (_, k) => {
    const level = at + 4 + 8 * k;
    const [bank, address] = [word(main, level + 4), word(main, level + 6)];
    if (address >> ADDRESS_BITS) throw romDiffers(`Picture 0x${picture.toString(16)}'s address sets its mirror bit`);
    return Object.freeze({
      width: word(main, level),
      height: word(main, level + 2),
      address: ((bank % BANKS) << ADDRESS_BITS) | address,
    });
  });
  return Object.freeze({ width: word(main, at + 2), sizes: Object.freeze(sizes) });
}

/** The pens of a picture's size, row by row, from the sprite pens `pens`. */
export const sizePens = (pens: Uint8Array, size: PictureSize): Uint8Array =>
  spritePicture(pens, size.address, size.width, size.height);

/** The longs at which the main program holds its colours' offsets and their pens (M 0x46EA, M 0x4704). */
const OFFSETS_AT = 0xd010;
const PENS_AT = 0xd014;
/** Colour codes, times of day a code holds, and the pens a colour gives: 1 to 14 (0 and 15 are not drawn). */
export const COLOUR_CODES = 256;
export const TIMES = 8;
const PENS = 14;

/** The RGB555 colours of pens 1 to 14 of colour code `code` at time of day `time` in the main program `main`. */
export function colours(main: Uint8Array, code: number, time: number): readonly number[] {
  if (!(
    Number.isInteger(code) &&
    code >= 0 &&
    code < COLOUR_CODES &&
    Number.isInteger(time) &&
    time >= 0 &&
    time < TIMES
  ))
    throw romDiffers(`WEC LE MANS 24's colours are codes 0 to ${COLOUR_CODES - 1} at times 0 to ${TIMES - 1}`);
  const offset = word(main, long(main, OFFSETS_AT) + 2 * (TIMES * code + time));
  const pens = long(main, PENS_AT) + offset + 2;
  return Object.freeze(Array.from({ length: PENS }, (_, k) => rgb555Of(word(main, pens + 2 * k))));
}
