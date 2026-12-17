import { SoftwareSurface } from './software-surface.js';
import { pixelAt, pixelCentre, texelRunEnd } from './display-scale.js';
import {
  frameAnchorX,
  spriteRepeatPeriodMeters,
  SPRITE_SOURCE_TEXELS_PER_METER,
  type SpriteAsset,
} from '../image/sprite.js';
import { selectVehiclePictureSize } from '../vehicle/vehicle-sprite-set.js';

// Palette index 0 is transparent in every sprite image.
const SPRITE_TRANSPARENT_INDEX = 0;

/** Runs of pixels across one row meeting one texel column each: `[start, end)`, the texel, its color or -1. */
const createRuns = (length: number) => ({
  start: new Int32Array(length),
  end: new Int32Array(length),
  texel: new Int32Array(length),
  color: new Int32Array(length),
});
/** Scratch for drawScaledSprite, filled anew by each draw. */
let runs = createRuns(1024);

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
 * The edges of an image's picture drawn at `pixelsPerMeter` and `widthRatio` by drawScaledSprite, in pixels from its
 * anchor: the level it draws and that level's texels at its scales.
 */
export function scaledSpriteBounds(
  asset: SpriteAsset,
  pixelsPerMeter: number,
  widthRatio = 1,
): { left: number; top: number; right: number; bottom: number } {
  const levelIndex = spriteSizeAt(asset, pixelsPerMeter);
  const level = asset.levels[levelIndex]!;
  const sy = levelScale(pixelsPerMeter, levelIndex),
    sx = sy * widthRatio;
  const left = -sx * (frameAnchorX(level, asset.flip) + 0.5),
    top = -sy * (level.anchorY + 0.5);
  return { left, top, right: left + sx * level.width, bottom: top + sy * level.height };
}

/**
 * Draw an image's picture with its anchor at logical (`xAnchor`, `yAnchor`) and `pixelsPerMeter` at its base point, its
 * width drawn at `widthRatio` of that, into `target` at fineness `k`: at the size the image's scale picks, each display
 * pixel drawing the texel its centre meets, `((cx − left) / sx, (cy − top) / s)` for its logical centre (`pixelCentre`)
 * and the frame's left and top edges, `s` logical pixels a texel down and `sx = s × widthRatio` across, a texel's edge
 * belonging to the greater texel. Every display row from `rowStart` to the one before `rowEnd` is drawn, those below
 * the anchor too, flipped about the anchor when the image flips. A board extending sideways repeats the size the way it
 * extends, to the frame's edge, every image width (`W / 40` m) at `sx`. Each row is drawn moved right by `shear` logical
 * columns per logical row its centre lies below the anchor, `shear × (cy − yAnchor)`.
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
  shear = 0,
  k = 1,
): SpriteDrawStats {
  const levelIndex = spriteSizeAt(asset, pixelsPerMeter);
  const level = asset.levels[levelIndex]!;
  const scale = levelScale(pixelsPerMeter, levelIndex),
    scaleX = scale * widthRatio;
  if (!(scale > 0) || !Number.isFinite(scale) || !(scaleX > 0)) return { outputSamples: 0, writtenPixels: 0 };

  const anchorLeft = xAnchor - scaleX * (frameAnchorX(level, asset.flip) + 0.5);
  const top = yAnchor - scale * (level.anchorY + 0.5);
  const extend = asset.extend;
  const y0 = Math.max(0, rowStart, Math.floor(pixelAt(top, k) - 0.5) - 1);
  const y1 = Math.min(target.height - 1, rowEnd - 1, Math.ceil(pixelAt(top + scale * level.height, k)) + 1);
  // The repetition's period in the size's texels.
  const period = (spriteRepeatPeriodMeters(asset) * SPRITE_SOURCE_TEXELS_PER_METER) / 2 ** levelIndex;

  let outputSamples = 0;
  let writtenPixels = 0;
  // A row's runs of pixels meeting one texel column, made again only where the row's left edge moves (a shear), and
  // their colors, read again only where the texel row changes.
  let runsLeft = NaN,
    runCount = 0,
    colorsRow = -1;
  for (let y = y0; y <= y1; y += 1) {
    const cy = pixelCentre(y, k);
    const sy = Math.floor((cy - top) / scale);
    if (sy < 0 || sy >= level.height) continue;
    const left = anchorLeft + shear * (cy - yAnchor);
    if (left !== runsLeft) {
      // The pixels whose centres the row may hold, one more each side; each pixel's point decides.
      const x0 = extend === 'left' ? 0 : Math.max(0, Math.floor(pixelAt(left, k) - 0.5) - 1);
      const x1 =
        extend === 'right'
          ? target.width - 1
          : Math.min(target.width - 1, Math.ceil(pixelAt(left + scaleX * level.width, k)) + 1);
      if (runs.start.length < x1 - x0 + 1) runs = createRuns(x1 - x0 + 1);
      runCount = 0;
      // Texels two pixels wide or more: a run's end where its texel's edge lies (`texelRunEnd`); else pixel by pixel.
      if (!extend && scaleX * k >= 2)
        for (let x = x0; x <= x1;) {
          const sx = Math.floor((pixelCentre(x, k) - left) / scaleX);
          if (sx >= level.width) break;
          const end = texelRunEnd(x, x1 + 1, sx, left, scaleX, k);
          if (sx >= 0) {
            runs.start[runCount] = x;
            runs.end[runCount] = end;
            runs.texel[runCount++] = asset.flip ? level.width - 1 - sx : sx;
          }
          x = end;
        }
      else
        for (let x = x0, shown = -1; x <= x1; x += 1) {
          let u = (pixelCentre(x, k) - left) / scaleX;
          if ((extend === 'right' && u >= period) || (extend === 'left' && u < 0)) u -= Math.floor(u / period) * period;
          const sx = Math.floor(u);
          if (sx < 0 || sx >= level.width) shown = -1;
          else if (sx === shown) runs.end[runCount - 1] = x + 1;
          else {
            runs.start[runCount] = x;
            runs.end[runCount] = x + 1;
            runs.texel[runCount++] = asset.flip ? level.width - 1 - sx : sx;
            shown = sx;
          }
        }
      runsLeft = left;
      colorsRow = -1;
    }
    // The runs' colors, read where the texel row changes, and the row's pixels.
    const read = sy !== colorsRow,
      patternRow = sy * level.width,
      targetRow = y * target.width,
      pixels = target.pixels;
    colorsRow = sy;
    for (let r = 0; r < runCount; r++) {
      let color = runs.color[r]!;
      if (read) {
        const index = level.pattern.indexAt(patternRow + runs.texel[r]!);
        runs.color[r] = color = index === SPRITE_TRANSPARENT_INDEX ? -1 : level.paletteRgb555[index]!;
      }
      const start = targetRow + runs.start[r]!,
        end = targetRow + runs.end[r]!;
      outputSamples += end - start;
      if (color < 0) continue;
      for (let i = start; i < end; i++) pixels[i] = color;
      writtenPixels += end - start;
    }
  }
  return { outputSamples, writtenPixels };
}
