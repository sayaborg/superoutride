import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { courseBoundaryAt } from '../../src/course/course-boundaries.js';
import { createCourseRoute } from '../../src/course/course-route.js';
import { createCourseRouteReaders } from '../../src/course/course-route-readers.js';
import { footprintsOverlap } from '../../src/race/body-contacts.js';
import { createCourseLaneField, laneMoveLength } from '../../src/race/course-lane-field.js';
import { createCourseRace } from '../../src/race/course-race.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import {
  compilePlannedDriver,
  createPlannedDriverWorkspace,
  planDriving,
  replanDue,
} from '../../src/race/planned-driver.js';
import { prepareRun } from '../../src/race/run-preparation.js';
import { laneLineOf, takeLine } from '../../src/race/vehicle-driving.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { createVehicle, placeVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { createVehicleLimits } from '../../src/vehicle/vehicle-limits.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { RING_LANE, ringDocument, withCourses } from '../course/ring-course.mjs';
import { fieldPlan } from './field-class.mjs';
import { throughReady } from './run-steps.mjs';

// CHASE H.Q. 1's lanes change in number from Section to Section, six narrowing to three before its goal.
const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const course = await loadDeliveredCourse(content, 'chase-hq-1', materials);
const WIDTH = 1.8;
const moveLength = (size) => laneMoveLength(25, size, 7);

/** The course's Route, whole, and its lane field. */
function fieldOf(course, to = Infinity) {
  const { route, hold } = createCourseRoute(course.sections[0]);
  hold(0, to);
  return { route, field: createCourseLaneField(route) };
}
const lanesAt = (route, s) =>
  route.at(s).section.lanes.elements.flatMap((element) => (element.kind === 'lane' ? [element.lane] : []));
const widthAt = (route, s, lane) => courseBoundaryAt(lanesAt(route, s)[lane].width, s - route.at(s).start);
const centreAt = (route, s, lane) =>
  courseBoundaryAt(lanesAt(route, s)[lane].center, s - route.at(s).start) - route.at(s).lateralOrigin;

test("a lane's line keeps to lanes with room for the vehicle, moving onto the next without a step", () => {
  const { route, field } = fieldOf(course);
  let moved = 0;
  for (let from = route.start; from < route.end - 1; from += 200)
    for (const [lane] of lanesAt(route, from).entries()) {
      if (field.laneCentre(from, lane, WIDTH) === null) continue;
      const line = field.laneLine(lane, from, WIDTH, moveLength);
      let before = line.at(from),
        off = false;
      for (let s = from + 1; s < Math.min(from + 1500, route.end - 1); s++) {
        const l = line.at(s);
        // The lanes themselves shift up to 0.36 m to the metre, and a move of two lanes at 25 m/s goes 0.2 m.
        assert.ok(Math.abs(l - before) < 0.6, `from ${from} m lane ${lane}: ${before} to ${l} at ${s} m`);
        before = l;
        const width = widthAt(route, s, line.lane(s));
        assert.ok(width >= WIDTH - 1e-9, `from ${from} m lane ${lane}: ${width} m wide at ${s} m`);
        off ||= Math.abs(l - centreAt(route, s, line.lane(s))) > 0.5;
      }
      if (off) moved++;
    }
  assert.ok(moved > 0, 'no lane ended');
});

test("a lane's line is the same however far the Route is laid as it is read", () => {
  const whole = fieldOf(course);
  const { route, hold } = createCourseRoute(course.sections[0]);
  hold(0, 500);
  const field = createCourseLaneField(route);
  const lanes = lanesAt(route, 0).map((_, lane) => [
    field.laneLine(lane, 0, WIDTH, moveLength),
    whole.field.laneLine(lane, 0, WIDTH, moveLength),
  ]);
  for (let s = 0; s < whole.route.end - 1; s += 5) {
    hold(s, s + 500);
    for (const [read, line] of lanes) assert.equal(read.at(s), line.at(s), `${s} m`);
  }
});

