import type { PieceBody } from '../image/broken-pieces.js';

/**
 * A solid object on a Section: at station `s` and lateral `l`, a solid width across the road with no depth along it,
 * from `bottom` to `top` metres of height. A movable object has a mass (kg), the elevation a hit throws it at, the pieces it flies as (one: thrown whole) and its start by itself (`near`: a vehicle that comes `meters` or less
 * before it sets it off at its speeds along, across and up, m/s); a fixed one (`movable` null) never moves. Vehicles
 * meet it as they meet each other.
 */
export interface CourseObject {
  readonly s: number;
  readonly l: number;
  readonly width: number;
  readonly bottom: number;
  readonly top: number;
  /** Held only by an object that stands at the GOAL alone (`standsOn`). */
  readonly goal?: true;
  readonly movable: {
    readonly mass: number;
    readonly launchRadians: number;
    readonly pieces: readonly PieceBody[];
    /** How high its picture's centre lies over its foot, metres: where it turns about. */
    readonly centreHeight: number;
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
 * A car that crosses a Section's road by itself: vehicle `vehicle`, standing at station `s` and
 * lateral `l` until a vehicle comes `meters` or less before it, then driving at `speedS` along and `speedL` across
 * (m/s) until its lateral passes `to`, where it is gone. It meets vehicles as they meet each other.
 */
export interface CourseCrossing {
  readonly vehicle: string;
  readonly s: number;
  readonly l: number;
  readonly to: number;
  readonly meters: number;
  readonly speedS: number;
  readonly speedL: number;
}
