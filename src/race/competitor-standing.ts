import { roadNotTakenMiddle, type RoadNotTaken } from '../course/course-parting.js';
import type { DrivingLine } from './course-lane-field.js';
import type { PresentVehicle } from './present-vehicle.js';

/**
 * A way along a road not taken: the Route station it goes on from, its lateral off the road's middle there, which closes
 * evenly to the middle at the road's end, and its speed.
 */
export interface WayOff {
  readonly road: RoadNotTaken;
  /** Where the Section it begins at begins, and that Section's lateral origin there. */
  readonly start: number;
  readonly origin: number;
  readonly from: number;
  readonly off: number;
  readonly speed: number;
}

/**
 * Where a competitor stands in the run: one value with its vehicle (`body`), if it has one, replaced whole at
 * every change and never written into.
 *
 * - `waiting`: not yet in the run; `lane` is the line of the lane it is to appear in, once its place has opened.
 * - `approaching`: a CHASE rival coming along the road until it draws level with the player.
 * - `driving`: its driver, or the player, drives it: as a point outside the live window (`point`), else as a vehicle.
 *   `forkAfter` is the station its next fork lies beyond.
 * - `onWay`: gone on along a road not taken.
 * - `left`: gone from the run, for good.
 */
export type CompetitorStanding =
  | { readonly kind: 'waiting'; readonly body: null; readonly lane: DrivingLine | null }
  | { readonly kind: 'approaching'; readonly body: PresentVehicle }
  | DrivingStanding
  | { readonly kind: 'onWay'; readonly body: PresentVehicle; readonly way: WayOff }
  | { readonly kind: 'left'; readonly body: null };

export interface DrivingStanding {
  readonly kind: 'driving';
  readonly body: PresentVehicle;
  readonly point: boolean;
  readonly forkAfter: number;
}

/** The standing of one that drives `body` from where it is. */
export const drivingFrom = (body: PresentVehicle): DrivingStanding => ({
  kind: 'driving',
  body,
  point: false,
  forkAfter: body.vehicle.course.s,
});

/** The vehicle one standing so has on the road, which others meet and see: none as a point or along a road not taken. */
export const bodyOnRoad = (standing: CompetitorStanding): PresentVehicle | null =>
  standing.kind === 'onWay' || (standing.kind === 'driving' && standing.point) ? null : standing.body;

/** The Route station a way ends at. */
export const wayEnd = (way: WayOff): number => way.start + way.road.end;

/** A way's Route lateral at Route station `s`: the road's middle and what remains of its offset. */
export const wayLateral = (way: WayOff, s: number): number =>
  roadNotTakenMiddle(way.road, s - way.start) - way.origin + (way.off * (wayEnd(way) - s)) / (wayEnd(way) - way.from);
