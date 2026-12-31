import {
  readArray,
  readBoolean,
  readDocument,
  readDictionary,
  readNumber,
  readRecord,
  readString,
  requireAdmission,
} from '../core/admission.js';
import { IndexedPattern, readIndexedPalette, readPatternSymbols } from './indexed-image.js';
import { castBoardShadow } from './board-shadow.js';
import { mixRgb555 } from './image-filter.js';
import { COURSE_PICTURE_AREA, PictureArea } from './picture-area.js';
import {
  LYING_REACH_METERS,
  PICTURE_CAMERA,
  PICTURE_GROUND_DEPTH_PER_HEIGHT,
  pictureDepthAt,
} from './picture-camera.js';

/**
 * Texels per metre at an image's base point: a course image's, and a vehicle picture's size `k` at `40 / 2^k`, the
 * scale the picture contract's size `k` is drawn at ([Image
 * assets](../../docs/specifications/image-assets.md#picture-contract)).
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
 * and its shadow (null for none), made with the picture: a board's cast by the game from it (`cast`), a vehicle's drawn
 * with it from its model, on the picture's texel grid with its anchor at the base point's ground.
 */
export interface SpriteLevel extends SpriteFrame {
  readonly paletteRgb555: readonly number[];
  readonly shadow: SpriteFrame | null;
}

/**
 * How an image continues within its plane to the frame's edge: on each side it names, its outermost columns (`left`,
 * `right`) or rows (`up`), as many texels of its full size as it names, repeat outward ([Image
 * assets](../../docs/specifications/image-assets.md)).
 */
export interface SpriteExtend {
  readonly left?: number;
  readonly right?: number;
  readonly up?: number;
}

/**
 * An image the renderer draws: its sizes, size `k` at `40 / 2^k` texels per metre (a course image has its full size
 * alone, a vehicle picture every size of its set), for an image continuing sideways how it continues, and whether all
 * of it lies on the ground. Its texels are as drawn: an image flipped left to right is its mirror (`mirroredFrame`).
 */
export interface SpriteAsset {
  readonly name: string;
  readonly levels: readonly SpriteLevel[];
  readonly extend?: SpriteExtend;
  readonly lies?: true;
}

/**
 * `frame` flipped left to right about its base point, as a late-1980s board's sprite hardware flips one: the one
 * mirror every drawing of a flipped image reads, its texels and its base point mirrored.
 */
export function mirroredFrame<F extends SpriteFrame>(frame: F): F {
  const { width, height, pattern } = frame;
  const indices = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0, row = y * width; x < width; x++) indices[row + x] = pattern.indexAt(row + width - 1 - x);
  return Object.freeze({
    ...frame,
    anchorX: width - 1 - frame.anchorX,
    pattern: new IndexedPattern(width, height, indices),
  });
}

/**
 * What a thing drawn by an image is to a vehicle that meets it: its solid parts, one or more from left to right, one body however many, and
 * whether a hit throws it (`movable`, broken into the pieces its picture breaks into) or it stands fast. An image
 * without one is passed through.
 */
export interface ImageBody {
  readonly movable: boolean;
  readonly parts: readonly ImageBodyPart[];
}
/** A body's part: its middle, metres right of the image's base point, and its width across. */
export interface ImageBodyPart {
  readonly across: number;
  readonly width: number;
}

export interface CourseImageDocument {
  readonly format: 'superoutride.course-image';
  readonly version: 10;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  /** Its base point across. */
  readonly anchorX: number;
  /**
   * Its base point down, texel centres, where it folds: its ground line, an edge between two of its rows, so a whole
   * number less a half (`groundLineY`); absent, its bottom edge, `height − 0.5`.
   */
  readonly anchorY?: number;
  readonly defaultPalette: string;
  readonly palettes: Readonly<Record<string, SpritePalette>>;
  /** Its full size's row-major indices. */
  readonly indices: readonly number[];
  /** How it continues sideways, in its own columns. */
  readonly extend?: SpriteExtend;
  /** All of it lies on the ground about its base point, as a shadow does, drawn in its colors. */
  readonly lies?: true;
  /** It is the ground's own shape, a face between two roads, not a thing on the ground: it casts no shadow. */
  readonly terrain?: true;
  /** What a vehicle meets where it stands; absent, vehicles pass through it. */
  readonly body?: ImageBody;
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
  readonly body?: ImageBody;
}

/** One frame's row-major indices of a declared extent, as a pattern. */
function readFrameIndices(value: unknown, path: string, width: number, height: number): IndexedPattern {
  return new IndexedPattern(width, height, readPatternSymbols(value, path, width * height));
}

const has = (value: unknown, key: string) => typeof value === 'object' && value !== null && Object.hasOwn(value, key);

