/**
 * The camera every picture is drawn for, the [Picture contract](../../docs/image-assets.md#picture-contract)'s: focal
 * length 240 px, `distance` 6 m behind the base point and `height` 2 m above it. The picture scale, the game's one camera
 * and the depth of the ground a picture lays on the road all derive from it.
 */
export const PICTURE_CAMERA = Object.freeze({ focalLength: 240, distance: 6, height: 2 });

/**
 * The ground's depth per height as the picture camera draws it, `D_cam / H` = 3: a length along the road at `D_cam` is
 * drawn as a height `H / D_cam` times as long.
 */
export const PICTURE_GROUND_DEPTH_PER_HEIGHT = PICTURE_CAMERA.distance / PICTURE_CAMERA.height;
