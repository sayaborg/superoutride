import { BOARD_SHADOW_SHIFT } from '../image/board-shadow.js';
import { halveRgb555 } from '../image/rgb555.js';
import {
  extendedColumn,
  GROUND_ROW_METERS_PER_TEXEL,
  spriteLyingFrom,
  SPRITE_SOURCE_TEXELS_PER_METER,
  type SpriteAsset,
  type SpriteExtend,
  type SpriteFrame,
} from '../image/sprite.js';
import {
  PICTURE_CAMERA,
  pictureCameraDistance,
  pictureDepthAt,
  pictureRowsAt,
  pictureTexelAcross,
} from '../image/picture-camera.js';
import type { SoftwareSurface } from './software-surface.js';
import { pixelAt, pixelCentre, pixelFrom } from './display-scale.js';
import type { SpriteShadowPlace } from './course-sprite.js';
import { pseudoDepth, pseudoProject, type PseudoCamera } from './projection.js';
import { levelScale } from './sprite.js';

export { GROUND_ROW_METERS_PER_TEXEL } from '../image/sprite.js';

/** What every frame lying on the road of a ruler (Pictures on the road) has, whatever its coordinates. */
interface LyingFrame {
  readonly frame: SpriteFrame;
  /** How it continues sideways, as its picture does. */
  readonly extend: SpriteExtend | null;
  /** The stations it lies on, `[sNear, sFar]`. */
  readonly sNear: number;
  readonly sFar: number;
}

/**
 * A picture's lying rows, from `rowFrom` down, where the picture camera saw them: the camera of a course image's one
 * size, `PICTURE_CAMERA`, `D` behind and `H` above the base point, which is (u, v) counted from the frame's top-left
 * corner, at station `s` and lateral `l`. Texel row `v'` lies at depth `z = f·H / (f·H / D + v' − v)` from that camera,
 * station `s + z − D`, a texel `z / f` m across; rows at or above the camera's horizon do not lie. It is drawn in its
 * colors.
 */
export interface LyingPicture extends LyingFrame {
  readonly kind: 'picture';
  readonly palette: readonly number[];
  /** Its picture's place among the Route's pictures: pictures lying on one ground row draw by it (`lyingOrder`). */
  readonly placement: number;
  readonly s: number;
  readonly l: number;
  readonly u: number;
  readonly v: number;
  readonly rowFrom: number;
}

/**
 * A shadow the game cast (`SpriteFrame.cast`), on the road's own grid: its texel row `v` at station `sTop − v × along`,
 * a texel `1 / texelsPerMeter` across from its left edge `lLeft`; its rows `[rowFrom, rowTo)` lie.
 */
interface CastShadow extends LyingFrame {
  readonly kind: 'cast';
  readonly pictureWidth: number;
  readonly texelsPerMeter: number;
  readonly along: number;
  readonly sTop: number;
  readonly lLeft: number;
  readonly rowFrom: number;
  readonly rowTo: number;
}

/**
 * A shadow drawn with its picture, on the screen as its picture stands: its frame's left and top edges and a texel's
 * pixels across and down. It darkens only the ground rows of its own road within its reach.
 */
interface DrawnShadow extends LyingFrame {
  readonly kind: 'drawn';
  readonly pictureWidth: number;
  readonly left: number;
  readonly top: number;
  readonly scaleX: number;
  readonly scaleY: number;
}

/** A shadow on the ground, darkening what lies beneath it. */
export type GroundShadow = CastShadow | DrawnShadow;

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
  /** A course picture's place among the Route's pictures; a picture of none lies first. */
  readonly placement?: number;
  readonly asset: SpriteAsset;
  readonly shadow: SpriteShadowPlace | null;
}

