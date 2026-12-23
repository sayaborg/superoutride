import type { DrivingInput } from '../vehicle/driving-input.js';
import type { DrivingInputPublisher } from './driving-input-publisher.js';
import type { InputOwner } from './input-owner.js';
import { GamepadInput } from './gamepad-input.js';
import type { GamepadReading } from './gamepads.js';
import { KeyboardInput } from './keyboard-input.js';
import { PedalInputArbiter } from './pedal-input-arbiter.js';
import { SteeringInputArbiter } from './steering-input-arbiter.js';
import { TouchInput, type TouchArea, type TouchObservation } from './touch-input.js';
import type { TouchPointers } from './touch-pointers.js';

const NEUTRAL_DRIVING_INPUT: Readonly<DrivingInput> = Object.freeze({
  steering: 0,
  throttle: false,
  brake: false,
  handbrake: false,
  steeringApplyMethod: 'RATE_LIMITED',
  pedalApplyMethod: 'RATE_LIMITED',
});

/**
 * The one driving-input authority: it owns the steering and pedal arbiters, suspension, resets and the
 * final sample, and the handbrake's holders. Adapters publish through it and keep only their local held state.
 */
export class InputManager {
  private readonly pedals = new PedalInputArbiter();
  private readonly steering = new SteeringInputArbiter();
  private readonly handbrake = new Set<InputOwner>();
  private readonly touchInput: TouchInput;
  private readonly gamepadInput: GamepadInput;
  private suspended = false;
  private last: Readonly<DrivingInput> = NEUTRAL_DRIVING_INPUT;

  constructor(target: Window, pointers: TouchPointers, gamepads: GamepadReading, touchArea: () => TouchArea) {
    const publisher: DrivingInputPublisher = {
      setSteering: (owner, value) => this.accept(() => this.steering.set(owner, value)),
      releaseSteering: (owner) => this.accept(() => this.steering.release(owner)),
      setPedal: (owner, pedal, request) => this.accept(() => this.pedals.set(owner, pedal, request)),
      releasePedal: (owner) => this.accept(() => this.pedals.release(owner)),
      holdHandbrake: (owner) => this.accept(() => this.handbrake.add(owner)),
      releaseHandbrake: (owner) => this.accept(() => this.handbrake.delete(owner)),
    };
    new KeyboardInput(target, publisher);
    this.touchInput = new TouchInput(pointers, publisher, touchArea);
    this.gamepadInput = new GamepadInput(gamepads, publisher);
    // Blur is not a run-state fact; the run state suspends input for pause, hiding and finish.
    target.addEventListener('blur', () => this.reset());
  }

  /** The latest final sample; neutral after a reset. */
  get lastSample(): Readonly<DrivingInput> {
    return this.last;
  }

  /** The touch pointers' observation for the shell's indicators. */
  get touch(): TouchObservation {
    return this.touchInput.observation;
  }

  /** Suspension resets every input and rejects publications until resumed. */
  setSuspended(suspended: boolean): void {
    this.suspended = suspended;
    if (suspended) this.reset();
  }

  /**
   * Take the step's gamepad reading, then build one final sample from the arbiters; each apply method is the winning
   * owner's, else RATE_LIMITED.
   */
  sample(): Readonly<DrivingInput> {
    this.gamepadInput.poll();
    const steering = this.steering.sample(),
      pedal = this.pedals.sample();
    this.last = Object.freeze({
      steering: steering?.value ?? 0,
      throttle: pedal?.pedal === 'throttle' ? pedal.request : false,
      brake: pedal?.pedal === 'brake' ? pedal.request : false,
      handbrake: this.handbrake.size > 0,
      steeringApplyMethod: steering?.owner.applyMethod ?? 'RATE_LIMITED',
      pedalApplyMethod: pedal?.owner.applyMethod ?? 'RATE_LIMITED',
    });
    return this.last;
  }

  private accept(publish: () => void): boolean {
    if (this.suspended) return false;
    publish();
    return true;
  }

  /** Reset the arbiters, the adapters' held state and the final sample to neutral. */
  reset(): void {
    this.steering.reset();
    this.pedals.reset();
    this.handbrake.clear();
    this.touchInput.reset();
    this.gamepadInput.reset();
    this.last = NEUTRAL_DRIVING_INPUT;
  }
}
