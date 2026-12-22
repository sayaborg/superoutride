import { routeSectionS } from '../course/course-route.js';
import { createRouteCrossSections } from '../course/route-cross-sections.js';
import type { DrivingInput } from '../vehicle/driving-input.js';
import type { VehicleState } from '../vehicle/physics/vehicle-physics.js';
import { driverSteering, type SteeringRule } from '../vehicle/steering-rule.js';
import {
  createCompetitorObservation,
  writeCompetitorObservation,
  type CompetitorObservation,
} from './competitor-observation.js';
import type { PlayerContacts } from './contact-log.js';
import { createCourseLaneField } from './course-lane-field.js';
import type { CrossingCarObservation } from './crossing-cars.js';
import { STEPS_PER_SECOND } from './fixed-step.js';
import { nextParting } from './next-parting.js';
import type { KnockedObjectObservation } from './object-contacts.js';
import { createPresentVehicles } from './present-vehicle.js';
import { createRaceDriving } from './race-driving.js';
import { createRaceField, type Competitor } from './race-field.js';
import { createRaceJudgement, type RaceStatus, type RaceTally } from './race-judgement.js';
import type { RecoveryState } from './recovery.js';
import type { createRouteRuntime } from './route-runtime.js';
import type { RunSetup } from './run-setup.js';
import { createSlowDown, type SlowDownUtilizations } from './slow-down.js';

type RouteRuntime = ReturnType<typeof createRouteRuntime>;

const IDLE: DrivingInput = Object.freeze({ steering: 0, throttle: false, brake: false });

/**
 * Field composition over shared course readers, ordinary mechanics and ordered physical gates. The race
 * builds every competitor's mechanics, the player's included, from its run entry's vehicle and each
 * rival's driver from its entry's vehicle; callers supply the player's input only.
 */
