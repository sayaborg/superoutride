import { SoftwareSurface } from './software-surface.js';

/** The logical frame's size; every 320×240 frame, its centre and its presentation derive from these. */
export const LOGICAL_WIDTH = 320;
export const LOGICAL_HEIGHT = 240;

/** A logical RGB555 frame. */
export function createLogicalFrame(): SoftwareSurface {
  return new SoftwareSurface(LOGICAL_WIDTH, LOGICAL_HEIGHT);
}

/**
 * A scene frame of `4m` × `3m` display pixels for a whole `m`: fineness `m / 80`. `m = 80` is the logical frame.
 */
export function createSceneFrame(m: number): SoftwareSurface {
  if (!(Number.isInteger(m) && m > 0)) throw new RangeError('a scene frame is 4m × 3m pixels for a whole m > 0');
  return new SoftwareSurface(4 * m, 3 * m);
}

/**
 * A scene frame's fineness `k`: display pixels per logical pixel, one value its size gives (`width / 320`). Every
 * coordinate stays logical; only where pixels are counted does `k` enter, through `pixelCentre` and `pixelAt`.
 */
export function sceneFineness(frame: { readonly width: number; readonly height: number }): number {
  if (frame.width % 4 !== 0 || frame.height * 4 !== frame.width * 3)
    throw new RangeError('a scene frame is 4m × 3m pixels for a whole m');
  return frame.width / LOGICAL_WIDTH;
}

/** The logical coordinate display pixel `i` measures at, its centre: `(i + 0.5) / k`. */
export const pixelCentre = (i: number, k: number) => (i + 0.5) / k;

/**
 * The display pixel coordinate of logical coordinate `c`, `c × k`: the pixel holding `c` is its floor, and the pixels
 * whose centres lie in logical `[a, b)` are `ceil(pixelAt(a) − 0.5)` to `ceil(pixelAt(b) − 0.5) − 1`.
 */
export const pixelAt = (c: number, k: number) => c * k;

/**
 * Of the display pixels from `x` up to `end` (exclusive) on a row of texels `size` logical pixels wide from logical
 * `left`, where pixel `i` meets texel `floor((pixelCentre(i, k) − left) / size)` and `x` meets `texel`: the first that
 * meets another, or `end`. Found where the texel's edge lies and settled by that expression, so the run is the pixels
 * the per-pixel rule gives.
 */
export function texelRunEnd(x: number, end: number, texel: number, left: number, size: number, k: number): number {
  let next = Math.ceil(pixelAt(left + (texel + 1) * size, k) - 0.5);
  if (!(next > x)) next = x + 1;
  else if (next > end) next = end;
  while (next > x + 1 && Math.floor((pixelCentre(next - 1, k) - left) / size) !== texel) next--;
  while (next < end && Math.floor((pixelCentre(next, k) - left) / size) === texel) next++;
  return next;
}

/**
 * The fixed display scale at the player's depth: 40 screen pixels per metre. It is a display fact, independent of
 * any vehicle's dimensions; the camera definition places the player at the depth where its focal length gives it.
 */
export const PLAYER_DEPTH_PIXELS_PER_METER = 40;

export function pixelsPerMeterAtDepth(focalLengthPixels: number, depthMeters: number): number {
  if (!(depthMeters > 0) || !Number.isFinite(depthMeters)) {
    throw new RangeError('depthMeters must be finite and > 0');
  }
  return focalLengthPixels / depthMeters;
}
