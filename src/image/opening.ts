import { IndexedPattern } from './indexed-image.js';
import type { CourseImage, SpriteAsset } from './sprite.js';

/**
 * A face's opening ([Tunnels](../../docs/specifications/content-and-gameplay.md#tunnels)): the clear texels of its full
 * size joined to its base point's texel on the ground (the row whose bottom edge is its ground line), side to side and
 * up, that row and those above it, each 1 in a picture of the face's size, the others 0; null where the base point's
 * texel is colored or the opening reaches the picture's left, right or top edge, as colored texels must close it there.
 */
export function faceOpening(face: CourseImage): Uint8Array | null {
  const { width, height, pattern, anchorX, anchorY } = face.levels[0]!;
  const ground = Math.ceil(anchorY + 0.5) - 1;
  const point = Math.floor(anchorX + 0.5);
  if (ground < 0 || ground >= height || point < 0 || point >= width) return null;
  const clear = (at: number) => pattern.indexAt(at) === 0;
  if (!clear(ground * width + point)) return null;
  const open = new Uint8Array(width * height);
  const stack = [ground * width + point];
  open[stack[0]!] = 1;
  while (stack.length) {
    const at = stack.pop()!;
    const [column, row] = [at % width, Math.floor(at / width)];
    if (column === 0 || column === width - 1 || row === 0) return null;
    for (const next of [at - 1, at + 1, at - width, ...(row < ground ? [at + width] : [])])
      if (!open[next] && clear(next)) {
        open[next] = 1;
        stack.push(next);
      }
  }
  return open;
}

/** An opening's one color in all its slots but the clear one. */
const OPENING_COLORS: readonly number[] = Object.freeze([0, ...Array<number>(15).fill(0x7fff)]);

/**
 * A face's opening as a picture the renderer reads
 * ([Tunnels](../../docs/specifications/content-and-gameplay.md#tunnels)): the face's opening (`faceOpening`, not null)
 * cropped to the columns and rows it spans, its texels colored (white, which no one sees), the face's base point its
 * own; it stands where the face does.
 */
export function openingPicture(face: CourseImage, open: Uint8Array): SpriteAsset {
  const full = face.levels[0]!;
  const { width } = full;
  let [left, right, top, bottom] = [width, -1, full.height, -1];
  open.forEach((v, at) => {
    if (!v) return;
    const [column, row] = [at % width, Math.floor(at / width)];
    [left, right, top, bottom] = [
      Math.min(left, column),
      Math.max(right, column),
      Math.min(top, row),
      Math.max(bottom, row),
    ];
  });
  const [w, h] = [right - left + 1, bottom - top + 1];
  const indices = new Uint8Array(w * h);
  for (let row = 0; row < h; row++)
    for (let column = 0; column < w; column++) indices[row * w + column] = open[(top + row) * width + left + column]!;
  const level = Object.freeze({
    width: w,
    height: h,
    anchorX: full.anchorX - left,
    anchorY: full.anchorY - top,
    pattern: new IndexedPattern(w, h, indices),
    paletteRgb555: OPENING_COLORS,
    shadow: null,
  });
  return Object.freeze({ name: `${face.name} opening`, levels: Object.freeze([level]) });
}
