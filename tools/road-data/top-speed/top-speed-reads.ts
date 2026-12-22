/**
 * What TOP SPEED's conversion reads of its ROMs beside its courses' records, each read and checked once: its programs,
 * its road's picture and colors, its things' art, and the scales its things stand by.
 */
import { LANE_METRES } from '../shared/shared-constants.js';
import type { RomSet } from '../shared/rom-set.js';
import { colorSets } from './top-speed-backgrounds.js';
import { topSpeedArt } from './top-speed-boards.js';
import { alternate, groundColor, lateralMetres } from './top-speed-road-across.js';
import { stripeWords, topSpeedForkPicture, topSpeedRoadColors, topSpeedRoadPicture } from './top-speed-road-picture.js';
import { assembleTopSpeedMain, assembleTopSpeedSub, assembleTopSpeedTiles } from './top-speed-rom.js';
import { assembleTopSpeedSprites } from './top-speed-sprites.js';
import { pixelLaterals } from './top-speed-things.js';

/** The standing things' size curve, the flat things', and P's lateral. */
export const STANDING_CURVE = 1;
export const FLAT_CURVE = 0;
export const P = 0x8000;

/** The set `set`'s reads. */
export function readTopSpeed(set: RomSet) {
  const main = assembleTopSpeedMain(set),
    sub = assembleTopSpeedSub(set),
    tiles = assembleTopSpeedTiles(set);
  const picture = topSpeedRoadPicture(main, tiles);
  const lanesAcross = 3 * LANE_METRES;
  const metresAcross = lateralMetres(sub);
  return {
    main,
    sub,
    tiles,
    art: topSpeedArt(main, sub, assembleTopSpeedSprites(set)),
    /** A stage's section's color set. */
    colorSet: colorSets(main),
    roadColors: topSpeedRoadColors(main),
    ground: groundColor(main),
    shade: alternate(main),
    words: stripeWords(main),
    /** The fork's pictures: the band at each half's P, and the gap's pixels at the nearest line. */
    fork: topSpeedForkPicture(main, tiles),
    pixelMetres: picture.pixelMetres,
    /** The picture's widths, metres: a line's half, the inner band within the lanes and beyond them, the edge beyond them. */
    across: {
      lineHalf: (picture.lines[1]!.right - picture.lines[1]!.left) / 2,
      innerIn: lanesAcross - picture.inner.left,
      innerOut: picture.inner.right - lanesAcross,
      edge: picture.edgeMetres,
    },
    metresAcross,
    /** Lateral `lateral` in metres right of P. */
    rightOfP: (lateral: number) => (lateral - P) * metresAcross,
    /** A pixel of a standing and of a flat thing at its size curve's full size, metres. */
    standingPixel: pixelLaterals(sub, STANDING_CURVE) * metresAcross,
    flatPixel: pixelLaterals(sub, FLAT_CURVE) * metresAcross,
  };
}
/** TOP SPEED's ROMs' reads. */
export type TopSpeedReads = ReturnType<typeof readTopSpeed>;
