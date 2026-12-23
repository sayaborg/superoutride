import { wrapAngle } from '../core/math.js';

/**
 * Renderer-facing camera. Chainage is already expressed on the active render
 * axis by the caller; renderer topology is intentionally absent.
 */
export interface PseudoCamera {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  s: number;
  focalLength: number;
  centerX: number;
  centerY: number;
  /** It reads the road the other way, looking back along it: its `s` is on the reversed ruler. */
  readonly reversed?: true;
}

/**
 * A route station on the ruler `camera` reads the road by: on a camera looking back, the reversed ruler's
 * (`reverseRoad`), else its own. A depth along the road is a station on that ruler less the camera's.
 */
export function cameraRulerStation(camera: Readonly<Pick<PseudoCamera, 'reversed'>>, s: number): number {
  return camera.reversed ? -s : s;
}

interface PseudoAnchor {
  x: number;
  y: number;
  z: number;
  s: number;
}

export interface PseudoProjection {
  x: number;
  y: number;
  scale: number;
  depth: number;
  cameraRightDistance: number;
}

/** Core pseudo-depth authority: renderer chainage difference only. */
export function pseudoDepth(sObject: number, sCamera: number): number {
  return sObject - sCamera;
}

/** A world point's distance to the right of the camera's axis, in its yaw frame. */
export function cameraRightDistance(
  point: Readonly<Pick<PseudoAnchor, 'x' | 'z'>>,
  camera: Readonly<Pick<PseudoCamera, 'x' | 'z' | 'yaw'>>,
): number {
  const dx = point.x - camera.x;
  const dz = point.z - camera.z;
  return dx * Math.cos(camera.yaw) + dz * -Math.sin(camera.yaw);
}

export function horizonY(camera: Pick<PseudoCamera, 'centerY' | 'focalLength' | 'pitch'>): number {
  return camera.centerY - camera.focalLength * Math.sin(camera.pitch);
}

export function pseudoProject(
  anchor: PseudoAnchor,
  camera: PseudoCamera,
  out: PseudoProjection = { x: 0, y: 0, scale: 0, depth: 0, cameraRightDistance: 0 },
): PseudoProjection {
  const depth = pseudoDepth(anchor.s, camera.s);
  if (!(depth > 0)) throw new RangeError('pseudoProject requires a forward anchor with d > 0');

  const xRight = cameraRightDistance(anchor, camera);
  const invDepth = 1 / depth;
  const scale = camera.focalLength * invDepth;
  const vertical = anchor.y - camera.y;

  out.x = camera.centerX + scale * xRight;
  out.y = horizonY(camera) - scale * vertical * Math.cos(camera.pitch);
  out.scale = scale;
  out.depth = depth;
  out.cameraRightDistance = xRight;
  return out;
}

/**
 * The share of its width a board standing across the road's section at a point keeps on screen: the cosine of θ, the
 * road's plan heading `roadHeading` there less the camera's yaw. A point's section projects to one screen row, its
 * lateral extent foreshortened by this cosine, and a board standing in it shrinks across by the same share; its height
 * is drawn at `pictureHeightRatio`. A board turned a right angle or more, seen edge on or from behind, keeps none: the
 * angle decides, as a right angle's cosine rounds above 0.
 */
export function boardWidthRatio(roadHeading: number, camera: Readonly<Pick<PseudoCamera, 'yaw'>>): number {
  const turn = roadHeading - camera.yaw;
  return Math.abs(wrapAngle(turn)) < Math.PI / 2 ? Math.cos(turn) : 0;
}

/**
 * The share of the projection's scale `f/d` a standing picture's height is drawn at: the cosine of the camera's pitch,
 * by which the projection draws every height difference, a wall's and the ground's alike.
 */
export function pictureHeightRatio(camera: Readonly<Pick<PseudoCamera, 'pitch'>>): number {
  return Math.cos(camera.pitch);
}
