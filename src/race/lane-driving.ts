import { wrapAngle } from '../core/math.js';
import { createPlanCoordinateSample } from '../course/geometry/plan-coordinate.js';
import type { DrivingInput } from '../vehicle/driving-input.js';
import type { VehicleModel } from '../vehicle/physics/vehicle-model.js';
import { SIM_DT } from './fixed-step.js';
import type { createCourseLaneField, DrivingLine } from './course-lane-field.js';
import {
  createPlannedDriverWorkspace,
  endSpeedSquared,
  heldDrivingInput,
  planDriving,
  plannedDrivingInput,
  plannedFreeSpeed,
  plannedSpeed,
  replanDue,
  resetPlannedDriving,
  routeSpeed,
  travelYaw,
  type DriverRoad,
  type DrivingDomain,
  type PlanEnd,
  type PlannedDriver,
} from './planned-driver.js';
import type { createRoadsideObjects } from './object-contacts.js';
import type { PresentVehicle } from './present-vehicle.js';
import { laneLineOf, takeLine, type VehicleDriving } from './vehicle-driving.js';
import { createWay, createWayFinder, holdWay, wayAim, type VehicleSighting } from './way.js';

/**
 * The drivers' decisions over the sightings: each driver's way along its line, the input that follows, and how fast an
 * appearing vehicle enters. `observe` writes how drivers see the vehicles on the road (`bodies`) and the standing
 * objects ahead; `drive` decides one driver's input from them and `appearanceSpeed` one appearance.
 */
