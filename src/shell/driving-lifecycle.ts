import {
  followedPoint,
  resetCameraRig,
  updateCamera,
  type CameraDefinition,
  type CameraRig,
  type CameraWorld,
  type CameraYawSource,
} from '../view/camera.js';
import type { FinishAhead } from '../race/route-progress.js';
import type { VehicleMotionRead } from '../vehicle/physics/vehicle-contract.js';

export interface DrivingLifecycleOptions {
  readonly world: () => CameraWorld;
  /** The camera definition in use: the product's, or a DEV adjustment of it. */
  readonly cameraDefinition: () => CameraDefinition;
  /** The player's borrowed competitor observation, current after each step and each manual recovery. */
  readonly observation: () => VehicleMotionRead;
  /** The finish that sees the player off, as seen from it; null while another race line comes before it, or it does not. */
  readonly finishAhead: () => FinishAhead | null;
  /** What the camera yaw follows: the player's setting for the vehicle's form, or the road as it turns by its handbrake. */
  readonly yawSource: () => CameraYawSource | 'ROAD';
}

/**
 * Browser camera following, one camera update per fixed step; the race owns mechanics, recovery and progress.
 * Recovery, a run rebuild and START reset the camera to its target.
 */
export function createDrivingLifecycle(cameraRig: CameraRig, options: DrivingLifecycleOptions) {
  const follow = () =>
    updateCamera(
      cameraRig,
      options.world(),
      options.observation(),
      options.cameraDefinition(),
      options.yawSource(),
      options.finishAhead(),
    );
  let camera = follow();
  function update(recovered = false): void {
    if (recovered) resetCameraRig(cameraRig);
    camera = follow();
  }
  function reset(): void {
    resetCameraRig(cameraRig);
    camera = follow();
  }
  return {
    get camera() {
      return camera;
    },
    /** Where the player's ears are: the point the camera follows once it has left the player, else null, at the player. */
    get listener() {
      return camera.follows === options.observation().course.s ? null : followedPoint(camera);
    },
    update,
    reset,
  };
}
