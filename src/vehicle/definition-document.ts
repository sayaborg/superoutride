import { HUD_PICTURES, SEGMENT_CHARACTERS, TEXT_CHARACTERS, type HudPicture } from '../image/text-tiles.js';
import {
  spriteSetColors,
  spriteSetHasColor,
  type VehicleSpriteFacts,
  type VehicleSpriteSetFacts,
} from './vehicle-sprite-set.js';
import { compileVehicle, type VehicleDefinition, type CompiledVehicle } from './physics/vehicle-definitions.js';
import { compileDriving } from './physics/compiled-driving.js';
import type { TireCharacteristics } from './physics/tire-friction-calibration.js';
import type { WheelSlipProtection } from './physics/torque-protection.js';
import {
  AdmissionError,
  admit,
  admitDomain,
  deepFreeze,
  readArray,
  readBoolean,
  readDictionary,
  readDocument,
  readEnum,
  readNumber,
  readRecord,
  readString,
  relativePointer,
  requireAdmission,
  type AdmissionResult,
} from '../core/admission.js';
import { DRIVING_DOCUMENT_FORMAT, DRIVING_DOCUMENT_VERSION, type DrivingDocument } from './driving-definition.js';
import type { SteeringReference } from './steering-rule.js';
import type { CompiledDrivingDefinition } from './compiled-driving-definition.js';
import type { CompiledEngineSound } from '../audio/engine-sound.js';
import type { EngineSoundCatalog } from '../audio/engine-sound-document.js';
import { compileVehicleEngineSound, type VehicleEngineSound } from '../audio/vehicle-engine-sound.js';

export type VehicleForm = 'car' | 'bike';
/**
 * The longest texts of a vehicle's listing, in characters, as far as its card draws them in every style
 * ([card styles](../shell/card-styles.ts)): the manufacturer, a space and the model in two title lines of 26; the period
 * as the tag under the title; the model year and the official label as fact values; the engine label before the
 * displacement; and a color's display name, the longest Ferrari's VERDE SCURO METALLIZZATO (K, 2026-11-19), in the
 * small print where the normal font cannot hold it.
 */
export const VEHICLE_TEXT_LIMITS = Object.freeze({ name: 52, period: 54, fact: 19, engine: 5, colorName: 24 });
const COLOR_NAME = new RegExp(`^[A-Z0-9 .'&/-]{1,${VEHICLE_TEXT_LIMITS.colorName}}$`);
/** A gear's name is one character a segment digit draws. */
const GEAR_NAME = new RegExp(`^[${SEGMENT_CHARACTERS}]$`);
export interface VehicleMetadata {
  readonly manufacturer: string;
  readonly model: string;
  /** The maker's official label for the vehicle, such as a chassis code, or null for none. */
  readonly officialLabel: string | null;
  readonly selectedSpecification: readonly string[];
  readonly period: string;
  readonly physicsAnchor: Readonly<{ modelYear: string; market: string }>;
  /** The engine's layout and cylinders in at most five characters, such as F12 or V8. */
  readonly engine: string;
  /**
   * The engine's kind (K, 2026-11-20), what the vehicle's card shows of its working: not the mechanics' `cycle`, which
   * physics reads, though it must agree with it (`ENGINE_KIND_CYCLES`).
   */
  readonly engineKind: EngineKind;
}
/** The engines' kinds, and the mechanics' powertrain cycle each takes: a rotary engine fires once a turn per rotor. */
export const ENGINE_KIND_CYCLES = Object.freeze({ '4-stroke': 4, '2-stroke': 2, rotary: 2 } as const);
export type EngineKind = keyof typeof ENGINE_KIND_CYCLES;
const ENGINE_KINDS = Object.keys(ENGINE_KIND_CYCLES) as EngineKind[];
export const VEHICLE_MECHANICS_FORMAT = 'superoutride.vehicle-mechanics';
export const VEHICLE_MECHANICS_VERSION = 8;
export const VEHICLE_LISTING_FORMAT = 'superoutride.vehicle-listing';
export const VEHICLE_LISTING_VERSION = 8;
/** The mechanics document: the vehicle's physical description, the values physics reads and its dimensions. */
export interface VehicleMechanicsDocument extends Omit<VehicleDefinition, 'id'> {
  readonly format: typeof VEHICLE_MECHANICS_FORMAT;
  readonly version: typeof VEHICLE_MECHANICS_VERSION;
}
/**
 * The listing document, the vehicle: how it is named, ordered, drawn, heard and shown on the HUD, and the mechanics
 * document it drives, which other vehicles may drive too.
 */
