import type { CourseRoute } from '../course/course-route.js';
import { PLACE_CLEAR_AHEAD } from '../course/run-rules.js';
import { nearestClear, placeClear, type PlaceObject } from '../course/vehicle-place.js';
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
  const footprint = (model: VehicleModel, s: number, l: number): RouteFootprint => ({
    s,
    l,
    length: model.compiledVehicle.footprint,
    width: model.compiledVehicle.footprint,
  });
  // The first of `present`, other than `self`, that footprint `at` overlaps, as its route station and length; null when
  // there is none.
  const overlapped = (at: RouteFootprint, present: readonly PresentVehicle[], self: VehicleState | null) => {
    for (const body of present)
      if (
        body.vehicle !== self &&
        footprintsOverlap(at, footprint(body.model, body.vehicle.course.s, body.vehicle.course.l))
      )
        return { s: body.vehicle.course.s, length: body.model.compiledVehicle.footprint };
    return null;
  };
  // What a footprint of `model` at (s, l) would overlap — a present vehicle other than `self` or a fixed object — as its
  // route station and length; null when the place is free.
  const occupant = (
    model: VehicleModel,
    s: number,
    l: number,
    self: VehicleState | null = null,
  ): { readonly s: number; readonly length: number } | null => {
    const at = footprint(model, s, l);
    const vehicle = overlapped(at, bodies, self);
    if (vehicle) return vehicle;
    let object: { s: number; length: number } | null = null;
    const near = at.length / 2 + roadsideObjects.objectReach();
    roadsideObjects.sight(s - near, s + near, (objectS, objectL, width, depth) => {
      if (!object && footprintsOverlap(at, { s: objectS, l: objectL, length: depth, width }))
        object = { s: objectS, length: depth };
    });
    return object;
  };
  // The fixed objects that could stand across a place's column at route station `s` for a vehicle `length` metres long.
  const fixedAhead = (s: number, length: number): readonly PlaceObject[] => {
    const fixed: PlaceObject[] = [];
    roadsideObjects.sight(s - length / 2, s + PLACE_CLEAR_AHEAD, (os, ol, width, _depth, isFixed) => {
      if (isFixed) fixed.push({ s: os, l: ol, width });
    });
    return fixed;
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
    occupied: (model: VehicleModel, s: number, l: number) => occupant(model, s, l) !== null,
    /**
     * Whether a vehicle of `model` may appear at (s, l), in a lane with room for it: a clear place (`placeClear`)
     * nothing occupies.
     */
    open: (model: VehicleModel, s: number, l: number) => {
      const size = model.compiledVehicle.footprint;
      return placeClear(laneRoad, fixedAhead(s, size), s, l, { length: size, width: size }) && !occupant(model, s, l);
    },
    /**
     * Where a recovery from route station `s` places `self`, every vehicle alike, by the one rule of a vehicle's place
     * (`placeClear`, as a grid's slot): the clear place nearest the centre of its recovery lane (`recoveryL`) that
     * overlaps no present vehicle or standing object, no earlier than where the resident Route holds it whole; where
     * no lateral there is clear, the same a backtrack behind, and so on; null when its first place has none.
     */
    recoveryPlace: (self: PresentVehicle, s: number): RecoveryTarget | null => {
      const size = self.model.compiledVehicle.footprint;
      const body = { length: size, width: size };
      const first = firstPlace(self.model);
      for (let at = Math.max(first, s); ; at = Math.max(first, at - RECOVERY_POLICY.backtrackDistance)) {
        const want = laneField.recoveryL(at, self.vehicle.course.l, size);
        const road = laneField.roadEdges(at);
        const fixed = fixedAhead(at, size);
        const d = nearestClear(
          road.right - road.left,
          (d) => placeClear(road, fixed, at, want + d, body) && !occupant(self.model, at, want + d, self.vehicle),
        );
        if (d !== null) return { s: at, l: want + d };
        if (at <= first) return null;
      }
    },
  });
}
