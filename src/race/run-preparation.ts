import type { ContentDelivery } from '../content/content-delivery.js';
import { readCourseTimeBudgets } from '../content/course-time-budgets.js';
import { admitProduct } from '../content/delivered-product.js';
import { readRacingLines } from '../content/racing-line.js';
import { admitCourseVehicles } from '../content/course-vehicles.js';
import { requireLoaded } from '../content/content-load-error.js';
import { createRunVehicle, runVehicleSha256, type RunVehicle } from '../content/run-vehicle.js';
import type { CompiledDrivingDefinition } from '../vehicle/compiled-driving-definition.js';
import type { CompiledVehicleDefinition } from '../vehicle/definition-document.js';
import { resolveRunSetup, type EntryVehicle } from './run-setup.js';
import type { RunPlan } from './run-plan.js';

/** The admitted catalogs every run is prepared from: vehicles and the game-wide driving. */
export interface RunCatalog {
  readonly vehicles: readonly CompiledVehicleDefinition[];
  readonly driving: CompiledDrivingDefinition;
}

/**
 * Prepare the run of `plan` (`planRun`): the one path from a plan to a run, which the browser and the driving scenarios
 * share. It admits the course against the vehicle catalog (`admitCourseVehicles`), then loads from delivery, once
 * each, what the run needs: every vehicle the plan may drive (`vehicleIds`), the player's reference identity, the clock's
 * time budgets (the course's reference times for the player's vehicle with the plan's margin) and, for a plan whose
 * drivers drive it (`racingLine`), the course's racing line; a product missing from delivery fails the run. `resolve(seed)` resolves the run with a seed; a DEV rebuild passes its tuned vehicle and its plan
 * (`alonePlan`), which has no budgets.
 */
export async function prepareRun(content: ContentDelivery, catalog: RunCatalog, plan: RunPlan) {
  const { vehicles, driving } = catalog;
  const { course } = plan;
  // The course's crossing cars drive catalog vehicles in their colors, admitted as the build admits them.
  const document = content.manifest.files.find((file) => file.kind === 'course' && file.id === course.id)?.path;
  requireLoaded(admitCourseVehicles(course, vehicles, document ?? course.id));
  const fieldVehicles = new Map<string, EntryVehicle>(
    plan.vehicleIds.map((id) => [
      id,
      {
        vehicle: createRunVehicle(
          vehicles.find((v) => v.compiledVehicle.id === id)!,
          driving,
        ),
      },
    ]),
  );
  const vehicleOf = (id: string) => fieldVehicles.get(id)!;
  // Its reference times and its records name the player's vehicle alone.
  const { vehicle } = vehicleOf(plan.entries[0]!.vehicleId);
  const vehicleSha256 = await runVehicleSha256(vehicle);
  // A timed run's reference times must be delivered; a missing file stops loading rather than dropping the clock.
  // Its budgets are those times with the plan's margin.
  const budgets =
    plan.timeMargin !== null
      ? await admitProduct(
          content,
          'reference-times',
          `${course.id}/${plan.entries[0]!.vehicleId}`,
          (value, document) => readCourseTimeBudgets(course, vehicleSha256, plan.timeMargin!, value, document),
        )
      : null;
  const racingLines = plan.racingLine
    ? await admitProduct(content, 'racing-line', course.id, (value, document) =>
        readRacingLines(course, value, document),
      )
    : null;
  return Object.freeze({
    plan,
    /** The player's run vehicle and its reference identity. */
    vehicle,
    vehicleSha256,
    /** Resolve the run with `seed`; a DEV rebuild passes its tuned vehicle and its plan (`alonePlan`). */
    resolve(seed: number, tuned: { readonly vehicle: RunVehicle; readonly plan: RunPlan } | null = null) {
      return tuned
        ? resolveRunSetup(tuned.plan, seed, tuned.vehicle, null, { vehicleOf, racingLines })
        : resolveRunSetup(plan, seed, vehicle, budgets, { vehicleOf, racingLines });
    },
  });
}
