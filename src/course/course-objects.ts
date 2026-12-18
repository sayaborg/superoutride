/**
 * A solid object on a Section: at station `s` and lateral `l`, a solid width across the road with no depth along it,
 * from `bottom` to `top` metres of height (infinite for a wall's free end). `sprite` is its placement's index among the
 * Section's expanded sprites (null for a wall end). A movable object has a mass (kg), the elevation a hit throws it
 * at, the number of pieces it flies as and its start by itself (`near`: a vehicle that comes `meters` or less before it
 * sets it off at its speeds along, across and up, m/s); a fixed one (`movable` null) never moves. Vehicles meet it as
 * they meet each other.
 */
export interface CourseObject {
  readonly s: number;
  readonly l: number;
  readonly width: number;
  readonly bottom: number;
  readonly top: number;
  readonly sprite: number | null;
  readonly movable: {
    readonly mass: number;
    readonly launchRadians: number;
    readonly pieces: number;
    readonly near: {
      readonly meters: number;
      readonly speedS: number;
      readonly speedL: number;
      readonly speedY: number;
      /** A walking point's turning laterals, metres right of where it stood; null for one that walks on. */
      readonly between: readonly [from: number, to: number] | null;
    } | null;
  } | null;
}

/**
 * A car that crosses a Section's road by itself: vehicle `vehicle` painted `palette`, standing at station `s` and
 * lateral `l` until a vehicle comes `meters` or less before it, then driving at `speedS` along and `speedL` across
 * (m/s) until its lateral passes `to`, where it is gone. It meets vehicles as they meet each other.
 */
export interface CourseCrossing {
  readonly vehicle: string;
  readonly palette: string;
  readonly s: number;
  readonly l: number;
  readonly to: number;
  readonly meters: number;
  readonly speedS: number;
  readonly speedL: number;
}