export interface VehicleListingDocument {
  readonly format: typeof VEHICLE_LISTING_FORMAT;
  readonly version: typeof VEHICLE_LISTING_VERSION;
  readonly form: VehicleForm;
  readonly selectionOrder: number;
  /** Optional game response to a solid contact; absence retains ordinary physical contact. */
  readonly contactResponse?: 'explode';
  /** The ID of the mechanics document the vehicle drives. */
  readonly mechanics: string;
  readonly visuals: Readonly<{
    spriteSet: string;
    palette: string;
    steeringPicture: string;
    /** Each color's display name, its period paint name, by color ID: presentation only. */
    colorNames: Readonly<Record<string, string>>;
    /**
     * Each forward gear's name, lowest first, one segment character each: what the HUD and the vehicle's card show of
     * its gears. Absent, the gears are shown by their numbers.
     */
    gearNames?: readonly string[];
  }>;
  readonly sound: string;
  readonly metadata: VehicleMetadata;
}
export interface CompiledVehicleMechanics {
  readonly source: VehicleMechanicsDocument;
  /** SHA-256 of the delivered document, supplied by its catalog; null for a document outside delivery. */
  readonly sha256: string | null;
  readonly compiledVehicle: CompiledVehicle;
}
/**
 * An admitted listing: its document, which holds every listed fact, and what its sprite set, steering picture and
 * sound IDs name.
 */
export interface CompiledVehicleListing {
  readonly source: VehicleListingDocument;
  readonly spriteSet: VehicleSpriteSetFacts;
  readonly steeringPicture: HudPicture;
  readonly sound: CompiledEngineSound;
}
/**
 * One vehicle: its mechanics and listing documents, paired by identifier in the catalog, each fact published once. The
 * documents hold the authored facts (form and metadata are read from `listing`); `compiledVehicle`, `spriteSet` and
 * `steeringPicture` are what the mechanics compile to and what the listing's IDs name, and `sound` is the listing's
 * engine sound as this vehicle's engine sounds it.
 */
export interface CompiledVehicleDefinition {
  readonly mechanics: VehicleMechanicsDocument;
  /** The delivered mechanics document's SHA-256; null for a DEV-tuned one. */
  readonly mechanicsSha256: string | null;
  readonly listing: VehicleListingDocument;
  /** Its sprite set's facts; its pictures are read by the set's ID when drawn. */
  readonly spriteSet: VehicleSpriteSetFacts;
  readonly steeringPicture: HudPicture;
  readonly compiledVehicle: CompiledVehicle;
  readonly sound: VehicleEngineSound;
}
const mechanicalNumbers = [
  'overallLength',
  'overallWidth',
  'overallHeight',
  'frontTrack',
  'rearTrack',
  'mass',
  'yawInertia',
  'pitchInertia',
  'frontAxle',
  'rearAxle',
  'desiredCgHeight',
  'frontRideFrequency',
  'rearRideFrequency',
  'frontDampingRatio',
  'rearDampingRatio',
  'frontQTravel',
  'rearQTravel',
  'frontWheelRadius',
  'rearWheelRadius',
  'frontWheelInertia',
  'rearWheelInertia',
  'frontDriveTorqueFraction',
  'frontBrakeTorqueMax',
  'rearBrakeTorqueMax',
  'quadraticDrag',
] as const;
const powertrainNumbers = [
  'displacementCc',
  'cycle',
  'compressionRatio',
  'idleRpm',
  'redlineRpm',
  'finalDriveRatio',
] as const;

