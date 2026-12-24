import assert from 'node:assert/strict';
import test from 'node:test';
import { drive, series, seriesClass } from './drive.mjs';

// The seconds after GO each class is driven: long enough for its field to meet the first corners, and its traffic.
const STRETCH = 20;

for (const runClass of series.flatMap(({ classes }) => classes))
  test(`${runClass.series.id}: ${runClass.id} runs`, async () => {
    const vehicleId = runClass.vehicles?.[0] ?? 'TESTAROSSA';
    const { race, plan, traffic, speeds } = await drive(runClass, vehicleId, STRETCH);
    assert.equal(race.outcome.status, 'RUNNING');
    assert.equal(race.rivals.length, plan.entries.length - 1);
    assert.ok(Math.min(...speeds) > 2, `the field drives at ${speeds.map(Math.round)} m/s`);
    if (plan.traffic?.length) assert.ok(traffic, 'no traffic came');
  });

test('a run repeats itself from the same input', async () => {
  const run = () => drive(seriesClass('free-play', 'chase-traffic'), 'TESTAROSSA', STRETCH);
  assert.equal((await run()).trace, (await run()).trace);
});
