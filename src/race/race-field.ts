import { courseBoundaryAt } from '../course/course-boundaries.js';
import { roomy } from '../course/course-lanes.js';
import { roadNotTakenMiddle } from '../course/course-parting.js';
import { routePosition } from '../course/course-route.js';
import type { CompiledGridSlot } from '../course/compiler/course-rules.js';
import type { createRouteCrossSections } from '../course/route-cross-sections.js';
import { READY_SECONDS, RUN_RULE_LIMITS } from '../course/run-rules.js';
import type { DriverSteering } from '../vehicle/physics/vehicle-calibration.js';
import { placeVehicle } from '../vehicle/physics/vehicle-physics.js';
import { drivingFrom, wayEnd, type CompetitorStanding, type DrivingStanding } from './competitor-standing.js';
import type { createCourseLaneField, DrivingLine } from './course-lane-field.js';
import { SIM_DT } from './fixed-step.js';
import type { createLaneDriving } from './lane-driving.js';
import { createVariablePlannedDriver, PLANNED_DRIVER, type PlannedDriver } from './planned-driver.js';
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
import { createVehicleDriving, laneLineOf, takeLine } from './vehicle-driving.js';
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

/** A competitor: its place in the run, its vehicle while it is in it, and what the race lines have made of it. */
export interface Competitor {
  readonly id: string;
  readonly entry: RunEntry;
  /**
   * Its vehicle, made anew wherever it comes on the road or goes off it to run as a point; null while it is not in the
   * run, waiting or gone, when it is never moved, ranked, judged, drawn or voiced.
   */
  body: PresentVehicle | null;
  /** Its mechanics; null likewise. */
  readonly actor: VehicleActor | null;
  /** A rival's driver, its pace and the setter of its driver's utilization; null for the player. */
  readonly pacing: {
    readonly driver: PlannedDriver;
    readonly pace: ReturnType<typeof createRivalPace>;
    readonly set: (utilization: number) => void;
  } | null;
  /** Where it stands in the run, which the field alone replaces; the player drives throughout. */
  standing: CompetitorStanding;
  /** Whether it is in the run: whether it has a vehicle. */
  readonly present: boolean;
  /** What the race lines have made of it; begun anew where it appears on the road. */
  tally: RaceTally;
  readonly progress: RaceTally['observer']['state'];
}

/** A competitor in the run, as the player always is. */
export type PresentCompetitor = Competitor & { readonly body: PresentVehicle; readonly actor: VehicleActor };
export const isPresent = (c: Competitor): c is PresentCompetitor => c.body !== null;

/**
 * Who is in the run: the competitors from its entries, where each stands, a CHASE rival's coming, the rivals' joining,
 * leaving and running as points, and the traffic. It alone replaces a competitor's standing and puts a vehicle on the
 * road or takes it off (`road`); it places a vehicle where it comes on, a CHASE rival's at each step of its coming, and
 * drives none.
 */
