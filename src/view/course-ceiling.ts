import { horizonY, type PseudoCamera } from './projection.js';
import type { SoftwareSurface } from './software-surface.js';
import type { PixelLaterals, StripGroundReader, StripRenderMetrics } from './strip-ground-sampler.js';
import { pixelCentre, pixelsBefore } from './display-scale.js';

/**
 * A ceiling on the Route: the route stations it `holds` (`[start, end)` along the road), its height above the road and
 * its footprint's color Strips, read at route stations and laterals as the ground's are.
 */
export interface RouteCeiling {
  readonly start: number;
  readonly end: number;
  holds(s: number): boolean;
  readonly height: number;
  readonly color: StripGroundReader;
}

/** One terrain row as a ceiling reads it: depth, station and display row. */
interface CeilingRow {
  readonly d: number;
  readonly s: number;
  readonly y: number;
}

/**
 * Paint a ceiling's rows for a terrain row, the ground turned over at the ceiling's height, right after the row's ground
 * and walls, into a frame of fineness `k`. The row's depth puts the ceiling `height × f·cos(pitch)/d` above the row's
 * centre line; the display rows whose centres lie from there up to the previous (farther) row's ceiling this frame,
 * `previousY`, each read the ceiling's Strips at the row's station through the row's own lateral mapping, `laterals`,
 * so its edges are projected as a Strip's. A ceiling's first row is one y and fills none. Seen only from below, so drawn
 * only above the horizon on screen (y grows downward): where the ceiling's y is at or below the horizon's row it is not
 * drawn, and NaN is returned. Returns the row's ceiling y.
 */
export function drawCeilingRows(
  target: SoftwareSurface,
  ceiling: RouteCeiling,
  row: CeilingRow,
  camera: PseudoCamera,
  previousY: number,
  laterals: PixelLaterals,
  stats: StripRenderMetrics,
  k = 1,
): number {
  const y = pixelCentre(row.y, k) - ceiling.height * (camera.focalLength / row.d) * Math.cos(camera.pitch);
  if (!(y < horizonY(camera))) return NaN;
  if (Number.isNaN(previousY)) return y;
  // The rows whose centres lie in [lesser y, greater y).
  const y0 = Math.max(0, pixelsBefore(Math.min(previousY, y), k)),
    y1 = Math.min(target.height, pixelsBefore(Math.max(previousY, y), k));
  for (let r = y0; r < y1; r++)
    ceiling.color.sampleSpan(target.pixels, r * target.width, target.width, row.s, laterals, row.d, stats);
  return y;
}