/** The catalog supplies the vehicle's identifier (its file name and manifest ID) and delivered SHA-256. */
export function compileVehicleMechanicsDocument(
  value: unknown,
  id: string,
  document: string,
  sha256: string | null,
): AdmissionResult<CompiledVehicleMechanics> {
  return admit(document, () => {
    // Its own wheel slip protection and tire are optional; the driving definition's serve a vehicle without them. Its
    // grip balance is optional, 0 without one.
    const own = (['wheelSlip', 'tire', 'gripBalance'] as const).filter(
      (key) => typeof value === 'object' && value !== null && Object.hasOwn(value, key),
    );
    const v = readDocument(
      value,
      ['format', 'version', ...mechanicalNumbers, ...own, 'powertrain'],
      VEHICLE_MECHANICS_FORMAT,
      VEHICLE_MECHANICS_VERSION,
    );
    const mechanics = Object.fromEntries(mechanicalNumbers.map((key) => [key, readNumber(v[key], `/${key}`)]));
    const owned = {
      ...(own.includes('wheelSlip') ? { wheelSlip: readWheelSlip(v.wheelSlip, '/wheelSlip') } : {}),
      ...(own.includes('tire') ? { tire: readTire(v.tire, '/tire') } : {}),
      ...(own.includes('gripBalance') ? { gripBalance: readNumber(v.gripBalance, '/gripBalance') } : {}),
    };
    const p = readRecord(v.powertrain, '/powertrain', [...powertrainNumbers, 'gearRatios', 'torqueCurve']);
    const powertrain = {
      ...Object.fromEntries(powertrainNumbers.map((key) => [key, readNumber(p[key], `/powertrain/${key}`)])),
      gearRatios: readArray(p.gearRatios, '/powertrain/gearRatios', (x, at) => readNumber(x, at)),
      torqueCurve: readArray(p.torqueCurve, '/powertrain/torqueCurve', (x, path) => {
        const point = readRecord(x, path, ['rpm', 'torqueNewtonMeters']);
        return {
          rpm: readNumber(point.rpm, path + '/rpm'),
          torqueNewtonMeters: readNumber(point.torqueNewtonMeters, path + '/torqueNewtonMeters'),
        };
      }),
    };
    const definition = { ...mechanics, ...owned, powertrain } as unknown as Omit<VehicleDefinition, 'id'>;
    const source: VehicleMechanicsDocument = deepFreeze({
      format: VEHICLE_MECHANICS_FORMAT,
      version: VEHICLE_MECHANICS_VERSION,
      ...definition,
    });
    const compiledVehicle = admitDomain(
      () => compileVehicle({ id, ...definition }),
      // The catalog supplies an admitted identifier; its failure would locate the document root.
      (path) => (path === 'id' ? '' : relativePointer(path)),
    );
    return Object.freeze({ source, sha256, compiledVehicle });
  });
}

