import { standsOnGrid, type SeriesCatalog } from '../content/series-catalog.js';
import type { MusicTrack } from '../audio/music-document.js';
import type { Session } from '../race/run-plan.js';
import type { CompiledVehicleDefinition } from '../vehicle/definition-document.js';
import { spriteSetHasColor } from '../vehicle/vehicle-sprite-set.js';
import type { PlayerRecord } from './player-record.js';

/** What every run request chooses: the vehicle, the player's color (null for the run's own) and the track. */
interface RunChoice {
  readonly vehicleId: string;
  readonly color: string | null;
  /**
   * The run's track; null is MUSIC OFF, a race without music. The selection screens request the course's first race
   * track, or none (K, 2026-11-11). Like the color, neither a rule nor a record condition.
   */
  readonly track: string | null;
}

/** The sessions with their display names: the one source of session names. The menus request RACE; only a URL TIME ATTACK. */
export const SESSION_NAMES: Readonly<Record<Session, string>> = Object.freeze({
  RACE: 'RACE',
  TIME_ATTACK: 'TIME ATTACK',
});

/**
 * A requested run, a run of a class: its series, class and course, one of the class's courses or for a class of any
 * course any, and its session. The run's assembly plans it (`planRun`), which admits it.
 */
export interface RunRequest extends RunChoice {
  readonly seriesId: string;
  readonly classId: string;
  readonly courseId: string;
  readonly session: Session;
}

/** The latest music choice MUSIC OFF, as the player record keeps it among its latest selections. */
export const MUSIC_OFF = 'off';

/**
 * The latest track the player record names among `offered`, which the SETTINGS audition plays: that track, or MUSIC OFF
 * (null) when it was MUSIC OFF; else the first offered track, or MUSIC OFF when none is offered.
 */
export function latestTrack(player: PlayerRecord, offered: readonly MusicTrack[]): string | null {
  const latest = player.settings.latestSelections.music;
  if (latest === MUSIC_OFF) return null;
  return offered.find((track) => track.id === latest)?.id ?? offered[0]?.id ?? null;
}

/** The player record's color for `vehicle` when its sprite set has it, else null. */
export function recordedColor(player: PlayerRecord, vehicle: CompiledVehicleDefinition): string | null {
  const color = player.settings.vehicleColors[vehicle.compiledVehicle.id];
  return color !== undefined && spriteSetHasColor(vehicle.spriteSet, color) ? color : null;
}

/** The class a URL naming a course alone runs on it: FREE PLAY's SOLO (K, 2026-11-19). */
export const URL_COURSE_CLASS = Object.freeze({ seriesId: 'free-play', classId: 'solo' });

/**
 * The run a URL names, or null when it names none. `series`, `class` and `course` name a run of that class on that
 * course, in the session `session` names (`race` or `attack`; RACE when absent); `course` may be left out for a class
 * of one course, and alone names a run of `URL_COURSE_CLASS` on it. A class without its series (or the reverse), none
 * for a class of several or of any, or an unknown session is an error; other parameters are other URL data and
 * ignored. The vehicle is `vehicle` in a class of any vehicle (the catalog's first that stands on a grid without it),
 * else the class's first, with the player record's color and no music. The run plans what the URL names
 * (`planRun`) as it plans a choice of the selection screens, and refuses what they never offer: a course the class does
 * not run, TIME ATTACK of a class of any course, a vehicle that stands on no grid in a class of any vehicle.
 */
export function readUrlRunRequest(
  params: URLSearchParams,
  series: SeriesCatalog,
  vehicles: readonly CompiledVehicleDefinition[],
  player: PlayerRecord,
): RunRequest | null {
  const courseId = params.get('course'),
    session = params.get('session');
  let seriesId = params.get('series'),
    classId = params.get('class');
  if (courseId === null && seriesId === null && classId === null) return null;
  if ((seriesId === null) !== (classId === null)) throw new RangeError('A class run names a series and a class');
  if (seriesId === null) ({ seriesId, classId } = URL_COURSE_CLASS);
  const named = series.seriesClass(seriesId, classId!);
  if (!named) throw new RangeError(`Unknown class ${classId} of series ${seriesId}`);
  if (session !== null && session !== 'race' && session !== 'attack') throw new RangeError('Unknown session');
  const only = named.courses.length === 1 ? named.courses[0]!.course : null;
  const course = courseId ?? only;
  if (course === null)
    throw new RangeError(`Class ${named.id} of series ${named.series.id} runs the course a URL names`);
  const vehicleId = named.vehicles?.[0] ?? params.get('vehicle') ?? vehicles.find(standsOnGrid)!.compiledVehicle.id;
  // An unknown vehicle has no defaults of its own; the run's admission rejects it.
  const vehicle = vehicles.find((v) => v.compiledVehicle.id === vehicleId);
  return Object.freeze({
    vehicleId,
    color: vehicle ? recordedColor(player, vehicle) : null,
    track: null,
    seriesId: named.series.id,
    classId: named.id,
    courseId: course,
    session: session === 'attack' ? 'TIME_ATTACK' : 'RACE',
  } as const);
}
