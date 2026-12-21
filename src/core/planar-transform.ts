import { wrapAngle, type Vec2 } from './math.js';

export interface PlanarPose extends Vec2 {
  readonly heading: number;
}

/** Upright rigid X/Z transform. World Y is unchanged. */
export interface PlanarTransform {
  readonly cosine: number;
  readonly sine: number;
  readonly translation: Vec2;
}

function transformPlanarVector(transform: PlanarTransform, vector: Vec2): Vec2 {
  return {
    x: transform.cosine * vector.x + transform.sine * vector.z,
    z: -transform.sine * vector.x + transform.cosine * vector.z,
  };
}

export function transformPlanarPoint(transform: PlanarTransform, point: Vec2): Vec2 {
  const rotated = transformPlanarVector(transform, point);
  return { x: rotated.x + transform.translation.x, z: rotated.z + transform.translation.z };
}

/** Derive the transform from one pose to another; neither input pose is retained. */
export function compilePlanarTransform(from: PlanarPose, to: PlanarPose): PlanarTransform {
  for (const pose of [from, to]) {
    if (!pose || [pose.x, pose.z, pose.heading].some((value) => typeof value !== 'number'))
      throw new TypeError('Planar pose requires numeric x, z and heading');
    if (![pose.x, pose.z, pose.heading].every(Number.isFinite)) throw new RangeError('Planar pose must be finite');
  }
  const yaw = wrapAngle(to.heading) - wrapAngle(from.heading);
  const rotation = { cosine: Math.cos(yaw), sine: Math.sin(yaw), translation: { x: 0, z: 0 } };
  const rotated = transformPlanarVector(rotation, from);
  const x = to.x - rotated.x,
    z = to.z - rotated.z;
  if (![x, z].every(Number.isFinite)) throw new RangeError('Planar transform translation must be representable');
  return Object.freeze({ ...rotation, translation: Object.freeze({ x, z }) });
}

/** The transform that moves nothing. */
export const IDENTITY_TRANSFORM = compilePlanarTransform({ x: 0, z: 0, heading: 0 }, { x: 0, z: 0, heading: 0 });

/** Inverse uses transpose(R) and -transpose(R)*t; no second authored transform. */
export function invertPlanarTransform(transform: PlanarTransform): PlanarTransform {
  const rotation = { cosine: transform.cosine, sine: -transform.sine, translation: { x: 0, z: 0 } };
  const t = transformPlanarVector(rotation, transform.translation);
  if (![t.x, t.z].every(Number.isFinite)) throw new RangeError('Inverse translation must be representable');
  return Object.freeze({ ...rotation, translation: Object.freeze({ x: -t.x, z: -t.z }) });
}

/** Apply originToMiddle first, then middleToDestination. */
export function composePlanarTransforms(
  middleToDestination: PlanarTransform,
  originToMiddle: PlanarTransform,
): PlanarTransform {
  const translation = transformPlanarPoint(middleToDestination, originToMiddle.translation);
  const cosine = middleToDestination.cosine * originToMiddle.cosine - middleToDestination.sine * originToMiddle.sine;
  const sine = middleToDestination.sine * originToMiddle.cosine + middleToDestination.cosine * originToMiddle.sine;
  if (![translation.x, translation.z, cosine, sine].every(Number.isFinite))
    throw new RangeError('Composed planar transform must be representable');
  return Object.freeze({ cosine, sine, translation: Object.freeze(translation) });
}

/** `transform` applied `count` times, a whole number: its inverse as many times where negative, the identity at 0. */
export function repeatPlanarTransform(transform: PlanarTransform, count: number): PlanarTransform {
  let result = IDENTITY_TRANSFORM;
  let square = count < 0 ? invertPlanarTransform(transform) : transform;
  // By squaring: the powers of two that sum to the count.
  for (let left = Math.abs(count); left > 0; left = Math.floor(left / 2)) {
    if (left % 2 === 1) result = composePlanarTransforms(square, result);
    if (left > 1) square = composePlanarTransforms(square, square);
  }
  return result;
}
