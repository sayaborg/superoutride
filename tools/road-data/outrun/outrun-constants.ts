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

/** One of OUTRUN's roads: its course id, where it starts and the side each fork takes. */
export interface OutrunRoute {
  readonly id: string;
  /**
   * Its start on the road from beyond the map into its first stage, a fork piece as the other side takes it (K,
   * 2026-10-24 and 2026-12-01): L into its first row's top stage, R into its bottom one; none, COCONUT BEACH's GO. A road
   * begins on the row as many rows before the map's last (`LAST_ROW`) as it has forks.
   */
  readonly start?: 'L' | 'R';
  /** Each fork's side, left (L) or right (R), in order. */
  readonly forks: string;
}
/** The six LONG roads and six SHORT ones to the goals, each by its start and its forks' sides (K, 2026-10-24). */
export const OUTRUN_ROUTES: readonly OutrunRoute[] = Object.freeze([
  { id: 'outrun-a', forks: 'LLLL' },
  { id: 'outrun-b', forks: 'LRLL' },
  { id: 'outrun-c-left', forks: 'LRRL' },
  { id: 'outrun-c-right', forks: 'RLLR' },
  { id: 'outrun-d', forks: 'RLRR' },
  { id: 'outrun-e', forks: 'RRRR' },
  { id: 'outrun-short-a', start: 'L', forks: 'LL' },
  { id: 'outrun-short-b', start: 'L', forks: 'LR' },
  { id: 'outrun-short-c-left', start: 'L', forks: 'RR' },
  { id: 'outrun-short-c-right', start: 'R', forks: 'LL' },
  { id: 'outrun-short-d', start: 'R', forks: 'RL' },
  { id: 'outrun-short-e', start: 'R', forks: 'RR' },
]);
/**
 * RENDEZVOUS in OUTRUN's roads (K, 2026-12-01): the six LONG roads' forks, each road started as a SHORT road is, on the
 * road from beyond the map into COCONUT BEACH, its own road the left one and the road coming in at 362 the right (L, as
 * into DESERT), so that every stage, the first too, begins where two roads join.
 */
export const RENDEZVOUS_ROUTES: readonly OutrunRoute[] = Object.freeze([
  { id: 'rendezvous-in-outrun-a', start: 'L', forks: 'LLLL' },
  { id: 'rendezvous-in-outrun-b', start: 'L', forks: 'LRLL' },
  { id: 'rendezvous-in-outrun-c-left', start: 'L', forks: 'LRRL' },
  { id: 'rendezvous-in-outrun-c-right', start: 'L', forks: 'RLLR' },
  { id: 'rendezvous-in-outrun-d', start: 'L', forks: 'RLRR' },
  { id: 'rendezvous-in-outrun-e', start: 'L', forks: 'RRRR' },
]);
/**
 * The roads the conversion raises, each set with the title its documents' names begin by (`routeName`): OUTRUN's own,
 * then RENDEZVOUS in OUTRUN's, RENDEZVOUS alone within a document name's 21 code units (its display name, RENDEZVOUS IN
 * OUTRUN A, is its course texts').
 */
export const OUTRUN_ROAD_SETS: readonly { readonly title: string; readonly routes: readonly OutrunRoute[] }[] =
  Object.freeze([
    { title: 'OUTRUN', routes: OUTRUN_ROUTES },
    { title: 'RENDEZVOUS', routes: RENDEZVOUS_ROUTES },
  ]);
/** The original's map's last row, the fifth, whose stages end in the goals. */
export const LAST_ROW = 4;
/** The map's row a SHORT road starts in, the third: its top stage is column 0, its bottom one column 2. */
export const SHORT_ROW = 2;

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
