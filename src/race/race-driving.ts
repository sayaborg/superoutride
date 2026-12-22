import { SIM_DT } from './fixed-step.js';
import type { DrivingInput } from '../vehicle/driving-input.js';
import { placeVehicle, updateVehicle } from '../vehicle/physics/vehicle-physics.js';
import type { DriverSteering } from '../vehicle/physics/vehicle-calibration.js';
import { createBarrierContacts } from './barrier-contacts.js';
import { createBodyContacts, createContactFaces } from './body-contacts.js';
import { wayEnd, wayLateral, type WayOff } from './competitor-standing.js';
import { createContactLog, type PlayerContacts } from './contact-log.js';
import { beginContactResponse, contactResponseStopped, explosionSeed } from './contact-response.js';
import { LINE, type createCourseLaneField } from './course-lane-field.js';
import { createCrossingCars } from './crossing-cars.js';
import { createLaneDriving } from './lane-driving.js';
import { laneIntent } from './lane-following.js';
import { createRoadsideObjects } from './object-contacts.js';
import { createPlannedDriverWorkspace, drivingDomainBefore, PLANNED_DRIVER, plannedSpeed } from './planned-driver.js';
import { advancePresentVehicle, type createPresentVehicles, type PresentVehicle } from './present-vehicle.js';
import type { Competitor } from './race-field.js';
import type { RaceStatus } from './race-judgement.js';
import { recoverVehicle } from './recovery.js';
import type { createRouteRuntime } from './route-runtime.js';
import type { RunSetup } from './run-setup.js';
import { countSafetyNet, createSafetyNet, placeSafetyNet } from './safety-net.js';
import { takeLine } from './taking-line.js';
import { createVehiclePlacement } from './vehicle-placement.js';

/**
 * What moves the vehicles: the contacts between them, course limits, standing objects and crossing cars, their drivers'
 * lane decisions, the player's hand-over to its run driver, recovery and the safety net. It alone moves a vehicle, one
 * running as a point or along a road not taken too, and holds the road loaded about them; it changes no standing.
 */