/** A listing resolves its sprite set (by its facts), default color and sound against their admitted catalogs. */
export function compileVehicleListingDocument(
  value: unknown,
  document: string,
  sprites: VehicleSpriteFacts,
  sounds: EngineSoundCatalog,
): AdmissionResult<CompiledVehicleListing> {
  return admit(document, () => {
    const response = typeof value === 'object' && value !== null && Object.hasOwn(value, 'contactResponse');
    const v = readDocument(
      value,
      [
        'format',
        'version',
        'form',
        'selectionOrder',
        'mechanics',
        'visuals',
        'sound',
        'metadata',
        ...(response ? ['contactResponse'] : []),
      ],
      VEHICLE_LISTING_FORMAT,
      VEHICLE_LISTING_VERSION,
    );
    if (response)
      requireAdmission(v.contactResponse === 'explode', 'invalid_value', '/contactResponse', 'Expected explode');
    requireAdmission(v.form === 'car' || v.form === 'bike', 'invalid_value', '/form', 'Expected car or bike');
    const selectionOrder = readNumber(v.selectionOrder, '/selectionOrder');
    requireAdmission(
      Number.isSafeInteger(selectionOrder) && selectionOrder > 0,
      'invalid_value',
      '/selectionOrder',
      'Expected a positive safe integer',
    );
    const strings = ['manufacturer', 'model', 'engine'] as const;
    const meta = readRecord(v.metadata, '/metadata', [
      ...strings,
      'engineKind',
      'period',
      'officialLabel',
      'selectedSpecification',
      'physicsAnchor',
    ]);
    // Every metadata string is text the text tiles draw.
    const drawable = (value: unknown, path: string) =>
      readString(value, path, {
        pattern: TEXT_CHARACTERS,
        patternMessage: 'Expected characters the text tiles draw',
      });
    const named = (value: unknown, path: string, keys: readonly string[]) => {
      const record = readRecord(value, path, keys);
      return Object.fromEntries(keys.map((key) => [key, drawable(record[key], `${path}/${key}`)]));
    };
    const anchor = named(meta.physicsAnchor, '/metadata/physicsAnchor', ['modelYear', 'market']);
    const metadata = {
      ...Object.fromEntries(strings.map((key) => [key, drawable(meta[key], `/metadata/${key}`)])),
      engineKind: readEnum(meta.engineKind, ENGINE_KINDS, '/metadata/engineKind'),
      period: drawable(meta.period, '/metadata/period'),
      officialLabel: meta.officialLabel === null ? null : drawable(meta.officialLabel, '/metadata/officialLabel'),
      selectedSpecification: readArray(meta.selectedSpecification, '/metadata/selectedSpecification', drawable),
      physicsAnchor: anchor,
    } as unknown as VehicleMetadata;
    const fits = (text: string, limit: number, path: string, what: string) =>
      requireAdmission(text.length <= limit, 'invalid_value', path, `Expected ${what} of at most ${limit} characters`);
    fits(metadata.engine, VEHICLE_TEXT_LIMITS.engine, '/metadata/engine', 'an engine label');
    fits(
      `${metadata.manufacturer} ${metadata.model}`,
      VEHICLE_TEXT_LIMITS.name,
      '/metadata/model',
      'manufacturer and model with the space between',
    );
    fits(metadata.period, VEHICLE_TEXT_LIMITS.period, '/metadata/period', 'a period');
    fits(
      metadata.physicsAnchor.modelYear,
      VEHICLE_TEXT_LIMITS.fact,
      '/metadata/physicsAnchor/modelYear',
      'a model year',
    );
    if (metadata.officialLabel !== null)
      fits(metadata.officialLabel, VEHICLE_TEXT_LIMITS.fact, '/metadata/officialLabel', 'an official label');
    const gearsNamed = typeof v.visuals === 'object' && v.visuals !== null && Object.hasOwn(v.visuals, 'gearNames');
    const visual = readRecord(v.visuals, '/visuals', [
      'spriteSet',
      'palette',
      'steeringPicture',
      'colorNames',
      ...(gearsNamed ? ['gearNames'] : []),
    ]);
    const visuals = {
      spriteSet: readString(visual.spriteSet, '/visuals/spriteSet'),
      palette: readString(visual.palette, '/visuals/palette'),
      steeringPicture: readString(visual.steeringPicture, '/visuals/steeringPicture'),
      colorNames: readDictionary(visual.colorNames, '/visuals/colorNames', (name, path) =>
        readString(name, path, {
          pattern: COLOR_NAME,
          patternMessage: `Expected 1 to ${VEHICLE_TEXT_LIMITS.colorName} uppercase characters the text tiles draw`,
        }),
      ),
      ...(gearsNamed
        ? {
            gearNames: readArray(visual.gearNames, '/visuals/gearNames', (name, path) =>
              readString(name, path, { pattern: GEAR_NAME, patternMessage: 'Expected one segment character' }),
            ),
          }
        : {}),
    };
    if (!Object.hasOwn(sprites, visuals.spriteSet))
      throw new AdmissionError(
        'unresolved_reference',
        '/visuals/spriteSet',
        `Unknown sprite set: ${visuals.spriteSet}`,
      );
    const spriteSet = sprites[visuals.spriteSet]!;
    requireAdmission(
      v.form === 'car' ? spriteSet.bankVariants === 1 : spriteSet.bankVariants >= 3 && spriteSet.bankVariants % 2 === 1,
      'invalid_value',
      '/visuals/spriteSet',
      'Sprite bank dimensions do not support this vehicle form',
    );
    if (!spriteSetHasColor(spriteSet, visuals.palette))
      throw new AdmissionError('unresolved_reference', '/visuals/palette', `Unknown sprite color: ${visuals.palette}`);
    const colors = spriteSetColors(spriteSet);
    requireAdmission(
      Object.keys(visuals.colorNames).length === colors.length &&
        colors.every((color) => Object.hasOwn(visuals.colorNames, color)),
      'invalid_value',
      '/visuals/colorNames',
      `Expected a display name for each color of ${visuals.spriteSet}: ${colors.join(', ')}`,
    );
    if (!Object.hasOwn(HUD_PICTURES, visuals.steeringPicture))
      throw new AdmissionError(
        'unresolved_reference',
        '/visuals/steeringPicture',
        `Unknown steering picture: ${visuals.steeringPicture}`,
      );
    const steeringPicture = HUD_PICTURES[visuals.steeringPicture]!;
    const mechanics = readString(v.mechanics, '/mechanics');
    const soundId = readString(v.sound, '/sound');
    if (!Object.hasOwn(sounds, soundId))
      throw new AdmissionError('unresolved_reference', '/sound', `Unknown sound ID: ${soundId}`);
    const source = deepFreeze({
      format: VEHICLE_LISTING_FORMAT,
      version: VEHICLE_LISTING_VERSION,
      form: v.form,
      selectionOrder,
      ...(response ? { contactResponse: 'explode' as const } : {}),
      mechanics,
      visuals,
      sound: soundId,
      metadata,
    } as unknown as VehicleListingDocument);
    return Object.freeze({ source, spriteSet, steeringPicture, sound: sounds[soundId]! });
  });
}

