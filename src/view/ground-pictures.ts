import { BOARD_SHADOW_SHIFT } from '../image/board-shadow.js';
import { halveRgb555 } from '../image/rgb555.js';
import {
  frameAnchorX,
  GROUND_ROW_METERS_PER_TEXEL,
  spriteLyingFrom,
  SPRITE_SOURCE_TEXELS_PER_METER,
  type SpriteAsset,
  type SpriteExtend,
  type SpriteFrame,
} from '../image/sprite.js';
import type { SoftwareSurface } from './software-surface.js';
import { pixelAt, pixelCentre, pixelFrom } from './display-scale.js';
import type { SpriteShadowPlace } from './course-sprite.js';

export { GROUND_ROW_METERS_PER_TEXEL } from '../image/sprite.js';

/**
 * A frame lying on the road of a ruler (Board shadows): its texel (u, v), counted from its top-left corner, lies at
 * station `sTop − v × GROUND_ROW_METERS_PER_TEXEL` and lateral `lLeft + u / 40`; rows `[rowFrom, rowTo)` of it lie.
 * A picture's (`palette`) is drawn in its colors, a shadow's (`palette` null) darkens what lies beneath it. It repeats
 * sideways every `period` texels the way `extend` names, its columns mirrored when `flip`.
 */
export interface GroundFrame {
  frame: SpriteFrame;
  palette: readonly number[] | null;
  flip: boolean;
  extend: SpriteExtend | null;
  period: number;
  sTop: number;
  lLeft: number;
  rowFrom: number;
  rowTo: number;
  /** The stations its lying rows span, `[sNear, sFar]`. */
  sNear: number;
  sFar: number;
  /** Its picture's base point's station: frames lying on one ground row draw from far base points to near. */
  s: number;
}

/** A ground frame to fill, reused frame to frame. */
const createGroundFrame = (): GroundFrame => ({
  frame: null!,
  palette: null,
  flip: false,
  extend: null,
  period: 0,
  sTop: 0,
  lLeft: 0,
  rowFrom: 0,
  rowTo: 0,
  sNear: 0,
  sFar: 0,
  s: 0,
});

/** A picture at station `sRender`; on the road, with its lateral `l` there, it lays its lying parts on it. */
interface GroundPlaced {
  readonly sRender: number;
  readonly l?: number;
  readonly asset: SpriteAsset;
  readonly shadow: SpriteShadowPlace | null;
}

function fill(
  out: GroundFrame,
  frame: SpriteFrame,
  palette: readonly number[] | null,
  asset: SpriteAsset,
  s: number,
  sTop: number,
  lLeft: number,
  rowFrom: number,
  rowTo: number,
): GroundFrame {
  out.frame = frame;
  out.palette = palette;
  out.flip = palette !== null && asset.flip === true;
  out.extend = asset.extend ?? null;
  out.period = asset.levels[0]!.width;
  out.sTop = sTop;
  out.lLeft = lLeft;
  out.rowFrom = rowFrom;
  out.rowTo = rowTo;
  out.sFar = sTop - rowFrom * GROUND_ROW_METERS_PER_TEXEL;
  out.sNear = sTop - rowTo * GROUND_ROW_METERS_PER_TEXEL;
  out.s = s;
  return out;
}

/**
 * The frames `sprite` lays on the road, none for a picture off it, pushed to `pictures` and `shadows` from `pool`, `used`
 * of it taken already; returns how many are taken. A picture on the road lays its rows below its base point,
 * every row of an image that all lies, and its shadow. A picture's texel (u, v) below its base point (u₀, v₀) lies at
 * station `s₀ − (v − v₀) × GROUND_ROW_METERS_PER_TEXEL` and lateral `l₀ + (u − u₀) / 40`; its shadow's texel at
 * `s₀ + raise·B + (v_g − v) × GROUND_ROW_METERS_PER_TEXEL` and `l₀ + raise·A + (u − u_g) / 40`, `A` and `B` the light's
 * shift across and along the road (`BOARD_SHADOW_SHIFT`), `(u_g, v_g)` the shadow's base point on its ground line; a
 * sunk picture's shadow only its rows cast from above the ground. On a `reversed` ruler the shift is `−A` and `−B`, the
 * road's light read the other way, and the picture's shadow is its own turned half round (`turned`).
 */
