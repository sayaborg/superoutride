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
import { pictureCameraDistance, pictureDepthAt, pictureRowsAt, pictureTexelAcross } from '../image/picture-camera.js';
import { BODY_SHADOW_TEXELS_PER_METER } from '../image/body-shadow.js';
import type { SoftwareSurface } from './software-surface.js';
import { pixelAt, pixelCentre, pixelFrom } from './display-scale.js';
import type { SpriteShadowPlace } from './course-sprite.js';

export { GROUND_ROW_METERS_PER_TEXEL } from '../image/sprite.js';

/**
 * A frame lying on the road of a ruler (Pictures on the road); rows `[rowFrom, rowTo)` of it lie, its texel (u, v)
 * counted from its top-left corner and its base point (u₀ + 0.5, v₀ + 0.5) at station `s` and lateral `l`.
 *
 * A frame the picture camera drew (`distance` > 0) lies where that camera saw it, the camera of its size `k` (`40 / 2^k`
 * texels per metre) `distance` = `6·2^k` m behind and `H` = 2 m above its base point, focal length `f` = 240 px: its
 * texel row `v` lies at depth `z(v) = f·H / (q + v − v₀ − 0.5)` from that camera, `q = f·H / distance`, station
 * `s + z(v) − distance`, a texel `z(v) / f` m across; rows at or above the camera's horizon do not lie.
 *
 * A shadow the game casts (`SpriteFrame.cast`, `distance` 0) lies on the road's own grid: its texel row `v` at station
 * `sTop − v × along`, a texel `1 / texelsPerMeter` across, `lLeft` its left edge.
 *
 * A shadow in its own frame (`world`) lies on the ground in the world's plan, its base point at (`x`, `z`) and its rows
 * from its front, `(forwardX, forwardZ)`, to its rear: a ground point `a` m forward of its base point and `b` m right
 * meets its texel `(u₀ + 0.5 + b × texelsPerMeter, v₀ + 0.5 − a / along)`.
 *
 * A picture's (`palette`) is drawn in its colors, a shadow's (`palette` null) darkens what lies beneath it. It repeats
 * sideways every `period` texels the way `extend` names, its columns mirrored when `flip`.
 */
export interface GroundFrame {
  frame: SpriteFrame;
  palette: readonly number[] | null;
  flip: boolean;
  extend: SpriteExtend | null;
  period: number;
  /** The picture camera's distance behind the base point, 0 for a frame on the road's grid. */
  distance: number;
  /** A shadow in its own frame in the world: its base point there and its front's direction. */
  world: boolean;
  x: number;
  z: number;
  forwardX: number;
  forwardZ: number;
  /** The base point across and down, `u₀ + 0.5` and `v₀ + 0.5`, and its lateral. */
  u: number;
  v: number;
  l: number;
  /** On the road's grid: its texels per metre across, metres per texel row along, top edge's station, left edge. */
  texelsPerMeter: number;
  along: number;
  sTop: number;
  lLeft: number;
  rowFrom: number;
  rowTo: number;
  /** The stations its lying rows span, `[sNear, sFar]`. */
  sNear: number;
  sFar: number;
  /** Its base point's station: frames lying on one ground row draw from far base points to near. */
  s: number;
}

/** A ground frame to fill, reused frame to frame. */
const createGroundFrame = (): GroundFrame => ({
  frame: null!,
  palette: null,
  flip: false,
  extend: null,
  period: 0,
  distance: 0,
  world: false,
  x: 0,
  z: 0,
  forwardX: 0,
  forwardZ: 0,
  u: 0,
  v: 0,
  l: 0,
  texelsPerMeter: 0,
  along: 0,
  sTop: 0,
  lLeft: 0,
  rowFrom: 0,
  rowTo: 0,
  sNear: 0,
  sFar: 0,
  s: 0,
});

/**
 * A picture at station `sRender`; on the road, with its lateral `l` there, it lays its rows below its base point on it.
 * Its shadow, if it casts one, lies at its shadow place.
 */
interface GroundPlaced {
  readonly sRender: number;
  /** Its base point in the world's plan. */
  readonly x: number;
  readonly z: number;
  readonly l?: number;
  readonly asset: SpriteAsset;
  readonly shadow: SpriteShadowPlace | null;
}

/**
 * Fill `out` with `frame`, of size `level`, its base point (u₀, v₀) at station `s` and lateral `l`, its rows
 * `[rowFrom, rowTo)` lying; false when none of them can lie.
 */
