import { SIM_DT } from './fixed-step.js';
import { createPlanCoordinateSample } from '../course/geometry/plan-coordinate.js';
import type { DrivingInput } from '../vehicle/driving-input.js';
import { placeVehicle, updateVehicle } from '../vehicle/physics/vehicle-physics.js';
import type { DriverSteering } from '../vehicle/physics/vehicle-calibration.js';
import { createBarrierContacts } from './barrier-contacts.js';
import { createBodyContacts, createContactFaces } from './body-contacts.js';
import { wayEnd, wayLateral, type WayOff } from './competitor-standing.js';
import { createContactLog, type PlayerContacts } from './contact-log.js';
import { beginContactResponse, contactResponseStopped, explosionSeed } from './contact-response.js';
import type { createCourseLaneField } from './course-lane-field.js';
import { createCrossingCars } from './crossing-cars.js';
import { createLaneDriving } from './lane-driving.js';
import { createRoadsideObjects } from './object-contacts.js';
import { createHandbrakeTurn } from './handbrake-turn.js';
import {
  drivingDomainBefore,
  PLANNED_DRIVER,
  plannedSpeed,
  stoppingDistance,
  type DrivingDomain,
} from './planned-driver.js';
import { advancePresentVehicle, type createPresentVehicles, type PresentVehicle } from './present-vehicle.js';
import { isPresent, liveWindow, type Competitor, type PresentCompetitor } from './race-field.js';
import type { RaceStatus } from './race-judgement.js';
import { recoverVehicle } from './recovery.js';
import type { createRouteRuntime } from './route-runtime.js';
import type { RunSetup } from './run-setup.js';
import { countSafetyNet, placeSafetyNet } from './safety-net.js';
import { createVehicleDriving, drivenLateral } from './vehicle-driving.js';
import { createVehiclePlacement } from './vehicle-placement.js';

/**
 * How far behind the player's stop everyone behind it stops where a crowd runs in round it or it turns by its handbrake,
 * metres: out of the camera's sight.
 */
const STOP_CLEAR = 30;

/**
 * What moves the vehicles: the contacts between them, course limits, standing objects and crossing cars, their drivers'
 * lane decisions, the player's hand-over to its run driver, recovery and the safety net. It alone moves a vehicle, one
 * running as a point or along a road not taken too, and holds the road loaded about them; it changes no standing.
 */
