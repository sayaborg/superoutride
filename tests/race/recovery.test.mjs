import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { normalizeCoursePositions } from '../../tools/authoring/course-joints.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { prepareRun } from '../../src/race/run-preparation.js';
import { createCourseRace } from '../../src/race/course-race.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { routeSectionS } from '../../src/course/course-route.js';
import { createPlanCoordinateSample } from '../../src/course/geometry/plan-coordinate.js';
import { courseBoundaryAt } from '../../src/course/course-boundaries.js';
import { supportedTargetSurface, publishVehicleRenderY } from '../../src/vehicle/physics/vehicle-physics.js';
import { initializePlanCoordinateObservation } from '../../src/vehicle/physics/vehicle-state.js';
import { RECOVERY_POLICY, createRecoveryState } from '../../src/race/recovery.js';
import { createVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { createBodyContacts, createContactFaces } from '../../src/race/body-contacts.js';
import { createContactLog } from '../../src/race/contact-log.js';
import { createContactResponse } from '../../src/race/contact-response.js';
import { advancePresentVehicle, createPresentVehicle } from '../../src/race/present-vehicle.js';
import { driverSteering } from '../../src/vehicle/steering-rule.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { PLANNED_DRIVER, steeringPathReach } from '../../src/race/planned-driver.js';
import { CONDUCT } from '../../src/race/lane-following.js';
import { fieldClass } from './field-class.mjs';
import { brokenPieces } from '../../src/image/broken-pieces.js';
import { readCourseImage } from '../../src/image/sprite.js';

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const sounds = await loadEngineSounds(content);
const definitions = await loadVehicleDefinitions(content, sounds);
const catalog = { vehicles: definitions.vehicles, driving: definitions.driving, materials };
const TESTAROSSA = definitions.vehicles.find((v) => v.compiledVehicle.id === 'TESTAROSSA');
const idle = { steering: 0, throttle: false, brake: false };
const throttle = { ...idle, throttle: true };
const braked = { ...idle, brake: true };

const LANE = 5;
const RUNOFF = 8;
/**
 * Sector 2's hole in its right runoff, lanes keeping their material: none from 1 m to 7 m right of its right lane, from
 * 100 m to 104 m into its straight, opening from 4 m right of the lane 4 m before and closing 4 m after, since the
 * material's edges are continuous.
 */
const HOLE = { open: 96, from: 100, to: 104, close: 108, near: 1, far: 7, middle: 4 };
/** Sector 2's invisible solid wall, its ends free: 3 m right of its right lane, from 20 m to 80 m into its straight. */
const WALL = { from: 20, to: 80, offset: 3 };
/** A movable object's picture, an original's picture under another name. */
const MOVABLE = 'movable-fixture';

/**
 * A synthetic flat circuit of three Sections, each a 200 m straight and a 120° right arc of 80 m radius with two lanes
 * and 8 m of runoff each side. Sector 2 has a hole in its right runoff and a solid wall beside its right lane; Sector 3
 * is DIRT on its left half and SAND on its right. `objects` stand in Sector 2's straight, each a body at `offset`
 * metres into it and native lateral `l`, one part 1.5 m wide, movable (`true`, the number of its pieces, or `{ near }`
 * its start by itself) or fixed.
 */
function ring(objects = [], rightRunoff = [RUNOFF, RUNOFF, RUNOFF], crossings = []) {
  const id = (k) => `sector-${k + 1}`;
  const strip = (k, start, end, left, right, material = 'ASPHALT') => ({
    kind: 'strip',
    start: { joint: `s${k}`, offset: start },
    end: end === null ? { joint: 'end', offset: 0 } : { joint: `s${k}`, offset: end },
    left,
    right,
    color: 12683,
    material,
  });
  const outerLeft = { lane: 'a', side: 'left', offset: -RUNOFF };
  const outerRight = (k) => ({ lane: 'b', side: 'right', offset: rightRunoff[k] });
  const document = {
    format: 'superoutride.course',
    version: 71,
    name: 'RING',
    entry: id(0),
    maxLaps: 3,
    bearing: 0,
    sections: [0, 1, 2].map((k) => ({
      id: id(k),
      plan: [
        { kind: 'straight', id: `s${k}`, length: 200 },
        { kind: 'arc', id: `c${k}`, length: (80 * 2 * Math.PI) / 3, radius: 80, turn: 'right' },
      ],
      profile: [
        { at: { joint: `s${k}`, offset: 0 }, y: 0, curveLength: 0 },
        { at: { joint: 'end', offset: 0 }, y: 0, curveLength: 0 },
      ],
      lanes: [
        { kind: 'lane', id: 'a', width: LANE },
        { kind: 'lane', id: 'b', width: LANE },
      ],
      centerLane: 'a',
      centerLateral: -LANE / 2,
      boundaries:
        k === 1
          ? [
              ...['left', 'right'].map((side) => ({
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
              })),
              {
                id: 'rail',
                knots: [WALL.from, WALL.to].map((offset) => ({
                  at: { joint: 's1', offset },
                  lateral: { lane: 'b', side: 'right', offset: WALL.offset },
                })),
              },
            ]
          : [],
      strips:
        k === 1
          ? [
              strip(k, 0, HOLE.open, outerLeft, outerRight(k)),
              strip(k, HOLE.open, HOLE.close, outerLeft, { boundary: 'hole-left', offset: 0 }),
              strip(k, HOLE.open, HOLE.close, { boundary: 'hole-right', offset: 0 }, outerRight(k)),
              strip(k, HOLE.close, null, outerLeft, outerRight(k)),
            ]
          : k === 2
            ? [
                strip(k, 0, null, outerLeft, { lane: 'a', side: 'right', offset: 0 }, 'DIRT'),
                strip(k, 0, null, { lane: 'b', side: 'left', offset: 0 }, outerRight(k), 'SAND'),
              ]
            : [strip(k, 0, null, outerLeft, outerRight(k))],
      walls:
        k === 1
          ? [
              {
                boundary: 'rail',
                start: { joint: 's1', offset: WALL.from },
                end: { joint: 's1', offset: WALL.to },
                solid: { freeStart: 0.3, freeEnd: 0.3 },
                strips: [],
              },
            ]
          : [],
      ceilings: [],
      sprites:
        k === 1
          ? objects.map(({ offset, l, movable }) => ({
              kind: 'sprite',
              image: MOVABLE,
              palette: 'p054',
              at: { joint: 's1', offset },
              lateral: l,
              groundOffset: 0,
              body: [
                {
                  across: 0,
                  width: 1.5,
                  movable: movable ? { launchDegrees: 30, near: movable.near ?? null } : null,
                },
              ],
            }))
          : [],
      crossings:
        k === 1
          ? crossings.map(({ offset, lateral, to, near }) => ({
              vehicle: 'CHEVROLET_NOVA_1975',
              palette: 'red',
              at: { joint: 's1', offset },
              lateral,
              to,
              near,
            }))
          : [],
      environments: [
        {
          at: { joint: `s${k}`, offset: 0 },
          name: 'RING',
          background: { image: 'tsukuba-sky', horizonY: 320, yawOrigin: 0 },
          window: null,
          transition: 0,
        },
      ],
      weather: [],
      gates: [
        ...(k === 0
          ? [
              {
                kind: 'start',
                grid: Array.from({ length: 16 }, (_, slot) => ({
                  at: { joint: `s${k}`, offset: 150 - 6 * slot },
                  lateral: { lane: slot % 2 ? 'b' : 'a', side: 'center', offset: 0 },
                })),
                bikeGrid: null,
              },
            ]
          : []),
        k === 2
          ? { kind: 'finish', id: 'RING-FINISH', at: { joint: 'end', offset: 0 } }
          : { kind: 'checkpoint', id: `RING-CP${k + 1}`, at: { joint: 'end', offset: 0 } },
      ],
    })),
    links: [0, 1, 2].map((k) => ({
      id: `${id(k)}-to-${id((k + 1) % 3)}`,
      from: { section: id(k), lane: 'a' },
      to: id((k + 1) % 3),
    })),
  };
  return normalizeCoursePositions(document).document;
}

/**
 * A road with ends: the ring's first Section alone, no Link leaving it, so its end is the Route's terminal; its finish
 * 30 m into its arc, the grid where the ring's is.
 */
function line() {
  const document = ring();
  const [section] = document.sections;
  return normalizeCoursePositions({
    ...document,
    name: 'LINE',
    maxLaps: 1,
    sections: [
      {
        ...section,
        gates: [section.gates[0], { kind: 'finish', id: 'LINE-FINISH', at: { joint: 'c0', offset: 30 } }],
      },
    ],
    links: [],
  }).document;
}

const template = content.manifest.files.find((file) => file.kind === 'course' && file.id === 'tsukuba');
// The fixtures are delivered alone, without measured products: their drivers drive their centre lines.
const files = content.manifest.files.filter((file) => file.kind !== 'racing-line');
const fixtures = { ring: () => ring(), line };
// A movable object's picture casts a shadow, as every standing picture does: an original's picture renamed.
const pictureEntry = content.manifest.files.find((file) => file.kind === 'image' && file.id === 'outrun-015');
const movableImage = async () => {
  const image = JSON.parse(new TextDecoder().decode(await content.bytes('image', pictureEntry.id)));
  return new TextEncoder().encode(JSON.stringify({ ...image, name: MOVABLE }));
};
const delivered = {
  ...content,
  get manifest() {
    return {
      ...content.manifest,
      files: [...files, ...Object.keys(fixtures).map((id) => ({ ...template, id })), { ...pictureEntry, id: MOVABLE }],
    };
  },
  bytes: async (kind, id) =>
    kind === 'course' && id in fixtures
      ? new TextEncoder().encode(JSON.stringify(fixtures[id]()))
      : kind === 'image' && id === MOVABLE
        ? movableImage()
        : content.bytes(kind, id),
};
/** The ring with `objects` standing in Sector 2's straight, delivered as a fixture of its own. */
async function ringWith(objects, rightRunoff, crossings) {
  const id = `ring-${Object.keys(fixtures).length}`;
  fixtures[id] = () => ring(objects, rightRunoff, crossings);
  return loadDeliveredCourse(delivered, id, materials);
}
const course = await loadDeliveredCourse(delivered, 'ring', materials);
const lineCourse = await loadDeliveredCourse(delivered, 'line', materials);

/** A FREE PLAY run on the ring (or `on`) with `rivals` rivals, through READY to GO. */
async function run({ rivals = 0, entry = TESTAROSSA, ready = idle, on = course, progressSeconds } = {}) {
  const course = on;
  const scene = createCourseScene(course.entry, course.gates, definitions.vehicles);
  const prepared = await prepareRun(
    delivered,
    catalog,
    course,
    fieldClass(course, entry.compiledVehicle.id, { rivals }),
    { mode: 'RACE', vehicleId: entry.compiledVehicle.id, color: null },
  );
  const race = createCourseRace({ setup: prepared.resolve(0), runtime: scene.runtime, progressSeconds });
  race.start();
  while (race.outcome.status === 'READY') race.advance(ready);
  return { race, scene, actor: race.player.actor };
}

/** Route station `offset` metres into Sector 2's straight. */
const sector2 = (scene, offset) =>
  scene.runtime.route.occurrences.find((o) => o.section.id === 'sector-2').start + offset;

/** Native lateral of a lane's centre and edges at the start of Sector 2 (lanes keep their widths throughout). */
const lane = (name) => ({ a: -LANE / 2, b: LANE / 2 })[name];

/**
 * Stand the present vehicle `body` at rest at route (s, l), yawed `yawOffset` from the road and pitched `pitch`, its
 * centre of gravity `drop` metres below its ride height, with speed `speed` along the road and `sideways` across it.
 */
function place(scene, body, s, l, { yawOffset = 0, pitch = 0, drop = 0, speed = 0, sideways = 0 } = {}) {
  const { vehicle, model } = body;
  // The ring is flat at height 0: the road's direction from its lane, the point wherever it is, material or none.
  const surface = supportedTargetSurface(scene.world, s, lane('a'));
  const point = scene.world.coordinates.toWorld(s, l, createPlanCoordinateSample());
  const height = model.compiledVehicle.desiredCgHeight - drop;
  const yaw = Math.atan2(surface.horizontalTangent.x, surface.horizontalTangent.z) + yawOffset;
  const right = { x: Math.cos(yaw), z: -Math.sin(yaw) };
  Object.assign(vehicle, {
    x: point.x,
    y: height,
    z: point.z,
    yaw,
    pitch: surface.gradeAngle + pitch,
    yawRate: 0,
    pitchRate: 0,
    velocityX: surface.horizontalTangent.x * speed + right.x * sideways,
    velocityY: 0,
    velocityZ: surface.horizontalTangent.z * speed + right.z * sideways,
    frontWheelOmega: speed / model.compiledVehicle.frontStation.rollingRadius,
    rearWheelOmega: speed / model.compiledVehicle.rearStation.rollingRadius,
  });
  vehicle.course = initializePlanCoordinateObservation(scene.world.coordinates, vehicle.x, vehicle.z, s);
  publishVehicleRenderY(vehicle, model);
  // Placed, it swept nothing to get there.
  body.previous.s = vehicle.course.s;
  body.previous.l = vehicle.course.l;
}

const speedOf = (vehicle) => Math.hypot(vehicle.longitudinalSpeed, vehicle.lateralSpeed);

/** The lane centres of the ring's two lanes, route laterals at route station `s` (lateral origin included). */
function laneCentres(scene, s) {
  const occurrence = scene.runtime.route.at(s);
  const at = routeSectionS(occurrence, s);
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
  // Nose first against the left course limit, the solid wall's line and its free end, a fixed object.
  const holds = [
    { name: 'course limit', offset: 150, l: lane('a') - LANE / 2 - RUNOFF, yawOffset: -Math.PI / 2 },
    { name: 'wall line', offset: 50, l: lane('b') + LANE / 2 + WALL.offset, yawOffset: Math.PI / 2 },
    { name: 'wall end', offset: WALL.to, l: lane('b') + LANE / 2 + WALL.offset, yawOffset: Math.PI, along: true },
  ];
  for (const hold of holds) {
    const { race, scene, actor } = await run();
    const { frontAxle } = actor.model.compiledVehicle;
    // Its front axle a little short of the line, or of the free end along the road.
    const reach = frontAxle + 0.3;
    const s = sector2(scene, hold.offset) + (hold.along ? reach : 0);
    const l = hold.along ? hold.l : hold.l - Math.sign(hold.yawOffset) * reach;
    place(scene, race.player.body, s, l, { yawOffset: hold.yawOffset });
    const result = untilRecovered(race, actor, throttle, 600);
    assertStuck(result);
    assertRecoveredAtRest(scene, actor, l);
  }
});

