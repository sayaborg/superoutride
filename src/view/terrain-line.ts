import type { PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import type { ProfilePolylineReader } from '../course/geometry/profile.js';
import { stationIndexAt } from '../course/geometry/station-sequence.js';
import { horizonY, pseudoProject, type PseudoCamera } from './projection.js';
import { pixelAt, pixelCentre } from './display-scale.js';

interface TerrainLineGeometry {
  d: number;
  s: number;
  /** The display row it draws. */
  y: number;
  xGroundL: number;
  xGroundR: number;
}

interface ForwardVisibleInterval {
  dStart: number;
  dEnd: number;
}

/** One frame's terrain: its rows in Painter order and the forward visible interval they cover (null: nothing visible). */
interface TerrainFrame {
  readonly lines: TerrainLine[];
  readonly visible: ForwardVisibleInterval | null;
}

/**
 * Determine the ordinary forward renderer interval on the authoritative plan.
 *
 * The path endpoint is a geometry boundary, not a topology seam: the visible
 * interval simply ends there. Product courses author sufficient run-in/runout
 * so this clipping is not an ordinary gameplay special case.
 */
function computeForwardVisibleInterval(
  plan: { readonly coordinates: Pick<PlanCoordinateReader, 'forwardEnd'> },
  extent: { readonly start: number; readonly end: number },
  cameraYaw: number,
  sCamera: number,
  dMin: number,
  dMax: number,
  out = { dStart: 0, dEnd: 0 },
): ForwardVisibleInterval | null {
  if (!(dMin > 0 && dMax > dMin) || !Number.isFinite(dMin) || !Number.isFinite(dMax)) {
    throw new RangeError('renderer requires finite 0 < dMin < dMax');
  }
  if (!Number.isFinite(sCamera)) return null;
  const dStart = Math.max(dMin, extent.start - sCamera);
  const dEnd = Math.min(dMax, extent.end - sCamera);
  if (!(dEnd > dStart)) return null;

  const end = sCamera + dEnd;
  const start = sCamera + dStart;
  const facingEnd = plan.coordinates.forwardEnd(start, end, cameraYaw) - sCamera;
  if (!(facingEnd > dStart)) return null;

  out.dStart = dStart;
  out.dEnd = facingEnd;
  return out;
}

export interface TerrainRenderParameters {
  extent: { readonly start: number; readonly end: number };
  /** The frame's bottom edge, in logical rows. */
  screenHeight: number;
  dMin: number;
  dMax: number;
  height: ProfilePolylineReader;
  /**
   * Whether the ruler runs against the road (a camera looking back): a depth on the boundary of two intervals then
   * belongs to the nearer, the one of the road's greater station.
   */
  reversed: boolean;
}

interface TerrainLine extends TerrainLineGeometry {
  /**
   * Whether the row's ground faces away from the camera: its interval's line, carried to the camera, passes above the
   * eye (`bY < 0`), so it is seen from below and always hidden by nearer ground.
   */
  away: boolean;
}

/** Reused by one renderer; outputs are borrowed until its next render. */
export function createTerrainWorkspace() {
  const point = () => ({ x: 0, z: 0, y: 0, s: 0, l: 0, heading: 0, segmentIndex: -1 });
  const projection = () => ({ x: 0, y: 0, scale: 0, depth: 0, cameraRightDistance: 0 });
  const lines: TerrainLine[] = [];
  return {
    lines,
    frame: { lines, visible: null as ForwardVisibleInterval | null },
    pool: [] as TerrainLine[],
    boundaries: [] as number[],
    visible: { dStart: 0, dEnd: 0 },
    height: { y: 0, grade: 0 },
    left: point(),
    right: point(),
    projectedLeft: projection(),
    projectedRight: projection(),
  };
}
type TerrainWorkspace = ReturnType<typeof createTerrainWorkspace>;
const ascending = (a: number, b: number) => a - b;
const painterOrder = (a: TerrainLine, b: TerrainLine) => b.d - a.d || a.y - b.y;

/**
 * A frame's terrain rows at fineness `k`: one for each display row whose centre line meets an interval of the drawn
 * height, in Painter order.
 */
export function generateTerrainLines(
  plan: { readonly coordinates: Pick<PlanCoordinateReader, 'toWorld' | 'forwardEnd'> },
  camera: PseudoCamera,
  parameters: TerrainRenderParameters,
  k = 1,
  workspace = createTerrainWorkspace(),
): TerrainFrame {
  const { lines, boundaries, frame } = workspace;
  lines.length = 0;
  boundaries.length = 0;
  const visible = computeForwardVisibleInterval(
    plan,
    parameters.extent,
    camera.yaw,
    camera.s,
    nearDepth(camera, parameters, workspace.height),
    parameters.dMax,
    workspace.visible,
  );
  frame.visible = visible;
  if (!visible) return frame;

  const yH = horizonY(camera);
  const cosPitch = Math.cos(camera.pitch);
  const f = camera.focalLength;
  const start = camera.s + visible.dStart;
  const end = camera.s + visible.dEnd;
  // Use boundary stations directly: rounding cannot strand a cursor before a vertex.
  boundaries.push(start, end);
  appendVisibleBoundaries(boundaries, parameters.height.vertices, 's', start, end);
  boundaries.sort(ascending);
  let count = 0;
  for (let i = 0; i < boundaries.length; i++)
    if (count === 0 || boundaries[i]! > boundaries[count - 1]!) boundaries[count++] = boundaries[i]!;
  boundaries.length = count;
  const distinct = boundaries;
  for (let index = 0; index + 1 < distinct.length; index += 1) {
    const local = distinct[index]!;
    const intervalEnd = distinct[index + 1]!;
    const d0 = local - camera.s;
    const d1 = intervalEnd - camera.s;
    // Boundaries include polyline vertices, so the interior midpoint selects the containing segment
    // even when a vertex's Route-to-Section conversion rounds below the vertex.
    const sMid = (local + intervalEnd) * 0.5;
    const dMid = sMid - camera.s;
    const heightLine = parameters.height.sample(sMid, workspace.height);
    const grade = heightLine.grade;
    const yIntercept = heightLine.y - grade * dMid;
    const aY = yH - f * grade * cosPitch;
    const bY = -f * (yIntercept - camera.y) * cosPitch;
    // The display rows whose centre line meets the interval: d = bY / (centre - aY) within it, its boundary depth the
    // road's greater station's. The rows between the ends' projections, and one more each side, are tried.
    const y0 = aY + bY / d0,
      y1 = aY + bY / d1;
    const rowStart = Math.max(0, Math.floor(pixelAt(Math.min(y0, y1), k) - 0.5) - 1);
    const rowEnd = Math.min(parameters.screenHeight * k - 1, Math.ceil(pixelAt(Math.max(y0, y1), k) - 0.5) + 1);
    for (let y = rowStart; y <= rowEnd; y += 1) {
      const d = bY / (pixelCentre(y, k) - aY);
      if (!(parameters.reversed ? d0 < d && d <= d1 : d0 <= d && d < d1)) continue;
      const line = createTerrainLine(plan, camera, parameters, d, y, workspace);
      if (line) {
        line.away = bY < 0;
        lines.push(line);
      }
    }
  }

  // Core Painter order. Hills/dips may produce multiple TerrainLines on the same output row.
  lines.sort(painterOrder);
  return frame;
}

/**
 * A frame's nearest ground depth (K, 2026-11-27: while the camera stands above the road, the road reaches the frame's
 * bottom edge): `dMin`, or nearer, where the road there lies above that edge, the depth at which the road reaches it.
 * It is found on the drawn height's line segment by segment from `dMin` toward the camera, where a segment's road
 * projects to the row `aY + bY / d`. A camera at or below a segment's line keeps the depth reached so far.
 */
function nearDepth(
  camera: PseudoCamera,
  parameters: TerrainRenderParameters,
  sample: { y: number; grade: number },
): number {
  const { dMin, screenHeight, height } = parameters;
  const yH = horizonY(camera),
    f = camera.focalLength,
    cosPitch = Math.cos(camera.pitch);
  let far = dMin;
  for (;;) {
    // The segment nearer than `far`: from the last vertex before it, or from the camera.
    const sFar = camera.s + far;
    let i = stationIndexAt(height.vertices, 's', sFar);
    if (height.vertices[i]!.s >= sFar && i > 0) i -= 1;
    const near = Math.max(0, height.vertices[i]!.s - camera.s);
    if (near >= far) return far;
    const dMid = (near + far) / 2;
    const line = height.sample(camera.s + dMid, sample);
    const aY = yH - f * line.grade * cosPitch;
    const bY = -f * (line.y - line.grade * dMid - camera.y) * cosPitch;
    if (!(bY > 0) || aY + bY / far >= screenHeight) return far;
    const reach = bY / (screenHeight - aY);
    if (reach >= near) return reach;
    far = near;
  }
}

function createTerrainLine(
  plan: { readonly coordinates: Pick<PlanCoordinateReader, 'toWorld'> },
  camera: PseudoCamera,
  parameters: TerrainRenderParameters,
  d: number,
  y: number,
  workspace: TerrainWorkspace,
): TerrainLine | null {
  const s = camera.s + d;
  const renderHeight = parameters.height.sample(s, workspace.height).y;
  plan.coordinates.toWorld(s, -1, workspace.left);
  plan.coordinates.toWorld(s, 1, workspace.right);
  workspace.left.y = renderHeight;
  workspace.right.y = renderHeight;
  const projectedLeft = pseudoProject(workspace.left, camera, workspace.projectedLeft);
  const projectedRight = pseudoProject(workspace.right, camera, workspace.projectedRight);
  const groundSpan = projectedRight.x - projectedLeft.x;
  if (!(groundSpan > 0)) return null;

  let line = workspace.pool[workspace.lines.length];
  if (!line) {
    line = {
      d: 0,
      s: 0,
      y: 0,
      xGroundL: 0,
      xGroundR: 0,
      away: false,
    };
    workspace.pool.push(line);
  }
  line.d = d;
  line.s = s;
  line.y = y;
  line.xGroundL = projectedLeft.x;
  line.xGroundR = projectedRight.x;
  return line;
}

/** Binary entry lookup bounds work by visible intervals, not total course length. */
function appendVisibleBoundaries<T, K extends keyof T>(
  out: number[],
  entries: readonly T[],
  key: K,
  start: number,
  end: number,
): void {
  for (let i = stationIndexAt(entries, key, start) + 1; i < entries.length; i += 1) {
    const s = entries[i]![key] as number;
    if (s >= end) break;
    out.push(s);
  }
}
