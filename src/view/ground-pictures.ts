import { BOARD_SHADOW_SHIFT } from '../image/board-shadow.js';
import { halveRgb555 } from '../image/rgb555.js';
import {
  extendedColumn,
  flippedExtend,
  frameAnchorX,
  GROUND_ROW_METERS_PER_TEXEL,
  spriteLyingFrom,
  SPRITE_SOURCE_TEXELS_PER_METER,
  type SpriteAsset,
  type SpriteExtend,
  type SpriteFrame,
} from '../image/sprite.js';
import { pictureCameraDistance, pictureDepthAt, pictureRowsAt, pictureTexelAcross } from '../image/picture-camera.js';
import type { SoftwareSurface } from './software-surface.js';
import { pixelAt, pixelCentre, pixelFrom } from './display-scale.js';
import type { SpriteShadowPlace } from './course-sprite.js';
import { pseudoDepth, pseudoProject, type PseudoCamera } from './projection.js';
import { levelScale } from './sprite.js';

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
 * A shadow drawn with its picture (`screen`) lies on the screen as its picture stands: its texel row `v` on the display
 * rows from `top + v × scaleY`, its columns from `left`, `scaleX` a texel; it darkens only the ground rows of its own
 * road within its reach, `[sNear, sFar]`.
 *
 * A picture's (`palette`) is drawn in its colors, a shadow's (`palette` null) darkens what lies beneath it. It continues
 * sideways as its picture, `pictureWidth` texels wide, does as drawn (`extend`, its sides as drawn), its columns mirrored
 * when `flip`.
 */