test('two vehicles pushing head on both recover', async () => {
  const { scene } = await run();
  // Two present vehicles alone, nose to nose, both with the throttle open, through the race's own contacts and step.
  const prepared = await prepareRun(delivered, catalog, course, fieldClass(course, TESTAROSSA.compiledVehicle.id), {
    mode: 'RACE',
    vehicleId: TESTAROSSA.compiledVehicle.id,
    color: null,
  });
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
    let rising = 0,
      steps = 0;
    while (speedOf(actor.vehicle) < RECOVERY_POLICY.stuckSpeed) {
      race.advance(throttle);
      steps++;
      const drives = actor.vehicle.control.driveTorque > 0;
      if (!drives) rising++;
      // A step without drive is never counted.
      assert.ok(drives || actor.recovery.stuckSteps === 0, `${material}: step ${steps} counted without drive`);
      assert.equal(actor.recovery.recoveries, 0, `${material}: recovered at step ${steps}`);
    }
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
  for (const entry of definitions.vehicles)
    for (const ready of [idle, throttle]) {
      const { race, actor } = await run({ entry, ready });
      assert.equal(actor.recovery.stuckSteps, 0, `${entry.compiledVehicle.id}: READY counted`);
      // From GO with the throttle open, it moves faster than the stuck speed before 44 steps below it pass.
      let steps = 0;
      while (speedOf(actor.vehicle) < RECOVERY_POLICY.stuckSpeed && actor.recovery.recoveries === 0) {
        race.advance(throttle);
        steps++;
      }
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
    const driving = rival.body.driving;
    if (keepsLane) {
      driving.intent.lane = 0;
      driving.intent.at = rival.actor.vehicle.course.s;
      driving.intent.offset = undefined;
      rival.body.driving = { ...driving, offset: null, target: (s) => race.laneField.targetL(s, driving.intent) };
    }
    const s = sector2(scene, 150);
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
    const target = rival.body.driving.target(recovered.s);
    assert.ok(Math.abs(target - recovered.l) < 1e-6, `heads for ${target}, not the lane centre ${recovered.l}`);
    if (keepsLane) assert.equal(rival.body.driving.intent.lane, 1);
    else assert.ok(rival.body.driving.offset !== null);
  }
});