export function createRaceField(options: {
  readonly setup: RunSetup;
  readonly runtime: ReturnType<typeof createRouteRuntime>;
  readonly laneField: ReturnType<typeof createCourseLaneField>;
  readonly lines: ReturnType<typeof createRouteCrossSections>;
  readonly road: ReturnType<typeof createPresentVehicles>;
  readonly placement: ReturnType<typeof createVehiclePlacement>;
  readonly laneDriving: ReturnType<typeof createLaneDriving>;
  readonly playerSteering: DriverSteering;
}) {
  const { setup, runtime, laneField, lines, road, placement, laneDriving } = options;
  const { initialSpeed } = setup.plan;
  const { racingLine } = laneField;
  // The vehicle of `entry`, set down at Route station `s` and lateral `l` at a speed with its driver, if it has one,
  // which drives along `line` from there: it comes from nowhere, so its contacts sweep nothing before it and its driver
  // remembers nothing. Drivers plan in turn: the player's at phase 0, each rival's at its place on the entry list.
  const embody = (
    entry: RunEntry,
    driver: PlannedDriver | null,
    line: DrivingLine,
    { s, l, initialSpeed }: { readonly s: number; readonly l: number; readonly initialSpeed: number },
  ): PresentVehicle => {
    // Entries sharing a vehicle share its model, which the run built.
    const { model } = setup.mechanicsOf(entry.vehicle);
    const actor = createVehicleActor(
      runtime.readers,
      entry.vehicle,
      model,
      { s, l, initialSpeed },
      setup.seed,
      entry.id,
    );
    const driving = driver && createVehicleDriving(driver, line, s, l, setup.entries.indexOf(entry));
    const steering = driver?.steering ?? options.playerSteering;
    return createPresentVehicle(entry.id, actor, driving, steering, placement.recoveryPlace);
  };
  /** A grid slot's place on the Route, which begins with the grid's Section. */
  const slotPosition = ({ at, l }: CompiledGridSlot) => routePosition(runtime.route.beginning, at.s, l);
  const playerSlot = setup.entries[0]!.slot!;
  // One with a slot is in the run from its slot, a rival taking the racing line from there, with the run's start speed;
  // any other waits.
  const competitor = (entry: RunEntry, pacing: Competitor['pacing']): Competitor => {
    const at = entry.slot && { ...slotPosition(entry.slot), initialSpeed };
    return {
      id: entry.id,
      entry,
      body: at && embody(entry, pacing?.driver ?? null, racingLine, at),
      get actor() {
        return this.body?.actor ?? null;
      },
      pacing,
      standing: at ? drivingFrom(at.s) : { kind: 'waiting', lane: null },
      get present() {
        return this.body !== null;
      },
      tally: createRaceTally(lines, at ?? slotPosition(playerSlot), 0),
      get progress() {
        return this.tally.observer.state;
      },
    };
  };
  const [playerEntry, ...rivalEntries] = setup.entries;
  const player = competitor(playerEntry!, null) as PresentCompetitor;
  // Every rival drives its own driver at the utilization its pace sets, at its vehicle's whole speed (K, 2026-11-12).
  const rivals = rivalEntries.map((entry) => {
    const { model, limits, speedCap } = setup.mechanicsOf(entry.vehicle);
    const pace = createRivalPace(entry.vehicle.drivingDefinition.compiledDriving.roles.rival, SIM_DT);
    const { driver, set } = createVariablePlannedDriver(model, limits, pace.utilization, speedCap);
    return competitor(entry, { driver, pace, set });
  });
  const competitors: readonly [PresentCompetitor, ...Competitor[]] = [player, ...rivals];
  for (const { body } of competitors) if (body) road.enter(body);
  // A rival's vehicle from now on: `body` on the road or off it, or none.
  const become = (c: Competitor, body: PresentVehicle | null, onTheRoad = body !== null) => {
    if (c.body) road.leave(c.body);
    c.body = body;
    if (body && onTheRoad) road.enter(body);
  };
  const { view } = runtime.coverage;
  // The live window (Stage LW): the Route within `liveWindow` metres of the player either way, holding all the view
  // shows (`resolveLoadingCoverage`). A rival or traffic vehicle drives as a vehicle only inside it.
  const liveWindow = RUN_RULE_LIMITS.liveWindow;
  const live = (s: number) => Math.abs(s - player.actor.vehicle.course.s) <= liveWindow;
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
    modelOf: (vehicle) => setup.mechanicsOf(vehicle).model,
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
  // Whether the lane a lane line `own` keeps at route station `s` is a lane of the road drivers drive there, for a
  // vehicle `vehicle` wide.
  const onRoad = (own: DrivingLine, s: number, vehicle: number) =>
    laneField.roadLanes(s, vehicle).includes(own.lane!(s));
  // A rival leaves the run, for good.
  const quit = (c: Competitor) => {
    c.standing = { kind: 'left' };
    become(c, null);
  };
  // The parting at route station `fork`: the Section before it, the road not taken there and the side it lies on.
  const partingAt = (fork: number) => {
    const next = runtime.route.at(fork)!;
    const { side, roadNotTaken } = next.section.parting!;
    return {
      before: runtime.route.numbered(next.ordinal - 1)!,
      way: { road: roadNotTaken, start: fork, origin: next.lateralOrigin },
      notTaken: side === 'left' ? 1 : -1,
    };
  };
  // A rival coming first to the parting it leaves at has gone by the road not taken (K, 2026-12-02): off the side of the
  // road's middle taken, it goes on along that road (`onWay`) at the speed it had, out of contact; still on it, it leaves
  // the run there.
  const part = (c: PresentCompetitor, fork: number) => {
    const { speed, course } = c.actor.vehicle;
    const { s, l } = course;
    const { way, notTaken } = partingAt(fork);
    const edges = laneField.roadEdges(s);
    if (Math.sign(l - (edges.left + edges.right) / 2) !== notTaken) return quit(c);
    // Its lateral off the road not taken's middle there closes evenly to none at that road's end.
    const off = l + way.origin - roadNotTakenMiddle(way.road, s - way.start);
    c.standing = { kind: 'onWay', way: { ...way, from: s, off, speed } };
    road.leave(c.body);
  };
  // The lane a rival at route station `s` keeps to the parting it leaves at, once in the Section that ends there with the
  // parting within its driver's lookahead: where the road not taken's middle begins, of the lanes at the Section's end
  // there for its vehicle (`roomy`) on the side not taken of their middle, the nearest to it. Null for none, or no such
  // parting so near.
  const exitLane = (c: PresentCompetitor, s: number): number | null => {
    const { leavesAt } = c.entry;
    if (leavesAt === null || leavesAt - s > PLANNED_DRIVER.lookahead) return null;
    const { before, way, notTaken } = partingAt(leavesAt);
    if (s < before.start) return null;
    const end = before.section.coordinates.domain.end;
    const begin = roadNotTakenMiddle(way.road, 0) - way.origin + before.lateralOrigin;
    const lanes = before.section.lanes.elements.flatMap((e) => (e.kind === 'lane' ? [e.lane] : []));
    const centres = lanes.map((lane) => courseBoundaryAt(lane.center, end));
    const outer = lanes.flatMap((lane) => [courseBoundaryAt(lane.left, end), courseBoundaryAt(lane.right, end)]);
    const half = (Math.min(...outer) + Math.max(...outer)) / 2;
    let nearest: number | null = null;
    lanes.forEach((lane, i) => {
      const width = c.actor.model.compiledVehicle.footprint;
      if (!roomy(courseBoundaryAt(lane.width, end), width) || (centres[i]! - half) * notTaken <= 0) return;
      if (nearest === null || Math.abs(centres[i]! - begin) < Math.abs(centres[nearest]! - begin)) nearest = i;
    });
    return nearest;
  };
  // The line a rival takes where it is: on a road drivers do not drive, a road coming in, it keeps its lane; else the
  // lane to the parting it leaves at, held to just short of it, the seam it ends at, which the lane need not cross; else
  // the racing line.
  const head = (c: PresentCompetitor) => {
    const driving = c.body.driving!;
    const { line, driver } = driving;
    const { s, l } = c.actor.vehicle.course;
    if (line.lane && !onRoad(line, s, c.actor.model.compiledVehicle.footprint)) return;
    const exit = exitLane(c, s);
    if (exit === null) {
      if (line.lane) takeLine(driving, racingLine, s, l);
    } else if (line.lane?.(s) !== exit)
      takeLine(driving, laneLineOf(laneField, driver, exit, s, c.entry.leavesAt! - 0.01), s, l);
  };
  // A rival with stages reaches each fork, a parting ahead of it on the Route, once, as it or the player first passes
  // there (K, 2026-12-08): what it has passed since the step before alone decides it, whatever it had prepared. At the
  // parting its plan names (`leavesAt`, K, 2026-12-07 and 2026-12-20) it leaves in that very step: the player first, at
  // once wherever it is, else by the road not taken (`part`). One naming none drives through its last stage, and once the
  // player has passed that it leaves out of view.
  const driveOn = (c: PresentCompetitor, standing: DrivingStanding, stage: number) => {
    const { stages, leavesAt } = c.entry;
    if (!stages) return;
    const playerS = player.actor.vehicle.course.s;
    const { s } = c.actor.vehicle.course;
    const reached = Math.max(s, playerS);
    if (stage > stages.last && outOfView(s)) return quit(c);
    for (const { start: fork, section } of runtime.route.occurrences) {
      if (!section.parting || fork <= standing.forkAfter || fork > reached) continue;
      // A fork counts in the stage it lies in, wherever the rival is.
      if (lines.stageAt(fork) > stages.last) break;
      const ahead = s >= fork && (playerS < fork || s >= playerS),
        leaves = fork === leavesAt;
      happened({ competitorId: c.id, kind: 'fork', ahead, leaves });
      if (leaves) return ahead ? part(c, fork) : quit(c);
      c.standing = { ...standing, forkAfter: fork };
    }
    head(c);
  };
  // An entry appearing on the road (K, 2026-12-07 and 2026-12-21) appears from its first stage on at its planned place
  // (`PlannedAppearance`): once the player is `offset` metres behind that place, it appears `offset` metres from the
  // player, at the player's speed then and `APPEARANCE_CLOSING` more, its progress counting the gates after that
  // station. On a road coming in, the place is where the road's lane first holds it. It drives from its lane's centre,
  // the racing line where drivers drive that road, else that lane (`head`). It waits for a later step while its lane
  // there has no room for it or is on the way over to another, its place lies on another vehicle's footprint, or a driver
  // behind could not keep behind it. Once the player or its place is past where its part ends, it never comes.
  const appear = (c: Competitor, lane: DrivingLine | null, stage: number) => {
    const { appears, stages } = c.entry;
    if (!appears) return;
    const playerS = player.actor.vehicle.course.s;
    const s = playerS + appears.offset;
    if (Math.max(playerS, s) >= appears.closing) return quit(c);
    if (stage < stages!.first || s < appears.opening) return;
    const { driver } = c.pacing!,
      { model } = driver,
      { footprint } = model.compiledVehicle;
    // While it waits its lane goes on with the player.
    const own = lane ?? laneLineOf(laneField, driver, appears.lane, appears.from);
    c.standing = { kind: 'waiting', lane: own };
    const l = laneField.laneCentre(s, own.lane!(s), footprint);
    if (l === null || own.at(s) !== l || !placement.open(model, s, l)) return;
    const line = onRoad(own, s, footprint) ? racingLine : own;
    const speed = player.actor.vehicle.speed + APPEARANCE_CLOSING;
    const initialSpeed = laneDriving.appearanceSpeed(model, s, l, line, driver, speed);
    if (initialSpeed === null) return;
    become(c, embody(c.entry, driver, line, { s, l, initialSpeed }));
    c.tally = createRaceTally(lines, { s, l }, null);
    c.standing = drivingFrom(s);
    happened({ competitorId: c.id, kind: 'join' });
  };
  // Whether a point has room to enter the window where it is.
  const mayEnter = ({ body }: PresentCompetitor) => {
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
     * reaches so far back, along the road drivers drive at the share across it at which it passes the player. Its vehicle
     * is made once, where it passes the player, the one place known to hold it (`EntryPart.passes`), and is only
     * placed along the way there. From the step it draws level with the player it drives, from its top speed: true at
     * that step.
     */
    approach(): boolean {
      if (!chaser || !chase || (chaser.standing.kind !== 'waiting' && chaser.standing.kind !== 'approaching'))
        return false;
      const { passS, speed } = chase;
      const s = chaseS();
      chase.readySteps += 1;
      if (s < runtime.route.start) return false;
      const passL = slotPosition({ at: playerSlot.at, l: chaser.entry.passes! }).l;
      if (!chaser.body) {
        const at = { s: passS, l: passL, initialSpeed: speed };
        become(chaser, embody(chaser.entry, chaser.pacing!.driver, racingLine, at));
        chaser.standing = { kind: 'approaching' };
      }
      const [road, there] = [laneField.roadEdges(s), laneField.roadEdges(passS)];
      const share = (passL - there.left) / (there.right - there.left);
      const { vehicle, model } = chaser.body!;
      placeVehicle(runtime.readers, vehicle, model, {
        s,
        l: road.left + share * (road.right - road.left),
        turn: 0,
        speed,
      });
      if (s < passS) return false;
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
     * out anew (`embody`) from its place and speed, a point on its line: no explosion, protection, gear or driver's
     * memory goes with it over the window's end. A finished rival outside the window leaves the run, its place in the
     * ranking kept.
     */
    settle() {
      for (const c of rivals) {
        const { standing } = c;
        if (standing.kind !== 'driving' || !isPresent(c)) continue;
        const { course, speed } = c.actor.vehicle;
        const { line } = c.body.driving!;
        const outside = !live(course.s);
        // One that has finished is its result alone once out of the window.
        if (outside && c.tally.finishSeconds !== null) {
          quit(c);
          continue;
        }
        if (outside === standing.point || (standing.point && !mayEnter(c))) continue;
        const at = { s: course.s, l: outside ? line.at(course.s) : course.l, initialSpeed: speed };
        become(c, embody(c.entry, c.pacing!.driver, line, at), !outside);
        c.standing = { ...standing, point: outside };
      }
    },
    /**
     * Who joins and leaves at a step's end, the run standing at `status` and the player in STAGE `stage`. From GO, traffic
     * outside the live window leaves and the waiting places appear. While the run goes on, each rival in the run goes on,
     * parts or leaves by where it and the player were and are, then the waiting ones appear; from the ending none does.
     */
    renew(status: RaceStatus, stage: number) {
      presence = noPresence;
      if (status !== 'READY') traffic.update();
      if (status !== 'RUNNING') return;
      for (const c of rivals) {
        const { standing } = c;
        if (!isPresent(c)) continue;
        if (standing.kind === 'driving') driveOn(c, standing, stage);
        else if (standing.kind === 'onWay') {
          // One gone on along a road not taken leaves at that road's end or out of view.
          const { s } = c.actor.vehicle.course;
          if (s >= wayEnd(standing.way) || outOfView(s)) quit(c);
        }
      }
      for (const c of rivals) if (c.standing.kind === 'waiting') appear(c, c.standing.lane, stage);
    },
  });
}
