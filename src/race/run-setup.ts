import { compilePlannedDriver, type PlannedDriver } from './planned-driver.js';
import { SIM_DT } from './fixed-step.js';
import { assertBodyContactStability } from '../vehicle/physics/body-contact.js';
import { createVehicleModel, VEHICLE_SUBSTEPS, type VehicleModel } from '../vehicle/physics/vehicle-model.js';
import { createVehicleLimits, type VehicleLimits } from '../vehicle/vehicle-limits.js';
import type { CourseTimeBudgets } from '../content/course-time-budgets.js';
import type { RacingLines } from '../content/racing-line.js';
import type { RunVehicle } from '../content/run-vehicle.js';
import type { TrafficSettings } from '../course/run-rules.js';
import { drawRivalPairs, vehicleColors } from './free-play-field.js';
import { crossingVehicleIds, type EntryPart, type RunPlan } from './run-plan.js';
import { spriteSetColors } from '../vehicle/vehicle-sprite-set.js';
import { KILOMETERS_PER_HOUR_PER_METER_PER_SECOND } from '../vehicle/physics/vehicle-definitions.js';

/** An entry's run vehicle. */
export interface EntryVehicle {
  readonly vehicle: RunVehicle;
}

/** One competitor of a run: its planned part (`EntryPart`), its run vehicle and its color, drawn where the plan left it. */
export interface RunEntry extends EntryPart, EntryVehicle {
  /** A color of the vehicle's sprite set. */
  readonly color: string;
}

/** A traffic vehicle candidate: its run vehicle, its sprite colors and its driver, compiled once. */
export interface TrafficCandidate extends EntryVehicle {
  readonly colors: readonly string[];
  /** Its integer share of the draw. */
  readonly weight: number;
  readonly driver: PlannedDriver;
}

/**
 * A run vehicle's mechanics model at the race's fixed step, the limits its drivers plan with, and its speed cap: the
 * steady speed on a level straight of the planning reference (unit grip, no rolling resistance).
 */
export interface RunMechanics {
  readonly model: VehicleModel;
  readonly limits: VehicleLimits;
  readonly speedCap: number;
}

/** A run vehicle's mechanics, as every run and its drivers build them. */
export function createRunMechanics(runVehicle: RunVehicle): RunMechanics {
  const model = createVehicleModel(runVehicle, SIM_DT);
  const limits = createVehicleLimits(model);
  return Object.freeze({ model, limits, speedCap: limits.speedCap(0) });
}

/**
 * A resolved traffic group of the run: metres between its vehicles in the live window, its path and the candidates
 * drawn for them.
 */
export interface ResolvedTraffic {
  readonly spacing: number;
  readonly path: TrafficSettings['path'];
  readonly candidates: readonly TrafficCandidate[];
}

/**
 * Resolve a run's plan (`planRun`) with its `seed` before actors/ticks exist: what the plan leaves to chance and the
 * run vehicles it drives. Graph and catalog objects remain shared references. Each entry takes its run vehicle (the
 * player's `vehicle`, every other from `field.vehicleOf`); an entry without a color, the player's vehicle in a class of
 * any vehicle, takes a color the seed draws among that vehicle's, apart from the player's while it has others
 * (`drawRivalPairs`). Traffic candidates come from `field.vehicleOf` with their drivers, compiled once.
 */
