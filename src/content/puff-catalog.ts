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
import { puffPictures } from '../image/puff-pictures.js';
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
  /** The angle the tread turns past the contact patch before a puff leaves it, in degrees: [0, 90). */
  readonly releaseDegrees: number;
  /** The time constant of still air's hold on a puff, in seconds: positive. */
  readonly responseSeconds: number;
  /** The vertical speed a puff settles to, up positive, in m/s: finite. */
  readonly riseMps: number;
  /** A puff's diameter when it is thrown, in metres: positive. */
  readonly startDiameterMeters: number;
  /** How fast a puff's diameter grows, in m/s: at least 0. */
  readonly growthMps: number;
  /** A puff's life, in seconds: positive. */
  readonly lifeSeconds: number;
}

/** How a kind's pictures are baked: how many particles one puff holds and each dot's side in texels. */
export interface PuffLook {
  /** Particles in one puff: a positive integer. */
  readonly particles: number;
  /** A dot's side in texels at 40 texels per metre: a positive integer. */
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

/** The admitted puffs: the document and its delivered SHA-256. */
export interface CompiledPuffs {
  readonly source: PuffDocument;
  readonly sha256: string;
}

const MOTION_KEYS = [
  'releaseDegrees',
  'responseSeconds',
  'riseMps',
  'startDiameterMeters',
  'growthMps',
  'lifeSeconds',
] as const;

/** The one check of a kind's motion values, which admission and DEV share. */
export function checkPuffMotion(motion: PuffMotion): void {
  const { releaseDegrees, responseSeconds, riseMps, startDiameterMeters, growthMps, lifeSeconds } = motion;
  if (!(releaseDegrees >= 0 && releaseDegrees < 90))
    throw new DefinitionDomainError('releaseDegrees', 'releaseDegrees must lie in [0, 90)');
  for (const [field, value] of [
    ['responseSeconds', responseSeconds],
    ['startDiameterMeters', startDiameterMeters],
    ['lifeSeconds', lifeSeconds],
  ] as const)
    if (!(value > 0 && Number.isFinite(value)))
      throw new DefinitionDomainError(field, `${field} must be finite and > 0`);
  if (!Number.isFinite(riseMps)) throw new DefinitionDomainError('riseMps', 'riseMps must be finite');
  if (!(growthMps >= 0 && Number.isFinite(growthMps)))
    throw new DefinitionDomainError('growthMps', 'growthMps must be finite and >= 0');
}

/** The one check of a kind's look, which admission and DEV share: particles and dot size are positive integers. */
export function checkPuffLook(look: PuffLook): void {
  for (const field of ['particles', 'dotTexels'] as const)
    if (!(Number.isSafeInteger(look[field]) && look[field] >= 1))
      throw new DefinitionDomainError(field, `${field} must be an integer >= 1`);
}

/** The one check of how far flying ground's color goes toward white, which admission and DEV share: [0, 1]. */
export function checkPuffTowardWhite(value: number): void {
  if (!(value >= 0 && value <= 1))
    throw new DefinitionDomainError('groundTowardWhite', 'groundTowardWhite must lie in [0, 1]');
}

/** The one check of a work per puff, which admission and DEV share: positive and finite. */
export function checkPuffWork(record: Pick<PuffThrowRecord, 'joulesPerPuff'>): void {
  const { joulesPerPuff } = record;
  if (!(joulesPerPuff > 0 && Number.isFinite(joulesPerPuff)))
    throw new DefinitionDomainError('joulesPerPuff', 'joulesPerPuff must be finite and > 0');
}

/** The one check of a mass per puff, which admission and DEV share: positive and finite. */
export function checkPuffMass(record: Pick<PuffGroundRecord, 'kilogramsPerPuff'>): void {
  const { kilogramsPerPuff } = record;
  if (!(kilogramsPerPuff > 0 && Number.isFinite(kilogramsPerPuff)))
    throw new DefinitionDomainError('kilogramsPerPuff', 'kilogramsPerPuff must be finite and > 0');
}

/**
 * Admit the `superoutride.puffs` version 5 document against the material catalog's IDs: exactly one record per
 * material; every kind a surface names without a color of its own, and every kind a side or an event names with one.
 * `checkPuffMotion`, `checkPuffLook`, `checkPuffWork` and `checkPuffMass` alone validate the values.
 */
export function compilePuffDocument(
  value: unknown,
  path: string,
  sha256: string,
  materialIds: readonly string[],
): AdmissionResult<CompiledPuffs> {
  return admit(path, () => {
    const v = readDocument(
      value,
      ['format', 'version', 'groundTowardWhite', 'kinds', 'surfaces', 'sides', 'events'],
      PUFFS_FORMAT,
      PUFFS_VERSION,
    );
    const kinds = readDictionary(v.kinds, '/kinds', (entry, at) => {
      const colored = typeof entry === 'object' && entry !== null && Object.hasOwn(entry, 'color');
      const record = readRecord(entry, at, [...MOTION_KEYS, 'particles', 'dotTexels', ...(colored ? ['color'] : [])]);
      const motion = Object.fromEntries(MOTION_KEYS.map((key) => [key, readNumber(record[key], `${at}/${key}`)]));
      admitDomain(
        () => checkPuffMotion(motion as unknown as PuffMotion),
        (field) => relativePointer(field, at),
      );
      const look = {
        particles: readNumber(record.particles, `${at}/particles`),
        dotTexels: readNumber(record.dotTexels, `${at}/dotTexels`),
      };
      admitDomain(
        () => checkPuffLook(look),
        (field) => relativePointer(field, at),
      );
      const color = colored ? { color: readRgb555(record.color, `${at}/color`) } : {};
      return { ...motion, ...look, ...color } as unknown as PuffKindRecord;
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
      const result = {
        kind: kindAt(record, at, colored),
        joulesPerPuff: readNumber(record.joulesPerPuff, `${at}/joulesPerPuff`),
      };
      admitDomain(
        () => checkPuffWork(result),
        (field) => relativePointer(field, at),
      );
      return result;
    };
    const surfaces = readDictionary(v.surfaces, '/surfaces', (entry, at): PuffGroundRecord | null => {
      if (entry === null) return null;
      const record = readRecord(entry, at, ['kind', 'joulesPerPuff', 'kilogramsPerPuff']);
      const result = {
        ...thrower({ kind: record.kind, joulesPerPuff: record.joulesPerPuff }, at, false),
        kilogramsPerPuff: readNumber(record.kilogramsPerPuff, `${at}/kilogramsPerPuff`),
      };
      admitDomain(
        () => checkPuffMass(result),
        (field) => relativePointer(field, at),
      );
      return result;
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
    const groundTowardWhite = readNumber(v.groundTowardWhite, '/groundTowardWhite');
    admitDomain(() => checkPuffTowardWhite(groundTowardWhite));
    const source = deepFreeze({
      format: PUFFS_FORMAT,
      version: PUFFS_VERSION,
      groundTowardWhite,
      kinds,
      surfaces,
      sides,
      events,
    }) as PuffDocument;
    return Object.freeze({ source, sha256 });
  });
}

/** Admit the puffs from their sources, from the build's files or delivery's manifest alike: exactly one, `default`. */
export function compilePuffs(
  sources: readonly DocumentSource[],
  materialIds: readonly string[],
): AdmissionResult<CompiledPuffs> {
  const single = admitSingleDocument(sources, PUFFS_ID, 'puff document');
  if (!single.ok) return single;
  return compilePuffDocument(single.value.value, single.value.path, single.value.sha256, materialIds);
}

/**
 * Transport verifies the saved bytes before admission; each composition loads the document once and bakes every kind's
 * pictures from it, so no puff waits for its pictures.
 */
export async function loadPuffs(
  content: ContentDelivery,
  materialIds: readonly string[],
  slices: WorkSlices = UNSLICED,
): Promise<CompiledPuffs> {
  const puffs = requireLoaded(compilePuffs(await content.documents('puffs'), materialIds));
  // Each kind is baked in a unit of `slices` of its own.
  for (const [name, kind] of Object.entries(puffs.source.kinds)) {
    if (slices.due()) await slices.pause();
    puffPictures(name, kind);
  }
  return puffs;
}
