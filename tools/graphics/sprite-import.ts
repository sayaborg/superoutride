import {
  readArray,
  readBoolean,
  readDictionary,
  readDocument,
  readEnum,
  readNumber,
  readRecord,
  readString,
} from '../../src/core/admission.js';
import type { PNG as PngDecoder } from 'pngjs';
import { admit, requireAdmission } from '../../src/core/admission.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { formatSavedJson } from '../../src/content/saved-json.js';
import { readRgb555, rgba } from '../../src/image/rgb555.js';
import type { ContentStore } from '../authoring/content-store.js';
import { decodeSpritePng } from './sprite-png.js';
import {
  groundLineY,
  readCourseImage,
  readExtend,
  readImageBody,
  type CourseImageDocument,
  type ImageBody,
  type SpriteExtend,
} from '../../src/image/sprite.js';
import { optimizeSpritePalette, quantizeSpriteSamples, SPRITE_DITHERS, type SpriteDither } from './sprite-colors.js';
import { mirrorSprite, reflectedOf, reflectionName } from './sprite-mirror.js';
import { sampleSpriteCrop, type SourceImage, type SpriteCrop } from './sprite-source-compiler.js';

/**
 * Sprite import: an authored source image (PNG) and its recipe make one normalized course image master. The recipe is
 * production-only data, saved beside its PNG under `content/sprite-sources/`, which the build does not deliver.
 */
export const SPRITE_RECIPE_FORMAT = 'superoutride.sprite-recipe';
export const SPRITE_RECIPE_VERSION = 8;
/** The directory of sources and recipes: `<name>.png` and `<name>.json`, the master's name being `<name>`. */
export const SPRITE_SOURCES_DIRECTORY = 'sprite-sources';

/**
 * Why `name` cannot name a sprite source, or null when it can: letters, digits, `-` and `_`, from a letter or digit, and
 * never ending in `-mirrored`, which names the reflection of the source before it. The import
 * admits its name by this one rule, so each course image has one source that writes it, and one import its removal.
 */
export function spriteSourceNameFault(name: string): string | null {
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(name)) return `${name} is not a source's name (letters, digits, - and _)`;
  const reflected = reflectedOf(name);
  if (reflected !== null) return `${name} is not a source's name: it names the reflection of ${reflected}`;
  return null;
}

export interface SpriteRecipePalettes {
  readonly default: string;
  readonly colors: Readonly<Record<string, readonly number[]>>;
}

export interface SpriteRecipe {
  readonly format: typeof SPRITE_RECIPE_FORMAT;
  readonly version: typeof SPRITE_RECIPE_VERSION;
  readonly crop: SpriteCrop;
  readonly widthMeters: number;
  /**
   * The base point: `x` across and `y`, the ground row, in source texel-centre coordinates; without `y` the picture
   * stands on its crop's bottom edge.
   */
  readonly anchor: { readonly x: number; readonly y?: number };
  /** Rectangles hidden (made transparent) or shown again, applied in order. */
  readonly mask: readonly (SpriteCrop & { readonly hidden: boolean })[];
  /**
   * The named palettes (`colors`), each 16 slot colors from slot 0: the one `default` names, which the source is
   * normalized with, and the others, the same slots in other colors. Null chooses one, `original`, by the color rule at
   * each import.
   */
  readonly palettes: SpriteRecipePalettes | null;
  /** Absent, `none`. */
  readonly dither?: SpriteDither;
  /** Import also writes `<name>-mirrored`, the picture reflected (`reflectionName`). */
  readonly mirror?: true;
  /** How the picture continues beyond its sides, in the master's texels (`CourseImageDocument.extend`). */
  readonly extend?: SpriteExtend;
  /** All of the picture lies on the road, as a puddle does (`CourseImageDocument.lies`). */
  readonly lies?: true;
  /** The image is the ground's own, which casts no shadow (`CourseImageDocument.terrain`). */
  readonly terrain?: true;
  /** What a vehicle meets where the picture stands (`CourseImageDocument.body`), absent where vehicles pass through it. */
  readonly body?: ImageBody;
}

/** The fields a recipe may omit, each meaning the behavior of a recipe without it. */
const OPTIONAL_RECIPE_FIELDS = ['dither', 'mirror', 'extend', 'lies', 'terrain', 'body'] as const;

function presentFields(value: unknown, fields: readonly string[]) {
  return typeof value === 'object' && value !== null ? fields.filter((field) => Object.hasOwn(value, field)) : [];
}