export function resolveRunSetup(
  plan: RunPlan,
  seed: number,
  vehicle: RunVehicle,
  budgets: CourseTimeBudgets | null = null,
  field: {
    /** Every other vehicle's run vehicle; a run with rivals, traffic or crossing cars requires it. */
    readonly vehicleOf?: (vehicleId: string) => EntryVehicle;
    /** The course's racing lines; without them drivers' racing line is the centre lane. */
    readonly racingLines?: RacingLines | null;
  } = {},
) {
  const { course } = plan;
  // The run's body contact: its driving definition's spring-damper, the one every contact in the run reads,
  // admitted stable at the race's fixed step.
  const { bodyContact } = vehicle.drivingDefinition.compiledDriving;
  assertBodyContactStability(bodyContact, SIM_DT, VEHICLE_SUBSTEPS);
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
    throw new RangeError('Run seed must be a 32-bit unsigned integer');
  const [player, ...rivals] = plan.entries;
  if (vehicle.vehicleDefinition.compiledVehicle.id !== player!.vehicleId)
    throw new Error("The run vehicle is not the plan's player's vehicle");
  if (plan.timeMargin !== null && !budgets)
    throw new RangeError('A time limit requires current, complete reference runs');
  if (plan.vehicleIds.length > 1 && !field.vehicleOf)
    throw new RangeError('A run with rivals, traffic or crossing cars requires their run vehicles');
  const vehicleOf = (id: string): EntryVehicle => (id === player!.vehicleId ? { vehicle } : field.vehicleOf!(id));
  // Each crossing car's vehicle, which it drives in the palette its course names, admitted with the course
  // (`admitCourseVehicles`).
  const crossingVehicles = new Map(
    crossingVehicleIds(course).map((id) => [id, vehicleOf(id).vehicle.vehicleDefinition] as const),
  );
  // Each run vehicle's model and limits, built once; entries and traffic sharing a vehicle share them.
  const mechanics = new Map<RunVehicle, RunMechanics>();
  const mechanicsOf = (runVehicle: RunVehicle) => {
    let resolved = mechanics.get(runVehicle);
    if (!resolved) mechanics.set(runVehicle, (resolved = createRunMechanics(runVehicle)));
    return resolved;
  };
  // The roles' utilizations (K, 2026-11-12), the run vehicle's driving definition's: the standard driver, which drives
  // the player's vehicle on request and after GOAL, and traffic.
  const { roles } = vehicle.drivingDefinition.compiledDriving;
  // Each vehicle's standard driver, compiled once at the standard utilization and its speed cap.
  const drivers = new Map<RunVehicle, PlannedDriver>();
  const driverOf = (runVehicle: RunVehicle) => {
    let driver = drivers.get(runVehicle);
    if (!driver) {
      const { model, limits, speedCap } = mechanicsOf(runVehicle);
      drivers.set(
        runVehicle,
        (driver = compilePlannedDriver(model, limits, roles.standard.utilization, speedCap, true)),
      );
    }
    return driver;
  };
  // The colors the plan leaves to the seed: the player's vehicle's, apart from the player's while it has others.
  const playerVehicle = vehicle.vehicleDefinition;
  const drawn = drawRivalPairs(
    seed,
    rivals.filter((entry) => entry.color === null).length,
    vehicleColors(playerVehicle),
    { vehicle: player!.vehicleId, color: player!.color! },
  );
  let draw = 0;
  const entries: readonly RunEntry[] = Object.freeze(
    plan.entries.map(({ vehicleId, color, source: _, ...part }) =>
      Object.freeze({ ...part, ...vehicleOf(vehicleId), color: color ?? drawn[draw++]!.color }),
    ),
  );
  // Each traffic group drives each candidate vehicle's driver at the traffic utilization, capped at the group's one
  // traffic speed, converted from km/h here once (a vehicle slower than it keeps its own maximum speed); each driver is
  // compiled once here. A group without a traffic speed drives each vehicle to its own top speed.
  const traffic: readonly ResolvedTraffic[] | null =
    plan.traffic &&
    Object.freeze(
      plan.traffic.map((group) => {
        const trafficSpeed =
          group.speedKilometersPerHour === null
            ? null
            : group.speedKilometersPerHour / KILOMETERS_PER_HOUR_PER_METER_PER_SECOND;
        return Object.freeze({
          spacing: 1000 / group.density,
          path: group.path,
          candidates: Object.freeze(
            group.vehicles.map((id, index) => {
              const candidate = vehicleOf(id);
              const { model, limits, speedCap } = mechanicsOf(candidate.vehicle);
              return Object.freeze({
                ...candidate,
                colors: spriteSetColors(candidate.vehicle.vehicleDefinition.spriteSet),
                weight: group.weights[index]!,
                // Traffic never changes lanes to pass; it follows a slower vehicle in its lane and merges where its
                // lane ends.
                driver: compilePlannedDriver(
                  model,
                  limits,
                  roles.traffic.utilization,
                  trafficSpeed === null ? speedCap : Math.min(trafficSpeed, speedCap),
                  false,
                ),
              });
            }),
          ),
        });
      }),
    );
  return Object.freeze({
    course,
    plan,
    /** The run's 32-bit unsigned random seed; traffic derives from it. */
    seed,
    entries,
    traffic,
    /** A run vehicle's model, limits and speed cap. */
    mechanicsOf,
    /** A crossing car's vehicle by its id. */
    crossingVehicleOf: (id: string) => crossingVehicles.get(id)!.compiledVehicle,
    /** The course's racing lines, which rivals and the player's run driver drive; null without them. */
    racingLines: field.racingLines ?? null,
    /** The standard driver of a run vehicle, at the standard utilization and its speed cap. */
    driverOf,
    budgets: plan.timeMargin !== null ? budgets : null,
    /** Rank limit N by gate ID. */
    rankLimits: plan.rankLimits,
    bodyContact,
  });
}

export type RunSetup = ReturnType<typeof resolveRunSetup>;
