/**
 * OUTRUN's road across ([OUTRUN road data](../../../docs/originals/outrun/road-data.md#cross-section)): one road's
 * lines and edges as the road ROM draws them (`two-roads` draws two together and lays the lanes driven over two of
 * them). Every amount is in road units, across from the roads' middle, positive right.
 */
import { instruction } from '../cpu/program-words.js';
import type { RomSet } from '../shared/rom-set.js';
import { LANE_METRES } from '../shared/shared-constants.js';
import { checkRoadPicture, lanesOverTwoRoads } from '../shared/two-roads.js';
import { nearestRoadLine } from '../out-run-hardware/road-line.js';
import { OUTRUN_ROAD_ROM } from './outrun-rom.js';
import { OUTRUN_ROAD, CENTRE_LINE } from './outrun-constants.js';

/** The road width at the game's start, units: `move.w #$1C2, $260314` at 0x8402 and 0xB4E4, checked alike. */
export function readStartWidth(main: Uint8Array): number {
  const [width] = instruction(main, 0x8402, [0x33fc, null, 0x0026, 0x0314], "the start's width (move.w #$1C2)");
  instruction(main, 0xb4e4, [0x33fc, width!, 0x0026, 0x0314], "the start's width again (move.w #$1C2)");
  return width!;
}

/**
 * The lanes driven over two roads (`lanesOverTwoRoads`): the lane lines' middle 71, the lane between them 142 units
 * and the outer lanes 141, to the outer lines' middle at 212, where the roads keep their lanes; the median from 250,
 * where the ground shows, its rule's widths 71, 250 and 288.
 */
const LANES = lanesOverTwoRoads(OUTRUN_ROAD);
export const { lanes: drivenLanes, centreLaneAt, breaks: LANE_RULE_WIDTHS, inside: CENTRE_INSIDE } = LANES;
/** An outer lane, from an inner line's middle to an outer line's, 141 units. */
export const LANE = LANES.outer;
/** A road's middle lane, between its inner lines' middles, 142 units. */
export const MIDDLE_LANE = 2 * LANES.line;

/**
 * Metres a road unit, its scale across ([4. Length and
 * time](../../../docs/originals/raising-an-original.md#4-length-and-time)): its road is a public road whose middle lies
 * within a lane, between its inner lines' middles, 142 units, a lane (`LANE_METRES`).
 */
export const UNIT_METRES = LANE_METRES / MIDDLE_LANE;

/** Check the road's picture against the road ROM's nearest line (`checkRoadPicture`), but on the centre line. */
export const checkRoadRom = (set: RomSet) =>
  checkRoadPicture(
    nearestRoadLine(set.data(OUTRUN_ROAD_ROM)),
    `The road ROM ${OUTRUN_ROAD_ROM.name}`,
    OUTRUN_ROAD,
    CENTRE_LINE,
  );
