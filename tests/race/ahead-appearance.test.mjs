import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { admitSeriesClass, loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { prepareRun } from '../../src/race/run-preparation.js';
import { createCourseRace } from '../../src/race/course-race.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { courseBoundaryAt } from '../../src/course/course-boundaries.js';
import { routeSectionS } from '../../src/course/course-route.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';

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
const course = await loadDeliveredCourse(content, 'outrun-a', materials);
const settings = series.seriesClass('rendezvous-in-outrun', 'a');
// RENDEZVOUS IN OUTRUN A's second rival: the 911 Turbo 3.3 of 1986, from STAGE 1 where the road comes in at COCONUT
// BEACH's fork.
const rival = settings.entries[2];
const admitted = (entry) =>
  admitSeriesClass(
    { ...settings, entries: settings.entries.map((e) => (e === rival ? entry : e)) },
    course,
    definitions.vehicles,
    'test',
  );

test('an ahead entry names a Section the run reaches in its first stage, a lane of it, and room before the next gate', () => {
  assert.ok(admitted(rival).ok);
  for (const [ahead, stages, path] of [
    [{ ...rival.ahead, section: 'nowhere' }, rival.stages, 'section'],
    [rival.ahead, { first: 2, last: 2 }, 'section'],
    [{ ...rival.ahead, lane: 'k' }, rival.stages, 'lane'],
    [{ ...rival.ahead, distance: 1000 }, rival.stages, 'distance'],
  ]) {
    const result = admitted({ ...rival, ahead, stages });
    assert.equal(result.ok, false, JSON.stringify(ahead));
    assert.match(result.diagnostics[0].path, new RegExp(`/entries/2/ahead/${path}$`));
  }
});

test('an ahead entry appears where the player enters its Section: its distance ahead, on its lane, at the player speed', async () => {
  const runClass = requireLoaded(
    admitSeriesClass({ ...settings, traffic: null }, course, definitions.vehicles, 'test'),
  );
  const request = { mode: 'RACE', vehicleId: 'TESTAROSSA', color: null };
  const setup = (await prepareRun(content, catalog, course, runClass, request, 0)).resolve(7);
  const scene = createCourseScene(course.entry, course.gates, definitions.vehicles);
  const race = createCourseRace({ setup, runtime: scene.runtime });
  race.start();
  const [, porsche, ...later] = race.rivals;
  const sectionOf = (s) => scene.runtime.route.at(s);
  let entered = null;
  for (let tick = 0; tick < 120 / SIM_DT && !porsche.present; tick++) {
    race.advance(null);
    const { s } = race.player.actor.vehicle.course;
    if (entered === null && sectionOf(s).section.id === rival.ahead.section) entered = s;
    // Until the player enters the Section it is absent, and so are the later stages' rivals.
    if (entered === null) assert.equal(porsche.present, false);
    for (const other of later) assert.equal(other.present, false);
  }
  assert.ok(porsche.present, 'the rival appears');
  const player = race.player.actor.vehicle;
  const { course: place, speed } = porsche.actor.vehicle;
  assert.ok(Math.abs(place.s - player.course.s - rival.ahead.distance) < 1e-9);
  assert.ok(Math.abs(speed - player.speed) < 1e-9);
  // On the road coming in, at its lane's centre, once that lane has room: a little after the Section's start.
  const occurrence = sectionOf(place.s);
  assert.equal(occurrence.section.id, rival.ahead.section);
  const lane = occurrence.section.lanes.elements.find((e) => e.kind === 'lane' && e.lane.id === rival.ahead.lane).lane;
  const at = routeSectionS(occurrence, place.s);
  assert.ok(Math.abs(courseBoundaryAt(lane.center, at) - occurrence.lateralOrigin - place.l) < 1e-6);
  assert.ok(courseBoundaryAt(lane.width, at) >= porsche.actor.model.compiledVehicle.footprint);
  assert.ok(player.course.s - entered < 30, `${player.course.s - entered} m into the Section`);
  // On the road coming in it keeps its lane, no course limit pushing it, until its lane is the road drivers drive's;
  // then it drives the racing line.
  assert.equal(porsche.body.driving.offset, null);
  for (let tick = 0; tick < 5 / SIM_DT; tick++) {
    const step = race.advance(null);
    assert.ok(!step.barriers.includes(porsche.id), 'a course limit pushed the rival');
  }
  assert.notEqual(porsche.body.driving.offset, null, 'the rival drives the racing line');
});