export function createRaceDriving(options: {
  readonly setup: RunSetup;
  readonly runtime: ReturnType<typeof createRouteRuntime>;
  readonly laneField: ReturnType<typeof createCourseLaneField>;
  /** A circuit's lap length; null on other courses. */
  readonly lapLength: number | null;
  readonly road: ReturnType<typeof createPresentVehicles>;
  /** The steering rule the player drives by while its own input reaches its vehicle. */
  readonly playerSteering: DriverSteering;
  readonly progressSeconds: number | undefined;
}) {
  const { setup, runtime, laneField, lapLength, road, playerSteering, progressSeconds } = options;
  const playerEntry = setup.entries[0]!;
  const playerId = playerEntry.id;
  const playerModel = setup.mechanicsOf(playerEntry.vehicle).model;
  // Body contacts push present vehicles apart, by one face rule for every pair (fixed objects included); the run's
  // driving definition holds the spring-damper.
  const contactFaces = createContactFaces(runtime.readers.coordinates, setup.bodyContact);
  // The player's contacts of each step, published at its end.
  const contactStarts = new Set<string>();
  const contactLog = createContactLog(playerId, (id) => contactStarts.add(id));
  let playerContacts: PlayerContacts = contactLog.publish();
  const bodyContacts = createBodyContacts(contactFaces, SIM_DT, contactLog);
  // Course limits push every present vehicle back with the same spring-damper.
  const barrierContacts = createBarrierContacts(
    runtime.readers.coordinates,
    runtime.route,
    setup.bodyContact,
    contactFaces,
    SIM_DT,
    contactLog,
  );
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
    lapLength,
    sightAhead: PLANNED_DRIVER.lookahead,
  });
  // One step along its way at its speed: the arc length moved in the Section's plan.
  const goOn = (c: Competitor, way: WayOff) => {
    const { body } = c;
    const end = wayEnd(way);
    let { s } = body.vehicle.course;
    body.previous.s = s;
    body.previous.l = body.vehicle.course.l;
    body.recovered = false;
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
  // One step of a rival as a point (the field's `settle`).
  const runPoint = (c: Competitor) => {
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
      runtime.route,
      null,
      driving.offset !== null,
      driving.workspace,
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
  const revving: DrivingInput = Object.freeze({ steering: 0, throttle: true, brake: false });
  // READY holds every vehicle in its update; race time and rival driving start at GO, where free updates restore
  // the fixed clutch capacity. Every driver waits through READY at full throttle and leaves at full throttle on GO
  // (K, 2026-11-12): the rivals, and the player's vehicle when no input of the player's reaches it (null).
  const hold = (body: PresentVehicle, input: DrivingInput, steering: DriverSteering) => {
    body.step.input = input;
    body.step.steering = steering;
    updateVehicle(runtime.readers, body.vehicle, body.model, input, steering, true);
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
    if (!countSafetyNet(driving.net, vehicle, step, progressSeconds)) return;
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
  // The player's driving after its finish: its vehicle's run driver on the racing line, taken from where the vehicle is
  // at the end of the step it finished in, planning a stop its runout distance past that station, within any Route
  // terminal.
  const takeoverDriver = setup.driverOf(playerEntry.vehicle);
  const takeoverWorkspace = createPlannedDriverWorkspace();
  const playerWidth = playerModel.compiledVehicle.footprint;
  const takeoverIntent = laneIntent(playerWidth, LINE, 0);
  const takeoverDomain = { start: 0, end: 0, terminal: null as number | null };
  let stopS = Infinity;
  const takeOver = (player: Competitor) => {
    const { s, l } = player.actor.vehicle.course;
    const offset = takeLine(laneField, takeoverIntent, s, l);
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
  const playerIntent = laneIntent(playerWidth, LINE, 0);
  const playerWorkspace = createPlannedDriverWorkspace();
  const handOver = (player: Competitor, driven: boolean) => {
    if (!driven) {
      player.body.driving = null;
      return;
    }
    if (player.body.driving) return;
    const { s, l } = player.actor.vehicle.course;
    const offset = takeLine(laneField, playerIntent, s, l);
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
  const playerSteeringOf = (input: DrivingInput | null, status: RaceStatus) =>
    input !== null && (status === 'RUNNING' || status === 'GAME_OVER') ? playerSteering : takeoverDriver.steering;
  const playerInputOf = (player: Competitor, input: DrivingInput | null, status: RaceStatus): DrivingInput => {
    if (status === 'RUNNING') return input ?? laneDriving.drive(player.body);
    if (status === 'GAME_OVER') return { ...(input ?? laneDriving.drive(player.body)), throttle: false };
    return laneDriving.drive(player.body, drivingDomainBefore(runtime.route, stopS, takeoverDomain));
  };
  return Object.freeze({
    placement,
    laneDriving,
    stepObservation,
    /** The movable objects knocked so far, flying or landed, in the order they were knocked. */
    knocked: roadsideObjects.knocked,
    crossings: crossingCars.observe,
    /** The last step's contacts of the player's vehicle. */
    get playerContacts() {
      return playerContacts;
    },
    /** Opens a step: the last one's recovery and pushes are over. */
    begin() {
      stepObservation.recovered = false;
      pushedIds.length = 0;
    },
    /** Closes a step: its contacts of the player's vehicle are published. */
    end() {
      playerContacts = contactLog.publish();
    },
    /** A standing start's READY step: every competitor is held. */
    hold([player, ...rivals]: readonly Competitor[], input: DrivingInput | null) {
      hold(player!.body, input ?? revving, playerSteering);
      for (const { body, present } of rivals) if (present) hold(body, revving, body.driving!.driver.steering);
    },
    /** The player has finished: from its next step its run driver drives it to a stop. */
    takeOver,
    /**
     * Moves everyone one step: the player by `input`, held in READY, each rival and the `traffic` by its driver, and the
     * loaded road with them. A running step also paces the rivals by their lead over the player, the progress the
     * standing ranks by; after the run ends they hold their pace.
     */
    step(
      competitors: readonly Competitor[],
      traffic: readonly PresentVehicle[],
      input: DrivingInput | null,
      status: RaceStatus,
    ) {
      const player = competitors[0]!,
        rivals = competitors.slice(1);
      if (status !== 'READY' && status !== 'GOAL') handOver(player, input === null);
      // Drivers see the present vehicles as they stand at the step's start.
      laneDriving.observe();
      const held = status === 'READY';
      const playerInput = held ? null : playerInputOf(player, input, status);
      let minS = Infinity,
        maxS = -Infinity;
      for (const { body, present } of competitors) {
        if (!present) continue;
        minS = Math.min(minS, body.vehicle.course.s);
        maxS = Math.max(maxS, body.vehicle.course.s);
      }
      runtime.refresh(minS, maxS);
      // Contact forces come from the state at the step's start and hold through it.
      contactFaces.beginStep();
      bodyContacts(road.vehicles);
      barrierContacts(road.vehicles, (body) => {
        if (!pushedIds.includes(body.id)) pushedIds.push(body.id);
      });
      roadsideObjects.contacts(road.vehicles);
      crossingCars.contacts(road.vehicles);
      for (const body of road.vehicles)
        if (contactStarts.has(body.id))
          beginContactResponse(body.actor.contactResponse, body.vehicle, (sequence) =>
            explosionSeed(setup.seed, body.id, sequence),
          );
      contactStarts.clear();
      if (playerInput === null) hold(player.body, input ?? revving, playerSteering);
      else move(player.body, playerInput, playerSteeringOf(input, status));
      for (const c of rivals) {
        if (!c.present) continue;
        const { body, pacing } = c;
        if (pacing && status === 'RUNNING') {
          pacing.pace.update(c.progress.s - player.progress.s);
          pacing.set(pacing.pace.utilization);
        }
        // An approaching rival is where its rule placed it (the field's `approach`).
        if (c.standing.kind === 'onWay') goOn(c, c.standing.way);
        else if (c.standing.kind === 'driving')
          if (c.standing.point) runPoint(c);
          else move(body, laneDriving.drive(body));
      }
      // Traffic drives as rivals do.
      for (const body of traffic) move(body, laneDriving.drive(body));
      // Only a running step counts: READY holds the field, and after the run ends nothing counts.
      for (const body of road.vehicles) safetyNet(body, status === 'RUNNING');
      roadsideObjects.advance();
      crossingCars.advance();
      for (const { body, present } of competitors) {
        if (!present) continue;
        minS = Math.min(minS, body.vehicle.course.s);
        maxS = Math.max(maxS, body.vehicle.course.s);
      }
      runtime.refresh(minS, maxS);
      if (!held) stepObservation.recovered = player.body.recovered;
    },
    /** The ordinary recovery of the player toward its lane, asked by hand; false when it has no place to go. */
    recoverPlayer({ body }: Competitor): boolean {
      const { vehicle, model, recovery, contactResponse } = body.actor;
      if (contactResponseStopped(contactResponse)) return false;
      const place = { state: recovery, reason: 'manual', place: body.step.place } as const;
      if (!recoverVehicle(runtime.readers, vehicle, model, place)) return false;
      body.recovered = true;
      return true;
    },
  });
}
