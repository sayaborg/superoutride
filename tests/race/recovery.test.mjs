import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { standsOnGrid } from '../../src/content/series-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { racingLineDocument, racingLineStations } from '../../src/content/racing-line.js';
import { prepareRun } from '../../src/race/run-preparation.js';
import { createCourseRace } from '../../src/race/course-race.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { sectionPosition } from '../../src/course/course-route.js';
import { createPlanCoordinateSample } from '../../src/course/geometry/plan-coordinate.js';
import { courseBoundaryAt } from '../../src/course/course-boundaries.js';
import { placeVehicle, publishVehicleRenderY } from '../../src/vehicle/physics/vehicle-physics.js';
import { VEHICLE_GRAVITY } from '../../src/vehicle/physics/vehicle-state.js';
import { RECOVERY_POLICY, createRecoveryState } from '../../src/race/recovery.js';
import { createVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { createBodyContacts, createContactFaces } from '../../src/race/body-contacts.js';
import { createContactLog } from '../../src/race/contact-log.js';
import { createContactResponse } from '../../src/race/contact-response.js';
import { advancePresentVehicle, createPresentVehicle } from '../../src/race/present-vehicle.js';
import { driverSteering } from '../../src/vehicle/steering-rule.js';
import { SIM_DT, STEPS_PER_SECOND } from '../../src/race/fixed-step.js';
import { READY_SECONDS } from '../../src/course/run-rules.js';
import { PLANNED_DRIVER } from '../../src/race/planned-driver.js';
import { drivenLateral, laneLineOf, takeLine } from '../../src/race/vehicle-driving.js';
import { fieldPlan } from './field-class.mjs';
import { RING_LANE as LANE, RING_RUNOFF as RUNOFF, ringDocument, withCourses } from '../course/ring-course.mjs';
import { brokenPieces } from '../../src/image/broken-pieces.js';
import { readCourseImage } from '../../src/image/sprite.js';
import { stepUntil, throughReady } from './run-steps.mjs';

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const sounds = await loadEngineSounds(content);
const definitions = await loadVehicleDefinitions(content, sounds);
const catalog = { vehicles: definitions.vehicles, driving: definitions.driving, materials };
const TESTAROSSA = definitions.vehicles.find((v) => v.compiledVehicle.id === 'TESTAROSSA');
const idle = { steering: 0, throttle: false, brake: false };
const throttle = { ...idle, throttle: true };
const braked = { ...idle, brake: true };

/**
 * Sector 2's hole in its right runoff, lanes keeping their material: none from 1 m to 7 m right of its right lane, from
 * 100 m to 104 m into its straight, opening from 4 m right of the lane 4 m before and closing 4 m after, since the
 * material's edges are continuous.
 */
const HOLE = { open: 96, from: 100, to: 104, close: 108, near: 1, far: 7, middle: 4 };
/** A movable object's picture, an original's picture under another name. */
const MOVABLE = 'movable-fixture';

/**
 * The ring with Sector 2's hole in its right runoff, and Sector 3 DIRT on its left half and SAND on its right. `objects`
 * stand in Sector 2's straight, each a body at `offset` metres into it and native lateral `l`, one part 1.5 m wide,
 * movable (`true`, the number of its pieces, or `{ near }` its start by itself) or fixed; `crossings` cross it.
 */
const ring = (objects = [], rightRunoff = [RUNOFF, RUNOFF, RUNOFF], crossings = []) =>
  ringDocument((document) => {
    const [, second, third] = document.sections;
    document.sections.forEach((section, k) => (section.strips[0].right.offset = rightRunoff[k]));
    second.boundaries = ['left', 'right'].map((side) => ({
      id: `hole-${side}`,
      knots: [
        [HOLE.open, HOLE.middle],
        [HOLE.from, side === 'left' ? HOLE.near : HOLE.far],
        [HOLE.to, side === 'left' ? HOLE.near : HOLE.far],
        [HOLE.close, HOLE.middle],
      ].map(([offset, lateral]) => ({
        at: { joint: 's1', offset },
        lateral: { lane: 'b', side: 'right', offset: lateral },
      })),
    }));
    const [ground] = second.strips;
    const [open, close] = [HOLE.open, HOLE.close].map((offset) => ({ joint: 's1', offset }));
    second.strips = [
      { ...ground, end: open },
      { ...ground, start: open, end: close, right: { boundary: 'hole-left', offset: 0 } },
      { ...ground, start: open, end: close, left: { boundary: 'hole-right', offset: 0 } },
      { ...ground, start: close },
    ];
    const [half] = third.strips;
    third.strips = [
      { ...half, right: { lane: 'a', side: 'right', offset: 0 }, material: 'DIRT' },
      { ...half, left: { lane: 'b', side: 'left', offset: 0 }, material: 'SAND' },
    ];
    second.sprites = objects.map(({ offset, l, movable }) => ({
      kind: 'sprite',
      image: MOVABLE,
      palette: 'p054',
      at: { joint: 's1', offset },
      lateral: l,
      groundOffset: 0,
      body: [{ across: 0, width: 1.5, movable: movable ? { launchDegrees: 30, near: movable.near ?? null } : null }],
    }));
    second.crossings = crossings.map(({ offset, lateral, to, near }) => ({
      vehicle: 'CHEVROLET_NOVA_1975',
      palette: 'red',
      at: { joint: 's1', offset },
      lateral,
      to,
      near,
    }));
  });

/**
 * A road with ends: the ring's first Section alone, a linear course, so its end is the Route's terminal; its finish
 * 30 m into its arc, the grid where the ring's is.
 */
const line = () =>
  ringDocument((document) => {
    const [section] = document.sections;
    Object.assign(document, { kind: 'LINEAR', maxLaps: 1, sections: [section] });
    section.gates[1] = { kind: 'finish', id: 'LINE-FINISH', at: { joint: 'c0', offset: 30 } };
    section.exit = null;
  });

const fixtures = { ring: ring(), line: line() };
// A movable object's picture casts a shadow, as every standing picture does: an original's picture renamed.
const pictureEntry = content.manifest.files.find((file) => file.kind === 'image' && file.id === 'outrun-015');
const picture = JSON.parse(new TextDecoder().decode(await content.bytes('image', pictureEntry.id)));
const movableImage = new TextEncoder().encode(JSON.stringify({ ...picture, name: MOVABLE }));
const delivered = withCourses(
  {
    ...content,
    manifest: { ...content.manifest, files: [...content.manifest.files, { ...pictureEntry, id: MOVABLE }] },
    bytes: async (kind, id) => (kind === 'image' && id === MOVABLE ? movableImage : content.bytes(kind, id)),
  },
  fixtures,
);
/** The ring with `objects` standing in Sector 2's straight, delivered as a fixture of its own. */
async function ringWith(objects, rightRunoff, crossings) {
  const id = `ring-${Object.keys(fixtures).length}`;
  fixtures[id] = ring(objects, rightRunoff, crossings);
  return loadDeliveredCourse(delivered, id, materials);
}
const course = await loadDeliveredCourse(delivered, 'ring', materials);
const lineCourse = await loadDeliveredCourse(delivered, 'line', materials);

/** Prepare `entry`'s run on a fixture, whose racing line is its centre line, since nothing measures one. */
function prepare(course, entry, options) {
  const line = racingLineDocument(course, '0'.repeat(64), {
    laterals: new Map(
      course.sections.map((section) => [
        section.id,
        racingLineStations(section).map((s) => courseBoundaryAt(section.lanes.center.center, s)),
      ]),
    ),
    lengthWeight: 0,
    vehicles: [],
  });
  const lineEntry = { ...pictureEntry, kind: 'racing-line', id: course.id };
  const content = {
    ...delivered,
    manifest: { ...delivered.manifest, files: [...delivered.manifest.files, lineEntry] },
    json: (kind, id) => (kind === 'racing-line' ? line : delivered.json(kind, id)),
  };
  return prepareRun(content, catalog, fieldPlan(course, catalog.vehicles, entry.compiledVehicle.id, options));
}

/** A run on the ring (or `on`) in a class of its own (`fieldPlan`) with `rivals` rivals, through READY to GO unless `held`. */
async function run({ held = false, rivals = 0, entry = TESTAROSSA, ready = idle, on = course, progressSeconds } = {}) {
  const course = on;
  const scene = createCourseScene(course.sections[0], course.gates, definitions.vehicles);
  const prepared = await prepare(course, entry, { rivals });
  const race = createCourseRace({ setup: prepared.resolve(0), runtime: scene.runtime, progressSeconds });
  race.start();
  if (!held) throughReady(race, ready);
  return { race, scene, actor: race.player.actor };
}

/** Route station `offset` metres into Sector 2's straight. */
const sector2 = (scene, offset) =>
  scene.runtime.route.occurrences.find((o) => o.section.id === 'sector-2').start + offset;

/** Native lateral of a lane's centre and edges at the start of Sector 2 (lanes keep their widths throughout). */
const lane = (name) => ({ a: -LANE / 2, b: LANE / 2 })[name];

/**
 * Stand the present vehicle `body` at rest at route (s, l), yawed `yawOffset` from the road and pitched `pitch`, its
 * centre of gravity `drop` metres below its ride height, with speed `speed` along the road and `sideways` to its right, however it is yawed.
 */
function place(scene, body, s, l, { yawOffset = 0, pitch = 0, drop = 0, speed = 0, sideways = 0 } = {}) {
  const { vehicle, model } = body;
  placeVehicle(scene.world, vehicle, model, { s, l, turn: yawOffset, speed: 0 });
  // The ring is flat at height 0.
  const along = vehicle.yaw - yawOffset;
  vehicle.y -= drop;
  vehicle.pitch += pitch;
  vehicle.velocityX = Math.sin(along) * speed + Math.cos(along) * sideways;
  vehicle.velocityZ = Math.cos(along) * speed - Math.sin(along) * sideways;
  vehicle.frontWheelOmega = speed / model.compiledVehicle.frontStation.rollingRadius;
  vehicle.rearWheelOmega = speed / model.compiledVehicle.rearStation.rollingRadius;
  publishVehicleRenderY(vehicle, model);
  // Placed, it swept nothing to get there.
  body.previous.s = vehicle.course.s;
  body.previous.l = vehicle.course.l;
}

/** `rival` keeps lane a from route station `s` on, in its centre there. */
function keepLaneA(race, { body: { driving } }, s) {
  const line = laneLineOf(race.laneField, driving.driver, 0, s);
  takeLine(driving, line, s, line.at(s));
}

const speedOf = (vehicle) => Math.hypot(vehicle.longitudinalSpeed, vehicle.lateralSpeed);

/** The lane centres of the ring's two lanes, route laterals at route station `s` (lateral origin included). */
function laneCentres(scene, s) {
  const occurrence = scene.runtime.route.at(s);
  const at = sectionPosition(occurrence, s, 0).s;
  return occurrence.section.lanes.elements
    .filter((element) => element.kind === 'lane')
    .map(({ lane }) => courseBoundaryAt(lane.center, at) - occurrence.lateralOrigin);
}

/**
 * Advance under `input` until a step recovers the player, at most `limit` steps: the steps taken, for each step that
 * did not recover whether it counts as stuck (drive reaching the wheels below the stuck speed), and the step's reason.
 */
function untilRecovered(race, actor, input, limit) {
  const counted = [];
  for (let step = 1; step <= limit; step++) {
    if (race.advance(input).recovered) return { step, counted, reason: actor.recovery.lastReason };
    const { vehicle } = actor;
    counted.push(vehicle.control.driveTorque > 0 && speedOf(vehicle) < RECOVERY_POLICY.stuckSpeed);
  }
  return { step: null, counted, reason: null };
}

/** Assert the recovery of a stuck vehicle: on the 44th consecutive step of drive below the stuck speed. */
function assertStuck({ step, counted, reason }) {
  assert.equal(reason, 'stuck');
  const run = counted.length - counted.lastIndexOf(false) - 1;
  assert.equal(run, RECOVERY_POLICY.holdSteps - 1, `recovered at step ${step} after ${run} counted steps`);
}

/** Assert the one recovery method: at rest, on the centre of the lane nearest where it was. */
function assertRecoveredAtRest(scene, actor, fromL) {
  const { vehicle } = actor;
  assert.equal(vehicle.speed, 0);
  assert.equal(vehicle.frontWheelOmega, 0);
  assert.equal(vehicle.rearWheelOmega, 0);
  const centres = laneCentres(scene, vehicle.course.s);
  const nearest = centres.reduce((a, b) => (Math.abs(b - fromL) < Math.abs(a - fromL) ? b : a));
  assert.ok(Math.abs(vehicle.course.l - nearest) < 1e-6, `${vehicle.course.l} for ${fromL}`);
}

test('a vehicle over material-free ground falls, and recovers once its CG is 3 m below the ground', async () => {
  const { race, scene, actor } = await run();
  const s = sector2(scene, (HOLE.from + HOLE.to) / 2);
  const l = lane('b') + LANE / 2 + HOLE.middle;
  place(scene, race.player.body, s, l);
  // The ring is flat at height 0: the centre of gravity's depth below the ground is -y.
  const depths = [];
  let reason = null;
  for (let i = 0; i < 120 && reason === null; i++)
    if (race.advance(idle).recovered) reason = actor.recovery.lastReason;
    else depths.push(-actor.vehicle.y);
  assert.equal(reason, 'fallen');
  // It fell through the ground and on, unrecovered while 3 m or less below it, and recovered in the step past it.
  assert.ok(depths.some((d) => d > 0 && d < 1));
  assert.ok(depths.every((d) => d <= RECOVERY_POLICY.fallDepth));
  assert.ok(depths.at(-1) > RECOVERY_POLICY.fallDepth - 0.2, `${depths.at(-1)}`);
  assertRecoveredAtRest(scene, actor, l);
  assert.ok(actor.vehicle.course.s < sector2(scene, HOLE.open));
});

test('a supported, upright vehicle over 3 m below the ground recovers, and one under 3 m does not', async () => {
  for (const [drop, recovers] of [
    [RECOVERY_POLICY.fallDepth + 0.6, true],
    [RECOVERY_POLICY.fallDepth - 0.6, false],
  ]) {
    const { race, scene, actor } = await run();
    const s = sector2(scene, 150);
    const { desiredCgHeight } = actor.model.compiledVehicle;
    // Its suspension reaches up to the ground: it is supported there.
    place(scene, race.player.body, s, lane('a'), { drop: drop + desiredCgHeight });
    const recovered = race.advance(idle).recovered;
    assert.equal(recovered, recovers, `${drop} m below`);
    if (recovers) {
      assert.equal(actor.recovery.lastReason, 'fallen');
      assertRecoveredAtRest(scene, actor, lane('a'));
    }
  }
});

test('a vehicle landed inverted below the ground recovers as overturned, before it counts as fallen', async () => {
  const { race, scene, actor } = await run();
  const s = sector2(scene, 150);
  place(scene, race.player.body, s, lane('a'), { pitch: Math.PI, drop: RECOVERY_POLICY.fallDepth + 2 });
  assert.equal(race.advance(idle).recovered, true);
  assert.equal(actor.recovery.lastReason, 'overturned');
  assertRecoveredAtRest(scene, actor, lane('a'));
});

test('a vehicle held while drive reaches its wheels recovers on the 44th counted step, whatever holds it', async () => {
  // Nose first against the left course limit and the right one.
  const holds = [
    { name: 'left course limit', offset: 150, l: lane('a') - LANE / 2 - RUNOFF, yawOffset: -Math.PI / 2 },
    { name: 'right course limit', offset: 50, l: lane('b') + LANE / 2 + RUNOFF, yawOffset: Math.PI / 2 },
  ];
  for (const hold of holds) {
    const { race, scene, actor } = await run();
    const { frontAxle } = actor.model.compiledVehicle;
    // Its front axle a little short of the line.
    const reach = frontAxle + 0.3;
    const s = sector2(scene, hold.offset);
    const l = hold.l - Math.sign(hold.yawOffset) * reach;
    place(scene, race.player.body, s, l, { yawOffset: hold.yawOffset });
    const result = untilRecovered(race, actor, throttle, 600);
    assertStuck(result);
    assertRecoveredAtRest(scene, actor, l);
  }
});

test('two vehicles pushing head on both recover', async () => {
  const { scene } = await run();
  // Two present vehicles alone, nose to nose, both with the throttle open, through the race's own contacts and step.
  const prepared = await prepare(course, TESTAROSSA);
  const setup = prepared.resolve(0);
  const { vehicle: entry } = setup.entries[0];
  const { model } = setup.mechanicsOf(entry);
  const steering = driverSteering(entry.drivingDefinition.compiledDriving.defaultSteering, model);
  const faces = createContactFaces(scene.runtime.readers.coordinates, setup.bodyContact);
  const contacts = createBodyContacts(faces, SIM_DT, createContactLog('A'));
  const s = sector2(scene, 150);
  scene.runtime.refresh(s - 50, s + 50);
  const bodies = ['A', 'B'].map((id) => {
    const vehicle = createVehicle(model, scene.runtime.readers, { s, l: lane('a'), initialSpeed: 0 });
    const actor = {
      vehicle,
      model,
      recovery: createRecoveryState(vehicle),
      contactResponse: createContactResponse(undefined),
    };
    return createPresentVehicle(id, actor, null, steering, (_, at) => ({ s: at, l: lane('a') }));
  });
  place(scene, bodies[0], s, lane('a'), { yawOffset: Math.PI });
  place(scene, bodies[1], s - model.compiledVehicle.footprint + 0.2, lane('a'));
  const reasons = [null, null];
  for (let i = 0; i < 300 && reasons.includes(null); i++) {
    faces.beginStep();
    contacts(bodies);
    for (const [k, body] of bodies.entries()) {
      advancePresentVehicle(scene.runtime.readers, body, throttle, body.step.steering);
      if (body.recovered) reasons[k] ??= body.actor.recovery.lastReason;
    }
  }
  assert.deepEqual(reasons, ['stuck', 'stuck']);
});

test('a vehicle at rest without throttle, braked, or sliding fast enough does not recover', async () => {
  // Let go at rest, and braked.
  for (const [input, l, yawOffset] of [
    [idle, lane('a'), 0],
    [braked, lane('a'), 0],
  ]) {
    const { race, scene, actor } = await run();
    place(scene, race.player.body, sector2(scene, 150), l, { yawOffset });
    const result = untilRecovered(race, actor, input, 300);
    assert.equal(result.step, null, `${JSON.stringify(input)} recovered: ${result.reason}`);
  }
  // Spinning across the road at speed with the throttle open, it slides on and drives away.
  const { race, scene, actor } = await run();
  place(scene, race.player.body, sector2(scene, 120), lane('a'), { yawOffset: 1.2, speed: 6, sideways: 4 });
  const { velocityX, velocityZ, course } = actor.vehicle;
  const { heading } = scene.world.coordinates.toWorld(course.s, course.l, createPlanCoordinateSample());
  const along = velocityX * Math.sin(heading) + velocityZ * Math.cos(heading),
    right = velocityX * Math.cos(heading) - velocityZ * Math.sin(heading);
  assert.ok(Math.abs(along - 6) < 1e-9 && Math.abs(right - 4) < 1e-9, `${along} m/s along the road, ${right} across`);
  actor.vehicle.yawRate = 2.5;
  const result = untilRecovered(race, actor, { ...throttle, steering: 1 }, 300);
  assert.equal(result.step, null, `spinning recovered: ${result.reason}`);
});

test('an engine rising from idle, or too little throttle to rise, delivers no drive and counts no step', async (t) => {
  const NSR500 = definitions.vehicles.find((v) => v.compiledVehicle.id === 'NSR500_1984');
  // Sector 3 follows Sector 2's end; the Route loads it once a station there is resident.
  const sector3 = (scene, offset) => {
    const end = scene.runtime.route.occurrences.find((o) => o.section.id === 'sector-2').end;
    scene.runtime.refresh(end, end + offset);
    return scene.runtime.route.occurrences.find((o) => o.section.id === 'sector-3').start + offset;
  };
  for (const [material, l] of [
    ['DIRT', lane('a')],
    ['SAND', lane('b')],
  ]) {
    const { race, scene, actor } = await run({ entry: NSR500 });
    place(scene, race.player.body, sector3(scene, 100), l);
    let rising = 0;
    const steps = stepUntil(
      () => speedOf(actor.vehicle) >= RECOVERY_POLICY.stuckSpeed,
      () => {
        race.advance(throttle);
        const drives = actor.vehicle.control.driveTorque > 0;
        if (!drives) rising++;
        // A step without drive is never counted.
        assert.ok(drives || actor.recovery.stuckSteps === 0, `${material}: a step counted without drive`);
        assert.equal(actor.recovery.recoveries, 0, `${material}: recovered`);
      },
      60 * 60,
      `NSR500 on ${material} at ${RECOVERY_POLICY.stuckSpeed} m/s`,
    );
    t.diagnostic(`NSR500 on ${material}: ${steps} steps to ${RECOVERY_POLICY.stuckSpeed} m/s, ${rising} rising`);
  }
  // At 0.2 the opening stays below the idle-holding opening: the engine idles and nothing reaches the wheels.
  const { race, scene, actor } = await run({ entry: NSR500 });
  place(scene, race.player.body, sector2(scene, 150), lane('a'));
  for (let i = 0; i < 300; i++) {
    race.advance({ ...idle, throttle: 0.2 });
    assert.equal(actor.recovery.stuckSteps, 0);
  }
  assert.equal(actor.recovery.recoveries, 0);
});

test('READY does not count throttle, and the slowest vehicle starts from the grid without recovering', async (t) => {
  let slowest = { id: null, steps: 0 };
  for (const entry of definitions.vehicles.filter(standsOnGrid))
    for (const ready of [idle, throttle]) {
      const { race, actor } = await run({ entry, ready });
      assert.equal(actor.recovery.stuckSteps, 0, `${entry.compiledVehicle.id}: READY counted`);
      // From GO with the throttle open, it moves faster than the stuck speed before 44 steps below it pass.
      const steps = stepUntil(
        () => speedOf(actor.vehicle) >= RECOVERY_POLICY.stuckSpeed || actor.recovery.recoveries > 0,
        () => race.advance(throttle),
        10 * 60,
        `${entry.compiledVehicle.id} at the stuck speed`,
      );
      assert.equal(actor.recovery.recoveries, 0, `${entry.compiledVehicle.id} recovered at the start`);
      if (steps > slowest.steps) slowest = { id: entry.compiledVehicle.id, steps };
    }
  t.diagnostic(`slowest start: ${slowest.id}, ${slowest.steps} steps of ${RECOVERY_POLICY.holdSteps}`);
});

test('a recovered driver drives on from the lane nearest where it was', async () => {
  // A racing line driver takes the line from that lane's centre; a lane driver takes that lane as its own.
  for (const keepsLane of [false, true]) {
    const { race, scene } = await run({ rivals: 1 });
    const rival = race.rivals[0];
    const { driving } = rival.body;
    const s = sector2(scene, 150);
    if (keepsLane) keepLaneA(race, rival, s);
    const fromL = lane('b') + 1;
    // The player stands 60 m behind, so the rival is in the live window and drives its vehicle.
    place(scene, race.player.body, s - 60, lane('a'));
    place(scene, rival.body, s, fromL, { drop: RECOVERY_POLICY.fallDepth + 1 });
    race.advance(idle);
    assert.equal(rival.actor.recovery.lastReason, 'fallen');
    assertRecoveredAtRest(scene, rival.actor, fromL);
    const recovered = rival.actor.vehicle.course;
    // Its driver drives on in the next step from where it was placed.
    race.advance(idle);
    const target = drivenLateral(driving, recovered.s);
    assert.ok(Math.abs(target - recovered.l) < 1e-6, `heads for ${target}, not the lane centre ${recovered.l}`);
    assert.equal(driving.line.lane?.(recovered.s) ?? null, keepsLane ? 1 : null);
  }
});

test('a driver whose vehicle stands 2 s asks for the player’s manual recovery', async () => {
  // Fixed objects across the road and the ground beside it leave the rival, keeping lane a, no way on: it waits before
  // them.
  const across = Array.from({ length: 19 }, (_, k) => ({ offset: 150, l: 1.45 * (k - 9), movable: false }));
  const { race, scene, actor } = await run({ rivals: 1, on: await ringWith(across) });
  const rival = race.rivals[0];
  const s = sector2(scene, 150);
  place(scene, race.player.body, s - 80, lane('b'));
  place(scene, rival.body, s - 20, lane('a'));
  keepLaneA(race, rival, s - 20);
  const counts = [];
  for (let step = 0; step < 900 && !rival.actor.recovery.recoveries; step++) {
    race.advance(braked);
    counts.push(rival.body.driving.net.standing);
  }
  assert.equal(rival.actor.recovery.lastReason, 'manual');
  // It asked on its 120th standing step (2 s), having stood each step before it, and its count starts again.
  const steps = Math.round(PLANNED_DRIVER.standingSeconds / SIM_DT);
  assert.equal(steps, 120);
  assert.deepEqual(counts.slice(-steps), [...Array.from({ length: steps - 1 }, (_, k) => k + 1), 0]);
  assertRecoveredAtRest(scene, rival.actor, lane('a'));
  // Standing at rest after its recovery, it does not ask again before another 2 s.
  for (let step = 1; step < steps; step++) race.advance(braked);
  assert.equal(rival.actor.recovery.recoveries, 1);
  // The player's own input is no driver's: it stands braked and nothing recovers it.
  assert.equal(race.player.body.driving, null);
  assert.equal(actor.recovery.recoveries, 0);
});

/**
 * Moves `body` along the road each step as `path(step)` gives it, a route station offset from Sector 2's start at a
 * speed along the road (moving it there, not driving it), for `steps` steps; the safety net counts after each.
 */
function driveAlong(race, scene, body, steps, path) {
  let behind = 0;
  for (let step = 0; step < steps && !body.actor.recovery.recoveries; step++) {
    const { offset, speed } = path(step);
    place(scene, body, sector2(scene, offset), lane('a'), { speed });
    race.advance(braked);
    behind = Math.max(behind, body.driving?.net.behind ?? 0);
  }
  return behind;
}

test('a driver whose vehicle goes on backwards asks for recovery once it has not got on for 1 s', async () => {
  // A second's count, so that the vehicle moving backwards, never standing, is caught by this count alone.
  const { race, scene } = await run({ rivals: 1, progressSeconds: 1 });
  const rival = race.rivals[0];
  const steps = Math.round(1 / SIM_DT);
  const behind = driveAlong(race, scene, rival.body, 10 * steps, (k) => ({ offset: 100 - 0.05 * k, speed: -3 }));
  assert.equal(rival.actor.recovery.recoveries, 1);
  assert.equal(rival.actor.recovery.lastReason, 'manual');
  // It asked on its 60th step behind the farthest station it reached, its first; then its counts start again.
  assert.equal(behind, steps - 1);
  assert.equal(rival.body.driving.net.behind, 0);
  assert.equal(rival.body.driving.net.farthest, rival.actor.vehicle.course.s);
});

test('a driver whose vehicle goes back and then on past where it had been asks for nothing', async () => {
  const { race, scene } = await run({ rivals: 1, progressSeconds: 1 });
  const rival = race.rivals[0];
  // 50 steps backwards, 2.5 m, then on at 0.5 m a step: it passes its farthest station in its 56th step.
  const back = (k) => ({ offset: 100 - 0.05 * k, speed: -3 });
  const on = (k) => ({ offset: 97.5 + 0.5 * (k - 50), speed: 30 });
  const behind = driveAlong(race, scene, rival.body, 300, (k) => (k < 50 ? back(k) : on(k)));
  assert.equal(rival.actor.recovery.recoveries, 0);
  assert.ok(behind < Math.round(1 / SIM_DT), `${behind} steps behind`);
});

test('the player driving its own vehicle backwards is no driver: nothing asks for its recovery', async () => {
  const { race, scene, actor } = await run({ progressSeconds: 1 });
  assert.equal(race.player.body.driving, null);
  driveAlong(race, scene, race.player.body, 10 * Math.round(1 / SIM_DT), (k) => ({
    offset: 100 - 0.05 * k,
    speed: -3,
  }));
  assert.equal(actor.recovery.recoveries, 0);
});

/** Where the objects of the driver tests stand: metres into Sector 2's straight. */
const OBJECT_AT = 120;

/**
 * A rival placed 20 m into Sector 2's straight at 25 m/s on its path, driving the racing line or keeping lane a: each
 * step until it comes within 10 m of `OBJECT_AT`, its speed, the lateral its path heads for there and how far it has come. Also that lateral
 * before the first step, as a native lateral (`native`).
 */
async function approach(on, keepsLane) {
  const { race, scene } = await run({ rivals: 1, on });
  const rival = race.rivals[0];
  const s = sector2(scene, 20),
    at = sector2(scene, OBJECT_AT);
  // The player stands behind it, so that all of its way lies in the live window.
  place(scene, race.player.body, s - 15, lane('b'));
  if (keepsLane) keepLaneA(race, rival, s);
  const native = drivenLateral(rival.body.driving, at) + scene.runtime.route.at(at).lateralOrigin;
  place(scene, rival.body, s, drivenLateral(rival.body.driving, s), { speed: 25 });
  const trace = [];
  stepUntil(
    () => rival.actor.vehicle.course.s >= at - 10,
    () => {
      race.advance(idle);
      const { speed, course } = rival.actor.vehicle;
      trace.push([speed, drivenLateral(rival.body.driving, at), course.s - s]);
    },
    600,
    'the rival 10 m before the object',
  );
  return { trace, native };
}

/** The speed of `approach`'s `trace` where it had come `way` metres, between its first step's and its last's. */
function speedAt(trace, way) {
  const k = trace.findIndex(([, , at]) => at >= way);
  assert.ok(k > 0 || trace[k]?.[2] === way, `${way} m is not on the way`);
  if (k === 0) return trace[0][0];
  const [[v0, , a], [v1, , b]] = [trace[k - 1], trace[k]];
  return v0 + ((v1 - v0) * (way - a)) / (b - a);
}

test('a driver does not see a movable object, and sees a fixed one', async () => {
  // A movable object on its way changes nothing a driver does before it, a racing line driver's or a lane driver's: it
  // neither slows nor moves aside. A fixed one there holds it back or moves it aside.
  for (const keepsLane of [false, true]) {
    const free = await approach(course, keepsLane);
    const object = (movable) => [{ offset: OBJECT_AT, l: free.native, movable }];
    const movable = await approach(await ringWith(object(true)), keepsLane);
    const fixed = await approach(await ringWith(object(false)), keepsLane);
    assert.ok(free.trace.length > 60, `${free.trace.length} steps`);
    assert.deepEqual(movable.trace, free.trace);
    assert.notDeepEqual(fixed.trace, free.trace);
  }
});

test("a movable object hit turns as one body and flies as its picture's pieces, their momenta summing to its, and they land face up", async () => {
  const { race, scene } = await run({ on: await ringWith([{ offset: OBJECT_AT, l: lane('a'), movable: true }]) });
  place(scene, race.player.body, sector2(scene, OBJECT_AT - 10), lane('a'), { speed: 20 });
  const { knocked } = race.observe();
  for (let step = 0; step < 600 && !knocked.length; step++) race.advance(idle);
  // The push that knocked it, which the vehicle took the opposite of: the momentum the object was given, along the road
  // and across it, and upward by its launch's elevation.
  const { x, z } = race.player.body.contactForce;
  const { heading } = scene.world.coordinates.toWorld(knocked[0].s, 0, createPlanCoordinateSample());
  const { mass, launchRadians } = scene.runtime.route.at(knocked[0].s).section.objects[0].movable;
  const given = [
    -(x * Math.sin(heading) + z * Math.cos(heading)),
    -(x * Math.cos(heading) - z * Math.sin(heading)),
    Math.hypot(x, z) * Math.tan(launchRadians),
  ].map((force) => (force * SIM_DT) / mass);
  const before = knocked.map(({ s, l, y }) => [s, l, y]);
  race.advance(idle);
  const moved = knocked.map(({ s, l, y }, k) => [s - before[k][0], l - before[k][1], y - before[k][2]]);
  const pieces = brokenPieces(readCourseImage(JSON.parse(new TextDecoder().decode(movableImage)))).map(
    ({ body }) => body,
  );
  assert.ok(pieces.length > 1, `${pieces.length} pieces`);
  assert.deepEqual(
    knocked.map((piece) => piece.piece),
    pieces.map((_, k) => k),
  );
  // The object turns as one body, every piece alike, and each moves at its velocity plus the turn's at its centre:
  // along the push by its centre's height over the object's. As the centres, each weighed by its share of the mass,
  // sum to 0, the pieces' momenta sum to the object's.
  const turn = knocked[0].turn;
  assert.ok(turn !== 0 && knocked.every((piece) => piece.turn === turn), `${knocked.map((piece) => piece.turn)}`);
  const mean = [0, 1, 2].map((axis) => pieces.reduce((total, piece, k) => total + piece.share * moved[k][axis], 0));
  // Before and after it broke: one step on, the pieces' mean velocity is the one it was given, gravity's pull aside, which
  // had it one step and half the next.
  const fallen = VEHICLE_GRAVITY * SIM_DT * 1.5;
  [given[0], given[1], given[2] - fallen].forEach((speed, axis) =>
    assert.ok(Math.abs(mean[axis] / SIM_DT - speed) < 1e-9, `axis ${axis}: ${mean[axis] / SIM_DT} m/s, not ${speed}`),
  );
  const high = pieces.reduce(
    (best, piece, k) => (Math.abs(piece.centreUp) > Math.abs(pieces[best].centreUp) ? k : best),
    0,
  );
  const rate = (moved[high][0] - mean[0]) / pieces[high].centreUp;
  assert.equal(Math.sign(rate), Math.sign(turn));
  for (const [k, piece] of pieces.entries())
    assert.ok(Math.abs(moved[k][0] - mean[0] - rate * piece.centreUp) < 1e-9, `piece ${k}`);
  for (let step = 0; step < 600 && knocked.some((piece) => piece.state === 'airborne'); step++) race.advance(idle);
  assert.ok(knocked.every((piece) => piece.state === 'landed'));
  // Landed, each lies face up.
  assert.ok(knocked.every((piece) => piece.turn === Math.PI / 2));
});

test('a movable object started by a vehicle coming near moves level at its speeds, and stands again on the next lap', async () => {
  const near = { meters: 30, along: 0, across: 4, up: 0 };
  const { race, scene } = await run({ on: await ringWith([{ offset: OBJECT_AT, l: lane('b'), movable: { near } }]) });
  const body = race.player.body;
  place(scene, body, sector2(scene, OBJECT_AT - 60), lane('a'), { speed: 20 });
  const { knocked } = race.observe();
  for (let step = 0; step < 600 && !knocked.length; step++) race.advance(idle);
  // It sets off as the vehicle comes 30 m before it, whole, from its place on the road.
  assert.equal(knocked.length, 1);
  const [point] = knocked;
  const gap = sector2(scene, OBJECT_AT) - body.vehicle.course.s;
  assert.ok(gap <= near.meters && gap > near.meters - 1, `started ${gap} m before it`);
  assert.deepEqual([point.piece, point.state], [0, 'airborne']);
  const from = { s: point.s, l: point.l, y: point.y };
  for (let step = 0; step < 120; step++) race.advance(idle);
  // Started level, it keeps its height over the road and goes on across at its speed, never landing, the vehicle
  // passing it untouched.
  assert.equal(point.state, 'airborne');
  assert.ok(Math.abs(point.s - from.s) < 1e-9 && Math.abs(point.y - from.y) < 1e-9);
  assert.ok(Math.abs(point.l - from.l - near.across * 2) < 0.1, `moved ${point.l - from.l} m across in 2 s`);
  // Once its Section has left the resident window it is gone, and the next lap meets it standing.
  // The vehicle is set on 200 m at a time, the resident Route following it.
  const first = sector2(scene, 0);
  for (let s = first + 200; s <= first + 1000; s += 200) {
    place(scene, body, s, lane('a'), { speed: 20 });
    for (let step = 0; step < 10; step++) race.advance(idle);
  }
  assert.equal(knocked.length, 0);
  const next = scene.runtime.route.occurrences.find((o) => o.section.id === 'sector-2' && o.start > first);
  place(scene, body, next.start + OBJECT_AT - 60, lane('a'), { speed: 20 });
  for (let step = 0; step < 600 && !knocked.length; step++) race.advance(idle);
  assert.equal(knocked.length, 1);
  assert.ok(knocked[0].s > next.start, 'started again in the next lap');
});

test('a walking point turns back at each end of its walk, mirrored while it walks back', async () => {
  const near = { meters: 30, along: 0, across: 4, up: 0, between: [-2, 1] };
  const { race, scene } = await run({ on: await ringWith([{ offset: OBJECT_AT, l: lane('b'), movable: { near } }]) });
  const body = race.player.body;
  place(scene, body, sector2(scene, OBJECT_AT - 60), lane('a'), { speed: 20 });
  const { knocked } = race.observe();
  for (let step = 0; step < 600 && !knocked.length; step++) race.advance(idle);
  const [point] = knocked;
  // Started in a step, it moved one step's worth in it.
  const from = point.l - near.across * SIM_DT;
  assert.equal(point.mirrored, false);
  // Right 1 m, back left 3 m to its far end, then right again: always within its walk, at its speed.
  const seen = { right: 0, left: 0, low: Infinity, high: -Infinity };
  let last = point.l,
    facing = point.mirrored;
  for (let step = 0; step < 180; step++) {
    race.advance(idle);
    const moved = point.l - last,
      turned = point.mirrored !== facing;
    last = point.l;
    facing = point.mirrored;
    seen[moved > 0 ? 'right' : 'left']++;
    // A whole step at its speed but where it turns back, its overshoot reflected.
    const whole = Math.abs(Math.abs(moved) - near.across * SIM_DT) < 1e-9;
    assert.ok(whole || Math.abs(moved) < near.across * SIM_DT, 'its speed holds');
    if (whole && !turned) assert.equal(point.mirrored, moved < 0, `mirrored while it walks back, step ${step}`);
    seen.low = Math.min(seen.low, point.l - from);
    seen.high = Math.max(seen.high, point.l - from);
  }
  assert.ok(seen.right > 0 && seen.left > 0);
  assert.ok(seen.low >= -2 - 1e-9 && seen.low < -1.9 && seen.high <= 1 + 1e-9 && seen.high > 0.9, JSON.stringify(seen));
});

test('a crossing car stands until a vehicle comes near, crosses at its speed and is gone past its end; it pushes as a vehicle', async () => {
  const near = { meters: 30, along: 0, across: 4, up: 0 };
  const crossing = { offset: OBJECT_AT, lateral: -RUNOFF, to: RUNOFF, near };
  const { race, scene } = await run({ on: await ringWith([], undefined, [crossing]) });
  const body = race.player.body;
  const origin = scene.runtime.route.at(sector2(scene, OBJECT_AT)).lateralOrigin;
  place(scene, body, sector2(scene, OBJECT_AT - 60), lane('b'), { speed: 15 });
  const { crossings } = race.observe();
  // It stands at its place until the vehicle comes 30 m before it.
  assert.equal(crossings.length, 1);
  const [car] = crossings;
  assert.ok(
    Math.abs(car.course.l - (-RUNOFF - origin)) < 1e-9 && Math.abs(car.course.s - sector2(scene, OBJECT_AT)) < 1e-9,
  );
  const standing = car.course.l;
  for (let step = 0; step < 600 && race.observe().crossings[0].course.l === standing; step++) race.advance(idle);
  const gap = sector2(scene, OBJECT_AT) - body.vehicle.course.s;
  assert.ok(gap <= near.meters + 1 && gap > near.meters - 2, `started ${gap} m before it`);
  // It drives across at its speed, facing right across the road.
  const from = race.observe().crossings[0].course.l;
  place(scene, body, sector2(scene, OBJECT_AT - 40), lane('b'));
  for (let step = 0; step < Math.round(1 / SIM_DT); step++) race.advance(idle);
  const after = race.observe().crossings[0];
  assert.ok(Math.abs(after.course.l - from - near.across) < 0.1, `moved ${after.course.l - from} m across in 1 s`);
  // A vehicle standing in its way is pushed as by a vehicle.
  place(scene, body, after.course.s, lane('b'));
  const stood = body.vehicle.course.l;
  let met = false;
  for (let step = 0; step < 120 && !met; step++) {
    assert.deepEqual(body.contactForce, { x: 0, y: 0, z: 0 });
    race.advance(idle);
    met = race.playerContacts.starts.some((start) => start.counterpart === 'vehicle');
  }
  assert.ok(met, 'the player met it as a vehicle');
  // The push is the way it crosses, to the road's right, and the vehicle goes that way.
  const { heading } = scene.world.coordinates.toWorld(after.course.s, stood, createPlanCoordinateSample());
  const across = body.contactForce.x * Math.cos(heading) - body.contactForce.z * Math.sin(heading);
  assert.ok(across > 0, `pushed ${across} N to the right`);
  const { velocityX, velocityZ } = body.vehicle;
  const speed = velocityX * Math.cos(heading) - velocityZ * Math.sin(heading);
  assert.ok(speed > 0, `goes ${speed} m/s to the right`);
  // Past its end it is gone.
  place(scene, body, sector2(scene, OBJECT_AT + 40), lane('a'));
  for (let step = 0; step < 300 && race.observe().crossings.length; step++) race.advance(idle);
  assert.equal(race.observe().crossings.length, 0);
});

test('before GO nothing touches and nothing moves; from GO what overlaps is met', async () => {
  const crossing = {
    offset: OBJECT_AT + 20,
    lateral: -RUNOFF,
    to: RUNOFF,
    near: { meters: 30, along: 0, across: 4, up: 0 },
  };
  const on = await ringWith([{ offset: OBJECT_AT, l: lane('b'), movable: true }], undefined, [crossing]);
  const { race, scene } = await run({ held: true, rivals: 1, on });
  const { body } = race.player;
  // The player stands in the object, within reach of the crossing car, and the rival over the player.
  place(scene, body, sector2(scene, OBJECT_AT), lane('b'));
  place(scene, race.rivals[0].body, sector2(scene, OBJECT_AT) - 0.5, lane('b'));
  const { knocked, crossings } = race.observe();
  const stands = crossings[0].course.l;
  stepUntil(
    () => race.countdown.remainingSeconds === 0,
    () => {
      race.advance(idle);
      assert.deepEqual(race.playerContacts.starts, []);
      assert.deepEqual(body.contactForce, { x: 0, y: 0, z: 0 });
      assert.deepEqual([knocked.length, race.observe().crossings[0].course.l], [0, stands]);
    },
    READY_SECONDS * STEPS_PER_SECOND,
    'the end of the countdown',
  );
  race.advance(idle);
  assert.ok(race.playerContacts.starts.length > 0 && knocked.length > 0, 'met at GO');
  assert.notEqual(race.observe().crossings[0].course.l, stands);
});

/** A run on the ring with `objects` and a racing line rival: the rival, and route laterals from native ones there. */
async function lineRival(objects) {
  const { race, scene } = await run({ rivals: 1, on: await ringWith(objects) });
  const rival = race.rivals[0];
  const origin = scene.runtime.route.at(sector2(scene, OBJECT_AT)).lateralOrigin;
  return { race, scene, rival, route: (native) => native - origin };
}

test("a racing line driver's path clears a fixed object on it once the object holds its plan, before it slows", async () => {
  const free = await approach(course, false);
  const fixed = await approach(await ringWith([{ offset: OBJECT_AT, l: free.native, movable: false }]), false);
  // Its way goes beside the object from the moment it sees it, so it slows nowhere on the way there: wherever it is, it
  // is as fast as its free run is there; and it passes the object by half the widths and more.
  // Compared over the way both came, its end included: either may have come a little farther than the other.
  const ways = [free, fixed].map(({ trace }) => trace.map(([, , way]) => way));
  const from = Math.max(...ways.map((way) => way[0])),
    to = Math.min(...ways.map((way) => way.at(-1)));
  assert.ok(to - from > 80, `${to - from} m in common`);
  const shared = [...ways[1].filter((way) => way >= from && way < to), to];
  const lost = shared.map((way) => speedAt(free.trace, way) - speedAt(fixed.trace, way));
  assert.ok(Math.max(...lost) < 0.1, `${Math.max(...lost)} m/s slower than free`);
  const passed = fixed.trace.at(-1)[1] - free.trace.at(-1)[1];
  const half = (TESTAROSSA.compiledVehicle.footprint + 1.5) / 2;
  assert.ok(Math.abs(passed) > half, `passes ${passed} m beside it`);
});

test('a driver off the road takes a path around fixed objects back to the racing line', async () => {
  // At rest in the left runoff, 7.5 m left of the line; between it and the road a fence of objects, 1 m outside lane
  // a's edge from 10 m to 55 m ahead of it.
  const fenceL = -LANE - 1;
  const fence = Array.from({ length: 31 }, (_, k) => ({ offset: 30 + 1.5 * k, l: fenceL, movable: false }));
  const { race, scene, rival, route } = await lineRival(fence);
  place(scene, rival.body, sector2(scene, 20), route(-LANE / 2 - 7.5));
  const [from, to] = [sector2(scene, 30), sector2(scene, 75)];
  let nearest = Infinity;
  for (let step = 0; step < 15 * 60; step++) {
    race.advance(idle);
    const { course } = rival.actor.vehicle;
    if (course.s > from - 1 && course.s < to + 1) nearest = Math.min(nearest, Math.abs(course.l - route(fenceL)));
  }
  const half = (TESTAROSSA.compiledVehicle.footprint + 1.5) / 2;
  assert.ok(Number.isFinite(nearest), 'it drove beside the fence');
  assert.ok(nearest > half, `${nearest} m from the fence`);
  assert.equal(rival.actor.recovery.recoveries, 0);
  // Back on the line.
  const { l } = rival.actor.vehicle.course;
  assert.ok(Math.abs(l - route(-LANE / 2)) < 0.5, `at ${l}, the line at ${route(-LANE / 2)}`);
});

/** Fixed objects side by side, 1.5 m apart, across native laterals [from, to] at `offset` into Sector 2's straight. */
const row = (offset, from, to) =>
  Array.from({ length: Math.round((to - from) / 1.5) + 1 }, (_, k) => ({ offset, l: from + 1.5 * k, movable: false }));

test('a driver waits while a vehicle takes the side that clears a fixed object, then clears it', async () => {
  // The object on the line; a row beside it closes the right side to the limit; the player keeps pace alongside
  // 3.5 m left of the line, standing for a vehicle there.
  const { race, scene, rival, route } = await lineRival([
    { offset: OBJECT_AT, l: -LANE / 2, movable: false },
    ...row(OBJECT_AT, 1, 13),
  ]);
  place(scene, rival.body, sector2(scene, OBJECT_AT - 40), route(-LANE / 2));
  for (let step = 0; step < 4 * 60; step++) {
    const { course } = rival.actor.vehicle;
    place(scene, race.player.body, course.s, route(-LANE / 2 - 3.5), { speed: rival.actor.vehicle.speed });
    race.advance(braked);
  }
  assert.ok(rival.actor.vehicle.course.s < sector2(scene, OBJECT_AT) - 2, 'it waits behind the object');
  // The player leaves, far ahead in lane b; the rival clears the object by the left and goes on.
  place(scene, race.player.body, sector2(scene, 190), route(LANE / 2));
  for (let step = 0; step < 4 * 60; step++) race.advance(braked);
  assert.ok(rival.actor.vehicle.course.s > sector2(scene, OBJECT_AT) + 10, 'it passed the object');
  assert.equal(rival.actor.recovery.recoveries, 0);
});

test('a driver with no side open stops behind a fixed object, and the safety net recovers it in 2 s', async () => {
  const { race, scene, rival, route } = await lineRival(row(OBJECT_AT, -13, 13));
  // The player stands braked 60 m behind, so the rival is in the live window and drives its vehicle.
  place(scene, race.player.body, sector2(scene, OBJECT_AT - 100), route(-LANE / 2));
  place(scene, rival.body, sector2(scene, OBJECT_AT - 40), route(-LANE / 2), { speed: 10 });
  let standing = 0;
  for (let step = 0; step < 15 * 60 && !rival.actor.recovery.recoveries; step++) {
    race.advance(braked);
    standing = rival.body.driving.net.standing || standing;
  }
  assert.ok(rival.actor.vehicle.course.s < sector2(scene, OBJECT_AT));
  assert.equal(rival.actor.recovery.lastReason, 'manual');
  assert.equal(standing, Math.round(PLANNED_DRIVER.standingSeconds / SIM_DT) - 1);
});

test("the Route's ends are limits across the road: fast, airborne or reversing, a vehicle stays inside", async (t) => {
  // Each coasts into the terminal: under throttle, held there, it would recover as stuck.
  for (const { name, speed, drop, input } of [
    { name: 'at 30 m/s', speed: 30, drop: 0, input: idle },
    { name: 'at 50 m/s', speed: 50, drop: 0, input: idle },
    { name: 'airborne at 30 m/s', speed: 30, drop: -1.5, input: idle },
  ]) {
    const { race, scene, actor } = await run({ on: lineCourse });
    const { terminal } = scene.runtime.route;
    assert.notEqual(terminal, null);
    place(scene, race.player.body, terminal - 40, lane('a'), { speed, drop });
    let farthest = -Infinity;
    for (let i = 0; i < 6 * 60; i++) {
      race.advance(input);
      farthest = Math.max(farthest, actor.vehicle.course.s);
      assert.ok(actor.vehicle.course.inDomain, `${name}: left the domain at step ${i}`);
    }
    assert.equal(actor.recovery.recoveries, 0, `${name}: recovered`);
    const half = actor.model.compiledVehicle.footprint / 2;
    t.diagnostic(
      `${name}: centre at most ${(terminal - farthest).toFixed(2)} m before the terminal (half ${half}), ` +
        `resting ${(terminal - actor.vehicle.course.s).toFixed(1)} m before it`,
    );
    assert.ok(farthest < terminal);
  }
  // Rolling backward out past the Route's start, it stays after it.
  const { race, scene, actor } = await run({ on: lineCourse });
  const { start } = scene.runtime.route;
  place(scene, race.player.body, start + 20, lane('a'), { speed: -15 });
  let nearest = Infinity;
  for (let i = 0; i < 4 * 60; i++) {
    race.advance(idle);
    nearest = Math.min(nearest, actor.vehicle.course.s);
  }
  assert.ok(nearest > start, `${nearest - start}`);
  assert.equal(actor.recovery.recoveries, 0);
});

test('a finished rival stops on its runout before the end of the road', async () => {
  const { race, scene } = await run({ rivals: 1, on: lineCourse });
  const { route } = scene.runtime;
  const [rival] = race.rivals;
  // The player stands near enough that the whole runout lies in the live window.
  place(scene, race.player.body, 100, lane('b'));
  place(scene, rival.body, 200, lane('a'), { speed: 30 });
  for (let step = 0; step < 15 * 60; step++) race.advance(braked);
  assert.equal(rival.progress.status, 'FINISHED');
  assert.ok(speedOf(rival.actor.vehicle) < 0.05, 'it stands');
  assert.ok(rival.actor.vehicle.course.s < route.terminal, `at ${rival.actor.vehicle.course.s}`);
  assert.equal(rival.actor.recovery.recoveries, 0);
});

test('a recovery whose backtrack lies behind the resident Route places the vehicle where the Route holds it', async () => {
  // The field stands far enough into Sector 2 that the resident Route lets Sector 1 go, and does not take it back. A
  // rival then stands 3 m into Sector 2, in the live window behind the player, and falls: 8 m behind it lies behind
  // the resident Route's start.
  const { race, scene } = await run({ rivals: 1 });
  const rival = race.rivals[0];
  place(scene, race.player.body, sector2(scene, 366), lane('a'));
  place(scene, rival.body, sector2(scene, 367), lane('b'));
  race.advance(braked);
  const start = scene.runtime.route.start;
  assert.equal(start, sector2(scene, 0));
  place(scene, race.player.body, sector2(scene, 60), lane('a'));
  place(scene, rival.body, sector2(scene, 3), lane('b'));
  race.advance(braked);
  assert.equal(scene.runtime.route.start, start);
  place(scene, rival.body, sector2(scene, 3), lane('b'), { drop: RECOVERY_POLICY.fallDepth + 1 });
  race.advance(braked);
  assert.equal(rival.actor.recovery.lastReason, 'fallen');
  // Placed no earlier than its reach after the resident start, its centre lies in the coordinate domain.
  const { course } = rival.actor.vehicle;
  assert.ok(course.s >= start + rival.actor.model.compiledVehicle.reach - 1e-9, `placed at ${course.s - start} m`);
  assert.ok(course.inDomain);
  for (let step = 0; step < 30; step++) race.advance(braked);
  assert.equal(rival.actor.recovery.recoveries, 1);
});

/**
 * The ring with Sector 2's right course limit 20 m out (8 m elsewhere): it widens at Sector 2's start and narrows at
 * its end, each step closed across the road.
 */
const wide = await ringWith([], [RUNOFF, 20, RUNOFF]);

test('a seam whose course limits meet adds no step, and one whose right limit steps closes it', () => {
  for (const section of course.sections) assert.deepEqual(section.exit?.limitSteps ?? [], []);
  const steps = (from) => wide.sections.find((section) => section.id === from).exit.limitSteps;
  const limit = lane('b') + LANE / 2;
  assert.deepEqual(steps('sector-1'), [{ side: 'right', inner: limit + RUNOFF, outer: limit + 20, keep: 1 }]);
  assert.deepEqual(steps('sector-2'), [{ side: 'right', inner: limit + RUNOFF, outer: limit + 20, keep: -1 }]);
  assert.deepEqual(steps('sector-3'), []);
});

/** Sector 2's occurrence on the Route. */
const sector2Occurrence = (scene) => scene.runtime.route.occurrences.find((o) => o.section.id === 'sector-2');

test("a vehicle inside Sector 2's wide limit does not pass where the road narrows, head on or slanting", async () => {
  for (const yawOffset of [0, 0.3]) {
    const { race, scene, actor } = await run({ on: wide });
    const seam = sector2Occurrence(scene).end;
    // 22 m right of the road's centre lane, between the two Sections' limits, 12 m before the seam at 30 m/s, braked;
    // heading along the road, or slanting toward the wide limit.
    place(scene, race.player.body, seam - 12, lane('b') + 17, { speed: 30, yawOffset });
    for (let step = 0; step < 240; step++) {
      race.advance(braked);
      assert.ok(actor.vehicle.course.inDomain, `outside the domain at step ${step}`);
      assert.ok(
        actor.vehicle.course.s < seam,
        `past the seam at step ${step}, l ${actor.vehicle.course.l + sector2Occurrence(scene).lateralOrigin}, yaw offset ${yawOffset}`,
      );
    }
    assert.equal(actor.recovery.recoveries, 0);
    assert.ok(speedOf(actor.vehicle) < 1);
  }
});

test("a vehicle going back inside Sector 2's wide limit does not pass where the road widened", async () => {
  const { race, scene, actor } = await run({ on: wide });
  const seam = sector2Occurrence(scene).start;
  place(scene, race.player.body, seam + 10, lane('b') + 13, { speed: -15 });
  for (let step = 0; step < 240; step++) {
    race.advance(idle);
    assert.ok(actor.vehicle.course.inDomain, `outside the domain at step ${step}`);
    assert.ok(actor.vehicle.course.s > seam, `past the seam at step ${step}`);
  }
  assert.equal(actor.recovery.recoveries, 0);
});
