import type { CameraYawSource } from '../view/camera.js';
import { COURSE_PICTURE_DRAWINGS, type CoursePictureDrawing } from '../view/course-sprite.js';
import type { VehicleForm } from '../vehicle/definition-document.js';
import { createSteeringRule, STEERING_REFERENCES, type SteeringRule } from '../vehicle/steering-rule.js';

/**
 * The browser's player record: its settings and its records, each a versioned storage entry of its own; see
 * [Browser operation](../../docs/browser.md#player-record).
 */
const SETTINGS_ENTRY = { key: 'super-outride-settings', version: 1 };
const RECORDS_ENTRY = { key: 'super-outride-records', version: 1 };
export const VOLUME_NAMES = ['master', 'music', 'effects'] as const;
export type VolumeName = (typeof VOLUME_NAMES)[number];
const CAMERA_YAW_SOURCES: readonly CameraYawSource[] = ['FACING', 'MOVING'];
const VEHICLE_FORMS: readonly VehicleForm[] = ['car', 'bike'];
/**
 * How finely the scene is drawn ([Browser](../../docs/browser.md#display-and-scheduling)): each step's `m`, the scene
 * frame being 4m × 3m pixels, no finer than the display shows; `MAX` the display's own pixels.
 */
export const RESOLUTIONS = Object.freeze({
  '320x240': 80,
  '640x480': 160,
  '960x720': 240,
  '1280x960': 320,
  MAX: Infinity,
});
export type Resolution = keyof typeof RESOLUTIONS;
/** The RESOLUTION steps in the order SETTINGS offers them. */
export const RESOLUTION_STEPS = Object.keys(RESOLUTIONS) as readonly Resolution[];

/** What the camera follows by vehicle form until the player chooses: a car's heading, a bike's direction of travel. */
export const DEFAULT_CAMERAS: Readonly<Record<VehicleForm, CameraYawSource>> = Object.freeze({
  car: 'FACING',
  bike: 'MOVING',
});

/** The front tire utilizations the player chooses among for full steering input. */
export const STEERING_UTILIZATIONS: readonly number[] = Object.freeze([1, 0.95, 0.9]);

/** The player's steering rule by vehicle form until the player chooses: the centre of mass at 95%. */
export const DEFAULT_STEERING: Readonly<Record<VehicleForm, SteeringRule>> = Object.freeze({
  car: createSteeringRule('center', 0.95),
  bike: createSteeringRule('center', 0.95),
});

export interface PlayerSettings {
  /** Selected color ID by vehicle ID. */
  readonly vehicleColors: Readonly<Record<string, string>>;
  /** Integer percentages, 0–100. */
  readonly volumes: Readonly<Record<VolumeName, number>>;
  /** Latest selection by selection-screen key. */
  readonly latestSelections: Readonly<Record<string, string>>;
  /** What the camera yaw follows, by the player vehicle's form. */
  readonly cameras: Readonly<Record<VehicleForm, CameraYawSource>>;
  /** The steering rule the player drives by, by the player vehicle's form. */
  readonly steering: Readonly<Record<VehicleForm, SteeringRule>>;
  /** Whether the HUD shows SLOW DOWN. */
  readonly slowDown: boolean;
  /** How course pictures are drawn: as boards in the road's section, or at their full width. */
  readonly coursePictures: CoursePictureDrawing;
  /** How finely the scene is drawn. */
  readonly resolution: Resolution;
}

/**
 * A TIME ATTACK record of a class at one goal, in milliseconds: on a CIRCUIT the fastest lap with its gate crossings
 * within that lap, else the fastest completion time with its race times at every gate. It keeps the vehicle it was set
 * with and the identities it was set against: the course build and that vehicle's delivered definitions.
 */
export interface TimeAttackRecord {
  readonly timeMs: number;
  /** The record run's times at its gates in crossing order, from GO, or on a CIRCUIT from the lap's start. */
  readonly splitsMs: readonly number[];
  readonly vehicleId: string;
  readonly courseSha256: string;
  readonly vehicleSha256: string;
}
/** The records as stored at one time: keys come only from {@link timeAttackRecordKey}. */
export interface PlayerRecords {
  /** How many times the records have been cleared: a run offers its records to the generation it read. */
  readonly generation: number;
  readonly timeAttack: Readonly<Record<string, TimeAttackRecord>>;
}

/**
 * A TIME ATTACK record's key: the series, the class, the course and the goal reached (its FINISH gate ID; a circuit has
 * one).
 */
export function timeAttackRecordKey(seriesId: string, classId: string, courseId: string, goal: string): string {
  return JSON.stringify([seriesId, classId, courseId, goal]);
}

/**
 * A stored record counts while it was set on the course build `courseSha256` and its vehicle's delivered definitions
 * are still those it was set with (`vehicleSha256` by vehicle ID).
 */
export function recordIsCurrent(
  stored: TimeAttackRecord,
  courseSha256: string,
  vehicleSha256: ReadonlyMap<string, string>,
): boolean {
  return stored.courseSha256 === courseSha256 && stored.vehicleSha256 === vehicleSha256.get(stored.vehicleId);
}

