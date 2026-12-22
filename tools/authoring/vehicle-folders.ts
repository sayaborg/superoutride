import { admit, requireAdmission } from '../../src/core/admission.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { authoredDocumentSource, type DocumentSource } from '../../src/content/document-catalog.js';
import type { ContentStore } from './content-store.js';
import { completeVehicleMechanics } from './vehicle-tunes.js';

/**
 * A vehicle is one folder, `content/vehicles/<ID>/`, its name the vehicle's ID and every file's name fixed: its
 * `listing.json`, and what is its own of its `mechanics.json` (complete, or a tune), its engine sound `sound.json`,
 * and the recipe of its sprite set `pictures.json` with the four views `pictures-<view>.png` a recipe may draw from.
 */
export const VEHICLES_DIRECTORY = 'vehicles';
export const VEHICLE_VIEWS = ['front', 'side', 'rear', 'top'] as const;
export type VehicleView = (typeof VEHICLE_VIEWS)[number];
export type VehicleDocument = 'listing' | 'mechanics' | 'sound' | 'pictures';
export type VehicleFile = `${VehicleDocument}.json` | `pictures-${VehicleView}.png`;

const VEHICLE_FILES: ReadonlySet<string> = new Set<VehicleFile>([
  'listing.json',
  'mechanics.json',
  'sound.json',
  'pictures.json',
  ...VEHICLE_VIEWS.map((view) => `pictures-${view}.png` as const),
]);

/** The path of a vehicle's file under `content/`. */
export const vehiclePath = (id: string, file: VehicleFile) => `${VEHICLES_DIRECTORY}/${id}/${file}`;

/** The ID of the vehicle whose listing lies at `path` under `content/`, else null. */
export const vehicleIdOfPath = (path: string) => /^vehicles\/([^/]+)\/listing\.json$/.exec(path)?.[1] ?? null;

/**
 * The IDs of the vehicles that have `document`, sorted. A file under `content/vehicles/` that is none of a vehicle's is
 * refused, and so is a folder without a listing.
 */
async function vehiclesWith(store: ContentStore, document: VehicleDocument): Promise<string[]> {
  const paths = await store.paths(VEHICLES_DIRECTORY),
    listed = new Set(paths.map(vehicleIdOfPath));
  for (const path of paths) {
    const [, id, file, ...below] = path.split('/');
    requireLoaded(
      admit(`content/${path}`, () => {
        requireAdmission(
          file !== undefined && !below.length && VEHICLE_FILES.has(file),
          'invalid_value',
          '',
          `Expected a vehicle's file, content/vehicles/<ID>/ and one of ${[...VEHICLE_FILES].join(', ')}`,
        );
        requireAdmission(listed.has(id!), 'unresolved_reference', '', `Expected ${id}'s listing.json beside it`);
      }),
    );
  }
  return paths.filter((path) => path.endsWith(`/${document}.json`)).map((path) => path.split('/')[1]!);
}

/** Each vehicle's own `document`, under its ID, as it is written; `parse` reads a file's JSON. */
export async function readVehicleDocuments(
  store: ContentStore,
  document: VehicleDocument,
  parse: (bytes: Uint8Array, path: string) => unknown,
): Promise<readonly DocumentSource[]> {
  const sources: DocumentSource[] = [];
  for (const id of await vehiclesWith(store, document)) {
    const path = vehiclePath(id, `${document}.json`);
    sources.push(await authoredDocumentSource(id, `content/${path}`, parse(await store.read(path), `content/${path}`)));
  }
  return sources;
}

/** Every vehicle's listing and every mechanics document, each complete, as the catalog admits them and a build delivers them. */
export async function readVehicleCatalog(store: ContentStore, parse: (bytes: Uint8Array, path: string) => unknown) {
  return {
    listings: await Promise.all((await readVehicleDocuments(store, 'listing', parse)).map(completeVehicleListing)),
    mechanics: requireLoaded(await completeVehicleMechanics(await readVehicleDocuments(store, 'mechanics', parse))),
  };
}

/**
 * A listing complete: it names a vehicle's mechanics or sound, by that vehicle's ID, only where they are another's;
 * what it leaves out is its own, which is delivered under its own ID. Naming itself is refused: one way to write it.
 */
async function completeVehicleListing(source: DocumentSource): Promise<DocumentSource> {
  const { id, path, value } = source;
  // What is no object is the listing's own admission's to refuse.
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return source;
  const listing = value as Record<string, unknown>;
  requireLoaded(
    admit(path, () => {
      for (const field of ['mechanics', 'sound'])
        requireAdmission(
          listing[field] !== id,
          'invalid_value',
          `/${field}`,
          `Expected another vehicle's; ${id}'s own is not named`,
        );
    }),
  );
  const { format, version, form, selectionOrder, mechanics = id, visuals, sound = id, ...rest } = listing;
  return authoredDocumentSource(id, path, {
    ...{ format, version, form, selectionOrder, mechanics, visuals, sound },
    ...rest,
  });
}
