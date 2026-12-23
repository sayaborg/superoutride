import type { PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import type { ProfileKnot, ProfileReader } from '../course/geometry/profile.js';
import { cameraRulerStation, horizonY, pseudoProject, type PseudoCamera } from './projection.js';
import { pixelAt, pixelCentre } from './display-scale.js';

interface TerrainLineGeometry {
  d: number;
  /** Its route station, whichever way the camera looks along the road. */
  s: number;
  /** The display row it draws. */
  y: number;
  /** Where its route laterals −1 and 1 are drawn: on a camera looking back, the first right of the second. */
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
  /** The road's authoritative height on the ruler the camera reads ([Height and projection](../../docs/specifications/architecture.md#height-and-projection)). */
  height: GroundHeight;
}

/**
 * The road's height as the ground rows read it: the authoritative profile, its knots marking where each of its pieces, a
 * parabola or a line, begins and ends (a curve's two tangencies, a corner's PVI).
 */
export type GroundHeight = Pick<ProfileReader, 'knots' | 'sampleDifferential'>;

export interface TerrainLine extends TerrainLineGeometry {
  /**
   * Whether the row's ground faces away from the camera: the road's tangent there, carried to the camera, passes above
   * the eye, so it is seen from below and always hidden by nearer ground.
   */
  away: boolean;
}

const seamsOf = new WeakMap<readonly ProfileKnot[], readonly number[]>();
/** The stations where the profile's pieces meet, ascending: each curve's tangencies and each corner's PVI. */
function profileSeams(knots: readonly ProfileKnot[]): readonly number[] {
  let seams = seamsOf.get(knots);
  if (!seams) {
    const stations: number[] = [];
    for (const knot of knots)
      if (knot.curveLength > 0) stations.push(knot.s - knot.curveLength / 2, knot.s + knot.curveLength / 2);
      else stations.push(knot.s);
    seams = Object.freeze(stations.sort((a, b) => a - b));
    seamsOf.set(knots, seams);
  }
  return seams;
}

/** The number of `seams` at or before station `s`. */
function seamsTo(seams: readonly number[], s: number): number {
  let low = 0,
    high = seams.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (seams[mid]! <= s) low = mid + 1;
    else high = mid;
  }
  return low;
}

/**
 * One piece of the road between two seams, as a camera sees it: its height `Y = α + β·d + γ·d²` at depth `d`, and, with
 * `F = f·cos(pitch)`, the rows of its points: a point at depth `d` is drawn at `aY − A·d + bY / d`, `A = F·γ`,
 * `aY = y_H − F·β`, `bY = −F·(α − Y_c)`. A line (`γ = 0`) is drawn at `aY + bY / d`.
 */
interface GroundPiece {
  F: number;
  alpha: number;
  beta: number;
  gamma: number;
  A: number;
  aY: number;
  bY: number;
}

/**
 * The piece of `height` over stations `[a, b]`, between two seams, seen from `camera`: its grade is linear there, so two
 * interior grades give its second coefficient exactly and its middle its height and grade.
 */
function readPiece(
  height: GroundHeight,
  camera: PseudoCamera,
  a: number,
  b: number,
  sample: { y: number; dYdS: number },
  out: GroundPiece,
): GroundPiece {
  const quarter = (b - a) / 4;
  const before = height.sampleDifferential(a + quarter, sample).dYdS;
  const after = height.sampleDifferential(b - quarter, sample).dYdS;
  const gamma = after === before ? 0 : (after - before) / (2 * (b - a - 2 * quarter));
  const sMid = (a + b) * 0.5,
    dMid = sMid - camera.s;
  const middle = height.sampleDifferential(sMid, sample);
  const F = camera.focalLength * Math.cos(camera.pitch);
  out.F = F;
  out.gamma = gamma;
  out.beta = middle.dYdS - 2 * gamma * dMid;
  out.alpha = middle.y - middle.dYdS * dMid + gamma * dMid * dMid;
  out.A = F * gamma;
  out.aY = horizonY(camera) - camera.focalLength * out.beta * Math.cos(camera.pitch);
  out.bY = -camera.focalLength * (out.alpha - camera.y) * Math.cos(camera.pitch);
  return out;
}

/**
 * The depths at which `piece` is drawn on the row centred at `c`, the roots of `A·d² + (c − aY)·d − bY = 0` (a line's
 * alone `bY / (c − aY)`), in `out`: none, one, or two (a crest's near and far side). The roots are taken by their product,
 * so a slight curve keeps its near root's digits.
 */
