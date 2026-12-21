import { dataDigest } from '../core/data-digest.js';
import type { CompiledDrivingDefinition } from '../vehicle/compiled-driving-definition.js';
import type { CompiledVehicleDefinition } from '../vehicle/definition-document.js';

/** The vehicle and driving definitions a run drives; everything else derives from them. */
export interface RunVehicle {
  readonly vehicleDefinition: CompiledVehicleDefinition;
  readonly drivingDefinition: CompiledDrivingDefinition;
}

/** The two admitted definitions a run drives, shared by browser, race, tools and scenarios. */
export function createRunVehicle(
  vehicleDefinition: CompiledVehicleDefinition,
  drivingDefinition: CompiledDrivingDefinition,
): RunVehicle {
  return Object.freeze({ vehicleDefinition, drivingDefinition });
}

/**
 * Reference identity of a run vehicle: the SHA-256 of what a run reads of it (`dataDigest`), its compiled mechanics,
 * the compiled driving, and the two facts of its listing a race reads, its form (its grid) and its contact response.
 * Its pictures, sound and names are not read by a run and are not part of it. A DEV-tuned definition outside delivery
 * has no reference identity.
 */
export function runVehicleSha256(vehicle: RunVehicle): Promise<string> {
  const { vehicleDefinition, drivingDefinition } = vehicle;
  if (drivingDefinition.sha256 === null)
    throw new Error('A driving definition outside delivery has no reference identity');
  if (vehicleDefinition.mechanicsSha256 === null)
    throw new Error('A vehicle mechanics document outside delivery has no reference identity');
  const { form, contactResponse = null } = vehicleDefinition.listing;
  return dataDigest({
    vehicle: vehicleDefinition.compiledVehicle,
    form,
    contactResponse,
    driving: drivingDefinition.compiledDriving,
  });
}
