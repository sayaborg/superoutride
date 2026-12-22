import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { createCourseRoute, routePosition } from '../../src/course/course-route.js';
import { createCourseRouteReaders } from '../../src/course/course-route-readers.js';
import { createPlanCoordinateSample } from '../../src/course/geometry/plan-coordinate.js';
import { transformPlanarPoint } from '../../src/core/planar-transform.js';
import { runCourseReference } from '../../tools/authoring/reference-run.ts';
import { plannedCrossings, plannedLineSeconds } from '../../tools/authoring/line-time.ts';
import { layCourseRun } from '../../src/course/course-run.js';
import { createRacingLines, RACING_LINE_SPACING, racingLineStations } from '../../src/content/racing-line.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { courseStartGrid } from '../../src/course/compiler/course-rules.js';
import { cameraDistance } from '../../src/view/camera.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { resolveRunSetup } from '../../src/race/run-setup.js';
import { createCourseRace } from '../../src/race/course-race.js';
import { supportedTargetSurface, publishVehicleRenderY } from '../../src/vehicle/physics/vehicle-physics.js';
import { initializePlanCoordinateObservation } from '../../src/vehicle/physics/vehicle-state.js';
import { fieldPlan } from '../race/field-class.mjs';
import { placeStart, ringDocument, withCourses } from './ring-course.mjs';
import { throughReady } from '../race/run-steps.mjs';

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const catalog = { vehicles: definitions.vehicles };

/**
 * The ring compiled as delivered content, its start gate in Section `start`. The third Section climbs `climb` metres on
 * its straight, and its Link to the entry carries it; its arc turns `lastTurn` degrees, a lap not closing unless 120.
 * Unless `closed`, the third Section ends the road: a LINEAR course of one lap, its finish where the arc begins so the
 * road runs on past it. The third Section's lanes lie `aside` metres right of its plan line, further than the others'.
 */
async function startIn(start, climb = 0, lastTurn = 120, closed = true, aside = 0) {
  const ring = ringDocument((document) => {
    const { sections } = document;
    const last = sections[2];
    last.centerLateral += aside;
    placeStart(
      document,
      sections.findIndex((section) => section.id === start),
    );
    last.plan[1].length = (80 * Math.PI * lastTurn) / 180;
    if (climb !== 0)
      last.profile.splice(
        1,
        1,
        { at: { joint: 's2', offset: 60 }, y: 0, curveLength: 40 },
        { at: { joint: 's2', offset: 140 }, y: climb, curveLength: 40 },
        { at: { joint: 'end', offset: 0 }, y: climb, curveLength: 0 },
      );
    if (!closed) {
      Object.assign(document, { kind: 'LINEAR', maxLaps: 1 });
      last.gates.at(-1).at = { joint: 'c2', offset: 0 };
      last.exit = null;
    }
  });
  return loadDeliveredCourse(withCourses(content, { ring }), 'ring', materials);
}

const pose = (section, s, transform) => {
  const at = section.coordinates.toWorld(s, 0, createPlanCoordinateSample());
  return transformPlanarPoint(transform, { x: at.x, z: at.z });
};

test("a circuit's Route begins before its line, in the Section returning to its entry", async () => {
  const course = await startIn('sector-3');
  const last = course.sections.find((s) => s.id === 'sector-3');
  assert.equal(course.gates.start, last);
  const builder = createCourseRoute(course.sections[0], course.gates.start);
  const { route } = builder;
  const length = last.coordinates.domain.end;
  const [before, entry] = route.occurrences;
  assert.equal(route.start, -length);
  assert.deepEqual([before.section, before.start, before.end], [last, -length, 0]);
  assert.deepEqual(
    [entry.section, entry.start, entry.incoming?.to.section],
    [course.sections[0], 0, course.sections[0]],
  );
  // The Section before the line meets the entry in the world as the lap does.
  const end = pose(last, length, before.worldFromSection),
    origin = pose(course.sections[0], 0, entry.worldFromSection);
  assert.ok(Math.hypot(end.x - origin.x, end.z - origin.z) < 1e-6);
  builder.hold(route.beginning.start, 3 * length);
  const again = route.occurrences.find((o) => o.ordinal > 0 && o.section === last);
  assert.ok(Math.abs(Math.abs(again.heading - before.heading) - 2 * Math.PI) < 1e-9);
  assert.equal(again.lapHeading, before.lapHeading);
  const there = pose(last, 0, again.worldFromSection),
    first = pose(last, 0, before.worldFromSection);
  assert.ok(Math.hypot(there.x - first.x, there.z - first.z) < 1e-6);
});