test('a driver whose vehicle stands 2 s asks for the player’s manual recovery', async () => {
  const { race, scene, actor } = await run({ rivals: 1 });
  const rival = race.rivals[0];
  // The rival keeps lane a, so it does not pass: it waits behind the player, braked at rest in that lane, as a driver
  // waits behind a standing object.
  const s = sector2(scene, 150);
  place(scene, race.player.body, s, lane('a'));
  place(scene, rival.body, s - 20, lane('a'));
  const driving = rival.body.driving;
  Object.assign(driving.intent, { lane: 0, at: s - 20, offset: undefined });
  rival.body.driving = { ...driving, offset: null, target: (at) => race.laneField.targetL(at, driving.intent) };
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
 * step until it comes within 10 m of `objectAt` (`OBJECT_AT`), its speed, the lateral its path heads for there and its distance from
 * there. Also that lateral before the first step, as a native lateral (`native`).
 */
async function approach(on, keepsLane, objectAt = OBJECT_AT) {
  const { race, scene } = await run({ rivals: 1, on });
  const rival = race.rivals[0];
  if (keepsLane) {
    const driving = rival.body.driving;
    Object.assign(driving.intent, { lane: 0, at: sector2(scene, 20), offset: undefined });
    rival.body.driving = { ...driving, offset: null, target: (at) => race.laneField.targetL(at, driving.intent) };
  }
  const s = sector2(scene, 20),
    at = sector2(scene, objectAt);
  const native = rival.body.driving.target(at) + scene.runtime.route.at(at).lateralOrigin;
  place(scene, rival.body, s, rival.body.driving.target(s), { speed: 25 });
  const trace = [];
  while (rival.actor.vehicle.course.s < at - 10 && trace.length < 600) {
    race.advance(idle);
    trace.push([rival.actor.vehicle.speed, rival.body.driving.target(at), at - rival.actor.vehicle.course.s]);
  }
  return { trace, native };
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
  const before = knocked.map(({ s, l, y }) => [s, l, y]);
  race.advance(idle);
  const moved = knocked.map(({ s, l, y }, k) => [s - before[k][0], l - before[k][1], y - before[k][2]]);
  const pieces = brokenPieces(readCourseImage(JSON.parse(new TextDecoder().decode(await movableImage()))));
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
  const high = pieces.reduce(
    (best, piece, k) => (Math.abs(piece.centreUp) > Math.abs(pieces[best].centreUp) ? k : best),
    0,
  );
  const rate = (moved[high][0] - mean[0]) / pieces[high].centreUp;
  assert.equal(Math.sign(rate), Math.sign(turn));
  for (const [k, piece] of pieces.entries())
    assert.ok(Math.abs(moved[k][0] - mean[0] - rate * piece.centreUp) < 1e-9, `piece ${k}`);
  for (let step = 0; step < 600 && knocked.some((piece) => piece.state === 'airborne'); step++) race.advance(idle);
  assert.ok(knocked.every((piece) => piece.state === 'landed' && piece.at !== null));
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
  let met = false;
  for (let step = 0; step < 120 && !met; step++) {
    race.advance(idle);
    met = race.playerContacts.starts.some((start) => start.counterpart === 'vehicle');
  }
  assert.ok(met, 'the player met it as a vehicle');
  // Past its end it is gone.
  place(scene, body, sector2(scene, OBJECT_AT + 40), lane('a'));
  for (let step = 0; step < 300 && race.observe().crossings.length; step++) race.advance(idle);
  assert.equal(race.observe().crossings.length, 0);
});

/** A run on the ring with `objects` and a racing line rival: the rival, and route laterals from native ones there. */
async function lineRival(objects) {
  const { race, scene } = await run({ rivals: 1, on: await ringWith(objects) });
  const rival = race.rivals[0];
  const origin = scene.runtime.route.at(sector2(scene, OBJECT_AT)).lateralOrigin;
  return { race, scene, rival, route: (native) => native - origin };
}

test('a racing line driver takes a side of a fixed object on its path once its steering path reaches it', async () => {
  // The object 150 m ahead, beyond the rival's steering reach at first.
  const at = 170;
  const free = await approach(course, false, at);
  const fixed = await approach(await ringWith([{ offset: at, l: free.native, movable: false }]), false, at);
  const speeds = (trace) => trace.map(([v]) => v);
  // It weighs the object's sides as soon as the object stands on its path within its steering reach, not once the
  // object holds its plan back: it goes aside as its reach comes to the object, and never slows below its
  // free run's speed.
  const reached = ([v, , ahead]) => ahead - TESTAROSSA.compiledVehicle.footprint / 2 < steeringPathReach(v);
  const first = fixed.trace.findIndex(([, target], k) => Math.abs(target - free.trace[k][1]) > 1e-6);
  assert.ok(first > 0 && !reached(fixed.trace[0]), 'it went aside, once beyond its reach');
  // (Each step judges by the state it begins with, so the move shows a step after the reach comes to it.)
  const reach = fixed.trace.findIndex(reached);
  assert.ok(first >= reach && first <= reach + 1, `aside at step ${first}, its reach at the object at step ${reach}`);
  assert.ok(Math.min(...speeds(fixed.trace)) >= Math.min(...speeds(free.trace)) - 1e-9);
  // Its path passes the object by half the widths plus `clearance`, the nearer side first (the left on a tie), beyond
  // the road's edge margin (lane a's left edge is 5 m left of the object; the ground runs 8 m farther).
  const passed = fixed.trace.at(-1)[1] - free.trace.at(-1)[1];
  const half = (TESTAROSSA.compiledVehicle.footprint + 1.5) / 2 + CONDUCT.clearance;
  assert.ok(passed <= -half, `passes ${passed} m beside it`);
  const edgeMargin = -LANE + TESTAROSSA.compiledVehicle.footprint / 2 + CONDUCT.edgeClearance;
  assert.ok(free.native + passed < edgeMargin, `${free.native + passed} within the margin ${edgeMargin}`);
});

test('a driver off the road takes a path around fixed objects back to the racing line', async () => {
  // At rest in the left runoff, 7.5 m left of the line; between it and the road a fence of objects, 1 m outside lane
  // a's edge from 10 m to 55 m ahead of it.
  const fenceL = -LANE - 1;
  const fence = Array.from({ length: 31 }, (_, k) => ({ offset: 30 + 1.5 * k, l: fenceL, movable: false }));
  const { race, scene, rival, route } = await lineRival(fence);
  place(scene, rival.body, sector2(scene, 20), route(-LANE / 2 - 7.5));
  const [from, to] = [sector2(scene, 30), sector2(scene, 75)];
  let nearest = Infinity,
    cleared = false;
  for (let step = 0; step < 15 * 60; step++) {
    race.advance(idle);
    const { course } = rival.actor.vehicle;
    if (course.s > from - 1 && course.s < to + 1) nearest = Math.min(nearest, Math.abs(course.l - route(fenceL)));
    cleared ||= rival.body.driving.offset.clearing;
  }
  const half = (TESTAROSSA.compiledVehicle.footprint + 1.5) / 2;
  assert.ok(cleared, 'its path cleared the fence');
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
  // The object on the line; a row beside it closes the right side to the limit; the player keeps pace alongside on the
  // left, standing for a vehicle there.
  const { race, scene, rival, route } = await lineRival([
    { offset: OBJECT_AT, l: -LANE / 2, movable: false },
    ...row(OBJECT_AT, 1, 13),
  ]);
  place(scene, rival.body, sector2(scene, OBJECT_AT - 40), route(-LANE / 2));
  for (let step = 0; step < 4 * 60; step++) {
    const { course } = rival.actor.vehicle;
    place(scene, race.player.body, course.s, course.l - 3.5, { speed: rival.actor.vehicle.speed });
    race.advance(braked);
  }
  assert.ok(rival.actor.vehicle.course.s < sector2(scene, OBJECT_AT) - 2, 'it waits behind the object');
  assert.equal(rival.body.driving.offset.clearing, false);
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

test('a recovery whose backtrack lies behind the resident Route places the vehicle where the Route holds it', async () => {
  // The field stands far enough into Sector 2 that the resident Route lets Sector 1 go, and does not take it back. A
  // rival then stands 3 m into Sector 2, in the live window behind the player, and falls: 8 m behind it lies behind
  // the resident Route's start.
  const { race, scene } = await run({ rivals: 1 });
  const rival = race.rivals[0];
  place(scene, race.player.body, sector2(scene, 330), lane('a'));
  place(scene, rival.body, sector2(scene, 340), lane('b'));
  race.advance(braked);
  const start = scene.runtime.window.start;
  assert.equal(start, sector2(scene, 0));
  place(scene, race.player.body, sector2(scene, 60), lane('a'));
  place(scene, rival.body, sector2(scene, 3), lane('b'));
  race.advance(braked);
  assert.equal(scene.runtime.window.start, start);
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
  for (const section of [course.entry, ...course.entry.outgoing.map((link) => link.to.section)])
    for (const link of section.outgoing) assert.deepEqual(link.limitSteps, []);
  const sectors = new Map();
  const visit = (section) => {
    if (sectors.has(section.id)) return;
    sectors.set(section.id, section);
    for (const link of section.outgoing) visit(link.to.section);
  };
  visit(wide.entry);
  const steps = (from) => sectors.get(from).outgoing[0].limitSteps;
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
