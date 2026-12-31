import { horizonY, type PseudoCamera } from './projection.js';
import type { SkyColors, SkyPicture } from '../image/sky-picture.js';
import type { SoftwareSurface } from './software-surface.js';
import { pixelCentre } from './display-scale.js';

export interface TileBackground {
  readonly image: SkyPicture;
  /** The colors it is drawn in: one of the picture's, or two mixed. */
  readonly colors: SkyColors;
  readonly imageHorizonY: number;
  readonly yawOriginRadians: number;
}

/** A background a frame shows: a sky picture, or one color over the whole frame. */
export type SkyBackground = TileBackground | { readonly color: number };

/** Whether two backgrounds show the same: one picture in one palette (whatever its yaw origin), or one color. */
export function sameBackground(a: SkyBackground, b: SkyBackground): boolean {
  return 'color' in a
    ? 'color' in b && a.color === b.color
    : 'image' in b && a.image === b.image && a.colors === b.colors;
}

/**
 * How far along the image, in pixels, a direction of yaw `yaw` lies from its yaw origin: `focalLength` pixels per radian.
 * Facing `yaw`, the screen's centre column shows image x `backgroundYawX + centerX` (modulo the image's width). A
 * course's sky takes its yaw continued along the Route (`skyYawAt`), so it never jumps where a wrapped yaw would.
 */
export function backgroundYawX(background: TileBackground, yaw: number, focalLength: number): number {
  return focalLength * (yaw - background.yawOriginRadians);
}

/**
 * The image x at the frame's left edge: the sky's yaw `yaw` from the background's yaw origin at the focal length; 0
 * for one color. A pixel shows the image column its logical centre `cx` meets, `floor(pan + cx)`.
 */
export function backgroundPan(background: SkyBackground, yaw: number, camera: PseudoCamera): number {
  return 'color' in background ? 0 : backgroundYawX(background, yaw, camera.focalLength);
}

/** The screen row the background's horizon stands at: the camera's horizon. */
export function backgroundHorizon(camera: PseudoCamera): number {
  return horizonY(camera);
}

/**
 * The image row display row `y` of a frame of fineness `k` shows of `background`: the row its logical centre `cy` meets,
 * `floor(imageHorizonY + cy − yH)`, the logical horizon row `yH` meeting the image's, rows beyond the image repeating its
 * edge row; -1 for one color.
 */
export function backgroundRow(background: SkyBackground, y: number, yH: number, k = 1): number {
  if ('color' in background) return -1;
  const height = background.image.height;
  return Math.max(0, Math.min(height - 1, Math.floor(background.imageHorizonY + pixelCentre(y, k) - yH)));
}

/**
 * Paint display row `y`'s pixels `left` to `right` of a frame of fineness `k` from the background scrolled to `pan`,
 * showing its image row `imageY` (`backgroundRow`): each pixel shows the image's column its logical centre `cx` meets,
 * `floor(pan + cx)`; one color fills them.
 */
export function paintBackgroundSpan(
  target: SoftwareSurface,
  background: SkyBackground,
  pan: number,
  y: number,
  imageY: number,
  left: number,
  right: number,
  k = 1,
) {
  if ('color' in background) {
    target.pixels.fill(background.color, y * target.width + left, y * target.width + right);
    return;
  }
  background.image.paintRow(
    target.pixels,
    y * target.width + left,
    pan + pixelCentre(left, k),
    imageY,
    right - left,
    1 / k,
    background.colors,
  );
}
