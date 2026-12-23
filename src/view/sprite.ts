import { SoftwareSurface } from './software-surface.js';
import { pixelCentre, pixelFrom } from './display-scale.js';
import { extendedRow, SPRITE_SOURCE_TEXELS_PER_METER, type SpriteAsset } from '../image/sprite.js';
import { drawTexelRow, NO_SHADE, texelRowPixels } from './texel-row.js';
import { selectVehiclePictureSize } from '../vehicle/vehicle-sprite-set.js';

interface SpriteDrawStats {
  outputSamples: number;
  writtenPixels: number;
}

/**
 * The size an image is drawn at for `pixelsPerMeter` at its base point: a vehicle picture's by the vehicle picture size
 * rule; a course image, its full size alone, is always drawn at size 0.
 */
export function spriteSizeAt(asset: SpriteAsset, pixelsPerMeter: number): number {
  return selectVehiclePictureSize(pixelsPerMeter / SPRITE_SOURCE_TEXELS_PER_METER, asset.levels.length - 1);
}

/**
 * Screen pixels per texel of an image's level `level` drawn at `pixelsPerMeter` at its base point: level `k` has
 * `40 / 2^k` texels per metre.
 */
export function levelScale(pixelsPerMeter: number, level: number): number {
  return (pixelsPerMeter * 2 ** level) / SPRITE_SOURCE_TEXELS_PER_METER;
}

/**
 * The edges of an image's picture drawn at `pixelsPerMeter`, `widthRatio` and `heightRatio` by drawScaledSprite, in
 * pixels from its anchor: the level it draws and that level's texels at its scales.
 */
export function scaledSpriteBounds(
  asset: SpriteAsset,
  pixelsPerMeter: number,
  widthRatio = 1,
  heightRatio = 1,
): { left: number; top: number; right: number; bottom: number } {
  const { level, sx, sy, left, top } = drawnSize(asset, pixelsPerMeter, widthRatio, heightRatio);
  return { left, top, right: left + sx * level.width, bottom: top + sy * level.height };
}

/**
 * The size of an image drawn at `pixelsPerMeter`, a texel's logical pixels across and down, `sx` and `sy`, and the
 * edges of its frame from its anchor.
 */
function drawnSize(asset: SpriteAsset, pixelsPerMeter: number, widthRatio: number, heightRatio: number) {
  const size = spriteSizeAt(asset, pixelsPerMeter),
    level = asset.levels[size]!,
    scale = levelScale(pixelsPerMeter, size),
    sx = scale * widthRatio,
    sy = scale * heightRatio;
  return { level, sx, sy, left: -sx * (level.anchorX + 0.5), top: -sy * (level.anchorY + 0.5) };
}

/**
 * Draw an image's picture with its anchor at logical (`xAnchor`, `yAnchor`) and `pixelsPerMeter` at its base point, its
 * width drawn at `widthRatio` of that and its height at `heightRatio`, into `target` at fineness `k`: at the size
 * `pixelsPerMeter` picks, each display pixel drawing the texel its centre meets, `((cx − left) / sx, (cy − top) / sy)`
 * for its logical centre (`pixelCentre`) and the frame's left and top edges, the size's texel `s` logical pixels at
 * `pixelsPerMeter`, `sx = s × widthRatio` across and `sy = s × heightRatio` down, a texel's edge
 * belonging to the greater texel. Every display row from `rowStart` to the one before `rowEnd` is drawn, those below
 * the anchor too. An image continuing (`extend`, a course image drawn at its one size) continues on each side it names
 * to the frame's edge, whether or not its own columns or rows lie on the frame: a column beyond reads its outermost
 * columns there (`extendedColumn`), a row above its top rows (`extendedRow`).
 */
export function drawScaledSprite(
  target: SoftwareSurface,
  asset: SpriteAsset,
  xAnchor: number,
  yAnchor: number,
  pixelsPerMeter: number,
  rowStart = 0,
  rowEnd = target.height,
  widthRatio = 1,
  heightRatio = 1,
  k = 1,
): SpriteDrawStats {
  const drawn = { outputSamples: 0, writtenPixels: 0 };
  const { level, sx, sy, ...frame } = drawnSize(asset, pixelsPerMeter, widthRatio, heightRatio);
  if (!(sx > 0 && sy > 0 && sy < Infinity)) return drawn;
  const left = xAnchor + frame.left,
    top = yAnchor + frame.top,
    extend = asset.extend ?? null,
    up = extend?.up ?? 0;
  const { pixels, width } = target;
  const [from, to] = texelRowPixels(level.width, extend, left, sx, k, width);
  const first = Math.max(0, rowStart),
    last = Math.min(target.height, rowEnd);
  const y0 = up ? first : pixelFrom(0, top, sy, k, first, last),
    y1 = pixelFrom(level.height, top, sy, k, y0, last);
  for (let y = y0; y < y1; y++) {
    const row = extendedRow(Math.floor((pixelCentre(y, k) - top) / sy), level.height, up);
    drawn.outputSamples += to - from;
    drawn.writtenPixels += drawTexelRow(pixels, y * width, level, row, extend, left, sx, k, from, to, NO_SHADE);
  }
  return drawn;
}
