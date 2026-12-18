import type { SpriteAsset, SpriteExtend, SpriteFrame } from '../image/sprite.js';
import { BOARD_SHADOW_SHIFT } from '../image/board-shadow.js';
import { levelScale, spriteSizeAt } from './sprite.js';
import { pixelAt, pixelCentre } from './display-scale.js';
import { frameRowSpans, groundShadowSpans, type GroundFrame } from './ground-pictures.js';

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

/**
 * A terrain row as a ground picture reads it: its display row, depth and whether it faces away from the camera, its
 * station and its ground's two points one metre each side of the road's centre line.
 */
interface GroundRow {
  readonly y: number;
  readonly d: number;
  readonly away: boolean;
}
interface GroundLineRow extends GroundRow {
  readonly s: number;
  readonly xGroundL: number;
  readonly xGroundR: number;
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
 * A shadow placed on screen in one frame, a picture's off the road (a vehicle's, a flying object's): its level's frame,
 * where its texel grid starts on screen and its screen pixels per texel down and across, the rows of it drawn, the way
 * its picture repeats sideways and every how many texels, and the ground it lies on.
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
  d: 0,
  row: 0,
  dNear: 0,
  dFar: 0,
});

/**
 * Place the shadow of `asset` with its anchor at (`xAnchor`, `yAnchor`) at depth `d`, drawn at `pixelsPerMeter` and its
 * width at `widthRatio` of that as the picture is, lying on the ground of `terrain` about it; false when the selected
 * level has no shadow. A picture raised `raise` metres above the ground moves its shadow as the light moves a point that
 * high (`BOARD_SHADOW_SHIFT`); one sunk into it moves it back and draws only the rows cast from above the ground.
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
  placeOnGround(terrain, d, yAnchor, out, k);
  return true;
}

/**
 * The display pixels of one ground row that shadows darken at fineness `k`, written to `out` as ascending, disjoint
 * `[start, end)` pixel pairs within `[0, width)`: those of the shadows on the road lying there (`groundShadowSpans`), and
 * of the shadows placed on screen that lie on it (`liesOn`), a pixel darkened when the texel its logical centre meets,
 * `((cx − left) / scaleX, (cy − top) / scale)`, is opaque, a texel's edge belonging to the greater texel. A shadow
 * whose picture repeats sideways repeats with it to the frame's edge, each repetition's shadow reaching its neighbour's.
 */
export function shadowRowSpans(
  row: GroundRow | GroundLineRow,
  shadows: readonly PlacedShadow[],
  width: number,
  out: number[],
  k = 1,
  onRoad: readonly GroundFrame[] = [],
): number[] {
  out.length = 0;
  if (onRoad.length) groundShadowSpans(row as GroundLineRow, onRoad, width, out, k);
  for (let i = 0; i < shadows.length; i++) {
    const shadow = shadows[i]!;
    if (!liesOn(shadow, row.y, row.d)) continue;
    const texelRow = Math.floor((pixelCentre(row.y, k) - shadow.top) / shadow.scale);
    if (!(texelRow >= 0 && texelRow < shadow.rows)) continue;
    frameRowSpans(shadow.frame, texelRow, shadow.left, shadow.scaleX, shadow.extend, shadow.period, width, out, k);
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
