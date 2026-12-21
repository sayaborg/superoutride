import type { Session } from './run-plan.js';

/** Which run: a class of a series on a course, in a session and a vehicle, or a trial of it. */
export interface RunAddress {
  readonly seriesId: string;
  readonly classId: string;
  /** One of the class's courses, or for a class of any course any. */
  readonly courseId: string;
  readonly session: Session;
  readonly vehicleId: string;
  /** A trial of that run (`trialPlan`), on no measured product, which only a URL asks for. */
  readonly trial: boolean;
}

/** What a URL names of a run; null where it leaves the choice out. */
export type NamedRun = Pick<RunAddress, 'session' | 'trial'> & {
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

/** The URL parameters that name `run`, which `readRunAddress` reads back: every ID as it is, whatever it holds. */
export function runParameters(run: RunAddress): URLSearchParams {
  const [session] = [...URL_SESSIONS].find(([, named]) => named === run.session)!;
  return new URLSearchParams({
    series: run.seriesId,
    class: run.classId,
    course: run.courseId,
    session,
    vehicle: run.vehicleId,
    ...(run.trial ? { trial: '1' } : {}),
  });
}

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
  return { seriesId, classId, courseId, session, vehicleId: params.get('vehicle'), trial: params.get('trial') === '1' };
}