/** The ground line nearest `y` (texel centres): the edge between two rows a picture standing there folds at. */
export const groundLineY = (y: number) => Math.round(y + 0.5) - 0.5;

/** Completed-image admission, its picture's and its shadow's texels taken from `area`, a course's or its own. */
export function readCourseImage(value: unknown, area = new PictureArea(COURSE_PICTURE_AREA)): CourseImage {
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
      ...(has(value, 'body') ? ['body'] : []),
    ],
    'superoutride.course-image',
    10,
  );
  const name = readString(document.name, '/name');
  const { palettes, defaultPalette } = readSpritePalettes(document);
  const extent = { min: 1, max: Number.MAX_SAFE_INTEGER, integer: true };
  const width = readNumber(document.width, '/width', extent);
  const height = readNumber(document.height, '/height', extent);
  area.take(width, height, '/height');
  // Its base point lies on its own columns or within its width of them, on either side alike.
  const anchorX = readNumber(document.anchorX, '/anchorX', { min: -width, max: 2 * width - 1 });
  // A picture stands on its bottom edge unless its anchor's height is given, an edge of its rows.
  const anchorY =
    document.anchorY === undefined
      ? height - 0.5
      : readNumber(document.anchorY, '/anchorY', { min: -0.5, max: height - 0.5 });
  requireAdmission(
    anchorY === groundLineY(anchorY),
    'invalid_value',
    '/anchorY',
    "A picture's ground line lies between two of its rows, at a whole number less a half",
  );
  const continues = document.extend === undefined ? undefined : readExtend(document.extend, '/extend', width, height);
  const extend = continues === undefined ? {} : { extend: continues };
  if (document.lies !== undefined)
    requireAdmission(document.lies === true, 'invalid_value', '/lies', 'lies must be true when present');
  requireAdmission(
    !(document.lies && continues?.up),
    'invalid_value',
    '/extend/up',
    'A picture lying on the ground has no up to continue to',
  );
  const lies = document.lies === undefined ? {} : { lies: true as const };
  requireAdmission(
    !document.lies ||
      pictureDepthAt(-(anchorY + 0.5), PICTURE_CAMERA.distance) - PICTURE_CAMERA.distance <= LYING_REACH_METERS,
    'invalid_value',
    '/anchorY',
    `A picture lies on the road at most ${LYING_REACH_METERS} m beyond its base point`,
  );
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
    shadow: document.lies || document.terrain ? null : castBoardShadow(picture, area),
  });
  const worldWidthMeters = width / SPRITE_SOURCE_TEXELS_PER_METER;
  const body = document.body === undefined ? undefined : readImageBody(document.body, '/body');
  // A body lies within its image's columns, metres from its base point.
  const left = -(anchorX + 0.5) / SPRITE_SOURCE_TEXELS_PER_METER;
  body?.parts.forEach((part, i) => {
    requireAdmission(
      part.width <= worldWidthMeters,
      'invalid_value',
      `/body/parts/${i}/width`,
      'A solid width cannot exceed its image width',
    );
    requireAdmission(
      part.across >= left && part.across <= left + worldWidthMeters,
      'invalid_value',
      `/body/parts/${i}/across`,
      "A solid part's middle lies within its image's columns",
    );
  });
  // A movable thing stands, flies and breaks as its picture does: one with something to show, casting its shadow, on
  // its bottom edge.
  requireAdmission(
    !body?.movable || (full.shadow !== null && anchorY === height - 0.5),
    'invalid_value',
    '/body/movable',
    "A movable thing's picture stands on its bottom edge and casts a shadow: it is neither clear all over, lying nor terrain",
  );
  return Object.freeze({
    name,
    width,
    height,
    anchorX,
    anchorY,
    worldWidthMeters,
    levels: Object.freeze([full]),
    defaultPalette,
    palettes,
    ...extend,
    ...lies,
    ...(body && { body }),
  });
}

/** The most parts a body has: the most solid parts one original's thing has (two), with room to spare. */
export const IMAGE_BODY_PARTS = 16;
/** The widest a movable body is, metres: the widest an original has, BIG RUN's 8.6 m, × 4, rounded down to a power of two. */
export const MOVABLE_BODY_METERS = 32;

