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

test('SPORTS CARS on A REJOINED: each rival joins, goes on and parts where its entry says, and all three come back', async () => {
  // The player at 60 m/s on the racing line, from GO to the GOAL.
  const { race, scene, lanes, route, entries } = await raceOf('a');
  const events = race.rivals.map(() => []);
  // Where each rival coming in along a picture first stood off the road, and where it stood 1 s later.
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
      if (event.kind === 'join' && entries[i].appears.road)
        comings.set(i, { tick, at: { ...race.rivals[i].actor.vehicle.course } });
    }
    for (const [i, coming] of comings)
      if (tick === coming.tick + Math.round(1 / SIM_DT)) coming.after = { ...race.rivals[i].actor.vehicle.course };
  }
  assert.equal(race.outcome.status, 'GOAL');
  // The Trans Am joins in STAGE 1, goes on at STAGE 2's fork and parts at STAGE 3's first; the C4 joins at STAGE 2's
  // merge, goes on at STAGE 3's fork and parts at STAGE 4's first; the C3 joins at STAGE 3's merge, goes on at STAGE
  // 4's first fork and parts at its second; the three come back at STAGE 4's merge and go on at STAGE 5's two forks.
  assert.deepEqual(events, [
    [
      ['join', 1],
      ['fork', 2, false],
      ['fork', 3, true],
    ],
    [
      ['join', 2],
      ['fork', 3, false],
      ['fork', 4, true],
    ],
    [
      ['join', 3],
      ['fork', 4, false],
      ['fork', 4, true],
    ],
    ...[0, 1, 2].map(() => [
      ['join', 4],
      ['fork', 5, false],
      ['fork', 5, false],
    ]),
  ]);
  assert.deepEqual(
    race.rivals.map((r) => r.present),
    [false, false, false, true, true, true],
  );
  // Each coming in appears on its road's picture, beyond the road's edge, and a second later drives on the road.
  assert.equal(comings.size, 5);
  for (const [i, { at, after }] of comings) {
    const edges = (station) => {
      const o = route.at(station);
      const lanesThere = o.section.lanes.elements.filter((e) => e.kind === 'lane').map((e) => e.lane);
      const ls = lanesThere.flatMap((lane) =>
        [lane.left, lane.right].map((b) => courseBoundaryAt(b, station - o.start)),
      );
      return [Math.min(...ls) - o.lateralOrigin, Math.max(...ls) - o.lateralOrigin];
    };
    const [left, right] = edges(at.s);
    assert.ok(at.l < left - 5 || at.l > right + 5, `${entries[i].vehicle} came in at ${at.l.toFixed(1)}`);
    const [left2, right2] = edges(after.s);
    assert.ok(after.l > left2 && after.l < right2, `${entries[i].vehicle} on the road at ${after.l.toFixed(1)}`);
  }
});
