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
 * each, what the run needs: every vehicle the plan may drive (`vehicleIds`) with its reference identity, the clock's
 * time budgets (the course's reference times for the player's vehicle with the plan's margin) and the course's racing
 * lines. `resolve(seed)` resolves the run with a seed; a DEV rebuild passes its tuned vehicle and its plan
 * (`alonePlan`), which has no budgets. A delivery without measured products (no racing lines in its manifest: the
 * workbench's build while measurements are stale) admits only a plan without a clock, whose drivers drive the centre
 * lane for the racing line.
 */
export async function prepareRun(content: ContentDelivery, catalog: RunCatalog, plan: RunPlan) {
  const { vehicles, driving } = catalog;
  const { course } = plan;
  // The course's crossing cars drive catalog vehicles in their colors, admitted as the build admits them.
  const document = content.manifest.files.find((file) => file.kind === 'course' && file.id === course.id)?.path;
  requireLoaded(admitCourseVehicles(course, vehicles, document ?? course.id));
  const measured = content.manifest.files.some((file) => file.kind === 'racing-line');
  if (!measured && plan.timeMargin !== null) throw new RangeError('Without measured products a run has no time limit');
  const loadEntryVehicle = async (id: string): Promise<EntryVehicle & { readonly sha256: string }> => {
    const vehicle = createRunVehicle(
      vehicles.find((v) => v.compiledVehicle.id === id)!,
      driving,
    );
    const sha256 = await runVehicleSha256(vehicle);
    return { vehicle, sha256 };
  };
  const fieldVehicles = new Map<string, EntryVehicle & { readonly sha256: string }>();
  for (const id of plan.vehicleIds) fieldVehicles.set(id, await loadEntryVehicle(id));
  const player = fieldVehicles.get(plan.entries[0]!.vehicleId)!;
  const vehicleOf = (id: string) => fieldVehicles.get(id)!;
  // A timed run's reference times must be delivered; a missing file stops loading rather than dropping the clock.
  // Its budgets are those times with the plan's margin.
  const budgets =
    plan.timeMargin !== null
      ? await admitProduct(
          content,
          'reference-times',
          `${course.id}/${plan.entries[0]!.vehicleId}`,
          (value, document) => readCourseTimeBudgets(course, player.sha256, plan.timeMargin!, value, document),
        )
      : null;
  // The course's racing lines, delivered with the measured products.
  const racingLines = measured
    ? await admitProduct(content, 'racing-line', course.id, (value, document) =>
        readRacingLines(course, value, document),
      )
    : null;
  return Object.freeze({
    plan,
    /** The player's run vehicle and its reference identity. */
    vehicle: player.vehicle,
    vehicleSha256: player.sha256,
    /** Resolve the run with `seed`; a DEV rebuild passes its tuned vehicle and its plan (`alonePlan`). */
    resolve(seed: number, tuned: { readonly vehicle: RunVehicle; readonly plan: RunPlan } | null = null) {
      return tuned
        ? resolveRunSetup(tuned.plan, seed, tuned.vehicle, null, { vehicleOf, racingLines })
        : resolveRunSetup(plan, seed, player.vehicle, budgets, { vehicleOf, racingLines });
    },
  });
}
