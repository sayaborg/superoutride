import assert from 'node:assert/strict';
import test from 'node:test';
import { compileContent, compileRunInputs, deliverContent } from '../../tools/authoring/compile-content.ts';
import { storeAsRecorded, storeRecord } from '../../tools/authoring/compile-stages.ts';
import { planMeasurement } from '../../tools/authoring/measurement-plan.ts';
import { createLayeredStore } from '../../tools/authoring/layered-store.ts';
import { createNodeContentStore } from '../../tools/node/node-content-store.ts';
import { courseImageNames } from '../../src/course/course-document.js';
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

test('a picture is read by the courses that name it alone, and a name in both places is refused', async () => {
  const originals = await saved.list('originals/images');
  const named = courseImageNames(await readJson(`originals/courses/${COURSE}.course.json`))
    .map((name) => `${name}.json`)
    .find((name) => originals.includes(name) && !name.includes('sky'));
  const picture = await readJson(`originals/images/${named}`);
  const edited = { ...picture, palettes: { ...picture.palettes, unused: Object.values(picture.palettes)[0] } };
  const added = ['images/zz-unused.json', bytes({ ...picture, name: 'zz-unused' })];
  for (const [changes, again] of [
    [[], []],
    [[added], ['places']],
    [[[`originals/images/${named}`, bytes(edited)]], [`course:originals/courses/${COURSE}.course.json`]],
  ]) {
    const changed = await slice(changes);
    const result = await deliverContent(changed, { previous: whole });
    const ours = compiled(result).files,
      stages = ran(result, whole);
    // A picture a course names runs that course again, and what reads the course; one no document names, the check of
    // every name alone.
    assert.deepEqual(
      stages.filter((stage) => stage.startsWith('course:') || stage === 'places' || stage === 'contact-explosion'),
      again,
    );
    if (!again.some((stage) => stage.startsWith('course:'))) assert.deepEqual(stages, again);
    const theirs = compiled(await deliverContent(changed)).files;
    assert.equal(ours.length, theirs.length);
    assert.ok(ours.every((file, i) => file.id === theirs[i].id && Buffer.compare(file.bytes, theirs[i].bytes) === 0));
  }
  const both = await slice([[`images/${named}`, bytes(picture)]]);
  const refused = await deliverContent(both, { previous: whole });
  assert.deepEqual([refused.ok, refused.diagnostics.map(({ code }) => code)], [false, ['duplicate_id']]);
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

test('a compile takes only the content it is recorded against', async () => {
  const recorded = storeRecord(whole.stages);
  // The same files: what a run of the course reads compiles, though one it does not read is another.
  compiled(await compileRunInputs(storeAsRecorded(await reworded(), recorded), [COURSE]));
  // The pictures the course names are found as they were found; one gone since ends the compile.
  const [named] = [...recorded.holds].find(([, answer]) => answer === 'held');
  const gone = await slice([[named, null]]);
  const seen = { ...gone, list: store.list, paths: store.paths };
  await assert.rejects(compileRunInputs(storeAsRecorded(seen, recorded), [COURSE]), new RegExp(named));
  // A vehicle's settings changed since: the compile ends rather than measuring them.
  const path = 'driving/default.json';
  const edited = await slice([[path, bytes({ ...(await readJson(path)), notes: 'changed' })]]);
  await assert.rejects(compileRunInputs(storeAsRecorded(edited, recorded), [COURSE]), new RegExp(path));
});