/** The rows the picture `asset` lays on the road at station `s` and lateral `l`; null where none of them can lie. */
function lyingPicture(asset: SpriteAsset, s: number, l: number, placement: number): LyingPicture | null {
  const frame = asset.levels[0]!,
    rowFrom = spriteLyingFrom(asset),
    v = frame.anchorY + 0.5,
    { distance } = PICTURE_CAMERA;
  const sNear = s + pictureDepthAt(frame.height - v, distance) - distance;
  if (!(rowFrom < frame.height && sNear < Infinity)) return null;
  return {
    kind: 'picture',
    frame,
    extend: asset.extend ?? null,
    sNear,
    sFar: s + pictureDepthAt(rowFrom - v, distance) - distance,
    palette: frame.paletteRgb555,
    placement,
    s,
    l,
    u: frame.anchorX + 0.5,
    v,
    rowFrom,
  };
}

/**
 * The shadow `frame` the game cast from size `level` of `asset` at `place`, moved by the road's light, its base point at
 * `s₀ + raise·B` and `l₀ + raise·A`, `A` and `B` the light's shift across and along the road (`BOARD_SHADOW_SHIFT`); a
 * sunk picture's only its rows cast from above the ground, null where it has none. On a `reversed` ruler the shift is
 * `−A` and `−B`, the road's light read the other way, and a course picture's shadow is its own turned half round
 * (`turned`).
 */
function castShadow(
  asset: SpriteAsset,
  frame: SpriteFrame,
  level: number,
  place: SpriteShadowPlace,
  reversed: boolean,
): CastShadow | null {
  // The road's grid, coarser by 2^k at size k.
  const along = GROUND_ROW_METERS_PER_TEXEL * 2 ** level,
    texelsPerMeter = SPRITE_SOURCE_TEXELS_PER_METER / 2 ** level;
  const { raise } = place,
    light = reversed ? -raise : raise,
    shift = light * BOARD_SHADOW_SHIFT.along;
  // A sunk picture's frame rows over the last `|shift|` metres of road toward its base point are cast from below the
  // ground: none is drawn. They are the frame's bottom rows, or its top rows once turned on the reversed ruler.
  const kept = raise < 0 ? Math.max(0, Math.ceil(frame.height - Math.abs(shift) / along - 1e-9)) : frame.height;
  if (kept === 0) return null;
  const rowFrom = reversed ? frame.height - kept : 0,
    rowTo = reversed ? frame.height : kept,
    sTop = place.s + shift + (frame.anchorY + 0.5) * along;
  return {
    kind: 'cast',
    frame,
    extend: asset.extend ?? null,
    pictureWidth: asset.levels[level]!.width,
    sNear: sTop - rowTo * along,
    sFar: sTop - rowFrom * along,
    texelsPerMeter,
    along,
    sTop,
    lLeft: place.l + light * BOARD_SHADOW_SHIFT.across - (frame.anchorX + 0.5) / texelsPerMeter,
    rowFrom,
    rowTo,
  };
}

/**
 * The shadow `frame` drawn with size `level` of the picture `sprite` stands as, seen by `camera`: at its picture's size
 * and scale, its height drawn at `heightRatio`, its base point where the ground beneath the picture's, `raise` below it,
 * is seen; null behind the camera. It darkens the ground rows within its reach of its base point's station: the farthest
 * ground the picture camera drew it on, its rows' along and its widest row's across.
 */
function drawnShadow(
  sprite: GroundPlaced,
  frame: SpriteFrame,
  level: number,
  place: SpriteShadowPlace,
  camera: PseudoCamera,
  heightRatio: number,
): DrawnShadow | null {
  if (!(pseudoDepth(place.s, camera.s) > 0)) return null;
  const { asset } = sprite,
    u = frame.anchorX + 0.5,
    v = frame.anchorY + 0.5;
  const at = pseudoProject({ x: sprite.x, y: sprite.y - place.raise, z: sprite.z, s: place.s }, camera);
  const scaleX = levelScale(at.scale, level),
    scaleY = scaleX * heightRatio;
  const distance = pictureCameraDistance(level),
    far = pictureDepthAt(-v, distance),
    near = pictureDepthAt(frame.height - v, distance);
  const across = Math.max(u, frame.width - u) * pictureTexelAcross(far),
    reach = Math.hypot(Math.max(far - distance, distance - near), across);
  return {
    kind: 'drawn',
    frame,
    extend: asset.extend ?? null,
    pictureWidth: asset.levels[level]!.width,
    sNear: place.s - reach,
    sFar: place.s + reach,
    left: at.x - u * scaleX,
    top: at.y - v * scaleY,
    scaleX,
    scaleY,
  };
}

