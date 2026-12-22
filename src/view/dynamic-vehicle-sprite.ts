import { wrapAngle } from '../core/math.js';
import {
  createPlanCoordinateSample,
  type PlanCoordinateMetrics,
  type PlanCoordinateReader,
} from '../course/geometry/plan-coordinate.js';
import type { Writable } from '../core/writable.js';
import type { VehicleWorldPoseRead } from '../vehicle/physics/vehicle-contract.js';
import type { BasePoint } from './base-point.js';
import { selectVehicleSprite, vehicleSpriteViewYaw, type VehicleSpriteImages } from '../vehicle/vehicle-sprite-set.js';
import type { CourseSprite, SpriteShadowPlace } from './course-sprite.js';
import type { CameraState } from './camera.js';
import { cameraRightDistance, pseudoDepth } from './projection.js';
import { cameraRulerStation } from './reversed-view.js';
import { deriveVehicleLeanRadians, type VehicleTurnObservation } from './vehicle-visuals.js';

const roadSample = createPlanCoordinateSample(),
  roadMetrics: Writable<PlanCoordinateMetrics> = { curvature: 0, offsetMetric: 1 };

/**
 * The angle a vehicle's yaw image is chosen by: its body's direction in the straightened world the projection draws
 * truly ([Sprites and Painter](../../docs/architecture.md#sprites-and-painter)), less the direction from which the camera
 * sees its base point there. In that world the body's forward unit vector runs `sin(ψ_body − ψ_c)` to the camera's
 * right, exactly, and `cos(ψ_body − ψ_road) / J` in depth, the stations it gains per metre, `J = 1 − κ·l` at its base
 * point, the road's heading `ψ_road` that of the ruler the camera reads (turned half round on a camera looking back; `J`
 * is the same on either ruler). The camera sees the base point from `atan2(x_r, d)`.
 */
export function vehicleSpriteYaw(
  coordinates: Pick<PlanCoordinateReader, 'toWorld' | 'metricsAt'>,
  body: Pick<VehicleWorldPoseRead, 'yaw' | 'course'>,
  base: Readonly<BasePoint>,
  camera: Readonly<CameraState>,
): number {
  const { s, l } = body.course;
  const road = coordinates.toWorld(s, l, roadSample).heading + (camera.reversed ? Math.PI : 0);
  const stretch = coordinates.metricsAt(s, l, roadMetrics).offsetMetric;
  const direction = Math.atan2(Math.sin(body.yaw - camera.yaw), Math.cos(body.yaw - road) / stretch);
  // The base point's depth along the camera's ruler, which a camera looking back reads the other way.
  const depth = pseudoDepth(cameraRulerStation(camera, base.s), camera.s);
  return wrapAngle(direction - vehicleSpriteViewYaw(cameraRightDistance(base, camera), depth));
}

/**
 * Rendering adapter only: the picture of the vehicle `id` stands at `base`, its base point (`basePoint`) on the route's own ruler, and its
 * shadow lies at `shadow`; physical x/y/z remains the CG authority. Its image is the one `vehicleSpriteYaw` chooses,
 * holding `heldYawIndex`, its previous frame's yaw image, near that image's sector.
 */
export function createDynamicVehicleCourseSprite(
  id: string,
  coordinates: Pick<PlanCoordinateReader, 'toWorld' | 'metricsAt'>,
  vehicle: VehicleWorldPoseRead & VehicleTurnObservation,
  base: Readonly<BasePoint>,
  shadow: SpriteShadowPlace,
  camera: Readonly<CameraState>,
  spriteSet: VehicleSpriteImages,
  heldYawIndex?: number,
): { sprite: CourseSprite; yawIndex: number } {
  const relativeYaw = vehicleSpriteYaw(coordinates, vehicle, base, camera);
  const selected = selectVehicleSprite(spriteSet, relativeYaw, deriveVehicleLeanRadians(vehicle), heldYawIndex);
  return {
    sprite: { vehicle: id, x: base.x, y: base.y, z: base.z, sRender: base.s, asset: selected.asset, shadow },
    yawIndex: selected.yawIndex,
  };
}
