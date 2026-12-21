import { DefinitionDomainError } from '../core/admission.js';
import type { CompiledEngineSound } from './engine-sound.js';

/** What an engine sound reads of its vehicle's engine. */
export interface EngineFacts {
  readonly displacementCc: number;
  readonly compressionRatio: number;
}

/**
 * An engine sound as one vehicle sounds it: the sound and its cylinders as the vehicle's engine has them, taken once
 * where the vehicle catalog resolves the sound.
 */
export interface VehicleEngineSound extends CompiledEngineSound {
  /** One cylinder's swept volume, m³: the displacement over the cylinders. */
  readonly sweptVolume: number;
  /** The geometric compression ratio: the clearance volume is the swept volume over (ratio - 1). */
  readonly compressionRatio: number;
}

/**
 * `sound` as the vehicle with the admitted `engine` sounds it. A displacement positive in cubic centimetres may still be
 * no volume once in cubic metres over the sound's cylinders: one cylinder's swept volume must be finite and positive
 * (`DefinitionDomainError` at `displacementCc`), as the exhaust divides by it.
 */
export function compileVehicleEngineSound(sound: CompiledEngineSound, engine: EngineFacts): VehicleEngineSound {
  const cylinders = sound.firingPhases.length,
    sweptVolume = (engine.displacementCc * 1e-6) / cylinders;
  if (!(Number.isFinite(sweptVolume) && sweptVolume > 0))
    throw new DefinitionDomainError(
      'displacementCc',
      `Expected one cylinder's swept volume, the displacement over the sound's ${cylinders} cylinders, finite and positive in m³`,
    );
  return Object.freeze({ ...sound, sweptVolume, compressionRatio: engine.compressionRatio });
}
