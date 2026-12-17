import type { SpriteAsset, SpriteExtend, SpriteFrame } from '../image/sprite.js';
import { BOARD_SHADOW_SHIFT } from '../image/board-shadow.js';
import { levelScale, spriteSizeAt } from './sprite.js';
import { pixelAt, pixelCentre, pixelFrom } from './display-scale.js';

/**
 * Where a picture lying on the ground lies in one frame: its anchor's depth and display row, and the depths of the ground
 * it lies on, `[dNear, dFar]`: the terrain rows facing the camera on from its anchor, nearer to the first facing away
 * and farther to the first facing away (a crest). Its rows on and above its anchor's screen row lie on the farther of
 * that ground, those below on the nearer; a row with no such ground is not drawn.
 */
export interface GroundPlace {
  d: number;
  row: number;
  dNear: number;
  dFar: number;
}

/** A terrain row as a ground picture reads it: its display row, depth and whether it faces away from the camera. */
interface GroundRow {
  readonly y: number;
  readonly d: number;
  readonly away: boolean;
}

/**
 * The ground a picture anchored at depth `d` on screen row `y` lies on (`GroundPlace`), among `terrain`'s rows far to
 * near.
 */
export function placeOnGround(
  terrain: readonly GroundRow[],
  d: number,
  y: number,
  out: GroundPlace,
  k = 1,
): GroundPlace {
  out.d = out.dNear = out.dFar = d;
  out.row = Math.floor(pixelAt(y, k));
  // The first row nearer than the anchor, by halving: the rows' depths fall from far to near.
  let [lo, hi] = [0, terrain.length];
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (terrain[mid]!.d < d) hi = mid;
    else lo = mid + 1;
  }
  for (let i = lo - 1; i >= 0 && !terrain[i]!.away; i--) out.dFar = terrain[i]!.d;
  for (let i = lo; i < terrain.length && !terrain[i]!.away; i++) out.dNear = terrain[i]!.d;
  return out;
}

/** Whether a ground picture placed at `place` lies on the terrain row at display row `y` and depth `d`. */
export function liesOn(place: GroundPlace, y: number, d: number): boolean {
  if (d > place.dFar || d < place.dNear) return false;
  return y <= place.row ? d >= place.d : d <= place.d;
}

/**
 * A shadow placed in one frame: its level's frame, where its texel grid starts on screen and its screen pixels per
 * texel down and across, the rows of it drawn, the way its picture repeats sideways and every how many texels, and the
 * ground it lies on.
 */
export interface PlacedShadow extends GroundPlace {
  frame: SpriteFrame;
  left: number;
  top: number;
  scale: number;
  scaleX: number;
  /** The frame's rows from its top drawn: all but those a picture sunk into the ground casts below it. */
  rows: number;
  /** The way its picture repeats sideways, its shadow with it, every `period` texels; null for none. */
  extend: SpriteExtend | null;
  period: number;
  /** Its picture's shear (`VisibleCourseSprite.shear`), about the screen row of the ground beneath its base point. */
  shear: number;
  anchorY: number;
}

/** A placed shadow to fill (`placeShadow`), reused frame to frame. */
export const createPlacedShadow = (): PlacedShadow => ({
  frame: null!,
  left: 0,
  top: 0,
  scale: 0,
  scaleX: 0,
  rows: 0,
  extend: null,
  period: 0,
  shear: 0,
  anchorY: 0,
  d: 0,
  row: 0,
  dNear: 0,
  dFar: 0,
});

/**
 * Place the shadow of `asset` with its anchor at (`xAnchor`, `yAnchor`) at depth `d`, drawn at `pixelsPerMeter` and its
 * width at `widthRatio` of that as the picture is, lying on the ground of `terrain` about it; false when the selected
 * level has no shadow. A picture raised `raise` metres above the ground moves its shadow as the light moves a point that
 * high (`BOARD_SHADOW_SHIFT`); one sunk into it moves it back and draws only the rows cast from above the ground. Every
 * row of it lies on the ground, sheared by `shear` about `yAnchor`, the row of the ground beneath the base point, raised
 * or sunk alike.
 */
