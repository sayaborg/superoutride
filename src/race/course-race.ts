import type { RunSetup, RunEntry } from './run-setup.js';
import { createCheckpointClock, raceEventSeconds } from './checkpoint-clock.js';
import { rankRaceProgress } from './race-ranking.js';
import { createRankLimitJudge, createRunOutcome, type RunStatus } from './run-outcome.js';
import { createRouteProgress, type RouteRaceEvent } from './route-progress.js';
import { createRouteCrossSections } from './route-cross-sections.js';
import { createCourseLaneField, LINE, roomy } from './course-lane-field.js';
import { createRecoveryState, recoverVehicle, type RecoveryState } from './recovery.js';
import {
  beginContactResponse,
  createContactResponse,
  contactResponseStopped,
  explosionSeed,
} from './contact-response.js';
import { createBodyContacts, createContactFaces } from './body-contacts.js';
import { createContactLog, type PlayerContacts } from './contact-log.js';
import { moveLength, type LaneIntent, type PathOffset } from './lane-following.js';
import { createTrafficField, type TrafficMotion } from './traffic.js';
import { createVehiclePlacement } from './vehicle-placement.js';
import { createLaneDriving } from './lane-driving.js';
import { createSlowDown, type SlowDownUtilizations } from './slow-down.js';
import {
  advancePresentVehicle,
  createPresentVehicle,
  type PresentVehicle,
  type VehicleActor,
  type VehicleDriving,
} from './present-vehicle.js';
import { READY_SECONDS, RUN_RULE_LIMITS } from '../course/run-rules.js';
import { createRivalPace } from './rival-pace.js';
import {
  createPlannedDriverWorkspace,
  createVariablePlannedDriver,
  drivingDomainBefore,
  PLANNED_DRIVER,
  plannedSpeed,
} from './planned-driver.js';
import { courseBoundaryAt } from '../course/course-boundaries.js';
import type { CompiledSection } from '../course/compiler/course-graph.js';
import type { DrivingInput } from '../vehicle/driving-input.js';
import { createVehicle, placeVehicle, updateVehicle, type VehicleState } from '../vehicle/physics/vehicle-physics.js';
import { createStartPhase, type StartStatus } from './start-phase.js';
import type { VehicleModel } from '../vehicle/physics/vehicle-model.js';
import type { DriverSteering } from '../vehicle/physics/vehicle-calibration.js';
import { driverSteering, type SteeringRule } from '../vehicle/steering-rule.js';
import {
  createCompetitorObservation,
  writeCompetitorObservation,
  type CompetitorObservation,
} from './competitor-observation.js';
import { SIM_DT } from './fixed-step.js';
import { countSafetyNet, createSafetyNet, placeSafetyNet } from './safety-net.js';
import { createBarrierContacts } from './barrier-contacts.js';
import { AFTERFIRE_SALT, vehicleWord } from './seed-mix.js';
import { createRoadsideObjects, type KnockedObjectObservation } from './object-contacts.js';
import { createCrossingCars, type CrossingCarObservation } from './crossing-cars.js';
import type { createRouteRuntime } from './route-runtime.js';
import { gridRouteS, routeSectionS } from '../course/course-route.js';
import { nextParting } from './next-parting.js';

type RouteRuntime = ReturnType<typeof createRouteRuntime>;

/** The one run status: the start phase's WAITING or READY before GO, then the run outcome's. */
export type RaceStatus = Exclude<StartStatus, 'GO'> | RunStatus;

/**
 * One accepted crossing: its competitor, line and its kind (a checkpoint or the finish line, which a CIRCUIT's laps
 * cross), the race time (step start + u × SIM_DT), whether it finished the competitor's race, and the clock extension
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

/**
 * A rival's joining the run or reaching a fork (K, 2026-12-08): `join` as an entry appearing on the road appears,
 * `fork` as it or the player first passes a fork it reaches while it takes part, `ahead` where it does, `leaves` where
 * it is the fork it leaves at (K, 2026-12-20).
 */
export type PresenceEvent =
  | { readonly competitorId: string; readonly kind: 'join' }
  | { readonly competitorId: string; readonly kind: 'fork'; readonly ahead: boolean; readonly leaves: boolean };

/**
 * How much faster than the player an entry appearing on the road appears (m/s, K, 2026-12-07 and 2026-12-16): the same
 * for every appearance.
 */
export const APPEARANCE_CLOSING = 8;

