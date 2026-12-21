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
 * The offset in [0, spacing) of a traffic group's first vehicle from the live window's rear end when the run begins,
 * drawn from the group's seed (`trafficGroupSeed`).
 */
export function trafficOffset(spacing: number, seed: number): number {
  return (mix(seed ^ TRAFFIC_SALTS.offset) / HASH_RANGE) * spacing;
}

/** One traffic vehicle: a present vehicle its driver always drives, and its observation. */
export interface TrafficMotion extends PresentVehicle {
  readonly driving: VehicleDriving;
  readonly observation: CompetitorObservation;
}

/** A traffic vehicle in its field: its group and its position, the number its draws and ID come from. */
interface TrafficVehicle extends TrafficMotion {
  readonly group: TrafficGroup;
  readonly position: number;
}

/**
 * One of a traffic group's places in the live window: its vehicle while present; otherwise the position it waits to
 * appear as and where, a Route station when the run begins, then the window's front (+1) or rear (−1) end.
 */
interface TrafficSlot {
  readonly group: TrafficGroup;
  motion: TrafficVehicle | null;
  position: number;
  at: { readonly s: number } | { readonly end: 1 | -1 };
}

/** One waiting slot's attempt to appear in an update: the slot and its station. */
interface TrafficVisit {
  readonly slot: TrafficSlot;
  readonly s: number;
}

/** A traffic group in a run: its resolved settings, its index, its seed and the next position it draws. */
interface TrafficGroup {
  readonly traffic: ResolvedTraffic;
  readonly index: number;
  readonly seed: number;
  readonly totalWeight: number;
  next: number;
}

/**
 * The run's traffic, its one or two groups in the live window, a ring (Stage LW; K, 2026-12-20: the same density of
 * traffic around the player whatever it drives): each group holds its vehicles in the window at its spacing when the
 * run begins, from its drawn offset (`trafficOffset`) on, and keeps that many places for the whole run. A vehicle
 * outside the window leaves, and its place waits to appear at the window's other end as a new position: one left behind
 * appears at the front end, one gone ahead at the rear end. A waiting place tries every update, in Route order across
 * the groups, and a vehicle is present, occupying its place for every placement after it, from the moment it appears
 * (`presentChanged`). Traffic drives as
 * rivals do; it shares the Route, the vehicle models, placement and the drivers' lane decisions with the competitors,
 * and reads the live window (`live`).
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
  /** Called at once whenever a traffic vehicle appears or leaves, so the race's present vehicles stay current. */
  readonly presentChanged: () => void;
}) {
  const { runtime, laneField, modelOf, placement, laneDriving, takeLine, live } = options;
  const outside = (s: number) => Math.abs(s - live.center()) > live.meters;
  const vehicles: TrafficVehicle[] = [];
  const slots: TrafficSlot[] = [];
  for (const [index, traffic] of (options.traffic ?? []).entries()) {
    const seed = trafficGroupSeed(options.seed, index);
    const group: TrafficGroup = {
      traffic,
      index,
      seed,
      totalWeight: traffic.candidates.reduce((sum, candidate) => sum + candidate.weight, 0),
      next: 0,
    };
    const rear = live.center() - live.meters;
    for (let s = rear + trafficOffset(traffic.spacing, seed); s <= live.center() + live.meters; s += traffic.spacing)
      slots.push({ group, motion: null, position: group.next++, at: { s } });
  }
  // The waiting places an update visits.
  const visits: TrafficVisit[] = [];
  // A place waits on when the Route does not reach its station, its road has one lane, its place is occupied, by a
  // present vehicle (one appearing before it in the same update included), or a vehicle behind whose driver does not
  // pass could not stop for it.
  const appear = ({ slot, s }: TrafficVisit) => {
    if (!runtime.window.at(s)) return;
    const { group, position } = slot;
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
    if (placement.occupied(model, s, l)) return;
    const speed = laneDriving.appearanceSpeed(model, s, intent, candidate.driver);
    if (speed === null) return;
    // Traffic of the racing line takes it from its lane's centre where it appears, as an appearing rival does.
    const offset = traffic.path === 'line' ? takeLine(intent, s, l) : null;
    if (offset) lane = (station: number) => laneField.targetL(station, intent);
    // The first group's IDs are TRAFFIC_0001, … for positions 0, 1, …; the second's TRAFFIC_2_0001, ….
    const number = String(position + 1).padStart(4, '0');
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
    slot.motion = motion;
    vehicles.push(motion);
    options.presentChanged();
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
    /** Traffic outside the live window leaves, then the waiting places appear. */
    update() {
      if (slots.length === 0) return;
      const before = vehicles.length;
      const center = live.center();
      for (const slot of slots) {
        const s = slot.motion?.vehicle.course.s;
        if (s === undefined || !outside(s)) continue;
        vehicles.splice(vehicles.indexOf(slot.motion!), 1);
        slot.motion = null;
        slot.position = slot.group.next++;
        slot.at = { end: s < center ? 1 : -1 };
      }
      if (vehicles.length !== before) options.presentChanged();
      visits.length = 0;
      for (const slot of slots)
        if (!slot.motion) visits.push({ slot, s: 's' in slot.at ? slot.at.s : center + slot.at.end * live.meters });
      // In Route order; the sort keeps the places' own order at one station.
      visits.sort((a, b) => a.s - b.s);
      for (const visit of visits) {
        appear(visit);
        // A place the run began with waits, once it could not appear there, at the front end.
        if (!visit.slot.motion && 's' in visit.slot.at) visit.slot.at = { end: 1 };
      }
    },
  });
}
