import { horizonY, type PseudoCamera } from './projection.js';
import type { TilePicture } from '../image/tile-picture.js';
import type { SoftwareSurface } from './software-surface.js';

export interface TileBackground {
  readonly image: TilePicture;
  readonly imageHorizonY: number;
  readonly yawOriginRadians: number;
}

/** A background a frame shows: a sky picture, or one color over the whole frame. */
export type SkyBackground = TileBackground | { readonly color: number };

/** Whether two backgrounds show the same: one picture (whatever its yaw origin), or one color. */
export function sameBackground(a: SkyBackground, b: SkyBackground): boolean {
  return 'color' in a ? 'color' in b && a.color === b.color : 'image' in b && a.image === b.image;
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
 * The image x the frame's left edge shows: the sky's yaw `yaw` from the background's yaw origin at the focal length; 0
 * for one color.
 */
export function backgroundPan(background: SkyBackground, yaw: number, camera: PseudoCamera): number {
  return 'color' in background ? 0 : Math.round(backgroundYawX(background, yaw, camera.focalLength));
}

/** The screen row the background's horizon stands at: the camera's horizon. */
export function backgroundHorizon(camera: PseudoCamera): number {
  return horizonY(camera);
}

/**
 * Paint frame row `y`'s pixels `left` to `right` from the background scrolled to `pan`: each screen row shows one image
 * row, the screen horizon row `yH` meeting the image's, rows beyond the image repeating its edge row; one color
 * fills them.
 */
export function paintBackgroundSpan(
  target: SoftwareSurface,
  background: SkyBackground,
  pan: number,
  y: number,
  yH: number,
  left: number,
  right: number,
) {
  if ('color' in background) {
    target.pixels.fill(background.color, y * target.width + left, y * target.width + right);
    return;
  }
  const image = background.image;
  const imageY = Math.max(0, Math.min(image.height - 1, Math.round(background.imageHorizonY + y - yH)));
  image.paintRow(target.pixels, y * target.width + left, pan + left, imageY, right - left);
}
