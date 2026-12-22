import type { Session } from './run-plan.js';

/** Which run: a class of a series on a course, in a session and a vehicle. */
export interface RunAddress {
  readonly seriesId: string;
  readonly classId: string;
  /** One of the class's courses, or for a class of any course any. */
  readonly courseId: string;
  readonly session: Session;
  readonly vehicleId: string;
}

/** What a URL names of a run; null where it leaves the choice out. */
export type NamedRun = Pick<RunAddress, 'session'> & {
  readonly [K in 'seriesId' | 'classId' | 'courseId' | 'vehicleId']: string | null;
};

/** The sessions with their display names: the one source of session names. The menus request RACE; only a URL TIME ATTACK. */
export const SESSION_NAMES: Readonly<Record<Session, string>> = Object.freeze({
  RACE: 'RACE',
  TIME_ATTACK: 'TIME ATTACK',
});

/** The sessions by the names a URL gives them (`session`). */
const URL_SESSIONS: ReadonlyMap<string, Session> = new Map([
  ['race', 'RACE'],
  ['attack', 'TIME_ATTACK'],
]);

/**
 * The run `params` name, or null when they name none: no series, class or course. The session is RACE when absent, and
 * an unknown one is a `RangeError`. Other parameters are other URL data and ignored.
 */
export function readRunAddress(params: URLSearchParams): NamedRun | null {
  const seriesId = params.get('series'),
    classId = params.get('class'),
    courseId = params.get('course');
  if (seriesId === null && classId === null && courseId === null) return null;
  const session = URL_SESSIONS.get(params.get('session') ?? 'race');
  if (!session) throw new RangeError('Unknown session');
  return { seriesId, classId, courseId, session, vehicleId: params.get('vehicle') };
}
