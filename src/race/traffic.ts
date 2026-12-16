import { AFTERFIRE_SALT, mix, vehicleWord } from './seed-mix.js';
import type { ResolvedTraffic, TrafficCandidate } from './run-setup.js';
import type { createCourseLaneField } from './course-lane-field.js';
import type { LaneIntent, PathOffset } from './lane-following.js';
import type { createLaneDriving } from './lane-driving.js';
import type { createVehiclePlacement } from './vehicle-placement.js';
import { createPlannedDriverWorkspace } from './planned-driver.js';
import { createRecoveryState } from './recovery.js';
import { createSafetyNet } from './safety-net.js';
import { createContactResponse } from './contact-response.js';
import {
  advancePresentVehicle,
  createPresentVehicle,
  type PresentVehicle,
  type VehicleDriving,
} from './present-vehicle.js';
import {
  createCompetitorObservation,
  writeCompetitorObservation,
  type CompetitorObservation,
} from './competitor-observation.js';
import { SIM_DT } from './fixed-step.js';
import { createVehicle } from '../vehicle/physics/vehicle-physics.js';
import type { VehicleModel } from '../vehicle/physics/vehicle-model.js';
import type { VehicleWorld } from '../course/vehicle-world.js';
import type { PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';

/**
 * Salts separating a traffic group's draws from its seed: the position offset and, per position, vehicle, color, lane;
 * and the salt of a later group's seed.
 */
const TRAFFIC_SALTS = Object.freeze({
  offset: 0x7f4a7c15,
  vehicle: 0x632be5ab,
  color: 0x9e3779b1,
  lane: 0x85ebca77,
  group: 0x2545f491,
});
/** The 32-bit hash range, mapping a hash to [0, 1). */
const HASH_RANGE = 2 ** 32;

/**
 * The seed traffic group `group` (its index in the run's traffic) draws from: the run seed for the first, so that a
 * run of one group draws as before groups; a mix of it for the second, whose positions and draws are then its own.
 */
export function trafficGroupSeed(seed: number, group: number): number {
  return group === 0 ? seed : mix(seed ^ TRAFFIC_SALTS.group ^ group);
}

/** A draw for a traffic group's position `position` from the group's seed: an integer in [0, count). */
export function trafficDraw(
  seed: number,
  kind: Exclude<keyof typeof TRAFFIC_SALTS, 'offset'>,
  position: number,
  count: number,
): number {
  return mix(mix(mix(seed ^ TRAFFIC_SALTS[kind]) ^ position)) % count;
}

/**
 * The candidate a draw in [0, total weight) falls on, each candidate taking as many values as its weight, in order;
 * with every weight 1 the draw is the candidate's index.
 */
export function weightedCandidate<T extends { readonly weight: number }>(candidates: readonly T[], draw: number): T {
  let remaining = draw;
  for (const candidate of candidates) {
    if (remaining < candidate.weight) return candidate;
    remaining -= candidate.weight;
  }
  throw new RangeError('A traffic draw lies beyond its candidates');
}

/**
 * A traffic group's flow along the Route (Stage LW): its positions k (every integer) stand at
 * `σ_k(t) = offset + k × spacing + speed × t` at simulation second t, the offset in [0, spacing) drawn from the group's
 * seed (`trafficGroupSeed`). `within(from, to, t)` writes the first and last positions standing in [from, to] at t
 * (first > last when none).
 */
export function createTrafficFlow(traffic: Pick<ResolvedTraffic, 'spacing' | 'speed'>, seed: number) {
  const { spacing, speed } = traffic;
  const offset = (mix(seed ^ TRAFFIC_SALTS.offset) / HASH_RANGE) * spacing;
  const station = (position: number, t: number) => offset + position * spacing + speed * t;
  return Object.freeze({
    station,
    within(from: number, to: number, t: number, out: { first: number; last: number }) {
      out.first = Math.ceil((from - station(0, t)) / spacing);
      out.last = Math.floor((to - station(0, t)) / spacing);
      return out;
    },
  });
}

/** One traffic vehicle: a present vehicle its driver always drives, and its observation. */
export interface TrafficMotion extends PresentVehicle {
  readonly driving: VehicleDriving;
  readonly observation: CompetitorObservation;
}

/** A traffic vehicle in its field: its group and its position in the group's flow. */
interface TrafficVehicle extends TrafficMotion {
  readonly group: TrafficGroup;
  readonly position: number;
}

/** One position of a traffic group that entered the live window: the group, the position and its station. */
interface TrafficVisit {
  readonly group: TrafficGroup;
  readonly position: number;
  readonly s: number;
}

/**
 * A traffic group in a run: its resolved settings, its index, its seed, its flow and the positions in the live window
 * at its last update.
 */
interface TrafficGroup {
  readonly traffic: ResolvedTraffic;
  readonly index: number;
  readonly seed: number;
  readonly totalWeight: number;
  readonly flow: ReturnType<typeof createTrafficFlow>;
  readonly live: { first: number; last: number };
}

/**
 * The run's traffic, its one or two groups' flows shown in the live window (Stage LW): a position appears where its
 * flow stands when it crosses either end of the window into it, every group's in Route order, drives as rivals do, and
 * leaves once its vehicle is outside the window; it may appear again when it next crosses in, never while its vehicle
 * is present. A position that cannot appear when it crosses in waits for its next crossing. A vehicle appearing in an
 * update counts as occupying its place for the positions after it in that update, of either group. It shares the
 * Route, the vehicle models, placement and the drivers' lane decisions with the competitors, and reads the live window
 * (`live`).
 */
export function createTrafficField(options: {
  readonly traffic: readonly ResolvedTraffic[] | null;
  readonly seed: number;
  readonly runtime: {
    readonly readers: VehicleWorld & { readonly coordinates: PlanCoordinateReader };
    readonly window: {
      readonly start: number;
      readonly end: number;
      readonly terminal: number | null;
      at(s: number): unknown;
    };
  };
  readonly laneField: ReturnType<typeof createCourseLaneField>;
  readonly modelOf: (vehicle: TrafficCandidate['vehicle']) => VehicleModel;
  readonly placement: ReturnType<typeof createVehiclePlacement>;
  readonly laneDriving: ReturnType<typeof createLaneDriving>;
  /** Takes the racing line at station s from lateral l, as an appearing rival does: its intent and new path offset. */
  readonly takeLine: (intent: LaneIntent, s: number, l: number) => PathOffset;
  /** The live window: the player's Route station and how far it reaches either way. */
  readonly live: { readonly center: () => number; readonly meters: number };
  readonly simulationSeconds: () => number;
}) {
  const { runtime, laneField, modelOf, placement, laneDriving, takeLine, live } = options;
  const outside = (s: number) => Math.abs(s - live.center()) > live.meters;
  const vehicles: TrafficVehicle[] = [];
  // The positions in the window when the run begins are in it already: they never crossed in.
  const groups: readonly TrafficGroup[] = (options.traffic ?? []).map((traffic, index) => {
    const seed = trafficGroupSeed(options.seed, index);
    const flow = createTrafficFlow(traffic, seed);
    return {
      traffic,
      index,
      seed,
      totalWeight: traffic.candidates.reduce((sum, candidate) => sum + candidate.weight, 0),
      flow,
      live: flow.within(live.center() - live.meters, live.center() + live.meters, options.simulationSeconds(), {
        first: 0,
        last: -1,
      }),
    };
  });
  const now = { first: 0, last: -1 };
  // The positions an update visits, and the traffic appearing in it, which the present vehicles do not hold yet.
  const visits: TrafficVisit[] = [];
  const appearing: TrafficVehicle[] = [];
  // The vehicle of each group's positions present, by group, then position.
  const present = (group: TrafficGroup, position: number) =>
    vehicles.some((motion) => motion.group === group && motion.position === position);
  // A position passes unused when its vehicle is present, the Route does not reach it, its road has one lane, its
  // place is occupied, by a present vehicle or one appearing before it in the same update, or a vehicle behind whose
  // driver does not pass could not stop for it.
  const appear = ({ group, position, s }: TrafficVisit) => {
    if (present(group, position) || !runtime.window.at(s)) return;
    const { traffic, seed } = group;
    const candidate = weightedCandidate(traffic.candidates, trafficDraw(seed, 'vehicle', position, group.totalWeight));
    const model = modelOf(candidate.vehicle);
    const intent: LaneIntent = {
      lane: 0,
      at: s,
      width: model.compiledVehicle.footprint,
    };
    const road = laneField.roadLanes(s, intent.width);
    // Traffic appears only on roads of two or more lanes there for it.
    if (road.length < 2) return;
    intent.lane = road[trafficDraw(seed, 'lane', position, road.length)]!;
    let lane = (station: number) => laneField.targetL(station, intent);
    const l = lane(s);
    if (placement.occupied(model, s, l, appearing)) return;
    const speed = laneDriving.appearanceSpeed(model, s, intent, candidate.driver);
    if (speed === null) return;
    // Traffic of the racing line takes it from its lane's centre where it appears, as an appearing rival does.
    const offset = traffic.path === 'line' ? takeLine(intent, s, l) : null;
    if (offset) lane = (station: number) => laneField.targetL(station, intent);
    // The first group's IDs are TRAFFIC_0001, … for positions 0, 1, … and TRAFFIC_-0001, … for −1, …; the second's
    // TRAFFIC_2_0001, ….
    const number = position < 0 ? `-${String(-position).padStart(4, '0')}` : String(position + 1).padStart(4, '0');
    const id = `TRAFFIC_${group.index === 0 ? '' : `${group.index + 1}_`}${number}`;
    const vehicle = createVehicle(model, runtime.readers, {
      s,
      l,
      initialSpeed: speed,
      seed: vehicleWord(options.seed, AFTERFIRE_SALT, id),
    });
    const color = candidate.colors[trafficDraw(seed, 'color', position, candidate.colors.length)]!;
    const driving = {
      driver: candidate.driver,
      intent,
      offset,
      // Traffic plans in turn by its position on the Route.
      workspace: createPlannedDriverWorkspace(position),
      target: lane,
      net: createSafetyNet(),
    };
    const motion: TrafficVehicle = Object.assign(
      createPresentVehicle(
        id,
        {
          vehicle,
          model,
          recovery: createRecoveryState(vehicle),
          contactResponse: createContactResponse(candidate.vehicle.vehicleDefinition.listing.contactResponse),
        },
        driving,
        candidate.driver.steering,
        placement.recoveryPlace,
      ),
      {
        driving,
        group,
        position,
        observation: createCompetitorObservation(
          id,
          candidate.vehicle.vehicleDefinition.compiledVehicle.id,
          color,
          candidate.vehicle.vehicleDefinition.listing.form,
        ),
      },
    );
    vehicles.push(motion);
    appearing.push(motion);
    writeCompetitorObservation(motion.observation, vehicle, motion.step.input, options.simulationSeconds());
  };
  return Object.freeze({
    /** The traffic present, in order of appearance. */
    vehicles: vehicles as readonly TrafficMotion[],
    /** One step of every traffic vehicle: its driver's input and ordinary mechanics with recovery. */
    advance() {
      for (const motion of vehicles)
        advancePresentVehicle(runtime.readers, motion, laneDriving.drive(motion), motion.driving.driver.steering);
    },
    /**
     * Traffic outside the live window leaves, then the positions that crossed into it appear; true when either changed.
     */
    update(): boolean {
      if (groups.length === 0) return false;
      const before = vehicles.length;
      for (let i = vehicles.length - 1; i >= 0; i -= 1)
        if (outside(vehicles[i]!.vehicle.course.s)) vehicles.splice(i, 1);
      // Every group's positions in the window now that were not at its last update, in Route order (a sort that keeps
      // each group's own order).
      // The update ends a step, which the simulation seconds count once it is over.
      const t = options.simulationSeconds() + SIM_DT;
      visits.length = 0;
      for (const group of groups) {
        const was = group.live;
        group.flow.within(live.center() - live.meters, live.center() + live.meters, t, now);
        for (let position = now.first; position <= now.last; position += 1)
          if (position < was.first || position > was.last)
            visits.push({ group, position, s: group.flow.station(position, t) });
        was.first = now.first;
        was.last = now.last;
      }
      visits.sort((a, b) => a.s - b.s);
      appearing.length = 0;
      for (const visit of visits) appear(visit);
      return vehicles.length !== before || appearing.length > 0;
    },
  });
}
