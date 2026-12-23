/**
 * A sky that comes in as the road turns ([Skies that come in as the road
 * turns](../../../docs/originals/README.md#skies-that-come-in-as-the-road-turns)): an original that draws a new
 * background a column at a time, as its layer scrolls, shows all of it once the heading has turned the layer a screen's
 * width.
 */

/** The heading's turn, radians, that scrolls a layer of `width` pixels a turn by `screen` pixels. */
export const screenTurn = (screen: number, width: number) => (2 * Math.PI * screen) / width;

/**
 * Where a change that comes in as the road turns ends: the first point from `from`, in steps of `step`, at which the
 * `heading` (radians) has turned `reach` either way since `from`; `end` where it has not before it.
 */
export function turnedBy(
  heading: (at: number) => number,
  from: number,
  end: number,
  reach: number,
  step: number,
): number {
  let at = from;
  while (at < end && Math.abs(heading(at) - heading(from)) < reach) at += step;
  return Math.min(at, end);
}
