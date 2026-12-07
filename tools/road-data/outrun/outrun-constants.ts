/**
 * OUTRUN's own constants and fixed rules, each with its reason
 * ([OUTRUN road data](../../../docs/outrun-road-data.md#outruns-constants)): the conversion's choices. What the ROMs hold is
 * read where it is used.
 */
import { ROAD_HALF } from '../out-run-hardware/constants.js';
import type { RoadPicture } from '../shared/two-roads.js';

/** The stages by number: their names on the original's map and their Sections' names. */
export const OUTRUN_NAMES: ReadonlyMap<number, string> = new Map([
  [0x3c, 'COCONUT BEACH'],
  [0x1e, "DEVIL'S CANYON"],
  [0x3b, 'GATEWAY'],
  [0x20, 'CLOUDY MOUNTAIN'],
  [0x2f, 'ALPS'],
  [0x2a, 'DESERT'],
  [0x2d, 'SEASIDE TOWN'],
  [0x35, 'WHEAT FIELD'],
  [0x33, 'OLD CAPITAL'],
  [0x21, 'WILDERNESS'],
  [0x32, 'LAKESIDE'],
  [0x23, 'AUTOBAHN'],
  [0x38, 'DESOLATION HILL'],
  [0x22, 'DEATH VALLEY'],
  [0x26, 'VINEYARD'],
]);

/**
 * One of OUTRUN's roads: its course id and the side each fork takes. Every road begins at COCONUT BEACH's GO, the map's
 * first row's one stage, and takes a fork at each of the four rows after it to a stage of the last row (`LAST_ROW`) and
 * its goal.
 */
export interface OutrunRoute {
  readonly id: string;
  /** Each fork's side, left (L) or right (R), in order: `LAST_ROW` of them. */
  readonly forks: string;
}
/**
 * The six roads to the goals, each by its forks' sides (K, 2026-12-02): together they run 18 of the map's 20 fork
 * pieces, the most six roads can, each stage of the third row is run by two, and no road changes sides more than once.
 */
export const OUTRUN_ROUTES: readonly OutrunRoute[] = Object.freeze([
  { id: 'outrun-a', forks: 'LLLL' },
  { id: 'outrun-b', forks: 'RLLL' },
  { id: 'outrun-c-left', forks: 'LLRR' },
  { id: 'outrun-c-right', forks: 'RRLL' },
  { id: 'outrun-d', forks: 'LRRR' },
  { id: 'outrun-e', forks: 'RRRR' },
]);
/** The original's map's last row, the fifth, whose stages end in the goals: a road's forks are as many. */
export const LAST_ROW = 4;

/**
 * One road's lines and edge bands across from its centre, as the road ROM's nearest line (row 255 of `opr-10185`, 1 px
 * a unit, its centre at 252) draws them, each side alike: the inner lines 8 wide about 212/3 (pixel value 1), the outer
 * lines from 206 to 218 (1) and the edge band from 228 to 250 (2); between them the surface (0), the shoulder from 218
 * to 228 among it. The centre line, 8 wide at 0, is the surface's color on every stage and is not drawn. Each edge with
 * the paint to its right.
 */
const INNER = [212 / 3 - 4, 212 / 3 + 4] as const;
export const OUTRUN_ROAD: RoadPicture = [
  { at: -ROAD_HALF, right: 'edge' },
  { at: -228, right: 'surface' },
  { at: -218, right: 'line' },
  { at: -206, right: 'surface' },
  { at: -INNER[1], right: 'line' },
  { at: -INNER[0], right: 'surface' },
  { at: INNER[0], right: 'line' },
  { at: INNER[1], right: 'surface' },
  { at: 206, right: 'line' },
  { at: 218, right: 'surface' },
  { at: 228, right: 'edge' },
  { at: ROAD_HALF, right: 'outside' },
];
/** The centre line's half width: the road ROM draws it, the surface's color on every stage, and the picture does not. */
export const CENTRE_LINE = 4;
/** The road's material: the ROMs hold none, so K's (2026-10-25). */
export const ROAD_MATERIAL = 'ASPHALT';
/** The ground's material beyond the road: the ROMs hold none, so K's (2026-10-25). */
export const GROUND_MATERIAL = 'SAND';
