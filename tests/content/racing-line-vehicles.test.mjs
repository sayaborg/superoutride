import assert from 'node:assert/strict';
import test from 'node:test';
import { racingLineVehicles } from '../../tools/authoring/measured-products.ts';

/** A class of `series` on `course` with `vehicles`, as the measured products read it. */
const runs = (course, racingLines, vehicles) => ({
  course: { id: course },
  settings: { vehicles, series: { racingLines } },
});
const catalog = ['FERRARI_F40_1988', 'GSX_R750_1985', 'VFR750R', 'TESTAROSSA'];

test("a series that borrows its courses' racing lines times none of them", () => {
  const classes = [
    runs('original', 'own', ['FERRARI_F40_1988']),
    runs('original', 'borrowed', ['VFR750R', 'GSX_R750_1985']),
    runs('borrowed-only', 'borrowed', ['VFR750R']),
    runs('two-own', 'own', ['TESTAROSSA']),
    runs('two-own', 'own', ['VFR750R']),
  ];
  // The course's own series time its lines; the series set on it does not move them.
  assert.deepEqual(racingLineVehicles('original', classes, catalog), ['FERRARI_F40_1988']);
  // A course no series of its own runs is timed by no vehicle: its lines are the minimum-curvature lines.
  assert.deepEqual(racingLineVehicles('borrowed-only', classes, catalog), []);
  // Every own series' vehicles time a course, in catalog order.
  assert.deepEqual(racingLineVehicles('two-own', classes, catalog), ['VFR750R', 'TESTAROSSA']);
});

test('a course is timed by every vehicle of its own classes, each once, whatever a borrowed class runs there', () => {
  const classes = [
    runs('mixed', 'borrowed', ['VFR750R']),
    // Three vehicles in one class, out of catalog order; one of them in another class too.
    runs('mixed', 'own', ['TESTAROSSA', 'GSX_R750_1985', 'FERRARI_F40_1988']),
    runs('mixed', 'own', ['TESTAROSSA']),
  ];
  assert.deepEqual(racingLineVehicles('mixed', classes, catalog), ['FERRARI_F40_1988', 'GSX_R750_1985', 'TESTAROSSA']);
});
