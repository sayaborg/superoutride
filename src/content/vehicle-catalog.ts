import { admit, admitInSlices, requireAdmission, type AdmissionResult } from '../core/admission.js';
import { UNSLICED, type WorkSlices } from '../core/work-slices.js';
import { readVehicleSpriteSetDocument, vehicleSpriteSetDocumentSteps } from '../vehicle/vehicle-sprite-library.js';
import type { CompiledDrivingDefinition } from '../vehicle/compiled-driving-definition.js';
import {
  compileDrivingDocument,
  compileVehicleListingDocument,
  compileVehicleMechanicsDocument,
  pairVehicleDefinition,
  type CompiledVehicleDefinition,
} from '../vehicle/definition-document.js';
import type { ContentDelivery } from './content-delivery.js';
import { requireLoaded } from './content-load-error.js';
import { spriteSetFacts, type VehicleSpriteFacts, type VehicleSpriteSet } from '../vehicle/vehicle-sprite-set.js';
import { loadVehicleSpriteFacts } from './vehicle-sprite-index.js';
import { admitSingleDocument, type DocumentSource } from './document-catalog.js';
import type { EngineSoundCatalog } from './engine-sound-catalog.js';

/**
 * The vehicle sprite sets, one delivered file each, the set named by its manifest ID; each is admitted by its own rules
 * as it is read.
 */
export async function loadVehicleSpriteSets(content: ContentDelivery): Promise<VehicleSpriteSets> {
  const sets: Record<string, VehicleSpriteSet> = {};
  for (const { id, path, value } of await content.documents('vehicle-sprite-set'))
    sets[id] = requireLoaded(admit(path, () => readVehicleSpriteSetDocument(value, id).set));
  return Object.freeze(sets);
}

/** The vehicle sprite sets by set ID. */
export type VehicleSpriteSets = Readonly<Record<string, VehicleSpriteSet>>;

/**
 * The vehicle sprite set `id` alone, admitted by its own rules as it is read; with `slices`, its decoding and its
 * admission are units of their own, and its admission pauses between pictures.
 */
export async function loadVehicleSpriteSet(
  content: ContentDelivery,
  id: string,
  slices: WorkSlices = UNSLICED,
): Promise<VehicleSpriteSet> {
  const value = await content.json('vehicle-sprite-set', id);
  const { path } = content.manifest.files.find((file) => file.kind === 'vehicle-sprite-set' && file.id === id)!;
  if (slices.due()) await slices.pause();
  return requireLoaded(await admitInSlices(path, vehicleSpriteSetDocumentSteps(value, id), slices)).set;
}

/** The facts of `sets`, by set ID. */
export const spriteFactsOf = (sets: VehicleSpriteSets): VehicleSpriteFacts =>
  Object.freeze(Object.fromEntries(Object.entries(sets).map(([id, set]) => [id, spriteSetFacts(id, set)])));

/** The single driving definition's identifier: its file name and manifest ID. */
export const DRIVING_DEFINITION_ID = 'default';

/**
 * Admit the catalog from its sources, from the build's files or delivery's manifest alike: exactly one
 * driving definition, named `default`, and at least one vehicle. A vehicle is a listing, its identifier its file name,
 * and the mechanics document it names, which other listings may name too; a listing naming no mechanics document and a
 * mechanics document no listing names are rejected. Listings resolve against the sprite sets' facts and the
 * engine-sound catalog, and selection orders are unique.
 */
export function compileVehicleDefinitions(
  sprites: VehicleSpriteFacts,
  sounds: EngineSoundCatalog,
  drivingSources: readonly DocumentSource[],
  mechanicsSources: readonly DocumentSource[],
  listingSources: readonly DocumentSource[],
): AdmissionResult<VehicleDefinitions> {
  const single = admitSingleDocument(drivingSources, DRIVING_DEFINITION_ID, 'driving definition');
  if (!single.ok) return single;
  const driving = compileDrivingDocument(single.value.value, single.value.path, single.value.sha256);
  if (!driving.ok) return driving;
  const orders = new Set<number>(),
    driven = new Set<string>();
  const vehicles: CompiledVehicleDefinition[] = [];
  for (const file of listingSources) {
    const listing = compileVehicleListingDocument(file.value, file.path, sprites, sounds);
    if (!listing.ok) return listing;
    const { selectionOrder, mechanics: named } = listing.value.source;
    const mechanicsFile = mechanicsSources.find((source) => source.id === named);
    const catalogRules = admit(file.path, () => {
      requireAdmission(!!mechanicsFile, 'unresolved_reference', '/mechanics', `Unknown vehicle mechanics: ${named}`);
      requireAdmission(!orders.has(selectionOrder), 'duplicate_id', '/selectionOrder', 'Duplicate selection order');
    });
    if (!catalogRules.ok) return catalogRules;
    orders.add(selectionOrder);
    driven.add(named);
    // The compiled vehicle is the listing's: its ID is the listing's, whoever else drives the same mechanics.
    const mechanics = compileVehicleMechanicsDocument(
      mechanicsFile!.value,
      file.id,
      mechanicsFile!.path,
      mechanicsFile!.sha256,
    );
    if (!mechanics.ok) return mechanics;
    const vehicle = pairVehicleDefinition(mechanics.value, listing.value, file.path, {
      gears: '/visuals/gearNames',
      engineKind: '/metadata/engineKind',
      // The listing's sound names the cylinders the mechanics' displacement is shared among.
      displacement: '/sound',
    });
    if (!vehicle.ok) return vehicle;
    vehicles.push(vehicle.value);
  }
  const undriven = mechanicsSources.find((source) => !driven.has(source.id));
  const named = admit(undriven?.path ?? '', () =>
    requireAdmission(!undriven, 'unresolved_reference', '', `Expected a vehicle listing naming ${undriven?.id}`),
  );
  if (!named.ok) return named;
  const nonempty = admit('', () =>
    requireAdmission(vehicles.length > 0, 'invalid_value', '', 'Expected at least one vehicle definition'),
  );
  if (!nonempty.ok) return nonempty;
  vehicles.sort((a, b) => a.listing.selectionOrder - b.listing.selectionOrder);
  return Object.freeze({
    ok: true as const,
    value: Object.freeze({ vehicles: Object.freeze(vehicles), driving: driving.value }),
  });
}

/**
 * Transport verifies every payload SHA before either admission boundary sees decoded content. Listings resolve against
 * the sprite index's facts; no set is read.
 */
export async function loadVehicleDefinitions(
  content: ContentDelivery,
  sounds: EngineSoundCatalog,
): Promise<VehicleDefinitions> {
  const sprites = await loadVehicleSpriteFacts(content);
  const driving = await content.documents('driving'),
    vehicles = await content.documents('vehicle'),
    listings = await content.documents('vehicle-listing');
  return requireLoaded(compileVehicleDefinitions(sprites, sounds, driving, vehicles, listings));
}
export interface VehicleDefinitions {
  readonly vehicles: readonly CompiledVehicleDefinition[];
  readonly driving: CompiledDrivingDefinition;
}
