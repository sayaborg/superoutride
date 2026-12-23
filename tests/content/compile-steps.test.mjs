import assert from 'node:assert/strict';
import test from 'node:test';
import { compileContent, compileRunInputs, deliverContent } from '../../tools/authoring/compile-content.ts';
import { recordingStore, storeAsRecorded } from '../../tools/authoring/recorded-store.ts';
import { planMeasurement } from '../../tools/authoring/measurement-plan.ts';
import { createLayeredStore } from '../../tools/authoring/layered-store.ts';
import { openContentToRead } from '../../tools/node/node-content-store.ts';
import { COURSE_TEXTS_PATH } from '../../src/content/course-texts.js';
import { runVehicleSha256, createRunVehicle } from '../../src/content/run-vehicle.js';

const COURSE = 'enduro-racer',
  SERIES = 'arcade-tribute-enduro-racer';
const SELECTION_PATH = 'front-end/selection.json';

const saved = openContentToRead('a test').store;
const readJson = async (path) => JSON.parse(new TextDecoder().decode(await saved.read(path)));
const bytes = (value) => new TextEncoder().encode(`${JSON.stringify(value, null, 2)}\n`);

/** The authored content of one course and the one series that runs it, with `changes` over it: small enough to compile twice. */
async function slice(changes = []) {
  const selection = await readJson(SELECTION_PATH);
  selection.series = [SERIES];
  const layered = createLayeredStore(saved, new Map([[SELECTION_PATH, bytes(selection)], ...changes]));
  const kept = {
    courses: [`${COURSE}.course.json`],
    'originals/courses': [`${COURSE}.course.json`],
    series: [`${SERIES}.series.json`],
    'course-sounds': [`${COURSE}.json`],
  };
  return {
    ...layered,
    list: async (directory) => {
      const names = await layered.list(directory);
      return directory in kept ? names.filter((name) => kept[directory].includes(name)) : names;
    },
    // Each course's measured products are named for it.
    paths: async (directory) =>
      (await layered.paths(directory)).filter(
        (path) => !path.startsWith('measured/') || [`${COURSE}.json`, 'default.json'].includes(path.split('/').at(-1)),
      ),
  };
}

/** The slice with its course's description reworded. */
async function reworded() {
  const texts = await readJson(COURSE_TEXTS_PATH);
  texts.courses.find((entry) => entry.id === COURSE).description = 'Reworded.';
  return slice([[COURSE_TEXTS_PATH, bytes(texts)]]);
}

const compiled = (result) => {
  assert.ok(result.ok, JSON.stringify(result.diagnostics));
  return result.value;
};
const store = await slice();
const { store: recording, record: recorded } = recordingStore(store);
const whole = await deliverContent(recording);

test('the content is the delivery short of its measured products; a stale one ends the delivery alone', async () => {
  const { content, files } = compiled(whole);
  const measured = ['racing-line', 'reference-times', 'engine-loudness'];
  assert.deepEqual(
    content.files,
    files.filter((file) => !measured.includes(file.kind)),
  );
  assert.ok(files.length > content.files.length);
  // Racing lines of another procedure are stale: the delivery ends, and the content, which reads none, does not.
  const path = `measured/racing-lines/${COURSE}.json`;
  const stale = await slice([[path, bytes({ ...(await readJson(path)), procedureSha256: '0'.repeat(64) })]]);
  const ended = await deliverContent(stale);
  // It says what the plan does, of every product not kept: the lines, and the times of the runs that drive them.
  const { products } = await planMeasurement(stale, content);
  assert.deepEqual(
    [ended.ok, ended.diagnostics.map(({ code, document, path }) => [code, document, path])],
    [
      false,
      products
        .filter(({ decision }) => decision !== 'keep')
        .map(({ path, at }) => ['measurement_stale', `content/${path}`, at]),
    ],
  );
  assert.equal(ended.diagnostics[0].document, `content/${path}`);
  assert.deepEqual(compiled(await compileContent(stale)).files, content.files);
});

test('what a run of a course reads is that course and the vehicles of the content', async () => {
  const { content } = compiled(whole);
  const inputs = compiled(await compileRunInputs(store, [COURSE]));
  assert.deepEqual(
    inputs.courses.map((course) => [course.id, course.identity.buildSha256]),
    content.courses.map((course) => [course.id, course.identity.buildSha256]),
  );
  const vehicles = ({ definitions }) =>
    Promise.all(definitions.vehicles.map((entry) => runVehicleSha256(createRunVehicle(entry, definitions.driving))));
  assert.deepEqual(await vehicles(inputs), await vehicles(content));
});

test('a course refused in the whole content is refused alike alone, at the same place', async () => {
  const path = `originals/courses/${COURSE}.course.json`;
  const car = { vehicle: 'NO_SUCH_CAR', palette: 'red', lateral: -10, to: 10 },
    place = { at: { joint: 's0', offset: 200 }, near: { meters: 100, along: 0, across: 5, up: 0 } };
  for (const [code, at, breakSection] of [
    ['invalid_lane', '/sections/0/lanes', ({ plan }) => (plan.find(({ kind }) => kind === 'arc').radius = 5)],
    ['asset_missing', undefined, ({ sprites }) => (sprites[0].image = 'no-such-image')],
    ['unresolved_reference', '/sections/0/strips/0/material', ({ strips }) => (strips[0].material = 'no-such')],
    ['unresolved_reference', '/sections/0/crossings', ({ crossings }) => crossings.push({ ...car, ...place })],
  ]) {
    const document = await readJson(path);
    breakSection(document.sections[0]);
    const broken = await slice([[path, bytes(document)]]);
    const alone = await compileRunInputs(broken, [COURSE]);
    assert.equal(alone.ok, false);
    assert.deepEqual([alone.diagnostics[0].code, alone.diagnostics[0].path], [code, at]);
    assert.deepEqual(alone, await compileContent(broken));
  }
});

test('every vehicle a class offers is planned on its course, not its first alone (T10)', async () => {
  const path = `series/${SERIES}.series.json`,
    series = await readJson(path);
  const [offered] = series.classes;
  // The player's own vehicle alone on the grid: a bike starts from the bike grid; a car would send the class's bike to it.
  offered.vehicles = [offered.vehicles[0], 'TESTAROSSA'];
  offered.entries = [{ ...offered.entries[0], vehicle: null, color: null }];
  offered.fixedColors = false;
  const { ok, diagnostics } = await compileContent(await slice([[path, bytes(series)]]));
  assert.deepEqual(
    [ok, diagnostics?.[0].document, diagnostics?.[0].path],
    [false, `content/${path}`, '/classes/0/vehicles/0'],
  );
});

test('a compile takes only the content it is recorded against', async () => {
  // The same files: what a run of the course reads compiles, though one it does not read is another.
  compiled(await compileRunInputs(storeAsRecorded(await reworded(), recorded), [COURSE]));
  // A vehicle's settings changed since: the compile ends rather than measuring them.
  const path = 'driving/default.json';
  const edited = await slice([[path, bytes({ ...(await readJson(path)), notes: 'changed' })]]);
  await assert.rejects(compileRunInputs(storeAsRecorded(edited, recorded), [COURSE]), new RegExp(path));
  // A record is of one content: what changes while it is made is refused.
  let version = 0;
  const changing = recordingStore({ ...store, read: async () => bytes(version++) }).store;
  await changing.read(path);
  await assert.rejects(changing.read(path), new RegExp(path));
});
