import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle, runVehicleSha256 } from '../../src/content/run-vehicle.js';
import { neighbour, withOtherRoundings } from './inexact-math.mjs';

const content = await readDeliveredContent();

/** Every delivered vehicle's identity, compiled afresh. */
async function identities() {
  const { vehicles, driving } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
  return Promise.all(vehicles.map((vehicle) => runVehicleSha256(createRunVehicle(vehicle, driving))));
}

test("a vehicle's identity holds no number an engine rounds: every one an ulp off either way gives the same", async () => {
  const base = await identities();
  assert.deepEqual(await withOtherRoundings(identities), [base, base]);
});

test('the numbers next to a number are one ulp from it, at any size and sign', () => {
  assert.deepEqual([neighbour(1.75, 1), neighbour(1.75, -1)], [1.75 + Number.EPSILON, 1.75 - Number.EPSILON]);
  assert.deepEqual([neighbour(-1, 1), neighbour(-1, -1)], [-1 - Number.EPSILON, -1 + Number.EPSILON / 2]);
  assert.deepEqual([neighbour(0, 1), neighbour(Infinity, -1)], [0, Infinity]);
});