export function placeShadow(
  asset: SpriteAsset,
  xAnchor: number,
  yAnchor: number,
  pixelsPerMeter: number,
  d: number,
  terrain: readonly GroundRow[],
  out: PlacedShadow,
  widthRatio = 1,
  raise = 0,
  shear = 0,
  k = 1,
): boolean {
  const levelIndex = spriteSizeAt(asset, pixelsPerMeter);
  const level = asset.levels[levelIndex]!;
  const frame = level.shadow;
  if (!frame) return false;
  const scale = levelScale(pixelsPerMeter, levelIndex);
  out.frame = frame;
  out.scale = scale;
  out.scaleX = scale * widthRatio;
  out.left =
    xAnchor + out.scaleX * (raise * BOARD_SHADOW_SHIFT.across * (pixelsPerMeter / scale) - frame.anchorX - 0.5);
  out.top = yAnchor - scale * (frame.anchorY + 0.5) - pixelsPerMeter * raise * BOARD_SHADOW_SHIFT.up;
  out.rows =
    raise < 0
      ? Math.max(0, Math.ceil(frame.height + (raise * BOARD_SHADOW_SHIFT.up * pixelsPerMeter) / scale - 1e-9))
      : frame.height;
  out.extend = asset.extend ?? null;
  out.period = level.width;
  out.shear = shear;
  out.anchorY = yAnchor;
  placeOnGround(terrain, d, yAnchor, out, k);
  return true;
}

/**
 * The display pixels of one ground row that shadows darken at fineness `k`, written to `out` as ascending, disjoint
 * `[start, end)` pixel pairs within `[0, width)`. A shadow lies only on the ground rows it lies on (`liesOn`); there a
 * pixel is darkened when the texel its logical centre meets, `((cx − left − shear × (cy − anchorY)) / scaleX,
 * (cy − top) / scale)`, is opaque, a texel's edge belonging to the greater texel. A shadow whose picture repeats sideways repeats with it to the frame's edge: a pixel
 * is darkened when the texel it meets in any repetition's shadow is, so each repetition's shadow reaches its neighbour's.
 */
export function shadowRowSpans(
  row: GroundRow,
  shadows: readonly PlacedShadow[],
  width: number,
  out: number[],
  k = 1,
): number[] {
  out.length = 0;
  for (let i = 0; i < shadows.length; i++) {
    const shadow = shadows[i]!;
    if (!liesOn(shadow, row.y, row.d)) continue;
    const { frame, top, scale, scaleX, extend, period } = shadow;
    const cy = pixelCentre(row.y, k);
    const texelRow = Math.floor((cy - top) / scale);
    const left = shadow.left + shadow.shear * (cy - shadow.anchorY);
    if (!(texelRow >= 0 && texelRow < shadow.rows)) continue;
    const base = texelRow * frame.width;
    // The pixels whose centres the frame may hold, one more each side, to the frame's edge the way it repeats; each
    // pixel's point decides.
    const x0 = extend === 'left' ? 0 : Math.max(0, Math.floor(pixelAt(left, k) - 0.5) - 1),
      x1 = extend === 'right' ? width - 1 : Math.min(width - 1, Math.ceil(pixelAt(left + scaleX * frame.width, k)) + 1);
    if (extend === null) {
      // The pixels meeting each of the row's opaque runs (`pixelFrom`).
      const pattern = frame.pattern;
      for (let r = pattern.firstRun(texelRow), last = pattern.firstRun(texelRow + 1); r < last; r++) {
        const from = pixelFrom(pattern.runStart(r), left, scaleX, k, x0, x1 + 1),
          to = pixelFrom(pattern.runEnd(r), left, scaleX, k, from, x1 + 1);
        if (from < to) out.push(from, to);
      }
      continue;
    }
    // A shadow repeating sideways: pixel by pixel, a run of pixels meeting one texel reading it once.
    let start = -1,
      read = NaN,
      opaque = false;
    for (let x = x0; x <= x1; x++) {
      const texel = Math.floor((pixelCentre(x, k) - left) / scaleX);
      if (texel !== read) {
        read = texel;
        opaque = false;
        // The repetitions `k` periods along the way it repeats (k ≥ 0 right, k ≤ 0 left) whose shadow holds the texel.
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