export interface PlayerRecord {
  /** The settings this page last read or saved. */
  readonly settings: PlayerSettings;
  /** Applies `change` to the latest stored settings and saves them; the records are not touched. */
  updateSettings(change: Partial<PlayerSettings>): void;
  /** The records as stored now. */
  readonly records: PlayerRecords;
  /**
   * Offers `candidate` as the TIME ATTACK record at `key`, for a run that read the records' `generation`: against the
   * latest stored records, it becomes the record unless they have been cleared since that run read them or a current
   * record there (`recordIsCurrent`) is as fast or faster. True when it became the record.
   */
  offerTimeAttack(
    key: string,
    candidate: TimeAttackRecord,
    generation: number,
    vehicleSha256: ReadonlyMap<string, string>,
  ): boolean;
  /** Empties the records, starting their next generation; the settings are not touched. */
  clearRecords(): void;
}

const DEFAULT_SETTINGS = freezeSettings({
  vehicleColors: {},
  volumes: { master: 35, music: 100, effects: 100 },
  latestSelections: {},
  cameras: DEFAULT_CAMERAS,
  steering: DEFAULT_STEERING,
  slowDown: true,
  coursePictures: 'BOARD',
  resolution: '320x240',
});
/** No records: where none were read. */
const NO_RECORDS = freezeRecords({ generation: 0, timeAttack: {} });

/**
 * Opens the player record in `storage`, which other pages of the site share: each change reads the latest stored
 * entry, changes it and writes it back at once. An absent, unreadable or corrupt entry, or one of another version, reads
 * as the defaults (no records), and the next save replaces it; a malformed record alone is dropped. Where storage is
 * missing or refuses, the page keeps the entry it could not write; none of these stops the game.
 */
export function openPlayerRecord(storage: Storage | null): PlayerRecord {
  const settingsEntry = storedEntry(storage, SETTINGS_ENTRY, admitSettings),
    recordsEntry = storedEntry(storage, RECORDS_ENTRY, admitRecords);
  const latestSettings = () => settingsEntry.read() ?? DEFAULT_SETTINGS,
    latestRecords = () => recordsEntry.read() ?? NO_RECORDS;
  let settings = latestSettings();
  return {
    get settings() {
      return settings;
    },
    updateSettings(change) {
      settings = freezeSettings({ ...latestSettings(), ...change });
      settingsEntry.write(settings);
    },
    get records() {
      return latestRecords();
    },
    offerTimeAttack(key, candidate, generation, vehicleSha256) {
      const latest = latestRecords();
      const stored = latest.timeAttack[key];
      if (latest.generation !== generation) return false;
      if (stored && recordIsCurrent(stored, candidate.courseSha256, vehicleSha256) && candidate.timeMs >= stored.timeMs)
        return false;
      recordsEntry.write({ generation, timeAttack: { ...latest.timeAttack, [key]: candidate } });
      return true;
    },
    clearRecords() {
      recordsEntry.write({ generation: latestRecords().generation + 1, timeAttack: {} });
    },
  };
}

/**
 * One versioned entry of the player's storage: its latest value, read again on each call and admitted by `admit` (null
 * when absent, unreadable, unparsable, of another version or refused by `admit`), and its writing. Text the storage
 * refuses (quota, privacy mode or a revoked origin) or cannot hold (none) is kept for this page and read instead.
 */
function storedEntry<T extends object>(
  storage: Storage | null,
  entry: { readonly key: string; readonly version: number },
  admit: (value: unknown) => T | null,
) {
  let kept: string | null = null;
  const text = (): string | null => {
    if (kept !== null) return kept;
    try {
      return storage?.getItem(entry.key) ?? null;
    } catch {
      return null;
    }
  };
  return {
    read(): T | null {
      let parsed: unknown;
      try {
        parsed = JSON.parse(text() ?? 'null');
      } catch {
        return null;
      }
      if (!isObject(parsed) || parsed.version !== entry.version) return null;
      const { version: _version, ...value } = parsed;
      return admit(value);
    },
    write(value: T): void {
      kept = JSON.stringify({ version: entry.version, ...value });
      try {
        if (!storage) return;
        storage.setItem(entry.key, kept);
        kept = null;
      } catch {
        // The page keeps the text.
      }
    },
  };
}

/** The page's localStorage, or null where reading it throws or it does not exist. */
export function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Records of exactly the declared shape, each malformed record dropped alone, or null. */
function admitRecords(records: unknown): PlayerRecords | null {
  if (!hasExactKeys(records, ['generation', 'timeAttack']) || !isNatural(records.generation)) return null;
  return freezeRecords({
    generation: records.generation,
    timeAttack: admitEntries(records.timeAttack, isTimeAttackKey, admitTimeAttackRecord),
  });
}

