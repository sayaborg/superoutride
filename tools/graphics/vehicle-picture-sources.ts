import type { PNG as PngDecoder } from 'pngjs';
import { admit, readString } from '../../src/core/admission.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { formatSavedJson } from '../../src/content/saved-json.js';
import { compileVehicleMechanicsDocument } from '../../src/vehicle/definition-document.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import type { ContentStore } from '../authoring/content-store.js';
import { readVehicleCatalog, vehiclePath, VEHICLE_VIEWS, type VehicleView } from '../authoring/vehicle-folders.js';
import { decodeSpritePng } from './sprite-png.js';
import { readVehiclePictureRecipe } from './vehicle-picture-recipe.js';
import { drawVehicleSpriteSet } from './vehicle-pictures.js';
import {
  VEHICLE_SPRITE_SET_FORMAT,
  VEHICLE_SPRITE_SET_VERSION,
  type VehicleSpriteSetDocument,
} from '../../src/vehicle/vehicle-sprite-library.js';
import { readVehicleShapeRecipe, shapeSolids } from './vehicle-shape-recipe.js';
import { buildVehicleSolid, readViewPicture, type ViewPicture } from './vehicle-solid.js';

/**
 * Generate `vehicle`'s sprite set from its four-view recipe (`recipeValue`, its `pictures.json`), the views beside it,
 * its mechanics and the product camera, and return it as its saved file, `sprites/<set>.json`.
 */
export async function generateVehicleSpriteSet(
  store: ContentStore,
  vehicle: string,
  recipeValue: unknown,
  PNG: typeof PngDecoder,
  progress: (done: number, of: number) => void = () => {},
) {
  const path = `content/${vehiclePath(vehicle, 'pictures.json')}`;
  const recipe = requireLoaded(admit(path, () => readVehiclePictureRecipe(recipeValue)));
  const { set, mechanics: source } = await readVehicleParts(store, vehicle);
  const views = {} as Record<VehicleView, ViewPicture>;
  for (const view of VEHICLE_VIEWS) {
    const { width, height, pixels } = await decodeSpritePng(
      await store.read(vehiclePath(vehicle, `pictures-${view}.png`)),
      PNG,
    );
    views[view] = readViewPicture(pixels, width, height, recipe.background);
  }
  const solid = buildVehicleSolid(
    recipe,
    {
      length: source.overallLength,
      width: source.overallWidth,
      height: source.overallHeight,
      frontAxle: source.frontAxle,
      rearAxle: source.rearAxle,
      frontWheelRadius: source.frontWheelRadius,
      rearWheelRadius: source.rearWheelRadius,
    },
    views,
  );
  const document = drawVehicleSpriteSet(solid, recipe, CAMERA_DEFINITION, (done) => progress(done, recipe.yawVariants));
  return savedSet(set, document);
}

/**
 * Generate `vehicle`'s sprite set from its shape recipe (`recipeValue`, its `pictures.json`), its mechanics and the
 * product camera, and return it as its saved file.
 */
export async function generateShapeSpriteSet(
  store: ContentStore,
  vehicle: string,
  recipeValue: unknown,
  progress: (done: number, of: number) => void = () => {},
) {
  const path = `content/${vehiclePath(vehicle, 'pictures.json')}`;
  const recipe = requireLoaded(admit(path, () => readVehicleShapeRecipe(recipeValue)));
  const { set, mechanics } = await readVehicleParts(store, vehicle);
  const solids = shapeSolids(recipe, mechanics);
  const document = drawVehicleSpriteSet(
    solids,
    recipe,
    CAMERA_DEFINITION,
    (done) => progress(done, recipe.yawVariants),
    recipe.banks?.degrees ?? 0,
  );
  return savedSet(set, document);
}

/**
 * What `vehicle`'s listing names of what a recipe's drawing takes (the listing's other facts are the catalog's to
 * admit): the sprite set it makes, and the admitted, complete mechanics document whose dimensions its solid takes.
 */
export async function readVehicleParts(store: ContentStore, vehicle: string) {
  const { listings, mechanics } = await readVehicleCatalog(
    store,
    (bytes) => JSON.parse(new TextDecoder().decode(bytes)) as unknown,
  );
  const listing = listings.find((candidate) => candidate.id === vehicle);
  if (!listing) throw new RangeError(`${vehicle} is not a vehicle: content/${vehiclePath(vehicle, 'listing.json')}`);
  const { set, driven } = requireLoaded(
    admit(listing.path, () => {
      const { mechanics: driven, visuals } = listing.value as {
        mechanics?: unknown;
        visuals?: { spriteSet?: unknown };
      };
      return { set: readString(visuals?.spriteSet, '/visuals/spriteSet'), driven: readString(driven, '/mechanics') };
    }),
  );
  const source = mechanics.find((candidate) => candidate.id === driven);
  if (!source) throw new RangeError(`${vehicle}'s listing names the unknown mechanics ${driven}`);
  return {
    set,
    mechanics: requireLoaded(compileVehicleMechanicsDocument(source.value, vehicle, source.path, source.sha256)).source,
  };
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
