import type { CameraYawSource } from '../view/camera.js';
import { COURSE_PICTURE_DRAWINGS, type CoursePictureDrawing } from '../view/course-sprite.js';
import type { VehicleForm } from '../vehicle/definition-document.js';
import { createSteeringRule, STEERING_REFERENCES, type SteeringRule } from '../vehicle/steering-rule.js';

/**
 * The browser's player record: its settings, a versioned storage entry; see
 * [Browser operation](../../docs/specifications/browser.md#player-record).
 */
const SETTINGS_ENTRY = { key: 'super-outride-settings', version: 1 };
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

interface PlayerSettings {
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

export interface PlayerRecord {
  /** Whether changes are saved; false once the storage has refused, and for the page's life from then on. */
  readonly saved: boolean;
  /** The settings this page last read or saved. */
  readonly settings: PlayerSettings;
  /**
   * Saves what `change` makes of the latest stored settings, which another page may have changed since this one read
   * them: it sets its own value and passes on the rest.
   */
  updateSettings(change: (latest: PlayerSettings) => PlayerSettings): void;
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
/**
 * Opens the player record in the `site`'s storage, which every page of the site shares: each change reads the latest
 * stored settings, changes them and writes them back at once. An absent, unreadable or corrupt entry, or one of another
 * version, reads as the defaults, and the next save replaces it. A page whose storage is missing or refuses once has a
 * record of its own from then on (`pageStorage`); none of these stops the game.
 */
export function openPlayerRecord(site: SiteStorage | null): PlayerRecord {
  const storage = pageStorage(site);
  const latest = () => readSettings(storage.read()) ?? DEFAULT_SETTINGS;
  let settings = latest();
  return {
    get saved() {
      return storage.shared;
    },
    get settings() {
      return settings;
    },
    updateSettings(change) {
      settings = freezeSettings(change(latest()));
      storage.write(JSON.stringify({ version: SETTINGS_ENTRY.version, ...settings }));
    },
  };
}

/** The storage the site's pages share, as localStorage is one. */
type SiteStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Where a page keeps the settings' text: the site's `shared` storage until it is missing or once refuses a reading or a
 * writing (quota, privacy mode or a revoked origin), then the page's own memory, which starts from what the shared one
 * still reads. A page that has left the shared storage never writes to it again, so it cannot undo what other pages have
 * written there since; a reload begins anew.
 */
function pageStorage(shared: SiteStorage | null) {
  const { key } = SETTINGS_ENTRY;
  let left = shared === null,
    own: string | null = null;
  const leave = () => {
    left = true;
    try {
      own = shared!.getItem(key);
    } catch {
      // An entry that cannot be read is absent.
    }
  };
  return {
    /** Whether the site's storage is still used. */
    get shared() {
      return !left;
    },
    read(): string | null {
      if (!left)
        try {
          return shared!.getItem(key);
        } catch {
          leave();
        }
      return own;
    },
    write(text: string): void {
      if (!left)
        try {
          return shared!.setItem(key, text);
        } catch {
          leave();
        }
      own = text;
    },
  };
}

/** The page's localStorage, or null where reading it throws or it does not exist. */
export function browserStorage(): SiteStorage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** The settings a stored `text` holds; null when absent, unparsable, of another version or refused (`admitSettings`). */
function readSettings(text: string | null): PlayerSettings | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text ?? 'null');
  } catch {
    return null;
  }
  if (!isObject(parsed) || parsed.version !== SETTINGS_ENTRY.version) return null;
  const { version: _version, ...settings } = parsed;
  return admitSettings(settings);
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