export function layOnGround(
  sprite: GroundPlaced,
  pictures: GroundFrame[],
  shadows: GroundFrame[],
  pool: GroundFrame[],
  used: number,
  reversed = false,
): number {
  const { asset, sRender: s, l } = sprite;
  if (l === undefined) return used;
  const level = asset.levels[0]!;
  const T = SPRITE_SOURCE_TEXELS_PER_METER;
  const from = spriteLyingFrom(asset);
  if (from < level.height) {
    pictures.push(
      fill(
        (pool[used] ??= createGroundFrame()),
        level,
        level.paletteRgb555,
        asset,
        s,
        s + (level.anchorY + 0.5) * GROUND_ROW_METERS_PER_TEXEL,
        l - (frameAnchorX(level, asset.flip) + 0.5) / T,
        from,
        level.height,
      ),
    );
    used++;
  }
  const frame = level.shadow;
  if (sprite.shadow && frame) {
    // The light is the road's: a ruler reading the road the other way reads its shift the other way too.
    const raise = sprite.shadow.raise ?? 0,
      light = reversed ? -raise : raise,
      across = light * BOARD_SHADOW_SHIFT.across,
      along = light * BOARD_SHADOW_SHIFT.along;
    // A sunk picture's frame rows over the last `|along|` metres of road toward its base point are cast from below the
    // ground: none is drawn. They are the frame's bottom rows, or its top rows once turned on the reversed ruler.
    const kept =
      raise < 0
        ? Math.max(0, Math.ceil(frame.height - Math.abs(along) / GROUND_ROW_METERS_PER_TEXEL - 1e-9))
        : frame.height;
    shadows.push(
      fill(
        (pool[used] ??= createGroundFrame()),
        frame,
        null,
        asset,
        s,
        s + along + (frame.anchorY + 0.5) * GROUND_ROW_METERS_PER_TEXEL,
        l + across - (frame.anchorX + 0.5) / T,
        reversed ? frame.height - kept : 0,
        reversed ? frame.height : kept,
      ),
    );
    used++;
  }
  return used;
}

/** A ground row: its route station, display row and its ground's two points one metre each side of its centre line. */
interface GroundLine {
  readonly s: number;
  readonly y: number;
  readonly xGroundL: number;
  readonly xGroundR: number;
}

/** One ground frame's texel row on one ground row: where its texel grid starts on screen and its pixels per texel. */
const across = { row: 0, left: 0, scaleX: 0 };

/** Where `ground`'s texels meet `line`'s pixels, in `across`; false where none of its lying rows is there. */
function meet(ground: GroundFrame, line: GroundLine): boolean {
  const v = (ground.sTop - line.s) / GROUND_ROW_METERS_PER_TEXEL;
  if (!(v >= ground.rowFrom && v < ground.rowTo)) return false;
  across.row = Math.floor(v);
  // The row's laterals run linearly from -1 at `xGroundL` to 1 at `xGroundR`; a texel is 1/40 m.
  const half = (line.xGroundR - line.xGroundL) / 2;
  across.left = (line.xGroundL + line.xGroundR) / 2 + ground.lLeft * half;
  across.scaleX = half / SPRITE_SOURCE_TEXELS_PER_METER;
  return true;
}

/**
 * The display pixels of `line` that the ground shadows `shadows` darken at fineness `k`, appended to `out` as
 * `[start, end)` pixel pairs within `[0, width)`: a pixel is darkened when the texel its logical centre meets is opaque.
 */
export function groundShadowSpans(
  line: GroundLine,
  shadows: readonly GroundFrame[],
  width: number,
  out: number[],
  k: number,
): void {
  for (let i = 0; i < shadows.length; i++) {
    const shadow = shadows[i]!;
    if (!meet(shadow, line)) continue;
    frameRowSpans(shadow.frame, across.row, across.left, across.scaleX, shadow.extend, shadow.period, width, out, k);
  }
}

/**
 * The pixels of one texel row `row` of `frame`, its grid starting at logical `left` at `scaleX` pixels a texel, that meet
 * an opaque texel, appended to `out` as `[start, end)` pairs within `[0, width)`. A frame repeating sideways repeats to
 * the frame's edge: a pixel meets an opaque texel when any repetition's does, so a wider frame (a shadow) reaches its
 * neighbour's.
 */