export function createCourseRace(options: {
  readonly setup: RunSetup;
  readonly runtime: RouteRuntime;
  /**
   * The steering rule the player drives by while the player's own input reaches its vehicle; the default rule when
   * absent. A driver, the player's run driver included, drives by its own rule.
   */
  readonly playerSteering?: SteeringRule;
  /** The player's SLOW DOWN stages' utilizations; the owner's (`SLOW_DOWN.utilizations`) when absent. */
  readonly slowDownUtilizations?: SlowDownUtilizations;
  /** The safety net's progress count in seconds; the owner's (`PLANNED_DRIVER.progressSeconds`) when absent. */
  readonly progressSeconds?: number;
}) {
  const { setup, runtime } = options;
  const { course, plan, entries } = setup;
  const lines = createRouteCrossSections(course, plan.laps);
  // The lanes and the racing line every driver and recovery reads.
  const laneField = createCourseLaneField(runtime.route, setup.racingLines);
  // A circuit's lap: its Sections, each once.
  const lapLength =
    course.type === 'CIRCUIT'
      ? course.sections.reduce((sum, section) => sum + section.coordinates.domain.end, 0)
      : null;
  // Every advanced fixed step, READY and after the ending included; it stops only when no step runs. Its seconds are
  // made from the count, never summed.
  let simulationSteps = 0;
  const simulationSeconds = () => simulationSteps / STEPS_PER_SECOND;
  // The vehicles on the road: the field puts them on it and takes them off, and the driving moves them. A rival going on
  // along a road not taken, or running as a point, is in the run but not on it: out of contact and out of every driver's
  // sight.
  const road = createPresentVehicles(entries.map((entry) => entry.id));
  const { vehicle: playerVehicle } = entries[0]!;
  const playerSteering = driverSteering(
    options.playerSteering ?? playerVehicle.drivingDefinition.compiledDriving.defaultSteering,
    setup.mechanicsOf(playerVehicle).model,
  );
  const driving = createRaceDriving({
    setup,
    runtime,
    laneField,
    lapLength,
    road,
    playerSteering,
    progressSeconds: options.progressSeconds,
  });
  const { placement, laneDriving } = driving;
  const field = createRaceField({
    setup,
    runtime,
    laneField,
    lines,
    lapLength,
    road,
    placement,
    laneDriving,
    playerSteering,
    simulationSeconds,
  });
  const { player, rivals, competitors, traffic } = field;
  const judgement = createRaceJudgement<Competitor>({
    lines,
    circuit: course.type === 'CIRCUIT',
    laps: plan.laps,
    budgets: setup.budgets,
    rankLimits: setup.rankLimits,
    playerId: player.id,
    chaseSeconds: plan.chase?.seconds ?? null,
  });
  // SLOW DOWN for the player, planned with its vehicle's mechanics.
  const slowDown = createSlowDown(
    runtime.readers,
    runtime.route,
    setup.mechanicsOf(playerVehicle),
    options.slowDownUtilizations,
  );
  // Borrowed competitor observations: every advance overwrites them at the end of its fixed step.
  const competitorObservations = entries.map(({ id, vehicle, color }) =>
    createCompetitorObservation(
      id,
      vehicle.vehicleDefinition.compiledVehicle.id,
      color,
      vehicle.vehicleDefinition.listing.form,
    ),
  );
  const playerObservation = competitorObservations[0]!,
    rivalObservations = competitorObservations.slice(1);
  const publish = () => {
    for (let i = 0; i < competitors.length; i += 1) {
      const { body } = competitors[i]!;
      writeCompetitorObservation(
        competitorObservations[i]!,
        body.vehicle,
        body.step.input,
        simulationSeconds(),
        body.actor.contactResponse,
      );
    }
    for (const vehicle of traffic)
      writeCompetitorObservation(
        vehicle.observation,
        vehicle.vehicle,
        vehicle.step.input,
        simulationSeconds(),
        vehicle.actor.contactResponse,
      );
  };
  // Only rivals and traffic in the resident window are observable; this is the single residency decision.
  const visible: CompetitorObservation[] = [];
  const visibleTraffic: CompetitorObservation[] = [];
  const observations = () => {
    visible.length = 0;
    for (let i = 0; i < rivals.length; i += 1)
      if (rivals[i]!.present && runtime.route.at(rivals[i]!.actor.vehicle.course.s))
        visible.push(rivalObservations[i]!);
    visibleTraffic.length = 0;
    for (const vehicle of traffic)
      if (runtime.route.at(vehicle.vehicle.course.s)) visibleTraffic.push(vehicle.observation);
    driving.crossings();
  };
  const observed: {
    readonly player: CompetitorObservation;
    readonly rivals: readonly CompetitorObservation[];
    /** Traffic observations, separate from the competitors'. */
    readonly traffic: readonly CompetitorObservation[];
    /** The movable objects knocked so far, flying or landed, in the order they were knocked. */
    readonly knocked: readonly KnockedObjectObservation[];
    /** The crossing cars standing or crossing in the resident window. */
    readonly crossings: readonly CrossingCarObservation[];
  } = {
    player: playerObservation,
    rivals: visible,
    traffic: visibleTraffic,
    knocked: driving.knocked,
    crossings: driving.crossings(),
  };
  publish();
  const step = (input: DrivingInput | null) => {
    const { status } = judgement;
    if (status === 'WAITING') return;
    if (status === 'READY' && !plan.chase) driving.hold(competitors, input);
    else {
      if (status === 'READY' && field.approach()) judgement.release();
      field.settle();
      driving.step(competitors, traffic, input, status);
      field.renewTraffic();
    }
    judgement.step(competitors);
    if (status !== 'RUNNING') return;
    if (judgement.status === 'GOAL') driving.takeOver(player);
    // Presence holds from the ending: the step's end, after it, makes no departure or appearance.
    if (judgement.status === 'RUNNING') field.renewRivals(judgement.stage);
  };

  return Object.freeze({
    player,
    rivals,
    /**
     * The traffic present, in order of appearance: no competitor, so no rank, route choice, progress, events or records.
     */
    traffic: traffic as readonly {
      readonly id: string;
      readonly vehicle: VehicleState;
      readonly step: { readonly state: RecoveryState };
    }[],
    clock: judgement.clock,
    /**
     * Seconds of every fixed step advanced so far, READY and after the ending included: the time base of displays
     * timed across the ending, such as a shift's.
     */
    get simulationSeconds() {
      return simulationSeconds();
    },
    /**
     * The SLOW DOWN stage (0 when it does not show): while the player's own input drives it in a running run and it is
     * not in flight, the highest stage whose plan along its lateral its speed exceeds half a second ahead, held for a
     * blink period before it falls ([SLOW DOWN](../../docs/browser.md#slow-down)).
     */
    get slowDown() {
      return slowDown.stage;
    },
    /**
     * The side of the next parting ahead of the player before any checkpoint or finish (`nextParting`), until the run
     * ends; null otherwise.
     */
    get nextParting(): 'left' | 'right' | null {
      if (judgement.status === 'GOAL' || judgement.status === 'GAME_OVER') return null;
      const occurrence = runtime.route.at(player.progress.s);
      return occurrence
        ? nextParting(course.gates, occurrence.section, routeSectionS(occurrence, player.progress.s))
        : null;
    },
    /** The player's STAGE (`createRaceJudgement`). */
    get stage() {
      return judgement.stage;
    },
    /** The player's LAP on a CIRCUIT: one more than its accepted finishes, at most the run's lap count if any. */
    get lap() {
      return Math.min(plan.laps ?? Infinity, player.progress.acceptedFinishCount + 1);
    },
    /**
     * The player's rank among the competitors present in the run (`rankRaceProgress`) and their count: the one
     * standing every display reads.
     */
    get standing(): { readonly rank: number; readonly count: number } {
      const standings = judgement.ranking(competitors);
      return { rank: standings.find((s) => s.competitorId === player.id)!.rank, count: standings.length };
    },
    /**
     * The player's opponent (K, 2026-12-07), which the view marks and the HUD measures to: of the competitors present,
     * the one ranked just above the player, or second when the player leads; its rank, and its Route station less the
     * player's in metres, positive while it is ahead and negative behind. Null when the player is alone.
     */
    get opponent(): { readonly id: string; readonly rank: number; readonly gap: number } | null {
      const standings = judgement.ranking(competitors);
      const at = standings.findIndex((s) => s.competitorId === player.id);
      const other = standings[at === 0 ? 1 : at - 1];
      if (!other) return null;
      const c = rivals.find((rival) => rival.id === other.competitorId)!;
      return { id: c.id, rank: other.rank, gap: c.actor.vehicle.course.s - player.actor.vehicle.course.s };
    },
    /**
     * The rank limit N of the player's next race gate: the player fails there when N other competitors cross it first.
     * Null when that gate has none or the player has finished.
     */
    get nextRankLimit(): number | null {
      const next = player.progress.next;
      return next && Object.hasOwn(setup.rankLimits, next.landmark.id) ? setup.rankLimits[next.landmark.id]! : null;
    },
    /**
     * A CHASE rival's Route station less the player's from READY until it appears, where it would be on a road reaching
     * so far back (K, 2026-11-20); null otherwise.
     */
    get approachGap(): number | null {
      return judgement.status === 'READY' ? field.approachGap : null;
    },
    /**
     * The run's one status (WAITING and READY before GO, then RUNNING, GOAL, GAME_OVER or ENDED) and GAME OVER cause.
     */
    outcome: Object.freeze({
      get status(): RaceStatus {
        return judgement.status;
      },
      get cause() {
        return judgement.cause;
      },
      /**
       * The race time of the GOAL, GAME OVER or ENDED, where the race clock stopped; null before. At GOAL it is the
       * player's finish crossing. The field keeps driving after it.
       */
      get endSeconds(): number | null {
        const { status } = judgement;
        return status === 'WAITING' || status === 'READY' || status === 'RUNNING'
          ? null
          : judgement.clock.elapsedSeconds;
      },
    }),
    /** The last step's accepted crossings of every competitor, in race-time order. */
    get events() {
      return judgement.events;
    },
    /** The last step's rivals joining the run and reaching forks, in order. */
    get presenceEvents() {
      return field.presenceEvents;
    },
    /**
     * The last step's contacts of the player's vehicle: each barrier line pushing it, with its friction's power, and
     * each contact that began, with its counterpart and its damper term's work.
     */
    get playerContacts(): PlayerContacts {
      return driving.playerContacts;
    },
    start: judgement.start,
    /** Whether the player can end the run now. */
    get endable(): boolean {
      return judgement.endable;
    },
    end: () => judgement.end(),
    laneField,
    /**
     * One fixed step of SIM_DT; the race takes no step length. `input` is the player's; null hands the player to its
     * Run driver for the step (the player's own input resumes when one is given).
     */
    advance(input: DrivingInput | null) {
      driving.begin();
      field.begin();
      player.body.step.input = input ?? IDLE;
      step(input);
      simulationSteps += 1;
      slowDown.update(player.actor.vehicle, input !== null && judgement.status === 'RUNNING');
      driving.end();
      publish();
      return driving.stepObservation;
    },
    /**
     * Manual recovery of the player: the ordinary recovery toward its lane, then a progress baseline reset that awards
     * no progress, then a fresh observation.
     */
    recoverPlayer() {
      if (!driving.recoverPlayer(player)) return;
      player.tally.observer.resync(player.actor.vehicle.course);
      publish();
    },
    observe() {
      observations();
      return observed;
    },
    countdown: judgement.countdown,
    /** The read-only Route. */
    route: runtime.route,
    courseType: course.type,
    /** The laps to the finish; null for a run without a finish. */
    lapCount: plan.laps,
    /** A competitor's clock: its finish time, else race time. */
    competitorSeconds: (c: Competitor) => c.tally.finishSeconds ?? judgement.clock.elapsedSeconds,
  });
}

type CourseRace = ReturnType<typeof createCourseRace>;

/**
 * The race facts displays and sound effects read (the HUD, RESULT and the run's effects): the run's published state,
 * never its controls, mechanics or other competitors' internals.
 */
export type RaceFacts = Pick<
  CourseRace,
  | 'events'
  | 'presenceEvents'
  | 'simulationSeconds'
  | 'slowDown'
  | 'stage'
  | 'nextParting'
  | 'lap'
  | 'lapCount'
  | 'courseType'
  | 'standing'
  | 'nextRankLimit'
  | 'opponent'
  | 'approachGap'
  | 'outcome'
> & {
  readonly clock: Pick<CourseRace['clock'], 'elapsedSeconds' | 'deadlineSeconds' | 'lastExtension'>;
  readonly countdown: Pick<CourseRace['countdown'], 'signalLamps'>;
  readonly player: {
    readonly id: string;
    readonly tally: Pick<RaceTally, 'lapStartSeconds' | 'lastLapSeconds' | 'bestLapSeconds'>;
  };
};
