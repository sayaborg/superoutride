import assert from 'node:assert/strict';
import test from 'node:test';
import { CoursePath } from '../../tools/road-data/shared/course-path.ts';
import { curvePlan, curveRuns } from '../../tools/road-data/shared/curve-plan.ts';
import { constrainedLeastSquares } from '../../tools/road-data/shared/least-squares.ts';
import { lapOnModel, solveLap } from '../../tools/road-data/shared/model-lap.ts';

/** A model laid from pieces, each a length and a turn (left positive), as a layout's would be. */
function model(id, pieces) {
  const path = new CoursePath(pieces);
  const turning = pieces.reduce((sum, p) => sum + p.turn, 0) / (2 * Math.PI);
  return { id, course: id, length: path.length, path, turns: Math.round(turning), geometry: pieces, elevation: 1 };
}

/** A stadium turning right: two straights of 400 m and two half circles of 150 m. */
const stadium = model('stadium', [
  { length: 400, turn: 0 },
  { length: 150 * Math.PI, turn: -Math.PI },
  { length: 400, turn: 0 },
  { length: 150 * Math.PI, turn: -Math.PI },
]);
/** A figure of eight: three quarters of a 150 m circle right, its straight crossing the other, as much left. */
const eight = model('eight', [
  { length: 150, turn: 0 },
  { length: 225 * Math.PI, turn: (-3 * Math.PI) / 2 },
  { length: 300, turn: 0 },
  { length: 225 * Math.PI, turn: (3 * Math.PI) / 2 },
  { length: 150, turn: 0 },
]);
/** An oval's table: four corners of one value turning right and four straights, of differing lengths, 128 intervals. */
const values = [20, 18, 12, 14, 16, 16, 16, 16].flatMap((count, k) => new Array(count).fill(k % 2 ? 0 : -8));
const oval = { values, model: stadium, roadWidth: 14.4, leastLaneRadius: 11.21 };
/** A figure of eight's table: a corner right and a corner left, each between straights, 128 intervals. */
const crossing = {
  ...oval,
  values: Array.from({ length: 128 }, (_, i) => (i < 12 || (i >= 52 && i < 76) || i >= 116 ? 0 : i < 52 ? -8 : 8)),
  model: eight,
};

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

/** A solved lap meets its rule: closed, its road off itself but where it runs on and crosses, crossing as its model. */
function assertMeets(inputs, crossings) {
  const { best, starts } = solveLap(inputs);
  assert.ok(best);
  // Its answer is a start's that is solved, not one its limits cut.
  assert.ok(starts.some((s) => s.solved && s.answer === best.answer));
  const { measure } = best;
  assert.ok(measure.meets);
  assert.ok(Math.abs(measure.closure[0]) <= 1e-9 && measure.closure.slice(1).every((v) => Math.abs(v) <= 1e-6));
  assert.ok(measure.itself);
  assert.equal(measure.modelCrossings, crossings);
  assert.equal(measure.crossings, crossings);
  assert.ok(measure.leastApart >= inputs.roadWidth);
  assert.ok(measure.tightest >= inputs.leastLaneRadius);
  return { best, starts };
}

test('a lap solved on its model closes, keeps off itself, crosses as its model, and from one valley alike', () => {
  const { best, starts } = assertMeets(oval, 0);
  // Starts that reach one valley reach one answer: their laps' runs and turn scales alike.
  const same = starts.filter((s) => Math.abs(s.measure.sum - best.measure.sum) < 1e-6);
  assert.ok(same.length >= 2);
  for (const { answer } of same) {
    assert.ok(Math.abs(answer.turnScale - best.answer.turnScale) < 1e-6);
    answer.factors.forEach((a, k) => assert.ok(Math.abs(a - best.answer.factors[k]) < 1e-5));
  }
});

test('a lap on a model that crosses itself crosses itself as often', () => {
  assertMeets(crossing, 1);
});

test('a solve its limit ends is no answer', () => {
  // Rosenbrock's valley: two steps leave it on the way, as many as it needs end it at its least.
  const residuals = (x, jacobian) => ({
    values: Float64Array.of(10 * (x[1] - x[0] * x[0]), 1 - x[0]),
    ...(jacobian ? { columns: [Float64Array.of(-20 * x[0], -1), Float64Array.of(10, 0)] } : {}),
  });
  const none = () => ({ values: new Float64Array(0), columns: [new Float64Array(0), new Float64Array(0)] });
  const from = Float64Array.of(-1.2, 1);
  const cut = constrainedLeastSquares(residuals, none, from, { iterations: 2, costTolerance: 1e-15 });
  assert.equal(cut.limited, true);
  const whole = constrainedLeastSquares(residuals, none, from, { iterations: 200, costTolerance: 1e-15 });
  assert.equal(whole.limited, false);
  assert.ok(Math.abs(whole.x[0] - 1) < 1e-6 && Math.abs(whole.x[1] - 1) < 1e-6);
});
