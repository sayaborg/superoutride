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
 * whose centres lie in logical `[a, b)` are `pixelsBefore(a)` to `pixelsBefore(b) − 1`.
 */
export const pixelAt = (c: number, k: number) => c * k;

/**
 * How many display pixels have their centres before logical coordinate `c`. A pixel whose centre is at `c` is not one of
 * them: `pixelCentre` decides, of the two pixels about the edge.
 */
export function pixelsBefore(c: number, k: number): number {
  const at = Math.ceil(pixelAt(c, k) - 0.5);
  if (pixelCentre(at - 1, k) >= c) return at - 1;
  return pixelCentre(at, k) < c ? at + 1 : at;
}

/**
 * On a row of texels each `size` logical pixels wide from logical `left`, where display pixel `i` meets texel
 * `floor((pixelCentre(i, k) − left) / size)`, a negative `size` running to the left: the first pixel from `from` up to
 * `end` (exclusive) past the edge before texel `texel`, or `end`. Past it lie that texel and the greater ones, or on a
 * row running to the left the lesser ones. Found where the edge lies and settled by that expression, as the per-pixel
 * rule gives.
 */
export function pixelFrom(texel: number, left: number, size: number, k: number, from: number, end: number): number {
  const rising = size > 0;
  let at = pixelsBefore(left + texel * size, k);
  if (!(at > from)) at = from;
  else if (at > end) at = end;
  while (at > from && Math.floor((pixelCentre(at - 1, k) - left) / size) >= texel === rising) at--;
  while (at < end && Math.floor((pixelCentre(at, k) - left) / size) >= texel !== rising) at++;
  return at;
}

/**
 * The fixed display scale at the player's depth: 40 screen pixels per metre. It is a display fact, independent of
 * any vehicle's dimensions; the camera definition places the player at the depth where its focal length gives it.
 */
export const PLAYER_DEPTH_PIXELS_PER_METER = 40;
