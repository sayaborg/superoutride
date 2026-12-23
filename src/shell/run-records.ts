import type { RaceEvent } from '../race/race-judgement.js';
import { recordIsCurrent, timeAttackRecordKey, type PlayerRecord, type TimeAttackRecord } from './player-record.js';
import { raceMilliseconds } from './race-time.js';

/** What a run records against: a TIME ATTACK class on its course, and the vehicle it drives. */
export interface RecordSelection {
  readonly seriesId: string;
  readonly classId: string;
  readonly courseId: string;
  /** The course's build identity. */
  readonly courseSha256: string;
  /** The current identity of each catalog vehicle (`runVehicleSha256`); a record counts while its vehicle's does. */
  readonly vehicleSha256: ReadonlyMap<string, string>;
  readonly vehicleId: string;
  /** Whether the course is a CIRCUIT, whose record is a lap. */
  readonly circuit: boolean;
}

/** A record as the screens show it: its time (a lap on a CIRCUIT) and the vehicle it was set with. */
export interface ShownRecord {
  readonly timeMs: number;
  readonly vehicleId: string;
}

/** A run's standing against the class's record, as RESULT shows it. */
export interface RecordOutcome {
  /** The record before the run; null when none, or when its identities are not current. */
  readonly previous: ShownRecord | null;
  /** Whether the run (on a CIRCUIT, one of its laps) set a record; null while that is being judged. */
  readonly newRecord: boolean | null;
  /** Whether the site keeps its records (`PlayerRecord.saved`); else a new one lasts until a reload. */
  readonly saved: boolean;
}

/** The difference from the record at the player's latest gate crossing, and that crossing's race time. */
export interface RecordSplit {
  readonly differenceMs: number;
  readonly atSeconds: number;
}

/**
 * The one owner of a TIME ATTACK run's records: what it compares with while driven, what it offers as a record and
 * what RESULT shows. It reads the player's crossings each step. On a CIRCUIT every completed lap is offered when it
 * completes, with its gate times within the lap; elsewhere the run is offered once, at its finish, with its gate times.
 * The stored records judge each offer as they stand then (`PlayerRecord.offerTimeAttack`): a record set meanwhile
 * elsewhere counts, and records cleared since the run read them take none of its offers. Their answer comes after the
 * step, usually within a few, and until it does the outcome says so. While driven, each crossing is compared with the
 * record run's crossing of the same index (within the lap on a CIRCUIT). What the run compares with is its own: the
 * record it read before it started, then the latest it set.
 */
export function createRunRecords(
  player: Pick<PlayerRecord, 'saved' | 'records' | 'offerTimeAttack'>,
  selection: RecordSelection,
) {
  const key = timeAttackRecordKey(selection.seriesId, selection.classId, selection.courseId);
  // The record as it stood before the run, while its identities are current: READY and RESULT show it.
  const { generation, timeAttack } = player.records;
  const stored = timeAttack[key];
  const previous = stored && recordIsCurrent(stored, selection.courseSha256, selection.vehicleSha256) ? stored : null;
  const shown: ShownRecord | null = previous && { timeMs: previous.timeMs, vehicleId: previous.vehicleId };
  // The latest record the run set, which it compares with from then on.
  let set: TimeAttackRecord | null = null;
  let lapStartSeconds = 0,
    split: RecordSplit | null = null;
  const crossings: number[] = [];
  // The offers not answered yet, and whether the run has set a record that has not been told.
  let judging = 0,
    untold = false;
  const offer = async (timeMs: number) => {
    const record = {
      timeMs,
      splitsMs: [...crossings],
      vehicleId: selection.vehicleId,
      courseSha256: selection.courseSha256,
      vehicleSha256: selection.vehicleSha256.get(selection.vehicleId)!,
    };
    judging++;
    const taken = await player.offerTimeAttack(key, record, generation, selection.vehicleSha256);
    judging--;
    if (taken) [set, untold] = [record, true];
  };
  return Object.freeze({
    /** The record READY shows, from before the run; null without one. */
    shown,
    /** The difference at the latest crossing compared with the record; null before one. */
    get split(): RecordSplit | null {
      return split;
    },
    /** After each running step: the player's crossings among `events`. */
    step(events: readonly RaceEvent[], playerId: string): void {
      for (const event of events) {
        if (event.competitorId !== playerId) continue;
        const timeMs = raceMilliseconds(event.timeSeconds - lapStartSeconds);
        const recordMs = (set ?? previous)?.splitsMs[crossings.length];
        crossings.push(timeMs);
        if (recordMs !== undefined) split = { differenceMs: timeMs - recordMs, atSeconds: event.timeSeconds };
        if (selection.circuit && event.kind === 'finish') {
          void offer(timeMs);
          lapStartSeconds = event.timeSeconds;
          crossings.length = 0;
        } else if (event.finish) void offer(timeMs);
      }
    },
    /**
     * Whether a record the run has set is to be told now, once: a CIRCUIT's lap as soon as it is set, a LINEAR run's
     * from `atResult` on, with RESULT's row.
     */
    tell(atResult: boolean): boolean {
      if (!untold || !(selection.circuit || atResult)) return false;
      untold = false;
      return true;
    },
    /** RESULT's record lines: the record before the run, and whether it fell, as far as it is judged. */
    outcome: (): RecordOutcome => ({
      previous: shown,
      newRecord: set ? true : judging > 0 ? null : false,
      saved: player.saved,
    }),
  });
}
