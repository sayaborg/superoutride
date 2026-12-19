import {
  readDocument,
  readDictionary,
  readNumber,
  readRecord,
  readString,
  requireAdmission,
} from '../core/admission.js';
import { IndexedPattern, readIndexedPalette, readPatternSymbols } from './indexed-image.js';
import { castBoardShadow } from './board-shadow.js';
import { PICTURE_CAMERA, PICTURE_GROUND_DEPTH_PER_HEIGHT } from './picture-camera.js';

/**
 * Texels per metre at an image's base point: a course image's, and a vehicle picture's size `k` at `40 / 2^k`, the
 * scale the picture contract's size `k` is drawn at ([Image assets](../../docs/image-assets.md#picture-contract)).
 */
export const SPRITE_SOURCE_TEXELS_PER_METER = PICTURE_CAMERA.focalLength / PICTURE_CAMERA.distance;

/**
 * The road's grid along, per texel row: a shadow the game casts (`castBoardShadow`) lies on it, `D_cam / H` times a
 * texel's width (`PICTURE_GROUND_DEPTH_PER_HEIGHT`), the depth the picture camera gives the ground at its base point.
 * What the picture camera drew lies where it saw it (`pictureRowsAt`).
 */
export const GROUND_ROW_METERS_PER_TEXEL = PICTURE_GROUND_DEPTH_PER_HEIGHT / SPRITE_SOURCE_TEXELS_PER_METER;

export interface SpritePalette {
  readonly colors: readonly number[];
}

/** One frame of indexed texels with its anchor, the image's base point, in texel-centre coordinates. */
export interface SpriteFrame {
  readonly width: number;
  readonly height: number;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly pattern: IndexedPattern;
  /**
   * A shadow the game casts on the road's grid (`castBoardShadow`), a texel 1/40 m across and 3/40 m along the road,
   * not drawn by the picture camera.
   */
  readonly cast?: true;
}

/**
 * One size of a drawn image, size `k` at `40 / 2^k` texels per metre at its base point: its picture in resolved colors
 * and its shadow, a frame drawn at the same scale with its anchor at the base point's ground (null for none).
 */
export interface SpriteLevel extends SpriteFrame {
  readonly paletteRgb555: readonly number[];
  readonly shadow: SpriteFrame | null;
}

/** Which way a board repeats within its plane to the screen's edge. */
export type SpriteExtend = 'left' | 'right';

/**
 * An image the renderer draws: its sizes, size `k` at `40 / 2^k` texels per metre (a course image has its full size
 * alone, a vehicle picture every size of its set), for a board extending sideways the way it repeats, whether all of it
 * lies on the ground, and whether it is drawn flipped left to right about its base point, as a late-1980s board's
 * sprite hardware flips one. Its shadows are as it is drawn: a flipped image's are cast from it flipped.
 */
export interface SpriteAsset {
  readonly name: string;
  readonly levels: readonly SpriteLevel[];
  readonly extend?: SpriteExtend;
  readonly lies?: true;
  readonly flip?: true;
  /**
   * A body's shadow seen from above (`bodyShadow`), a vehicle's, which it casts in its sizes' shadows' stead: it lies in
   * the body's own frame.
   */
  readonly bodyShadow?: SpriteFrame;
}

/** A frame's base point across, in texel-centre coordinates, as `flip` draws it. */
export const frameAnchorX = (frame: SpriteFrame, flip: boolean | undefined) =>
  flip ? frame.width - 1 - frame.anchorX : frame.anchorX;

export interface CourseImageDocument {
  readonly format: 'superoutride.course-image';
  readonly version: 9;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  /** Its base point across. */
  readonly anchorX: number;
  /** Its base point down, texel centres, where it folds; absent, its bottom edge, `height − 0.5`. */
  readonly anchorY?: number;
  readonly defaultPalette: string;
  readonly palettes: Readonly<Record<string, SpritePalette>>;
  /** Its full size's row-major indices. */
  readonly indices: readonly number[];
  /** A board extending sideways: the way it repeats. */
  readonly extend?: SpriteExtend;
  /** All of it lies on the ground about its base point, as a shadow does, drawn in its colors. */
  readonly lies?: true;
  /** It is the ground's own shape, a face between two roads, not a thing on the ground: it casts no shadow. */
  readonly terrain?: true;
}

/**
 * A course image: its full size, 40 texels per metre at its base point, the one size it is drawn at, with its named
 * palettes; its extent is its logical size.
 */
export interface CourseImage extends SpriteAsset {
  readonly width: number;
  readonly height: number;
  readonly worldWidthMeters: number;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly defaultPalette: string;
  readonly palettes: Readonly<Record<string, SpritePalette>>;
}

/** One frame's row-major indices of a declared extent, as a pattern. */
function readFrameIndices(value: unknown, path: string, width: number, height: number): IndexedPattern {
  return new IndexedPattern(width, height, readPatternSymbols(value, path, width * height));
}

const has = (value: unknown, key: string) => typeof value === 'object' && value !== null && Object.hasOwn(value, key);

