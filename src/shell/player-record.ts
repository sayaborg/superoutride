import type { CameraYawSource } from '../view/camera.js';
import { COURSE_PICTURE_DRAWINGS, type CoursePictureDrawing } from '../view/course-sprite.js';
import type { VehicleForm } from '../vehicle/definition-document.js';
import { LONGEST_RECORD_MILLISECONDS } from './race-time.js';
import { createSteeringRule, STEERING_REFERENCES, type SteeringRule } from '../vehicle/steering-rule.js';

/**
 * The browser's player record: its settings and its records, each a versioned storage entry of its own; see
 * [Browser operation](../../docs/specifications/browser.md#player-record).
 */
const SETTINGS_ENTRY = { key: 'super-outride-settings', version: 1 };
const RECORDS_ENTRY = { key: 'super-outride-time-attack', version: 1 };
export const VOLUME_NAMES = Object.freeze(['master', 'music', 'effects'] as const);
export type VolumeName = (typeof VOLUME_NAMES)[number];
const CAMERA_YAW_SOURCES: readonly CameraYawSource[] = ['FACING', 'MOVING'];
const VEHICLE_FORMS: readonly VehicleForm[] = ['car', 'bike'];
/**
 * How finely the scene is drawn ([Browser](../../docs/specifications/browser.md#display-and-scheduling)): each step's
 * `m`, the scene frame being 4m × 3m pixels, no finer than the display shows; `MAX` the display's own pixels.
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
export const RESOLUTION_STEPS = Object.freeze(Object.keys(RESOLUTIONS) as Resolution[]);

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
 * What a TIME ATTACK record is set against: a class on its course, as the course is built, and the vehicles it may be
 * driven with, each by its delivered definitions' identity (`runVehicleSha256`). The records of other builds are others':
 * a page reads and beats only those of the build it runs, and one still open on an earlier build leaves a later one's.
 */
export interface RecordCourse {
  readonly seriesId: string;
  readonly classId: string;
  readonly courseId: string;
  /** The course's build identity. */
  readonly courseSha256: string;
  /** The current identity of each catalog vehicle. */
  readonly vehicleSha256: ReadonlyMap<string, string>;
}

/**
 * A run's times, in milliseconds: on a CIRCUIT a lap with its gate crossings within that lap, else the completion time
 * with the race times at every gate. They rise to the last, its own, which is at most `LONGEST_RECORD_MILLISECONDS`.
 */
export interface TimeAttackTime {
  readonly timeMs: number;
  /** The run's times at its gates in crossing order, from GO, or on a CIRCUIT from the lap's start. */
  readonly splitsMs: readonly number[];
}
/** A record with the vehicle it was set with. */
export interface TimeAttackRecord extends TimeAttackTime {
  readonly vehicleId: string;
}
/** The records as stored at one time: keys come only from {@link timeAttackKey}. */
export interface PlayerRecords {
  /** How many times the records have been cleared: a run offers its records to the generation it read. */
  readonly generation: number;
  /** The fastest time of each vehicle, as it is defined, on each course, as it is built. */
  readonly timeAttack: Readonly<Record<string, TimeAttackTime>>;
}

/** A time's key: everything it was set against, so a time replaces only one set against the same. */
export function timeAttackKey(course: RecordCourse, vehicleId: string): string {
  const { seriesId, classId, courseId, courseSha256, vehicleSha256 } = course;
  return JSON.stringify([seriesId, classId, courseId, courseSha256, vehicleId, vehicleSha256.get(vehicleId)]);
}

/** The class's record on its course as `records` hold it: the fastest time of any of its vehicles; null for none. */
export function timeAttackRecord({ timeAttack }: PlayerRecords, course: RecordCourse): TimeAttackRecord | null {
  let record: TimeAttackRecord | null = null;
  for (const vehicleId of course.vehicleSha256.keys()) {
    const time = timeAttack[timeAttackKey(course, vehicleId)];
    if (time && !(record && record.timeMs <= time.timeMs)) record = { ...time, vehicleId };
  }
  return record;
}

