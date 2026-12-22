import { admit } from '../../src/core/admission.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { formatSavedJson } from '../../src/content/saved-json.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import type { readPictureParts } from '../authoring/vehicle-folders.js';
import { drawVehicleSpriteSet } from './vehicle-pictures.js';
import {
  VEHICLE_SPRITE_SET_FORMAT,
  VEHICLE_SPRITE_SET_VERSION,
  type VehicleSpriteSetDocument,
} from '../../src/vehicle/vehicle-sprite-library.js';
import { readVehicleShapeRecipe, shapeSolids } from './vehicle-shape-recipe.js';

/** What a vehicle's pictures are made from (`readPictureParts`): the set, its recipe as written and its mechanics. */
export type PictureParts = Awaited<ReturnType<typeof readPictureParts>>;

/** Generate a sprite set from its shape recipe, its vehicle's mechanics and the product camera, as its saved file. */
export function generateShapeSpriteSet(
  { set, recipe: { path, value }, mechanics }: PictureParts,
  progress: (done: number, of: number) => void = () => {},
) {
  const recipe = requireLoaded(admit(path, () => readVehicleShapeRecipe(value)));
  const document = drawVehicleSpriteSet(
    shapeSolids(recipe, mechanics),
    recipe,
    CAMERA_DEFINITION,
    (done) => progress(done, recipe.yawVariants),
    recipe.banks?.degrees ?? 0,
  );
  return savedSet(set, document);
}

/** A drawn set as its saved file, `sprites/<set>.json`. */
export function savedSet(set: string, document: VehicleSpriteSetDocument) {
  return {
    document,
    path: `sprites/${set}.json`,
    bytes: new TextEncoder().encode(
      formatSavedJson({ format: VEHICLE_SPRITE_SET_FORMAT, version: VEHICLE_SPRITE_SET_VERSION, ...document }),
    ),
  };
}
