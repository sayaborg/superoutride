import { linearToRgb555, rgb555LinearChannel } from '../image/image-filter.js';
import type { StripGround, StripStationTarget } from '../course/strip-ground.js';
import { pixelCentre } from './display-scale.js';
import { NO_SHADE, paintRun } from './texel-row.js';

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

/** A ground's Strips at one station, and the one being read, `at`. */
interface StationRead extends StripStationTarget {
  at: number;
}

const stationRead = (): StationRead => ({
  count: 0,
  active: 0,
  colors: new Int32Array(1),
  edges: new Float64Array(1),
  at: 0,
});

/**
 * Move `station` to the Strip holding pixel `x`, the last whose left edge is at or left of it, pixel `i` lying at
 * lateral `lateralAt(line, i) + origin`; return the pixel after its run there, at most `count`.
 */
function readRun(station: StationRead, line: PixelLaterals, origin: number, x: number, count: number): number {
  const { edges } = station,
    l = lateralAt(line, x) + origin;
  let { at } = station;
  while (at + 1 < station.count && edges[at + 1]! <= l) at++;
  while (at > 0 && edges[at]! > l) at--;
  station.at = at;
  const left = at > 0 ? edges[at]! : -Infinity,
    right = at + 1 < station.count ? edges[at + 1]! : Infinity;
  // The run leaves by the edge its line meets last, the pixel there settled by its own lateral.
  const meets = (edge: number) => (((edge - origin) * line.over + line.minus) / line.times) * line.k - 0.5 - line.first;
  const holds = (i: number) => {
    const lateral = lateralAt(line, i) + origin;
    return lateral >= left && lateral < right;
  };
  const leaves = Math.ceil(Math.max(meets(left), meets(right)));
  let end = leaves < count ? Math.max(x + 1, leaves) : count;
  while (end > x + 1 && !holds(end - 1)) end--;
  while (end < count && holds(end)) end++;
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
  const now = stationRead(),
    before = stationRead(),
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
      hi = intervals.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (intervals[mid]!.end > s) hi = mid;
      else lo = mid + 1;
    }
    return intervals[Math.min(lo, intervals.length - 1)]!;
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
      const { ground, from, under, start, lateralOrigin } = occurrenceAt(s);
      const read = (station: StationRead, of: StripGround) => {
        of.reader.readStation(Math.max(0, Math.min(of.length, s - start)), station);
        station.at = 0;
        stats.activeStrips = Math.max(stats.activeStrips, station.active);
      };
      /** One layer's points: `color`'s, or within a change its pairs mixed from `colorFrom`'s by the share. */
      const drawLayer = (color: StripGround, colorFrom: StripGround | null) => {
        const p = colorFrom ? shareAt(s) : 1,
          mixes = p > 0 && p < 1;
        // The share's ends read one ground alone; between them both, mixed.
        read(now, p > 0 ? color : colorFrom!);
        if (mixes) read(before, colorFrom!);
        // Each run of pixels in one Strip of each ground is one color.
        for (let x = 0; x < count;) {
          let end = readRun(now, laterals, lateralOrigin, x, count),
            shown = now.colors[now.at]!;
          if (mixes) {
            end = Math.min(end, readRun(before, laterals, lateralOrigin, x, count));
            shown = mix(before.colors[before.at]!, shown, p);
          }
          if (shown !== TRANSPARENT) {
            paintRun(pixels, offset, x, end, shown, shade);
            stats.outputPixels += end - x;
          }
          x = end;
        }
      };
      // The ground beneath at the row's depth, its last band begun there; then the Strips over it.
      let beneath = null;
      for (const band of under ?? []) if (band.beyond <= depth) beneath = band;
      if (beneath) drawLayer(beneath.color, beneath.colorFrom);
      drawLayer(ground, from ?? null);
    },
  });
}
