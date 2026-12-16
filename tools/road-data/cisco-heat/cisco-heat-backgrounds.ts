/**
 * CISCO HEAT's skies ([CISCO HEAT road data](../../../docs/cisco-heat-road-data.md#its-skies)): the JALECO board's
 * (`jaleco/ms1-skies`), read where its programs hold them.
 */
import type { BoardSkies } from '../jaleco/ms1-skies.js';

/** The stages. */
export const STAGES = 5;

/**
 * Where CISCO HEAT's programs read its skies: plane 0's scenes from M 0xA600 (their records' size at 0xA62E), plane 1's
 * from 0xA1A6 (0xA230); the planes' tile words at 0xA0000 and 0xA8000, a tile's palette entry five bits (MAME's
 * description); the sky's rows from the second road CPU's table (R2 0x1B80, the first's the same); each plane's scene's
 * steps loaded at M 0xA650 and 0xA252 and taken at 0xA804 and 0xA3F8 by the road position at 0xF0410.
 */
export const ciscoHeatSkies = (): BoardSkies =>
  Object.freeze({
    scenes: Object.freeze([0xa600, 0xa1a6] as const),
    sizes: Object.freeze([0xa62e, 0xa230] as const),
    planeRam: Object.freeze([0xa0000, 0xa8000] as const),
    rows: 0x1b80,
    entryBits: 5,
    steps: Object.freeze([0xa650, 0xa252] as const),
    nextStep: Object.freeze([0xa804, 0xa3f8] as const),
    position: 0xf0410,
  });
