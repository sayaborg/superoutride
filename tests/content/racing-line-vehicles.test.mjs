import assert from 'node:assert/strict';
import test from 'node:test';
import { measuringVehicles } from '../../tools/authoring/measured-products.ts';

/** A class of `series` on `course` with `vehicles` and a clock or none, as the measured products read it. */
const runs = (course, racingLines, vehicles, timeMargin = null) => ({
  course: { id: course },
  settings: { vehicles, timeMargin, series: { racingLines } },
});
const catalog = ['FERRARI_F40_1988', 'GSX_R750_1985', 'VFR750R', 'TESTAROSSA'];

test('one table says which vehicles time each course and which run its reference times', () => {
  const { racingLines, referenceTimes } = measuringVehicles(
    [
      runs('original', 'own', ['FERRARI_F40_1988'], 1.1),
      runs('original', 'borrowed', ['VFR750R', 'GSX_R750_1985'], 1.2),
      runs('borrowed-only', 'borrowed', ['VFR750R']),
      runs('two-own', 'own', ['TESTAROSSA']),
      runs('two-own', 'own', ['VFR750R']),
    ],
    catalog,
  );
  // A course's own series time its lines, in catalog order; a series set on it does not move them, and a course no
  // series of its own runs is timed by no vehicle: its lines are the minimum-curvature lines.
  assert.deepEqual(
    [...racingLines],
    [
      ['original', ['FERRARI_F40_1988']],
      ['two-own', ['VFR750R', 'TESTAROSSA']],
    ],
  );
  // Only a class with a clock needs reference times, whoever's lines it drives.
  assert.deepEqual([...referenceTimes], [['original', ['FERRARI_F40_1988', 'GSX_R750_1985', 'VFR750R']]]);
});

test('a course is timed by every vehicle of its own classes, each once, whatever a borrowed class runs there', () => {
  const classes = [
    runs('mixed', 'borrowed', ['VFR750R']),
    // Three vehicles in one class, out of catalog order; one of them in another class too.
    runs('mixed', 'own', ['TESTAROSSA', 'GSX_R750_1985', 'FERRARI_F40_1988']),
    runs('mixed', 'own', ['TESTAROSSA']),
  ];
  const { racingLines } = measuringVehicles(classes, catalog);
  assert.deepEqual(racingLines.get('mixed'), ['FERRARI_F40_1988', 'GSX_R750_1985', 'TESTAROSSA']);
});
