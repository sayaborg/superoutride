import type { CourseRoute } from '../course/course-route.js';
import { PLACE_CLEAR_AHEAD } from '../course/run-rules.js';
import {
  lateralFree,
  nearestFree,
  placeTaken,
  takenBeside,
  type PlaceObject,
  type TakenLaterals,
} from '../course/vehicle-place.js';
import type { VehicleState } from '../vehicle/physics/vehicle-physics.js';
import type { VehicleModel } from '../vehicle/physics/vehicle-model.js';
import { footprintsOverlap, type RouteFootprint } from './body-contacts.js';
import type { createCourseLaneField } from './course-lane-field.js';
import type { createRoadsideObjects } from './object-contacts.js';
import type { PresentVehicle } from './present-vehicle.js';
import { RECOVERY_POLICY, type RecoveryTarget } from './recovery.js';

/**
 * Where the race places vehicles: whether a place is free and where recovery backs a vehicle to. It reads the
 * vehicles on the road (`bodies`) and the standing roadside objects; it moves no vehicle.
 */
export function createVehiclePlacement(options: {
  readonly route: Pick<CourseRoute, 'start'>;
  readonly laneField: ReturnType<typeof createCourseLaneField>;
  readonly roadsideObjects: ReturnType<typeof createRoadsideObjects>;
  readonly bodies: readonly PresentVehicle[];
}) {
  const { route, laneField, roadsideObjects, bodies } = options;
  /*
   * The laterals at which a vehicle of `model` at route station `s` would overlap what stands there: a present vehicle
   * other than `self` or a standing object.
   */
  const occupied = (model: VehicleModel, s: number, self: VehicleState | null = null): TakenLaterals[] => {
    const size = model.compiledVehicle.footprint;
    const taken: TakenLaterals[] = [];
    const take = (other: RouteFootprint) => {
      if (footprintsOverlap({ s, l: other.l, length: size, width: size }, other))
        taken.push(takenBeside(other.l, other.width, size));
    };
    for (const { vehicle, model } of bodies) {
      const { footprint } = model.compiledVehicle;
      if (vehicle !== self) take({ s: vehicle.course.s, l: vehicle.course.l, length: footprint, width: footprint });
    }
    const near = size / 2 + roadsideObjects.objectReach();
    roadsideObjects.sight(s - near, s + near, (s, l, width, length) => take({ s, l, length, width }));
    return taken;
  };
  // The laterals at which a vehicle of `model` may not be placed at route station `s` on `road`: its place is not clear
  // (`placeTaken`), or occupied.
  const taken = (
    road: { readonly left: number; readonly right: number },
    model: VehicleModel,
    s: number,
    self: VehicleState | null = null,
  ): TakenLaterals[] => {
    const size = model.compiledVehicle.footprint;
    const fixed: PlaceObject[] = [];
    roadsideObjects.sight(s - size / 2, s + PLACE_CLEAR_AHEAD, (os, ol, width, _depth, isFixed) => {
      if (isFixed) fixed.push({ s: os, l: ol, width });
    });
    return [...placeTaken(road, fixed, s, { length: size, width: size }), ...occupied(model, s, self)];
  };
  // A place in a lane that has room for the vehicle lies whole on its road.
  const laneRoad = { left: -Infinity, right: Infinity };
  // The first route station at which the resident Route holds a vehicle of `model` whole: the resident start plus its
  // reach, so its centre and body lie in the coordinate domain however it stands there.
  const firstPlace = (model: VehicleModel) => route.start + model.compiledVehicle.reach;
  return Object.freeze({
    /**
     * Whether a footprint of `model` at (s, l) would overlap a present vehicle or a standing fixed object. The present
     * vehicles are those placed so far, the same step's included.
     */
    occupied: (model: VehicleModel, s: number, l: number) => !lateralFree(occupied(model, s), l),
    /**
     * Whether a vehicle of `model` may appear at (s, l), in a lane with room for it: a clear place (`placeTaken`)
     * nothing occupies.
     */
    open: (model: VehicleModel, s: number, l: number) => lateralFree(taken(laneRoad, model, s), l),
    /**
     * Where a recovery from route station `s` places `self`, every vehicle alike, by the one rule of a vehicle's place
     * (`placeTaken`, as a grid's slot): the clear place nearest the centre of its recovery lane (`recoveryL`) that
     * overlaps no present vehicle or standing object, no earlier than where the resident Route holds it whole; where
     * no lateral there is clear, the same a backtrack behind, and so on; null when its first place has none.
     */
    recoveryPlace: (self: PresentVehicle, s: number): RecoveryTarget | null => {
      const { model, vehicle } = self;
      const first = firstPlace(model);
      for (let at = Math.max(first, s); ; at = Math.max(first, at - RECOVERY_POLICY.backtrackDistance)) {
        const want = laneField.recoveryL(at, vehicle.course.l, model.compiledVehicle.footprint);
        const l = nearestFree(taken(laneField.roadEdges(at), model, at, vehicle), want);
        if (l !== null) return { s: at, l };
        if (at <= first) return null;
      }
    },
  });
}
