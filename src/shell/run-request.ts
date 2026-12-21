import { standsOnGrid, type SeriesCatalog } from '../content/series-catalog.js';
import type { MusicTrack } from '../audio/music-document.js';
import { readRunAddress, type RunAddress } from '../race/run-address.js';
import type { CompiledVehicleDefinition } from '../vehicle/definition-document.js';
import { spriteSetHasColor } from '../vehicle/vehicle-sprite-set.js';
import type { PlayerRecord } from './player-record.js';

/** A requested run: the run, the player's color and the track. The run's assembly plans it (`planRun`), which admits it. */
export interface RunRequest extends RunAddress {
  /** The player's color; null for the run's own. */
  readonly color: string | null;
  /**
   * The run's track; null is MUSIC OFF, a race without music. The selection screens request the course's first race
   * track, or none (K, 2026-11-11). Like the color, neither a rule nor a record condition.
   */
  readonly track: string | null;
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
 * The run a URL names (`readRunAddress`), or null when it names none. `course` may be left out for a class of one
 * course, and alone names a run of `URL_COURSE_CLASS` on it. A class without its series (or the reverse), or none for a
 * class of several courses or of any, is an error. Without `vehicle` it is the class's first, or in a class of any
 * vehicle the catalog's first that stands on a grid. The color is the player record's, without music. The run plans what
 * the URL names (`planRun`) as it plans a choice of the selection screens, and refuses what they never offer: a course
 * the class does not run, TIME ATTACK of a class of any course, a vehicle the class does not offer.
 */
export function readUrlRunRequest(
  params: URLSearchParams,
  series: SeriesCatalog,
  vehicles: readonly CompiledVehicleDefinition[],
  player: PlayerRecord,
): RunRequest | null {
  const run = readRunAddress(params);
  if (!run) return null;
  const { courseId, session, trial } = run;
  let { seriesId, classId } = run;
  if ((seriesId === null) !== (classId === null)) throw new RangeError('A class run names a series and a class');
  if (seriesId === null) ({ seriesId, classId } = URL_COURSE_CLASS);
  const named = series.seriesClass(seriesId, classId!);
  if (!named) throw new RangeError(`Unknown class ${classId} of series ${seriesId}`);
  const only = named.courses.length === 1 ? named.courses[0]!.course : null;
  const course = courseId ?? only;
  if (course === null)
    throw new RangeError(`Class ${named.id} of series ${named.series.id} runs the course a URL names`);
  const vehicleId = run.vehicleId ?? named.vehicles?.[0] ?? vehicles.find(standsOnGrid)!.compiledVehicle.id;
  // An unknown vehicle has no defaults of its own; the run's admission rejects it.
  const vehicle = vehicles.find((v) => v.compiledVehicle.id === vehicleId);
  return Object.freeze({
    vehicleId,
    color: vehicle ? recordedColor(player, vehicle) : null,
    track: null,
    seriesId: named.series.id,
    classId: named.id,
    courseId: course,
    session,
    trial,
  } as const);
}
