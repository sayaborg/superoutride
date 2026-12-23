import type { CourseTimeBudgets } from '../content/course-time-budgets.js';
import type { RoadPosition } from '../course/course-route.js';
import type { createRouteCrossSections } from '../course/route-cross-sections.js';
import { createCheckpointClock } from './checkpoint-clock.js';
import type { PresentVehicle } from './present-vehicle.js';
import { rankRaceProgress } from './race-ranking.js';
import { createRouteProgress, type RouteRaceEvent } from './route-progress.js';
import { createRankLimitJudge, createRunOutcome, type GameOverCause, type RunStatus } from './run-outcome.js';
import { createStartPhase, type StartStatus } from './start-phase.js';

/** The one run status: the start phase's WAITING or READY before GO, then the run outcome's. */
export type RaceStatus = Exclude<StartStatus, 'GO'> | RunStatus;

/**
 * One accepted crossing: its competitor, line and its kind (a checkpoint or the finish line, which a CIRCUIT's laps
 * cross), the race time (`raceSeconds`), whether it finished the competitor's race, and the clock extension
 * it earned in ms (the player's checkpoints with a time limit; null otherwise).
 */
export interface RaceEvent {
  readonly competitorId: string;
  readonly landmark: RouteRaceEvent['landmark'];
  readonly kind: RouteRaceEvent['kind'];
  readonly lap: number;
  readonly finish: boolean;
  readonly timeSeconds: number;
  readonly extensionMs: number | null;
}

type RaceLines = ReturnType<typeof createRouteCrossSections>;

/** What the race lines have made of one competitor: its progress, its laps on a CIRCUIT and its finish. */
export interface RaceTally {
  readonly observer: ReturnType<typeof createRouteProgress>;
  /**
   * Race time its current lap began: GO for a competitor on the road then, else its latest FINISH line crossing; null
   * for one that appeared ahead until it first crosses the FINISH line.
   */
  lapStartSeconds: number | null;
  /** On a CIRCUIT, its fastest complete lap in seconds; null until it completes one, and on other course types. */
  bestLapSeconds: number | null;
  /** On a CIRCUIT, its latest complete lap in seconds; null until it completes one, and on other course types. */
  lastLapSeconds: number | null;
  /** Race time of its finish; null until it finishes. */
  finishSeconds: number | null;
}

/**
 * The tally of a competitor from `at`, whose current lap began at race time `lapStartSeconds`: 0 on the road at GO, null
 * for one appearing after it.
 */
export function createRaceTally(lines: RaceLines, at: RoadPosition, lapStartSeconds: number | null): RaceTally {
  return {
    observer: createRouteProgress(lines, at),
    lapStartSeconds,
    bestLapSeconds: null,
    lastLapSeconds: null,
    finishSeconds: null,
  };
}

/** A competitor as the judgement reads it: its vehicle's step, and its tally, which the judgement alone writes from GO. */
export interface JudgedCompetitor {
  readonly id: string;
  /** Its vehicle in the run; null while it is in it no longer or not yet. */
  readonly body: Pick<PresentVehicle, 'previous' | 'vehicle' | 'recovered'> | null;
  tally: RaceTally;
}

/**
 * The race's one judge: the start's count, the clock and its deadline, every competitor's crossings of the race lines
 * in the order of their race time, its laps and finish, the player's STAGE and the run's ending. It reads each
 * vehicle's step and moves none.
 */
