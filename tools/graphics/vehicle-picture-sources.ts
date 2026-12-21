import type { PNG as PngDecoder } from 'pngjs';
import { admit, readString, requireAdmission } from '../../src/core/admission.js';
import { authoredDocumentSource } from '../../src/content/document-catalog.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { formatSavedJson } from '../../src/content/saved-json.js';
import { compileVehicleMechanicsDocument } from '../../src/vehicle/definition-document.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import type { ContentStore } from '../authoring/content-store.js';
import { completeVehicleMechanics } from '../authoring/vehicle-tunes.js';
import { decodeSpritePng } from './sprite-png.js';
import {
  readVehiclePictureRecipe,
  VEHICLE_PICTURE_SOURCES_DIRECTORY,
  VEHICLE_VIEWS,
  type VehicleView,
} from './vehicle-picture-recipe.js';
import { drawVehicleSpriteSet } from './vehicle-pictures.js';
import {
  VEHICLE_SPRITE_SET_FORMAT,
  VEHICLE_SPRITE_SET_VERSION,
  type VehicleSpriteSetDocument,
} from '../../src/vehicle/vehicle-sprite-library.js';
import { readVehicleShapeRecipe, shapeSolids } from './vehicle-shape-recipe.js';
import { buildVehicleSolid, readViewPicture, type ViewPicture } from './vehicle-solid.js';

/**
 * Generate vehicle sprite set `set` from its sources under `vehicle-picture-sources/` (`<set>.json`, the recipe, and
 * the views `<set>-front.png`, `-side`, `-rear` and `-top`), the mechanics document its recipe names and the product
 * camera, and return it as its saved file, `sprites/<set>.json`.
 */
export async function generateVehicleSpriteSet(
  store: ContentStore,
  set: string,
  PNG: typeof PngDecoder,
  progress: (done: number, of: number) => void = () => {},
) {
  const base = `${VEHICLE_PICTURE_SOURCES_DIRECTORY}/${set}`;
  const json = async (path: string) => JSON.parse(new TextDecoder().decode(await store.read(path))) as unknown;
  const recipeValue = await json(`${base}.json`);
  const recipe = requireLoaded(admit(`content/${base}.json`, () => readVehiclePictureRecipe(recipeValue)));
  const source = await readVehicleMechanics(store, recipe.vehicle);
  const views = {} as Record<VehicleView, ViewPicture>;
  for (const view of VEHICLE_VIEWS) {
    const { width, height, pixels } = await decodeSpritePng(await store.read(`${base}-${view}.png`), PNG);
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
 * Generate vehicle sprite set `set` from its shape recipe, `vehicle-picture-sources/<set>.json` (its value
 * `recipeValue`), the mechanics document it names and the product camera, and return it as its saved file.
 */
export async function generateShapeSpriteSet(
  store: ContentStore,
  set: string,
  recipeValue: unknown,
  progress: (done: number, of: number) => void = () => {},
) {
  const path = `content/${VEHICLE_PICTURE_SOURCES_DIRECTORY}/${set}.json`;
  const recipe = requireLoaded(admit(path, () => readVehicleShapeRecipe(recipeValue)));
  const solids = shapeSolids(recipe, await readVehicleMechanics(store, recipe.vehicle));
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
 * The admitted mechanics document `vehicle` drives, whose dimensions a recipe's solid takes: the one its listing,
 * `vehicle-listings/<vehicle>.json`, names (the listing's other facts are the catalog's to admit), complete.
 */
export async function readVehicleMechanics(store: ContentStore, vehicle: string) {
  const json = async (path: string) => JSON.parse(new TextDecoder().decode(await store.read(path))) as unknown;
  const listingPath = `vehicle-listings/${vehicle}.json`,
    listing = await json(listingPath);
  const id = requireLoaded(
    admit(`content/${listingPath}`, () => {
      requireAdmission(typeof listing === 'object' && listing !== null, 'invalid_shape', '', 'Expected a JSON object');
      return readString((listing as { mechanics?: unknown }).mechanics, '/mechanics');
    }),
  );
  const sources = [];
  for (const name of await store.list('vehicles'))
    if (name.endsWith('.json'))
      sources.push(
        await authoredDocumentSource(
          name.slice(0, -'.json'.length),
          `content/vehicles/${name}`,
          await json(`vehicles/${name}`),
        ),
      );
  const source = requireLoaded(await completeVehicleMechanics(sources)).find((candidate) => candidate.id === id);
  if (!source) throw new RangeError(`${vehicle}'s listing names the unknown mechanics ${id}`);
  return requireLoaded(compileVehicleMechanicsDocument(source.value, vehicle, source.path, source.sha256)).source;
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
