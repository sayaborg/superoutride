import {
  createVehiclePaletteVariant,
  type VehicleSpriteImages,
  type VehicleSpriteSet,
} from '../vehicle/vehicle-sprite-set.js';

/** A vehicle's pictures with its brake lamp on or off, seen in a light: the color white has in it (RGB555). */
export type VehicleSprites = (brakeLampOn: boolean, light: number) => VehicleSpriteImages;

/** A vehicle's sprite set bound in one of its colors; each lamp state and light is made once, when first seen. */
export function createVehicleSprites(set: VehicleSpriteSet, color: string): VehicleSprites {
  const made = new Map<number, VehicleSpriteImages>();
  return (brakeLampOn, light) => {
    const key = brakeLampOn ? ~light : light;
    let images = made.get(key);
    if (!images) made.set(key, (images = createVehiclePaletteVariant(set, color, brakeLampOn, light)));
    return images;
  };
}
