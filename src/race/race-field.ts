import { courseBoundaryAt } from '../course/course-boundaries.js';
import { roomy } from '../course/course-lanes.js';
import { roadNotTakenMiddle } from '../course/course-parting.js';
import { gridRouteS } from '../course/course-route.js';
import { appearancePlace } from '../course/course-run.js';
import type { createRouteCrossSections } from '../course/route-cross-sections.js';
import { READY_SECONDS, RUN_RULE_LIMITS } from '../course/run-rules.js';
import type { DriverSteering } from '../vehicle/physics/vehicle-calibration.js';
import { createVehicle, placeVehicle } from '../vehicle/physics/vehicle-physics.js';
import { drivingFrom, inRun, wayEnd, type CompetitorStanding } from './competitor-standing.js';
import { createContactResponse } from './contact-response.js';
import { LINE, type createCourseLaneField } from './course-lane-field.js';
import { SIM_DT } from './fixed-step.js';
import type { createLaneDriving } from './lane-driving.js';
import { laneIntent, moveLength, type LaneIntent } from './lane-following.js';
import { createPlannedDriverWorkspace, createVariablePlannedDriver } from './planned-driver.js';
import {
  createPresentVehicle,
  type createPresentVehicles,
  type PresentVehicle,
  type VehicleActor,
  type VehicleDriving,
} from './present-vehicle.js';
import { createRaceTally, type RaceTally } from './race-judgement.js';
import { createRecoveryState } from './recovery.js';
import { createRivalPace } from './rival-pace.js';
import type { createRouteRuntime } from './route-runtime.js';
import type { RunEntry, RunSetup } from './run-setup.js';
import { createSafetyNet } from './safety-net.js';
import { AFTERFIRE_SALT, vehicleWord } from './seed-mix.js';
import { lineOffset, takeLine } from './taking-line.js';
import { createTrafficField } from './traffic.js';
import type { createVehiclePlacement } from './vehicle-placement.js';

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

/** A competitor: its present vehicle, where it stands in the run and what the race lines have made of it. */
export interface Competitor {
  readonly id: string;
  readonly entry: RunEntry;
  readonly body: PresentVehicle;
  /** Its mechanics. */
  readonly actor: VehicleActor;
  /** A rival's pace and the utilization setter of its driver; null for the player. */
  readonly pacing: {
    readonly pace: ReturnType<typeof createRivalPace>;
    readonly set: (utilization: number) => void;
  } | null;
  /** Where it stands in the run, which the field alone replaces; the player drives throughout. */
  standing: CompetitorStanding;
  /** Whether it is in the run (`inRun`). */
  readonly present: boolean;
  /** What the race lines have made of it; begun anew where it appears on the road. */
  tally: RaceTally;
  readonly progress: RaceTally['observer']['state'];
}

/**
 * Who is in the run: the competitors from its entries, where each stands, a CHASE rival's coming, the rivals' joining,
 * leaving and running as points, and the traffic. It alone replaces a competitor's standing and puts a vehicle on the
 * road or takes it off (`road`); it places a vehicle where it comes on, and moves none.
 */