test('a Link carries the height its Sections differ by at the seam, and each lap rises by it', async () => {
  const course = await startIn('sector-1', 4);
  const last = course.sections.find((s) => s.id === 'sector-3');
  assert.deepEqual(
    course.sections.map((s) => s.exit.rise),
    [0, 0, 4],
  );
  const builder = createCourseRoute(course.sections[0]);
  const length = course.sections.reduce((sum, s) => sum + s.coordinates.domain.end, 0);
  builder.hold(0, 2 * length + 1);
  const readers = createCourseRouteReaders(builder.route);
  // The road continues across each lap's line: lap 2 begins where lap 1 ends, 4 m up, and lap 3 8 m.
  for (const lap of [1, 2]) {
    const line = lap * length;
    assert.ok(Math.abs(readers.height.sample(line - 1e-6) - 4 * lap) < 1e-6);
    assert.ok(Math.abs(readers.height.sample(line) - 4 * lap) < 1e-12);
  }
  assert.deepEqual(
    builder.route.occurrences.filter((o) => o.section === last).map((o) => o.heightOrigin),
    [0, 4],
  );
});

test('a ring that does not close is a circuit: each lap goes on from where the one before ends', async () => {
  const course = await startIn('sector-1', 4, 100);
  assert.equal(course.type, 'CIRCUIT');
  const builder = createCourseRoute(course.sections[0]);
  const length = course.sections.reduce((sum, s) => sum + s.coordinates.domain.end, 0);
  builder.hold(0, length + 1);
  const last = builder.route.occurrences.find((o) => o.section.id === 'sector-3');
  const again = builder.route.occurrences.find((o) => o.ordinal > 0 && o.section === course.sections[0]);
  // The second lap's entry lies where the first lap's last Section ends, 20° short of a turn, 4 m up.
  const end = pose(last.section, last.section.coordinates.domain.end, last.worldFromSection),
    start = pose(course.sections[0], 0, again.worldFromSection);
  assert.ok(Math.hypot(end.x - start.x, end.z - start.z) < 1e-9);
  assert.ok(Math.hypot(start.x, start.z) > 10);
  assert.ok(Math.abs(again.heading - course.sections[0].segments[0].start.heading - (340 * Math.PI) / 180) < 1e-9);
  assert.equal(again.heightOrigin, 4);
});

test("a start in any Section but the first, or a circuit's last, is refused", async () => {
  await assert.rejects(startIn('sector-2'), /start gate must belong to the first Section/);
});

test('from a start before the line, laps and checkpoints count from the line, as the reference run times them', async () => {
  const course = await startIn('sector-3');
  const vehicle = createRunVehicle(definitions.vehicles[0], definitions.driving);
  // The racing line along P.
  const lines = createRacingLines(
    course,
    new Map(course.sections.map((s) => [s.id, racingLineStations(s).map(() => 0)])),
  );
  const run = runCourseReference(course, vehicle, catalog, 2, lines, true);
  // Every line after the line, lap by lap; the line crossed from the grid is none.
  assert.deepEqual(
    run.events.map((e) => [e.landmarkId, e.lap]),
    [1, 2].flatMap((lap) => ['RING-CP1', 'RING-CP2', 'RING-FINISH'].map((id) => [id, lap])),
  );
  assert.equal(run.elapsedSeconds, run.events.at(-1).timeSeconds);
  assert.equal(run.metrics.recoveries, 0);
  // The run begins in the Section before the line, from its grid's last slot 60 m into it, where a FREE PLAY run alone
  // starts from its first, 150 m in.
  const [first] = run.trace;
  assert.equal(first.sectionId, 'sector-3');
  const start = first.s + course.gates.start.coordinates.domain.end;
  assert.ok(start >= 60 && start < 60 + RACING_LINE_SPACING, `${start}`);
});

test("a racing line's timing reads the race's own FINISH lines and times the run's last lap", async () => {
  const vehicle = createRunVehicle(definitions.vehicles[0], definitions.driving);
  const shapes = [
    // From a start before the line, from the entry, and on a LINEAR course.
    [await startIn('sector-3'), 2],
    [await startIn('sector-1'), 2],
    [await startIn('sector-1', 0, 120, false), 1],
  ];
  for (const [course, laps] of shapes) {
    const lines = createRacingLines(
      course,
      new Map(course.sections.map((s) => [s.id, racingLineStations(s).map(() => 0)])),
    );
    const timing = [course, lines, vehicle, definitions.vehicles, 0.9];
    const crossings = plannedCrossings(...timing);
    const line = ({ landmark, lap, s, finish }) => [landmark.id, lap, s, finish];
    // The race's FINISH lines of a run of `laps` laps, the line a start before it crosses from its grid none of them.
    assert.deepEqual(
      crossings.map((crossing) => line(crossing.line)),
      layCourseRun(course, laps)
        .race.filter((l) => l.kind === 'finish')
        .map(line),
      course.gates.start.id,
    );
    assert.equal(crossings.length, laps);
    // Its time: the last lap, from the FINISH line ending the lap before, or from rest on a run of one lap.
    assert.equal(plannedLineSeconds(...timing), crossings.at(-1).seconds - (laps === 2 ? crossings[0].seconds : 0));
  }
  assert.equal(shapes[2][0].type, 'LINEAR');
});