function fill(
  out: GroundFrame,
  frame: SpriteFrame,
  level: number,
  palette: readonly number[] | null,
  asset: SpriteAsset,
  s: number,
  l: number,
  u0: number,
  v0: number,
  rowFrom: number,
  rowTo: number,
): boolean {
  const u = u0 + 0.5,
    v = v0 + 0.5;
  out.frame = frame;
  out.palette = palette;
  out.flip = palette !== null && asset.flip === true;
  out.extend = asset.extend ?? null;
  out.period = asset.levels[level]!.width;
  out.u = u;
  out.v = v;
  out.l = l;
  out.rowFrom = rowFrom;
  out.rowTo = rowTo;
  out.s = s;
  out.world = false;
  if (frame.cast) {
    // The road's grid, coarser by 2^k at size k.
    const along = GROUND_ROW_METERS_PER_TEXEL * 2 ** level;
    out.distance = 0;
    out.texelsPerMeter = SPRITE_SOURCE_TEXELS_PER_METER / 2 ** level;
    out.along = along;
    out.sTop = s + v * along;
    out.lLeft = l - u / out.texelsPerMeter;
    out.sFar = out.sTop - rowFrom * along;
    out.sNear = out.sTop - rowTo * along;
    return rowFrom < rowTo;
  }
  // The picture camera's distance, and the stations where it saw the frame's row edges.
  const distance = pictureCameraDistance(level);
  out.distance = distance;
  out.sFar = s + pictureDepthAt(rowFrom - v, distance) - distance;
  out.sNear = s + pictureDepthAt(rowTo - v, distance) - distance;
  return rowFrom < rowTo && out.sNear < Infinity;
}

/**
 * The frames `sprite` lays on the road, pushed to `pictures` and `shadows` from `pool`, `used` of it taken already;
 * returns how many are taken. A picture on the road lays its rows below its base point, every row of an image that all
 * lies, at its full size, where the picture camera saw them (`GroundFrame`). Every picture that casts a shadow lays it
 * at its shadow place (`SpriteShadowPlace`), a grid of metres on the ground in the frame it lies in: a vehicle's body
 * shadow (`bodyShadow`) in its body's frame, any other shadow its size `shadowLevel`'s (`castBoardShadow`) in its
 * place's frame, the camera's for a picture with a `yaw`, else the road's section, there moved by the light, its base
 * point at `s₀ + raise·B` and `l₀ + raise·A`, `A` and `B` the light's shift across and along the road
 * (`BOARD_SHADOW_SHIFT`); a sunk picture's shadow only its rows cast from above the ground. On a `reversed` ruler the
 * shift is `−A` and `−B`, the road's light read the other way, and a course picture's shadow is its own turned half
 * round (`turned`).
 */
export function layOnGround(
  sprite: GroundPlaced,
  pictures: GroundFrame[],
  shadows: GroundFrame[],
  pool: GroundFrame[],
  used: number,
  shadowLevel = 0,
  reversed = false,
): number {
  const { asset, sRender: s, l } = sprite;
  if (l !== undefined) {
    const level = asset.levels[0]!;
    const from = spriteLyingFrom(asset);
    const out = (pool[used] ??= createGroundFrame());
    if (
      fill(
        out,
        level,
        0,
        level.paletteRgb555,
        asset,
        s,
        l,
        frameAnchorX(level, asset.flip),
        level.anchorY,
        from,
        level.height,
      )
    ) {
      pictures.push(out);
      used++;
    }
  }
  const body = asset.bodyShadow;
  const frame = body ?? asset.levels[shadowLevel]!.shadow;
  if (sprite.shadow?.yaw !== undefined && frame) {
    // In its own frame in the world, beneath its base point: no light moves it.
    const level = body ? 0 : shadowLevel,
      out = (pool[used] ??= createGroundFrame());
    fill(
      out,
      frame,
      level,
      null,
      asset,
      sprite.shadow.s,
      sprite.shadow.l,
      frame.anchorX,
      frame.anchorY,
      0,
      frame.height,
    );
    out.world = true;
    out.x = sprite.x;
    out.z = sprite.z;
    out.forwardX = Math.sin(sprite.shadow.yaw);
    out.forwardZ = Math.cos(sprite.shadow.yaw);
    out.texelsPerMeter = body ? BODY_SHADOW_TEXELS_PER_METER : SPRITE_SOURCE_TEXELS_PER_METER / 2 ** level;
    out.along = body ? 1 / BODY_SHADOW_TEXELS_PER_METER : GROUND_ROW_METERS_PER_TEXEL * 2 ** level;
    // It lies on its own road: the ground rows within its reach of its base point's station, the farthest of its
    // corners from its base point, and on each, its pixels are found in the world.
    const across = Math.max(out.u, frame.width - out.u) / out.texelsPerMeter,
      along = Math.max(out.v, frame.height - out.v) * out.along,
      reach = Math.hypot(across, along);
    out.sNear = sprite.shadow.s - reach;
    out.sFar = sprite.shadow.s + reach;
    shadows.push(out);
    return used + 1;
  }
  if (sprite.shadow && frame) {
    // The light is the road's: a ruler reading the road the other way reads its shift the other way too.
    const raise = sprite.shadow.raise ?? 0,
      light = reversed ? -raise : raise,
      across = light * BOARD_SHADOW_SHIFT.across,
      along = light * BOARD_SHADOW_SHIFT.along,
      row = GROUND_ROW_METERS_PER_TEXEL * 2 ** shadowLevel;
    // A sunk picture's frame rows over the last `|along|` metres of road toward its base point are cast from below the
    // ground: none is drawn. They are the frame's bottom rows, or its top rows once turned on the reversed ruler.
    const kept = raise < 0 ? Math.max(0, Math.ceil(frame.height - Math.abs(along) / row - 1e-9)) : frame.height;
    const out = (pool[used] ??= createGroundFrame());
    if (
      fill(
        out,
        frame,
        shadowLevel,
        null,
        asset,
        sprite.shadow.s + along,
        sprite.shadow.l + across,
        frame.anchorX,
        frame.anchorY,
        reversed ? frame.height - kept : 0,
        reversed ? frame.height : kept,
      )
    ) {
      shadows.push(out);
      used++;
    }
  }
  return used;
}