/** A rival's pace and the setter of its driver's utilization. */
interface RivalPacing {
  readonly pace: ReturnType<typeof createRivalPace>;
  readonly set: (utilization: number) => void;
}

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
  const { course, configuration, budgets, entries, rankLimits } = options.setup;
  const { initialSpeed } = configuration;
  const { runtime } = options;
  // Entries sharing a vehicle share its model, which the run built. Every planned driver steers by its style's rule;
  // the player's own input by its own rule (`playerSteering`), else by the default rule,
  // resolved once on each model's vehicle.
  const defaultSteerings = new Map<VehicleModel, Readonly<DriverSteering>>();
  const modelOf = (vehicle: RunEntry['vehicle']) => {
    const { model } = options.setup.mechanicsOf(vehicle);
    if (!defaultSteerings.has(model))
      defaultSteerings.set(model, driverSteering(vehicle.drivingDefinition.compiledDriving.defaultSteering, model));
    return model;
  };
  const defaultSteering = (model: VehicleModel) => defaultSteerings.get(model)!;
  const steeringOf = (body: PresentVehicle) => body.driving?.driver.steering ?? defaultSteering(body.model);
  // Every rival drives its own driver at the utilization its pace sets, at its vehicle's whole speed (K, 2026-11-12).
  const drivingOf = (entry: RunEntry) => {
    const pace = createRivalPace(entry.vehicle.drivingDefinition.compiledDriving.roles.rival, SIM_DT);
    const { model, limits, speedCap } = options.setup.mechanicsOf(entry.vehicle);
    const variable = createVariablePlannedDriver(model, limits, pace.utilization, speedCap, true);
    return { driver: variable.driver, pace, set: variable.set };
  };
  const clock = createCheckpointClock(budgets);
  const outcome = createRunOutcome();
  const startPhase = createStartPhase();
  const lines = createRouteCrossSections(runtime.route, course, configuration.lapCount);
  // The lanes and the racing line every driver and recovery reads.
  const laneField = createCourseLaneField(runtime.route, options.setup.racingLines);
  // A circuit's lap: its Sections around the cycle from the entry.
  let lapLength: number | null = null;
  if (course.type === 'CIRCUIT') {
    lapLength = 0;
    let section = course.entry;
    do {
      lapLength += section.coordinates.domain.end;
      section = section.outgoing[0]!.to.section;
    } while (section !== course.entry);
  }
  // A driver takes the racing line at route station s from lateral l, holding l's offset from the line (written to
  // `offset`).
  const lineProbe: LaneIntent = { lane: LINE, at: 0 };
  const lineOffset = (): PathOffset => ({
    from: 0,
    to: 0,
    at: 0,
    length: 0,
    clearing: false,
    beside: null,
    alongside: new Map(),
  });
  const takeLine = (intent: LaneIntent, s: number, l: number, offset = lineOffset()) => {
    const from = l - laneField.targetL(s, lineProbe);
    intent.lane = LINE;
    intent.at = s;
    intent.offset = () => from;
    Object.assign(offset, { from, to: from, at: s, length: 0, clearing: false, beside: null });
    offset.alongside.clear();
    return offset;
  };
  // A competitor: its present vehicle (`body`), which the race moves, and its part in the race. A rival's driver drives
  // it, paced when `pacing` is set; the player's input comes from its composition until the takeover after GOAL.
  const competitor = (
    id: string,
    actor: VehicleActor,
    driving: VehicleDriving | null,
    pacing: RivalPacing | null,
    stages: RunEntry['stages'],
    /** Whether it appears on the road, absent until then; else it is in the run from the grid. */
    appearsOnRoad = false,
  ) => {
    const body = createPresentVehicle(id, actor, driving, defaultSteering(actor.model), (self, s) =>
      placement.recoveryPlace(self, s),
    );
    return {
      id,
      /** Its present vehicle. */
      body,
      /** Its mechanics. */
      get actor(): VehicleActor {
        return body.actor;
      },
      /** A rival's pace and the utilization setter of its driver; null for the player. */
      pacing,
      /** The stages this competitor takes part in; null for the whole run. */
      stages,
      /**
       * Whether the competitor is in the run: one that has not yet appeared or has left is never moved, ranked,
       * judged, drawn or voiced.
       */
      present: !appearsOnRoad,
      /** Whether the competitor has entered the run; its leaving is final. */
      appeared: !appearsOnRoad,
      observer: createRouteProgress(lines, body.vehicle.course),
      get progress() {
        return this.observer.state;
      },
      /**
       * Race time its current lap began: GO for a competitor on the grid, else its latest FINISH line crossing; null for
       * one that appeared ahead until it first crosses the FINISH line.
       */
      lapStartSeconds: (appearsOnRoad ? null : 0) as number | null,
      /** On a CIRCUIT, its fastest complete lap in seconds; null until it completes one, and on other course types. */
      bestLapSeconds: null as number | null,
      /** On a CIRCUIT, its latest complete lap in seconds; null until it completes one, and on other course types. */
      lastLapSeconds: null as number | null,
      /** The race time of each race line it has crossed (every checkpoint and FINISH line, every lap), in order. */
      crossingSeconds: [] as number[],
      /** The ID of the FINISH gate it finished at; null until it finishes. */
      finishGateId: null as string | null,
      /** Race time of its finish: its last crossing, which no later crossing follows; null until it finishes. */
      get finishSeconds(): number | null {
        return this.finishGateId === null ? null : this.crossingSeconds.at(-1)!;
      },
    };
  };
  // Every competitor drives the model of its entry's vehicle, spawned at its grid slot with the run's start speed,
  // or, appearing on the road, where and as fast as it appears.
  const spawn = (entry: RunEntry, at: { s: number; l: number; initialSpeed: number }): VehicleActor => {
    const model = modelOf(entry.vehicle);
    const vehicle = createVehicle(model, runtime.readers, {
      ...at,
      seed: vehicleWord(options.setup.seed, AFTERFIRE_SALT, entry.id),
    });
    return {
      vehicle,
      model,
      recovery: createRecoveryState(vehicle),
      contactResponse: createContactResponse(entry.vehicle.vehicleDefinition.listing.contactResponse),
    };
  };
  const [playerEntry, ...rivalEntries] = entries;
  const playerSlot = playerEntry!.slot!;
  const playerActor = spawn(playerEntry!, { s: gridRouteS(runtime.route, playerSlot), l: playerSlot.l, initialSpeed });
  const player = competitor(playerEntry!.id, playerActor, null, null, null);
  // SLOW DOWN for the player, planned with its vehicle's mechanics.
  const slowDown = createSlowDown(
    runtime.readers,
    runtime.window,
    options.setup.mechanicsOf(playerEntry!.vehicle),
    options.slowDownUtilizations,
  );
  // The player's own steering rule on its vehicle, resolved once; its driver's rule while a driver drives it.
  const playerOwnSteering = options.playerSteering
    ? driverSteering(options.playerSteering, playerActor.model)
    : defaultSteering(playerActor.model);
  // An appearance on the road must lie within the Route the runtime keeps loaded about the player: ahead of it, its
  // forward distance less one step, behind it its rear distance less one step.
  for (const entry of rivalEntries) {
    if (!entry.appears) continue;
    const { offset } = entry.appears;
    const { forwardMeters, rearMeters, maximumStepMeters } = runtime.coverage;
    if ((offset > 0 ? forwardMeters : rearMeters) - maximumStepMeters < Math.abs(offset))
      throw new RangeError(`${entry.id}: an appearance on the road beyond the loaded Route`);
  }
  // RACE rank limits judge the player against every other competitor's crossings.
  const judge = createRankLimitJudge(rankLimits, player.id);
  const rivalDriving = rivalEntries.map(drivingOf);
  const rivals = rivalEntries.map((entry, rivalIndex) => {
    // A grid rival takes the racing line from its slot; an entry appearing on the road names its lane, read where it
    // appears, and a CHASE rival takes the line where it appears; until then nothing reads it.
    const width = modelOf(entry.vehicle).compiledVehicle.footprint;
    const intent: LaneIntent = { lane: LINE, at: 0, ...(entry.appears && { width }) };
    // A grid rival takes the racing line from its slot; one appearing on the road when it appears, from its lane.
    const offset = entry.slot ? takeLine(intent, gridRouteS(runtime.route, entry.slot), entry.slot.l) : lineOffset();
    // Until it appears, an entry appearing on the road waits unmoved at the player's slot; nothing reads it.
    const at = entry.slot ?? playerSlot;
    const { driver, pace, set } = rivalDriving[rivalIndex]!;
    return competitor(
      entry.id,
      spawn(entry, { s: gridRouteS(runtime.route, at), l: at.l, initialSpeed }),
      {
        driver,
        intent,
        offset,
        // Drivers plan in turn: the player's at phase 0, each rival's at its place on the entry list.
        workspace: createPlannedDriverWorkspace(rivalIndex + 1),
        target: (s: number) => laneField.targetL(s, intent),
        net: createSafetyNet(),
      },
      { pace, set },
      entry.stages,
      entry.appears !== null,
    );
  });
  const resync = (c: typeof player) => c.observer.resync(c.actor.vehicle.course);
  // A CHASE rival (K, 2026-11-20) stands on no grid: it passes the player in the slot beside the player's at its top
  // speed READY_SECONDS after READY begins, coming along the road at that speed from where it puts it then, or from the
  // Route's start as late as the road behind the player needs. Until it appears it is absent.
  const chaserIndex = rivalEntries.findIndex((entry) => entry.beside !== null);
  const chaser = chaserIndex < 0 ? null : rivals[chaserIndex]!;
  const chase = chaser && {
    entry: rivalEntries[chaserIndex]!,
    /** Where it passes the player: the player's station, held through READY. */
    passS: playerActor.vehicle.course.s,
    /** Its top speed: its drivers' speed cap, the steady speed on a level straight (`RunMechanics.speedCap`). */
    speed: options.setup.mechanicsOf(rivalEntries[chaserIndex]!.vehicle).speedCap,
    /** READY's fixed steps so far, and whether it has drawn level with the player. */
    readySteps: 0,
    passed: false,
  };
  if (chaser) chaser.present = chaser.appeared = false;
  /** Where a CHASE rival is, or would be on a road reaching so far back, at READY's present step. */
  const chaseS = () => chase!.passS - chase!.speed * (READY_SECONDS - chase!.readySteps * SIM_DT);
  const competitors = [player, ...rivals];
  // The competitors present in the run, the player first, in competitor order, and their present vehicles.
  let active = competitors.filter((c) => c.present);
  // The rivals going on along a road not taken's picture (`leave`), each with its way there.
  const onPicture = new Map<(typeof competitors)[number], PictureWay>();
  // The rivals outside the live window, running as points (`runPoint`), each with its speed plan's workspace.
  const points = new Map<(typeof competitors)[number], ReturnType<typeof createPlannedDriverWorkspace>>();
  let activeBodies = active.map((c) => c.body);
  // Every vehicle present: the present competitors, then the traffic. Contacts, sightings and placement read it.
  const bodies: PresentVehicle[] = [];
  const refreshBodies = () => {
    activeBodies = active.map((c) => c.body);
    bodies.length = 0;
    // A rival going on along a road not taken's picture, or running as a point, is out of contact and out of every
    // driver's sight.
    bodies.push(...active.filter((c) => !onPicture.has(c) && !points.has(c)).map((c) => c.body), ...traffic);
  };
  // Body contacts push present vehicles apart, by one face rule for every pair (fixed objects included); the run's
  // driving definition holds the spring-damper.
  const contactFaces = createContactFaces(runtime.readers.coordinates, options.setup.bodyContact);
  // The player's contacts of each step, published at its end.
  const contactStarts = new Set<string>();
  const contactLog = createContactLog(player.id, (id) => contactStarts.add(id));
  let playerContacts: PlayerContacts = contactLog.publish();
  const bodyContacts = createBodyContacts(contactFaces, SIM_DT, contactLog);
  // Walls and course limits push every present vehicle back with the same spring-damper.
  const barrierContacts = createBarrierContacts(
    runtime.readers.coordinates,
    runtime.window,
    runtime.route,
    options.setup.bodyContact,
    contactFaces,
    SIM_DT,
    contactLog,
  );
  // Standing roadside objects push every present vehicle back as a vehicle would; movable ones are knocked away.
  const roadsideObjects = createRoadsideObjects({
    route: runtime.window,
    coordinates: runtime.readers.coordinates,
    height: runtime.readers.height,
    extent: runtime.readers.extent,
    faces: contactFaces,
    step: SIM_DT,
    log: contactLog,
  });
  // Crossing cars meet every present vehicle as vehicles meet each other.
  const crossingCars = createCrossingCars({
    route: runtime.window,
    coordinates: runtime.readers.coordinates,
    height: runtime.readers.height,
    extent: runtime.readers.extent,
    faces: contactFaces,
    step: SIM_DT,
    log: contactLog,
    vehicleOf: options.setup.crossingVehicleOf,
  });
  // Placement and the drivers' lane decisions read the present vehicles.
  const placement = createVehiclePlacement({ window: runtime.window, laneField, roadsideObjects, bodies });
  const laneDriving = createLaneDriving({
    road: runtime.readers,
    window: runtime.window,
    laneField,
    roadsideObjects,
    bodies,
    lapLength,
    takeLine,
    sightAhead: PLANNED_DRIVER.lookahead,
  });
  // The race gates the player has crossed since GO, across laps: the player is in STAGE playerGates + 1.
  let playerGates = 0;
  const { view } = runtime.coverage;
  // The live window (Stage LW): the Route within `liveWindow` metres of the player either way, holding all the view
  // shows (`resolveLoadingCoverage`). A rival or traffic vehicle drives as a vehicle only inside it. On a circuit a rival
  // is as far from the player as around the lap, as drivers see it: one a lap ahead closing from behind is in it.
  const liveWindow = RUN_RULE_LIMITS.liveWindow;
  const live = (s: number) => {
    let ds = s - player.actor.vehicle.course.s;
    if (lapLength !== null) ds -= Math.round(ds / lapLength) * lapLength;
    return Math.abs(ds) <= liveWindow;
  };
  // A competitor out of view lies behind the camera or beyond the farthest rendered depth.
  const outOfView = (s: number) => {
    const cameraS = player.actor.vehicle.course.s - view.cameraDistance;
    return s < cameraS || s - cameraS > view.far;
  };
  // An entry appearing on the road (K, 2026-12-07) is reached when the player passes its point, `at` metres into its
  // Section, in the entry's first stage: from then it appears `offset` metres from the player, at the player's speed
  // then and `APPEARANCE_CLOSING` more, its progress counting the gates after that station.
  // On a lane, that Section's lane `lane`, it waits for a later step while that place lies outside the Section, its lane
  // there has no room for it (`roomy`), its place lies on another vehicle's footprint, or a vehicle behind could not
  // stop for it; then it drives from its lane's centre (`driveFrom`).
  // Along a road coming in's picture (`road`, K 2026-12-20), it waits while that place lies off the picture; then it
  // comes in along it out of contact as one leaving goes on along a road not taken's (`goOn`), from the picture's
  // middle to the centre of lane `lane` of the picture's Section at its end, and drives from there (`comeIn`).
  const reached = new Map<(typeof rivals)[number], { readonly lane: LaneIntent; readonly end: number }>();
  // The rivals keeping their lanes on a road coming in, each with its racing line driving, held until it joins.
  const joining = new Map<(typeof rivals)[number], VehicleDriving>();
  // The step's joins and parts, in order.
  const noPresence: readonly PresenceEvent[] = Object.freeze([]);
  let presence = noPresence;
  const stepPresence: PresenceEvent[] = [];
  // How a rival drives from the centre of its lane `own` at route station s: on the road drivers drive it takes the
  // racing line from there; on another road (a road coming in) it keeps its lane as traffic does until that lane is a
  // lane of the road drivers drive (`join`).
  const driveFrom = (c: (typeof rivals)[number], s: number, own: LaneIntent) => {
    const line = c.body.driving!;
    if (laneField.roadLanes(s, own.width).includes(own.lane)) {
      takeLine(line.intent, s, laneField.targetL(s, own), line.offset!);
      line.target = (station: number) => laneField.targetL(station, line.intent);
      return { driving: line, keeps: null };
    }
    const driving: VehicleDriving = {
      ...line,
      intent: own,
      offset: null,
      target: (station: number) => laneField.targetL(station, own),
    };
    return { driving, keeps: line };
  };
  const show = (c: (typeof rivals)[number], entry: RunEntry, at: { s: number; l: number; initialSpeed: number }) => {
    c.body.actor = spawn(entry, at);
    // It starts where it appears: it moved from nowhere, so its contacts sweep nothing before it.
    Object.assign(c.body.previous, { s: at.s, l: at.l });
    c.observer = createRouteProgress(lines, c.actor.vehicle.course, at.s);
    c.present = c.appeared = true;
    stepPresence.push(Object.freeze({ competitorId: c.id, kind: 'join' }));
  };
  const appear = () => {
    let appeared = false;
    const playerS = player.actor.vehicle.course.s;
    const here = runtime.route.at(playerS);
    for (let i = 0; i < rivals.length; i += 1) {
      const c = rivals[i]!;
      const entry = rivalEntries[i]!;
      const { appears } = entry;
      if (c.appeared || !appears) continue;
      let place = reached.get(c);
      if (!place) {
        if (playerGates + 1 !== entry.stages!.first || here?.section.id !== appears.section) continue;
        if (playerS - here.start < appears.at) continue;
        // Its lane as an index of the Section's lanes, from the Section's start.
        const lanes = here.section.lanes.elements.filter((element) => element.kind === 'lane');
        const index = lanes.findIndex((element) => element.lane.id === appears.lane);
        place = { lane: { lane: index, at: here.start, width: c.body.driving!.intent.width }, end: here.end };
        reached.set(c, place);
      }
      const s = playerS + appears.offset;
      const speed = player.actor.vehicle.speed + APPEARANCE_CLOSING;
      if (appears.road !== null) {
        const there = runtime.route.at(s);
        const road = there && picture(there.section, `${appears.road}-`);
        const at = there && s - there.start;
        if (!road || at! < road.from || at! >= road.to) continue;
        const lanes = there.section.lanes.elements.flatMap((e) => (e.kind === 'lane' ? [e.lane] : []));
        const lane = lanes.findIndex((l) => l.id === appears.lane);
        const end = courseBoundaryAt(lanes[lane]!.center, road.to) - road.middle(road.to);
        const way: PictureWay = {
          ...road,
          start: there.start,
          origin: there.lateralOrigin,
          at: at!,
          from: at!,
          off: 0,
          end,
          speed,
          lane,
        };
        onPicture.set(c, way);
        // Its vehicle is made on its lane there, a place on the road, then placed on its way, which may lie beyond.
        const lateral = courseBoundaryAt(lanes[lane]!.center, at!) - way.origin;
        show(c, entry, { s, l: lateral, initialSpeed: speed });
        placeOnWay(c, way);
        Object.assign(c.body.previous, { s, l: wayLateral(way, at!) - way.origin });
        appeared = true;
        continue;
      }
      const { lane } = place;
      if (s < lane.at || s >= place.end || !laneField.roomy(s, lane)) continue;
      const own: LaneIntent = { ...lane };
      laneField.carry(own, s);
      const { driving, keeps } = driveFrom(c, s, own);
      const l = driving.target(s);
      if (placement.occupied(c.actor.model, s, l)) continue;
      const initialSpeed = laneDriving.appearanceSpeed(c.actor.model, s, driving.intent, driving.driver, speed);
      if (initialSpeed === null) continue;
      c.body.driving = driving;
      if (keeps) joining.set(c, keeps);
      show(c, entry, { s, l, initialSpeed });
      appeared = true;
    }
    if (appeared) {
      active = competitors.filter((c) => c.present);
      refreshBodies();
    }
  };
  // One come in along a road coming in's picture drives from its lane's centre at the picture's end, entering as a
  // point outside the window does (`enter`).
  const comeIn = () => {
    let changed = false;
    for (const [c, way] of onPicture) {
      if (way.lane === null || way.at < way.to) continue;
      onPicture.delete(c);
      changed = true;
      if (!c.present) continue;
      const { s } = c.actor.vehicle.course;
      const own: LaneIntent = { lane: way.lane, at: way.start, width: c.body.driving!.intent.width };
      laneField.carry(own, s);
      const { driving, keeps } = driveFrom(c, s, own);
      c.body.driving = driving;
      if (keeps) joining.set(c, keeps);
      points.set(c, createPlannedDriverWorkspace());
    }
    if (changed) refreshBodies();
  };
  // A rival keeping its lane on a road coming in takes the racing line from where it is once its lane is a lane of the
  // road drivers drive.
  const join = () => {
    for (const [c, line] of joining) {
      const { intent } = c.body.driving!;
      const { s, l } = c.actor.vehicle.course;
      laneField.carry(intent, s);
      if (c.present && !laneField.roadLanes(s, intent.width).includes(intent.lane)) continue;
      joining.delete(c);
      if (!c.present) continue;
      takeLine(line.intent, s, l, line.offset!);
      line.target = (station: number) => laneField.targetL(station, line.intent);
      c.body.driving = line;
    }
  };
  const depart = () => {
    let departed = false;
    for (const c of active) {
      if (c.stages === null || playerGates < c.stages.last || !outOfView(c.actor.vehicle.course.s)) continue;
      c.present = false;
      departed = true;
    }
    if (departed) {
      active = active.filter((c) => c.present);
      refreshBodies();
    }
  };
  // A rival with a last stage leaves at that stage's parting its stages name, the `fork`-th it reaches there,
  // whichever of it and the player passes there first (K, 2026-12-07 and 2026-12-20); one naming none drives through
  // its last stage. The player first, it leaves the run at once wherever it is (`forkAfter`). It first, it leaves by the
  // road not taken (K, 2026-12-02): once it is in the
  // Section that ends at the parting, with the parting within its driver's lookahead, it keeps the lane there where the
  // road not taken's picture begins, held to the parting; at the parting it leaves the run if it is still on the side of
  // the road's middle taken, and otherwise leaves its physics and goes on along the picture's middle at the speed it
  // had, heading along it, out of contact (`goOn`), until the picture ends or it is out of view. The picture is the
  // parting's Section's `leaving-*` boundaries from its start, the road not taken's edges; a parting without them is
  // not left at.
  const toParting = new Map<
    (typeof competitors)[number],
    {
      readonly s: number;
      readonly way: RoutePicture;
      readonly notTaken: 1 | -1;
      lane?: { readonly section: string; readonly index: number };
    }
  >();
  // The forks each rival has reached in its last stage.
  const lastForks = new Map<(typeof competitors)[number], number>();
  // The parting at the start of Section `section` with its road not taken's picture; null where none is left at.
  const partingAt = (section: CompiledSection) => {
    const parting = course.gates.intervals.find((i) => i.section === section)?.partings.find((p) => p.at.s === 0);
    const leaving = parting && picture(section, 'leaving-');
    return leaving && Math.abs(leaving.from) < 1e-6 ? { parting: parting!, picture: leaving } : null;
  };
  // A rival with stages reaches each fork ahead of it while it takes part, the parting at its stages' ends that has a
  // road not taken's picture, once, whichever of it and the player passes there first (K, 2026-12-08); the player
  // first, at its last stage's, it leaves at once. Each one's next fork is the first beyond the station it was first
  // seen at, or beyond the last fork it reached, on the Route as far as it is laid.
  const forkAfter = new Map<(typeof competitors)[number], number>();
  // The stage route station `s` lies in, as the player's is counted: one more than the race gates at or before it; the
  // Route is laid through every fork it is asked of, which is all a stage reads.
  const stages = new Map<number, number>();
  const stageAt = (s: number) => {
    const known = stages.get(s);
    if (known !== undefined) return known;
    let passed = 0;
    for (const o of runtime.route.occurrences) {
      if (o.start > s) break;
      const interval = course.gates.intervals.find((i) => i.section === o.section);
      for (const gate of [...(interval?.checkpoints ?? []), ...(interval?.finish ? [interval.finish] : [])])
        if (o.start + gate.at.s <= s) passed += 1;
    }
    stages.set(s, passed + 1);
    return passed + 1;
  };
  const partingAfter = (s: number) =>
    runtime.route.occurrences.find((o) => o.start > s && partingAt(o.section))?.start ?? null;
  // The parting at the end of the occurrence at route station `s`, within `lookahead`, with its picture.
  const partingAhead = (s: number, lookahead: number) => {
    const here = runtime.route.at(s);
    const next = here && runtime.route.occurrences[here.ordinal + 1];
    if (!next || next.start > s + lookahead) return null;
    const { parting, picture: leaving } = partingAt(next.section) ?? {};
    if (!parting || !leaving) return null;
    const notTaken: 1 | -1 = parting.side === 'left' ? 1 : -1;
    return { here, s: next.start, way: { ...leaving, start: next.start, origin: next.lateralOrigin }, notTaken };
  };
  // A rival heads for lane `index` of the Section it is in, held to route station `until`, from where it is: its target
  // blends from its lateral to the lane's centre by a cosine over the length a move of that size takes (`moveLength`),
  // as a path offset does.
  const keepLane = (c: (typeof competitors)[number], index: number, until: number) => {
    const { s, l } = c.actor.vehicle.course;
    const own: LaneIntent = { lane: index, at: s, width: c.body.driving!.intent.width, until };
    const lane = (station: number) => laneField.targetL(station, own);
    const from = l - lane(s);
    const length = moveLength(c.body.driving!.driver, c.actor.vehicle.speed, Math.abs(from));
    c.body.driving = {
      ...c.body.driving!,
      intent: own,
      offset: null,
      target: (station: number) => {
        const u = Math.min(1, Math.max(0, (station - s) / length));
        return lane(station) + (from * (1 + Math.cos(Math.PI * u))) / 2;
      },
    };
  };
  const leave = () => {
    let left = false;
    const playerS = player.actor.vehicle.course.s;
    for (const c of rivals) {
      if (!c.present || c.stages === null || onPicture.has(c)) continue;
      const { s, l } = c.actor.vehicle.course;
      if (!forkAfter.has(c)) forkAfter.set(c, s);
      const fork = partingAfter(forkAfter.get(c)!);
      // A fork counts in the stage it lies in, wherever the rival is.
      const stage = fork === null ? Infinity : stageAt(fork);
      if (fork !== null && stage <= c.stages.last && (s >= fork || playerS >= fork)) {
        const ahead = s >= fork && (playerS < fork || s >= playerS);
        if (stage === c.stages.last) lastForks.set(c, (lastForks.get(c) ?? 0) + 1);
        const leaves = stage === c.stages.last && lastForks.get(c) === c.stages.fork;
        stepPresence.push(Object.freeze({ competitorId: c.id, kind: 'fork', ahead, leaves }));
        forkAfter.set(c, fork);
        if (!ahead && leaves) {
          toParting.delete(c);
          joining.delete(c);
          c.present = false;
          left = true;
          continue;
        }
      }
      if (joining.has(c)) continue;
      const parting = toParting.get(c);
      if (!parting) {
        // Its next fork, when that is the one it leaves at, its last stage's `fork`-th, within the lookahead.
        if (stage !== c.stages.last || (lastForks.get(c) ?? 0) + 1 !== c.stages.fork) continue;
        const ahead = partingAhead(s, c.body.driving!.driver.terms.lookahead);
        // Its next fork, the one it leaves at.
        if (!ahead || ahead.s !== fork) continue;
        toParting.set(c, ahead);
        // The lane of its Section where the picture's middle begins: of the lanes at the Section's end there for its
        // vehicle (`roomy`) on the side not taken of their middle, the nearest to it.
        const { here } = ahead;
        const { from, middle } = ahead.way;
        const { notTaken } = ahead;
        const end = here.end - here.start;
        const begin = middle(from) - ahead.way.origin + here.lateralOrigin;
        const lanes = here.section.lanes.elements.flatMap((e) => (e.kind === 'lane' ? [e.lane] : []));
        const centres = lanes.map((lane) => courseBoundaryAt(lane.center, end));
        const outer = lanes.flatMap((lane) => [courseBoundaryAt(lane.left, end), courseBoundaryAt(lane.right, end)]);
        const half = (Math.min(...outer) + Math.max(...outer)) / 2;
        let nearest = -1;
        lanes.forEach((lane, i) => {
          const width = c.body.driving!.intent.width;
          if (!roomy(courseBoundaryAt(lane.width, end), width) || (centres[i]! - half) * notTaken <= 0) return;
          if (nearest < 0 || Math.abs(centres[i]! - begin) < Math.abs(centres[nearest]! - begin)) nearest = i;
        });
        if (nearest < 0) continue;
        // Held to just short of the parting, the seam it ends at, which the lane need not cross.
        toParting.get(c)!.lane = { section: here.section.id, index: nearest };
        keepLane(c, nearest, ahead.s - 0.01);
        continue;
      }
      // A recovery before the parting puts it in the lane it recovers to: it heads for its lane again.
      const kept = parting.lane;
      if (kept && runtime.route.at(s)?.section.id === kept.section && c.body.driving!.intent.lane !== kept.index)
        keepLane(c, kept.index, parting.s - 0.01);
      if (s < parting.s) continue;
      // At the parting: on the side of the road's middle taken it leaves the run there; else it goes on.
      const edges = laneField.roadEdges(s);
      const middle = (edges.left + edges.right) / 2;
      toParting.delete(c);
      left = true;
      if (Math.sign(l - middle) !== parting.notTaken) {
        c.present = false;
        continue;
      }
      // Its lateral off the picture's middle there closes evenly to none at the picture's end.
      const at = s - parting.way.start;
      const off = l + parting.way.origin - parting.way.middle(at);
      onPicture.set(c, { ...parting.way, at, from: at, off, end: 0, speed: c.actor.vehicle.speed, lane: null });
    }
    // One gone on along a road not taken's picture leaves at the picture's end or out of view.
    for (const [c, way] of onPicture)
      if (way.lane === null && (!c.present || way.at >= way.to || outOfView(c.actor.vehicle.course.s))) {
        onPicture.delete(c);
        c.present = false;
        left = true;
      }
    if (left) {
      active = active.filter((c) => c.present);
      refreshBodies();
    }
  };
  // One step along the picture's middle at its speed: the arc length moved in the Section's plan.
  const goOn = (c: (typeof competitors)[number], way: PictureWay) => {
    const { body } = c;
    body.previous.s = body.vehicle.course.s;
    body.previous.l = body.vehicle.course.l;
    body.recovered = false;
    let step = way.speed * SIM_DT;
    const ds = 0.25;
    while (step > 0 && way.at < way.to) {
      const next = Math.min(way.to, way.at + ds);
      const run = Math.hypot(next - way.at, wayLateral(way, next) - wayLateral(way, way.at));
      if (run > step) {
        way.at += ((next - way.at) * step) / run;
        step = 0;
      } else {
        way.at = next;
        step -= run;
      }
    }
    placeOnWay(c, way);
  };
  // Places one on its way where it is along it, heading along it.
  const placeOnWay = (c: (typeof competitors)[number], way: PictureWay) => {
    const ds = 0.25;
    const at = Math.min(way.at, way.to - ds);
    const turn = Math.atan2(wayLateral(way, at + ds) - wayLateral(way, at), ds);
    placeVehicle(runtime.readers, c.body.vehicle, c.body.model, {
      s: way.start + way.at,
      l: wayLateral(way, way.at) - way.origin,
      turn,
      speed: way.speed,
    });
  };
  // A rival outside the live window runs as a point (K, 2026-12-16): at each step the speed its driver's plan asks for
  // where it is (its pace's utilization, no acceleration limit), along the Route, on its own path's lateral, placed as
  // one going on along a picture is; no contact, recovery or safety net. Inside the window it enters as traffic appears
  // (Stage LW addendum 1): at the point's place and lateral, unless that lies on another vehicle's footprint or a vehicle
  // behind could not stop for it, at the speed its driver plans there behind the vehicle ahead (`appearanceSpeed`), then
  // drives its vehicle, its contacts sweeping nothing before it. Until it can enter it goes on as a point and tries again
  // at every step.
  const settlePoints = () => {
    let changed = false;
    for (const c of points.keys()) if (!c.present) points.delete(c);
    for (const c of active) {
      if (c === player || onPicture.has(c) || (c === chaser && !chase!.passed)) continue;
      const outside = !live(c.actor.vehicle.course.s);
      if (outside) {
        if (!points.has(c)) {
          points.set(c, createPlannedDriverWorkspace());
          changed = true;
        }
        continue;
      }
      if (!points.has(c) || !enter(c)) continue;
      points.delete(c);
      changed = true;
    }
    if (changed) refreshBodies();
  };
  // A point enters the window where it is, or waits: whether it entered.
  const enter = (c: (typeof competitors)[number]) => {
    const { body } = c;
    const driving = body.driving!;
    const { s, l } = body.vehicle.course;
    if (placement.occupied(body.model, s, l)) return false;
    const speed = laneDriving.appearanceSpeed(body.model, s, driving.intent, driving.driver);
    if (speed === null) return false;
    placeVehicle(runtime.readers, body.vehicle, body.model, {
      s,
      l,
      turn: Math.atan2(driving.target(s + 1) - l, 1),
      speed,
    });
    Object.assign(body.previous, { s, l });
    return true;
  };
  const runPoint = (c: (typeof competitors)[number], workspace: ReturnType<typeof createPlannedDriverWorkspace>) => {
    const { body } = c;
    const driving = body.driving!;
    const { s } = body.vehicle.course;
    body.previous.s = s;
    body.previous.l = body.vehicle.course.l;
    body.recovered = false;
    laneField.carry(driving.intent, s);
    const speed = plannedSpeed(
      runtime.readers,
      s,
      driving.driver,
      driving.target,
      runtime.window,
      null,
      driving.offset !== null,
      workspace,
    );
    const next = s + speed * SIM_DT;
    const l = driving.target(next);
    placeVehicle(runtime.readers, body.vehicle, body.model, {
      s: next,
      l,
      turn: Math.atan2(driving.target(next + 1) - l, 1),
      speed,
    });
  };
  const idle: DrivingInput = Object.freeze({ steering: 0, throttle: false, brake: false });
  const revving: DrivingInput = Object.freeze({ steering: 0, throttle: true, brake: false });
  // READY holds every vehicle in its update; race time and rival driving start at GO, where free updates restore
  // the fixed clutch capacity. Every driver waits through READY at full throttle and leaves at full throttle on GO
  // (K, 2026-11-12): the rivals, and the player's vehicle when no input of the player's reaches it (null).
  const hold = (body: PresentVehicle, input: DrivingInput, steering: DriverSteering) => {
    body.step.input = input;
    body.step.steering = steering;
    updateVehicle(runtime.readers, body.vehicle, body.model, input, steering, true);
  };
  const holdReady = (input: DrivingInput | null) => {
    for (const body of activeBodies)
      if (body === activeBodies[0]) hold(body, input ?? revving, playerOwnSteering);
      else hold(body, revving, steeringOf(body));
    startPhase.advance();
  };
  // A CHASE start (K, 2026-11-20): READY holds the player alone. The rival comes along the road at its top speed, as
  // the rule places it at each step: from where it is once the Route reaches so far back, on the racing line at the
  // offset that takes it through the slot beside the player's. From the step it draws level with the player it drives,
  // its driver driving it from its top speed, and READY counts the class's seconds. It joins the race's progress at GO
  // from where it stands, as an entry appearing on the road does: its crossings before GO are outside race time.
  const chaseReady = (input: DrivingInput | null) => {
    const c = chaser!,
      s = chaseS();
    if (!chase!.passed && s >= runtime.route.start) {
      const { intent, offset } = c.body.driving!;
      if (!c.appeared) {
        takeLine(intent, chase!.passS, chase!.entry.beside!.l, offset!);
        c.present = c.appeared = true;
        active = competitors.filter((competitor) => competitor.present);
      }
      const l = laneField.targetL(s, intent);
      c.body.actor = spawn(chase!.entry, { s, l, initialSpeed: chase!.speed });
      // It is where the rule places it: it moved from nowhere, so its contacts sweep nothing before it.
      Object.assign(c.body.previous, { s, l });
      refreshBodies();
      if (s >= player.actor.vehicle.course.s) {
        chase!.passed = true;
        startPhase.release();
      }
    }
    driveField(input, null, true);
    chase!.readySteps += 1;
    if (!startPhase.advance()) return;
    c.observer = createRouteProgress(lines, c.actor.vehicle.course, c.actor.vehicle.course.s);
  };
  // The AI's safety net (`countSafetyNet`): a driver asks for the player's manual recovery; with no free place behind
  // its vehicle, it asks again the next step.
  const { progressSeconds } = options;
  const safetyNet = (body: PresentVehicle, running: boolean) => {
    const { vehicle, driving } = body;
    if (!driving) return;
    const step = {
      running,
      recovered: body.recovered,
      exploding: contactResponseStopped(body.actor.contactResponse),
      terminal: driving.workspace.plan.terminal,
    };
    if (!countSafetyNet(driving.net, vehicle, step, progressSeconds)) return;
    body.recovered = recoverVehicle(runtime.readers, vehicle, body.model, {
      state: body.step.state,
      reason: 'manual',
      place: body.step.place,
    });
    if (body.recovered) placeSafetyNet(driving.net, vehicle.course.s);
  };
  const move = (body: PresentVehicle, input: DrivingInput, steering = steeringOf(body)) =>
    advancePresentVehicle(runtime.readers, body, input, steering);
  // Seconds of every advanced fixed step, READY and after the ending included; it stops only when no step runs.
  let simulationSeconds = 0;
  // The traffic field owns traffic appearance, holding and departure; the race supplies what it shares.
  const trafficField = createTrafficField({
    traffic: options.setup.traffic,
    seed: options.setup.seed,
    runtime,
    laneField,
    modelOf,
    placement,
    laneDriving,
    takeLine: (intent, s, l) => takeLine(intent, s, l),
    live: { center: () => player.actor.vehicle.course.s, meters: liveWindow },
    simulationSeconds: () => simulationSeconds,
  });
  // The traffic present, in order of appearance.
  const traffic: readonly TrafficMotion[] = trafficField.vehicles;
  refreshBodies();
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
        simulationSeconds,
        body.actor.contactResponse,
        body.wallRub,
      );
    }
    for (const vehicle of traffic)
      writeCompetitorObservation(
        vehicle.observation,
        vehicle.vehicle,
        vehicle.step.input,
        simulationSeconds,
        vehicle.actor.contactResponse,
        vehicle.wallRub,
      );
  };
  // Only rivals and traffic in the resident window are observable; this is the single residency decision.
  const visible: CompetitorObservation[] = [];
  const visibleTraffic: CompetitorObservation[] = [];
  const observations = () => {
    visible.length = 0;
    for (let i = 0; i < rivals.length; i += 1)
      if (rivals[i]!.present && runtime.window.at(rivals[i]!.actor.vehicle.course.s))
        visible.push(rivalObservations[i]!);
    visibleTraffic.length = 0;
    for (const vehicle of traffic)
      if (runtime.window.at(vehicle.vehicle.course.s)) visibleTraffic.push(vehicle.observation);
    crossingCars.observe();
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
    knocked: roadsideObjects.knocked,
    crossings: crossingCars.observe(),
  };
  publish();
  // Borrowed fixed-step observation: whether the step recovered the player and the ids of the vehicles a wall or course
  // limit pushed, each once; the camera owner consumes it before the next advance.
  const pushedIds: string[] = [];
  const stepObservation = { recovered: false, barriers: pushedIds as readonly string[] };
  // One ordered stream per step: every competitor's accepted crossings at their race time.
  const noEvents: readonly RaceEvent[] = Object.freeze([]);
  let events = noEvents;
  const stepEvents: RaceEvent[] = [];
  const candidates: { c: typeof player; crossing: RouteRaceEvent; timeSeconds: number }[] = [];

  // The player's driving after its finish: its vehicle's run driver on the racing line, taken from where the vehicle is
  // at the end of the step it finished in, planning a stop its runout distance past that station, within any Route
  // terminal.
  const takeoverDriver = options.setup.driverOf(playerEntry!.vehicle);
  const takeoverWorkspace = createPlannedDriverWorkspace();
  const takeoverIntent: LaneIntent = { lane: LINE, at: 0 };
  const takeoverDomain = { start: 0, end: 0, terminal: null as number | null };
  let stopS = Infinity;
  const takeOver = () => {
    const { s, l } = player.actor.vehicle.course;
    const offset = takeLine(takeoverIntent, s, l);
    stopS = s + takeoverDriver.speedCap ** 2 / (2 * takeoverDriver.braking);
    // The takeover drives the player's vehicle as a driver does, seen through the player's sighting.
    player.body.driving = {
      driver: takeoverDriver,
      intent: takeoverIntent,
      offset,
      workspace: takeoverWorkspace,
      target: (station: number) => laneField.targetL(station, takeoverIntent),
      net: createSafetyNet(),
    };
  };
  // Before GOAL the player's run driver drives the player when the composition asks (an advance without input), as
  // the takeover does after GOAL, on the racing line from where the player is at the time.
  const playerIntent: LaneIntent = { lane: LINE, at: 0 };
  const playerWorkspace = createPlannedDriverWorkspace();
  const handOver = (driven: boolean) => {
    if (outcome.status === 'GOAL') return;
    if (!driven) {
      player.body.driving = null;
      return;
    }
    if (player.body.driving) return;
    const { s, l } = player.actor.vehicle.course;
    const offset = takeLine(playerIntent, s, l);
    player.body.driving = {
      driver: takeoverDriver,
      intent: playerIntent,
      offset,
      workspace: playerWorkspace,
      target: (station: number) => laneField.targetL(station, playerIntent),
      net: createSafetyNet(),
    };
  };
  // The player's input this step: its own, or its driver's. After GOAL the takeover drives the player and its input no
  // longer reaches the vehicle; after GAME OVER the throttle is released and the steering and brake still apply.
  // The player's steering rule this step: its own while its own input reaches the vehicle (running, or after GAME OVER),
  // else its driver's rule.
  const playerSteeringOf = (input: DrivingInput | null, running: boolean) =>
    input !== null && (running || outcome.status === 'GAME_OVER') ? playerOwnSteering : takeoverDriver.steering;
  const playerInputOf = (input: DrivingInput | null, running: boolean): DrivingInput => {
    if (running) return input ?? laneDriving.drive(player.body);
    if (outcome.status === 'GAME_OVER') return { ...(input ?? laneDriving.drive(player.body)), throttle: false };
    return laneDriving.drive(player.body, drivingDomainBefore(runtime.window, stopS, takeoverDomain));
  };
  /**
   * Moves the present field one step: the player by `input` (held as in READY when `held`), each rival by its driver,
   * then Route loading. A running step (`stepStart` set) also paces the rivals by their lead over the player, the
   * progress the standing ranks by; after the run ends they hold their pace.
   */
  const driveField = (input: DrivingInput | null, stepStart: number | null, held = false) => {
    settlePoints();
    // Drivers see the present vehicles as they stand at the step's start.
    laneDriving.observe();
    const playerInput = held ? null : playerInputOf(input, stepStart !== null);
    let minS = Infinity,
      maxS = -Infinity;
    for (const body of activeBodies) {
      minS = Math.min(minS, body.vehicle.course.s);
      maxS = Math.max(maxS, body.vehicle.course.s);
    }
    runtime.refresh(minS, maxS);
    // Contact forces come from the state at the step's start and hold through it.
    contactFaces.beginStep();
    bodyContacts(bodies);
    barrierContacts(bodies, (body) => {
      if (!pushedIds.includes(body.id)) pushedIds.push(body.id);
    });
    roadsideObjects.contacts(bodies);
    crossingCars.contacts(bodies);
    for (const body of bodies)
      if (contactStarts.has(body.id))
        beginContactResponse(body.actor.contactResponse, body.vehicle, (sequence) =>
          explosionSeed(options.setup.seed, body.id, sequence),
        );
    contactStarts.clear();
    if (playerInput === null) hold(activeBodies[0]!, input ?? revving, playerOwnSteering);
    else move(activeBodies[0]!, playerInput, playerSteeringOf(input, stepStart !== null));
    for (let i = 1; i < active.length; i += 1) {
      const { body, pacing } = active[i]!;
      if (pacing && stepStart !== null) {
        pacing.pace.update(active[i]!.progress.s - player.progress.s);
        pacing.set(pacing.pace.utilization);
      }
      // A CHASE rival is where its rule places it until it draws level with the player.
      if (active[i] === chaser && !chase!.passed) continue;
      const way = onPicture.get(active[i]!);
      const point = points.get(active[i]!);
      if (way) goOn(active[i]!, way);
      else if (point) runPoint(active[i]!, point);
      else move(body, laneDriving.drive(body));
    }
    // Traffic drives as rivals do.
    trafficField.advance();
    // Only a running step counts: READY holds the field, and after the run ends nothing counts.
    for (const body of bodies) safetyNet(body, stepStart !== null);
    roadsideObjects.advance();
    crossingCars.advance();
    for (const body of activeBodies) {
      minS = Math.min(minS, body.vehicle.course.s);
      maxS = Math.max(maxS, body.vehicle.course.s);
    }
    runtime.refresh(minS, maxS);
    if (trafficField.update()) refreshBodies();
  };

  const step = (input: DrivingInput | null) => {
    if (startPhase.status === 'WAITING') return;
    if (startPhase.status === 'READY') {
      if (chaser) chaseReady(input);
      else holdReady(input);
      return;
    }
    handOver(input === null);
    if (outcome.status !== 'RUNNING') {
      driveField(input, null);
      stepObservation.recovered = player.body.recovered;
      return;
    }
    const stepStart = clock.beginStep();
    driveField(input, stepStart);
    // The step's crossing candidates of every competitor, in race-time order; a stable sort keeps competitor order
    // (player, then rivals) for equal times, and each competitor's own crossings stay in route order.
    candidates.length = 0;
    for (const c of active) {
      const { body } = c;
      for (const crossing of c.observer.crossings(body.previous, body.vehicle.course, body.recovered))
        candidates.push({ c, crossing, timeSeconds: raceEventSeconds(stepStart, crossing.u) });
    }
    candidates.sort((x, y) => x.timeSeconds - y.timeSeconds);
    // The facts are decided in time order up to the earliest ending, and none after it: the player's finish, a rank
    // failure, or expiry. The clock decides the player's candidates against its deadline (one exactly at it is
    // accepted, and a checkpoint's award extends it at once); any other crossing at or after the deadline follows the
    // expiry, so expiry wins an exact tie with a rank failure. The player's own crossing is ordered first among equal
    // times, so it wins an exact tie with either failure.
    stepEvents.length = 0;
    let ending: { seconds: number; end: Parameters<typeof outcome.end>[0] } | null = null;
    for (const { c, crossing, timeSeconds } of candidates) {
      const deadline = clock.deadlineSeconds;
      if (c === player ? !clock.admit(crossing) : deadline !== null && deadline <= timeSeconds) {
        ending = { seconds: deadline!, end: { status: 'GAME_OVER', cause: 'TIME' } };
        break;
      }
      const finished = c.observer.accept();
      c.crossingSeconds.push(timeSeconds);
      const event: RaceEvent = Object.freeze({
        competitorId: c.id,
        landmark: crossing.landmark,
        kind: crossing.kind,
        lap: crossing.lap,
        finish: crossing.finish,
        timeSeconds,
        extensionMs: c === player ? clock.extensionAt(timeSeconds) : null,
      });
      stepEvents.push(event);
      if (course.type === 'CIRCUIT' && crossing.kind === 'finish') {
        if (c.lapStartSeconds !== null) {
          c.lastLapSeconds = timeSeconds - c.lapStartSeconds;
          c.bestLapSeconds = Math.min(c.bestLapSeconds ?? Infinity, c.lastLapSeconds);
        }
        c.lapStartSeconds = timeSeconds;
      }
      if (c === player) playerGates += 1;
      if (finished) c.finishGateId = crossing.landmark.id;
      if (judge.observe([event]) !== null) {
        ending = { seconds: timeSeconds, end: { status: 'GAME_OVER', cause: 'RANK' } };
        break;
      }
      if (finished && c === player) {
        ending = { seconds: timeSeconds, end: { status: 'GOAL' } };
        break;
      }
    }
    const expiry = clock.expirySeconds;
    if (ending === null && expiry !== null) ending = { seconds: expiry, end: { status: 'GAME_OVER', cause: 'TIME' } };
    events = stepEvents.length ? Object.freeze([...stepEvents]) : noEvents;
    // Race time stops at the ending: the clock's time is then the ending's, the one record of it.
    clock.completeStep(ending?.seconds ?? clock.stepEndSeconds);
    if (ending) {
      // Presence holds from the ending: the step's end, after it, makes no departure or appearance.
      outcome.end(ending.end);
      if (ending.end.status === 'GOAL') takeOver();
    } else {
      stepPresence.length = 0;
      depart();
      leave();
      comeIn();
      join();
      appear();
      if (stepPresence.length) presence = Object.freeze([...stepPresence]);
    }
    stepObservation.recovered = player.body.recovered;
  };

  // The competitors present, ranked (`rankRaceProgress`), the player first among equals: the one ranking POS and the
  // opponent read.
  const ranking = () =>
    rankRaceProgress(
      [player, ...rivals.filter((c) => c.present)].map((c) => ({
        competitorId: c.id,
        s: c.progress.s,
        finishSeconds: c.finishSeconds,
      })),
    );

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
    clock,
    /**
     * Seconds of every fixed step advanced so far, READY and after the ending included: the time base of displays
     * timed across the ending, such as a shift's.
     */
    get simulationSeconds() {
      return simulationSeconds;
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
      if (outcome.status === 'GOAL' || outcome.status === 'GAME_OVER') return null;
      const occurrence = runtime.route.at(player.progress.s);
      return occurrence
        ? nextParting(course.gates, occurrence.section, routeSectionS(occurrence, player.progress.s))
        : null;
    },
    /** The player's STAGE: one more than the race gates the player has crossed since GO, across laps. */
    get stage() {
      return playerGates + 1;
    },
    /** The player's LAP on a CIRCUIT: one more than its accepted finishes, at most the run's lap count if any. */
    get lap() {
      return Math.min(configuration.lapCount ?? Infinity, player.progress.acceptedFinishCount + 1);
    },
    /**
     * The player's rank among the competitors present in the run (`rankRaceProgress`) and their count: the one
     * standing every display reads.
     */
    get standing(): { readonly rank: number; readonly count: number } {
      const standings = ranking();
      return { rank: standings.find((s) => s.competitorId === player.id)!.rank, count: standings.length };
    },
    /**
     * The player's opponent (K, 2026-12-07), which the view marks and the HUD measures to: of the competitors present,
     * the one ranked just above the player, or second when the player leads; its rank, and its Route station less the
     * player's in metres, positive while it is ahead and negative behind. Null when the player is alone.
     */
    get opponent(): { readonly id: string; readonly rank: number; readonly gap: number } | null {
      const standings = ranking();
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
      return next && Object.hasOwn(rankLimits, next.landmark.id) ? rankLimits[next.landmark.id]! : null;
    },
    /**
     * A CHASE rival's Route station less the player's from READY until it appears, where it would be on a road reaching
     * so far back (K, 2026-11-20); null otherwise.
     */
    get approachGap(): number | null {
      return chaser && !chaser.appeared && startPhase.status === 'READY'
        ? chaseS() - player.actor.vehicle.course.s
        : null;
    },
    /**
     * The run's one status (WAITING and READY before GO, then RUNNING, GOAL, GAME_OVER or ENDED) and GAME OVER cause.
     */
    outcome: Object.freeze({
      get status(): RaceStatus {
        return startPhase.status === 'GO' ? outcome.status : startPhase.status;
      },
      get cause() {
        return outcome.cause;
      },
      /**
       * The race time of the GOAL, GAME OVER or ENDED, where the race clock stopped; null before. At GOAL it is the
       * player's finish crossing. The field keeps driving after it.
       */
      get endSeconds(): number | null {
        return startPhase.status !== 'GO' || outcome.status === 'RUNNING' ? null : clock.elapsedSeconds;
      },
    }),
    /** The last step's accepted crossings of every competitor, in race-time order. */
    get events() {
      return events;
    },
    /** The last step's rivals joining the run and reaching forks, in order. */
    get presenceEvents() {
      return presence;
    },
    /**
     * The last step's contacts of the player's vehicle: each barrier line pushing it, with its friction's power, and
     * each contact that began, with its counterpart and its damper term's work.
     */
    get playerContacts(): PlayerContacts {
      return playerContacts;
    },
    start: () => startPhase.begin(configuration.chase?.seconds ?? null),
    /**
     * Whether the player can end the run now: a running run without a finish (its run has no lap count), which
     * ends only so.
     */
    get endable(): boolean {
      return configuration.lapCount === null && startPhase.status === 'GO' && outcome.status === 'RUNNING';
    },
    /** The player ends a run without a finish, between steps: ENDED, its race time the clock's now. */
    end() {
      if (!this.endable) throw new Error('Only a running run without a finish is ended by the player');
      outcome.end({ status: 'ENDED' });
    },
    laneField,
    /**
     * One fixed step of SIM_DT; the race takes no step length. `input` is the player's; null hands the player to its
     * Run driver for the step (the player's own input resumes when one is given).
     */
    advance(input: DrivingInput | null) {
      stepObservation.recovered = false;
      pushedIds.length = 0;
      events = noEvents;
      presence = noPresence;
      player.body.step.input = input ?? idle;
      step(input);
      simulationSeconds += SIM_DT;
      slowDown.update(
        playerActor.vehicle,
        input !== null && startPhase.status === 'GO' && outcome.status === 'RUNNING',
      );
      playerContacts = contactLog.publish();
      publish();
      return stepObservation;
    },
    /**
     * Manual recovery of the player: the ordinary recovery toward its lane, then a progress baseline reset that awards
     * no progress, then a fresh observation.
     */
    recoverPlayer() {
      if (contactResponseStopped(playerActor.contactResponse)) return;
      // With no free place behind it, the request does nothing.
      const recovered = recoverVehicle(runtime.readers, playerActor.vehicle, playerActor.model, {
        state: playerActor.recovery,
        reason: 'manual',
        place: player.body.step.place,
      });
      if (!recovered) return;
      player.body.recovered = true;
      resync(player);
      publish();
    },
    observe() {
      observations();
      return observed;
    },
    /** The countdown to GO: the seconds until GO and the signal lamps lit, both 0 from GO. */
    countdown: Object.freeze({
      get remainingSeconds() {
        return startPhase.remainingSeconds;
      },
      get signalLamps() {
        return startPhase.signalLamps;
      },
    }),
    /** The read-only Route. */
    route: runtime.route,
    courseType: course.type,
    /** The laps to the finish; null for a run without a finish. */
    lapCount: configuration.lapCount,
    /** A competitor's clock: its finish time, else race time. */
    competitorSeconds: (c: typeof player) => c.finishSeconds ?? clock.elapsedSeconds,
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
    readonly crossingSeconds: readonly number[];
    readonly lapStartSeconds: number | null;
    readonly lastLapSeconds: number | null;
    readonly bestLapSeconds: number | null;
  };
};

