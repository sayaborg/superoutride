import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle, runVehicleSha256 } from '../../src/content/run-vehicle.js';
import { withOtherRounding } from './inexact-math.mjs';

const content = await readDeliveredContent();

/** Every delivered vehicle's identity, compiled afresh. */
async function identities() {
  const { vehicles, driving } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
  return Promise.all(vehicles.map((vehicle) => runVehicleSha256(createRunVehicle(vehicle, driving))));
}

test("a vehicle's identity holds no number an engine rounds: another engine's rounding gives the same", async () => {
  assert.deepEqual(await withOtherRounding(identities), await identities());
});
