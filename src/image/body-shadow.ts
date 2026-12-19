import { IndexedPattern } from './indexed-image.js';
import { PICTURE_CAMERA } from './picture-camera.js';
import type { SpriteFrame } from './sprite.js';

/** A body's shadow's grid: texels a metre, across and along alike, as a picture's size 0 has across. */
export const BODY_SHADOW_TEXELS_PER_METER = PICTURE_CAMERA.focalLength / PICTURE_CAMERA.distance;

/**
 * A body's shadow seen from above (K, 2026-12-19): `shadow`, the one its picture camera of size 0 drew from straight
 * behind the body (its yaw image 0's, upright), laid on the ground where that camera saw it, on a grid of
 * `1 / BODY_SHADOW_TEXELS_PER_METER` m square in the body's frame: its rows from the body's front to its rear, its
 * columns from its left to its right, its anchor beneath the picture's base point. That camera, `D` = 6 m behind and
 * `H` = 2 m above the base point with focal length `f` = 240 px, saw the texel edge `r` rows below the base point's at
 * depth `z = f·H / (f·H / D + r)` and an edge `c` columns right of it `c·z / f` m right; each opaque texel of `shadow`
 * makes every cell its quadrilateral on the ground touches opaque, so no thin part is lost.
 */
export function bodyShadow(shadow: SpriteFrame): SpriteFrame {
  const { focalLength: f, distance: D, height: H } = PICTURE_CAMERA;
  const q = (f * H) / D,
    u0 = shadow.anchorX + 0.5,
    v0 = shadow.anchorY + 0.5,
    n = BODY_SHADOW_TEXELS_PER_METER;
  // The ground the camera saw at a texel row edge, forward of the base point, in grid texels.
  const forward = (v: number) => ((f * H) / (q + v - v0) - D) * n;
  const quads: number[] = [];
  let front = -Infinity,
    rear = Infinity,
    left = Infinity,
    right = -Infinity;
  for (let v = 0; v < shadow.height; v++) {
    // A row at or above that camera's horizon lies on no ground.
    if (!(q + v - v0 > 0)) continue;
    const far = forward(v),
      near = forward(v + 1);
    for (let u = 0; u < shadow.width; u++) {
      if (shadow.pattern.indexAt(v * shadow.width + u) === 0) continue;
      // Its edges across, in grid texels per grid texel forward of the camera: `(u − u₀)·z / f` at depth `z`.
      const l = (u - u0) / f,
        r = (u + 1 - u0) / f;
      quads.push(far, near, l, r);
      front = Math.max(front, far);
      rear = Math.min(rear, near);
      left = Math.min(left, l * (far + D * n), l * (near + D * n));
      right = Math.max(right, r * (far + D * n), r * (near + D * n));
    }
  }
  if (!quads.length) throw new RangeError('a body shadow needs an opaque texel on the ground');
  const top = Math.ceil(front),
    first = Math.floor(left);
  const width = Math.ceil(right) - first,
    height = top - Math.floor(rear);
  const marks = new Uint8Array(width * height);
  for (let i = 0; i < quads.length; i += 4) {
    const far = quads[i]!,
      near = quads[i + 1]!,
      l = quads[i + 2]!,
      r = quads[i + 3]!;
    // The cells' rows it spans, each with the band of it within the row; its edges across are straight between.
    for (let row = Math.floor(top - far); row < Math.ceil(top - near); row++) {
      const hi = Math.min(far, top - row),
        lo = Math.max(near, top - row - 1);
      if (!(hi > lo)) continue;
      const from = Math.min(l * (hi + D * n), l * (lo + D * n)) - first,
        to = Math.max(r * (hi + D * n), r * (lo + D * n)) - first;
      marks.fill(1, row * width + Math.floor(from), row * width + Math.ceil(to));
    }
  }
  return Object.freeze({
    width,
    height,
    anchorX: -first - 0.5,
    anchorY: top - 0.5,
    pattern: new IndexedPattern(width, height, marks),
  });
}
