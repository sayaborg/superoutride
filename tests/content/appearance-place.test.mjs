import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { planRun } from '../../src/race/run-plan.js';
import { withOffer } from '../race/field-class.mjs';
import { appearancePlace, layCourseRun } from '../../src/course/course-run.js';
import { laneOpening } from '../../src/course/course-lanes.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';

// Content compilation admits an appearance by the place the race finds for it (`appearancePlace`): on a circuit an
// entry may appear in a later lap's stage, on that lap's occurrence of its Section (audit P1-04).
const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const { vehicles } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const series = await loadSeriesCatalog(
  content,
  vehicles,
  await loadScreenPictures(content),
  await loadMusic(content, TEXT_COLUMNS),
);
const course = await loadDeliveredCourse(content, 'tsukuba', materials);
// CLUBMAN's PRODUCTION 750 on TSUKUBA, five laps of three stages each, its first entry appearing on the road.
const settings = series.seriesClass('clubman', 'production-750');
const appearing = (stages, appears) =>
  planRun(
    {
      runClass: withOffer(settings, 'tsukuba', ({ entries }) => ({
        entries: entries.map((entry, i) =>
          i === 0
            ? {
                ...entry,
                start: { from: 'road', stages, appears: { section: 'sector-1', lane: 'a', offset: 100, ...appears } },
              }
            : entry,
        ),
      })),
      session: 'RACE',
      vehicleId: 'VFR750R',
      color: null,
    },
    course,
    vehicles,
    'trial',
  );

test('an appearance in a later lap is admitted on that lap and placed where the race places it', () => {
  for (const first of [1, 4, 13]) {
    const result = appearing({ first, last: 15, fork: null }, { at: 30 });
    assert.equal(result.ok, true, `STAGE ${first}: ${JSON.stringify(result.diagnostics)}`);
    const { route, lines } = layCourseRun(course, settings.laps);
    const place = appearancePlace(route, lines, { section: 'sector-1', at: 30, lane: 'a' }, first, 1);
    assert.equal(lines.stageAt(place.occurrence.start), first);
    assert.equal(place.occurrence.section.id, 'sector-1');
  }
});

test('an appearance without a place in its stage is refused where it is written', () => {
  const refused = (stages, appears, field) => {
    const result = appearing(stages, appears);
    assert.equal(result.ok, false);
    assert.match(result.diagnostics[0].path, new RegExp(`/entries/0/start/appears/${field}$`));
  };
  // SECTOR 1 begins no stage that is not a lap's first.
  refused({ first: 2, last: 15, fork: null }, { at: 30 }, 'section');
  refused({ first: 4, last: 15, fork: null }, { at: 30, lane: 'z' }, 'lane');
  // Past the stage's next race line.
  refused({ first: 4, last: 15, fork: null }, { at: 1e6 }, 'at');
});

test("an appearance lies within its Section: from its start up to its end, which is the next Section's", async () => {
  const outrun = await loadDeliveredCourse(content, 'outrun-a', materials);
  const { route, lines } = layCourseRun(outrun, 1);
  // A Section whose end lies more than 5 m short of the next race line, so that only its end bounds the place.
  const occurrence = route.occurrences.find((o) => lines.after(o.start)?.s > o.end + 5);
  const { id, lanes } = occurrence.section,
    length = occurrence.section.coordinates.domain.end,
    lane = lanes.elements.find((e) => e.kind === 'lane').lane.id;
  const place = (at) => appearancePlace(route, lines, { section: id, at, lane }, lines.stageAt(occurrence.start), 1);
  const before = place(length - 1e-3);
  assert.equal(before.occurrence, occurrence);
  assert.equal(route.at(before.opening), occurrence);
  // At its end, 5 m past it, far out and before its start: none.
  for (const at of [length, length + 5, 1e6, -1e-3]) {
    const outside = place(at);
    assert.equal(outside.field, 'at', `${at}`);
    assert.match(outside.reason, /not within/);
  }
  // Admission refuses it where it is written.
  const sector = course.sections[0].coordinates.domain.end;
  const result = appearing({ first: 1, last: 15, fork: null }, { at: sector });
  assert.equal(result.ok, false);
  assert.match(result.diagnostics[0].path, /\/entries\/0\/start\/appears\/at$/);
  assert.match(result.diagnostics[0].message, /not within/);
});

test('a lane opens before its end, and a Section of no length has no place', () => {
  const lane = {
    vertices: [
      { at: { s: 0 }, l: 0 },
      { at: { s: 10 }, l: 4 },
    ],
  };
  const opening = (from, to, vehicle) => laneOpening(lane, from, to, vehicle);
  // The lane is 2 m wide at 5 m: a vehicle 2 m wide opens there within [0, 10), not at or past a 5 m end.
  assert.equal(opening(0, 10, 2), 5);
  assert.equal(opening(0, 5, 2), null);
  assert.equal(opening(0, 5.001, 2) !== null, true);
  assert.equal(opening(3, 3, 0), null);
});
