/**
 * FINAL LAP 2's ROMs ([FINAL LAP 2 road data](../../../docs/originals/final-lap-2/road-data.md#final-lap-2s-rom-set)):
 * where they come from, which make its master's and slave's programs and its data, its road's color PROM, its settings'
 * default, its tile layers' characters and their mask, and its sprites.
 */
import { interleave } from '../cpu/program-words.js';
import type { RomSet, RomSource } from '../shared/rom-set.js';

/** Where FINAL LAP 2's ROMs come from: MAME's `finalap2` ([Development](../../../docs/guide/development.md#road-data-commands)). */
export const FINAL_LAP_2_ROMS: RomSource = Object.freeze({
  original: 'final-lap-2',
  sets: Object.freeze(['finalap2']),
});

/** The programs and the data: each a pair of ROMs of its words' even (high) and odd (low) bytes. */
export const FINAL_LAP_2_PROGRAM_ROMS = Object.freeze({
  master: {
    even: { name: 'fls2_mp0b.11d', size: 0x20000, crc: 0x97b48aae },
    odd: { name: 'fls2_mp1b.13d', size: 0x20000, crc: 0xc9f3e0e7 },
  },
  slave: {
    even: { name: 'fls1_sp0b.11k', size: 0x20000, crc: 0x8bf15d9c },
    odd: { name: 'fls1_sp1b.13k', size: 0x20000, crc: 0xc1a31086 },
  },
  data: {
    even: { name: 'fls2dat0.13s', size: 0x40000, crc: 0xf1af432c },
    odd: { name: 'fls2dat1.13p', size: 0x40000, crc: 0x8719533e },
  },
} as const);
/** The road's color PROM, and the settings' default, MAME's NVRAM. */
export const FINAL_LAP_2_ROAD_COLORS = Object.freeze({ name: 'fl1-3.5b', size: 0x100, crc: 0xd179d99a });
export const FINAL_LAP_2_SETTINGS = Object.freeze({ name: 'finalap2.nv', size: 0x2000, crc: 0xc7ae5d0a });
/** The tile layers' character ROMs, in their order (a tile word's bits 11 to 13 choose one), and the tiles' mask. */
export const FINAL_LAP_2_CHARACTER_ROMS = Object.freeze(
  [0x7bbda499, 0xac8940e5, 0x1756173d, 0x69032785, 0x8216cf42, 0xdc3e8e1c, 0x1ef4bdde, 0x53dafcde].map((crc, k) =>
    Object.freeze({ name: `fls2chr${k}`, size: 0x40000, crc }),
  ),
);
export const FINAL_LAP_2_TILE_MASK = Object.freeze({ name: 'fls2sha', size: 0x40000, crc: 0xf7b40a85 });
/**
 * The sprite ROMs, as K's zip names them: each its byte of a 32-bit word, the first four the sprites' first half and the
 * last four their second (MAME's `fls_obj-0.4c` to `fls_obj-7.6a`).
 */
export const FINAL_LAP_2_SPRITE_ROMS = Object.freeze(
  (
    [
      [0x3657dd7a, 0, 3],
      [0x8ac933fd, 0, 2],
      [0xe7b989e6, 0, 1],
      [0x4936583d, 0, 0],
      [0x3cebf419, 1, 3],
      [0x0959ed55, 1, 2],
      [0xd74ae0d3, 1, 1],
      [0x5ca68c93, 1, 0],
    ] as const
  ).map(([crc, half, byte], k) =>
    Object.freeze({ name: `fl2obj${2 * (k % 4) + half}`, size: 0x80000, crc, half, byte }),
  ),
);

/** Every ROM the conversion reads, in its order. */
export const FINAL_LAP_2_READ_ROMS = Object.freeze([
  ...Object.values(FINAL_LAP_2_PROGRAM_ROMS).flatMap((p) => [p.even, p.odd]),
  FINAL_LAP_2_ROAD_COLORS,
  FINAL_LAP_2_SETTINGS,
  ...FINAL_LAP_2_CHARACTER_ROMS,
  FINAL_LAP_2_TILE_MASK,
  ...FINAL_LAP_2_SPRITE_ROMS,
]);

/** Where the data ROMs lie in the programs' address space. */
export const DATA_BASE = 0x200000;

/** The sprites' memory: each sprite ROM's bytes every fourth byte from its byte, in its half. */
function spriteRegion(set: RomSet): Uint8Array {
  const region = new Uint8Array(2 * 4 * 0x80000);
  for (const rom of FINAL_LAP_2_SPRITE_ROMS) {
    const data = set.data(rom);
    const base = rom.half * 4 * rom.size + rom.byte;
    data.forEach((b, i) => (region[base + 4 * i] = b));
  }
  return region;
}

/**
 * The master's and slave's programs, the data, the road's color PROM, the settings, the tile layers' characters and
 * mask, and the sprites, from the ROM set.
 */
export function assembleFinalLap2(set: RomSet) {
  const pair = (p: { readonly even: Parameters<RomSet['data']>[0]; readonly odd: Parameters<RomSet['data']>[0] }) =>
    interleave(set.data(p.even), set.data(p.odd));
  const roms = FINAL_LAP_2_PROGRAM_ROMS;
  return {
    master: pair(roms.master),
    slave: pair(roms.slave),
    data: pair(roms.data),
    roadColors: set.data(FINAL_LAP_2_ROAD_COLORS),
    settings: set.data(FINAL_LAP_2_SETTINGS),
    characters: FINAL_LAP_2_CHARACTER_ROMS.map((rom) => set.data(rom)),
    tileMask: set.data(FINAL_LAP_2_TILE_MASK),
    sprites: spriteRegion(set),
  };
}
export type FinalLap2 = ReturnType<typeof assembleFinalLap2>;
