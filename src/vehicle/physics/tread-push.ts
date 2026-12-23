import { TREAD_TIRE_WIDTH } from '../../course/surface-material.js';
import { add3, cross3, dot3, scale3, sub3 } from '../../core/vector3.js';
import type { ContactObservation } from './vehicle-contact.js';
import type { BodyKinematics } from './vehicle-state.js';

const vector = () => ({ x: 0, y: 0, z: 0 });

/** `force` and `moment` are the one wrench `addTreadPush` sums into; the rest are its temporaries. */
export function createTreadPushWorkspace() {
  return { force: vector(), moment: vector(), arm: vector(), point: vector(), velocity: vector(), a: vector() };
}

/**
 * Adds to `workspace`'s `force` and `moment` (about the body's centre) what `contact`'s tires push their treads' layers
 * aside with ([Treads](../../../docs/specifications/content-and-gameplay.md#treads)): a loaded tire on a tread in a
 * layer of depth `d` and density `ρ` meets `½ ρ v² w d` (`w` TREAD_TIRE_WIDTH) at its place, against its velocity `v`
 * over the ground there, the part along the ground, and pushes aside the mass `ρ w d v` a second
 * (`TireGround.pushedMass`).
 */
export function addTreadPush(
  contact: ContactObservation,
  body: BodyKinematics,
  workspace: ReturnType<typeof createTreadPushWorkspace>,
): void {
  if (!contact.forceTransmitting) return;
  const { force, moment, arm, point, velocity, a } = workspace;
  const normal = contact.surface.normal;
  for (const tire of contact.tires) {
    const layer = tire.tread?.material.tread;
    if (!layer) continue;
    // The tire's place, beside the contact along the body's right, and its velocity there; the part along the ground.
    add3(contact.contactPoint, scale3(body.right, tire.lateral, a), point);
    sub3(point, body.position, arm);
    add3(body.velocity, cross3(body.omegaWorld, arm, a), velocity);
    sub3(velocity, scale3(normal, dot3(velocity, normal), a), velocity);
    const speed = Math.sqrt(dot3(velocity, velocity));
    if (!(speed > 0)) continue;
    tire.pushedMass = layer.density * speed * TREAD_TIRE_WIDTH * layer.depth;
    // −½ (ρ |v| w d) v: the force's size ½ ρ v² w d against the velocity.
    const push = scale3(velocity, -0.5 * tire.pushedMass, a);
    add3(force, push, force);
    add3(moment, cross3(arm, push, point), moment);
  }
}

/** Clears `workspace`'s wrench for the next substep. */
export function clearTreadPush({ force, moment }: ReturnType<typeof createTreadPushWorkspace>): void {
  force.x = force.y = force.z = 0;
  moment.x = moment.y = moment.z = 0;
}
