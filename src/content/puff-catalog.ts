import {
  admit,
  admitDomain,
  AdmissionError,
  DefinitionDomainError,
  deepFreeze,
  readDictionary,
  readDocument,
  readNumber,
  readRecord,
  readString,
  relativePointer,
  requireAdmission,
  type AdmissionResult,
} from '../core/admission.js';
import { readRgb555 } from '../image/rgb555.js';
import { puffPictures, puffPictureTexels } from '../image/puff-pictures.js';
import type { ContentDelivery } from './content-delivery.js';
import { UNSLICED, type WorkSlices } from '../core/work-slices.js';
import { requireLoaded } from './content-load-error.js';
import { admitSingleDocument, type DocumentSource } from './document-catalog.js';

/** The single puff document's identifier: its file name and manifest ID. */
export const PUFFS_ID = 'default';
export const PUFFS_FORMAT = 'superoutride.puffs';
export const PUFFS_VERSION = 5;

/** How every puff of a kind moves, grows and ends ([Puffs](../../docs/puffs.md#flight)). */
export interface PuffMotion {
  /** The angle the tread turns past the contact patch before a puff leaves it, in degrees. */
  readonly releaseDegrees: number;
  /** The time constant of still air's hold on a puff, in seconds. */
  readonly responseSeconds: number;
  /** The vertical speed a puff settles to, up positive, in m/s. */
  readonly riseMps: number;
  /** A puff's diameter when it is thrown, in metres. */
  readonly startDiameterMeters: number;
  /** How fast a puff's diameter grows, in m/s. */
  readonly growthMps: number;
  /** A puff's life, in seconds. */
  readonly lifeSeconds: number;
}

/** How a kind's pictures are baked: how many particles one puff holds and each dot's side in texels. */
export interface PuffLook {
  readonly particles: number;
  /** A dot's side in texels at 40 texels per metre. */
  readonly dotTexels: number;
}

/**
 * A kind of puff as its document writes it: its motion, its look and its own color (RGB555), which a kind a wearing side
 * or an event throws has and a kind the ground throws has not: that one takes the ground's. Its pictures are baked from
 * its look and the diameters its motion passes through.
 */
export interface PuffKindRecord extends PuffMotion, PuffLook {
  readonly color?: number;
}

/** What wears and throws: the kind of puff and the joules of lost work per puff. */
export interface PuffThrowRecord {
  readonly kind: string;
  readonly joulesPerPuff: number;
}

/**
 * What soft ground throws: its kind, the joules of lost work per puff, and the kilograms per puff of the layer a tire
 * pushes aside where it lies as a tread.
 */
export interface PuffGroundRecord extends PuffThrowRecord {
  readonly kilogramsPerPuff: number;
}

/** An event's puff: the kind one event throws. */
export interface PuffEventRecord {
  readonly kind: string;
}

/** The sides that touch the ground: a tire and the body. */
export const PUFF_SIDES = Object.freeze(['tire', 'body'] as const);
export type PuffSide = (typeof PUFF_SIDES)[number];
/** The events that throw one puff each: the exhaust's. */
export const PUFF_EVENTS = Object.freeze(['exhaust'] as const);
export type PuffEvent = (typeof PUFF_EVENTS)[number];

/**
 * The `superoutride.puffs` document, what the DEV export saves: how far flying ground's color goes toward white; the
 * kinds; per surface material, null for hard ground or what its soft ground throws; what each touching side throws where
 * the ground is hard; and what each event throws.
 */
export interface PuffDocument {
  readonly format: typeof PUFFS_FORMAT;
  readonly version: typeof PUFFS_VERSION;
  /** The share of the way from the ground's drawn color to white that flying ground takes: [0, 1]. */
  readonly groundTowardWhite: number;
  readonly kinds: Readonly<Record<string, PuffKindRecord>>;
  readonly surfaces: Readonly<Record<string, PuffGroundRecord | null>>;
  readonly sides: Readonly<Record<PuffSide, PuffThrowRecord>>;
  readonly events: Readonly<Record<PuffEvent, PuffEventRecord>>;
}

/** The admitted puffs. */
export interface CompiledPuffs {
  readonly source: PuffDocument;
}

