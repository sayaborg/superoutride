import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { formatSavedJson } from '../../src/content/saved-json.js';
import { AuthoringError } from '../../tools/authoring/authoring-error.ts';
import { keptLaps } from '../../tools/research/model-laps-commands.ts';
import { CoursePath } from '../../tools/road-data/shared/course-path.ts';
import { curvePlan, curveRuns } from '../../tools/road-data/shared/curve-plan.ts';
import { lapOnModel } from '../../tools/road-data/shared/model-lap.ts';

/** A model laid from pieces, each a length and a turn (left positive), as a layout's would be. */
function model(id, pieces) {
  const path = new CoursePath(pieces);
  const turning = pieces.reduce((sum, p) => sum + p.turn, 0) / (2 * Math.PI);
  return { id, course: id, length: path.length, path, turns: Math.round(turning), geometry: pieces };
}

/** A stadium turning right: two straights of 400 m and two half circles of 150 m. */
const stadium = model('stadium', [
  { length: 400, turn: 0 },
  { length: 150 * Math.PI, turn: -Math.PI },
  { length: 400, turn: 0 },
  { length: 150 * Math.PI, turn: -Math.PI },
]);
/** An oval's table: four corners of one value turning right and four straights, of differing lengths, 128 intervals. */
const values = [20, 18, 12, 14, 16, 16, 16, 16].flatMap((count, k) => new Array(count).fill(k % 2 ? 0 : -8));
const oval = { values, model: stadium, roadWidth: 14.4, leastLaneRadius: 11.21 };
test("a lap's changes term sums its runs, each counting on its own", () => {
  const runs = curveRuns(values).length;
  // Every run doubled: a doubling each, squared, summed over the runs; the lap need not close for its terms.
  const { measure } = lapOnModel(oval, { turnScale: 1, start: 0, factors: new Array(runs).fill(1) });
  assert.equal(measure.terms.change, runs);
  assert.ok(Number.isFinite(measure.terms.distance));
  assert.equal(measure.meets, false);
});

test('a curve record of its own length is laid as one interval of that length', () => {
  // Each two intervals one record twice as long: the same runs, their pieces the same lengths and turns.
  const own = { ...oval, values: values.filter((_, i) => i % 2 === 0), lengths: new Array(64).fill(2) };
  const runs = curveRuns(values).length;
  const answer = { turnScale: 1, start: 0, factors: Array.from({ length: runs }, (_, k) => (k % 3) / 4) };
  const plan = ({ intervals, scale }) => curvePlan(intervals, scale);
  const [a, b] = [plan(lapOnModel(oval, answer)), plan(lapOnModel(own, answer))];
  assert.equal(b.length, a.length);
  b.forEach((piece, k) => {
    assert.ok(Math.abs(piece.length - a[k].length) < 1e-9);
    assert.ok(Math.abs(piece.turn - a[k].turn) < 1e-12);
  });
});

test('the laps kept are checked whole: one each of the courses, in their order, as they are written (L15)', async () => {
  const text = await readFile(new URL('../../tools/road-data/shared/model-laps.json', import.meta.url), 'utf8');
  const file = JSON.parse(text);
  const courses = file.laps.map(({ course }) => course);
  assert.deepEqual([...keptLaps(text, courses).values()], file.laps);
  const [first, second, ...rest] = file.laps;
  for (const laps of [
    [first, ...rest],
    [first, second, second, ...rest],
    [first, second, ...rest, { ...first, course: 'another' }],
    [second, first, ...rest],
    [{ ...first, note: '' }, second, ...rest],
  ])
    assert.throws(() => keptLaps(formatSavedJson({ ...file, laps }), courses), AuthoringError);
  assert.throws(() => keptLaps('', courses));
});