function pieceDepths(piece: GroundPiece, c: number, out: number[]): number[] {
  out.length = 0;
  const B = c - piece.aY;
  if (piece.A === 0) {
    out.push(piece.bY / B);
    return out;
  }
  const disc = B * B + 4 * piece.A * piece.bY;
  if (!(disc >= 0)) return out;
  const q = -0.5 * (B + (B < 0 ? -1 : 1) * Math.sqrt(disc));
  if (q === 0) return out;
  out.push(-piece.bY / q);
  if (disc > 0) out.push(q / piece.A);
  return out;
}

/**
 * The `bY` of the road's tangent at depth `d` of `piece`, `−F·(α − γ·d² − Y_c)`: below 0 where that tangent, carried to
 * the camera, passes above the eye.
 */
const tangentRow = (piece: GroundPiece, d: number, camera: PseudoCamera) =>
  -piece.F * (piece.alpha - piece.gamma * d * d - camera.y);

/** The row at which `piece` draws depth `d`. */
const pieceRow = (piece: GroundPiece, d: number) => piece.aY - piece.A * d + piece.bY / d;

/** The depth within `[d0, d1]` at which `piece` is drawn on the row centred at `c`, where its ends lie either side of it. */
function depthWithin(piece: GroundPiece, c: number, d0: number, d1: number, depths: number[]): number {
  const clamp = (d: number) => Math.max(d0, Math.min(d1, d));
  let nearest = d0,
    off = Infinity;
  for (const d of pieceDepths(piece, c, depths))
    if (Math.abs(d - clamp(d)) < off) {
      off = Math.abs(d - clamp(d));
      nearest = clamp(d);
    }
  return nearest;
}

/**
 * A point where a stretch of the drawn road ends and the next begins, both reading it: a visible end, a seam of the
 * profile, or a crest's silhouette, where the road's tangent meets the eye and its rows turn back. `row` is where it is
 * drawn, in display rows counted at their centres: the whole `row` is the display row whose centre line it lies on.
 */
interface GroundBoundary {
  readonly s: number;
  readonly d: number;
  readonly row: number;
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
    depths: [] as number[],
    piece: { F: 0, alpha: 0, beta: 0, gamma: 0, A: 0, aY: 0, bY: 0 } as GroundPiece,
    visible: { dStart: 0, dEnd: 0 },
    height: { y: 0, dYdS: 0 },
    left: point(),
    right: point(),
    projectedLeft: projection(),
    projectedRight: projection(),
  };
}
type TerrainWorkspace = ReturnType<typeof createTerrainWorkspace>;
const painterOrder = (a: TerrainLine, b: TerrainLine) => b.d - a.d || a.y - b.y;

/**
 * The terrain rows of a frame `rows` display rows high, in Painter order: one for each time a display row's centre line meets the drawn
 * road, none missed and none twice where two stretches of it meet (`GroundBoundary`).
 */
