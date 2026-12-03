import assert from 'node:assert/strict';
import test from 'node:test';
import { riseProfile } from '../../tools/road-data/shared/rise-profile.ts';
import { RUN_UNITS } from '../../tools/road-data/shared/shared-constants.ts';

/** A long level stretch ending in a short climb of two units: one run, its line leaning a unit either way. */
const UNIT = 0.03;
const values = [...new Array(145).fill(0), ...new Array(5).fill(2)];
const station = (p) => p * 24.576;

test('a table one line holds within a unit and a half of its own units is one run, its grade within them', () => {
  const rise = riseProfile(values, UNIT, station);
  assert.equal(rise.runs, 1);
  assert.ok(rise.departure <= RUN_UNITS * UNIT + 1e-12, `departs ${rise.departure}`);
});