/** Settings of exactly the declared shape, or null. */
function admitSettings(settings: unknown): PlayerSettings | null {
  const keys = [
    'vehicleColors',
    'volumes',
    'latestSelections',
    'cameras',
    'steering',
    'slowDown',
    'coursePictures',
    'resolution',
  ];
  if (!hasExactKeys(settings, keys)) return null;
  const { vehicleColors, volumes, latestSelections, cameras, steering, slowDown, coursePictures, resolution } =
    settings;
  if (!isStringMap(vehicleColors) || !isStringMap(latestSelections) || !hasExactKeys(volumes, VOLUME_NAMES))
    return null;
  if (!VOLUME_NAMES.every((name) => isPercent(volumes[name]))) return null;
  if (!hasExactKeys(cameras, VEHICLE_FORMS)) return null;
  if (!VEHICLE_FORMS.every((form) => CAMERA_YAW_SOURCES.includes(cameras[form] as CameraYawSource))) return null;
  if (!hasExactKeys(steering, VEHICLE_FORMS) || !VEHICLE_FORMS.every((form) => isSteeringChoice(steering[form])))
    return null;
  if (typeof slowDown !== 'boolean') return null;
  if (!COURSE_PICTURE_DRAWINGS.includes(coursePictures as CoursePictureDrawing)) return null;
  if (!RESOLUTION_STEPS.includes(resolution as Resolution)) return null;
  return freezeSettings({
    vehicleColors,
    volumes: volumes as Record<VolumeName, number>,
    latestSelections,
    cameras: cameras as Record<VehicleForm, CameraYawSource>,
    steering: steering as Record<VehicleForm, SteeringRule>,
    slowDown,
    coursePictures: coursePictures as CoursePictureDrawing,
    resolution: resolution as Resolution,
  });
}

/** A steering rule the player can choose: a steering reference and one of the offered utilizations. */
function isSteeringChoice(rule: unknown): rule is SteeringRule {
  return (
    hasExactKeys(rule, ['reference', 'utilization']) &&
    STEERING_REFERENCES.includes(rule.reference as SteeringRule['reference']) &&
    STEERING_UTILIZATIONS.includes(rule.utilization as number)
  );
}

/** The entries whose key and value have the declared shape; the others are dropped. */
function admitEntries<T>(
  entries: unknown,
  isKey: (key: string) => boolean,
  admit: (value: unknown) => T | null,
): Record<string, T> {
  const result: Record<string, T> = {};
  if (!isObject(entries)) return result;
  for (const [key, value] of Object.entries(entries)) {
    const entry = isKey(key) ? admit(value) : null;
    if (entry) result[key] = entry;
  }
  return result;
}

function parseKey(key: string): unknown[] | null {
  try {
    const parsed: unknown = JSON.parse(key);
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}
function isTimeAttackKey(key: string): boolean {
  const parts = parseKey(key);
  return (
    parts !== null &&
    parts.length === 4 &&
    parts.every((part) => typeof part === 'string') &&
    timeAttackRecordKey(...(parts as [string, string, string, string])) === key
  );
}

function admitTimeAttackRecord(value: unknown): TimeAttackRecord | null {
  if (!hasExactKeys(value, ['timeMs', 'splitsMs', 'vehicleId', 'courseSha256', 'vehicleSha256'])) return null;
  const { timeMs, splitsMs, vehicleId, courseSha256, vehicleSha256 } = value;
  if (!isNatural(timeMs) || !Array.isArray(splitsMs) || !splitsMs.every(isNatural)) return null;
  if (typeof vehicleId !== 'string' || !isSha256(courseSha256) || !isSha256(vehicleSha256)) return null;
  return { timeMs, splitsMs, vehicleId, courseSha256, vehicleSha256 };
}

function freezeSettings(settings: PlayerSettings): PlayerSettings {
  return Object.freeze({
    vehicleColors: Object.freeze({ ...settings.vehicleColors }),
    volumes: Object.freeze({ ...settings.volumes }),
    latestSelections: Object.freeze({ ...settings.latestSelections }),
    cameras: Object.freeze({ ...settings.cameras }),
    steering: Object.freeze({
      car: createSteeringRule(settings.steering.car.reference, settings.steering.car.utilization),
      bike: createSteeringRule(settings.steering.bike.reference, settings.steering.bike.utilization),
    }),
    slowDown: settings.slowDown,
    coursePictures: settings.coursePictures,
    resolution: settings.resolution,
  });
}
// The records the player record publishes, read-only down to every record and its splits, wherever they came from.
function freezeRecords(records: PlayerRecords): PlayerRecords {
  const freezeEach = <T>(table: Readonly<Record<string, T>>, freeze: (record: T) => T) =>
    Object.freeze(Object.fromEntries(Object.entries(table).map(([key, record]) => [key, freeze(record)])));
  return Object.freeze({
    generation: records.generation,
    timeAttack: freezeEach(records.timeAttack, (record) =>
      Object.freeze({ ...record, splitsMs: Object.freeze([...record.splitsMs]) }),
    ),
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasExactKeys<K extends string>(value: unknown, keys: readonly K[]): value is Record<K, unknown> {
  if (!isObject(value)) return false;
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function isStringMap(value: unknown): value is Record<string, string> {
  return isObject(value) && Object.values(value).every((entry) => typeof entry === 'string');
}

function isPercent(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 100;
}

/** A whole number, zero or more: milliseconds or a generation. */
function isNatural(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

function isSha256(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}
