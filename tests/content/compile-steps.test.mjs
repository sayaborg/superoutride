import assert from 'node:assert/strict';
import test from 'node:test';
import { compileContent, compileRunInputs, deliverContent } from '../../tools/authoring/compile-content.ts';
import { planMeasurement } from '../../tools/authoring/measure.ts';
import { ENGINE_LOUDNESS_PATH } from '../../tools/authoring/engine-loudness.ts';
import { createLayeredStore } from '../../tools/authoring/layered-store.ts';
import { createNodeContentStore } from '../../tools/node/node-content-store.ts';
import { COURSE_TEXTS_PATH } from '../../src/content/course-texts.js';
import { runVehicleSha256, createRunVehicle } from '../../src/content/run-vehicle.js';

const COURSE = 'enduro-racer',
  SERIES = 'arcade-tribute-enduro-racer';
const SELECTION_PATH = 'front-end/selection.json';

const saved = createNodeContentStore();
const readJson = async (path) => JSON.parse(new TextDecoder().decode(await saved.read(path)));
const bytes = (value) => new TextEncoder().encode(`${JSON.stringify(value, null, 2)}\n`);

/** The authored content of one course and the one series that runs it, with `changes` over it: small enough to compile whole twice. */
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
/** The names of the stages of `result` that ran: one taken from the compile before shares its value. */
const ran = (result, before) =>
  [...result.stages].filter(([name, stage]) => stage.value !== before.stages.get(name)?.value).map(([name]) => name);

const store = await slice();
const whole = await deliverContent(store);

test('a reworded description compiles again only the course index, and delivers what a whole compile does', async () => {
  compiled(whole);
  const edited = await reworded();
  const again = await deliverContent(edited, { previous: whole });
  const fresh = await deliverContent(edited);
  assert.deepEqual(ran(again, whole), ['course-index']);
  const [ours, theirs] = [compiled(again).files, compiled(fresh).files];
  const name = ({ kind, id }) => `${kind} ${id}`;
  assert.deepEqual(ours.map(name), theirs.map(name));
  assert.deepEqual(ours.filter((file, i) => Buffer.compare(file.bytes, theirs[i].bytes) !== 0).map(name), []);
});

test('the content is the delivery short of its measured products; a stale one ends the delivery and not the content', async () => {
  const { content, files } = compiled(whole);
  const measured = ['racing-line', 'reference-times', 'engine-loudness'];
  assert.deepEqual(
    content.files,
    files.filter((file) => !measured.includes(file.kind)),
  );
  assert.ok(files.length > content.files.length);
  // Racing lines of another procedure are stale: the delivery ends, its content does not.
  const path = `measured/racing-lines/${COURSE}.json`;
  const stale = await slice([[path, bytes({ ...(await readJson(path)), procedureSha256: '0'.repeat(64) })]]);
  const ended = await deliverContent(stale, { previous: whole });
  assert.deepEqual([ended.ok, ended.diagnostics.map(({ code }) => code)], [false, ['measurement_stale']]);
  assert.deepEqual(ended.content.files, content.files);
  // The content alone reads no measured product.
  const short = await compileContent(stale, { previous: whole });
  assert.deepEqual(ran(short, whole), []);
  assert.ok(!short.stages.has('measured'));
});

test('what a run of a course reads is the course and the vehicles of the content, and no more is compiled', async () => {
  const { content } = compiled(whole);
  const run = await compileRunInputs(store, [COURSE]);
  const inputs = compiled(run);
  assert.deepEqual(
    inputs.courses.map((course) => [course.id, course.identity.buildSha256]),
    content.courses.map((course) => [course.id, course.identity.buildSha256]),
  );
  const vehicles = ({ definitions }) =>
    Promise.all(definitions.vehicles.map((entry) => runVehicleSha256(createRunVehicle(entry, definitions.driving))));
  assert.deepEqual(await vehicles(inputs), await vehicles(content));
  assert.deepEqual(
    [...run.stages.keys()].filter((name) => !name.startsWith('course:')),
    ['places', 'sprites', 'materials', 'audio', 'engine-sounds', 'definitions'],
  );
});

test('a vehicle removed leaves the measured products with nothing measured again', async () => {
  const { content } = compiled(whole);
  const loudness = await readJson(ENGINE_LOUDNESS_PATH);
  const left = { ...loudness, vehicles: [...loudness.vehicles, { ...loudness.vehicles[0], vehicleId: 'REMOVED' }] };
  // As it is saved nothing is to change; with an entry no vehicle has, that entry alone goes.
  for (const [edits, changes] of [
    [[], []],
    [
      [[ENGINE_LOUDNESS_PATH, bytes(left)]],
      [{ path: ENGINE_LOUDNESS_PATH, text: new TextDecoder().decode(await saved.read(ENGINE_LOUDNESS_PATH)) }],
    ],
  ]) {
    const plan = await planMeasurement(await slice(edits), content, false);
    assert.deepEqual(plan.jobs, []);
    assert.deepEqual(plan.assemble(new Map()).changes, changes);
  }
});
