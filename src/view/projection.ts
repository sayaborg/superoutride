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
  /**
   * The ground's shear on screen as the camera stands, columns right per row down: how far the projection of a point on
   * the ground moves across, per row below a picture's base point, beyond the board's foreshortening (`boardWidthRatio`)
   * a picture standing there already takes. A camera standing at its own station has none; one standing `D` behind it
   * on its yaw ray, turned θ from the road, has `(D / H)·sin θ` at its height `H` (`groundShear`).
   */
  groundShear: number;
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
 * keeps the projection's scale.
 */
export function boardWidthRatio(roadHeading: number, camera: Readonly<Pick<PseudoCamera, 'yaw'>>): number {
  return Math.cos(roadHeading - camera.yaw);
}
