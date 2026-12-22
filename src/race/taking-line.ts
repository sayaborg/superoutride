import { LINE, type createCourseLaneField } from './course-lane-field.js';
import type { LaneIntent } from './lane-following.js';
import { createWay, holdWay, wayOffset, type Way } from './way.js';

/**
 * A driver takes the racing line at route station `s` from lateral `l`: its `intent` drives the line along `way`, which
 * holds `l`'s offset from it until the driver finds its way.
 */
export function takeLine(
  laneField: Pick<ReturnType<typeof createCourseLaneField>, 'lineL'>,
  intent: LaneIntent,
  s: number,
  l: number,
  way: Way = createWay(),
): Way {
  intent.lane = LINE;
  intent.at = s;
  intent.offset = (station) => wayOffset(way, station);
  holdWay(way, l - laneField.lineL(s));
  return way;
}
