import { UNSLICED, type WorkSlices } from '../core/work-slices.js';
import type { ContentDelivery } from '../content/content-delivery.js';
import { loadVehicleSpriteSet } from '../content/vehicle-catalog.js';
import type { VehicleSpriteSet } from '../vehicle/vehicle-sprite-set.js';

/**
 * The page's vehicle sprite sets ([Browser](../../docs/specifications/browser.md#vehicle-sprite-sets)): none at
 * startup, each read when first needed, its admission in its own `slices`, and held for the page's life. A failed
 * reading holds nothing, and the next that needs the set reads it again.
 */
export function createPageSpriteSets(content: ContentDelivery, slices: () => WorkSlices = () => UNSLICED) {
  const held = new Map<string, VehicleSpriteSet>();
  const reading = new Map<string, Promise<void>>();
  const readOne = (id: string) => {
    let read = reading.get(id);
    if (!read) {
      read = loadVehicleSpriteSet(content, id, slices()).then((set) => void held.set(id, set));
      reading.set(id, read);
      read.catch(() => reading.delete(id));
    }
    return read;
  };
  return Object.freeze({
    /** The set `id` once read, else null. */
    held: (id: string): VehicleSpriteSet | null => held.get(id) ?? null,
    /** The set `id`, which must be read: what draws a run's vehicles has read their sets first. */
    of(id: string): VehicleSpriteSet {
      const set = held.get(id);
      if (!set) throw new Error(`Vehicle sprite set ${id} is drawn before it is read`);
      return set;
    },
    /** Read the sets `ids` not yet held; resolves once every one is held. */
    async read(ids: readonly string[]): Promise<void> {
      await Promise.all(ids.map(readOne));
    },
  });
}
export type PageSpriteSets = ReturnType<typeof createPageSpriteSets>;