/**
 * Pair one vehicle's compiled mechanics and listing, where the vehicle and its engine sound meet: under `document`, the
 * listing names each of the mechanics' gears or none (at `pointers.gears`), its engine kind takes the mechanics'
 * cycle (at `pointers.engineKind`), and the displacement over the sound's cylinders is a volume (at
 * `pointers.displacement`).
 */
export function pairVehicleDefinition(
  mechanics: CompiledVehicleMechanics,
  listing: CompiledVehicleListing,
  document: string,
  pointers: { readonly gears: string; readonly engineKind: string; readonly displacement: string },
): AdmissionResult<CompiledVehicleDefinition> {
  return admit(document, () => {
    const names = listing.source.visuals.gearNames,
      { gearRatios, cycle } = mechanics.compiledVehicle.powertrain,
      kind = listing.source.metadata.engineKind;
    requireAdmission(
      names === undefined || names.length === gearRatios.length,
      'invalid_value',
      pointers.gears,
      `Expected the listing to name each of the ${gearRatios.length} gears`,
    );
    requireAdmission(
      ENGINE_KIND_CYCLES[kind] === cycle,
      'invalid_value',
      pointers.engineKind,
      `Expected an engine of cycle ${cycle}, not ${kind}`,
    );
    return admitDomain(
      () => createVehicleDefinition(mechanics, listing),
      () => pointers.displacement,
    );
  });
}

function createVehicleDefinition(
  mechanics: CompiledVehicleMechanics,
  listing: CompiledVehicleListing,
): CompiledVehicleDefinition {
  return Object.freeze({
    mechanics: mechanics.source,
    mechanicsSha256: mechanics.sha256,
    listing: listing.source,
    spriteSet: listing.spriteSet,
    steeringPicture: listing.steeringPicture,
    compiledVehicle: mechanics.compiledVehicle,
    sound: compileVehicleEngineSound(listing.sound, mechanics.compiledVehicle.powertrain),
  });
}

/**
 * `definition` with another mechanics document, admitted by the mechanics compiler under `document`: a DEV-tuned
 * document outside delivery, so without an identity. The listing's facts stay; the engine sound follows the new
 * mechanics.
 */
export function retuneVehicleMechanics(
  definition: CompiledVehicleDefinition,
  value: unknown,
  document: string,
): AdmissionResult<CompiledVehicleDefinition> {
  const mechanics = compileVehicleMechanicsDocument(value, definition.compiledVehicle.id, document, null);
  if (!mechanics.ok) return mechanics;
  return pairVehicleDefinition(
    mechanics.value,
    {
      source: definition.listing,
      spriteSet: definition.spriteSet,
      steeringPicture: definition.steeringPicture,
      // The vehicle's sound is the listing's sound with facts derived from the mechanics, which this derives again.
      sound: definition.sound,
    },
    document,
    { gears: '/powertrain/gearRatios', engineKind: '/powertrain/cycle', displacement: '/powertrain/displacementCc' },
  );
}

/** A listing's gear names, lowest first; undefined where its gears are shown by their numbers. */
export type GearNames = VehicleListingDocument['visuals']['gearNames'];
/** The segment character that shows `gear` (from 1) of gears named `names`: its name, else its number's last digit. */
export const gearName = (names: GearNames, gear: number): string => names?.[gear - 1] ?? String(gear % 10);

/** Each named field of a record, read as a number at its own pointer. */
function readNumbers<K extends string>(record: Record<string, unknown>, keys: readonly K[], path: string) {
  return Object.fromEntries(keys.map((key) => [key, readNumber(record[key], `${path}/${key}`)])) as Record<K, number>;
}