/**
 * The range of each number of the document, both ends admitted: author's values about what a puff can be, within which
 * its flight, what a contact carries and what its pictures take stay finite and small.
 */
export const PUFF_RANGES = deepFreeze({
  groundTowardWhite: [0, 1],
  releaseDegrees: [0, 89],
  responseSeconds: [0.001, 60],
  riseMps: [-50, 50],
  startDiameterMeters: [0.05, 10],
  growthMps: [0, 20],
  lifeSeconds: [0.01, 60],
  particles: [1, 1000],
  dotTexels: [1, 16],
  joulesPerPuff: [1, 1e9],
  kilogramsPerPuff: [0.001, 1e6],
} as const satisfies Record<string, readonly [least: number, most: number]>);
type PuffNumber = keyof typeof PUFF_RANGES;
const COUNTS: readonly PuffNumber[] = ['particles', 'dotTexels'];
const KIND_NUMBERS = [
  'releaseDegrees',
  'responseSeconds',
  'riseMps',
  'startDiameterMeters',
  'growthMps',
  'lifeSeconds',
  'particles',
  'dotTexels',
] as const satisfies readonly PuffNumber[];
/**
 * The most texels the pictures of all the kinds a document throws hold together, and so of one kind alone: an author's
 * value for memory and the time to bake them.
 */
export const PUFF_TEXELS = 2 ** 22;

/** The one check of the document's number `field`, which admission and DEV share: its range, and whole for a count. */
export function checkPuffNumber(field: PuffNumber, value: number): void {
  const [least, most] = PUFF_RANGES[field];
  if (!(value >= least && value <= most))
    throw new DefinitionDomainError(field, `${field} lies within [${least}, ${most}]`);
  if (COUNTS.includes(field) && !Number.isInteger(value))
    throw new DefinitionDomainError(field, `${field} is a whole number`);
}

/** The one check of a kind, which admission and DEV share: its numbers, and the texels its pictures would take. */
export function checkPuffKind(kind: PuffKindRecord): void {
  for (const field of KIND_NUMBERS) checkPuffNumber(field, kind[field]);
  if (puffPictureTexels(kind) > PUFF_TEXELS)
    throw new DefinitionDomainError('growthMps', `A kind's pictures hold at most ${PUFF_TEXELS} texels`);
}

/** The kinds the document throws, each once: its surfaces', its sides' and its events'. */
const thrownKinds = ({ surfaces, sides, events }: Pick<PuffDocument, 'surfaces' | 'sides' | 'events'>) =>
  new Set(
    [surfaces, sides, events].flatMap((records) => Object.values(records).flatMap((record) => record?.kind ?? [])),
  );

/**
 * Admit the `superoutride.puffs` document against the material catalog's IDs: exactly one record per
 * material; every kind a surface names without a color of its own, and every kind a side or an event names with one.
 * `checkPuffNumber` and `checkPuffKind` alone validate the values.
 */
