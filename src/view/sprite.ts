import { SoftwareSurface } from './software-surface.js';
import { pixelAt, pixelCentre, pixelFrom } from './display-scale.js';
import { extendedColumn, frameAnchorX, SPRITE_SOURCE_TEXELS_PER_METER, type SpriteAsset } from '../image/sprite.js';
import { selectVehiclePictureSize } from '../vehicle/vehicle-sprite-set.js';

// Palette index 0 is transparent in every sprite image.
const SPRITE_TRANSPARENT_INDEX = 0;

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
  const levelIndex = spriteSizeAt(asset, pixelsPerMeter);
  const level = asset.levels[levelIndex]!;
  const scale = levelScale(pixelsPerMeter, levelIndex),
    sx = scale * widthRatio,
    sy = scale * heightRatio;
  const left = -sx * (frameAnchorX(level, asset.flip) + 0.5),
    top = -sy * (level.anchorY + 0.5);
  return { left, top, right: left + sx * level.width, bottom: top + sy * level.height };
}

/**
 * Draw an image's picture with its anchor at logical (`xAnchor`, `yAnchor`) and `pixelsPerMeter` at its base point, its
 * width drawn at `widthRatio` of that and its height at `heightRatio`, into `target` at fineness `k`: at the size
 * `pixelsPerMeter` picks, each display pixel drawing the texel its centre meets, `((cx − left) / sx, (cy − top) / sy)`
 * for its logical centre (`pixelCentre`) and the frame's left and top edges, the size's texel `s` logical pixels at
 * `pixelsPerMeter`, `sx = s × widthRatio` across and `sy = s × heightRatio` down, a texel's edge
 * belonging to the greater texel. Every display row from `rowStart` to the one before `rowEnd` is drawn, those below
 * the anchor too, flipped about the anchor when the image flips. An image continuing sideways (`extend`, a course image
 * drawn at its one size) continues on each side it names to the frame's edge, whether or not its own columns lie on
 * the frame: a column beyond reads its outermost columns there (`extendedColumn`), mirrored with it when it flips.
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
  const levelIndex = spriteSizeAt(asset, pixelsPerMeter);
  const level = asset.levels[levelIndex]!;
  const texel = levelScale(pixelsPerMeter, levelIndex),
    scaleX = texel * widthRatio,
    scale = texel * heightRatio;
  if (!(scale > 0) || !Number.isFinite(scale) || !(scaleX > 0)) return { outputSamples: 0, writtenPixels: 0 };

  const left = xAnchor - scaleX * (frameAnchorX(level, asset.flip) + 0.5);
  const top = yAnchor - scale * (level.anchorY + 0.5);
  const extend = asset.extend;
  const y0 = Math.max(0, rowStart, Math.floor(pixelAt(top, k) - 0.5) - 1);
  const y1 = Math.min(target.height - 1, rowEnd - 1, Math.ceil(pixelAt(top + scale * level.height, k)) + 1);
  // Which drawn sides continue: a flipped image's sides swapped.
  const drawnLeft = extend && (asset.flip ? extend.right : extend.left),
    drawnRight = extend && (asset.flip ? extend.left : extend.right);

  let outputSamples = 0;
  let writtenPixels = 0;
  const pattern = level.pattern,
    palette = level.paletteRgb555,
    pixels = target.pixels,
    width = level.width;
  for (let y = y0; y <= y1; y += 1) {
    const cy = pixelCentre(y, k);
    const sy = Math.floor((cy - top) / scale);
    if (sy < 0 || sy >= level.height) continue;
    const targetRow = y * target.width;
    const patternRow = sy * width;
    // The pixels whose centres the row may hold, one more each side; each pixel's point decides.
    const x0 = drawnLeft ? 0 : Math.max(0, Math.floor(pixelAt(left, k) - 0.5) - 1);
    const x1 = drawnRight
      ? target.width - 1
      : Math.min(target.width - 1, Math.ceil(pixelAt(left + scaleX * width, k)) + 1);
    if (extend) {
      // An image continuing sideways: pixel by pixel, each meeting its column as it continues.
      for (let x = x0; x <= x1; x += 1) {
        const drawn = Math.floor((pixelCentre(x, k) - left) / scaleX);
        const sx = extendedColumn(asset.flip ? width - 1 - drawn : drawn, width, extend);
        if (sx < 0) continue;
        outputSamples += 1;
        const index = pattern.indexAt(patternRow + sx);
        if (index === SPRITE_TRANSPARENT_INDEX) continue;
        pixels[targetRow + x] = palette[index]!;
        writtenPixels += 1;
      }
      continue;
    }
    // The pixels meeting the row's texels, counted as each is measured, and its opaque runs alone drawn (`pixelFrom`): a
    // run's pixels from the first meeting its first texel, each texel's from the first meeting it.
    const end = x1 + 1;
    outputSamples += pixelFrom(width, left, scaleX, k, x0, end) - pixelFrom(0, left, scaleX, k, x0, end);
    const wide = scaleX * k >= 2;
    for (let r = pattern.firstRun(sy), last = pattern.firstRun(sy + 1); r < last; r++) {
      // The run's columns as drawn: a flipped image's mirrored.
      const first = asset.flip ? width - pattern.runEnd(r) : pattern.runStart(r),
        after = asset.flip ? width - pattern.runStart(r) : pattern.runEnd(r);
      const from = pixelFrom(first, left, scaleX, k, x0, end),
        to = pixelFrom(after, left, scaleX, k, from, end);
      for (let x = from; x < to;) {
        const sx = Math.floor((pixelCentre(x, k) - left) / scaleX);
        const next = wide ? pixelFrom(sx + 1, left, scaleX, k, x + 1, to) : x + 1;
        const color = palette[pattern.indexAt(patternRow + (asset.flip ? width - 1 - sx : sx))]!;
        for (let i = targetRow + x; i < targetRow + next; i++) pixels[i] = color;
        writtenPixels += next - x;
        x = next;
      }
    }
  }
  return { outputSamples, writtenPixels };
}