export function createRaceJudgement<Competitor extends JudgedCompetitor>(options: {
  readonly lines: RaceLines;
  readonly circuit: boolean;
  /** The laps to the finish; null for a run without a finish. */
  readonly laps: number | null;
  readonly budgets: CourseTimeBudgets | null;
  readonly rankLimits: Readonly<Record<string, number>>;
  readonly playerId: string;
  /** The seconds a CHASE start counts once its rival has passed; null for a standing start. */
  readonly chaseSeconds: number | null;
}) {
  const { lines, circuit, laps, playerId } = options;
  const startPhase = createStartPhase();
  const clock = createCheckpointClock(options.budgets);
  const outcome = createRunOutcome();
  // RACE rank limits judge the player against every other competitor's crossings.
  const rankJudge = createRankLimitJudge(options.rankLimits, playerId);
  // The race gates the player has crossed since GO, across laps: the player is in STAGE playerGates + 1.
  let playerGates = 0;
  // One ordered stream per step: every competitor's accepted crossings at their race time.
  const noEvents: readonly RaceEvent[] = Object.freeze([]);
  let events = noEvents;
  const status = (): RaceStatus => (startPhase.status === 'GO' ? outcome.status : startPhase.status);
  // Accepts the competitor's next candidate at race time `timeSeconds`: its event, its lap and its finish.
  const accept = (c: Competitor, crossing: RouteRaceEvent, timeSeconds: number): RaceEvent => {
    const { tally } = c;
    const player = c.id === playerId;
    const finished = tally.observer.accept();
    if (circuit && crossing.kind === 'finish') {
      if (tally.lapStartSeconds !== null) {
        tally.lastLapSeconds = timeSeconds - tally.lapStartSeconds;
        tally.bestLapSeconds = Math.min(tally.bestLapSeconds ?? Infinity, tally.lastLapSeconds);
      }
      tally.lapStartSeconds = timeSeconds;
    }
    if (player) playerGates += 1;
    if (finished) tally.finishSeconds = timeSeconds;
    return Object.freeze({
      competitorId: c.id,
      landmark: crossing.landmark,
      kind: crossing.kind,
      lap: crossing.lap,
      finish: crossing.finish,
      timeSeconds,
      extensionMs: player ? clock.extensionAt(timeSeconds) : null,
    });
  };
  type Present = Competitor & { readonly body: NonNullable<Competitor['body']> };
  type Ending = { readonly seconds: number; readonly end: Parameters<typeof outcome.end>[0] };
  const failure = (seconds: number, cause: GameOverCause): Ending => ({
    seconds,
    end: { status: 'GAME_OVER', cause },
  });
  // Accepts the candidates in time order into `accepted` up to the earliest ending, and none after it: the player's
  // finish, a rank failure, or expiry. The clock decides the player's candidates against its deadline (one exactly at
  // it is accepted, and a checkpoint's award extends it at once); any other crossing at or after the deadline follows
  // the expiry, so expiry wins an exact tie with a rank failure. The player's own crossing is ordered first among equal
  // times, so it wins an exact tie with either failure.
  const settle = (
    candidates: readonly { c: Competitor; crossing: RouteRaceEvent; timeSeconds: number }[],
    accepted: RaceEvent[],
  ): Ending | null => {
    for (const { c, crossing, timeSeconds } of candidates) {
      const player = c.id === playerId;
      const deadline = clock.deadlineSeconds;
      if (player ? !clock.admit(crossing) : deadline !== null && deadline <= timeSeconds)
        return failure(deadline!, 'TIME');
      const event = accept(c, crossing, timeSeconds);
      accepted.push(event);
      if (rankJudge.observe([event]) !== null) return failure(timeSeconds, 'RANK');
      if (player && event.finish) return { seconds: timeSeconds, end: { status: 'GOAL' } };
    }
    const expiry = clock.expirySeconds;
    return expiry === null ? null : failure(expiry, 'TIME');
  };
  const judge = (competitors: readonly Present[]) => {
    clock.beginStep();
    // The step's crossing candidates of every competitor, in race-time order; a stable sort keeps competitor order
    // (player, then rivals) for equal times, and each competitor's own crossings stay in route order.
    const candidates = competitors
      .flatMap((c) =>
        c.tally.observer
          .crossings(c.body.previous, c.body.vehicle.course, c.body.recovered)
          .map((crossing) => ({ c, crossing, timeSeconds: clock.secondsAt(crossing.u) })),
      )
      .sort((x, y) => x.timeSeconds - y.timeSeconds);
    const accepted: RaceEvent[] = [];
    const ending = settle(candidates, accepted);
    if (accepted.length) events = Object.freeze(accepted);
    // Race time stops at the ending: the clock's time is then the ending's, the one record of it.
    clock.completeStep(ending?.seconds ?? null);
    if (ending) outcome.end(ending.end);
  };
  return Object.freeze({
    get status() {
      return status();
    },
    /** The GAME OVER cause; null otherwise. */
    get cause() {
      return outcome.cause;
    },
    clock,
    /** The countdown to GO: the seconds until GO and the signal lamps lit, both 0 from GO. */
    countdown: Object.freeze({
      get remainingSeconds() {
        return startPhase.remainingSeconds;
      },
      get signalLamps() {
        return startPhase.signalLamps;
      },
    }),
    /** The player's STAGE: one more than the race gates the player has crossed since GO, across laps. */
    get stage() {
      return playerGates + 1;
    },
    /** The last step's accepted crossings of every competitor, in race-time order. */
    get events() {
      return events;
    },
    /** WAITING becomes READY. */
    start: () => startPhase.begin(options.chaseSeconds),
    /** A CHASE rival has drawn level with the player: READY counts its seconds. */
    release: () => startPhase.release(),
    /**
     * Whether the player can end the run now: a running run without a finish (its run has no lap count), which
     * ends only so.
     */
    get endable(): boolean {
      return laps === null && status() === 'RUNNING';
    },
    /** The player ends a run without a finish, between steps: ENDED, its race time the clock's now. */
    end() {
      if (!this.endable) throw new Error('Only a running run without a finish is ended by the player');
      outcome.end({ status: 'ENDED' });
    },
    /**
     * Closes one step the `competitors` have moved through, the player first: READY counts it, each one's
     * progress where it is, and at GO every one on the road begins its race where it stands; a running step is judged.
     */
    step(competitors: readonly Competitor[]) {
      events = noEvents;
      const present = competitors.filter((c): c is Present => c.body !== null);
      if (startPhase.advance()) for (const c of present) c.tally = createRaceTally(lines, c.body.vehicle.course, 0);
      else if (status() === 'READY') for (const c of present) c.tally.observer.resync(c.body.vehicle.course);
      else if (status() === 'RUNNING') judge(present);
    },
    /**
     * The competitors present in the run and those who left it finished, ranked (`rankRaceProgress`), the player first
     * among equals: the one ranking POS and the opponent read.
     */
    ranking: (competitors: readonly Competitor[]) =>
      rankRaceProgress(
        competitors
          .filter((c) => c.body || c.tally.finishSeconds !== null)
          .map((c) => ({ competitorId: c.id, s: c.tally.observer.state.s, finishSeconds: c.tally.finishSeconds })),
      ),
  });
}
