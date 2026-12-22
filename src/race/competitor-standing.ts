import { roadNotTakenMiddle, type RoadNotTaken } from '../course/course-parting.js';
import type { LaneIntent } from './lane-following.js';
import type { VehicleDriving } from './present-vehicle.js';

/** A road not taken on the Route: where its Section begins and its lateral origin there. */
export interface RoadBeside {
  readonly road: RoadNotTaken;
  readonly start: number;
  readonly origin: number;
}

/**
 * A way along a road not taken: the Route station it goes on from, its lateral off the road's middle there, which closes
 * evenly to the middle at the road's end, and its speed.
 */
export interface WayOff extends RoadBeside {
  readonly from: number;
  readonly off: number;
  readonly speed: number;
}

/** The parting a rival leaves at: its Route station, the road not taken there, the side it lies on and the lane kept. */
export interface PartingAhead {
  readonly s: number;
  readonly way: RoadBeside;
  readonly notTaken: 1 | -1;
  /** The lane of its Section where the road not taken begins; null when none there has room for it. */
  readonly lane: { readonly section: string; readonly index: number } | null;
}

/**
 * Where a competitor stands in the run: one value, replaced whole at every change and never written into.
 *
 * - `waiting`: not yet in the run; `place` is where it is to appear once its stage has come (its lane, carried along with
 *   the player, and the station the place opens at).
 * - `approaching`: a CHASE rival coming along the road until it draws level with the player.
 * - `driving`: its driver, or the player, drives it: as a point outside the live window (`point`), else as a vehicle.
 *   `joins` is its driving on the racing line, held while it keeps its lane on a road coming in; `parting` the parting it
 *   leaves at, once ahead of it. `forkAfter` is the station its next fork lies beyond, `lastForks` how many it has reached
 *   in its last stage.
 * - `onWay`: gone on along a road not taken.
 * - `left`: gone from the run, for good.
 */
export type CompetitorStanding =
  | { readonly kind: 'waiting'; readonly place: { readonly lane: LaneIntent; readonly opening: number } | null }
  | { readonly kind: 'approaching' }
  | DrivingStanding
  | { readonly kind: 'onWay'; readonly way: WayOff }
  | { readonly kind: 'left' };

export interface DrivingStanding {
  readonly kind: 'driving';
  readonly point: boolean;
  readonly joins: VehicleDriving | null;
  readonly parting: PartingAhead | null;
  readonly forkAfter: number;
  readonly lastForks: number;
}

/** The standing of one that drives from Route station `s`. */
export const drivingFrom = (s: number, joins: VehicleDriving | null = null): DrivingStanding => ({
  kind: 'driving',
  point: false,
  joins,
  parting: null,
  forkAfter: s,
  lastForks: 0,
});

/** Whether one standing so is in the run: else it is never moved, ranked, judged, drawn or voiced. */
export const inRun = ({ kind }: CompetitorStanding): boolean => kind !== 'waiting' && kind !== 'left';

/** The Route station a way ends at. */
export const wayEnd = (way: WayOff): number => way.start + way.road.end;

/** A way's Route lateral at Route station `s`: the road's middle and what remains of its offset. */
export const wayLateral = (way: WayOff, s: number): number =>
  roadNotTakenMiddle(way.road, s - way.start) - way.origin + (way.off * (wayEnd(way) - s)) / (wayEnd(way) - way.from);