/**
 * A road's picture in a Section, from its boundaries of one prefix, its edges: a road not taken's `leaving-*`, a road
 * coming in's `joining-<n>-*`. The stretch `from` to `to` (native stations) where all of them run, and its middle there,
 * halfway between the outermost (native lateral).
 */
interface Picture {
  readonly section: CompiledSection;
  readonly from: number;
  readonly to: number;
  middle(at: number): number;
}
/** A picture on the Route: where its Section begins and its lateral origin there. */
interface RoutePicture extends Picture {
  readonly start: number;
  readonly origin: number;
}
/**
 * A way along a picture: how far along (native station), from where, at what speed, and its lateral off the middle,
 * `off` at its start and `end` at the picture's end, blending evenly between. A road not taken's way closes to the
 * middle (`end` 0) and leaves the run at the end; a road coming in's starts on the middle (`off` 0), ends on the centre
 * of lane `lane` of the road it comes into, and drives on from there.
 */
interface PictureWay extends RoutePicture {
  at: number;
  readonly off: number;
  readonly end: number;
  readonly speed: number;
  readonly lane: number | null;
}
/** A way's native lateral at native station `at`: the picture's middle and its offset there. */
const wayLateral = (way: PictureWay, at: number) =>
  way.middle(at) + (way.off * (way.to - at) + way.end * (at - way.from)) / (way.to - way.from);

/** The picture in `section` of the boundaries whose IDs begin with `prefix`, or null where it has none. */
function picture(section: CompiledSection, prefix: string): Picture | null {
  const edges = section.boundaries.filter((boundary) => boundary.id.startsWith(prefix));
  if (edges.length < 2) return null;
  const from = Math.max(...edges.map((edge) => edge.vertices[0]!.at.s));
  const to = Math.min(...edges.map((edge) => edge.vertices.at(-1)!.at.s));
  if (to <= from) return null;
  const middle = (station: number) => {
    let low = Infinity,
      high = -Infinity;
    for (const edge of edges) {
      const l = courseBoundaryAt(edge, station);
      low = Math.min(low, l);
      high = Math.max(high, l);
    }
    return (low + high) / 2;
  };
  return { section, from, to, middle };
}