/** A ground row: its route station, display row and its ground's two points one metre each side of its centre line. */
interface GroundLine {
  readonly s: number;
  readonly y: number;
  readonly xGroundL: number;
  readonly xGroundR: number;
  /** Its ground's point at lateral 0 in the world's plan, and the world's step one lateral to the right. */
  readonly worldX: number;
  readonly worldZ: number;
  readonly acrossX: number;
  readonly acrossZ: number;
}

/** One ground frame's texel row on one ground row: where its texel grid starts on screen and its pixels per texel. */
const across = { row: 0, left: 0, scaleX: 0 };

/** Where `ground`'s texels meet `line`'s pixels, in `across`; false where none of its lying rows is there. */
function meet(ground: GroundFrame, line: GroundLine): boolean {
  // The row's laterals run linearly from -1 at `xGroundL` to 1 at `xGroundR`.
  const half = (line.xGroundR - line.xGroundL) / 2,
    centre = (line.xGroundL + line.xGroundR) / 2;
  if (ground.distance === 0) {
    const v = (ground.sTop - line.s) / ground.along;
    if (!(v >= ground.rowFrom && v < ground.rowTo)) return false;
    across.row = Math.floor(v);
    across.left = centre + ground.lLeft * half;
    across.scaleX = half / ground.texelsPerMeter;
    return true;
  }
  // The row's depth from the picture camera, and the frame's row that camera saw there.
  const z = line.s - ground.s + ground.distance;
  if (!(z > 0)) return false;
  const v = ground.v + pictureRowsAt(z, ground.distance);
  if (!(v >= ground.rowFrom && v < ground.rowTo)) return false;
  const metres = pictureTexelAcross(z);
  across.row = Math.floor(v);
  across.left = centre + (ground.l - ground.u * metres) * half;
  across.scaleX = half * metres;
  return true;
}

/**
 * The display pixels of `line` that the shadows `shadows` lying on the road darken at fineness `k`, written to `out` as
 * ascending, disjoint `[start, end)` pixel pairs within `[0, width)`: a pixel is darkened when the texel its logical
 * centre meets is opaque, a texel's edge belonging to the greater texel. Overlapping shadows darken once.
 */
export function groundShadowSpans(
  line: GroundLine,
  shadows: readonly GroundFrame[],
  width: number,
  out: number[],
  k: number,
): number[] {
  out.length = 0;
  for (let i = 0; i < shadows.length; i++) {
    const shadow = shadows[i]!;
    if (shadow.world) {
      worldRowSpans(shadow, line, width, out, k);
      continue;
    }
    if (!meet(shadow, line)) continue;
    frameRowSpans(shadow.frame, across.row, across.left, across.scaleX, shadow.extend, shadow.period, width, out, k);
  }
  return mergeSpans(out);
}

/**
 * The pixels of `line` at fineness `k` whose logical centres meet an opaque texel of `shadow`, a shadow in its own frame
 * in the world, appended to `out` as `[start, end)` pairs within `[0, width)`. The row's ground point at lateral `l` lies
 * at `world + l × across`, its laterals affine across the row, so a pixel's texel column and row are each affine in
 * its logical centre: the pixels within the frame are found from them, and each reads its own texel.
 */
