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

const vector = () => ({ x: 0, y: 0, z: 0 });

export function createWrenchWorkspace() {
  return {
    value: { force: vector(), moment: vector() },
    front: vector(),
    rear: vector(),
    a: vector(),
    b: vector(),
    c: vector(),
  };
}

/** What acts on a body through a substep whatever its wheels do: its drag and gravity, and its treads' push. */
export function createSteadyLoads() {
  return { dragAndGravity: vector(), push: createTreadPushWorkspace() };
}
export type SteadyLoads = ReturnType<typeof createSteadyLoads>;

/** Write to `out` the substep's steady loads, and on each tire's ground the mass it pushes aside. */
export function readSteadyLoads(
  compiledVehicle: CompiledVehicle,
  body: BodyKinematics,
  front: ContactObservation,
  rear: ContactObservation,
  out: SteadyLoads,
): SteadyLoads {
  const { dragAndGravity, push } = out;
  const { x, z } = body.velocity;
  const drag = -compiledVehicle.quadraticDrag * Math.hypot(x, z);
  dragAndGravity.x = x * drag;
  dragAndGravity.y = -compiledVehicle.mass * VEHICLE_GRAVITY;
  dragAndGravity.z = z * drag;
  // The tires' treads, pushed aside, push back at each tire's place.
  clearTreadPush(push);
  addTreadPush(front, body, push);
  addTreadPush(rear, body, push);
  return out;
}

/**
 * The single contact/aero/gravity/wheel-reaction/tread-push assembly, shared by protection and integration: every
 * force and moment on the body but the bump stops' and the barriers', each added once. The `steady` loads are the
 * substep's; the wheels' are the trial's.
 */
export function evaluateVehicleWrench(
  compiledVehicle: CompiledVehicle,
  body: BodyKinematics,
  front: ContactObservation,
  rear: ContactObservation,
  { dragAndGravity, push }: SteadyLoads,
  frontWheel: WheelSolveResult,
  rearWheel: WheelSolveResult,
  workspace = createWrenchWorkspace(),
): VehicleWrench {
  const { a, b, c, value } = workspace;
  const frontForce = contactForceWorld(front, frontWheel.tire.fx, frontWheel.tire.fy, workspace.front);
  const rearForce = contactForceWorld(rear, rearWheel.tire.fx, rearWheel.tire.fy, workspace.rear);
  add3(add3(add3(frontForce, rearForce, c), dragAndGravity, c), push.force, value.force);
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
  add3(add3(contactMoment, wheelReaction, c), push.moment, value.moment);
  return value;
}
