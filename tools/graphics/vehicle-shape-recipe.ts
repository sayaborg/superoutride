import {
  readDocument,
  readEnum,
  readNumber,
  readRecord,
  readString,
  requireAdmission,
} from '../../src/core/admission.js';
import type { VehicleMechanicsDocument } from '../../src/vehicle/definition-document.js';
import { createProceduralVehicleSolid } from './procedural-vehicle-solid.js';
import {
  drawFormulaCar,
  drawRacingBike,
  readFormulaCarShape,
  readRacingBikeShape,
  type FormulaCarShape,
  type RacingBikeShape,
} from './racing-vehicle-shapes.js';
import { drawRoadBike, readRoadBikeShape, type RoadBikeShape } from './road-bike-shapes.js';
import { readPictureColors } from './vehicle-picture-recipe.js';
import type { VehiclePictureStyle } from './vehicle-pictures.js';
import type { VehicleSolid } from './vehicle-solid.js';

/**
 * A vehicle shape recipe ([Shape solids](../../docs/image-assets.md#shape-solids)): a set drawn from an authored shape
 * of boxes, ellipsoids, cylinders and wheels about the mechanics document's axles and dimensions, one shape of a kind
 * with every part that differs between vehicles given here, its bank images and the shared baker's colors. It is
 * production-only data, saved under `content/vehicle-picture-sources/<set>.json`.
 */
export const VEHICLE_SHAPE_RECIPE_FORMAT = 'superoutride.vehicle-shape-recipe';
export const VEHICLE_SHAPE_RECIPE_VERSION = 1;

/** The kinds of shape, each its own maker of surfaces. */
const SHAPE_KINDS = ['road-bike', 'formula-car', 'racing-bike'] as const;
type VehicleShape = RoadBikeShape | FormulaCarShape | RacingBikeShape;

export interface VehicleShapeRecipe extends VehiclePictureStyle {
  /** The mechanics document whose axles, wheels and dimensions place the shape: `content/vehicles/<vehicle>.json`. */
  readonly vehicle: string;
  /** The distance between neighbouring surface samples, metres. */
  readonly spacing: number;
  /** Bank images, `count` of them (odd) evenly over ±`degrees`; absent, one upright image. */
  readonly banks: { readonly count: number; readonly degrees: number } | null;
  readonly shape: VehicleShape;
}

/** Admit a shape recipe document. */
export function readVehicleShapeRecipe(value: unknown): VehicleShapeRecipe {
  const has = (field: string) => typeof value === 'object' && value !== null && Object.hasOwn(value, field);
  const document = readDocument(
    value,
    [
      'format',
      'version',
      'vehicle',
      'yawVariants',
      'spacing',
      ...(has('banks') ? ['banks'] : []),
      'shape',
      'slots',
      'bodyKeys',
      'palettes',
      'paint',
      'glass',
      'brakeLamp',
    ],
    VEHICLE_SHAPE_RECIPE_FORMAT,
    VEHICLE_SHAPE_RECIPE_VERSION,
  );
  const banks = has('banks')
    ? (() => {
        const b = readRecord(document.banks, '/banks', ['count', 'degrees']);
        const count = readNumber(b.count, '/banks/count', { min: 3, max: 15, integer: true });
        requireAdmission(count % 2 === 1, 'invalid_value', '/banks/count', 'Expected an odd count, one upright');
        return Object.freeze({
          count,
          degrees: readNumber(b.degrees, '/banks/degrees', { min: 0, max: 90, exclusiveMin: true, exclusiveMax: true }),
        });
      })()
    : null;
  const shapeValue = document.shape;
  const kind = readEnum(
    typeof shapeValue === 'object' && shapeValue !== null ? (shapeValue as { kind?: unknown }).kind : undefined,
    SHAPE_KINDS,
    '/shape/kind',
  );
  const shape =
    kind === 'road-bike'
      ? readRoadBikeShape(document.shape, '/shape')
      : kind === 'formula-car'
        ? readFormulaCarShape(document.shape, '/shape')
        : readRacingBikeShape(document.shape, '/shape');
  const paint = readRecord(document.paint, '/paint', ['exposure']);
  const glass = readRecord(document.glass, '/glass', ['glint']);
  return Object.freeze({
    vehicle: readString(document.vehicle, '/vehicle'),
    yawVariants: readNumber(document.yawVariants, '/yawVariants', { min: 1, max: 256, integer: true }),
    spacing: readNumber(document.spacing, '/spacing', { min: 0.001, max: 0.05 }),
    banks,
    shape,
    ...readPictureColors(document, 0),
    paint: Object.freeze({
      exposure: readNumber(paint.exposure, '/paint/exposure', { min: 0, max: 4, exclusiveMin: true }),
    }),
    glass: Object.freeze({ glint: readNumber(glass.glint, '/glass/glint', { min: 0, max: 255 }) }),
  });
}

/**
 * A shape recipe's solids about the vehicle's mechanics: its shape's surfaces sampled at its spacing, then banked into
 * each bank image from leaning left to leaning right, its lowest sample put back on the road; one upright without banks.
 */
export function shapeSolids(recipe: VehicleShapeRecipe, mechanics: VehicleMechanicsDocument): VehicleSolid[] {
  const s = createProceduralVehicleSolid(recipe.spacing);
  const { shape } = recipe;
  if (shape.kind === 'road-bike') drawRoadBike(s, shape, mechanics);
  else if (shape.kind === 'formula-car') drawFormulaCar(s, shape, mechanics);
  else drawRacingBike(s, shape, mechanics);
  if (!recipe.banks) return [s.finish()];
  const { count, degrees } = recipe.banks,
    half = (count - 1) / 2;
  return Array.from({ length: count }, (_, bank) => s.finish(((((bank - half) * degrees) / half) * Math.PI) / 180));
}