export function generateTerrainLines(
  plan: { readonly coordinates: Pick<PlanCoordinateReader, 'toWorld' | 'forwardEnd'> },
  camera: PseudoCamera,
  parameters: TerrainRenderParameters,
  rows = parameters.screenHeight,
  workspace = createTerrainWorkspace(),
): TerrainFrame {
  const k = rows / parameters.screenHeight;
  const { lines, frame, piece, depths } = workspace;
  lines.length = 0;
  const visible = computeForwardVisibleInterval(
    plan,
    parameters.extent,
    camera.yaw,
    camera.s,
    nearDepth(camera, parameters, workspace),
    parameters.dMax,
    workspace.visible,
  );
  frame.visible = visible;
  if (!visible) return frame;

  const { height } = parameters;
  const rowOf = (y: number) => pixelAt(y, k) - 0.5;
  const at = (s: number, d: number): GroundBoundary => {
    const rise = height.sampleDifferential(s, workspace.height).y - camera.y;
    return { s, d, row: rowOf(horizonY(camera) - (camera.focalLength * Math.cos(camera.pitch) * rise) / d) };
  };
  const end = camera.s + visible.dEnd;
  // Between two boundaries the drawn row only climbs or only falls, so each display row whose centre lies between them
  // meets the road there once; a row whose centre lies on a boundary is the farther stretch's, and on the visible end
  // the last stretch's.
  const drawStretch = (near: GroundBoundary, far: GroundBoundary) => {
    const last = Math.min(rows - 1, Math.floor(Math.max(near.row, far.row)));
    for (let y = Math.max(0, Math.ceil(Math.min(near.row, far.row))); y <= last; y++) {
      const on = y === near.row ? near : y === far.row ? far : null;
      if (on === far && far.s < end) continue;
      const d = on?.d ?? depthWithin(piece, pixelCentre(y, k), near.d, far.d, depths);
      const line = createTerrainLine(plan, camera, piece, on?.s ?? camera.s + d, d, y, workspace);
      if (line) lines.push(line);
    }
  };
  // The visible ends and the seams between them bound the pieces, a crest's silhouette a piece's two sides.
  const seams = profileSeams(height.knots);
  let near = at(camera.s + visible.dStart, visible.dStart);
  for (let i = seamsTo(seams, near.s); near.s < end; i++) {
    const far = i < seams.length && seams[i]! < end ? at(seams[i]!, seams[i]! - camera.s) : at(end, visible.dEnd);
    if (!(far.s > near.s)) continue;
    readPiece(height, camera, near.s, far.s, workspace.height, piece);
    const silhouette = Math.sqrt((piece.alpha - camera.y) / piece.gamma);
    if (silhouette > near.d && silhouette < far.d) {
      const turn = { s: camera.s + silhouette, d: silhouette, row: rowOf(pieceRow(piece, silhouette)) };
      drawStretch(near, turn);
      drawStretch(turn, far);
    } else drawStretch(near, far);
    near = far;
  }

  // Core Painter order. Hills/dips may produce multiple TerrainLines on the same output row.
  lines.sort(painterOrder);
  return frame;
}

/**
 * A frame's nearest ground depth (K, 2026-11-27: while the camera stands above the road, the road reaches the frame's
 * bottom edge): `dMin`, or nearer, where the road there lies above that edge, the depth at which the road reaches it.
 * It is found on the profile piece by piece from `dMin` toward the camera, the nearest depth of each at which the piece
 * meets the bottom edge. A piece whose tangent at the depth reached passes at or above the eye keeps that depth.
 */
function nearDepth(camera: PseudoCamera, parameters: TerrainRenderParameters, workspace: TerrainWorkspace): number {
  const { dMin, screenHeight, height } = parameters;
  const seams = profileSeams(height.knots);
  const { piece, depths } = workspace;
  let far = dMin;
  for (;;) {
    // The piece nearer than `far`: from the last seam before it, or from the camera.
    const i = seamsTo(seams, camera.s + far) - 1;
    const atFar = i >= 0 && seams[i] === camera.s + far ? i - 1 : i;
    const near = atFar >= 0 ? Math.max(0, seams[atFar]! - camera.s) : 0;
    if (near >= far) return far;
    readPiece(height, camera, camera.s + near, camera.s + far, workspace.height, piece);
    if (!(tangentRow(piece, far, camera) > 0) || pieceRow(piece, far) >= screenHeight) return far;
    let reach = -Infinity;
    for (const d of pieceDepths(piece, screenHeight, depths)) if (d < far && d > reach) reach = d;
    if (reach >= near) return reach;
    // Its near end at or below the edge, it reaches the edge, however its depth there rounds.
    if (pieceRow(piece, near) >= screenHeight) return depthWithin(piece, screenHeight, near, far, depths);
    if (!(near > 0)) return far;
    far = near;
  }
}

function createTerrainLine(
  plan: { readonly coordinates: Pick<PlanCoordinateReader, 'toWorld'> },
  camera: PseudoCamera,
  piece: GroundPiece,
  s: number,
  d: number,
  y: number,
  workspace: TerrainWorkspace,
): TerrainLine | null {
  const groundY = piece.alpha + piece.beta * d + piece.gamma * d * d;
  plan.coordinates.toWorld(s, -1, workspace.left);
  plan.coordinates.toWorld(s, 1, workspace.right);
  workspace.left.y = groundY;
  workspace.right.y = groundY;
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
  // What lies on the ground is read in the road's own coordinates: only the projection knows which way the camera looks.
  line.s = cameraRulerStation(camera, s);
  line.y = y;
  line.xGroundL = camera.reversed ? projectedRight.x : projectedLeft.x;
  line.xGroundR = camera.reversed ? projectedLeft.x : projectedRight.x;
  // The tangent's height at the camera, `α − γ·d²`, above the eye: the ground faces away.
  line.away = tangentRow(piece, d, camera) < 0;
  return line;
}