export interface PlayerRecord {
  /** Whether changes are saved; false once the storage has refused, and for the page's life from then on. */
  readonly saved: boolean;
  /** The settings this page last read or saved. */
  readonly settings: PlayerSettings;
  /**
   * Saves what `change` makes of the latest stored settings, which another page may have changed since this one read
   * them: it sets its own value and passes on the rest. The records are not touched.
   */
  updateSettings(change: (latest: PlayerSettings) => PlayerSettings): void;
  /** The records as stored now. */
  readonly records: PlayerRecords;
  /**
   * Offers `candidate` as the TIME ATTACK record on `course`, for a run that read the records' `generation`: against the
   * latest stored records, it becomes the record unless they have been cleared since that run read them or the record
   * there (`timeAttackRecord`) is as fast or faster. Resolves to whether it became the record.
   */
  offerTimeAttack(course: RecordCourse, candidate: TimeAttackRecord, generation: number): Promise<boolean>;
  /** Empties the records, starting their next generation; the settings are not touched. */
  clearRecords(): Promise<void>;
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
 * Opens the player record in the storage every page of the site shares: each change reads the latest stored entry,
 * changes it and writes it back at once, the records' within the site's one lock on them, so that no page writes back
 * records another has cleared or beaten since it read them. An absent, unreadable or corrupt entry, or one of another version, reads
 * as the defaults (no records), and the next save replaces it; a malformed record alone is dropped. A page whose storage or
 * locks are missing or refuse once has a record of its own from then on (`pageStorage`); none of these stops the game.
 */
export function openPlayerRecord(site: SiteStorage | null): PlayerRecord {
  const storage = pageStorage(site?.storage ?? null, [SETTINGS_ENTRY.key, RECORDS_ENTRY.key]),
    settingsEntry = storedEntry(storage, SETTINGS_ENTRY, admitSettings),
    recordsEntry = storedEntry(storage, RECORDS_ENTRY, admitRecords);
  const latestSettings = () => settingsEntry.read() ?? DEFAULT_SETTINGS,
    latestRecords = () => recordsEntry.read() ?? NO_RECORDS;
  let settings = latestSettings();
  // `change` alone with the records: in the site's lock on them, or at once in a page that has its own.
  const withRecords = async <T>(change: () => T): Promise<T> => {
    if (storage.shared)
      try {
        return await site!.locks.request(RECORDS_ENTRY.key, change);
      } catch {
        storage.leave();
      }
    return change();
  };
  return {
    get saved() {
      return storage.shared;
    },
    get settings() {
      return settings;
    },
    updateSettings(change) {
      settings = freezeSettings(change(latestSettings()));
      settingsEntry.write(settings);
    },
    get records() {
      return latestRecords();
    },
    offerTimeAttack(course, { vehicleId, ...time }, generation) {
      return withRecords(() => {
        const latest = latestRecords(),
          record = timeAttackRecord(latest, course);
        if (latest.generation !== generation || !admitTime(time) || (record && record.timeMs <= time.timeMs))
          return false;
        recordsEntry.write({
          generation,
          timeAttack: { ...latest.timeAttack, [timeAttackKey(course, vehicleId)]: time },
        });
        return true;
      });
    },
    clearRecords() {
      return withRecords(() => recordsEntry.write({ generation: latestRecords().generation + 1, timeAttack: {} }));
    },
  };
}

/** What the entries are read from and written to. */
type EntryStorage = Pick<Storage, 'getItem' | 'setItem'>;
/** The storage and the locks the site's pages share. */
export interface SiteStorage {
  readonly storage: EntryStorage;
  readonly locks: { request<T>(name: string, held: () => T): Promise<T> };
}

/**
 * The storage a page keeps `keys` in: the site's `shared` one until it is missing or once refuses a reading or a writing
 * (quota, privacy mode or a revoked origin), then the page's own memory, which starts from what the shared one still
 * reads. A page that has left the shared storage never writes to it again, so it cannot undo what other pages have
 * written there since; a reload begins anew.
 */
function pageStorage(
  shared: EntryStorage | null,
  keys: readonly string[],
): EntryStorage & {
  /** Whether the site's storage is still used. */
  readonly shared: boolean;
  /** Use the page's own from now on; one it already has is kept. */
  leave(): void;
} {
  let own: Map<string, string> | null = shared ? null : new Map();
  const leave = () => {
    if (own) return;
    own = new Map();
    for (const key of keys)
      try {
        const text = shared!.getItem(key);
        if (text !== null) own.set(key, text);
      } catch {
        // An entry that cannot be read is absent.
      }
  };
  return {
    leave,
    get shared() {
      return own === null;
    },
    getItem(key) {
      if (!own)
        try {
          return shared!.getItem(key);
        } catch {
          leave();
        }
      return own!.get(key) ?? null;
    },
    setItem(key, text) {
      if (!own)
        try {
          return shared!.setItem(key, text);
        } catch {
          leave();
        }
      own!.set(key, text);
    },
  };
}

/**
 * One versioned entry of the player's storage: its latest value, read again on each call and admitted by `admit` (null
 * when absent, unparsable, of another version or refused by `admit`), and its writing.
 */
function storedEntry<T extends object>(
  storage: EntryStorage,
  entry: { readonly key: string; readonly version: number },
  admit: (value: unknown) => T | null,
) {
  return {
    read(): T | null {
      let parsed: unknown;
      try {
        parsed = JSON.parse(storage.getItem(entry.key) ?? 'null');
      } catch {
        return null;
      }
      if (!isObject(parsed) || parsed.version !== entry.version) return null;
      const { version: _version, ...value } = parsed;
      return admit(value);
    },
    write: (value: T): void => storage.setItem(entry.key, JSON.stringify({ version: entry.version, ...value })),
  };
}

/** The page's localStorage and locks, or null where reading them throws or either does not exist. */
export function browserStorage(): SiteStorage | null {
  try {
    const { localStorage: storage, navigator } = globalThis;
    return storage && navigator.locks ? { storage, locks: navigator.locks } : null;
  } catch {
    return null;
  }
}

/** Records of exactly the declared shape, each malformed record dropped alone, or null. */
function admitRecords(records: unknown): PlayerRecords | null {
  if (!hasExactKeys(records, ['generation', 'timeAttack']) || !isNatural(records.generation)) return null;
  return freezeRecords({
    generation: records.generation,
    timeAttack: admitEntries(records.timeAttack, isTimeAttackKey, admitTime),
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
    parts.length === 6 &&
    parts.every((part) => typeof part === 'string') &&
    isSha256(parts[3]) &&
    isSha256(parts[5]) &&
    JSON.stringify(parts) === key
  );
}

function admitTime(value: unknown): TimeAttackTime | null {
  if (!hasExactKeys(value, ['timeMs', 'splitsMs'])) return null;
  const { timeMs, splitsMs } = value;
  if (!isNatural(timeMs) || timeMs > LONGEST_RECORD_MILLISECONDS) return null;
  if (!Array.isArray(splitsMs) || splitsMs.at(-1) !== timeMs) return null;
  if (!splitsMs.every((split, i) => isNatural(split) && split >= (splitsMs[i - 1] ?? 0))) return null;
  return { timeMs, splitsMs };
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
