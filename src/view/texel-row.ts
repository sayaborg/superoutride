import { halveRgb555 } from '../image/rgb555.js';
import { extendedColumn, extendedTexelEnd, type SpriteExtend, type SpriteLevel } from '../image/sprite.js';
import { pixelCentre, pixelFrom } from './display-scale.js';

/** A row with no shaded pixels. */
export const NO_SHADE: readonly number[] = Object.freeze([]);

/**
 * Write `color` to the pixels `[from, to)` counted from `offset`, at half brightness within `shade`, ascending disjoint
 * `[start, end)` pixel pairs counted from there too.
 */
export function paintRun(
  pixels: Uint16Array,
  offset: number,
  from: number,
  to: number,
  color: number,
  shade: readonly number[],
): void {
  fillPixels(pixels, offset + from, offset + to, color);
  for (let i = 0; i < shade.length && shade[i]! < to; i += 2)
    if (shade[i + 1]! > from)
      fillPixels(pixels, offset + Math.max(from, shade[i]!), offset + Math.min(to, shade[i + 1]!), halveRgb555(color));
}

/** `pixels.fill(color, from, to)`, whose call costs more than the few pixels most runs are. */
function fillPixels(pixels: Uint16Array, from: number, to: number, color: number): void {
  if (to - from > 16) pixels.fill(color, from, to);
  else for (let i = from; i < to; i++) pixels[i] = color;
}

/**
 * The pixels `[from, to)` of a display row `across` pixels wide that a row of `width` texels meets, its texel edge `u`
 * drawn at logical `left + u × size`, a negative `size` running to the left: to the display's edge on a side it
 * continues to (`extend`).
 */
export function texelRowPixels(
  width: number,
  extend: SpriteExtend | null,
  left: number,
  size: number,
  k: number,
  across: number,
): [number, number] {
  const turned = size < 0;
  const from = (turned ? extend?.right : extend?.left) ? 0 : pixelFrom(turned ? width : 0, left, size, k, 0, across);
  return [
    from,
    (turned ? extend?.left : extend?.right) ? across : pixelFrom(turned ? 0 : width, left, size, k, from, across),
  ];
}

/**
 * Draw texel row `row` of `level` into the pixels `[from, to)` counted from `offset`, darkened within `shade`
 * (`paintRun`): each display pixel the texel its logical centre meets, texel edge `u` at logical `left + u × size`, a
 * negative `size` running to the left, a texel's edge belonging to the greater texel. A column beyond its own is the one
 * it repeats there as it continues by `extend` (`extendedColumn`). Returns the pixels written, those of opaque texels.
 */
export function drawTexelRow(
  pixels: Uint16Array,
  offset: number,
  level: SpriteLevel,
  row: number,
  extend: SpriteExtend | null,
  left: number,
  size: number,
  k: number,
  from: number,
  to: number,
  shade: readonly number[],
): number {
  const { pattern, paletteRgb555: palette, width } = level;
  const base = row * width,
    turned = size < 0,
    wide = Math.abs(size) * k >= 2;
  let written = 0;
  // Its opaque runs alone are drawn, and on each side it continues to, whose runs may repeat, what lies beyond it as one.
  const first = pattern.firstRun(row),
    last = pattern.firstRun(row + 1);
  for (let r = extend ? first - 1 : first; r < (extend ? last + 1 : last); r++) {
    const start = r < first ? -Infinity : r < last ? pattern.runStart(r) : width,
      stop = r < first ? 0 : r < last ? pattern.runEnd(r) : Infinity;
    let x = pixelFrom(turned ? stop : start, left, size, k, from, to);
    const end = pixelFrom(turned ? start : stop, left, size, k, x, to);
    // Each texel's pixels from the first meeting it.
    while (x < end) {
      const column = Math.floor((pixelCentre(x, k) - left) / size);
      const after = extend && !turned ? extendedTexelEnd(column, width, extend) : column + 1;
      const next = wide || after > column + 1 ? pixelFrom(turned ? column : after, left, size, k, x + 1, end) : x + 1;
      const index = pattern.indexAt(base + (extend ? extendedColumn(column, width, extend) : column));
      if (index !== 0) {
        paintRun(pixels, offset, x, next, palette[index]!, shade);
        written += next - x;
      }
      x = next;
    }
  }
  return written;
}