function readRectangle(value: unknown, path: string, extra: readonly string[] = []) {
  const record = readRecord(value, path, ['x', 'y', 'width', 'height', ...extra]);
  const at = (field: string, min: number) =>
    readNumber(record[field], `${path}/${field}`, { min, max: 1 << 20, integer: true });
  return { record, rectangle: { x: at('x', 0), y: at('y', 0), width: at('width', 1), height: at('height', 1) } };
}

function readRecipePalettes(value: unknown, path: string): SpriteRecipePalettes {
  const record = readRecord(value, path, ['default', 'colors']);
  const colors = readDictionary(record.colors, `${path}/colors`, (slots, at) =>
    readArray(slots, at, readRgb555, { length: 16 }),
  );
  const named = readString(record.default, `${path}/default`);
  requireAdmission(
    Object.hasOwn(colors, named),
    'unresolved_reference',
    `${path}/default`,
    'The default names one of the palettes',
  );
  // The source is drawn in the default's colors, whose first slot of a color takes it: a later slot of that color is
  // never drawn, so what another palette would show in it alone could not be seen.
  const defaults = colors[named]!;
  for (const [name, slots] of Object.entries(colors))
    slots.forEach((color, slot) => {
      const drawn = slot && defaults.indexOf(defaults[slot]!, 1);
      requireAdmission(
        color === slots[drawn],
        'invalid_value',
        `${path}/colors/${name}/${slot}`,
        `Slots ${drawn} and ${slot} are one color in ${named}, so they are one here`,
      );
    });
  return { default: named, colors };
}

/** Admit a recipe document. */
function readSpriteRecipe(value: unknown): SpriteRecipe {
  const document = readDocument(
    value,
    [
      'format',
      'version',
      'crop',
      'widthMeters',
      'anchor',
      'mask',
      'palettes',
      ...presentFields(value, OPTIONAL_RECIPE_FIELDS),
    ],
    SPRITE_RECIPE_FORMAT,
    SPRITE_RECIPE_VERSION,
  );
  const crop = readRectangle(document.crop, '/crop').rectangle;
  const widthMeters = readNumber(document.widthMeters, '/widthMeters', { min: 0, exclusiveMin: true });
  const anchor = readRecord(document.anchor, '/anchor', ['x', ...presentFields(document.anchor, ['y'])]);
  const mask = readArray(document.mask, '/mask', (item, path) => {
    const { record, rectangle } = readRectangle(item, path, ['hidden']);
    return { ...rectangle, hidden: readBoolean(record.hidden, `${path}/hidden`) };
  });
  const palettes = document.palettes === null ? null : readRecipePalettes(document.palettes, '/palettes');
  if (document.mirror !== undefined)
    requireAdmission(document.mirror === true, 'invalid_value', '/mirror', 'mirror must be true when present');
  if (document.lies !== undefined)
    requireAdmission(document.lies === true, 'invalid_value', '/lies', 'lies must be true when present');
  if (document.terrain !== undefined)
    requireAdmission(document.terrain === true, 'invalid_value', '/terrain', 'terrain must be true when present');
  return {
    format: SPRITE_RECIPE_FORMAT,
    version: SPRITE_RECIPE_VERSION,
    crop,
    widthMeters,
    anchor: {
      x: readNumber(anchor.x, '/anchor/x'),
      ...(anchor.y === undefined ? {} : { y: readNumber(anchor.y, '/anchor/y') }),
    },
    mask,
    palettes,
    ...(document.dither === undefined ? {} : { dither: readEnum(document.dither, SPRITE_DITHERS, '/dither') }),
    ...(document.mirror === undefined ? {} : { mirror: true as const }),
    ...(document.extend === undefined ? {} : { extend: readExtend(document.extend, '/extend') }),
    ...(document.lies === undefined ? {} : { lies: true as const }),
    ...(document.terrain === undefined ? {} : { terrain: true as const }),
    ...(document.body === undefined ? {} : { body: readImageBody(document.body, '/body') }),
  };
}

/** The source with the recipe's mask applied: hidden pixels keep their color and lose their alpha. */
export function maskedSource(image: SourceImage, mask: SpriteRecipe['mask']): SourceImage {
  const pixels = image.pixels.slice();
  // A pixel's alpha byte within its word (`rgba`): a hidden pixel clears it, a shown one takes the source's again.
  const alpha = rgba(0, 0, 0, 255);
  for (const rectangle of mask)
    for (let y = rectangle.y; y < Math.min(image.height, rectangle.y + rectangle.height); y++)
      for (let x = rectangle.x; x < Math.min(image.width, rectangle.x + rectangle.width); x++) {
        const i = y * image.width + x;
        pixels[i] = ((pixels[i]! & ~alpha) | (rectangle.hidden ? 0 : image.pixels[i]! & alpha)) >>> 0;
      }
  return { ...image, pixels };
}

