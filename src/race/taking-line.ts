import { LINE, type createCourseLaneField } from './course-lane-field.js';
import type { LaneIntent, PathOffset } from './lane-following.js';

/** A path offset of a driver that has taken no line yet. */
export const lineOffset = (): PathOffset => ({
  from: 0,
  to: 0,
  at: 0,
  length: 0,
  clearing: false,
  beside: null,
  alongside: new Map(),
});

/**
 * A driver takes the racing line at route station `s` from lateral `l`: its `intent` drives the line, holding `l`'s
 * offset from it, written to `offset`.
 */
export function takeLine(
  laneField: Pick<ReturnType<typeof createCourseLaneField>, 'lineL'>,
  intent: LaneIntent,
  s: number,
  l: number,
  offset = lineOffset(),
): PathOffset {
  const from = l - laneField.lineL(s);
  intent.lane = LINE;
  intent.at = s;
  intent.offset = () => from;
  Object.assign(offset, { from, to: from, at: s, length: 0, clearing: false, beside: null });
  offset.alongside.clear();
  return offset;
}
