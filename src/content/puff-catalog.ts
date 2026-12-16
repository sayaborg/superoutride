import {
  admit,
  admitDomain,
  AdmissionError,
  DefinitionDomainError,
  deepFreeze,
  readArray,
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
import { readCourseImage, SPRITE_SOURCE_TEXELS_PER_METER, type CourseImage } from '../image/sprite.js';
import { eachInTurn, type ContentDelivery } from './content-delivery.js';
import { decodeContentJson } from './content-manifest.js';
import { UNSLICED, type WorkSlices } from '../core/work-slices.js';
import { requireLoaded } from './content-load-error.js';
import { admitSingleDocument, type DocumentSource } from './document-catalog.js';

/** The single puff document's identifier: its file name and manifest ID. */
export const PUFFS_ID = 'default';
export const PUFFS_FORMAT = 'superoutride.puffs';
export const PUFFS_VERSION = 2;

/** How every puff of a kind moves, grows and ends ([Tire puffs](../../docs/tire-puffs.md#flight)). */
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

/** How a kind's pictures are drawn: how many particles one puff holds and each dot's side in texels. */
export interface PuffLook {
  /** Particles in one puff: a positive integer. */
  readonly particles: number;
  /** A dot's side in texels at 40 texels per metre: a positive integer. */
  readonly dotTexels: number;
}

/**
 * A kind of puff as its document writes it: its motion, its look, its pictures by size, smallest first, each size's
 * shapes by name, and its own color (RGB555), which a kind a wearing side or an event throws has and a kind the ground
 * throws has not: that one takes the ground's.
 */
export interface PuffKindRecord extends PuffMotion, PuffLook {
  readonly pictures: readonly (readonly string[])[];
  readonly color?: number;
}

/** What wears and throws: the kind of puff and the joules of lost work per puff. */
export interface PuffThrowRecord {
  readonly kind: string;
  readonly joulesPerPuff: number;
}

/** An event's puff: the kind one event throws. */
export interface PuffEventRecord {
  readonly kind: string;
}

/** The sides that touch the ground: a tire and the body. */
export const PUFF_SIDES = ['tire', 'body'] as const;
export type PuffSide = (typeof PUFF_SIDES)[number];
/** The events that throw one puff each: the exhaust's. */
export const PUFF_EVENTS = ['exhaust'] as const;
export type PuffEvent = (typeof PUFF_EVENTS)[number];

/**
 * The `superoutride.puffs` document, what the DEV export saves: the kinds; per surface material, null for hard ground
 * or what its soft ground throws; what each touching side throws where the ground is hard; and what each event throws.
 */
export interface PuffDocument {
  readonly format: typeof PUFFS_FORMAT;
  readonly version: typeof PUFFS_VERSION;
  readonly kinds: Readonly<Record<string, PuffKindRecord>>;
  readonly surfaces: Readonly<Record<string, PuffThrowRecord | null>>;
  readonly sides: Readonly<Record<PuffSide, PuffThrowRecord>>;
  readonly events: Readonly<Record<PuffEvent, PuffEventRecord>>;
}

/** One size of a kind's pictures: the diameter it shows (its pictures' width / 40) and its shapes. */
export interface PuffPictureSize {
  readonly diameterMeters: number;
  readonly shapes: readonly CourseImage[];
}

/** The admitted puffs: the document, its delivered SHA-256 and each kind's pictures by size, smallest first. */
export interface CompiledPuffs {
  readonly source: PuffDocument;
  readonly sha256: string;
  readonly pictures: Readonly<Record<string, readonly PuffPictureSize[]>>;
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

/** The one check of a work per puff, which admission and DEV share: positive and finite. */
export function checkPuffWork(record: Pick<PuffThrowRecord, 'joulesPerPuff'>): void {
  const { joulesPerPuff } = record;
  if (!(joulesPerPuff > 0 && Number.isFinite(joulesPerPuff)))
    throw new DefinitionDomainError('joulesPerPuff', 'joulesPerPuff must be finite and > 0');
}

/** The picture names a puff document names, read leniently: only to find the images to admit with it. */
export function puffPictureNames(value: unknown): string[] {
  const names = new Set<string>();
  const kinds = (value as { kinds?: unknown } | null)?.kinds;
  if (kinds && typeof kinds === 'object')
    for (const kind of Object.values(kinds as Record<string, unknown>)) {
      const pictures = (kind as { pictures?: unknown } | null)?.pictures;
      if (Array.isArray(pictures))
        for (const size of pictures)
          if (Array.isArray(size)) for (const name of size) if (typeof name === 'string') names.add(name);
    }
  return [...names];
}

/** Admit a saved course image the puff document names, as its delivered or authored document `path`. */
export function admitPuffPicture(value: unknown, path: string): AdmissionResult<CourseImage> {
  return admit(path, () => readCourseImage(value));
}

/**
 * Admit the `superoutride.puffs` version 2 document against the material catalog's IDs and the admitted pictures it
 * names: exactly one record per material; each kind's sizes in increasing diameter, every shape of a size as wide as
 * the others and of one color (slots 0 and 1 alone); every kind a surface names without a color of its own, and every
 * kind a side or an event names with one. `checkPuffMotion` and `checkPuffWork` alone validate the values.
 */
export function compilePuffDocument(
  value: unknown,
  path: string,
  sha256: string,
  materialIds: readonly string[],
  pictures: ReadonlyMap<string, CourseImage>,
): AdmissionResult<CompiledPuffs> {
  return admit(path, () => {
    const v = readDocument(
      value,
      ['format', 'version', 'kinds', 'surfaces', 'sides', 'events'],
      PUFFS_FORMAT,
      PUFFS_VERSION,
    );
    const sizes: Record<string, PuffPictureSize[]> = {};
    const kinds = readDictionary(v.kinds, '/kinds', (entry, at, name) => {
      const colored = typeof entry === 'object' && entry !== null && Object.hasOwn(entry, 'color');
      const record = readRecord(entry, at, [
        'pictures',
        ...MOTION_KEYS,
        'particles',
        'dotTexels',
        ...(colored ? ['color'] : []),
      ]);
      const motion = Object.fromEntries(MOTION_KEYS.map((key) => [key, readNumber(record[key], `${at}/${key}`)]));
      admitDomain(
        () => checkPuffMotion(motion as unknown as PuffMotion),
        (field) => relativePointer(field, at),
      );
      const count = { min: 1, max: Number.MAX_SAFE_INTEGER, integer: true };
      const look = {
        particles: readNumber(record.particles, `${at}/particles`, count),
        dotTexels: readNumber(record.dotTexels, `${at}/dotTexels`, count),
      };
      const color = colored ? { color: readRgb555(record.color, `${at}/color`) } : {};
      const names = readArray(
        record.pictures,
        `${at}/pictures`,
        (size, sizeAt) => readArray(size, sizeAt, (shape, shapeAt) => readString(shape, shapeAt), { min: 1 }),
        { min: 1 },
      );
      sizes[name] = names.map((shapes, k) => {
        const resolved = shapes.map((shape, j) => {
          const at2 = `${at}/pictures/${k}/${j}`;
          const picture = pictures.get(shape);
          if (!picture) throw new AdmissionError('unresolved_reference', at2, `Unknown picture: ${shape}`);
          requireAdmission(
            picture.width === pictures.get(shapes[0]!)!.width,
            'invalid_value',
            at2,
            'Every shape of a size is as wide as the others',
          );
          requireAdmission(oneColor(picture), 'invalid_value', at2, 'A puff picture has one color, slot 1');
          return picture;
        });
        return Object.freeze({
          diameterMeters: resolved[0]!.width / SPRITE_SOURCE_TEXELS_PER_METER,
          shapes: Object.freeze(resolved),
        });
      });
      sizes[name].forEach((size, k) =>
        requireAdmission(
          k === 0 || size.diameterMeters > sizes[name]![k - 1]!.diameterMeters,
          'invalid_value',
          `${at}/pictures/${k}`,
          'Sizes increase in diameter',
        ),
      );
      return { pictures: names, ...motion, ...look, ...color } as unknown as PuffKindRecord;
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
    const surfaces = readDictionary(v.surfaces, '/surfaces', (entry, at) =>
      entry === null ? null : thrower(entry, at, false),
    );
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
    const source = deepFreeze({
      format: PUFFS_FORMAT,
      version: PUFFS_VERSION,
      kinds,
      surfaces,
      sides,
      events,
    }) as PuffDocument;
    return Object.freeze({ source, sha256, pictures: Object.freeze(sizes) });
  });
}

/** Whether a picture draws one color: every texel transparent or slot 1. */
function oneColor(picture: CourseImage): boolean {
  const { pattern } = picture.levels[0]!;
  for (let i = 0; i < pattern.width * pattern.height; i++) if (pattern.indexAt(i) > 1) return false;
  return true;
}

/** Admit the puffs from their sources, from the build's files or delivery's manifest alike: exactly one, `default`. */
export function compilePuffs(
  sources: readonly DocumentSource[],
  materialIds: readonly string[],
  pictures: ReadonlyMap<string, CourseImage>,
): AdmissionResult<CompiledPuffs> {
  const single = admitSingleDocument(sources, PUFFS_ID, 'puff document');
  if (!single.ok) return single;
  return compilePuffDocument(single.value.value, single.value.path, single.value.sha256, materialIds, pictures);
}

/**
 * Transport verifies the saved bytes before admission; each composition loads the document and decodes the pictures it
 * names once, from their manifest image entries.
 */
export async function loadPuffs(
  content: ContentDelivery,
  materialIds: readonly string[],
  slices: WorkSlices = UNSLICED,
): Promise<CompiledPuffs> {
  const sources = await content.documents('puffs');
  const names = [...new Set(sources.flatMap((source) => puffPictureNames(source.value)))];
  const pictures = new Map<string, CourseImage>();
  // Each picture is decoded and admitted in a unit of `slices` of its own.
  await eachInTurn(
    names.map((name) => content.bytes('puff-picture', name)),
    async (bytes, index) => {
      if (slices.due()) await slices.pause();
      const name = names[index]!;
      const { path } = content.manifest.files.find((file) => file.kind === 'puff-picture' && file.id === name)!;
      pictures.set(name, requireLoaded(admitPuffPicture(decodeContentJson(bytes), path)));
    },
  );
  return requireLoaded(compilePuffs(sources, materialIds, pictures));
}