/**
 * Import one master named `name`: the masked source's crop is sampled once, its slots are chosen from the recipe's
 * default palette by its dither, and the master carries every named palette; the game casts its shadow.
 */
function importSprite(image: SourceImage, recipe: SpriteRecipe, name: string): CourseImageDocument {
  const fault = spriteSourceNameFault(name);
  if (fault) throw new RangeError(fault);
  const { crop, anchor } = recipe;
  const { width, height, samples, toMaster } = sampleSpriteCrop(
    maskedSource(image, recipe.mask),
    crop,
    recipe.widthMeters,
  );
  const palettes = recipe.palettes ?? {
    default: 'original',
    colors: { original: optimizeSpritePalette(samples, width, height).palette },
  };
  return {
    format: 'superoutride.course-image',
    version: 10,
    name,
    width,
    height,
    anchorX: toMaster(anchor.x, crop.x),
    ...(anchor.y === undefined ? {} : { anchorY: groundLineY(toMaster(anchor.y, crop.y)) }),
    defaultPalette: palettes.default,
    palettes: Object.fromEntries(Object.entries(palettes.colors).map(([palette, colors]) => [palette, { colors }])),
    indices: quantizeSpriteSamples(samples, width, palettes.colors[palettes.default]!, recipe.dither ?? 'none'),
    ...(recipe.extend ? { extend: recipe.extend } : {}),
    ...(recipe.lies ? { lies: true as const } : {}),
    ...(recipe.terrain ? { terrain: true as const } : {}),
    ...(recipe.body ? { body: recipe.body } : {}),
  };
}

/**
 * The course image files an import of `recipe` writes: its master's and, with `mirror`, that of its reflection,
 * `<name>-mirrored` (`mirrorSprite`: the picture reflected).
 */
export function importedImageFiles(recipe: SpriteRecipe, master: CourseImageDocument) {
  return [courseImageFile(master), ...(recipe.mirror ? [courseImageFile(mirrorSprite(master))] : [])];
}

/** Read source `name` (`<name>.png` and its recipe `<name>.json` under `sprite-sources/`) and import its master. */
export async function importSpriteSource(
  store: ContentStore,
  name: string,
  PNG: typeof PngDecoder,
): Promise<{ readonly recipe: SpriteRecipe; readonly master: CourseImageDocument }> {
  const base = `${SPRITE_SOURCES_DIRECTORY}/${name}`;
  const text = new TextDecoder().decode(await store.read(`${base}.json`));
  const recipe = requireLoaded(admit(`content/${base}.json`, () => readSpriteRecipe(JSON.parse(text))));
  return { recipe, master: importSprite(await decodeSpritePng(await store.read(`${base}.png`), PNG), recipe, name) };
}

/**
 * A course image as its named file, `images/<name>.json` in the saved layout, admitted first: the one way a course image
 * is written. The file is the source's name, which courses use; writing it replaces an image of that name, so every
 * course using the name shows the new image.
 */
export function courseImageFile(picture: CourseImageDocument) {
  readCourseImage(picture);
  return {
    path: `images/${picture.name}.json`,
    bytes: new TextEncoder().encode(formatSavedJson(picture)),
  };
}

/**
 * What importing source `name` changes in `store`, whose files are `saved`, the one answer that checking and applying
 * share: each course image file the import makes whose bytes differ from the one saved (or that is not saved), and its
 * reflection, `<name>-mirrored`, removed when the recipe no longer mirrors and one is saved. Each change is a path under
 * `content/` and its bytes, or null to remove it.
 */
export async function spriteImportChanges(
  store: ContentStore,
  saved: ReadonlySet<string>,
  name: string,
  PNG: typeof PngDecoder,
): Promise<{ readonly path: string; readonly bytes: Uint8Array<ArrayBuffer> | null }[]> {
  const { recipe, master } = await importSpriteSource(store, name, PNG);
  const files = importedImageFiles(recipe, master);
  const changes: { readonly path: string; readonly bytes: Uint8Array<ArrayBuffer> | null }[] = [];
  for (const file of files)
    if (!saved.has(file.path) || !equalBytes(await store.read(file.path), file.bytes)) changes.push(file);
  const mirrored = `images/${reflectionName(name)}.json`;
  if (!files.some((file) => file.path === mirrored) && saved.has(mirrored))
    changes.push({ path: mirrored, bytes: null });
  return changes;
}

/** Whether two byte arrays hold the same bytes. */
export const equalBytes = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((value, i) => value === b[i]);