export interface GroundFrame {
  frame: SpriteFrame;
  palette: readonly number[] | null;
  flip: boolean;
  extend: SpriteExtend | null;
  pictureWidth: number;
  /** The picture camera's distance behind the base point, 0 for a frame on the road's grid. */
  distance: number;
  /** A shadow drawn with its picture: its frame's left and top edges on the screen and a texel's pixels across and down. */
  screen: boolean;
  left: number;
  top: number;
  scaleX: number;
  scaleY: number;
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
  pictureWidth: 0,
  distance: 0,
  screen: false,
  left: 0,
  top: 0,
  scaleX: 0,
  scaleY: 0,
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

/** The ground beneath a picture's base point, projected; reused. */
const beneath = { x: 0, y: 0, scale: 0, depth: 0, cameraRightDistance: 0 };

/**
 * A picture at station `sRender`; on the road, with its lateral `l` there, it lays its rows below its base point on it.
 * Its shadow, if it casts one, lies at its shadow place.
 */
interface GroundPlaced {
  readonly sRender: number;
  /** Its base point in the world. */
  readonly x: number;
  readonly y: number;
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
  out.extend = asset.extend ? (asset.flip ? flippedExtend(asset.extend) : asset.extend) : null;
  out.pictureWidth = asset.levels[level]!.width;
  out.u = u;
  out.v = v;
  out.l = l;
  out.rowFrom = rowFrom;
  out.rowTo = rowTo;
  out.s = s;
  out.screen = false;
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
 * lies, at its full size, where the picture camera saw them (`GroundFrame`). Every picture that casts a shadow lays its
 * size `shadowLevel`'s at its shadow place (`SpriteShadowPlace`), the way its shadow was made
 * ([Shadows](../../docs/architecture.md#shadows)):
 *
 * - A shadow drawn with its picture (a vehicle's, not `cast`), lit from straight above, lies as its picture stands seen
 *   by `camera`: at its picture's size and scale, its height drawn at `heightRatio`, its base point where the ground
 *   beneath its picture's base point, `raise` below it, is seen; it darkens the ground rows of its own road within its
 *   reach of its base point's station.
 * - A shadow the game cast from its picture (`castBoardShadow`) lies on the road's grid, moved by the road's light, its
 *   base point at `s₀ + raise·B` and `l₀ + raise·A`, `A` and `B` the light's shift across and along the road
 *   (`BOARD_SHADOW_SHIFT`); a sunk picture's shadow only its rows cast from above the ground. On a `reversed` ruler the
 *   shift is `−A` and `−B`, the road's light read the other way, and a course picture's shadow is its own turned half
 *   round (`turned`).
 */
export function layOnGround(
  sprite: GroundPlaced,
  pictures: GroundFrame[],
  shadows: GroundFrame[],
  pool: GroundFrame[],
  used: number,
  camera: PseudoCamera,
  heightRatio: number,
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
  const frame = asset.levels[shadowLevel]!.shadow;
  if (sprite.shadow && frame && !frame.cast) {
    // Where its picture stands, a shadow drawn with it, seen beneath its base point: none behind the camera.
    const place = sprite.shadow;
    if (!(pseudoDepth(place.s, camera.s) > 0)) return used;
    const out = (pool[used] ??= createGroundFrame());
    fill(out, frame, shadowLevel, null, asset, place.s, place.l, frame.anchorX, frame.anchorY, 0, frame.height);
    const at = pseudoProject({ x: sprite.x, y: sprite.y - place.raise, z: sprite.z, s: place.s }, camera, beneath);
    out.screen = true;
    out.scaleX = levelScale(at.scale, shadowLevel);
    out.scaleY = out.scaleX * heightRatio;
    out.left = at.x - out.u * out.scaleX;
    out.top = at.y - out.v * out.scaleY;
    // Its reach: the farthest ground the picture camera drew it on from its base point, its rows' along and its widest
    // row's across.
    const across = Math.max(out.u, frame.width - out.u) * pictureTexelAcross(out.sFar - place.s + out.distance),
      reach = Math.hypot(Math.max(out.sFar - place.s, place.s - out.sNear), across);
    out.sNear = place.s - reach;
    out.sFar = place.s + reach;
    shadows.push(out);
    return used + 1;
  }
  if (sprite.shadow && frame) {
    // The light is the road's: a ruler reading the road the other way reads its shift the other way too.
    const raise = sprite.shadow.raise,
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
}

/** One ground frame's texel row on one ground row: where its texel grid starts on screen and its pixels per texel. */
const across = { row: 0, left: 0, scaleX: 0 };

/** Where `ground`'s texels meet `line`'s pixels at fineness `k`, in `across`; false where none of its rows is there. */
function meet(ground: GroundFrame, line: GroundLine, k: number): boolean {
  if (ground.screen) {
    const v = (pixelCentre(line.y, k) - ground.top) / ground.scaleY;
    if (!(v >= 0 && v < ground.frame.height)) return false;
    across.row = Math.floor(v);
    across.left = ground.left;
    across.scaleX = ground.scaleX;
    return true;
  }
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
    if (!meet(shadow, line, k)) continue;
    frameRowSpans(
      shadow.frame,
      across.row,
      across.left,
      across.scaleX,
      shadow.extend,
      shadow.pictureWidth,
      width,
      out,
      k,
    );
  }
  return mergeSpans(out);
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
 * an opaque texel, appended to `out` as `[start, end)` pairs within `[0, width)`. A frame continuing sideways as its
 * picture, `pictureWidth` texels wide and its left column the frame's, does (`extend`, its sides as drawn) reaches the
 * frame's edge: its picture's outermost columns on a side repeat outward, and a pixel meets an opaque texel when the
 * frame's own does or any repetition's of those columns' part of it (on the left the frame's first `left` columns and
 * as many more as it is wider than its picture, on the right its columns from the picture's last `right` on), so a wider
 * frame (a shadow) reaches its neighbour's.
 */
export function frameRowSpans(
  frame: SpriteFrame,
  row: number,
  left: number,
  scaleX: number,
  extend: SpriteExtend | null,
  pictureWidth: number,
  width: number,
  out: number[],
  k: number,
): void {
  const x0 = extend?.left ? 0 : Math.max(0, Math.floor(pixelAt(left, k) - 0.5) - 1),
    x1 = extend?.right ? width - 1 : Math.min(width - 1, Math.ceil(pixelAt(left + scaleX * frame.width, k)) + 1);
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
  // Continuing sideways: pixel by pixel, a run of pixels meeting one texel reading it once.
  const base = row * frame.width,
    spread = frame.width - pictureWidth;
  const opaqueAt = (column: number) =>
    column >= 0 && column < frame.width && frame.pattern.indexAt(base + column) !== 0;
  let start = -1,
    read = NaN,
    opaque = false;
  for (let x = x0; x <= x1; x++) {
    const texel = Math.floor((pixelCentre(x, k) - left) / scaleX);
    if (texel !== read) {
      read = texel;
      opaque = opaqueAt(texel);
      // The repetitions `j` units outward whose part of the frame holds the texel.
      const { left: l, right: r } = extend;
      if (l)
        for (let j = Math.max(1, Math.ceil(-texel / l)), c = texel + j * l; !opaque && c < l + spread; c += l)
          opaque = opaqueAt(c);
      if (r) {
        const from = pictureWidth - r;
        for (
          let j = Math.max(1, Math.ceil((texel - frame.width + 1) / r)), c = texel - j * r;
          !opaque && c >= from;
          c -= r
        )
          opaque = opaqueAt(c);
      }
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
    if (!meet(picture, line, k)) continue;
    const { frame, flip, extend } = picture;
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
    const x0 = extend?.left ? 0 : Math.max(0, Math.floor(pixelAt(left, k) - 0.5) - 1),
      x1 = extend?.right ? width - 1 : Math.min(width - 1, Math.ceil(pixelAt(left + scaleX * frame.width, k)) + 1);
    if (extend) {
      for (let x = x0; x <= x1; x++) {
        const column = extendedColumn(Math.floor((pixelCentre(x, k) - left) / scaleX), frame.width, extend);
        if (column < 0) continue;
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
