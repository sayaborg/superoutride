import { clampSteering } from '../vehicle/driving-input.js';
import type { InputOwner } from './input-owner.js';

/** The steering's owner and its value. */
export interface ActiveSteering {
  readonly owner: InputOwner;
  readonly value: number;
}

/**
 * Device-independent single-owner steering authority. A new owner publication supersedes the
 * previous owner; releasing that active owner returns to neutral and never revives a superseded
 * owner. Owners publish any finite value, clamped to [-1,+1].
 */
export class SteeringInputArbiter {
  private active: ActiveSteering | null = null;

  set(owner: InputOwner, value: number): void {
    this.active = { owner, value: clampSteering(value) };
  }

  release(owner: InputOwner): void {
    if (this.active?.owner === owner) this.active = null;
  }

  /** The owner and its value; null without one. */
  sample(): ActiveSteering | null {
    return this.active;
  }

  reset(): void {
    this.active = null;
  }
}
