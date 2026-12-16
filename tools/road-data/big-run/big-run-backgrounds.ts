/**
 * BIG RUN's skies ([BIG RUN road data](../../../docs/big-run-road-data.md#its-skies)): the JALECO board's
 * (`jaleco/ms1-skies`), read where its programs hold them.
 */
import type { BoardSkies } from '../jaleco/ms1-skies.js';

/** The stages. */
export const STAGES = 6;

/**
 * Where BIG RUN's programs read its skies: plane 0's scenes from M 0x9274 (their records' size at 0x92F6), plane 1's
 * from 0x8E20 (0x8EC8); the planes' tile words at 0x90000 and 0x94000, a tile's palette entry four bits (MAME's
 * description); the sky's rows from the second road CPU's table (R2 0xEB8); each plane's scene's steps loaded at M
 * 0x9318 and 0x8EEA and taken at 0x94F8 and 0x90AC by the road position at 0xF2A26 (their rests not yet laid).
 */
export const BIG_RUN_SKIES: BoardSkies = Object.freeze({
  scenes: Object.freeze([0x9274, 0x8e20] as const),
  sizes: Object.freeze([0x92f6, 0x8ec8] as const),
  planeRam: Object.freeze([0x90000, 0x94000] as const),
  rows: 0xeb8,
  entryBits: 4,
  steps: Object.freeze([0x9318, 0x8eea] as const),
  nextStep: Object.freeze([0x94f8, 0x90ac] as const),
  position: 0xf2a26,
});