function worldRowSpans(shadow: GroundFrame, line: GroundLine, width: number, out: number[], k: number): void {
  const { frame, forwardX: fx, forwardZ: fz, texelsPerMeter, along } = shadow;
  // The lateral at logical x, `(2x − (xL + xR)) / (xR − xL)`: its value at 0 and step per logical pixel.
  const over = line.xGroundR - line.xGroundL,
    l0 = -(line.xGroundL + line.xGroundR) / over,
    dl = 2 / over;
  // Forward and right of the base point at lateral l, `a = a0 + l·da`, `b = b0 + l·db`: right is (fz, −fx).
  const dx = line.worldX - shadow.x,
    dz = line.worldZ - shadow.z;
  const a0 = dx * fx + dz * fz,
    da = line.acrossX * fx + line.acrossZ * fz,
    b0 = dx * fz - dz * fx,
    db = line.acrossX * fz - line.acrossZ * fx;
  // Texel column and row at logical x: `c = c0 + c1·x`, `r = r0 + r1·x`.
  const g = grid;
  g.c0 = shadow.u + (b0 + l0 * db) * texelsPerMeter;
  g.c1 = dl * db * texelsPerMeter;
  g.r0 = shadow.v - (a0 + l0 * da) / along;
  g.r1 = (-dl * da) / along;
  g.width = frame.width;
  g.height = frame.height;
  g.k = k;
  // The logical span within the frame: the column and the row each within [0, size).
  g.from = 0;
  g.to = width / k;
  within(g.c0, g.c1, frame.width);
  within(g.r0, g.r1, frame.height);
  if (!(g.to > g.from)) return;
  const x0 = Math.max(0, Math.ceil(pixelAt(g.from, k) - 0.5) - 1),
    x1 = Math.min(width, Math.ceil(pixelAt(g.to, k) - 0.5) + 1);
  const pattern = frame.pattern;
  let start = -1;
  for (let x = x0; x < x1;) {
    // The run of pixels meeting the texel `x` meets, read once: up to the first pixel where its column or row changes,
    // found where they cross their edges and settled by each pixel's own texel.
    const texel = texelAt(x);
    const centre = pixelCentre(x, k),
      column = Math.floor(g.c0 + g.c1 * centre),
      row = Math.floor(g.r0 + g.r1 * centre);
    let next = Math.min(
      toward(g.c1 > 0 ? column + 1 : column, g.c0, g.c1, x, x1),
      toward(g.r1 > 0 ? row + 1 : row, g.r0, g.r1, x, x1),
    );
    while (next > x + 1 && texelAt(next - 1) !== texel) next--;
    while (next < x1 && texelAt(next) === texel) next++;
    if (texel >= 0 && pattern.indexAt(texel) !== 0) {
      if (start < 0) start = x;
    } else if (start >= 0) {
      out.push(start, x);
      start = -1;
    }
    x = next;
  }
  if (start >= 0) out.push(start, x1);
}

/** A row's affine reading of a shadow in the world (`worldRowSpans`), reused. */
const grid = { c0: 0, c1: 0, r0: 0, r1: 0, width: 0, height: 0, k: 1, from: 0, to: 0 };

/** Narrow `grid`'s logical span to where `v0 + v1 · x` lies within `[0, size)`. */
function within(v0: number, v1: number, size: number): void {
  if (v1 === 0) {
    if (!(v0 >= 0 && v0 < size)) grid.to = grid.from;
    return;
  }
  const p = -v0 / v1,
    q = (size - v0) / v1;
  grid.from = Math.max(grid.from, Math.min(p, q));
  grid.to = Math.min(grid.to, Math.max(p, q));
}

/** The texel display pixel `x` meets on `grid`, `column + row × width`, its centre's; -1 outside the frame. */
function texelAt(x: number): number {
  const centre = pixelCentre(x, grid.k);
  const column = Math.floor(grid.c0 + grid.c1 * centre),
    row = Math.floor(grid.r0 + grid.r1 * centre);
  return column >= 0 && column < grid.width && row >= 0 && row < grid.height ? row * grid.width + column : -1;
}

/** The display pixel near where `v0 + v1 · x` reaches `edge`, after `x` and up to `end`. */
function toward(edge: number, v0: number, v1: number, x: number, end: number): number {
  return v1 === 0 ? end : Math.min(end, Math.max(x + 1, Math.ceil(pixelAt((edge - v0) / v1, grid.k) - 0.5)));
}

/** Sort `[start, end)` pairs by start and join the ones that overlap or touch, in place. */
function mergeSpans(spans: number[]): number[] {
  for (let i = 2; i < spans.length; i += 2) {
    const start = spans[i]!,
      end = spans[i + 1]!;
    let j = i;
    for (; j > 0 && spans[j - 2]! > start; j -= 2) {
      spans[j] = spans[j - 2]!;
      spans[j + 1] = spans[j - 1]!;
    }
    spans[j] = start;
    spans[j + 1] = end;
  }
  let count = 0;
  for (let i = 0; i < spans.length; i += 2) {
    if (count > 0 && spans[i]! <= spans[count - 1]!) spans[count - 1] = Math.max(spans[count - 1]!, spans[i + 1]!);
    else {
      spans[count++] = spans[i]!;
      spans[count++] = spans[i + 1]!;
    }
  }
  spans.length = count;
  return spans;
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