/** Completed-image admission. */
export function readCourseImage(value: unknown): CourseImage {
  const document = readDocument(
    value,
    [
      'format',
      'version',
      'name',
      'width',
      'height',
      'anchorX',
      ...(has(value, 'anchorY') ? ['anchorY'] : []),
      'defaultPalette',
      'palettes',
      'indices',
      ...(has(value, 'extend') ? ['extend'] : []),
      ...(has(value, 'lies') ? ['lies'] : []),
      ...(has(value, 'terrain') ? ['terrain'] : []),
    ],
    'superoutride.course-image',
    9,
  );
  const name = readString(document.name, '/name');
  const { palettes, defaultPalette } = readSpritePalettes(document);
  const extent = { min: 1, max: Number.MAX_SAFE_INTEGER, integer: true };
  const width = readNumber(document.width, '/width', extent);
  const height = readNumber(document.height, '/height', extent);
  requireAdmission(Number.isSafeInteger(width * height), 'resource_limit', '/height', 'Sprite extent is too large');
  const anchorX = readNumber(document.anchorX, '/anchorX');
  // A picture stands on its bottom edge unless its anchor's height is given, within the picture.
  const anchorY =
    document.anchorY === undefined
      ? height - 0.5
      : readNumber(document.anchorY, '/anchorY', { min: -0.5, max: height - 0.5 });
  const extend = document.extend === undefined ? {} : { extend: readExtend(document.extend, '/extend') };
  if (document.lies !== undefined)
    requireAdmission(document.lies === true, 'invalid_value', '/lies', 'lies must be true when present');
  const lies = document.lies === undefined ? {} : { lies: true as const };
  if (document.terrain !== undefined)
    requireAdmission(document.terrain === true, 'invalid_value', '/terrain', 'terrain must be true when present');
  const picture = Object.freeze({
    width,
    height,
    anchorX,
    anchorY,
    pattern: readFrameIndices(document.indices, '/indices', width, height),
  });
  // A board casts its shadow from its picture by the one light; a picture lying on the ground or of the ground casts
  // none.
  const full = Object.freeze({
    ...picture,
    paletteRgb555: palettes[defaultPalette]!.colors,
    shadow: document.lies || document.terrain ? null : castBoardShadow(picture),
  });
  return Object.freeze({
    name,
    width,
    height,
    anchorX,
    anchorY,
    worldWidthMeters: width / SPRITE_SOURCE_TEXELS_PER_METER,
    levels: Object.freeze([full]),
    defaultPalette,
    palettes,
    ...extend,
    ...lies,
  });
}

function readExtend(value: unknown, path: string): SpriteExtend {
  requireAdmission(value === 'left' || value === 'right', 'invalid_value', path, 'extend must be "left" or "right"');
  return value;
}

/** An image's named palettes and the default one, which names one of them. */
export function readSpritePalettes(document: Record<string, unknown>) {
  const palettes = readDictionary(document.palettes, '/palettes', (value, path) =>
    Object.freeze({ colors: readIndexedPalette(readRecord(value, path, ['colors']).colors, `${path}/colors`) }),
  );
  const defaultPalette = readString(document.defaultPalette, '/defaultPalette');
  requireAdmission(
    Object.hasOwn(palettes, defaultPalette),
    'unresolved_reference',
    '/defaultPalette',
    'Default palette must name an image palette',
  );
  return { palettes, defaultPalette };
}

/** A course image in a named color: its full size drawn in that palette. */
export function createSpritePalette(asset: CourseImage, name: string): CourseImage {
  return createSpriteColors(asset, asset.palettes[name]!.colors);
}

/** A course image in the colors `colors`, slot by slot: its full size drawn in them. */
export function createSpriteColors(asset: CourseImage, colors: readonly number[]): CourseImage {
  const full = Object.freeze({ ...asset.levels[0]!, paletteRgb555: colors });
  return Object.freeze({ ...asset, levels: Object.freeze([full]) });
}

/**
 * How far a board extending sideways repeats, in metres: its full size's width at 40 texels per metre, so every
 * repetition is the true form of one plane at one depth.
 */
export function spriteRepeatPeriodMeters(asset: SpriteAsset): number {
  return asset.levels[0]!.width / SPRITE_SOURCE_TEXELS_PER_METER;
}

/**
 * Whether a picture has rows below its anchor, which lie on the ground in front of it: one anchored at its full size's
 * bottom edge all stands (a smaller size's last row, rounded up, reaches below it by less than a texel).
 */
export function spriteFolds(asset: SpriteAsset): boolean {
  const full = asset.levels[0]!;
  return full.anchorY < full.height - 0.5;
}

/**
 * The first of a picture's rows that lie on the ground, to its last: every row of one that all lies, its rows below its
 * base point of one that folds, none (its height) of one that stands.
 */
export function spriteLyingFrom(asset: SpriteAsset): number {
  const full = asset.levels[0]!;
  return asset.lies ? 0 : spriteFolds(asset) ? full.anchorY + 0.5 : full.height;
}
