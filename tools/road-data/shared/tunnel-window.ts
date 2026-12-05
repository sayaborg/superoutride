/**
 * A tunnel's window ([Tunnels](../../../docs/content-and-gameplay.md#tunnels)): the opening of its mouth's picture, as
 * the original draws the mouth's pieces laid as one.
 */
import { contractUnmet } from './conversion-errors.js';

/** A picture: its pixels row by row, 0 clear. */
export interface MouthPicture {
  readonly width: number;
  readonly height: number;
  readonly pixels: ArrayLike<number>;
}

/**
 * The opening of a mouth's picture, its point `x` pixels from its left and its row on the ground `base` above its
 * bottom edge: the clear pixels joined to its point in that row, side to side and up, that row and those above it,
 * each 1 in a picture of the mouth's size, the others 0. The colored pixels must close it left, right and above: an
 * opening that reaches the picture's edge is `contractUnmet`.
 */
export function mouthOpening(mouth: MouthPicture, x: number, base: number): Uint8Array {
  const { width, height, pixels } = mouth;
  const ground = height - 1 - Math.round(base);
  const point = Math.floor(x);
  if (ground < 0 || ground >= height || point < 0 || point >= width || pixels[ground * width + point])
    throw contractUnmet("A tunnel's mouth has no opening at its point");
  const open = new Uint8Array(width * height);
  const stack = [ground * width + point];
  open[stack[0]!] = 1;
  while (stack.length) {
    const at = stack.pop()!;
    const [column, row] = [at % width, Math.floor(at / width)];
    if (column === 0 || column === width - 1 || row === 0)
      throw contractUnmet("A tunnel's mouth's opening is not closed left, right and above");
    for (const next of [at - 1, at + 1, at - width, ...(row < ground ? [at + width] : [])])
      if (!open[next] && !pixels[next]) {
        open[next] = 1;
        stack.push(next);
      }
  }
  return open;
}

/**
 * A mouth's window picture: its opening (`mouthOpening`) cropped to the columns and rows it spans, its point `x` pixels
 * from the crop's left, its bottom row the row on the ground.
 */
export function mouthWindow(mouth: MouthPicture, x: number, base: number) {
  const open = mouthOpening(mouth, x, base);
  const { width } = mouth;
  let [left, right, top, bottom] = [width, -1, mouth.height, -1];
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
  const pixels = new Uint8Array(w * h);
  for (let row = 0; row < h; row++)
    pixels.set(open.subarray((top + row) * width + left, (top + row) * width + left + w), row * w);
  return { picture: { width: w, height: h, pixels }, x: x - left };
}
