import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { admitSeriesClass, classOnCourse, loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { prepareRun } from '../../src/race/run-preparation.js';
import { createCourseRace } from '../../src/race/course-race.js';
import { createCourseLaneField, LINE } from '../../src/race/course-lane-field.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { courseBoundaryAt } from '../../src/course/course-boundaries.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';
import { placeVehicle } from '../../src/vehicle/physics/vehicle-physics.js';

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const catalog = { vehicles: definitions.vehicles, driving: definitions.driving, materials };
const series = await loadSeriesCatalog(
  content,
  definitions.vehicles,
  await loadScreenPictures(content),
  await loadMusic(content, TEXT_COLUMNS),
);
const RX_7 = 'RX_7_TURBO_II_1987';

/** RENDEZVOUS's SPORTS CARS on TOP SPEED `road` REJOINED without traffic, seed 1, started. */
async function raceOf(road) {
  const course = await loadDeliveredCourse(content, `top-speed-${road}-rejoined`, materials);
  const settings = classOnCourse(series.seriesClass('rendezvous', 'top-speed'), course, RX_7, definitions.vehicles);
  const runClass = requireLoaded(
    admitSeriesClass({ ...settings, traffic: null }, course, definitions.vehicles, 'test'),
  );
  const request = { mode: 'RACE', vehicleId: RX_7, color: null };
  const setup = (await prepareRun(content, catalog, course, runClass, request, 0)).resolve(1);
  const scene = createCourseScene(course.entry, course.gates, definitions.vehicles);
  const race = createCourseRace({ setup, runtime: scene.runtime });
  race.start();
  const lanes = createCourseLaneField(scene.runtime.route, setup.racingLines);
  return { race, scene, lanes, route: scene.runtime.route, entries: settings.entries.slice(1) };
}

/** Each rival's events, from GO to the GOAL, and where each one meeting the player at a merge first stood. */
async function runOf(road) {
  // The player at 60 m/s on the racing line, from GO to the GOAL.
  const { race, scene, lanes, route, entries } = await raceOf(road);
  const events = race.rivals.map(() => []);
  const comings = new Map();
  let s = null;
  for (let tick = 0; tick < 1200 / SIM_DT && race.outcome.status !== 'GOAL'; tick++) {
    if (race.outcome.status === 'RUNNING') {
      s = (s ?? race.player.actor.vehicle.course.s) + 60 * SIM_DT;
      const { body } = race.player;
      placeVehicle(scene.runtime.readers, body.vehicle, body.model, {
        s,
        l: lanes.targetL(s, { lane: LINE, at: 0 }),
        turn: 0,
        speed: 60,
      });
      body.previous.s = s;
      body.previous.l = body.vehicle.course.l;
    }
    race.advance(null);
    for (const event of race.presenceEvents) {
      const i = race.rivals.findIndex((r) => r.id === event.competitorId);
      events[i].push(event.kind === 'join' ? ['join', race.stage] : ['fork', race.stage, event.leaves]);
      if (event.kind === 'join')
        comings.set(i, { ...race.rivals[i].actor.vehicle.course, player: race.player.actor.vehicle.course.s });
    }
  }
  assert.equal(race.outcome.status, 'GOAL');
  assert.deepEqual(
    race.rivals.map((r) => r.present),
    [false, false, false, true, true, true],
  );
  return { events, comings, route, entries };
}

// The Trans Am joins in STAGE 1 and parts at STAGE 3's first fork; the C4 joins at STAGE 2's merge and parts at STAGE
// 4's first fork; the C3 joins at STAGE 3's last merge and parts at STAGE 4's second; at STAGE 4's merges the three come
// back, the C3 where it left, at the first, and the Trans Am and the C4 at the last, and go on at STAGE 5's two forks.
// Each goes on at every fork before the one it parts at: STAGE 3 forks once for A and B, twice for C and D.
const onward = (stage, n) => Array.from({ length: n }, () => ['fork', stage, false]);
for (const [road, third] of [
  ['a', 1],
  ['b', 1],
  ['c', 2],
  ['d', 2],
])
  test(`SPORTS CARS on ${road.toUpperCase()} REJOINED: each rival joins in a merge's lanes, goes on and parts where its entry says`, async () => {
    const { events, comings, route, entries } = await runOf(road);
    assert.deepEqual(events, [
      [['join', 1], ...onward(2, 1), ['fork', 3, true]],
      [['join', 2], ...onward(3, third), ['fork', 4, true]],
      [['join', 3], ...onward(4, 1), ['fork', 4, true]],
      ...[0, 1, 2].map(() => [['join', 4], ...onward(5, 2)]),
    ]);
    // Each appears on its lane of the road, the merge's lane on the side its road came in by.
    for (const [i, at] of comings) {
      const o = route.at(at.s);
      const lane = o.section.lanes.elements.find(
        (e) => e.kind === 'lane' && e.lane.id === entries[i].appears.lane,
      ).lane;
      const [left, right] = [lane.left, lane.right].map((b) => courseBoundaryAt(b, at.s - o.start) - o.lateralOrigin);
      assert.ok(at.l > left && at.l < right, `${entries[i].vehicle} came in at ${at.l.toFixed(1)}, not in its lane`);
      if (i === 0) continue;
      // At a merge, the lane is one the road coming in brings, widening from nothing in its Section: the Section
      // before has none of its name. It comes in its offset ahead of the player where that lane first holds it, its
      // width there no more than a car's.
      const name = entries[i].appears.lane;
      const occurrence = route.occurrences.find((r) => r.section.id === entries[i].appears.section);
      const before = route.occurrences[occurrence.ordinal - 1].section.lanes.elements;
      assert.ok(!before.some((e) => e.kind === 'lane' && e.lane.id === name), `${name} runs before its Section`);
      assert.ok(Math.abs(at.s - at.player - entries[i].appears.offset) < 0.05);
      const width = courseBoundaryAt(lane.width, at.s - o.start);
      assert.ok(width < 2.1, `${entries[i].vehicle} came in where its lane is ${width.toFixed(2)} m wide`);
    }
  });
