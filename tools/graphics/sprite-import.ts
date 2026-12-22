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
import { SHA256_TEXT } from '../../src/core/content-digest.js';
import { readRgb555, rgba } from '../../src/image/rgb555.js';
import type { ContentStore } from '../authoring/content-store.js';
import { decodeSpritePng } from './sprite-png.js';
import { readCourseImage, type CourseImageDocument } from '../../src/image/sprite.js';
import { optimizeSpritePalette, quantizeSpriteSamples, SPRITE_DITHERS, type SpriteDither } from './sprite-colors.js';
import { mirrorSprite, reflectedOf, reflectionName } from './sprite-mirror.js';
import {
  normalizeSpriteSource,
  sampleSpriteCrop,
  type SourceImage,
  type SpriteCrop,
} from './sprite-source-compiler.js';

/**
 * Sprite import: an authored source image (PNG) and its recipe make one normalized course image master. The recipe is
 * production-only data, saved beside its PNG under `content/sprite-sources/`, which the build does not deliver.
 */
export const SPRITE_RECIPE_FORMAT = 'superoutride.sprite-recipe';
export const SPRITE_RECIPE_VERSION = 6;
/** The directory of sources and recipes: `<name>.png` and `<name>.json`, the master's name being `<name>`. */
export const SPRITE_SOURCES_DIRECTORY = 'sprite-sources';

/**
 * Why `name` cannot name a sprite source, or null when it can: letters, digits, `-` and `_`, from a letter or digit, and
 * never ending in `-mirrored`, which names the reflection of the source before it. Every way a source is made or
 * imported (the editors, an import, a change archive) admits its name by this one rule, so each course image has one
 * source that writes it, and one import its removal.
 */
export function spriteSourceNameFault(name: string): string | null {
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(name)) return `${name} is not a source's name (letters, digits, - and _)`;
  const reflected = reflectedOf(name);
  if (reflected !== null) return `${name} is not a source's name: it names the reflection of ${reflected}`;
  return null;
}

/**
 * The default anchor of a source `width` texels wide, in texel-centre coordinates: its middle, where a board stands on
 * its bottom edge.
 */
export function defaultSpriteAnchor(width: number): { readonly x: number } {
  return { x: (width - 1) / 2 };
}

/**
 * One original picture a product picture is based on (a piece): its name, the SHA-256 of its body PNG (its master
 * without the shadow frame), and the map of a source pixel p to the original body's `scale·p + (x, y)`. A baked
 * piece also keeps its placement before baking, which Revert picture puts back: the picture it showed (an original or
 * product picture), its palette, its lateral and ground offset from the baked placement's (m), and how far K moved it
 * (texels).
 */
export interface SpriteRecipePiece {
  readonly image: string;
  readonly bodySha256: string;
  readonly transform: { readonly scale: number; readonly x: number; readonly y: number };
  readonly placement?: {
    readonly image: string;
    readonly palette: string;
    readonly across: number;
    readonly up: number;
    readonly moved: { readonly x: number; readonly y: number };
  };
}

/** A piece's map of a source pixel p to its original body's `scale·p + (x, y)`. */
export type PieceTransform = SpriteRecipePiece['transform'];

/**
 * `transform` after `inner`: the map of a pixel p of a new source to the original body, where `inner` maps p to the old
 * source's pixel `inner.scale·p + (inner.x, inner.y)`. Every change of a product picture's source (a crop, a reduction,
 * a registration, a composition of pieces) moves its pieces' transforms by this one rule.
 */
export function composePieceTransform(transform: PieceTransform, inner: PieceTransform): PieceTransform {
  return {
    scale: transform.scale * inner.scale,
    x: transform.scale * inner.x + transform.x,
    y: transform.scale * inner.y + transform.y,
  };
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
   * The named palettes, each 16 slot colors from slot 0, the first the default the source is normalized with and the
   * others the same slots in other colors; null chooses one, `original`, by the color rule at each import.
   */
  readonly palettes: Readonly<Record<string, readonly number[]>> | null;
  /** Absent, `none`. */
  readonly dither?: SpriteDither;
  /** Import also writes `<name>-mirrored`, the picture reflected (`reflectionName`). */
  readonly mirror?: true;
  /** The pieces a product picture is based on: one for a picture made from one original, several when baked. */
  readonly basedOn?: readonly SpriteRecipePiece[];
  /**
   * A baked picture's (and only a baked one's): the SHA-256 of the PNG baking wrote, so a PNG of another digest has been
   * redrawn.
   */
  readonly bakedSha256?: string;
}

/** The one original picture a product picture is made from; null for another picture or a baked one. */
export function recipeOriginal(recipe: SpriteRecipe): SpriteRecipePiece | null {
  return recipe.basedOn?.length === 1 ? recipe.basedOn[0]! : null;
}

/** The fields a recipe may omit, each meaning the behavior of a recipe without it. */
const OPTIONAL_RECIPE_FIELDS = ['dither', 'mirror', 'basedOn', 'bakedSha256'] as const;

function presentFields(value: unknown, fields: readonly string[]) {
  return typeof value === 'object' && value !== null ? fields.filter((field) => Object.hasOwn(value, field)) : [];
}

function readRectangle(value: unknown, path: string, extra: readonly string[] = []) {
  const record = readRecord(value, path, ['x', 'y', 'width', 'height', ...extra]);
  const at = (field: string, min: number) =>
    readNumber(record[field], `${path}/${field}`, { min, max: 1 << 20, integer: true });
  return { record, rectangle: { x: at('x', 0), y: at('y', 0), width: at('width', 1), height: at('height', 1) } };
}

