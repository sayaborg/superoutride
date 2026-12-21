import type { WheelSolveResult } from './tire-wheel.js';
import { contactForceWorld, momentAboutCg, type ContactObservation } from './vehicle-contact.js';
import { VEHICLE_GRAVITY, type BodyKinematics } from './vehicle-state.js';
import { add3, scale3, type Vec3 } from '../../core/vector3.js';
import type { CompiledVehicle } from './vehicle-definitions.js';
import { addTreadPush, clearTreadPush, createTreadPushWorkspace } from './tread-push.js';

export interface VehicleWrench {
  readonly force: Vec3;
  readonly moment: Vec3;
}

export function createWrenchWorkspace() {
  const v = () => ({ x: 0, y: 0, z: 0 });
  return {
    value: { force: v(), moment: v() },
    front: v(),
    rear: v(),
    a: v(),
    b: v(),
    c: v(),
    push: createTreadPushWorkspace(),
  };
}

/**
 * The single contact/aero/gravity/wheel-reaction/tread-push assembly, shared by protection and integration: every
 * force and moment on the body but the bump stops' and the barriers', each added once.
 */
export function evaluateVehicleWrench(
  compiledVehicle: CompiledVehicle,
  body: BodyKinematics,
  front: ContactObservation,
  rear: ContactObservation,
  frontWheel: WheelSolveResult,
  rearWheel: WheelSolveResult,
  workspace = createWrenchWorkspace(),
): VehicleWrench {
  const { a, b, c, value } = workspace;
  const frontForce = contactForceWorld(front, frontWheel.tire.fx, frontWheel.tire.fy, workspace.front);
  const rearForce = contactForceWorld(rear, rearWheel.tire.fx, rearWheel.tire.fy, workspace.rear);
  a.x = body.velocity.x;
  a.y = 0;
  a.z = body.velocity.z;
  const planarSpeed = Math.hypot(a.x, a.z);
  const aeroForce = scale3(a, -compiledVehicle.quadraticDrag * planarSpeed, a);
  b.x = 0;
  b.y = -compiledVehicle.mass * VEHICLE_GRAVITY;
  b.z = 0;
  add3(add3(frontForce, rearForce, c), add3(aeroForce, b, a), value.force);
  const contactMoment = add3(
    momentAboutCg(front, body.position, frontForce, a),
    momentAboutCg(rear, body.position, rearForce, b),
    c,
  );
  const wheelReaction = add3(
    scale3(front.wheelAxis, -compiledVehicle.frontStation.wheelInertia * frontWheel.omegaDot, a),
    scale3(rear.wheelAxis, -compiledVehicle.rearStation.wheelInertia * rearWheel.omegaDot, b),
    a,
  );
  add3(contactMoment, wheelReaction, value.moment);
  // The tires' treads, pushed aside, push back at each tire's place.
  const { push } = workspace;
  clearTreadPush(push);
  addTreadPush(front, body, push);
  addTreadPush(rear, body, push);
  add3(value.force, push.force, value.force);
  add3(value.moment, push.moment, value.moment);
  return value;
}
