import assert from 'node:assert/strict';
import test from 'node:test';
import { standsOnGrid } from '../src/content/series-catalog.js';
import { drive, seriesClass, vehicles } from './drive.mjs';

const solo = seriesClass('free-play', 'solo');

for (const { compiledVehicle } of vehicles.filter(standsOnGrid))
  test(`${compiledVehicle.id} drives`, async () => {
    const { race, speeds } = await drive(solo, compiledVehicle.id, 10);
    assert.equal(race.outcome.status, 'RUNNING');
    assert.ok(speeds[0] > 5, `${speeds[0]} m/s in the mean`);
  });

test('a run is driven to its GOAL', async () => {
  const { race } = await drive(solo, 'TESTAROSSA', 600);
  const { bestLapSeconds, lastLapSeconds, finishSeconds } = race.player.tally;
  assert.equal(race.outcome.status, 'GOAL');
  assert.equal(race.player.progress.acceptedFinishCount, solo.laps);
  // The standing start's lap is the slowest: the best is one of the others.
  assert.ok(bestLapSeconds <= lastLapSeconds && bestLapSeconds < finishSeconds / solo.laps);
});
