import { linearToRgb555, rgb555LinearChannel } from '../image/image-filter.js';
import { halveRgb555 } from '../image/rgb555.js';
import type { StripGround, StripStationTarget } from '../course/strip-ground.js';
import { pixelCentre } from './display-scale.js';

export interface StripRenderMetrics {
  activeStrips: number;
  outputPixels: number;
}
/**
 * The laterals along a run of pixels, linear in their centres: pixel `i`'s is `(times × pixelCentre(first + i, k) −
 * minus) / over` (`lateralAt`), so it only grows or only shrinks along the run.
 */
export interface PixelLaterals {
  readonly first: number;
  readonly k: number;
  readonly times: number;
  readonly minus: number;
  readonly over: number;
}

/** Pixel `i`'s lateral on `line`. */
export const lateralAt = (line: PixelLaterals, i: number) =>
  (line.times * pixelCentre(line.first + i, line.k) - line.minus) / line.over;

/** The one lateral `l` at every pixel. */
export const pointLaterals = (l: number): PixelLaterals => ({ first: 0, k: 1, times: 0, minus: -l, over: 1 });

export interface StripGroundReader {
  /**
   * Write `count` pixels from `offset`, each the color of the Strip containing its point: route station `s`, `depth`
   * metres ahead of the camera, and pixel `i`'s lateral on `laterals` (`lateralAt`). Its opaque pixels within `shade`,
   * ascending disjoint `[start, end)` pixel pairs counted from `offset`, are written at half brightness; transparent
   * pixels stay unwritten.
   */
  sampleSpan(
    pixels: Uint16Array,
    offset: number,
    count: number,
    s: number,
    laterals: PixelLaterals,
    depth: number,
    stats: StripRenderMetrics,
    shade?: readonly number[],
  ): void;
}

/** A row with no shaded pixels. */
const NO_SHADE: readonly number[] = Object.freeze([]);
/** A Section with no ground beneath its Strips. */
const NO_UNDER: NonNullable<StripFieldSpan['under']> = Object.freeze([]);
/** No color: the span's Strips are transparent. */
const TRANSPARENT = -1;

export function createStripRenderMetrics(): StripRenderMetrics {
  return { activeStrips: 0, outputPixels: 0 };
}

/** A route interval; subtract start to read its Section ground. */
interface StripFieldSpan {
  readonly ground: StripGround;
  /** The ground with its color pairs at their old colors, or null without pairs. */
  readonly from?: StripGround | null;
  /** With far colors, the ground beneath, from 0 and each distance ahead where one begins (`StripDepthGround`). */
  readonly under?: readonly {
    readonly beyond: number;
    readonly color: StripGround;
    readonly colorFrom: StripGround | null;
  }[];
  readonly start: number;
  readonly end: number;
  readonly lateralOrigin: number;
}

const station = (): StripStationTarget => ({
  count: 0,
  active: 0,
  colors: new Int32Array(1),
  edges: new Float64Array(1),
});

/**
 * The span of `station` containing lateral `l`, the last whose left edge is at most `l`, found from span `k` (a
 * neighbouring pixel's): a point on an edge belongs to the span of the greater lateral.
 */
function spanAt(station: StripStationTarget, l: number, k: number): number {
  const edges = station.edges;
  while (k + 1 < station.count && edges[k + 1]! <= l) k++;
  while (k > 0 && edges[k]! > l) k--;
  return k;
}

/**
 * The pixel after `x`'s run in span `k` of `station`, at most `count`, pixel `i` at lateral `lateralAt(line, i) +
 * origin`, which grows along the run when `grows`, else shrinks: the first pixel whose lateral leaves the span, found
 * where the line meets the span's edge and settled by `spanAt`'s comparison.
 */
function spanRunEnd(
  station: StripStationTarget,
  k: number,
  line: PixelLaterals,
  origin: number,
  grows: boolean,
  x: number,
  count: number,
): number {
  // The edge the run leaves the span by: its right one where the laterals grow, else its left one.
  const edge = grows
    ? k + 1 < station.count
      ? station.edges[k + 1]!
      : Infinity
    : k > 0
      ? station.edges[k]!
      : -Infinity;
  if (!Number.isFinite(edge)) return count;
  const stays = (i: number) => {
    const l = lateralAt(line, i) + origin;
    return grows ? l < edge : l >= edge;
  };
  const meets = (((edge - origin) * line.over + line.minus) / line.times) * line.k - 0.5 - line.first;
  let end = Number.isFinite(meets) ? Math.max(x + 1, Math.min(count, Math.ceil(meets))) : count;
  while (end > x + 1 && !stays(end - 1)) end--;
  while (end < count && stays(end)) end++;
  return end;
}