test('a lane of no width changes nothing of where a line goes, and a line crosses a median only to a lane that runs on', async () => {
  // The ring's first Section with its right lane `b` absent from 150 m to 190 m into its straight, a lane of no width
  // there and a median in between or neither.
  const width = (...knots) => [
    ...knots.slice(0, -1).map(([offset, width]) => ({ at: { joint: 's0', offset }, width })),
    { at: { joint: 'end', offset: 0 }, width: knots.at(-1) },
  ];
  const ring = (between) =>
    ringDocument((document) => {
      const [section] = document.sections;
      const [a, b] = section.lanes;
      section.lanes = [a, ...between, { ...b, width: width([0, 5], [100, 5], [150, 0], [190, 0], 5) }];
    });
  // It is there only from 180 m to 195 m.
  const closed = { kind: 'lane', id: 'closed', width: width([0, 0], [180, 0], [185, 3], [195, 0], 0) };
  const median = { kind: 'median', width: width([0, 0], [20, 2], [180, 2], 0) };
  const documents = { plain: ring([]), closed: ring([closed]), median: ring([median]), both: ring([median, closed]) };
  const delivered = withCourses(content, documents);
  const lines = {};
  for (const id of Object.keys(documents)) {
    const { route, field } = fieldOf(await loadDeliveredCourse(delivered, id, materials), 300);
    const last = lanesAt(route, 0).length - 1;
    const line = field.laneLine(last, 0, WIDTH, moveLength);
    assert.equal(line.lane(0), last, id);
    assert.equal(line.lane(170), 0, id);
    assert.ok(Math.abs(line.at(170) - centreAt(route, 170, 0)) < 1e-9, id);
    // The lane that runs on is no other's concern.
    assert.equal(field.laneLine(0, 0, WIDTH, moveLength).lane(170), 0, id);
    lines[id] = Array.from({ length: 170 }, (_, s) => line.at(s));
  }
  assert.deepEqual(lines.closed, lines.plain);
  assert.deepEqual(lines.both, lines.median);
});

/**
 * A ring with a lane line kept along it: its lane `b` ends 100 m into its first Section's straight and opens again past
 * it, and lane `a`, the second's centre lane then `b`, in the second's, so the line moves over in both on every lap.
 * `lengths` counts the readings of its moves' lengths.
 */
async function keptLine() {
  const ring = ringDocument((document) => {
    const [first, second] = document.sections;
    for (const [k, lane] of [first.lanes[1], second.lanes[0]].entries())
      lane.width = [
        ...[
          [0, 5],
          [60, 5],
          [100, 0],
          [140, 0],
          [180, 5],
        ].map(([offset, width]) => ({ at: { joint: `s${k}`, offset }, width })),
        { at: { joint: 'end', offset: 0 }, width: 5 },
      ];
    first.exit = { lane: 'b' };
    Object.assign(second, { centerLane: 'b', centerLateral: RING_LANE / 2 });
  });
  const course = await loadDeliveredCourse(withCourses(content, { ring }), 'ring', materials);
  const { route, hold } = createCourseRoute(course.sections[0]);
  hold(0, 500);
  const field = createCourseLaneField(route);
  const read = { lengths: 0 };
  const counted = (size) => {
    const length = moveLength(size);
    return { valueOf: () => (read.lengths++, length) };
  };
  const lap = course.sections.reduce((sum, section) => sum + section.coordinates.domain.end, 0);
  const line = field.laneLine(0, 0, WIDTH, counted);
  // Along the road to lap `laps`, forward or back, the Route held about each place on the way.
  let at = 0;
  const along = (laps) => {
    for (const to = laps * lap; at !== to;) {
      at = at < to ? Math.min(to, at + 400) : Math.max(to, at - 400);
      hold(at - 200, at + lap + 900);
      line.at(at);
    }
  };
  return { route, along, lap, line, read };
}

