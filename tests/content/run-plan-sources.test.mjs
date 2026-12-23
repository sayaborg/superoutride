import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { compileSeriesCatalog } from '../../src/content/series-catalog.js';
import { planRun } from '../../src/race/run-plan.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';

// A run plan's diagnostic points where its series document writes the entry (audit F2): the field it plans is
// expanded (an entry running its own course's road comes in at each joining) and cut (a class of any course to its
// grid), but a diagnostic never names a place of the expanded field.
const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const { vehicles } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const pictures = await loadScreenPictures(content);
const music = await loadMusic(content, TEXT_COLUMNS);
const original = JSON.parse(
  readFileSync(new URL('../../content/series/rendezvous.series.json', import.meta.url), 'utf8'),
);
const courseIds = [...content.files.course.keys()];

/** The diagnostics of RENDEZVOUS's class `classId` on `courseId`, its document changed by `change`. */
function diagnostics(change, classId, courseId, vehicleId) {
  const document = structuredClone(original);
  change(document);
  const catalog = requireLoaded(
    compileSeriesCatalog(
      [{ id: document.id, path: 'trial.series.json', value: document, sha256: '' }],
      courseIds,
      vehicles,
      pictures,
      music,
    ),
  );
  return async () => {
    const course = await loadDeliveredCourse(content, courseId, materials);
    const runClass = catalog.seriesClass(document.id, classId);
    const result = planRun({ runClass, session: 'RACE', vehicleId, color: null }, course, vehicles, 'trial');
    assert.equal(result.ok, false);
    return { document, diagnostic: result.diagnostics[0] };
  };
}

/** The value a JSON pointer names in `document`; undefined where it names nothing. */
function pointed(document, pointer) {
  return pointer
    .split('/')
    .slice(1)
    .map((token) => token.replaceAll('~1', '/').replaceAll('~0', '~'))
    .reduce((value, key) => (value === undefined ? undefined : value[key]), document);
}

const appearing = (lane) => ({
  vehicle: 'CORVETTE_C3_1970',
  color: original.classes[1].courses[0].entries[1].color,
  start: {
    from: 'road',
    stages: { first: 1, last: 1, fork: null },
    appears: { section: 'unused', at: 0, lane, offset: 50 },
  },
  messages: null,
});

test('after entries that come in at several joinings, a diagnostic names the authored entry', async () => {
  // TOP SPEED A REJOINED: three entries each come in at several joinings; a fourth, written after them, is wrong.
  const { document, diagnostic } = await diagnostics(
    (d) => d.classes[1].courses[0].entries.push(appearing('not-a-lane')),
    'top-speed',
    'top-speed-a-rejoined',
    'RX_7_TURBO_II_1987',
  )();
  assert.match(diagnostic.path, /^\/classes\/1\/courses\/0\/entries\/4\/start\/appears\//);
  assert.notEqual(pointed(document, diagnostic.path), undefined, diagnostic.path);
});

test("an entry of its own course's road that comes in at no joining is named by its course", async () => {
  const { document, diagnostic } = await diagnostics(
    (d) => (d.classes[1].courses[0].entries[2].start.course = 'outrun-a'),
    'top-speed',
    'top-speed-a-rejoined',
    'RX_7_TURBO_II_1987',
  )();
  assert.equal(diagnostic.path, '/classes/1/courses/0/entries/2/start/course');
  assert.equal(pointed(document, diagnostic.path), 'outrun-a');
});

test("a class's own field is named where the class writes it, for every course that takes it", async () => {
  // RENDEZVOUS's OUTRUN with OUTRUN A's field written once by the class, its last entry's lane wrong.
  const { document, diagnostic } = await diagnostics(
    (d) => {
      const [outrun] = d.classes;
      outrun.entries = outrun.courses[0].entries;
      outrun.entries.at(-1).start.appears.lane = 'not-a-lane';
      for (const road of outrun.courses) delete road.entries;
    },
    'outrun',
    'outrun-a',
    'TESTAROSSA',
  )();
  assert.equal(diagnostic.path, '/classes/0/entries/7/start/appears/lane');
  assert.equal(pointed(document, diagnostic.path), 'not-a-lane');
});

test("a rival of its own course's road parts between its joinings, a fork past the next refused", async () => {
  // TOP SPEED A REJOINED's road coming in three times or more, its second joining's fork put past that joining: there
  // the first of it would still be in the run as the next came in.
  const runClass = requireLoaded(
    compileSeriesCatalog(
      [{ id: original.id, path: 'trial.series.json', value: original, sha256: '' }],
      courseIds,
      vehicles,
      pictures,
      music,
    ),
  ).seriesClass(original.id, 'top-speed');
  const course = await loadDeliveredCourse(content, 'top-speed-a-rejoined', materials);
  const planned = (course) =>
    planRun({ runClass, session: 'RACE', vehicleId: 'RX_7_TURBO_II_1987', color: null }, course, vehicles, 'trial');
  assert.ok(planned(course).ok);
  const joinings = course.gates.intervals.flatMap(({ joinings }) => joinings);
  const road = joinings.flatMap(({ courses }) => courses).find((id, _, all) => all.filter((o) => o === id).length > 2);
  const [, second, third] = joinings.filter(({ courses }) => courses.includes(road));
  const intervals = course.gates.intervals.map((interval) => ({
    ...interval,
    joinings: interval.joinings.map((j) => (j === second ? { ...j, parting: third.parting } : j)),
  }));
  const result = planned({ ...course, gates: { ...course.gates, intervals } });
  assert.equal(result.ok, false);
  assert.match(result.diagnostics[0].path, /\/course$/);
});
