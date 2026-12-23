/**
 * The camera every picture is drawn for, the [Picture
 * contract](../../docs/specifications/image-assets.md#picture-contract)'s: focal length 240 px, `distance` 6 m behind
 * the base point and `height` 2 m above it. The picture scale, the game's one camera and the depth of the ground a
 * picture lays on the road all derive from it.
 */
export const PICTURE_CAMERA = Object.freeze({ focalLength: 240, distance: 6, height: 2 });

/**
 * The ground's depth per height as the picture camera draws it, `D_cam / H` = 3: a length along the road at `D_cam` is
 * drawn as a height `H / D_cam` times as long.
 */
export const PICTURE_GROUND_DEPTH_PER_HEIGHT = PICTURE_CAMERA.distance / PICTURE_CAMERA.height;

const FH = PICTURE_CAMERA.focalLength * PICTURE_CAMERA.height;

/**
 * The distance behind its base point of the camera that drew a picture's size `k`, `D_k = 6·2^k` m: the size's
 * `40 / 2^k` texels a metre at the base point.
 */
export const pictureCameraDistance = (level: number) => PICTURE_CAMERA.distance * 2 ** level;

/**
 * The rows below its base point's at which the picture camera `distance` behind the base point drew the road at depth
 * `z` from that camera, `f·H / z − f·H / distance`: the one rule laying what that camera drew on the road (Pictures on
 * the road).
 */
export const pictureRowsAt = (z: number, distance: number) => FH / z - FH / distance;

/**
 * The depth from the picture camera `distance` behind a base point of the road it drew `rows` below the base point's
 * row, `f·H / (f·H / distance + rows)`; Infinity at or above that camera's horizon, which lays nothing on the road.
 */
export const pictureDepthAt = (rows: number, distance: number) => {
  const r = FH / distance + rows;
  return r > 0 ? FH / r : Infinity;
};

/**
 * How far beyond its base point a course's picture may lie: every reader of what lies on the road holds the road this
 * far behind the point it reads, so what it finds there depends on no more road than that.
 */
export const LYING_REACH_METERS = 50;

/** The metres across one texel the picture camera drew at depth `z` from it, `z / f`. */
export const pictureTexelAcross = (z: number) => z / PICTURE_CAMERA.focalLength;