test('the Route start holds a vehicle rolling back past it, and the camera has room', async () => {
  const course = await startIn('sector-3');
  const scene = createCourseScene(course.sections[0], course.gates, definitions.vehicles);
  const { route } = scene.runtime;
  const rearmost = courseStartGrid(course.gates, false).at(-1);
  assert.ok(
    routePosition(route.beginning, rearmost.at.s, rearmost.l).s - cameraDistance(CAMERA_DEFINITION) >= route.start,
  );
  const entry = definitions.vehicles[0];
  const plan = fieldPlan(course, catalog.vehicles, entry.compiledVehicle.id);
  const setup = resolveRunSetup(plan, 0, createRunVehicle(entry, definitions.driving));
  const race = createCourseRace({ setup, runtime: scene.runtime });
  const idle = { steering: 0, throttle: false, brake: false };
  race.start();
  throughReady(race, idle);
  // 30 m after the Route's start, rolling backwards at 15 m/s out past it.
  const { vehicle, model } = race.player.actor;
  const s = route.start + 30;
  const surface = supportedTargetSurface(scene.world, s, 0);
  const height = model.compiledVehicle.desiredCgHeight;
  Object.assign(vehicle, {
    x: surface.point.x + surface.normal.x * height,
    y: surface.point.y + surface.normal.y * height,
    z: surface.point.z + surface.normal.z * height,
    yaw: Math.atan2(surface.horizontalTangent.x, surface.horizontalTangent.z),
    pitch: surface.gradeAngle,
    yawRate: 0,
    pitchRate: 0,
    velocityX: -surface.horizontalTangent.x * 15,
    velocityY: 0,
    velocityZ: -surface.horizontalTangent.z * 15,
  });
  vehicle.course = initializePlanCoordinateObservation(scene.world.coordinates, vehicle.x, vehicle.z, s);
  publishVehicleRenderY(vehicle, model);
  // The Route's start is a limit across the road: it pushes the vehicle back, which never passes it nor recovers.
  let nearest = Infinity;
  for (let i = 0; i < 10 * 60; i++) {
    race.advance(idle);
    nearest = Math.min(nearest, vehicle.course.s);
  }
  assert.ok(nearest > route.start, `${nearest - route.start}`);
  assert.equal(race.player.actor.recovery.recoveries, 0);
});

test("a grid stands where its slots lie in their Section, the start's lanes aside of the entry's or not", async () => {
  const entry = definitions.vehicles[0];
  const vehicleId = entry.compiledVehicle.id;
  const runVehicle = createRunVehicle(entry, definitions.driving);
  for (const start of ['sector-1', 'sector-3']) {
    const course = await startIn(start, 0, 120, true, 10);
    const grid = courseStartGrid(course.gates, false);
    const raceOf = (options) => {
      const plan = fieldPlan(course, catalog.vehicles, vehicleId, options);
      const setup = resolveRunSetup(plan, 0, runVehicle, null, { vehicleOf: () => ({ vehicle: runVehicle }) });
      const scene = createCourseScene(course.sections[0], course.gates, definitions.vehicles);
      return { scene, race: createCourseRace({ setup, runtime: scene.runtime }) };
    };
    // A vehicle at a slot stands at the slot's own point of its Section.
    const standsIn = ({ route }, actor, slot) => {
      const { beginning } = route;
      assert.equal(beginning.section, course.gates.start);
      const own = beginning.section.coordinates.toWorld(slot.at.s, slot.l, createPlanCoordinateSample());
      const point = transformPlanarPoint(beginning.worldFromSection, { x: own.x, z: own.z });
      assert.ok(Math.hypot(actor.vehicle.x - point.x, actor.vehicle.z - point.z) < 1e-6, `${start} ${slot.at.s}`);
    };
    const field = raceOf({ rivals: 3 });
    [...field.race.rivals, field.race.player].forEach((c, i) => standsIn(field.scene.runtime, c.actor, grid[i]));
    // A CHASE rival draws level with the player on the lateral of the slot beside the player's.
    const chase = raceOf({ playerSlot: 'first', chase: { seconds: 5 }, slots: [0, null] });
    const { player, rivals } = chase.race;
    chase.race.start();
    for (let step = 0; !rivals[0].present || rivals[0].actor.vehicle.course.s < player.actor.vehicle.course.s; step++) {
      assert.ok(step < 600, 'the rival passes within ten seconds');
      chase.race.advance(null);
    }
    const { beginning } = chase.scene.runtime.route;
    const beside = routePosition(beginning, grid[1].at.s, grid[1].l).l;
    assert.ok(Math.abs(rivals[0].actor.vehicle.course.l - beside) < 0.05, `${start}: ${beside}`);
  }
});