/** An image's body, a movable one a single part at its base point. */
export function readImageBody(value: unknown, path: string): ImageBody {
  const record = readRecord(value, path, ['movable', 'parts']);
  const movable = readBoolean(record.movable, `${path}/movable`);
  const parts = readArray(
    record.parts,
    `${path}/parts`,
    (item, at) => {
      const part = readRecord(item, at, ['across', 'width']);
      return Object.freeze({
        across: readNumber(part.across, `${at}/across`),
        width: readNumber(part.width, `${at}/width`, {
          min: 0,
          exclusiveMin: true,
          ...(movable && { max: MOVABLE_BODY_METERS }),
        }),
      });
    },
    { min: 1, max: IMAGE_BODY_PARTS },
  );
  parts.forEach((part, i) =>
    requireAdmission(
      i === 0 || part.across > parts[i - 1]!.across,
      'invalid_value',
      `${path}/parts/${i}/across`,
      "A body's parts go from left to right",
    ),
  );
  requireAdmission(
    !movable || (parts.length === 1 && parts[0]!.across === 0),
    'invalid_value',
    `${path}/movable`,
    'A movable body is one part at its base point',
  );
  return Object.freeze({ movable, parts });
}

/** `body` as the mirror of its image has it: its parts on their other sides. */
export const mirroredBody = ({ movable, parts }: ImageBody): ImageBody =>
  Object.freeze({
    movable,
    parts: Object.freeze(
      parts.map(({ across, width }) => Object.freeze({ across: across && -across, width })).reverse(),
    ),
  });

/**
 * An `extend`: one or more sides, each a whole number of columns (`left`, `right`) or rows (`up`), of an image at most
 * `width` by `height` texels.
 */
export function readExtend(value: unknown, path: string, width = Infinity, height = Infinity): SpriteExtend {
  const record = readRecord(value, path, [], ['left', 'right', 'up']);
  const sides = (['left', 'right', 'up'] as const).filter((side) => Object.hasOwn(record, side));
  requireAdmission(sides.length > 0, 'invalid_value', path, 'extend names left, right, up or more of them');
  return Object.freeze(
    Object.fromEntries(
      sides.map((side) => [
        side,
        readNumber(record[side], `${path}/${side}`, { min: 1, max: side === 'up' ? height : width, integer: true }),
      ]),
    ),
  );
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

/**
 * A course image as it stands within a change of sky: its palette `from` mixed toward its palette `to` in linear light
 * by the change's share `p`.
 */
export function createMixedPalette(asset: CourseImage, from: string, to: string, p: number): CourseImage {
  const old = asset.palettes[from]!.colors;
  return createSpriteColors(
    asset,
    asset.palettes[to]!.colors.map((color, slot) => mixRgb555(old[slot]!, color, p)),
  );
}

/** A course image in the colors `colors`, slot by slot: its full size drawn in them. */
export function createSpriteColors(asset: CourseImage, colors: readonly number[]): CourseImage {
  const full = Object.freeze({ ...asset.levels[0]!, paletteRgb555: colors });
  return Object.freeze({ ...asset, levels: Object.freeze([full]) });
}

/**
 * The texel, 0 to `count` − 1, that the whole number `texel` reads as `count` texels repeat: exact however far it lies.
 * The remainder is always taken of a positive number, the fast one.
 */
function repeatedTexel(texel: number, count: number): number {
  if (texel >= 0) return texel % count;
  const short = -texel % count;
  return short ? count - short : 0;
}

/**
 * The column of a picture `width` texels wide that its column `column` (any whole number, left of it negative) reads as
 * it continues sideways by `extend` (in texels of the size drawn), or −1 where it shows nothing: its own columns as they
 * are, and beyond a side it continues, its outermost columns there repeated, one plane at one depth.
 */
export function extendedColumn(column: number, width: number, extend: SpriteExtend): number {
  if (column >= 0 && column < width) return column;
  const { left, right } = extend;
  if (column < 0) return left ? repeatedTexel(column, left) : -1;
  return right ? width - right + repeatedTexel(column - width, right) : -1;
}

/**
 * The first column past the texel that `column` of a picture `width` texels wide lies in as it continues by `extend`: the
 * next column, but a side repeating one column is a single texel, ending at the picture on the left, never on the right.
 */
export function extendedTexelEnd(column: number, width: number, extend: SpriteExtend): number {
  if (column < 0 && extend.left === 1) return 0;
  return column >= width && extend.right === 1 ? Infinity : column + 1;
}

/**
 * The row of a picture that its row `row` (any whole number, above it negative) reads as it continues up by `up` texels
 * of the size drawn (0 where it does not): its own rows as they are, and above it its top `up` rows repeated; −1 where
 * it shows nothing.
 */
export function extendedRow(row: number, height: number, up: number): number {
  if (row >= 0) return row < height ? row : -1;
  return up ? repeatedTexel(row, up) : -1;
}

/** `extend` as the mirror of its image continues: its sides swapped, its top as it is. */
export const mirroredExtend = (extend: SpriteExtend): SpriteExtend =>
  Object.freeze({
    ...(extend.right !== undefined && { left: extend.right }),
    ...(extend.left !== undefined && { right: extend.left }),
    ...(extend.up !== undefined && { up: extend.up }),
  });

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
