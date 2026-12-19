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
import { createCourseScene } from '../../src/view/course-scene.js';
import { courseBoundaryAt } from '../../src/course/course-boundaries.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';
import { createVehicle, placeVehicle } from '../../src/vehicle/physics/vehicle-physics.js';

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
const course = await loadDeliveredCourse(content, 'outrun-d', materials);
const rendezvous = series.seriesClass('rendezvous-in-outrun', 'outrun');

test('a vehicle placed off its physics stands on the plan and profile, heading its turn off the plan, at its speed', async () => {
  const settings = classOnCourse(rendezvous, course, 'TESTAROSSA', definitions.vehicles);
  const runClass = requireLoaded(admitSeriesClass({ ...settings, traffic: null }, course, definitions.vehicles, 't'));
  const request = { mode: 'RACE', vehicleId: 'TESTAROSSA', color: null };
  const setup = (await prepareRun(content, catalog, course, runClass, request, 0)).resolve(1);
  const scene = createCourseScene(course.entry, course.gates, definitions.vehicles);
  const { model, vehicle: grid } = createCourseRace({ setup, runtime: scene.runtime }).player.actor;
  const { s, l } = grid.course;
  const vehicle = createVehicle(model, scene.runtime.readers, { s, l, initialSpeed: 0 });
  const along = vehicle.yaw;
  // 30 m across, beyond any material: no surface is needed.
  placeVehicle(scene.runtime.readers, vehicle, model, { s, l: l + 30, turn: 0.4, speed: 30 });
  assert.deepEqual([vehicle.course.s, vehicle.course.l], [s, l + 30]);
  assert.ok(Math.abs(vehicle.yaw - along - 0.4) < 1e-9, `${vehicle.yaw} against ${along}`);
  assert.ok(Math.abs(vehicle.speed - 30) < 1e-9);
  // Along its heading, but for the grid's slight grade (about 1 mrad on COCONUT BEACH).
  assert.ok(Math.abs(vehicle.longitudinalSpeed - 30) < 1e-4);
});

test("a rival at its last stage's parting goes on along the road not taken's picture, out of contact, and leaves", async () => {
  // RENDEZVOUS IN OUTRUN D without traffic, seed 1: the 911 Turbo, stage 2's rival, comes to GATEWAY's fork. A rival
  // goes on along the picture only while the player sees it, so from its appearance until it reaches the picture the
  // test keeps the player 30 m behind it on the player's own path at its speed (as the recovery tests place a vehicle
  // alongside); the run driver drives the player before and after.
  const settings = classOnCourse(rendezvous, course, 'TESTAROSSA', definitions.vehicles);
  const runClass = requireLoaded(admitSeriesClass({ ...settings, traffic: null }, course, definitions.vehicles, 't'));
  const request = { mode: 'RACE', vehicleId: 'TESTAROSSA', color: null };
  const setup = (await prepareRun(content, catalog, course, runClass, request, 0)).resolve(1);
  const scene = createCourseScene(course.entry, course.gates, definitions.vehicles);
  const race = createCourseRace({ setup, runtime: scene.runtime });
  race.start();
  const rival = race.rivals.find((r) => r.actor.model.compiledVehicle.id === '911_TURBO_3_3_1986');
  const route = scene.runtime.route;
  const along = [];
  let appeared = false;
  const behind = 30;
  let reached = false;
  const presence = [];
  for (let tick = 0; tick < 400 / SIM_DT && !(appeared && !rival.present); tick++) {
    if (rival.present && !reached) {
      const { body } = race.player;
      const s = rival.actor.vehicle.course.s - behind;
      placeVehicle(scene.runtime.readers, body.vehicle, body.model, {
        s,
        l: body.driving.target(s),
        turn: 0,
        speed: rival.actor.vehicle.speed,
      });
      // Placed, it swept nothing to get there.
      body.previous.s = s;
      body.previous.l = body.vehicle.course.l;
    }
    const step = race.advance(null);
    presence.push(...race.presenceEvents);
    reached ||= rival.present && route.at(rival.actor.vehicle.course.s)?.section.id === 'gateway-right';
    appeared ||= rival.present;
    if (!rival.present) continue;
    const { s, l } = rival.actor.vehicle.course;
    const occurrence = route.at(s);
    const parting = course.gates.intervals.find((i) => i.section === occurrence.section)?.partings[0];
    if (!parting || occurrence.section.id !== 'gateway-right') continue;
    // On the picture: its native lateral, the picture's middle there, and whether a course limit pushed it.
    const at = s - occurrence.start;
    const edges = occurrence.section.boundaries.filter((b) => b.id.startsWith('leaving-'));
    const ls = edges.map((b) => courseBoundaryAt(b, at));
    along.push({
      at,
      l: l + occurrence.lateralOrigin,
      middle: (Math.min(...ls) + Math.max(...ls)) / 2,
      pushed: step.barriers.includes(rival.id),
    });
  }
  assert.ok(appeared && !rival.present, 'the rival appeared and left');
  // The rival joined as it appeared on the road and reached its fork first, each once, after stage 1's rival had done
  // both; the grid's TESTAROSSA, the player, neither.
  const first = race.rivals.find((r) => r.actor.model.compiledVehicle.id === 'TURBO_ESPRIT_1984');
  assert.deepEqual(
    presence.map(({ competitorId, kind }) => [competitorId, kind]),
    [
      [first.id, 'join'],
      [first.id, 'fork'],
      [rival.id, 'join'],
      [rival.id, 'fork'],
    ],
  );
  assert.equal(presence[3].ahead, true);
  assert.ok(along.length > 10, `${along.length} steps along the picture`);
  // GATEWAY's fork on D takes the right: the road not taken, and the rival, go off to the left.
  const last = along.at(-1);
  assert.ok(last.at > 35, `left ${last.at.toFixed(1)} m past the parting`);
  assert.ok(last.l < -15, `${last.l.toFixed(1)} m across`);
  // It closes on the picture's middle, on which it ends, and nothing pushes it.
  assert.ok(Math.abs(last.l - last.middle) < 1, `${(last.l - last.middle).toFixed(2)} m off the middle`);
  assert.ok(along.every((p) => !p.pushed));
  // It moves off across, as along the picture.
  assert.ok(last.l < along[0].l - 15);
});
