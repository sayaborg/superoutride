import type { DrivingInput } from '../vehicle/driving-input.js';

/**
 * m/s: the speed at which a driver stopping at a finish with a `handbrake` pulls it. Every vehicle, whichever wheels its
 * engine drives, turns more than a quarter round from it, and none farther aside than half its road (K, 2026-12-31).
 */
const HANDBRAKE_SPEED = 12;

const turning = (steering: number): DrivingInput =>
  Object.freeze({ steering, throttle: false, brake: false, handbrake: true });
const LEFT = turning(-1),
  RIGHT = turning(1);
/** Turned to face back, it brakes every wheel, and slides to rest as it turns on. */
const SLIDING: DrivingInput = Object.freeze({ steering: 0, throttle: false, brake: true, handbrake: true });

/**
 * A driver stopping by the handbrake, turned round: its input from `HANDBRAKE_SPEED` down, null until then. While the
 * vehicle faces on along the road it steers with the rear wheels locked, to the side with more road; the vehicle's own
 * mechanics turn it.
 */
export function createHandbrakeTurn() {
  let side: DrivingInput | null = null;
  let input: DrivingInput | null = null;
  return Object.freeze({
    /** This step's input; null until it pulls the handbrake. */
    get input() {
      return input;
    },
    /** One step: the vehicle's `speed`, m/s, its heading from the road's (`turned`, radians) and its lateral from the road's middle. */
    step(speed: number, turned: number, aside: number) {
      if (side === null && speed < HANDBRAKE_SPEED) side = aside > 0 ? LEFT : RIGHT;
      input = side && (Math.cos(turned) > 0 ? side : SLIDING);
    },
  });
}
