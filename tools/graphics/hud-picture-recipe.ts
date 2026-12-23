import { readDictionary, readDocument, readEnum, readNumber, readRecord, readArray } from '../../src/core/admission.js';

/**
 * The HUD picture recipes: what differs from picture to picture in how each is drawn from its source, `<name>.png` beside the recipes under
 * `content/hud-picture-sources/`. They are production-only data, which the build does not deliver.
 */
export const HUD_PICTURE_RECIPES_FORMAT = 'superoutride.hud-picture-recipes';
export const HUD_PICTURE_RECIPES_VERSION = 2;
export const HUD_PICTURE_SOURCES_DIRECTORY = 'hud-picture-sources';
export const HUD_PICTURE_RECIPES_FILE = `${HUD_PICTURE_SOURCES_DIRECTORY}/recipes.json`;

/** A steering wheel seen from the driver, upright: the rim centre and the hub's offset from it, source pixels. */
export interface SteeringWheelRecipe {
  readonly kind: 'steeringWheel';
  readonly rimCentre: readonly [number, number];
  readonly hubOffset: readonly [number, number];
  /** The exponent applied to the source's colors as fractions of full scale. */
  readonly gamma: number;
}
/** A top bridge seen from the rider, upright on a transparent ground; its width fills the picture. */
export interface TopBridgeRecipe {
  readonly kind: 'topBridge';
  /** The source point the bridge turns about, source pixels from the top-left corner. */
  readonly centre: readonly [number, number];
}
export type HudPictureRecipe = SteeringWheelRecipe | TopBridgeRecipe;

export type HudPictureRecipes = Readonly<Record<string, HudPictureRecipe>>;

const POSITIVE = { min: 0, exclusiveMin: true } as const;
const point = (value: unknown, path: string) => {
  const [x, y] = readArray(value, path, (v, at) => readNumber(v, at), { length: 2 });
  return [x!, y!] as const;
};

/** Admit the recipes document: each picture's recipe by its name. */
export function readHudPictureRecipes(value: unknown): HudPictureRecipes {
  const document = readDocument(
    value,
    ['format', 'version', 'pictures'],
    HUD_PICTURE_RECIPES_FORMAT,
    HUD_PICTURE_RECIPES_VERSION,
  );
  const pictures = readDictionary(document.pictures, '/pictures', (entry, path): HudPictureRecipe => {
    const named = entry !== null && typeof entry === 'object' ? (entry as Record<string, unknown>).kind : undefined;
    const kind = readEnum(named, ['steeringWheel', 'topBridge'] as const, `${path}/kind`);
    if (kind === 'topBridge') {
      const record = readRecord(entry, path, ['kind', 'centre']);
      return { kind, centre: point(record.centre, `${path}/centre`) };
    }
    const record = readRecord(entry, path, ['kind', 'rimCentre', 'hubOffset', 'gamma']);
    return {
      kind,
      rimCentre: point(record.rimCentre, `${path}/rimCentre`),
      hubOffset: point(record.hubOffset, `${path}/hubOffset`),
      gamma: readNumber(record.gamma, `${path}/gamma`, POSITIVE),
    };
  });
  return pictures;
}
