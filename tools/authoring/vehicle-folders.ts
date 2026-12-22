import { admit, readString, requireAdmission } from '../../src/core/admission.js';
import { ContentLoadError, requireLoaded } from '../../src/content/content-load-error.js';
import { authoredDocumentSource, type DocumentSource } from '../../src/content/document-catalog.js';
import { compileVehicleMechanicsDocument } from '../../src/vehicle/definition-document.js';
import { readIfPresent, type ContentStore } from './content-store.js';
import { parseJson } from './parse-json.js';
import { completeMechanics, completeVehicleMechanics } from './vehicle-tunes.js';

/**
 * A vehicle is one folder, `content/vehicles/<ID>/`, its name the vehicle's ID and every file's name fixed: its
 * `listing.json`, and what is its own of its `mechanics.json` (complete, or a tune), its engine sound `sound.json`,
 * and the recipe of its sprite set `pictures.json`.
 */
export const VEHICLES_DIRECTORY = 'vehicles';
export type VehicleDocument = 'listing' | 'mechanics' | 'sound' | 'pictures';
export type VehicleFile = `${VehicleDocument}.json`;

const VEHICLE_FILES: ReadonlySet<string> = new Set<VehicleFile>([
  'listing.json',
  'mechanics.json',
  'sound.json',
  'pictures.json',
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

/** Each vehicle's own `document`, under its ID, as it is written. */
export async function readVehicleDocuments(
  store: ContentStore,
  document: VehicleDocument,
): Promise<readonly DocumentSource[]> {
  const sources: DocumentSource[] = [];
  for (const id of await vehiclesWith(store, document)) sources.push((await readVehicleDocument(store, id, document))!);
  return sources;
}

/** Vehicle `id`'s own `document` as it is written, or null where its folder has none; no other vehicle's is read. */
export async function readVehicleDocument(
  store: ContentStore,
  id: string,
  document: VehicleDocument,
): Promise<DocumentSource | null> {
  const path = vehiclePath(id, `${document}.json`),
    bytes = await readIfPresent(store, path);
  return bytes && authoredDocumentSource(id, `content/${path}`, parseJson(bytes, `content/${path}`));
}

/**
 * Every vehicle's listing and every mechanics document, each complete, as the catalog admits them and a build delivers
 * them. One vehicle alone has the recipe of a sprite set, however many name the set.
 */
export async function readVehicleCatalog(store: ContentStore) {
  const listings = await Promise.all((await readVehicleDocuments(store, 'listing')).map(completeVehicleListing));
  const makers = new Map<unknown, string>();
  for (const id of await vehiclesWith(store, 'pictures')) {
    const set = spriteSetOf(listings.find((listing) => listing.id === id)!.value),
      other = makers.get(set);
    // A listing that names no set is its own admission's to refuse.
    if (set === undefined) continue;
    requireLoaded(
      admit(`content/${vehiclePath(id, 'pictures.json')}`, () =>
        requireAdmission(other === undefined, 'duplicate_id', '', `${other} already makes ${id}'s sprite set, ${set}`),
      ),
    );
    makers.set(set, id);
  }
  return {
    listings,
    mechanics: requireLoaded(await completeVehicleMechanics(await readVehicleDocuments(store, 'mechanics'))),
  };
}

/** The sprite set a listing names, as it is written. */
const spriteSetOf = (listing: unknown) =>
  (listing as { visuals?: { spriteSet?: unknown } | null } | null)?.visuals?.spriteSet;

/**
 * What vehicle `id`'s pictures are made from, each file read because the one before names it: its listing, the
 * mechanics that names (its own, or another vehicle's), a tune's base, and its recipe. Of the listing only the set and
 * the mechanics' name are admitted, its other facts being the catalog's to admit; no other vehicle is read, so another
 * left half made stops nothing. A shared file that is refused says by which files it was reached.
 */
export async function readPictureParts(store: ContentStore, id: string) {
  const written = await readVehicleDocument(store, id, 'listing');
  if (!written) throw new RangeError(`${id} is not a vehicle: content/${vehiclePath(id, 'listing.json')} is absent`);
  const listing = await completeVehicleListing(written);
  const recipe = await readVehicleDocument(store, id, 'pictures');
  if (!recipe) throw new RangeError(`${id} has no recipe of its own: content/${vehiclePath(id, 'pictures.json')}`);
  const { set, driven } = requireLoaded(
    admit(listing.path, () => ({
      set: readString(spriteSetOf(listing.value), '/visuals/spriteSet'),
      driven: readString((listing.value as { mechanics?: unknown }).mechanics, '/mechanics'),
    })),
  );
  const route = [listing.path];
  try {
    const source = await readVehicleDocument(store, driven, 'mechanics');
    if (!source) requireLoaded(admit(listing.path, () => unknownMechanics(driven)));
    route.push(source!.path);
    const mechanics = requireLoaded(
      await completeMechanics(source!, (base) => {
        route.push(`content/${vehiclePath(base, 'mechanics.json')}`);
        return readVehicleDocument(store, base, 'mechanics');
      }),
    );
    return {
      set,
      recipe,
      mechanics: requireLoaded(compileVehicleMechanicsDocument(mechanics.value, id, mechanics.path, mechanics.sha256))
        .source,
    };
  } catch (error) {
    if (!(error instanceof ContentLoadError)) throw error;
    throw new ContentLoadError(
      error.diagnostics.map((diagnostic) => ({
        ...diagnostic,
        message: `${diagnostic.message} (${route.join(' > ')})`,
      })),
    );
  }
}

const unknownMechanics = (id: string) =>
  requireAdmission(false, 'unresolved_reference', '/mechanics', `Unknown vehicle mechanics: ${id}`);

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
