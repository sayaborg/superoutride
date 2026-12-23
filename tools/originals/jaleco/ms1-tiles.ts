/**
 * The tile planes of JALECO's driving board, a Mega System 1 tile generator each ([CISCO HEAT road
 * data](../../../docs/originals/cisco-heat/road-data.md#its-board)): a plane of 16 × 16 tiles, each four tiles of 8 × 8
 * from its tile ROM (its code times 4, the left column's upper and lower, then the right's), 4 bits a pixel, the left
 * pixel of a byte its high nibble; a sky plane's tile word its tile in bits 0–11 and its palette entry in its top bits,
 * as many as its board's planes take (MAME's description: CISCO HEAT's five, bits 11–15, bit 11 in both, each scene's
 * loaded entries those its words' five bits name; BIG RUN's four, bits 12–15); pen 15 transparent. A tile past its
 * plane's ROM is the one its ROM's address lines reach, the tile taken modulo the ROM's tiles: CISCO HEAT's scenes take
 * tiles 2,048 to 4,095 of 2,048-tile ROMs, its tile 2,048 its blank tile 0.
 */

/** A plane's tile's pixels across and down, and the bytes of an 8 × 8 tile of its ROM. */
export const TILE = 16;
const SMALL = 8;
const SMALL_BYTES = (SMALL * SMALL) / 2;
/** The pen a plane does not draw. */
export const CLEAR_PEN = 15;

/** A sky plane's tile word's tile and its palette entry, its top `entryBits` bits. */
export const tileOf = (word: number, entryBits: number) => ({ tile: word & 0xfff, entry: word >> (16 - entryBits) });

/** The pen of pixel (`x`, `y`) of 16 × 16 tile `tile` of tile ROM `rom`. */
export function tilePen(rom: Uint8Array, tile: number, x: number, y: number): number {
  const small = 4 * (tile % (rom.length / (4 * SMALL_BYTES))) + (y >= SMALL ? 1 : 0) + (x >= SMALL ? 2 : 0);
  const byte = rom[small * SMALL_BYTES + (y % SMALL) * (SMALL / 2) + ((x % SMALL) >> 1)]!;
  return x % 2 === 0 ? byte >> 4 : byte & 0xf;
}