export function compilePuffDocument(
  value: unknown,
  path: string,
  materialIds: readonly string[],
): AdmissionResult<CompiledPuffs> {
  return admit(path, () => {
    const v = readDocument(
      value,
      ['format', 'version', 'groundTowardWhite', 'kinds', 'surfaces', 'sides', 'events'],
      PUFFS_FORMAT,
      PUFFS_VERSION,
    );
    const numberAt = (record: Record<string, unknown>, field: PuffNumber, at: string) => {
      const number = readNumber(record[field], `${at}/${field}`);
      admitDomain(
        () => checkPuffNumber(field, number),
        () => relativePointer(field, at),
      );
      return number;
    };
    const kinds = readDictionary(v.kinds, '/kinds', (entry, at) => {
      const colored = typeof entry === 'object' && entry !== null && Object.hasOwn(entry, 'color');
      const record = readRecord(entry, at, [...KIND_NUMBERS, ...(colored ? ['color'] : [])]);
      const kind = {
        ...Object.fromEntries(KIND_NUMBERS.map((key) => [key, readNumber(record[key], `${at}/${key}`)])),
        ...(colored && { color: readRgb555(record.color, `${at}/color`) }),
      } as unknown as PuffKindRecord;
      admitDomain(
        () => checkPuffKind(kind),
        (field) => relativePointer(field, at),
      );
      return kind;
    });
    // A kind named at `at`: one of the kinds, with a color of its own or without, as what throws it requires.
    const kindAt = (record: Record<string, unknown>, at: string, colored: boolean) => {
      const kind = readString(record.kind, `${at}/kind`);
      if (!Object.hasOwn(kinds, kind))
        throw new AdmissionError('unresolved_reference', `${at}/kind`, `Unknown kind: ${kind}`);
      requireAdmission(
        (kinds[kind]!.color !== undefined) === colored,
        'invalid_value',
        `${at}/kind`,
        colored ? `${kind} has no color of its own` : `${kind} has a color of its own, not the ground's`,
      );
      return kind;
    };
    // What wears and throws a kind at a work per puff.
    const thrower = (entry: unknown, at: string, colored: boolean): PuffThrowRecord => {
      const record = readRecord(entry, at, ['kind', 'joulesPerPuff']);
      return {
        kind: kindAt(record, at, colored),
        joulesPerPuff: numberAt(record, 'joulesPerPuff', at),
      };
    };
    const surfaces = readDictionary(v.surfaces, '/surfaces', (entry, at): PuffGroundRecord | null => {
      if (entry === null) return null;
      const record = readRecord(entry, at, ['kind', 'joulesPerPuff', 'kilogramsPerPuff']);
      return {
        ...thrower({ kind: record.kind, joulesPerPuff: record.joulesPerPuff }, at, false),
        kilogramsPerPuff: numberAt(record, 'kilogramsPerPuff', at),
      };
    });
    for (const id of Object.keys(surfaces))
      requireAdmission(materialIds.includes(id), 'unresolved_reference', `/surfaces/${id}`, `Unknown material: ${id}`);
    for (const id of materialIds)
      requireAdmission(Object.hasOwn(surfaces, id), 'invalid_shape', '/surfaces', `Missing material: ${id}`);
    const sideRecords = readRecord(v.sides, '/sides', PUFF_SIDES);
    const sides = Object.fromEntries(
      PUFF_SIDES.map((side) => [side, thrower(sideRecords[side], `/sides/${side}`, true)]),
    );
    const eventRecords = readRecord(v.events, '/events', PUFF_EVENTS);
    const events = Object.fromEntries(
      PUFF_EVENTS.map((event) => {
        const at = `/events/${event}`;
        return [event, { kind: kindAt(readRecord(eventRecords[event], at, ['kind']), at, true) }];
      }),
    );
    const groundTowardWhite = numberAt(v, 'groundTowardWhite', '');
    const source = deepFreeze({
      format: PUFFS_FORMAT,
      version: PUFFS_VERSION,
      groundTowardWhite,
      kinds,
      surfaces,
      sides,
      events,
    }) as PuffDocument;
    let texels = 0;
    for (const kind of thrownKinds(source)) texels += puffPictureTexels(source.kinds[kind]!);
    requireAdmission(
      texels <= PUFF_TEXELS,
      'resource_limit',
      '/kinds',
      `The pictures of the kinds thrown hold ${texels} texels together, at most ${PUFF_TEXELS}`,
    );
    return Object.freeze({ source });
  });
}

/** Admit the puffs from their sources, from the build's files or delivery's manifest alike: exactly one, `default`. */
export function compilePuffs(
  sources: readonly DocumentSource[],
  materialIds: readonly string[],
): AdmissionResult<CompiledPuffs> {
  const single = admitSingleDocument(sources, PUFFS_ID, 'puff document');
  if (!single.ok) return single;
  return compilePuffDocument(single.value.value, single.value.path, materialIds);
}

/**
 * Transport verifies the saved bytes before admission; each composition loads the document once and bakes the pictures of
 * every kind it throws, so no puff waits for its pictures. A kind it only holds is baked when DEV first throws it.
 */
export async function loadPuffs(
  content: ContentDelivery,
  materialIds: readonly string[],
  slices: WorkSlices = UNSLICED,
): Promise<CompiledPuffs> {
  const puffs = requireLoaded(compilePuffs(await content.documents('puffs'), materialIds));
  // Each kind is baked in a unit of `slices` of its own.
  for (const name of thrownKinds(puffs.source)) {
    if (slices.due()) await slices.pause();
    puffPictures(name, puffs.source.kinds[name]!);
  }
  return puffs;
}