export function createLaneDriving(options: {
  readonly road: DriverRoad;
  readonly route: DrivingDomain;
  readonly laneField: ReturnType<typeof createCourseLaneField>;
  readonly roadsideObjects: ReturnType<typeof createRoadsideObjects>;
  readonly bodies: readonly PresentVehicle[];
  /** A circuit's lap length, by which drivers tell a competitor's lead in laps; null on other courses. */
  readonly lapLength: number | null;
  /** Metres: how far beyond the foremost present vehicle drivers see standing objects, the farthest any driver plans. */
  readonly sightAhead: number;
}) {
  const { road, route, laneField, roadsideObjects, bodies, lapLength, sightAhead } = options;
  const sightings: VehicleSighting[] = [];
  // Reused records for the standing objects drivers see, the fixed ones: the object's footprint, at rest in line with
  // the road. A driver does not see a movable object: it drives through it, and the physics knocks it away (K,
  // 2026-11-13).
  const objectSightings: VehicleSighting[] = [];
  const roadSample = createPlanCoordinateSample();
  // The road's heading at a vehicle's route position (kept in `roadSample`).
  const roadHeading = (vehicle: PresentVehicle['vehicle']) =>
    road.coordinates.toWorld(vehicle.course.s, vehicle.course.l, roadSample).heading;
  const byStation = (a: VehicleSighting, b: VehicleSighting) => a.s - b.s;
  // A vehicle as drivers see it now.
  const see = (body: PresentVehicle) => {
    const { vehicle, model } = body;
    return Object.assign(body.sighting, {
      s: vehicle.course.s,
      l: vehicle.course.l,
      length: model.compiledVehicle.footprint,
      width: model.compiledVehicle.footprint,
      speed: routeSpeed(vehicle, roadHeading(vehicle)),
      heading: wrapAngle(travelYaw(vehicle) - roadSample.heading),
      way: body.driving?.way ?? null,
    });
  };
  // Drivers see the present vehicles as they stand now, and the fixed standing objects as stopped vehicles that reach
  // from behind the rearmost present vehicle's footprint (and station `through`'s, when given) to `sightAhead` beyond
  // the foremost one (or `through`): nothing behind every driver is sighted or sorted.
  const observe = (through: number | null = null) => {
    sightings.length = 0;
    for (const body of bodies) sightings.push(see(body));
    let rearS = through ?? Infinity,
      frontS = through ?? -Infinity;
    for (const body of bodies) {
      rearS = Math.min(rearS, body.vehicle.course.s - body.model.compiledVehicle.footprint / 2);
      frontS = Math.max(frontS, body.vehicle.course.s);
    }
    let sighted = 0;
    roadsideObjects.sight(rearS - roadsideObjects.objectReach(), frontS + sightAhead, (s, l, width, depth, fixed) => {
      if (!fixed) return;
      if (sighted === objectSightings.length)
        objectSightings.push({
          s: 0,
          l: 0,
          length: 0,
          width: 0,
          speed: 0,
          heading: 0,
          path: () => 0,
          way: null,
          standing: true,
        });
      const sighting = objectSightings[sighted++] as {
        s: number;
        l: number;
        length: number;
        width: number;
        path: (s: number) => number;
      };
      sighting.s = s;
      sighting.l = l;
      sighting.path = () => l;
      sighting.length = depth;
      sighting.width = width;
      sightings.push(sighting as VehicleSighting);
    });
    // Drivers judge the vehicles in station order (a stable sort keeps a row's order).
    sightings.sort(byStation);
  };
  // The appearing vehicle as drivers would see it, its way and its plan's workspace.
  const appearing = {
    s: 0,
    l: 0,
    length: 0,
    width: 0,
    speed: 0,
    heading: 0,
    path: () => 0,
    way: null,
    standing: false,
  };
  const appearingWay = createWay(),
    appearingPlan = createPlannedDriverWorkspace();
  const wayFinder = createWayFinder({
    roadEdges: laneField.roadEdges,
    groundEdges: laneField.groundEdges,
    lapLength,
  });
  // Seconds of the run, by which the timetables of the drivers' ways agree.
  let now = 0;
  const node = { node: 0 };
  const speedAt = (workspace: VehicleDriving['workspace']) => {
    node.node = 0;
    return (s: number) => plannedFreeSpeed(workspace, s, node);
  };
  /*
   * A driver's plan: the speeds it plans along its line time its way among the others, and whom that way waits for is
   * the end it then plans to.
   */
  const planWay = ({ driving, vehicle, sighting }: PresentVehicle, domain: DrivingDomain): void => {
    const { driver, line, way, workspace } = driving!;
    // A way reads the plan as far as it goes, so the plan reads the whole lookahead. A drift driver's drives otherwise by
    // how far it reads: until AW-3 replaces it, it reads as it does alone, and the speeds hold beyond.
    const whole = driver.drift === null;
    planDriving(road, vehicle, driver, line.at, workspace, domain, null, true, whole);
    const speed = Math.hypot(vehicle.longitudinalSpeed, vehicle.lateralSpeed);
    const end = wayFinder.find(
      way,
      sighting,
      line,
      sightings,
      speedAt(workspace),
      whole ? workspace.stations[workspace.count]! : route.end,
      now,
      (end) => endSpeedSquared(driver, sighting.s, speed, end),
    );
    if (end) planDriving(road, vehicle, driver, line.at, workspace, domain, end, true, whole);
  };
  // Whether every driver behind `ahead` whose way comes to where it is can keep to the end it makes of its plan at its
  // speed now; one moving backward can.
  const allCanKeepBehind = (ahead: VehicleSighting) =>
    bodies.every(({ driving, sighting }) => {
      if (!driving || sighting === ahead || sighting.speed <= 0) return true;
      const end = wayFinder.behind(sighting, ahead, now);
      return end === null || sighting.speed ** 2 <= endSpeedSquared(driving.driver, sighting.s, sighting.speed, end);
    });
  return Object.freeze({
    /** Drivers see the present vehicles and the fixed standing objects ahead as they stand at the step's start. */
    observe() {
      now += SIM_DT;
      observe();
    },
    /**
     * A driver's input this step, for the present vehicle `driven` that its driver drives. Between its plans
     * (`replanDue`) it drives its held plan and decides nothing more. A driver whose vehicle the previous step's
     * recovery placed (or a recovery since) first drives on afresh from there: the racing line as on the grid, or the
     * lane it was placed in, whose line it takes.
     */
    drive(driven: PresentVehicle, domain: DrivingDomain = route): DrivingInput {
      const { vehicle } = driven,
        driving = driven.driving!,
        { driver, workspace } = driving,
        { s, l } = vehicle.course;
      if (driven.recovered) {
        const lane = laneField.recoveryLane(s, l, driven.model.compiledVehicle.footprint);
        takeLine(driving, driving.line.lane === null ? driving.line : laneLineOf(laneField, driver, lane, s), s, l);
        resetPlannedDriving(workspace);
      }
      const path = driving.line.at;
      const due = replanDue(workspace, path, s);
      if (due) planWay(driven, domain);
      const input = due ? plannedDrivingInput : heldDrivingInput;
      return input(road, vehicle, driver, path, workspace, wayAim(driving.way, s, vehicle.speed));
    },
    /**
     * How fast a vehicle of `model` appears at route station `s` and lateral `l` under `driver` along `line`, seeing
     * the present vehicles and standing objects as they stand now: its planned speed there on its way among them, or
     * the speed `given` (an entry appearing on the road takes the player's and `APPEARANCE_CLOSING` more). Null when a
     * driver behind could not keep behind it at that speed, so the appearance waits; the player avoids it.
     */
    appearanceSpeed(
      model: VehicleModel,
      s: number,
      l: number,
      line: DrivingLine,
      driver: PlannedDriver,
      given?: number,
    ): number | null {
      observe(s);
      const { footprint } = model.compiledVehicle;
      const planned = (end: PlanEnd | null) => plannedSpeed(road, s, driver, line.at, route, end, true, appearingPlan);
      const speed = given ?? planned(null);
      Object.assign(appearing, { s, l, length: footprint, width: footprint, speed, path: () => l });
      if (given === undefined) {
        holdWay(appearingWay, l - line.at(s));
        const end = wayFinder.find(
          appearingWay,
          appearing,
          line,
          sightings,
          speedAt(appearingPlan),
          route.end,
          now,
          (end) => endSpeedSquared(driver, s, speed, end),
        );
        if (end) appearing.speed = planned(end);
      }
      return allCanKeepBehind(appearing) ? appearing.speed : null;
    },
    /**
     * Whether the vehicle of `driven`, going on as a point, may enter the road as it goes: no one on its way holds its
     * plan back, and every driver behind can keep behind it.
     */
    mayEnter(driven: PresentVehicle): boolean {
      observe(driven.vehicle.course.s);
      see(driven);
      planWay(driven, route);
      const { plan } = driven.driving!.workspace;
      return plan.target >= plan.free && allCanKeepBehind(driven.sighting);
    },
  });
}