/** Admit a recipe document. */
export function readSpriteRecipe(value: unknown): SpriteRecipe {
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
  const palettes =
    document.palettes === null
      ? null
      : readDictionary(document.palettes, '/palettes', (colors, path) =>
          readArray(colors, path, readRgb555, { length: 16 }),
        );
  requireAdmission(
    palettes === null || Object.keys(palettes).length > 0,
    'invalid_value',
    '/palettes',
    'Expected at least one palette',
  );
  if (document.mirror !== undefined)
    requireAdmission(document.mirror === true, 'invalid_value', '/mirror', 'mirror must be true when present');
  const basedOn =
    document.basedOn === undefined ? null : readArray(document.basedOn, '/basedOn', readRecipePiece, { min: 1 });
  const baked = (basedOn?.length ?? 0) > 1;
  requireAdmission(
    baked === (document.bakedSha256 !== undefined),
    'invalid_value',
    '/bakedSha256',
    baked ? 'A baked recipe names the PNG baking wrote' : 'Only a baked recipe names a baked PNG',
  );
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
    ...(basedOn ? { basedOn } : {}),
    ...(baked ? { bakedSha256: readString(document.bakedSha256, '/bakedSha256', SHA256_TEXT) } : {}),
  };
}

function readRecipePiece(value: unknown, path: string): SpriteRecipePiece {
  const piece = readRecord(value, path, ['image', 'bodySha256', 'transform', ...presentFields(value, ['placement'])]);
  const transform = readRecord(piece.transform, `${path}/transform`, ['scale', 'x', 'y']);
  const placement =
    piece.placement === undefined
      ? null
      : readRecord(piece.placement, `${path}/placement`, ['image', 'palette', 'across', 'up', 'moved']);
  const moved = placement && readRecord(placement.moved, `${path}/placement/moved`, ['x', 'y']);
  return {
    image: readString(piece.image, `${path}/image`),
    bodySha256: readString(piece.bodySha256, `${path}/bodySha256`, SHA256_TEXT),
    transform: {
      scale: readNumber(transform.scale, `${path}/transform/scale`, { min: 0, exclusiveMin: true }),
      x: readNumber(transform.x, `${path}/transform/x`),
      y: readNumber(transform.y, `${path}/transform/y`),
    },
    ...(placement && moved
      ? {
          placement: {
            image: readString(placement.image, `${path}/placement/image`),
            palette: readString(placement.palette, `${path}/placement/palette`),
            across: readNumber(placement.across, `${path}/placement/across`),
            up: readNumber(placement.up, `${path}/placement/up`),
            moved: {
              x: readNumber(moved.x, `${path}/placement/moved/x`, { integer: true }),
              y: readNumber(moved.y, `${path}/placement/moved/y`, { integer: true }),
            },
          },
        }
      : {}),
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

function palettesOf(recipe: SpriteRecipe, sample: () => ReturnType<typeof sampleSpriteCrop>) {
  if (recipe.palettes) return recipe.palettes;
  const { width, height, samples } = sample();
  return { original: optimizeSpritePalette(samples, width, height).palette };
}

/**
 * Import one master named `name`: the masked source normalized by the current normalization with the recipe's first
 * palette, its default, its colors chosen by the recipe's dither, carrying every named palette; the game casts its
 * shadow. The crop is sampled once for the color rule,
 * the normalization and the dither. `basedOn` changes nothing.
 */
export function importSprite(image: SourceImage, recipe: SpriteRecipe, name: string): CourseImageDocument {
  const fault = spriteSourceNameFault(name);
  if (fault) throw new RangeError(fault);
  const source = maskedSource(image, recipe.mask);
  const sampled = sampleSpriteCrop(source, recipe.crop, recipe.widthMeters);
  const palettes = Object.entries(palettesOf(recipe, () => sampled));
  const master = normalizeSpriteSource(
    source,
    {
      format: 'superoutride.sprite-source',
      version: 4,
      name,
      crop: recipe.crop,
      widthMeters: recipe.widthMeters,
      anchor: recipe.anchor,
      paletteRgb555: palettes[0]![1],
    },
    sampled,
  );
  const dither = recipe.dither ?? 'none';
  const indices =
    dither === 'none' ? master.indices : quantizeSpriteSamples(sampled.samples, master.width, palettes[0]![1], dither);
  return {
    ...master,
    indices,
    defaultPalette: palettes[0]![0],
    palettes: Object.fromEntries(palettes.map(([palette, colors]) => [palette, { colors }])),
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
 * What importing source `name` changes in `store`, the one answer that checking, applying and an archive's application
 * share: each course image file the import makes whose bytes differ from the one saved (or that is not saved), and its
 * reflection, `<name>-mirrored`, removed when the recipe no longer mirrors and one is saved. Each change is a path under
 * `content/` and its bytes, or null to remove it.
 */
export async function spriteImportChanges(
  store: ContentStore,
  name: string,
  PNG: typeof PngDecoder,
): Promise<{ readonly path: string; readonly bytes: Uint8Array<ArrayBuffer> | null }[]> {
  const { recipe, master } = await importSpriteSource(store, name, PNG);
  const files = importedImageFiles(recipe, master);
  const saved = new Set((await store.list('images')).map((file) => `images/${file}`));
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