test('a lane line kept through thousands of laps runs as on its first ones, there and back', async () => {
  const { route, along, lap, line } = await keptLine();
  const over = (laps) => {
    along(laps);
    return Array.from({ length: Math.floor(lap) }, (_, m) => [line.at(laps * lap + m), line.lane(laps * lap + m)]);
  };
  const early = over(2);
  const between = early.filter(([l, lane], m) => Math.abs(l - centreAt(route, 2 * lap + m, lane)) > 0.01).length;
  assert.ok(between > 50, `on its way between lanes over ${between} m of a lap`);
  assert.deepEqual(new Set(early.map(([, lane]) => lane)), new Set([0, 1]));
  for (const laps of [1000, 2])
    over(laps).forEach(([l, lane], m) => {
      assert.equal(lane, early[m][1], `lap ${laps}, ${m} m`);
      assert.ok(Math.abs(l - early[m][0]) < 1e-6, `lap ${laps}, ${m} m: ${l}, not ${early[m][0]}`);
    });
});

test('a lane line reads the moves about a place alone, however many it has passed', async () => {
  const { along, lap, line, read } = await keptLine();
  const readings = (laps) => {
    along(laps);
    read.lengths = 0;
    for (let m = 0; m < 400; m += 10) line.at(laps * lap + m);
    return read.lengths;
  };
  const early = readings(2);
  assert.ok(early > 0, 'no move read');
  assert.equal(readings(1000), early);
});

test('a driver plans anew along a lane line that road newly laid moves over', async () => {
  // The ring's lane `b` ends 12 m into its second Section, so the move out of it begins in the first.
  const ring = ringDocument((document) => {
    document.sections[1].lanes[1].width = [
      ...[
        [0, 5],
        [12, 0],
        [100, 5],
      ].map(([offset, width]) => ({ at: { joint: 's1', offset }, width })),
      { at: { joint: 'end', offset: 0 }, width: 5 },
    ];
  });
  const course = await loadDeliveredCourse(withCourses(content, { ring }), 'ring', materials);
  const seam = course.sections[0].coordinates.domain.end;
  const { route, hold } = createCourseRoute(course.sections[0]);
  hold(0, seam);
  const readers = createCourseRouteReaders(route);
  const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
  const entry = definitions.vehicles.find(({ compiledVehicle }) => compiledVehicle.id === 'TESTAROSSA');
  const model = createVehicleModel(createRunVehicle(entry, definitions.driving), SIM_DT);
  const driver = compilePlannedDriver(model, createVehicleLimits(model), 1, 80);
  const line = createCourseLaneField(route).laneLine(1, 0, WIDTH, moveLength);
  const from = seam - 160;
  const kept = createPlannedDriverWorkspace();
  const plan = (s, ws) => {
    const car = createVehicle(model, readers, { s, l: line.at(s), initialSpeed: 60 });
    planDriving(readers, car, driver, line.at, ws, route, true);
    const cells = Array.from(ws.segmentCells.subarray(1, ws.count + 1));
    return {
      stations: Array.from(ws.stations.subarray(0, ws.count + 1)),
      speeds: Array.from(ws.free.subarray(0, ws.count + 1)),
      ...Object.fromEntries(
        ['x', 'z', 'lengths', 'chords', 'curvatures', 'grips', 'rollings'].map((column) => [
          column,
          cells.map((i) => ws[column][i]),
        ]),
      ),
    };
  };
  assert.ok(replanDue(kept, line.at, from), 'its phase');
  const before = plan(from, kept);
  assert.ok(!replanDue(kept, line.at, from + 4), 'its held plan serves it');
  hold(0, seam + 1);
  assert.ok(replanDue(kept, line.at, from + 8), 'its held plan runs along where the line was');
  const after = plan(from + 8, kept);
  assert.deepEqual(after, plan(from + 8, createPlannedDriverWorkspace()));
  // Within the road it had planned over already.
  const moved = before.stations.slice(1).filter((s, k) => {
    const at = after.stations.indexOf(s, 1) - 1;
    return at >= 0 && Math.abs(after.x[at] - before.x[k]) > 0.1;
  });
  assert.ok(moved.length > 3, `${moved.length} cells moved`);
});