/**
 * The one ground read: every pixel takes the color of the Strip containing its point, the resolved Strips at its station
 * read at its lateral, and nothing is averaged. Within a change of sky, of share `shareAt(s)` at the row's route
 * station, a ground with color pairs mixes its old colors' point and its new colors' in linear light by that share. A
 * Section with far colors draws its ground beneath first, the band its row's depth has reached, then its other Strips over
 * it. A station on a seam belongs to the occurrence after it.
 */
export function createStripGroundSampler(
  intervals: readonly StripFieldSpan[],
  shareAt: (s: number) => number = () => 1,
) {
  const spans = intervals;
  const to = station(),
    from = station(),
    // The last mixed pair, its old and new colors and share, and the color they mix to.
    mixed = [TRANSPARENT, TRANSPARENT, NaN, 0];
  const linear = (color: number, shift: number) => rgb555LinearChannel((color >>> shift) & 31);
  const mix = (old: number, color: number, p: number) => {
    if (old === TRANSPARENT || old === color) return color;
    if (color === TRANSPARENT) return old;
    if (old !== mixed[0] || color !== mixed[1] || p !== mixed[2]) {
      const channel = (shift: number) => linear(old, shift) + p * (linear(color, shift) - linear(old, shift));
      mixed[0] = old;
      mixed[1] = color;
      mixed[2] = p;
      mixed[3] = linearToRgb555(channel(10), channel(5), channel(0));
    }
    return mixed[3]!;
  };
  const occurrenceAt = (s: number) => {
    let lo = 0,
      hi = spans.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (spans[mid]!.end > s) hi = mid;
      else lo = mid + 1;
    }
    return spans[Math.min(lo, spans.length - 1)]!;
  };
  /** One layer's points: `ground`, or within a change its pairs mixed from `groundFrom`'s by the share. */
  const drawLayer = (
    ground: StripGround,
    groundFrom: StripGround | null,
    span: StripFieldSpan,
    pixels: Uint16Array,
    offset: number,
    count: number,
    s: number,
    laterals: PixelLaterals,
    stats: StripRenderMetrics,
    shade: readonly number[],
  ) => {
    const at = Math.max(0, Math.min(ground.length, s - span.start));
    const p = groundFrom ? shareAt(s) : 1;
    // The share's ends read one ground alone; between them both, mixed.
    const read = p > 0 ? ground : groundFrom!,
      old = p > 0 && p < 1 ? groundFrom : null;
    read.reader.readStation(at, to);
    stats.activeStrips = Math.max(stats.activeStrips, to.active);
    if (old) {
      old.reader.readStation(at, from);
      stats.activeStrips = Math.max(stats.activeStrips, from.active);
    }
    // Each run of pixels in one span of each ground is one color.
    const origin = span.lateralOrigin,
      grows = laterals.times / laterals.over > 0;
    let k = 0,
      j = 0,
      band = 0;
    for (let x = 0; x < count;) {
      const l = lateralAt(laterals, x) + origin;
      k = spanAt(to, l, k);
      let end = spanRunEnd(to, k, laterals, origin, grows, x, count);
      let color = to.colors[k]!;
      if (old) {
        j = spanAt(from, l, j);
        end = Math.min(end, spanRunEnd(from, j, laterals, origin, grows, x, count));
        color = mix(from.colors[j]!, color, p);
      }
      if (color !== TRANSPARENT) {
        const dark = halveRgb555(color);
        // The run in pieces by `shade`, its bands at half brightness.
        for (let i = x; i < end;) {
          while (band < shade.length && shade[band + 1]! <= i) band += 2;
          const shaded = band < shade.length && shade[band]! <= i;
          const next = band < shade.length ? Math.min(end, shaded ? shade[band + 1]! : shade[band]!) : end;
          pixels.fill(shaded ? dark : color, offset + i, offset + next);
          i = next;
        }
        stats.outputPixels += end - x;
      }
      x = end;
    }
  };
  return Object.freeze({
    sampleSpan(
      pixels: Uint16Array,
      offset: number,
      count: number,
      s: number,
      laterals: PixelLaterals,
      depth: number,
      stats: StripRenderMetrics,
      shade: readonly number[] = NO_SHADE,
    ) {
      const span = occurrenceAt(s);
      // The ground beneath at the row's depth, its last band begun there; then the Strips over it.
      const under = span.under ?? NO_UNDER;
      let band = -1;
      while (band + 1 < under.length && under[band + 1]!.beyond <= depth) band++;
      if (band >= 0) {
        const { color, colorFrom } = under[band]!;
        drawLayer(color, colorFrom, span, pixels, offset, count, s, laterals, stats, shade);
      }
      drawLayer(span.ground, span.from ?? null, span, pixels, offset, count, s, laterals, stats, shade);
    },
  });
}