/**
 * Lay what `sprite` lays on the road into `pictures` and `shadows`. A picture on the road lays its rows below its base
 * point, every row of an image that all lies, at its full size. Every picture that casts a shadow lays its size
 * `shadowLevel`'s at its shadow place (`SpriteShadowPlace`), the way its shadow was made
 * ([Shadows](../../docs/architecture.md#shadows)): cast by the game on the road's grid, read on a `reversed` ruler or its
 * own, or drawn with its picture, as that stands seen by `camera`, its height drawn at `heightRatio`.
 */
export function layOnGround(
  sprite: GroundPlaced,
  pictures: LyingPicture[],
  shadows: GroundShadow[],
  camera: PseudoCamera,
  heightRatio: number,
  shadowLevel = 0,
  reversed = false,
): void {
  const { asset, sRender, l, shadow: place } = sprite;
  const picture = l === undefined ? null : lyingPicture(asset, sRender, l, sprite.placement ?? 0);
  if (picture) pictures.push(picture);
  const frame = asset.levels[shadowLevel]!.shadow;
  if (!place || !frame) return;
  const shadow = frame.cast
    ? castShadow(asset, frame, shadowLevel, place, reversed)
    : drawnShadow(sprite, frame, shadowLevel, place, camera, heightRatio);
  if (shadow) shadows.push(shadow);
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
function meet(ground: LyingPicture | GroundShadow, line: GroundLine, k: number): boolean {
  if (ground.kind === 'drawn') {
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
  if (ground.kind === 'cast') {
    const v = (ground.sTop - line.s) / ground.along;
    if (!(v >= ground.rowFrom && v < ground.rowTo)) return false;
    across.row = Math.floor(v);
    across.left = centre + ground.lLeft * half;
    across.scaleX = half / ground.texelsPerMeter;
    return true;
  }
  // The row's depth from the picture camera, and the frame's row that camera saw there.
  const { distance } = PICTURE_CAMERA,
    z = line.s - ground.s + distance;
  if (!(z > 0)) return false;
  const v = ground.v + pictureRowsAt(z, distance);
  if (!(v >= ground.rowFrom && v < ground.frame.height)) return false;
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
  shadows: readonly GroundShadow[],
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
 * Paint the pictures `pictures` lying on `line` into its display row of `target` at fineness `k`, in their order
 * (`lyingOrder`), each pixel the texel its logical centre meets, at half brightness within `shade` (ascending `[start, end)`
 * pairs, the row's shadows). Returns the pixels written.
 */
export function paintGroundPictures(
  target: SoftwareSurface,
  line: GroundLine,
  pictures: readonly LyingPicture[],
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
    const { frame, extend } = picture;
    const palette = picture.palette,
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
        const index = pattern.indexAt(base + column);
        if (index !== 0) put(x, palette[index]!);
      }
      continue;
    }
    for (let r = pattern.firstRun(row), last = pattern.firstRun(row + 1); r < last; r++) {
      const from = pixelFrom(pattern.runStart(r), left, scaleX, k, x0, x1 + 1),
        to = pixelFrom(pattern.runEnd(r), left, scaleX, k, from, x1 + 1);
      for (let x = from; x < to; x++) {
        const column = Math.floor((pixelCentre(x, k) - left) / scaleX);
        put(x, palette[pattern.indexAt(base + column)]!);
      }
    }
  }
  return written;
}