export function frameRowSpans(
  frame: SpriteFrame,
  row: number,
  left: number,
  scaleX: number,
  extend: SpriteExtend | null,
  period: number,
  width: number,
  out: number[],
  k: number,
): void {
  const x0 = extend === 'left' ? 0 : Math.max(0, Math.floor(pixelAt(left, k) - 0.5) - 1),
    x1 = extend === 'right' ? width - 1 : Math.min(width - 1, Math.ceil(pixelAt(left + scaleX * frame.width, k)) + 1);
  if (x0 > x1) return;
  if (extend === null) {
    const pattern = frame.pattern;
    for (let r = pattern.firstRun(row), last = pattern.firstRun(row + 1); r < last; r++) {
      const from = pixelFrom(pattern.runStart(r), left, scaleX, k, x0, x1 + 1),
        to = pixelFrom(pattern.runEnd(r), left, scaleX, k, from, x1 + 1);
      if (from < to) out.push(from, to);
    }
    return;
  }
  // Repeating sideways: pixel by pixel, a run of pixels meeting one texel reading it once.
  const base = row * frame.width;
  let start = -1,
    read = NaN,
    opaque = false;
  for (let x = x0; x <= x1; x++) {
    const texel = Math.floor((pixelCentre(x, k) - left) / scaleX);
    if (texel !== read) {
      read = texel;
      opaque = false;
      // The repetitions `k` periods along the way it repeats (k ≥ 0 right, k ≤ 0 left) whose frame holds the texel.
      const wrapped = texel - Math.floor(texel / period) * period;
      let column = extend === 'right' ? wrapped : Math.max(texel, wrapped);
      for (; !opaque && column < frame.width && (extend === 'left' || column <= texel); column += period)
        opaque = frame.pattern.indexAt(base + column) !== 0;
    }
    if (opaque) {
      if (start < 0) start = x;
    } else if (start >= 0) {
      out.push(start, x);
      start = -1;
    }
  }
  if (start >= 0) out.push(start, x1 + 1);
}

/**
 * Paint the pictures `pictures` lying on `line` into its display row of `target` at fineness `k`, far base points to
 * near, each pixel the texel its logical centre meets, at half brightness within `shade` (ascending `[start, end)`
 * pairs, the row's shadows). Returns the pixels written.
 */
export function paintGroundPictures(
  target: SoftwareSurface,
  line: GroundLine,
  pictures: readonly GroundFrame[],
  shade: readonly number[],
  k: number,
): number {
  let written = 0;
  const width = target.width,
    offset = line.y * width,
    pixels = target.pixels;
  for (let i = 0; i < pictures.length; i++) {
    const picture = pictures[i]!;
    if (!meet(picture, line)) continue;
    const { frame, flip, extend, period } = picture;
    const palette = picture.palette!,
      { row, left, scaleX } = across,
      pattern = frame.pattern,
      base = row * frame.width;
    let band = 0;
    // A pixel's color, darkened within the shade; pixels come left to right.
    const put = (x: number, color: number) => {
      while (band < shade.length && shade[band + 1]! <= x) band += 2;
      pixels[offset + x] = band < shade.length && shade[band]! <= x ? halveRgb555(color) : color;
      written++;
    };
    const x0 = extend === 'left' ? 0 : Math.max(0, Math.floor(pixelAt(left, k) - 0.5) - 1),
      x1 = extend === 'right' ? width - 1 : Math.min(width - 1, Math.ceil(pixelAt(left + scaleX * frame.width, k)) + 1);
    if (extend) {
      for (let x = x0; x <= x1; x++) {
        let u = (pixelCentre(x, k) - left) / scaleX;
        if ((extend === 'right' && u >= period) || (extend === 'left' && u < 0)) u -= Math.floor(u / period) * period;
        const column = Math.floor(u);
        if (column < 0 || column >= frame.width) continue;
        const index = pattern.indexAt(base + (flip ? frame.width - 1 - column : column));
        if (index !== 0) put(x, palette[index]!);
      }
      continue;
    }
    for (let r = pattern.firstRun(row), last = pattern.firstRun(row + 1); r < last; r++) {
      // The run's columns as drawn: a flipped frame's mirrored.
      const first = flip ? frame.width - pattern.runEnd(r) : pattern.runStart(r),
        after = flip ? frame.width - pattern.runStart(r) : pattern.runEnd(r);
      const from = pixelFrom(first, left, scaleX, k, x0, x1 + 1),
        to = pixelFrom(after, left, scaleX, k, from, x1 + 1);
      for (let x = from; x < to; x++) {
        const column = Math.floor((pixelCentre(x, k) - left) / scaleX);
        put(x, palette[pattern.indexAt(base + (flip ? frame.width - 1 - column : column))]!);
      }
    }
  }
  return written;
}
