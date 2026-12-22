import { wrapAngle } from '../core/math.js';
import { createPlanCoordinateSample } from '../course/geometry/plan-coordinate.js';
import type { DrivingInput } from '../vehicle/driving-input.js';
import type { VehicleModel } from '../vehicle/physics/vehicle-model.js';
import { SIM_DT } from './fixed-step.js';
import type { createCourseLaneField } from './course-lane-field.js';
import {
  drivingDomainBefore,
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
  type PlannedDriver,
} from './planned-driver.js';
import { createLaneFollowing, type LaneIntent, type VehicleSighting } from './lane-following.js';
import type { createRoadsideObjects } from './object-contacts.js';
import { takeLine } from './taking-line.js';
import { createWayFinder, wayAim, type Way } from './way.js';
import { presentTarget, type PresentVehicle, type VehicleDriving } from './present-vehicle.js';

/**
 * The drivers' decisions over the sightings: a racing line driver's way, or which lane a driver drives, merging where its
 * lane ends and following the vehicle ahead; the input that follows; and how fast an appearing vehicle enters. `observe` writes how
 * drivers see the vehicles on the road (`bodies`) and the standing objects ahead; `drive`
 * decides one driver's input from them and `appearanceSpeed` one appearance.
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
  // Drivers follow and change lanes over the race's sightings of the present vehicles.
  const following = createLaneFollowing(laneField, route);
  const sightings: VehicleSighting[] = [];
  // Reused records for the standing objects drivers see, the fixed ones: the object's footprint, at rest in line with
  // the road, heading for its own lateral. A driver does not see a movable object: it drives through it, and the
  // physics knocks it away (K, 2026-11-13).
  const objectSightings: VehicleSighting[] = [];
  const roadSample = createPlanCoordinateSample();
  // The road's heading at a vehicle's route position (kept in `roadSample`).
  const roadHeading = (vehicle: PresentVehicle['vehicle']) =>
    road.coordinates.toWorld(vehicle.course.s, vehicle.course.l, roadSample).heading;
  const byStation = (a: VehicleSighting, b: VehicleSighting) => a.s - b.s;
  const laneDomain = { start: 0, end: 0, terminal: null as number | null };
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
      target: presentTarget(body),
      driver: body.driving?.driver ?? null,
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
          target: 0,
          path: () => 0,
          driver: null,
          way: null,
          standing: true,
        });
      const sighting = objectSightings[sighted++] as {
        s: number;
        l: number;
        length: number;
        width: number;
        target: number;
        path: (s: number) => number;
      };
      sighting.s = s;
      sighting.l = sighting.target = l;
      sighting.path = () => l;
      sighting.length = depth;
      sighting.width = width;
      sightings.push(sighting as VehicleSighting);
    });
    // Drivers judge the vehicles in station order (a stable sort keeps a row's order).
    sightings.sort(byStation);
  };
  // The appearing vehicle as drivers would see it.
  const appearing = {
    s: 0,
    l: 0,
    length: 0,
    width: 0,
    speed: 0,
    heading: 0,
    target: 0,
    path: (() => 0) as (s: number) => number,
    driver: null as PlannedDriver | null,
    way: null,
    standing: false,
  };
  const appearanceDomain = { start: 0, end: 0, terminal: null as number | null };
  const wayFinder = createWayFinder({
    line: laneField.lineL,
    roadEdges: laneField.roadEdges,
    groundEdges: laneField.groundEdges,
    lapLength,
  });
  // Seconds of the run, by which the timetables of the drivers' ways agree.
  let now = 0;
  const node = { node: 0 };
  const speedAt = (workspace: VehicleDriving['workspace']) => (s: number) => plannedFreeSpeed(workspace, s, node);
  /*
   * A racing line driver's input: the speeds it plans along the line time its way among the others; whom that way waits
   * for is the end it then plans to; and it steers along the way.
   */
  const planWay = (driven: PresentVehicle, way: Way, domain: DrivingDomain): void => {
    const { driver, workspace } = driven.driving!;
    const { vehicle, sighting } = driven;
    // A way reads the plan as far as it goes, so the plan reads the whole lookahead. A drift driver's drives otherwise by
    // how far it reads: until AW-3 replaces it, it reads as it does alone, and the speeds hold beyond.
    const whole = driver.drift === null;
    planDriving(road, vehicle, driver, laneField.lineL, workspace, domain, null, true, whole);
    node.node = 0;
    const speed = Math.hypot(vehicle.longitudinalSpeed, vehicle.lateralSpeed);
    const end = wayFinder.find(
      way,
      sighting,
      sightings,
      speedAt(workspace),
      whole ? workspace.stations[workspace.count]! : route.end,
      now,
      (behind) => driver.terms.endSpeedSquared(driver, sighting.s, speed, behind),
    );
    if (end) planDriving(road, vehicle, driver, laneField.lineL, workspace, domain, end, true, whole);
  };
  const aimOf = ({ vehicle }: PresentVehicle, way: Way) => wayAim(way, vehicle.course.s, vehicle.speed);
  const driveWay = (driven: PresentVehicle, way: Way, domain: DrivingDomain): DrivingInput => {
    const { driver, workspace, target } = driven.driving!;
    planWay(driven, way, domain);
    driven.sighting.target = target(driven.sighting.s);
    return plannedDrivingInput(road, driven.vehicle, driver, laneField.lineL, workspace, aimOf(driven, way));
  };
  /*
   * A driver whose vehicle the previous step's recovery placed (or a recovery since) drives on from the lane it was
   * placed in: a lane driver takes that lane as its own, a racing line driver takes the line from there, as on the
   * grid.
   */
  const rejoin = (driven: PresentVehicle) => {
    const driving = driven.driving!;
    const { intent } = driving;
    const { s, l } = driven.vehicle.course;
    if (driving.way) takeLine(laneField, intent, s, l, driving.way);
    else {
      intent.lane = laneField.recoveryLane(s, l, intent.width);
      intent.at = s;
    }
    driving.target = (station: number) => laneField.targetL(station, intent);
    driven.sighting.target = driving.target(driven.sighting.s);
  };
  return Object.freeze({
    /** Drivers see the present vehicles and the fixed standing objects ahead as they stand at the step's start. */
    observe() {
      now += SIM_DT;
      observe();
    },
    /**
     * A driver's input this step, for the present vehicle `driven` that its driver drives. A driver whose vehicle a
     * recovery placed first drives on from there (`rejoin`). Its intent is then carried to the occurrence it is in, a
     * racing line driver's too, whose adjacent lanes are read there. Between its plans (`replanDue`) it drives its held
     * plan and decides nothing more. Where its lane ends
     * within its lookahead — at a seam, or at a standing object in it — it first merges one lane toward the lane that
     * continues there (beside an object, an adjacent lane that does not end) when that lane is free; while its lane
     * still ends at a seam, the seam is its plan's terminal, so it slows to stop there short of `terminalClearance`
     * until it can merge, and an object is its vehicle ahead. Then its plan, which the vehicle ahead in its lane
     * constrains, and that plan's input. A merge (a new lane function, since the driver caches by lane) rewrites the
     * lateral the driver's sighting is heading for at once, so drivers deciding later in the same step see it; position
     * and speed keep their values from the step's start. A driver of the racing line instead goes its way along it.
     */
    drive(driven: PresentVehicle, domain: DrivingDomain = route): DrivingInput {
      const driving = driven.driving!;
      const { intent, driver } = driving;
      const s = driven.vehicle.course.s;
      if (driven.recovered) {
        rejoin(driven);
        // A vehicle the previous step recovered to another place is driven on from there afresh.
        resetPlannedDriving(driving.workspace);
      }
      laneField.carry(intent, s);
      // Between its plans a driver drives its held plan, deciding nothing about other vehicles.
      const path = driving.way ? laneField.lineL : driving.target;
      if (!replanDue(driving.workspace, path, s))
        return heldDrivingInput(
          road,
          driven.vehicle,
          driver,
          path,
          driving.workspace,
          driving.way && aimOf(driven, driving.way),
        );
      if (driving.way) return driveWay(driven, driving.way, domain);
      // Within the lookahead, or to the station its lane is held to.
      const ahead = Math.min(s + driver.terms.lookahead, intent.until);
      // Where `lane` ends within the lookahead: at a seam across which it does not continue, or at a standing object in
      // it, whichever comes first.
      const seamEnd = (lane: number) => laneField.laneEnd(s, ahead, { ...intent, lane });
      const objectEnd = (lane: number, seam: { readonly s: number } | null) =>
        following.standingEnd(intent, lane, driven.sighting, sightings, seam?.s ?? ahead);
      const ends = (lane: number) => {
        const seam = seamEnd(lane);
        return seam !== null || objectEnd(lane, seam) !== null;
      };
      const endOf = (lane: number) => {
        const seam = seamEnd(lane);
        const object = objectEnd(lane, seam);
        if (object === null) return seam && { s: seam.s, merge: seam.merge, seam: true };
        // A lane a standing object ends is left toward an adjacent lane of its road that does not end, the left one first.
        let merge: number | null = null;
        for (const candidate of laneField.adjacentLanes(s, lane, intent.width))
          if (merge === null && !ends(candidate)) merge = candidate;
        return { s: object, merge, seam: false };
      };
      let end = endOf(intent.lane);
      if (end !== null && end.merge !== null && following.merge(intent, driven.sighting, sightings, end.merge)) {
        driving.target = (station: number) => laneField.targetL(station, intent);
        driven.sighting.target = driving.target(driven.sighting.s);
        end = endOf(intent.lane);
      }
      // A seam where the lane ends is a terminal of the plan; a standing object is the vehicle ahead in the lane.
      const planned = end?.seam ? drivingDomainBefore(domain, end.s, laneDomain) : domain;
      planDriving(
        road,
        driven.vehicle,
        driver,
        driving.target,
        driving.workspace,
        planned,
        following.leader(intent, driven.sighting, sightings),
        false,
      );
      return plannedDrivingInput(road, driven.vehicle, driver, driving.target, driving.workspace);
    },
    /**
     * How fast a vehicle of `model` appears at (s, its intent's lane centre) under `driver`, seeing the present vehicles
     * and standing objects as they stand now: its planned speed there behind the vehicle ahead in that lane, and short of
     * that lane's end when it ends within the lookahead, or the speed `given` (an entry appearing on the road takes the
     * player's and `APPEARANCE_CLOSING` more). Null when a driven vehicle behind in that lane could not stop for it at
     * that speed, so the appearance waits; the player avoids it.
     */
    appearanceSpeed(
      model: VehicleModel,
      s: number,
      intent: LaneIntent,
      driver: PlannedDriver,
      given?: number,
    ): number | null {
      observe(s);
      const lane = (station: number) => laneField.targetL(station, intent);
      const laneEnd = laneField.laneEnd(s, s + driver.terms.lookahead, intent)?.s ?? null;
      const domain = laneEnd === null ? route : drivingDomainBefore(route, laneEnd, appearanceDomain);
      Object.assign(appearing, {
        s,
        l: lane(s),
        length: model.compiledVehicle.footprint,
        width: model.compiledVehicle.footprint,
        speed: 0,
        target: lane(s),
        path: lane,
        driver,
      });
      appearing.speed =
        given ?? plannedSpeed(road, s, driver, lane, domain, following.leader(intent, appearing, sightings));
      return following.followersCanStop(appearing, intent, intent.lane, sightings) ? appearing.speed : null;
    },
    /**
     * Whether the vehicle of `driven`, going on as a point, may enter the road as it goes: no vehicle ahead holds its
     * plan back, and every driver behind can stop for it.
     */
    mayEnter(driven: PresentVehicle): boolean {
      const { driving, vehicle } = driven;
      const { intent, driver, way, workspace, target } = driving!;
      observe(vehicle.course.s);
      see(driven);
      if (way) planWay(driven, way, route);
      else {
        const end = following.leader(intent, driven.sighting, sightings);
        planDriving(road, vehicle, driver, target, workspace, route, end);
      }
      return (
        workspace.plan.target >= workspace.plan.free &&
        following.followersCanStop(driven.sighting, intent, intent.lane, sightings)
      );
    },
  });
}
