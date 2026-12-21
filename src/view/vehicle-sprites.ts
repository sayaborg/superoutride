import {
  createVehiclePaletteVariant,
  type VehicleSpriteImages,
  type VehicleSpriteSet,
} from '../vehicle/vehicle-sprite-set.js';

export interface VehicleSpriteStates {
  readonly off: VehicleSpriteImages;
  readonly on: VehicleSpriteImages;
}

/** A vehicle's sprite set bound in one of its colors, brake lamp off and on; each image supplies its own palette. */
export function createVehicleSprites(set: VehicleSpriteSet, color: string): VehicleSpriteStates {
  return Object.freeze({
    off: createVehiclePaletteVariant(set, color),
    on: createVehiclePaletteVariant(set, color, true),
  });
}