export function createRaceDriving(options: {
  readonly setup: RunSetup;
  readonly runtime: ReturnType<typeof createRouteRuntime>;
  readonly laneField: ReturnType<typeof createCourseLaneField>;
  readonly road: ReturnType<typeof createPresentVehicles>;
  /** The steering rule the player drives by while its own input reaches its vehicle. */
  readonly playerSteering: DriverSteering;
}) {
  const { setup, runtime, laneField, road, playerSteering } = options;
  const playerEntry = setup.entries[0]!;
  const playerId = playerEntry.id;
  // Body contacts push present vehicles apart, by one face rule for every pair (fixed objects included); the run's
  // driving definition holds the spring-damper.
  const contactFaces = createContactFaces(runtime.readers.coordinates, setup.bodyContact);
  // The player's contacts of each step, published at its end.
  const contactStarts = new Set<string>();
  const contactLog = createContactLog(playerId, (id) => contactStarts.add(id));
  let playerContacts: PlayerContacts = contactLog.publish();
  const bodyContacts = createBodyContacts(contactFaces, SIM_DT, contactLog);
  // Course limits push every present vehicle back with the same spring-damper.
  const barrierContacts = createBarrierContacts(runtime.route, setup.bodyContact, contactFaces, SIM_DT, contactLog);
  // Standing roadside objects push every present vehicle back as a vehicle would; movable ones are knocked away.
  const roadsideObjects = createRoadsideObjects({
    route: runtime.route,
    coordinates: runtime.readers.coordinates,
    height: runtime.readers.height,
    extent: runtime.readers.extent,
    faces: contactFaces,
    step: SIM_DT,
    log: contactLog,
  });
  // Crossing cars meet every present vehicle as vehicles meet each other.
  const crossingCars = createCrossingCars({
    route: runtime.route,
    coordinates: runtime.readers.coordinates,
    height: runtime.readers.height,
    extent: runtime.readers.extent,
    faces: contactFaces,
    step: SIM_DT,
    log: contactLog,
    vehicleOf: setup.crossingVehicleOf,
  });
  // Placement and the drivers' lane decisions read the present vehicles.
  const placement = createVehiclePlacement({ route: runtime.route, laneField, roadsideObjects, bodies: road.vehicles });
  const laneDriving = createLaneDriving({
    road: runtime.readers,
    route: runtime.route,
    laneField,
    roadsideObjects,
    bodies: road.vehicles,
    sightAhead: PLANNED_DRIVER.lookahead,
  });
  // A vehicle moved outside the mechanics begins its step where it is, not recovered.
  const beginStep = (body: PresentVehicle) => {
    Object.assign(body.previous, { s: body.vehicle.course.s, l: body.vehicle.course.l });
    body.recovered = false;
  };
  // One step along its way at its speed: the arc length moved in the Section's plan.
  const goOn = ({ body }: PresentCompetitor, way: WayOff) => {
    const end = wayEnd(way);
    let { s } = body.vehicle.course;
    beginStep(body);
    let step = way.speed * SIM_DT;
    const ds = 0.25;
    while (step > 0 && s < end) {
      const next = Math.min(end, s + ds);
      const run = Math.hypot(next - s, wayLateral(way, next) - wayLateral(way, s));
      s = run > step ? s + ((next - s) * step) / run : next;
      step -= run;
    }
    // It is placed heading along its way.
    const at = Math.min(s, end - ds);
    placeVehicle(runtime.readers, body.vehicle, body.model, {
      s,
      l: wayLateral(way, s),
      turn: Math.atan2(wayLateral(way, at + ds) - wayLateral(way, at), ds),
      speed: way.speed,
    });
  };
  // Where a competitor is, by the lap where it lies nearest the player: contacts, sight, placement and pictures tell a
  // vehicle's place by its station alone, so nobody is ever more than half a lap from the player. Only a point is moved
  // to another lap, as its next step begins, since half a lap is no less than the live window
  // (`COURSE_DOCUMENT_LIMITS.lapMeters`).
  const nearest = (c: PresentCompetitor, player: PresentCompetitor) =>
    runtime.route.nearest(c.actor.vehicle.course.s, player.actor.vehicle.course.s);
  // One step of a rival as a point (the field's `settle`) from station `s`, once the vehicles have moved. It has no
  // contact, so it goes among none: it comes no farther than the live window's end, and goes along with that while it
  // waits there to enter. It stops for no terminal: its finish takes it out of the run before the Route ends (`settle`).
  const runPoint = ({ body }: PresentCompetitor, s: number, playerS: number) => {
    const driving = body.driving!;
    beginStep(body);
    body.previous.s = s;
    const speed = plannedSpeed(
      runtime.readers,
      s,
      driving.driver,
      driving.line.at,
      { start: runtime.route.start, end: runtime.route.end, terminal: null },
      true,
      driving.workspace,
    );
    const on = s + speed * SIM_DT;
    const window = liveWindow(playerS);
    const next = s < playerS ? Math.max(s, Math.min(on, window.rear)) : Math.max(on, window.front);
    const l = drivenLateral(driving, next);
    placeVehicle(runtime.readers, body.vehicle, body.model, {
      s: next,
      l,
      turn: Math.atan2(drivenLateral(driving, next + 1) - l, 1),
      speed,
    });
  };
  const revving: DrivingInput = Object.freeze({ steering: 0, throttle: true, brake: false });
  // READY holds the grid, the player and every rival with a slot: in their update they stay where they are; race time and
  // rival driving start at GO, where free updates restore the fixed clutch capacity. Every driver waits through READY at
  // full throttle and leaves at full throttle on GO (K, 2026-11-12): the rivals, and the player's vehicle when no input
  // of the player's reaches it.
  const hold = (body: PresentVehicle, input: DrivingInput) => {
    beginStep(body);
    body.step.input = input;
    updateVehicle(runtime.readers, body.vehicle, body.model, input, body.step.steering, true);
  };
  // The AI's safety net (`countSafetyNet`): a driver asks for the player's manual recovery; with no free place behind
  // its vehicle, it asks again the next step.
  const safetyNet = (body: PresentVehicle, running: boolean) => {
    const { vehicle, driving } = body;
    if (!driving) return;
    const step = {
      running,
      recovered: body.recovered,
      exploding: contactResponseStopped(body.actor.contactResponse),
      terminal: driving.workspace.plan.terminal,
    };
    if (!countSafetyNet(driving.net, vehicle, step)) return;
    body.recovered = recoverVehicle(runtime.readers, vehicle, body.model, {
      state: body.step.state,
      reason: 'manual',
      place: body.step.place,
    });
    if (body.recovered) placeSafetyNet(driving.net, vehicle.course.s);
  };
  const move = (body: PresentVehicle, input: DrivingInput, steering = body.driving!.driver.steering) =>
    advancePresentVehicle(runtime.readers, body, input, steering);
  // Borrowed fixed-step observation: whether the step recovered the player and the ids of the vehicles a course
  // limit pushed, each once; the camera owner consumes it before the next advance.
  const pushedIds: string[] = [];
  const stepObservation = { recovered: false, barriers: pushedIds as readonly string[] };
  // The player's run driver: it drives the player's vehicle, on the racing line from where the player is then, while the
  // composition asks (an advance without input) and after GOAL, when the player's input no longer reaches the
  // vehicle. It then plans a stop as soon as its braking from its speed allows, past where the run ended, within any Route terminal, or drives on
  // where the finish sees it off.
  const runDriver = setup.driverOf(playerEntry.vehicle);
  const stopDomain = { start: 0, end: 0, terminal: null as number | null };
  let stopS: number | null = null;
  const handOver = (body: PresentVehicle, own: DrivingInput | null) => {
    const { s, l } = body.vehicle.course;
    if (own) body.driving = null;
    else body.driving ??= createVehicleDriving(runDriver, laneField.racingLine, s, l);
  };
  // The Route, and up to the stop once the player has finished, unless its finish sees it off.
  const playerDomain = ({ body: { vehicle }, tally }: PresentCompetitor, over: boolean): DrivingDomain => {
    if (!over || tally.observer.finishFrom(vehicle.course)) return runtime.route;
    stopS ??= vehicle.course.s + stoppingDistance(runDriver, Math.hypot(vehicle.velocityX, vehicle.velocityZ));
    return drivingDomainBefore(runtime.route, stopS, stopDomain);
  };
  // Everyone else's: the Route, but behind a player that stops to be seen, up to `STOP_CLEAR` short of its stop.
  const clearDomain = { start: 0, end: 0, terminal: null as number | null };
  const fieldDomain = ({ vehicle }: PresentVehicle, player: PresentCompetitor): DrivingDomain => {
    const finish = player.tally.observer.finishedAt?.landmark;
    return stopS !== null && (finish?.crowded || finish?.handbrake) && vehicle.course.s < player.body.vehicle.course.s
      ? drivingDomainBefore(runtime.route, stopS - STOP_CLEAR, clearDomain)
      : runtime.route;
  };
  // The player's turn by its handbrake, where its finish asks one.
  const handbrakeTurn = createHandbrakeTurn();
  const roadSample = createPlanCoordinateSample();
  const turnRound = ({ body: { vehicle, step }, tally }: PresentCompetitor) => {
    const finish = tally.observer.finishedAt;
    if (!finish?.landmark.handbrake) return;
    const { velocityX, velocityZ, yaw, course } = vehicle;
    const { heading } = runtime.readers.coordinates.toWorld(course.s, 0, roadSample);
    handbrakeTurn.step(Math.hypot(velocityX, velocityZ), yaw - heading, course.l - finish.middle);
    step.input = handbrakeTurn.input ?? step.input;
  };
  // Holds the road loaded about the competitors in the run, and about the finish that sees the player off, where the
  // camera stands.
  const holdRoad = (present: readonly PresentCompetitor[]) => {
    const player = present[0]!;
    const { course } = player.actor.vehicle;
    const stations = present.map((c) => nearest(c, player));
    stations.push(course.s + Math.min(0, player.tally.observer.finishFrom(course)?.ahead ?? 0));
    runtime.refresh(Math.min(...stations), Math.max(...stations));
  };
  // What touches in the step: the contact forces, from the state at its start, which hold through it.
  // Those going on along a road not taken meet only the objects beside it.
  const meet = (offRoad: readonly PresentVehicle[]) => {
    contactFaces.beginStep();
    bodyContacts(road.vehicles);
    barrierContacts(road.vehicles, (body) => {
      if (!pushedIds.includes(body.id)) pushedIds.push(body.id);
    });
    roadsideObjects.contacts([...road.vehicles, ...offRoad]);
    crossingCars.contacts(road.vehicles);
    for (const body of road.vehicles)
      if (contactStarts.has(body.id))
        beginContactResponse(body.actor.contactResponse, body.vehicle, (sequence) =>
          explosionSeed(setup.seed, body.id, sequence),
        );
    contactStarts.clear();
  };
  const frontFirst = (a: PresentVehicle, b: PresentVehicle) => b.vehicle.course.s - a.vehicle.course.s;
  return Object.freeze({
    placement,
    laneDriving,
    stepObservation,
    /** The movable objects knocked so far, flying or landed, in the order they were knocked. */
    knocked: roadsideObjects.knocked,
    /** Whether the player turns by its handbrake, or stands so turned. */
    get turning() {
      return handbrakeTurn.input !== null;
    },
    crossings: crossingCars.observe,
    /** The last step's contacts of the player's vehicle. */
    get playerContacts() {
      return playerContacts;
    },
    /**
     * Moves everyone one step: the player by `input`, each rival and the `traffic` by its driver, all of whom decide
     * first, from the front of the road to the back, and the loaded road with them. A running step also paces the
     * rivals by their lead over the player, the progress the standing ranks by; after the run ends they hold their
     * pace.
     */
    step(
      competitors: readonly Competitor[],
      traffic: readonly PresentVehicle[],
      input: DrivingInput | null,
      status: RaceStatus,
    ) {
      const present = competitors.filter(isPresent);
      const [player, ...rivals] = present as [PresentCompetitor, ...PresentCompetitor[]];
      const over = status === 'GOAL';
      const own = over ? null : input;
      pushedIds.length = 0;
      handOver(player.body, own);
      // Drivers see the present vehicles as they stand at the step's start.
      laneDriving.observe();
      holdRoad(present);
      // What a vehicle standing near sets off goes by itself, before GO too; nothing touches until GO, from when they meet
      // as they stand.
      roadsideObjects.setOff(road.vehicles);
      if (status !== 'READY') meet(rivals.flatMap(({ standing: at }) => (at.kind === 'onWay' ? [at.body] : [])));
      // The vehicles their drivers drive this step.
      const points: PresentCompetitor[] = [];
      const driven: PresentVehicle[] = own || status === 'READY' ? [] : [player.body];
      for (const c of rivals) {
        const { body, pacing } = c;
        if (pacing && status === 'RUNNING') {
          pacing.pace.update(c.progress.s - player.progress.s);
          pacing.set(pacing.pace.utilization);
        }
        // An approaching rival is where its rule placed it (the field's `approach`).
        if (c.standing.kind === 'onWay') goOn(c, c.standing.way);
        else if (c.standing.kind === 'driving')
          if (status === 'READY' && c.entry.slot) hold(body, revving);
          else if (c.standing.point) points.push(c);
          else driven.push(body);
      }
      driven.push(...traffic);
      // Every driver decides before anyone moves, from the front of the road to the back: whom a driver goes among ahead
      // has decided already.
      for (const body of [...driven].sort(frontFirst))
        body.step.input = laneDriving.drive(
          body,
          body === player.body ? playerDomain(player, over) : fieldDomain(body, player),
        );
      turnRound(player);
      // After GAME OVER the player's throttle is released; its steering and brake still apply.
      const given = (input: DrivingInput) => (status === 'GAME_OVER' ? { ...input, throttle: false } : input);
      if (status === 'READY') hold(player.body, own ?? revving);
      else if (own) move(player.body, given(own), playerSteering);
      for (const body of driven) move(body, body === player.body ? given(body.step.input) : body.step.input);
      for (const c of points) runPoint(c, nearest(c, player), player.actor.vehicle.course.s);
      // Only a running step counts: READY holds the field, and after the run ends nothing counts.
      for (const body of road.vehicles) safetyNet(body, status === 'RUNNING');
      roadsideObjects.advance();
      if (status !== 'READY') crossingCars.advance();
      holdRoad(present);
      stepObservation.recovered = player.body.recovered;
      playerContacts = contactLog.publish();
    },
    /** The ordinary recovery of the player toward its lane, asked by hand; false when it has no place to go. */
    recoverPlayer({ body }: PresentCompetitor): boolean {
      const { vehicle, model, recovery, contactResponse } = body.actor;
      if (contactResponseStopped(contactResponse)) return false;
      const place = { state: recovery, reason: 'manual', place: body.step.place } as const;
      if (!recoverVehicle(runtime.readers, vehicle, model, place)) return false;
      body.recovered = true;
      return true;
    },
  });
}