test('of two abreast where a lane ends the front one goes on and the other waits, and neither stops', async () => {
  const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
  const catalog = { vehicles: definitions.vehicles, driving: definitions.driving, materials };
  const plan = fieldPlan(course, definitions.vehicles, 'TESTAROSSA', { rivals: 2 });
  const setup = (await prepareRun(content, catalog, plan)).resolve(0);
  // The first lane that ends, and where the line from it and the line from the lane it moves onto come together.
  const { route, field } = fieldOf(course);
  const [ending, at] = lanesAt(route, 200)
    .map((_, lane) => {
      const line = field.laneLine(lane, 200, WIDTH, moveLength);
      for (let s = 201; s < route.end - 1; s++)
        if (Math.abs(line.at(s) - centreAt(route, s, line.lane(s))) > 0.5) return [lane, s];
      return [lane, Infinity];
    })
    .sort((a, b) => a[1] - b[1])[0];
  const onto = field.laneLine(ending, 200, WIDTH, moveLength).lane(at + 60);
  for (const [front, back] of [
    ['ending', 'running on'],
    ['running on', 'ending'],
  ]) {
    const scene = createCourseScene(course.sections[0], course.gates, definitions.vehicles);
    const race = createCourseRace({ setup, runtime: scene.runtime });
    race.start();
    throughReady(race);
    const from = at - 60;
    scene.runtime.refresh(from - 100, from + 100);
    // The lane the other runs in is the one the ending lane's line is on past the end, here.
    const running = lanesAt(route, from).findIndex(
      (_, lane) => lane !== ending && field.laneLine(lane, from, WIDTH, moveLength).lane(at + 60) === onto,
    );
    const cars = Object.fromEntries(
      [front, back].map((name, k) => {
        const rival = race.rivals[k],
          { body } = rival;
        const s = from - 3 * k;
        const line = laneLineOf(race.laneField, body.driving.driver, name === 'ending' ? ending : running, s);
        const l = line.at(s);
        placeVehicle(scene.runtime.readers, body.vehicle, body.model, { s, l, turn: 0, speed: 25 });
        Object.assign(body.previous, { s, l });
        takeLine(body.driving, line, s, l);
        return [name, rival];
      }),
    );
    const player = race.player.body;
    placeVehicle(scene.runtime.readers, player.vehicle, player.model, { s: from - 60, l: 0, turn: 0, speed: 0 });
    Object.assign(player.previous, { s: from - 60, l: 0 });
    const footprint = ({ vehicle, model }) => ({
      s: vehicle.course.s,
      l: vehicle.course.l,
      length: model.compiledVehicle.footprint,
      width: model.compiledVehicle.footprint,
    });
    let slowest = Infinity;
    for (let step = 0; step * SIM_DT < 8; step++) {
      race.advance({ steering: 0, throttle: false, brake: true });
      assert.ok(
        !footprintsOverlap(footprint(cars.ending.body), footprint(cars['running on'].body)),
        `${front} in front: they meet`,
      );
      slowest = Math.min(slowest, ...Object.values(cars).map(({ body }) => body.vehicle.speed));
    }
    assert.ok(cars[front].body.vehicle.course.s > cars[back].body.vehicle.course.s, `${front} in front fell behind`);
    assert.ok(slowest > 5, `${front} in front: one slowed to ${slowest} m/s`);
    assert.ok(Math.min(...Object.values(cars).map(({ body }) => body.vehicle.course.s)) > at + 60);
  }
});