const TIRE_KEYS = ['grip', 'stiffness', 'slidingRatio'] as const;

/** A tire's three values, all of them: the driving definition's and a vehicle's alike. */
function readTire(value: unknown, path: string): TireCharacteristics {
  return readNumbers(readRecord(value, path, TIRE_KEYS), TIRE_KEYS, path);
}

/** Wheel slip protection's two sides, both of them: the driving definition's and a vehicle's alike. */
function readWheelSlip(value: unknown, path: string): WheelSlipProtection {
  const record = readRecord(value, path, ['drive', 'brake']);
  return { drive: readBoolean(record.drive, `${path}/drive`), brake: readBoolean(record.brake, `${path}/brake`) };
}

export function compileDrivingDocument(
  value: unknown,
  document: string,
  sha256: string | null,
): AdmissionResult<CompiledDrivingDefinition> {
  return admit(document, () => {
    const numbers = [
      'maxRoadWheelSteerDegrees',
      'steeringTraversalSeconds',
      'steeringUtilization',
      'fuelCutEnterRedlineRatio',
      'fuelCutClearRedlineRatio',
      'idleFrictionMeanEffectivePressureBar',
      'redlineFrictionMeanEffectivePressureBar',
      'drivelineEfficiency',
      'engineInertiaKilogramSquareMetersPerLitre',
      'clutchLockIdleMargin',
      'clutchCapacityFactor',
      'pitchLimitDegrees',
    ] as const;
    const v = readDocument(
      value,
      [
        'format',
        'version',
        ...numbers,
        'steeringReference',
        'throttle',
        'brake',
        'wheelSlip',
        'tire',
        'tireLoadSensitivity',
        'roles',
        'bodyContact',
      ],
      DRIVING_DOCUMENT_FORMAT,
      DRIVING_DOCUMENT_VERSION,
    );
    const wheelSlip = readWheelSlip(v.wheelSlip, '/wheelSlip');
    const pedal = (key: string) => {
      const p = readRecord(v[key], `/${key}`, ['applySeconds', 'releaseSeconds']);
      return {
        applySeconds: readNumber(p.applySeconds, `/${key}/applySeconds`),
        releaseSeconds: readNumber(p.releaseSeconds, `/${key}/releaseSeconds`),
      };
    };
    const tire = readTire(v.tire, '/tire');
    const tireLoadSensitivity = readNumber(v.tireLoadSensitivity, '/tireLoadSensitivity');
    const roleRecord = readRecord(v.roles, '/roles', ['rival', 'standard', 'traffic']);
    const rivalKeys = ['utilization', 'leastUtilization', 'mostUtilization', 'spanMeters', 'responseSeconds'] as const;
    const role = <K extends string>(name: 'rival' | 'standard' | 'traffic', keys: readonly K[]) =>
      readNumbers(readRecord(roleRecord[name], `/roles/${name}`, keys), keys, `/roles/${name}`);
    const roles = {
      rival: role('rival', rivalKeys),
      standard: role('standard', ['utilization'] as const),
      traffic: role('traffic', ['utilization'] as const),
    };
    const contactKeys = ['frequencyHertz', 'dampingRatio', 'barrierFriction'] as const;
    const bodyContact = readNumbers(
      readRecord(v.bodyContact, '/bodyContact', contactKeys),
      contactKeys,
      '/bodyContact',
    );
    const { maxRoadWheelSteerDegrees, steeringTraversalSeconds, ...n } = readNumbers(v, numbers, '');
    // The source keeps the saved layout's field order, so an export of an unchanged definition is its file.
    const source: DrivingDocument = deepFreeze({
      format: DRIVING_DOCUMENT_FORMAT,
      version: DRIVING_DOCUMENT_VERSION,
      maxRoadWheelSteerDegrees,
      steeringTraversalSeconds,
      // The compiled steering rule admits the reference below.
      steeringReference: readString(v.steeringReference, '/steeringReference') as SteeringReference,
      ...n,
      throttle: pedal('throttle'),
      brake: pedal('brake'),
      wheelSlip,
      tire,
      tireLoadSensitivity,
      roles,
      bodyContact,
    });
    return Object.freeze({ source, sha256, compiledDriving: deepFreeze(admitDomain(() => compileDriving(source))) });
  });
}
