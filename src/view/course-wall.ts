import type { PseudoCamera } from './projection.js';
import type { SoftwareSurface } from './software-surface.js';
import type { StripGroundReader, StripRenderMetrics } from './strip-ground-sampler.js';
import { pixelAt, pixelCentre } from './display-scale.js';

/**
 * A visible wall on the Route: its route stations, those it `holds` (`[start, end)` along the road), its lateral on the
 * route ruler, the heights `bottom` to `top` its opaque Strips span, and its color Strips read at route stations with
 * height as lateral.
 */
export interface RouteWall {
  readonly start: number;
  readonly end: number;
  holds(s: number): boolean;
  readonly lateralAt: (s: number) => number;
  readonly bottom: number;
  readonly top: number;
  readonly color: StripGroundReader;
}

/** One terrain row as a wall column reads it: depth, station, display row and the l = ±1 logical x. */
interface WallRow {
  readonly d: number;
  readonly s: number;
  readonly y: number;
  readonly xGroundL: number;
  readonly xGroundR: number;
}

/** A renderer's wall scratch: one column of pixels and their heights, and the measurements. */
export interface WallWorkspace {
  column: Uint16Array;
  heights: Float64Array;
  readonly strips: StripRenderMetrics;
  wallPixels: number;
}

/** Above every RGB555 color, so a column pixel the Strips left transparent keeps it. */
const UNWRITTEN = 0xffff;

/**
 * Paint one wall's column for a terrain row, right after the row's ground, at the same depth, into a frame of fineness
 * `k`. Its logical x comes from the row's own affine lateral mapping, and it spans across from the x of the previous
 * (farther) row this frame, `previousX`, so a surface joins the columns: the display pixels whose centres lie from the
 * lesser x up to the greater. Each pixel reads the wall's Strips at the row's station and the height its centre meets,
 * at the depth's scale, with the road's Strip sampler. Returns the column's x.
 */
export function drawWallColumn(
  target: SoftwareSurface,
  wall: RouteWall,
  row: WallRow,
  camera: PseudoCamera,
  previousX: number,
  workspace: WallWorkspace,
  k = 1,
): number {
  const x = row.xGroundL + (wall.lateralAt(row.s) + 1) * 0.5 * (row.xGroundR - row.xGroundL);
  const scale = (camera.focalLength / row.d) * Math.cos(camera.pitch);
  // The row's centre line, where its ground is.
  const ground = pixelCentre(row.y, k);
  const from = Number.isNaN(previousX) ? x : previousX;
  // The columns whose centres lie in [lesser x, greater x).
  const x0 = Math.max(0, Math.ceil(pixelAt(Math.min(from, x), k) - 0.5)),
    x1 = Math.min(target.width - 1, Math.ceil(pixelAt(Math.max(from, x), k) - 0.5) - 1);
  // The rows whose centres may meet the wall's heights, one more each side; its Strips decide each.
  const above = pixelAt(ground - wall.top * scale, k) - 0.5,
    below = pixelAt(ground - wall.bottom * scale, k) - 0.5;
  const y0 = Math.max(0, Math.floor(Math.min(above, below)) - 1),
    y1 = Math.min(target.height - 1, Math.ceil(Math.max(above, below)) + 1);
  if (x1 < x0 || y1 < y0) return x;
  const count = y1 - y0 + 1;
  if (workspace.column.length < count) {
    workspace.column = new Uint16Array(target.height);
    workspace.heights = new Float64Array(target.height);
  }
  const column = workspace.column,
    heights = workspace.heights;
  column.fill(UNWRITTEN, 0, count);
  for (let i = 0; i < count; i++) heights[i] = (ground - pixelCentre(y0 + i, k)) / scale;
  wall.color.sampleSpan(column, 0, count, row.s, heights, row.d, workspace.strips);
  for (let i = 0; i < count; i++) {
    const color = column[i]!;
    if (color === UNWRITTEN) continue;
    const y = y0 + i;
    target.pixels.fill(color, y * target.width + x0, y * target.width + x1 + 1);
    workspace.wallPixels += x1 - x0 + 1;
  }
  return x;
}
