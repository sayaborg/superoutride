import { IndexedPattern } from './indexed-image.js';
import type { PictureArea } from './picture-area.js';
import type { SpriteFrame } from './sprite.js';
import { PICTURE_GROUND_DEPTH_PER_HEIGHT } from './picture-camera.js';

/**
 * The one game-wide light (K, 2026-12-19): fixed to the road, from the upper left of a camera looking along it, 45° high
 * and 45° across. Its parallel light casts a board's point `h` above the ground `h · sin(a) · cot(e)` right and `h · cos(a) · cot(e)` along
 * the road away from the camera, drawn, the ground's depth as the picture camera draws it
 * (`PICTURE_GROUND_DEPTH_PER_HEIGHT`), `h · cos(a) · cot(e) / 3` up.
 */
export const BOARD_SHADOW_LIGHT = Object.freeze({ elevation: 45, azimuth: 45 });

const elevation = (BOARD_SHADOW_LIGHT.elevation * Math.PI) / 180,
  azimuth = (BOARD_SHADOW_LIGHT.azimuth * Math.PI) / 180;

/**
 * Where a board's point one unit above the ground falls: `across` units right and `along` units along the road away
 * from the camera, drawn `up` units up.
 */
export const BOARD_SHADOW_SHIFT = Object.freeze({
  across: Math.sin(azimuth) / Math.tan(elevation),
  along: Math.cos(azimuth) / Math.tan(elevation),
  up: Math.cos(azimuth) / Math.tan(elevation) / PICTURE_GROUND_DEPTH_PER_HEIGHT,
});

/**
 * The shadow `frame` casts as drawn: each opaque texel above its base point's ground line moved by
 * `BOARD_SHADOW_SHIFT` times its height there, every texel its moved area touches opaque, so no thin thing loses its
 * shadow. Rows at or below the ground line cast nothing. The shadow's left column is the picture's (the light comes from
 * the left), its base point the picture's across and its bottom edge the ground line; null when nothing casts. A
 * picture being admitted takes its shadow's texels from `area` first.
 */
export function castBoardShadow(frame: SpriteFrame, area?: PictureArea): SpriteFrame | null {
  const { across, up } = BOARD_SHADOW_SHIFT;
  const { width, pattern } = frame;
  const ground = frame.anchorY + 0.5;
  const rows = Math.min(frame.height, Math.ceil(ground));
  // Each row's texels as drawn, read once.
  const line = new Uint8Array(width);
  const read = (y: number) => {
    let any = false;
    for (let x = 0, at = y * width; x < width; x++, at++) {
      const opaque = pattern.indexAt(at) !== 0;
      line[x] = opaque ? 1 : 0;
      any ||= opaque;
    }
    return any;
  };
  let first = 0;
  while (first < rows && !read(first)) first++;
  if (first === rows) return null;
  const tallest = ground - first;
  const height = Math.max(1, Math.ceil(up * tallest - 1e-9));
  const shadowWidth = width + Math.ceil(across * tallest);
  area?.take(shadowWidth, height, '/height');
  const marks = new Uint8Array(shadowWidth * height);
  for (let y = first; y < rows; y++) {
    if (y > first && !read(y)) continue;
    // The row's heights above the ground line, and the frame's rows they fall on, counted up from its bottom edge.
    const low = ground - Math.min(y + 1, ground),
      high = ground - y;
    const bandLow = Math.floor(up * low),
      bandHigh = Math.min(height - 1, Math.ceil(up * high) - 1);
    for (let x = 0; x < width;) {
      if (!line[x]) {
        x++;
        continue;
      }
      const start = x;
      while (x < width && line[x]) x++;
      for (let band = bandLow; band <= bandHigh; band++) {
        const from = Math.max(low, band / up),
          to = Math.min(high, (band + 1) / up);
        if (!(to > from)) continue;
        const offset = (height - 1 - band) * shadowWidth;
        marks.fill(1, offset + Math.floor(start + across * from), offset + Math.ceil(x + across * to));
      }
    }
  }
  return Object.freeze({
    width: shadowWidth,
    height,
    anchorX: frame.anchorX,
    anchorY: height - 0.5,
    pattern: new IndexedPattern(shadowWidth, height, marks),
    cast: true,
  });
}

/**
 * `shadow` turned half round, the same ground read along the reversed ruler ([A camera looking back](../../docs/architecture.md#a-camera-looking-back)): its texel (u, v)
 * is the turned frame's (width − 1 − u, height − 1 − v), its base point turned with it.
 */
export function turnBoardShadow(shadow: SpriteFrame): SpriteFrame {
  const { width, height, pattern } = shadow;
  const marks = new Uint8Array(width * height);
  for (let i = 0, last = marks.length - 1; i <= last; i++) marks[i] = pattern.indexAt(last - i);
  return Object.freeze({
    width,
    height,
    anchorX: width - 1 - shadow.anchorX,
    anchorY: height - 1 - shadow.anchorY,
    pattern: new IndexedPattern(width, height, marks),
    cast: true,
  });
}