export function createRaceField(options: {
  readonly setup: RunSetup;
  readonly runtime: ReturnType<typeof createRouteRuntime>;
  readonly laneField: ReturnType<typeof createCourseLaneField>;
  readonly lines: ReturnType<typeof createRouteCrossSections>;
  /** A circuit's lap length; null on other courses. */
  readonly lapLength: number | null;
  readonly road: ReturnType<typeof createPresentVehicles>;
  readonly placement: ReturnType<typeof createVehiclePlacement>;
  readonly laneDriving: ReturnType<typeof createLaneDriving>;
  readonly playerSteering: DriverSteering;
  readonly simulationSeconds: () => number;
}) {
  const { setup, runtime, laneField, lines, lapLength, road, placement, laneDriving } = options;
  const { initialSpeed } = setup.plan;
  // Entries sharing a vehicle share its model, which the run built.
  const modelOf = (vehicle: RunEntry['vehicle']) => setup.mechanicsOf(vehicle).model;
  // Every competitor drives the model of its entry's vehicle, spawned at its grid slot with the run's start speed,
  // or, appearing on the road, where and as fast as it appears.
  const spawn = (entry: RunEntry, at: { s: number; l: number; initialSpeed: number }): VehicleActor => {
    const model = modelOf(entry.vehicle);
    const vehicle = createVehicle(model, runtime.readers, {
      ...at,
      seed: vehicleWord(setup.seed, AFTERFIRE_SALT, entry.id),
    });
    return {
      vehicle,
      model,
      recovery: createRecoveryState(vehicle),
      contactResponse: createContactResponse(entry.vehicle.vehicleDefinition.listing.contactResponse),
    };
  };
  const competitor = (
    entry: RunEntry,
    actor: VehicleActor,
    driving: VehicleDriving | null,
    pacing: Competitor['pacing'],
  ): Competitor => {
    const steering = driving?.driver.steering ?? options.playerSteering;
    const body = createPresentVehicle(entry.id, actor, driving, steering, placement.recoveryPlace);
    return {
      id: entry.id,
      entry,
      body,
      get actor() {
        return body.actor;
      },
      pacing,
      standing: entry.slot ? drivingFrom(actor.vehicle.course.s) : { kind: 'waiting', place: null },
      get present() {
        return inRun(this.standing);
      },
      tally: createRaceTally(lines, body.vehicle.course, 0),
      get progress() {
        return this.tally.observer.state;
      },
    };
  };
  const [playerEntry, ...rivalEntries] = setup.entries;
  const playerSlot = playerEntry!.slot!;
  const gridPlace = ({ slot }: RunEntry) => {
    // Until it appears, an entry on no grid waits unmoved at the player's slot; nothing reads it.
    const at = slot ?? playerSlot;
    return { s: gridRouteS(runtime.route, at), l: at.l, initialSpeed };
  };
  const player = competitor(playerEntry!, spawn(playerEntry!, gridPlace(playerEntry!)), null, null);
  // An appearance on the road must lie within the Route the runtime keeps loaded about the player: ahead of it, its
  // forward distance less one step, behind it its rear distance less one step.
  for (const entry of rivalEntries) {
    if (!entry.appears) continue;
    const { offset } = entry.appears;
    const { forwardMeters, rearMeters, maximumStepMeters } = runtime.coverage;
    if ((offset > 0 ? forwardMeters : rearMeters) - maximumStepMeters < Math.abs(offset))
      throw new RangeError(`${entry.id}: an appearance on the road beyond the loaded Route`);
  }
  // Every rival drives its own driver at the utilization its pace sets, at its vehicle's whole speed (K, 2026-11-12).
  const rivals = rivalEntries.map((entry, rivalIndex) => {
    const { model, limits, speedCap } = setup.mechanicsOf(entry.vehicle);
    const pace = createRivalPace(entry.vehicle.drivingDefinition.compiledDriving.roles.rival, SIM_DT);
    const { driver, set } = createVariablePlannedDriver(model, limits, pace.utilization, speedCap, true);
    // A grid rival takes the racing line from its slot; one appearing on the road when it appears, from its lane, and
    // nothing reads its intent until then.
    const intent = laneIntent(model.compiledVehicle.footprint, LINE, 0);
    const at = gridPlace(entry);
    const driving = {
      driver,
      intent,
      offset: entry.slot ? takeLine(laneField, intent, at.s, at.l) : lineOffset(),
      // Drivers plan in turn: the player's at phase 0, each rival's at its place on the entry list.
      workspace: createPlannedDriverWorkspace(rivalIndex + 1),
      target: (s: number) => laneField.targetL(s, intent),
      net: createSafetyNet(),
    };
    return competitor(entry, spawn(entry, at), driving, { pace, set });
  });
  const competitors: readonly Competitor[] = [player, ...rivals];
  for (const c of competitors) if (c.present) road.enter(c.body);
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
  // The traffic, in the live window.
  const traffic = createTrafficField({
    traffic: setup.traffic,
    seed: setup.seed,
    runtime,
    laneField,
    modelOf,
    placement,
    laneDriving,
    live: { center: () => player.actor.vehicle.course.s, meters: liveWindow },
    simulationSeconds: options.simulationSeconds,
    present: road,
  });
  // A CHASE rival (K, 2026-11-20) stands on no grid: it passes the player in the slot beside the player's at its top
  // speed READY_SECONDS after READY begins, coming along the road at that speed from where it puts it then, or from the
  // Route's start as late as the road behind the player needs. Until it appears it is absent.
  const chaser = rivals.find((c) => c.entry.beside !== null) ?? null;
  const chase = chaser && {
    /** Where it passes the player: the player's station, held through READY. */
    passS: player.actor.vehicle.course.s,
    /** Its top speed: its drivers' speed cap, the steady speed on a level straight (`RunMechanics.speedCap`). */
    speed: setup.mechanicsOf(chaser.entry.vehicle).speedCap,
    /** READY's fixed steps so far. */
    readySteps: 0,
  };
  /** Where a CHASE rival is, or would be on a road reaching so far back, at READY's present step. */
  const chaseS = () => chase!.passS - chase!.speed * (READY_SECONDS - chase!.readySteps * SIM_DT);
  // The step's joins and forks, in order.
  const noPresence: readonly PresenceEvent[] = Object.freeze([]);
  let presence = noPresence;
  const stepPresence: PresenceEvent[] = [];
  // How a rival drives from the centre of its lane `own` at route station s: on the road drivers drive it takes the
  // racing line from there; on another road (a road coming in) it keeps its lane as traffic does until that lane is a
  // lane of the road drivers drive (`join`).
  const driveFrom = (c: Competitor, s: number, own: LaneIntent) => {
    const line = c.body.driving!;
    if (laneField.roadLanes(s, own.width).includes(own.lane)) {
      takeLine(laneField, line.intent, s, laneField.targetL(s, own), line.offset!);
      line.target = (station: number) => laneField.targetL(station, line.intent);
      return { driving: line, joins: null };
    }
    const driving: VehicleDriving = {
      ...line,
      intent: own,
      offset: null,
      target: (station: number) => laneField.targetL(station, own),
    };
    return { driving, joins: line };
  };
  // An entry appearing on the road (K, 2026-12-07 and 2026-12-21) appears in its first stage at its place
  // (`appearancePlace`, which content compilation admits it by): once the player is `offset`
  // metres behind that place, it appears `offset` metres from the player, at the player's speed then and
  // `APPEARANCE_CLOSING` more, its progress counting the gates after that station. On a road coming in, the place is
  // where the road's lane first holds it. It waits for a later step while its lane there has no room for it, its place
  // lies on another vehicle's footprint, or a vehicle behind could not stop for it; then it drives from its lane's
  // centre (`driveFrom`).
  const appear = (stage: number) => {
    const playerS = player.actor.vehicle.course.s;
    for (const c of rivals) {
      const { appears, stages, vehicle } = c.entry;
      if (c.standing.kind !== 'waiting' || !appears) continue;
      let { place } = c.standing;
      if (!place) {
        if (stage !== stages!.first) continue;
        // Its vehicle's width, as content compilation admits its place for it.
        const width = modelOf(vehicle).compiledVehicle.footprint;
        const found = appearancePlace(runtime.route, lines, appears, stages!.first, width);
        if (!('occurrence' in found)) continue;
        // Its lane as an index of the Section's lanes, from the Section's start.
        place = { lane: laneIntent(width, found.lane, found.occurrence.start), opening: found.opening };
        c.standing = { kind: 'waiting', place };
      }
      const s = playerS + appears.offset;
      if (s < place.opening) continue;
      // While it waits its lane goes on with the player, as every driver's does.
      const own: LaneIntent = { ...place.lane };
      laneField.carry(own, s);
      c.standing = { kind: 'waiting', place: { ...place, lane: { ...own } } };
      if (!laneField.roomy(s, own)) continue;
      const { driving, joins } = driveFrom(c, s, own);
      const l = driving.target(s);
      if (placement.occupied(c.actor.model, s, l)) continue;
      const speed = player.actor.vehicle.speed + APPEARANCE_CLOSING;
      const initialSpeed = laneDriving.appearanceSpeed(c.actor.model, s, driving.intent, driving.driver, speed);
      if (initialSpeed === null) continue;
      c.body.driving = driving;
      c.body.actor = spawn(c.entry, { s, l, initialSpeed });
      // It starts where it appears: it moved from nowhere, so its contacts sweep nothing before it.
      Object.assign(c.body.previous, { s, l });
      c.tally = createRaceTally(lines, c.actor.vehicle.course, null);
      c.standing = drivingFrom(s, joins);
      road.enter(c.body);
      stepPresence.push(Object.freeze({ competitorId: c.id, kind: 'join' }));
    }
  };
  // A rival keeping its lane on a road coming in takes the racing line from where it is once its lane is a lane of the
  // road drivers drive.
  const join = () => {
    for (const c of rivals) {
      const { standing } = c;
      if (standing.kind !== 'driving' || !standing.joins) continue;
      const line = standing.joins;
      const { intent } = c.body.driving!;
      const { s, l } = c.actor.vehicle.course;
      laneField.carry(intent, s);
      if (!laneField.roadLanes(s, intent.width).includes(intent.lane)) continue;
      takeLine(laneField, line.intent, s, l, line.offset!);
      line.target = (station: number) => laneField.targetL(station, line.intent);
      c.body.driving = line;
      c.standing = { ...standing, joins: null };
    }
  };
  // A rival leaves the run, for good.
  const quit = (c: Competitor) => {
    c.standing = { kind: 'left' };
    road.leave(c.body);
  };
  // A rival whose last stage the player has passed leaves out of view.
  const depart = (stage: number) => {
    for (const c of rivals)
      if (c.present && c.entry.stages && stage > c.entry.stages.last && outOfView(c.actor.vehicle.course.s)) quit(c);
  };
  // A rival with a last stage leaves at that stage's parting its stages name, the `fork`-th it reaches there,
  // whichever of it and the player passes there first (K, 2026-12-07 and 2026-12-20); one naming none drives through
  // its last stage. The player first, it leaves the run at once wherever it is (`forkAfter`). It first, it leaves by the
  // road not taken (K, 2026-12-02): once it is in the
  // Section that ends at the parting, with the parting within its driver's lookahead, it keeps the lane there where the
  // road not taken begins, held to the parting; at the parting it leaves the run if it is still on the side of the
  // road's middle taken, and otherwise leaves its physics and goes on along the road not taken's middle at the speed it
  // had, heading along it, out of contact (`goOn`), until that road ends or it is out of view. The next Section's
  // `parting` says which side its road takes and which of its Boundaries edge the road not taken.
  // A rival with stages reaches each fork ahead of it while it takes part, the parting at its stages' ends,
  // once, whichever of it and the player passes there first (K, 2026-12-08); the player
  // first, at its last stage's, it leaves at once. Each one's next fork is the first beyond the station it drives from,
  // or beyond the last fork it reached, on the Route as far as it is laid.
  const partingAfter = (s: number) =>
    runtime.route.occurrences.find((o) => o.start > s && o.section.parting)?.start ?? null;
  // The parting at the end of the occurrence at route station `s`, within `lookahead`, with its road not taken.
  const partingAhead = (s: number, lookahead: number) => {
    const here = runtime.route.at(s);
    const next = here && runtime.route.numbered(here.ordinal + 1);
    if (!next || next.start > s + lookahead) return null;
    const { parting } = next.section;
    if (!parting) return null;
    const notTaken: 1 | -1 = parting.side === 'left' ? 1 : -1;
    return {
      here,
      s: next.start,
      way: { road: parting.roadNotTaken, start: next.start, origin: next.lateralOrigin },
      notTaken,
    };
  };
  // A rival heads for lane `index` of the Section it is in, held to route station `until`, from where it is: its target
  // blends from its lateral to the lane's centre by a cosine over the length a move of that size takes (`moveLength`),
  // as a path offset does.
  const keepLane = (c: Competitor, index: number, until: number) => {
    const { s, l } = c.actor.vehicle.course;
    const own: LaneIntent = { ...laneIntent(c.body.driving!.intent.width, index, s), until };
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
    const playerS = player.actor.vehicle.course.s;
    for (const c of rivals) {
      const { stages } = c.entry;
      if (c.standing.kind !== 'driving' || !stages) continue;
      let standing = c.standing;
      const { s, l } = c.actor.vehicle.course;
      const fork = partingAfter(standing.forkAfter);
      // A fork counts in the stage it lies in, wherever the rival is.
      const stage = fork === null ? Infinity : lines.stageAt(fork);
      const last = stage === stages.last;
      // Whether its next fork is the one it leaves at, its last stage's `fork`-th.
      const leaves = last && standing.lastForks + 1 === stages.fork;
      if (fork !== null && stage <= stages.last && (s >= fork || playerS >= fork)) {
        const ahead = s >= fork && (playerS < fork || s >= playerS);
        stepPresence.push(Object.freeze({ competitorId: c.id, kind: 'fork', ahead, leaves }));
        if (!ahead && leaves) {
          quit(c);
          continue;
        }
        c.standing = standing = { ...standing, forkAfter: fork, lastForks: standing.lastForks + (last ? 1 : 0) };
      }
      if (standing.joins) continue;
      const { parting } = standing;
      if (!parting) {
        // The fork it leaves at, once within the lookahead.
        if (!leaves || standing.forkAfter === fork) continue;
        const ahead = partingAhead(s, c.body.driving!.driver.terms.lookahead);
        if (!ahead || ahead.s !== fork) continue;
        // The lane of its Section where the road not taken's middle begins: of the lanes at the Section's end there for its
        // vehicle (`roomy`) on the side not taken of their middle, the nearest to it.
        const { here, way, notTaken } = ahead;
        const end = here.end - here.start;
        const begin = roadNotTakenMiddle(way.road, 0) - way.origin + here.lateralOrigin;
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
        const lane = nearest < 0 ? null : { section: here.section.id, index: nearest };
        c.standing = { ...standing, parting: { s: ahead.s, way, notTaken, lane } };
        // Held to just short of the parting, the seam it ends at, which the lane need not cross.
        if (lane) keepLane(c, nearest, ahead.s - 0.01);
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
      if (Math.sign(l - middle) !== parting.notTaken) {
        quit(c);
        continue;
      }
      // Its lateral off the road not taken's middle there closes evenly to none at that road's end.
      const { way } = parting;
      const off = l + way.origin - roadNotTakenMiddle(way.road, s - way.start);
      c.standing = { kind: 'onWay', way: { ...way, from: s, off, speed: c.actor.vehicle.speed } };
      road.leave(c.body);
    }
    // One gone on along a road not taken leaves at that road's end or out of view.
    for (const c of rivals) {
      const { s } = c.actor.vehicle.course;
      if (c.standing.kind === 'onWay' && (s >= wayEnd(c.standing.way) || outOfView(s))) quit(c);
    }
  };
  // A point enters the window where it is, or waits: whether it entered.
  const enter = (c: Competitor) => {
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
  return Object.freeze({
    player,
    rivals: rivals as readonly Competitor[],
    /** The player, then the rivals in entry order. */
    competitors,
    /** The traffic present, in order of appearance. */
    traffic: traffic.vehicles,
    /** The last step's rivals joining the run and reaching forks, in order. */
    get presenceEvents() {
      return presence;
    },
    /** How far behind the player a CHASE rival is until it appears (negative, m); null otherwise. */
    get approachGap(): number | null {
      return chaser?.standing.kind === 'waiting' ? chaseS() - player.actor.vehicle.course.s : null;
    },
    /** Opens a step: the last one's joins and forks are over. */
    begin() {
      presence = noPresence;
    },
    /**
     * One step of READY for a CHASE rival, if the run has one, which its rule places: from where it is once the Route
     * reaches so far back, on the racing line at the offset that takes it through the slot beside the player's. From
     * the step it draws level with the player it drives, from its top speed: true at that step.
     */
    approach(): boolean {
      if (!chaser || !chase) return false;
      const s = chaseS();
      chase.readySteps += 1;
      if (chaser.standing.kind === 'driving' || s < runtime.route.start) return false;
      const { body, entry } = chaser;
      const { intent, offset } = body.driving!;
      if (chaser.standing.kind === 'waiting') {
        takeLine(laneField, intent, chase.passS, entry.beside!.l, offset!);
        chaser.standing = { kind: 'approaching' };
        road.enter(body);
      }
      const l = laneField.targetL(s, intent);
      body.actor = spawn(entry, { s, l, initialSpeed: chase.speed });
      // It is where the rule places it: it moved from nowhere, so its contacts sweep nothing before it.
      Object.assign(body.previous, { s, l });
      if (s < player.actor.vehicle.course.s) return false;
      chaser.standing = drivingFrom(s);
      return true;
    },
    /**
     * A rival outside the live window runs as a point (K, 2026-12-16): at each step the speed its driver's plan asks for
     * where it is (its pace's utilization, no acceleration limit), along the Route, on its own path's lateral, placed as
     * one going on along a road not taken is; no contact, recovery or safety net. Inside the window it enters as traffic
     * appears (Stage LW addendum 1): at the point's place and lateral, unless that lies on another vehicle's footprint or
     * a vehicle behind could not stop for it, at the speed its driver plans there behind the vehicle ahead
     * (`appearanceSpeed`), then drives its vehicle, its contacts sweeping nothing before it. Until it can enter it goes on
     * as a point and tries again at every step.
     */
    settle() {
      for (const c of rivals) {
        const { standing } = c;
        if (standing.kind !== 'driving') continue;
        const outside = !live(c.actor.vehicle.course.s);
        if (outside === standing.point || (standing.point && !enter(c))) continue;
        c.standing = { ...standing, point: outside };
        if (outside) road.leave(c.body);
        else road.enter(c.body);
      }
    },
    /** Traffic outside the live window leaves, and the waiting places appear. */
    renewTraffic: () => traffic.update(),
    /**
     * Who joins and leaves at the end of a step of a running run in the player's STAGE `stage`: rivals leave, part and
     * take the racing line, then new ones appear. After the ending the race asks for none.
     */
    renewRivals(stage: number) {
      stepPresence.length = 0;
      depart(stage);
      leave();
      join();
      appear(stage);
      if (stepPresence.length) presence = Object.freeze([...stepPresence]);
    },
  });
}
