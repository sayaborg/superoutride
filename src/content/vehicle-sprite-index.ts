import {
  admit,
  readArray,
  readDocument,
  readIdentified,
  readNumber,
  readRecord,
  readString,
  requireAdmission,
  type AdmissionResult,
} from '../core/admission.js';
import { MOST_VEHICLE_COLORS } from '../vehicle/vehicle-sprite-library.js';
import {
  spriteSetFacts,
  type VehicleSpriteFacts,
  type VehicleSpriteSet,
  type VehicleSpriteSetFacts,
} from '../vehicle/vehicle-sprite-set.js';
import type { ContentManifest } from './content-manifest.js';
import type { ContentDelivery } from './content-delivery.js';
import { admitProduct } from './delivered-product.js';

export const VEHICLE_SPRITE_INDEX_FORMAT = Object.freeze({
  format: 'superoutride.vehicle-sprite-index',
  version: 1,
} as const);
/** The vehicle sprite index's manifest ID. */
export const VEHICLE_SPRITE_INDEX_ID = 'sprites';

/**
 * The vehicle sprite index's document: each delivered set's facts, in the order given
 * ([Image assets](../../docs/image-assets.md#vehicle-sprite-index)).
 */
export const vehicleSpriteIndexDocument = (sets: Readonly<Record<string, VehicleSpriteSet>>) => ({
  ...VEHICLE_SPRITE_INDEX_FORMAT,
  sets: Object.entries(sets).map(([id, set]) => spriteSetFacts(id, set)),
});

/** Admit a vehicle sprite index against `manifest`: every delivered set indexed once, and no other. */
export function readVehicleSpriteIndex(
  manifest: ContentManifest,
  input: unknown,
  document = '',
): AdmissionResult<VehicleSpriteFacts> {
  return admit(document, () => {
    const data = readDocument(
      input,
      ['format', 'version', 'sets'],
      VEHICLE_SPRITE_INDEX_FORMAT.format,
      VEHICLE_SPRITE_INDEX_FORMAT.version,
    );
    const delivered = manifest.files.filter((file) => file.kind === 'vehicle-sprite-set').map((file) => file.id);
    const sets = readIdentified(data.sets, '/sets', (value, at): VehicleSpriteSetFacts => {
      const entry = readRecord(value, at, ['id', 'colors', 'bankVariants']);
      const id = readString(entry.id, `${at}/id`);
      requireAdmission(delivered.includes(id), 'invalid_value', `${at}/id`, `Sprite set ${id} is not delivered`);
      const colors = readArray(entry.colors, `${at}/colors`, (color, c) => readString(color, c), {
        min: 1,
        max: MOST_VEHICLE_COLORS,
      });
      requireAdmission(
        new Set(colors).size === colors.length,
        'invalid_value',
        `${at}/colors`,
        'A set names each color once',
      );
      const bankVariants = readNumber(entry.bankVariants, `${at}/bankVariants`, { min: 1, integer: true });
      return Object.freeze({ id, colors, bankVariants });
    });
    requireAdmission(
      sets.length === delivered.length,
      'invalid_value',
      '/sets',
      'Every delivered sprite set must be indexed',
    );
    return Object.freeze(Object.fromEntries(sets.map((set) => [set.id, set])));
  });
}

/** The delivered sprite sets' facts, from the index alone: no set is read. */
export function loadVehicleSpriteFacts(content: ContentDelivery): Promise<VehicleSpriteFacts> {
  return admitProduct(content, 'vehicle-sprite-index', VEHICLE_SPRITE_INDEX_ID, async (value, document) =>
    readVehicleSpriteIndex(content.manifest, value, document),
  );
}
