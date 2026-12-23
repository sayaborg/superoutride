import { normalizedPedalRequest, type PedalRequest } from '../vehicle/driving-input.js';
import type { InputOwner } from './input-owner.js';

export type PedalChannel = 'throttle' | 'brake';

/** A held owner's pedal and its request. */
export interface HeldPedal {
  readonly owner: InputOwner;
  readonly pedal: PedalChannel;
  readonly request: PedalRequest;
}

/**
 * Device-independent held-owner arbitration. The most recently activated owner that remains held
 * wins; releasing it reveals the next-most-recent held owner without manufacturing another press.
 * An owner is held from its first set until its release, even at exact zero, so a touch origin is a
 * real neutral authority rather than revealing an older owner. A held owner keeps its place when it
 * sets again; a new owner is the latest.
 */
export class PedalInputArbiter {
  /** In the order the owners were activated: a map keeps a key's place when its value is set again. */
  private readonly heldOwners = new Map<InputOwner, HeldPedal>();

  set(owner: InputOwner, pedal: PedalChannel, request: PedalRequest): void {
    normalizedPedalRequest(request);
    this.heldOwners.set(owner, { owner, pedal, request });
  }

  release(owner: InputOwner): void {
    this.heldOwners.delete(owner);
  }

  /** The latest owner still held, with its pedal and request; null without one. */
  sample(): HeldPedal | null {
    return [...this.heldOwners.values()].at(-1) ?? null;
  }

  reset(): void {
    this.heldOwners.clear();
  }
}
