import { courseBoundaryAt } from '../course/course-boundaries.js';
import { roomy } from '../course/course-lanes.js';
import { roadNotTakenMiddle } from '../course/course-parting.js';
import { routePosition } from '../course/course-route.js';
import type { CompiledGridSlot } from '../course/compiler/course-rules.js';
import type { createRouteCrossSections } from '../course/route-cross-sections.js';
import { READY_SECONDS, RUN_RULE_LIMITS } from '../course/run-rules.js';
import type { DriverSteering } from '../vehicle/physics/vehicle-calibration.js';
import { drivingFrom, inRun, wayEnd, type CompetitorStanding } from './competitor-standing.js';
import type { createCourseLaneField, DrivingLine } from './course-lane-field.js';
import { SIM_DT } from './fixed-step.js';
import type { createLaneDriving } from './lane-driving.js';
import { createVariablePlannedDriver, PLANNED_DRIVER } from './planned-driver.js';
import {
  createPresentVehicle,
  createVehicleActor,
  type createPresentVehicles,
  type PresentVehicle,
  type VehicleActor,
} from './present-vehicle.js';
import { createRaceTally, type RaceStatus, type RaceTally } from './race-judgement.js';
import { createRivalPace } from './rival-pace.js';
import type { createRouteRuntime } from './route-runtime.js';
import type { RunEntry, RunSetup } from './run-setup.js';
import { createTrafficField } from './traffic.js';
import { createVehicleDriving, drivenLateral, laneLineOf, takeLine, type VehicleDriving } from './vehicle-driving.js';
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
}) {
  const { setup, runtime, laneField, lines, lapLength, road, placement, laneDriving } = options;
  const { initialSpeed } = setup.plan;
  // Entries sharing a vehicle share its model, which the run built.
  const modelOf = (vehicle: RunEntry['vehicle']) => setup.mechanicsOf(vehicle).model;
  // Every competitor drives the model of its entry's vehicle, spawned at its grid slot with the run's start speed,
  // or, appearing on the road, where and as fast as it appears.
  const spawn = (entry: RunEntry, at: { s: number; l: number; initialSpeed: number }): VehicleActor =>
    createVehicleActor(runtime.readers, entry.vehicle, modelOf(entry.vehicle), at, setup.seed, entry.id);
  // A competitor is set down at Route station s and lateral l at a speed, with nothing behind it: it moved from nowhere,
  // so its contacts sweep nothing before it.
  const setDown = ({ body, entry }: Competitor, s: number, l: number, initialSpeed: number) => {
    body.actor = spawn(entry, { s, l, initialSpeed });
    Object.assign(body.previous, { s, l });
  };
  // A rival is set down so with its driver, which drives along `line` from there, remembering nothing either.
  const setOut = (c: Competitor, line: DrivingLine, s: number, l: number, speed: number) => {
    c.body.driving = createVehicleDriving(c.body.driving!.driver, line, s, l, rivals.indexOf(c) + 1);
    setDown(c, s, l, speed);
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
      standing: entry.slot ? drivingFrom(actor.vehicle.course.s) : { kind: 'waiting', lane: null },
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
  /** A grid slot's place on the Route, which begins with the grid's Section. */
  const slotPosition = ({ at, l }: CompiledGridSlot) => routePosition(runtime.route.beginning, at.s, l);
  const gridPlace = ({ slot }: RunEntry) => {
    // Until it appears, an entry on no grid waits unmoved at the player's slot; nothing reads it.
    return { ...slotPosition(slot ?? playerSlot), initialSpeed };
  };
  const player = competitor(playerEntry!, spawn(playerEntry!, gridPlace(playerEntry!)), null, null);
  // Every rival drives its own driver at the utilization its pace sets, at its vehicle's whole speed (K, 2026-11-12).
  const rivals = rivalEntries.map((entry, rivalIndex) => {
    const { model, limits, speedCap } = setup.mechanicsOf(entry.vehicle);
    const pace = createRivalPace(entry.vehicle.drivingDefinition.compiledDriving.roles.rival, SIM_DT);
    const { driver, set } = createVariablePlannedDriver(model, limits, pace.utilization, speedCap);
    // A grid rival takes the racing line from its slot; one appearing on the road takes its line when it appears.
    const at = gridPlace(entry);
    // Drivers plan in turn: the player's at phase 0, each rival's at its place on the entry list.
    const driving = createVehicleDriving(driver, laneField.racingLine, at.s, at.l, rivalIndex + 1);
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
    present: road,
  });
  // A CHASE rival (K, 2026-11-20) stands on no grid: it passes the player on the road free beside it at its top
  // speed READY_SECONDS after READY begins, coming along the road at that speed from where it puts it then, or from the
  // Route's start as late as the road behind the player needs. Until it appears it is absent.
  const chaser = rivals.find((c) => c.entry.passes !== null) ?? null;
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
  const happened = (event: PresenceEvent) => (presence = Object.freeze([...presence, Object.freeze(event)]));
  // Whether the lane of the lane line `own` at route station s is a lane of the road drivers drive there.
  const onRoad = (c: Competitor, own: DrivingLine, s: number) =>
    laneField.roadLanes(s, c.actor.model.compiledVehicle.footprint).includes(own.lane!(s));
  // An entry appearing on the road (K, 2026-12-07 and 2026-12-21) appears from its first stage on at its planned place
  // (`PlannedAppearance`): once the player is `offset` metres behind that place, it appears `offset` metres from the
  // player, at the player's speed then and `APPEARANCE_CLOSING` more, its progress counting the gates after that
  // station. On a road coming in, the place is where the road's lane first holds it. It waits for a later step while
  // its lane there has no room for it, its place lies on another vehicle's footprint, or a driver behind could not keep
  // behind it; then it drives from its lane's centre: on the road drivers drive it takes the racing line from there; on
  // another road (a road coming in) it keeps its lane as traffic does until that lane is a lane of the road drivers
  // drive (`join`).
  const appear = (stage: number) => {
    const playerS = player.actor.vehicle.course.s;
    for (const c of rivals) {
      const { appears, stages } = c.entry;
      if (c.standing.kind !== 'waiting' || !appears) continue;
      const s = playerS + appears.offset;
      if (stage < stages!.first || s < appears.opening) continue;
      const { model } = c.actor,
        { driver } = c.body.driving!;
      // While it waits its lane goes on with the player.
      const own = c.standing.lane ?? laneLineOf(laneField, driver, appears.lane, appears.from);
      c.standing = { kind: 'waiting', lane: own };
      const l = own.at(s);
      if (!laneField.roomy(s, own.lane!(s), model.compiledVehicle.footprint) || !placement.open(model, s, l)) continue;
      const joins = !onRoad(c, own, s),
        line = joins ? own : laneField.racingLine;
      const speed = player.actor.vehicle.speed + APPEARANCE_CLOSING;
      const initialSpeed = laneDriving.appearanceSpeed(model, s, l, line, driver, speed);
      if (initialSpeed === null) continue;
      setOut(c, line, s, l, initialSpeed);
      c.tally = createRaceTally(lines, c.actor.vehicle.course, null);
      c.standing = drivingFrom(s, joins);
      road.enter(c.body);
      happened({ competitorId: c.id, kind: 'join' });
    }
  };
  // A rival keeping its lane on a road coming in takes the racing line from where it is once its lane is a lane of the
  // road drivers drive.
  const join = () => {
    for (const c of rivals) {
      const { standing } = c;
      if (standing.kind !== 'driving' || !standing.joins) continue;
      const driving = c.body.driving!;
      const { s, l } = c.actor.vehicle.course;
      if (!onRoad(c, driving.line, s)) continue;
      takeLine(driving, laneField.racingLine, s, l);
      c.standing = { ...standing, joins: false };
    }
  };
  // A rival leaves the run, for good.
  const quit = (c: Competitor) => {
    c.standing = { kind: 'left' };
    road.leave(c.body);
  };
  // A rival whose last stage the player has passed leaves out of view. One still waiting to appear never comes once its
  // stages are over or the player, or the place it would appear at, is past the parting it leaves at.
  const depart = (stage: number) => {
    const playerS = player.actor.vehicle.course.s;
    for (const c of rivals) {
      const { stages, appears, leavesAt } = c.entry;
      if (!stages) continue;
      const over = stage > stages.last;
      if (c.standing.kind === 'waiting') {
        if (over || (leavesAt !== null && playerS + Math.max(0, appears!.offset) >= leavesAt)) quit(c);
      } else if (over && c.present && outOfView(c.actor.vehicle.course.s)) quit(c);
    }
  };
  // A rival with stages reaches each fork, a parting ahead of it on the Route as far as it is laid, once, as it or the
  // player first passes there (K, 2026-12-08), and leaves at the parting its plan names (`leavesAt`, K, 2026-12-07 and
  // 2026-12-20); one naming none drives through its last stage. The player first, it leaves at once wherever it is. It
  // first, it leaves by the road not taken (K, 2026-12-02): with the parting within its driver's lookahead it keeps the
  // lane where that road begins, held to the parting. There it leaves if it is still on the side of the road's middle
  // taken, and otherwise goes on along the road not taken (`onWay`) at the speed it had, out of contact, until that road
  // ends or it is out of view.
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
  // A rival heads for lane `index` of the Section it is in, held to route station `until`, from where it is.
  const keepLane = (c: Competitor, index: number, until: number) => {
    const { s, l } = c.actor.vehicle.course;
    const driving = c.body.driving!;
    takeLine(driving, laneLineOf(laneField, driving.driver, index, s, until), s, l);
  };
  const leave = () => {
    const playerS = player.actor.vehicle.course.s;
    for (const c of rivals) {
      const { stages, leavesAt } = c.entry;
      if (c.standing.kind !== 'driving' || !stages) continue;
      let standing = c.standing;
      const { s, l } = c.actor.vehicle.course;
      const fork = partingAfter(standing.forkAfter);
      const leaves = fork !== null && fork === leavesAt;
      // A fork counts in the stage it lies in, wherever the rival is.
      if (fork !== null && lines.stageAt(fork) <= stages.last && (s >= fork || playerS >= fork)) {
        const ahead = s >= fork && (playerS < fork || s >= playerS);
        happened({ competitorId: c.id, kind: 'fork', ahead, leaves });
        if (!ahead && leaves) {
          quit(c);
          continue;
        }
        c.standing = standing = { ...standing, forkAfter: fork };
      }
      if (standing.joins) continue;
      const { parting } = standing;
      if (!parting) {
        // The fork it leaves at, once within the lookahead.
        if (!leaves || standing.forkAfter === fork) continue;
        const ahead = partingAhead(s, PLANNED_DRIVER.lookahead);
        if (!ahead || ahead.s !== fork) continue;
        // The lane of its Section where the road not taken's middle begins: of the lanes at the Section's end there for its
        // vehicle (`roomy`) on the side not taken of their middle, the nearest to it.
        const { here, way, notTaken } = ahead;
        const end = here.section.coordinates.domain.end;
        const begin = roadNotTakenMiddle(way.road, 0) - way.origin + here.lateralOrigin;
        const lanes = here.section.lanes.elements.flatMap((e) => (e.kind === 'lane' ? [e.lane] : []));
        const centres = lanes.map((lane) => courseBoundaryAt(lane.center, end));
        const outer = lanes.flatMap((lane) => [courseBoundaryAt(lane.left, end), courseBoundaryAt(lane.right, end)]);
        const half = (Math.min(...outer) + Math.max(...outer)) / 2;
        let nearest = -1;
        lanes.forEach((lane, i) => {
          const width = c.actor.model.compiledVehicle.footprint;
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
      if (kept && runtime.route.at(s)?.section.id === kept.section && c.body.driving!.line.lane?.(s) !== kept.index)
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
  // Whether a point has room to enter the window where it is.
  const mayEnter = ({ body }: Competitor) => {
    const { s, l } = body.vehicle.course;
    return !placement.occupied(body.model, s, l) && laneDriving.mayEnter(body);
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
    /**
     * One step of a CHASE rival's coming, if the run has one, which its rule places: from where it is once the Route
     * reaches so far back, on the racing line at the offset that takes it past the player (`EntryPart.passes`). From
     * the step it draws level with the player it drives, from its top speed: true at that step.
     */
    approach(): boolean {
      if (!chaser || !chase || (chaser.standing.kind !== 'waiting' && chaser.standing.kind !== 'approaching'))
        return false;
      const s = chaseS();
      chase.readySteps += 1;
      if (s < runtime.route.start) return false;
      const { body, entry } = chaser;
      if (chaser.standing.kind === 'waiting') {
        takeLine(
          body.driving!,
          laneField.racingLine,
          chase.passS,
          slotPosition({ at: playerSlot.at, l: entry.passes! }).l,
        );
        chaser.standing = { kind: 'approaching' };
        road.enter(body);
      }
      const l = drivenLateral(body.driving!, s);
      setDown(chaser, s, l, chase.speed);
      if (s < player.actor.vehicle.course.s) return false;
      chaser.standing = drivingFrom(s);
      return true;
    },
    /**
     * A rival outside the live window runs as a point (K, 2026-12-16): at each step the speed its driver's plan asks
     * for where it is (its pace's utilization, no acceleration limit), along the Route, on its own path's lateral,
     * placed as one going on along a road not taken is; no contact, recovery or safety net. Inside the window it enters
     * as traffic appears (Stage LW addendum 1): at the point's place and lateral, unless that lies on another vehicle's
     * footprint, one on its way holds its plan back or a driver behind could not keep behind it (`mayEnter`), then
     * drives its vehicle. Until it can enter it goes on as a point and tries again at every step. Either way it is set
     * out anew (`setOut`) from its place and speed, a point on its line: no explosion, protection, gear or driver's
     * memory goes with it over the window's end. A finished rival outside the window leaves the run, its place in the
     * ranking kept.
     */
    settle() {
      for (const c of rivals) {
        const { standing } = c;
        if (standing.kind !== 'driving') continue;
        const { course, speed } = c.actor.vehicle;
        const { line } = c.body.driving!;
        const outside = !live(course.s);
        // One that has finished is its result alone once out of the window.
        if (outside && c.tally.finishSeconds !== null) {
          quit(c);
          continue;
        }
        if (outside === standing.point || (standing.point && !mayEnter(c))) continue;
        setOut(c, line, course.s, outside ? line.at(course.s) : course.l, speed);
        c.standing = { ...standing, point: outside };
        if (outside) road.leave(c.body);
        else road.enter(c.body);
      }
    },
    /**
     * Who joins and leaves at a step's end, the run standing at `status` and the player in STAGE `stage`. From GO, traffic
     * outside the live window leaves and the waiting places appear. While the run goes on, rivals leave, part and take
     * the racing line, then new ones appear; from the ending none does.
     */
    renew(status: RaceStatus, stage: number) {
      presence = noPresence;
      if (status !== 'READY') traffic.update();
      if (status !== 'RUNNING') return;
      depart(stage);
      leave();
      join();
      appear(stage);
    },
  });
}
