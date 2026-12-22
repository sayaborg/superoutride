import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { readCourseImages } from '../../tools/authoring/read-course-images.ts';
import { compileCourseImages } from '../../tools/authoring/compile-course-images.ts';
import { courseFileSha256 } from '../../tools/authoring/course-file-id.ts';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { courseBudgetLandmarks } from '../../src/content/course-time-budgets.js';
import { compileCourseDocument } from '../../src/course/compiler/compiled-course.js';
import { courseImageNames, readCourseDocument } from '../../src/course/course-document.js';
import { REFERENCE_TIMES_FORMAT, readSavedReferenceTimes } from '../../tools/authoring/measured-products.ts';
import { racingLinesSha256 } from '../../src/content/racing-line.js';

const content = new URL('../../content/originals/', import.meta.url);
const admitted = readCourseDocument(
  JSON.parse(await readFile(new URL('courses/pole-position-ii-fuji.course.json', content), 'utf8')),
);
assert.ok(admitted.ok);
const prepared = await compileCourseImages(
  admitted.value,
  await readCourseImages(courseImageNames(admitted.value), async (name) =>
    readFile(new URL(`images/${name}`, content)),
  ),
);
const compiled = await compileCourseDocument(
  prepared.document,
  'fuji',
  await courseFileSha256(prepared.document),
  prepared.images,
  await loadSurfaceMaterials(await readDeliveredContent()),
);
assert.ok(compiled.ok);
const course = compiled.value;

const sha = (digit) => digit.repeat(64);
const procedure = sha('a');
// FUJI's saved racing lines, which its reference runs drive.
const lines = JSON.parse(
  await readFile(new URL('../../content/measured/racing-lines/pole-position-ii-fuji.json', import.meta.url)),
);
const linesSha256 = await racingLinesSha256(lines);
const candidates = [
  { vehicleId: 'A', vehicleSha256: sha('1') },
  { vehicleId: 'B', vehicleSha256: sha('2') },
];
const crossings = [{ vehicleId: 'C', vehicleSha256: sha('3') }];
const entry = ({ vehicleId, vehicleSha256 }) => ({
  vehicleId,
  vehicleSha256,
  initialSeconds: 10,
  after: courseBudgetLandmarks(course).map(({ gate, laps }) => [gate.id, Array.from({ length: laps }, () => 30)]),
});
const file = (vehicles, edit = (value) => value) =>
  edit({
    ...REFERENCE_TIMES_FORMAT,
    courseBuildSha256: course.identity.buildSha256,
    procedureSha256: procedure,
    racingLinesSha256: linesSha256,
    crossings,
    vehicles,
  });
const read = (input, driven = linesSha256) =>
  readSavedReferenceTimes(course, procedure, driven, crossings, candidates, input);

test('saved reference times: one reader says what is whole and which entries are current', () => {
  const [a, b] = candidates.map(entry);
  const whole = read(file([a, b]));
  assert.ok(whole.whole.ok);
  assert.deepEqual([...whole.current.keys()], ['A', 'B']);
  // Each malformed or stale entry: the file is not whole, and the other entry stays current.
  for (const [vehicles, current] of [
    [[a, { ...b, vehicleId: null }], ['A']],
    [[a, { ...b, initialSeconds: 0 }], ['A']],
    [[a, { ...b, after: b.after.map(([gate, s]) => [gate, s.map(() => -1)]) }], ['A']],
    [[a, { ...b, vehicleSha256: sha('9') }], ['A']],
    [[a], ['A']],
    [[a, a, b], ['B']],
    [
      [b, a],
      ['A', 'B'],
    ],
    [
      [a, b, entry({ vehicleId: 'D', vehicleSha256: sha('4') })],
      ['A', 'B'],
    ],
  ]) {
    const result = read(file(vehicles));
    assert.equal(result.whole.ok, false, JSON.stringify(vehicles.map((v) => v.vehicleId)));
    assert.deepEqual([...result.current.keys()].sort(), current);
  }
  // The file's own identities stale, a crossing car's vehicle among them: nothing is current.
  for (const edit of [
    (value) => ({ ...value, courseBuildSha256: sha('0') }),
    (value) => ({ ...value, procedureSha256: sha('0') }),
    (value) => ({ ...value, racingLinesSha256: sha('0') }),
    (value) => ({ ...value, crossings: [{ vehicleId: 'C', vehicleSha256: sha('0') }] }),
    (value) => ({ ...value, crossings: [] }),
  ]) {
    const result = read(file([a, b], edit));
    assert.equal(result.whole.ok, false);
    assert.equal(result.current.size, 0);
  }
});

test("reference times hold the lines their runs drove: the lines' shape counts, their times do not", async () => {
  const [a, b] = candidates.map(entry);
  // Every lateral 0.2 m to the right: the times measured on the saved lines are stale for them.
  const moved = {
    ...lines,
    lines: lines.lines.map((line) => ({
      ...line,
      laterals: line.laterals.map((l) => Math.round((l + 0.2) * 1000) / 1000),
    })),
  };
  const stale = read(file([a, b]), await racingLinesSha256(moved));
  assert.equal(stale.whole.ok, false);
  assert.equal(stale.whole.diagnostics[0].path, '/racingLinesSha256');
  assert.equal(stale.current.size, 0);
  // The lines timed again, or chosen by another weight with the same laterals: the times stay current.
  const timed = { ...lines, lengthWeight: 1, vehicles: lines.vehicles.map((v) => ({ ...v, seconds: v.seconds + 1 })) };
  assert.ok(read(file([a, b]), await racingLinesSha256(timed)).whole.ok);
});
