import { wrapAngle } from '../core/math.js';
import { createPlanCoordinateSample } from '../course/geometry/plan-coordinate.js';
import type { DrivingInput } from '../vehicle/driving-input.js';
import type { VehicleModel } from '../vehicle/physics/vehicle-model.js';
import { LINE, type createCourseLaneField } from './course-lane-field.js';
import {
  drivingDomainBefore,
  heldDrivingInput,
  planDriving,
  plannedDrivingInput,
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
import {
  createLaneFollowing,
  CONDUCT,
  besideOffset,
  blendWeight,
  heldLateral,
  moveLength,
  pathOffsetAt,
  type LaneIntent,
  type PathOffset,
  type VehicleSighting,
} from './lane-following.js';
import type { createRoadsideObjects } from './object-contacts.js';
import { presentTarget, type PresentVehicle } from './present-vehicle.js';

/**
 * The drivers' lane decisions over the sightings: which lane a driver drives, merging where its lane ends, avoiding or
 * following a slower vehicle, and the input that follows; and how fast an appearing vehicle enters. `observe` writes how
 * drivers see the present vehicles (`bodies`, which the race keeps current) and the standing objects ahead; `drive`
 * decides one driver's input from them and `appearanceSpeed` one appearance.
 */
export function createLaneDriving(options: {
  readonly road: DriverRoad;
  readonly window: DrivingDomain;
  readonly laneField: ReturnType<typeof createCourseLaneField>;
  readonly roadsideObjects: ReturnType<typeof createRoadsideObjects>;
  readonly bodies: readonly PresentVehicle[];
  /** A circuit's lap length, by which drivers tell a competitor's lead in laps; null on other courses. */
  readonly lapLength: number | null;
  /** Takes the racing line at station s from lateral l into `offset`, as a driver on the grid does. */
  readonly takeLine: (intent: LaneIntent, s: number, l: number, offset: PathOffset) => PathOffset;
  /** Metres: how far beyond the foremost present vehicle drivers see standing objects, the farthest any driver plans. */
  readonly sightAhead: number;
}) {
  const { road, window, laneField, roadsideObjects, bodies, lapLength, takeLine, sightAhead } = options;
  // Drivers follow and change lanes over the race's sightings of the present vehicles.
  const following = createLaneFollowing(laneField, window);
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
  const probe: LaneIntent = { lane: 0, at: 0 };
  // Drivers see the present vehicles as they stand now, and the fixed standing objects as stopped vehicles that reach
  // from behind the rearmost present vehicle's footprint (and station `through`'s, when given) to `sightAhead` beyond
  // the foremost one (or `through`): nothing behind every driver is sighted or sorted.
  const observe = (through: number | null = null) => {
    sightings.length = 0;
    for (const body of bodies) {
      const { vehicle, model } = body;
      Object.assign(body.sighting, {
        s: vehicle.course.s,
        l: vehicle.course.l,
        length: model.compiledVehicle.footprint,
        width: model.compiledVehicle.footprint,
        speed: routeSpeed(vehicle, roadHeading(vehicle)),
        heading: wrapAngle(travelYaw(vehicle) - roadSample.heading),
        target: presentTarget(body),
        driver: body.driving?.driver ?? null,
      });
      sightings.push(body.sighting);
    }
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
    standing: false,
  };
  const appearanceDomain = { start: 0, end: 0, terminal: null as number | null };
  /*
   * The speed the driven vehicle's current plan would allow in a lane whose vehicle ahead gives `end`: the plan without a
   * vehicle ahead (`free`), before that end. Adjacent lanes differ little in the rest.
   */
  const speedBefore = (driven: PresentVehicle, free: number, end: PlanEnd | null) => {
    if (end === null) return free;
    const { vehicle } = driven,
      driver = driven.driving!.driver;
    const speed = Math.hypot(vehicle.longitudinalSpeed, vehicle.lateralSpeed);
    return Math.sqrt(Math.min(free ** 2, driver.terms.endSpeedSquared(driver, vehicle.course.s, speed, end)));
  };
  // The racing line, without an intent's offset.
  const lineIntent: LaneIntent = { lane: LINE, at: 0 };
  const line = (s: number) => laneField.targetL(s, lineIntent);
  /*
   * A racing line driver's input: its plan along its path, which the vehicle ahead on it constrains, and the offset it
   * heads for by yielding, giving room and the avoiding rule. A new offset, at the offset resolution, or a change
   * between the road's edge margin and the ground inside the course limits that holds it, blends from the path's offset
   * here over the blend length, or the length to the station the rule asks it to be reached by; the driver's path is
   * then a new function, since the driver caches by path, and its sighting heads for the new path at once.
   */
  const driveLine = (driven: PresentVehicle, offset: PathOffset, domain: DrivingDomain): DrivingInput => {
    const driving = driven.driving!;
    const { intent, driver } = driving;
    const s = driven.vehicle.course.s;
    const plan = planDriving(
      road,
      driven.vehicle,
      driver,
      driving.target,
      driving.workspace,
      domain,
      following.leader(intent, driven.sighting, sightings),
      true,
    );
    const { resolution } = CONDUCT;
    const target = following.offsetTarget(intent, driven.sighting, sightings, {
      line,
      path: driving.target,
      edges: (station) => laneField.roadEdges(station),
      ground: (station) => laneField.groundEdges(station),
      offset,
      lapLength,
      speedBehind: (end) => speedBefore(driven, plan.free, end),
    });
    const next = Math.round(target.value / resolution) * resolution;
    // Beside the same vehicle on the same side the driver keeps its path, which follows that vehicle's.
    const { beside } = target;
    const changed = beside
      ? beside.vehicle !== offset.beside?.vehicle || beside.side !== offset.beside.side
      : offset.beside !== null || next !== offset.to || target.clearing !== offset.clearing;
    if (changed) {
      offset.from = intent.offset?.(s) ?? pathOffsetAt(offset, s);
      offset.to = next;
      offset.at = s;
      // A clearing offset is reached before the object it clears.
      offset.length = Math.min(
        moveLength(driver, driven.sighting.speed, Math.abs(next - offset.from)),
        Math.max(0, target.by - s),
      );
      offset.clearing = target.clearing;
      offset.beside = beside;
      const blend = Object.freeze({ from: offset.from, to: offset.to, at: offset.at, length: offset.length });
      // The path keeps within the road's edge margin, or within the ground inside the course limits while it clears a
      // fixed object, or no farther out than the line where the line is.
      const own: LaneIntent = { lane: LINE, at: 0 };
      const edges = target.clearing ? laneField.groundEdges : laneField.roadEdges;
      const margin = driven.sighting.width / 2 + CONDUCT.edgeClearance;
      intent.offset = (station: number) => {
        const shift = beside
          ? blend.from + (besideOffset(beside, line, station) - blend.from) * blendWeight(blend, station)
          : pathOffsetAt(blend, station);
        if (shift === 0) return 0;
        const l = laneField.targetL(station, own);
        return heldLateral(l, shift, edges(station), margin) - l;
      };
      driving.target = (station: number) => laneField.targetL(station, intent);
      driven.sighting.target = driving.target(driven.sighting.s);
    }
    return plannedDrivingInput(road, driven.vehicle, driver, driving.target, driving.workspace, plan.target);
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
    if (driving.offset) takeLine(intent, s, l, driving.offset);
    else {
      intent.lane = laneField.recoveryLane(s, l, intent.width);
      intent.at = s;
    }
    driving.target = (station: number) => laneField.targetL(station, intent);
    driven.sighting.target = driving.target(driven.sighting.s);
  };
  return Object.freeze({
    /** Drivers see the present vehicles and the fixed standing objects ahead as they stand at the step's start. */
    observe: () => observe(),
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
     * and speed keep their values from the step's start. A driver of the racing line instead drives its line with its
     * path offset.
     */
    drive(driven: PresentVehicle, domain: DrivingDomain = window): DrivingInput {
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
      if (!replanDue(driving.workspace, driving.target, s))
        return heldDrivingInput(road, driven.vehicle, driver, driving.target, driving.workspace);
      if (driving.offset) return driveLine(driven, driving.offset, domain);
      // Within the lookahead, or to the station its lane is held to.
      const ahead = Math.min(s + driver.terms.lookahead, intent.until ?? Infinity);
      // Where `lane` ends within the lookahead: at a seam across which it does not continue, or at a standing object in
      // it, whichever comes first.
      const seamEnd = (lane: number) => {
        probe.lane = lane;
        probe.at = intent.at;
        probe.width = intent.width;
        return laneField.laneEnd(s, ahead, probe);
      };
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
      const plan = planDriving(
        road,
        driven.vehicle,
        driver,
        driving.target,
        driving.workspace,
        planned,
        following.leader(intent, driven.sighting, sightings),
        false,
      );
      return plannedDrivingInput(road, driven.vehicle, driver, driving.target, driving.workspace, plan.target);
    },
    /**
     * How fast a vehicle of `model` appears at (s, its intent's lane centre) under `driver`, seeing the present vehicles
     * and standing objects as they stand now: its planned speed there behind the vehicle ahead in that lane, and short of
     * that lane's end when it ends within the lookahead, or the speed `given` (an entry appearing on the road takes the
     * player's and `APPEARANCE_CLOSING` more). Null when a driven vehicle behind in that lane whose driver does
     * not pass could not stop for it at that speed, so the appearance waits or passes like an occupied one. Drivers that
     * pass move over or match its speed; the player avoids it.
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
      const domain = laneEnd === null ? window : drivingDomainBefore(window, laneEnd, appearanceDomain);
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
      return following.followersCanStop(appearing, intent, intent.lane, sightings, (other) => !other.passes)
        ? appearing.speed
        : null;
    },
  });
}
