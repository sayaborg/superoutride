import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { createVehicle, updateVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { createSteeringRule, driverSteering } from '../../src/vehicle/steering-rule.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { flatWorld } from './flat-world.mjs';

// A driver holding its gear (K, 2026-12-19) on a flat straight of unit grip: the automatic moves no shift.
const content = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const testarossa = definitions.vehicles.find((entry) => entry.compiledVehicle.id === 'TESTAROSSA');

/** The gears selected over `seconds` of full throttle from standstill, holding the gear or not. */
function gears(holdGear, seconds) {
  const model = createVehicleModel(createRunVehicle(testarossa, definitions.driving), SIM_DT);
  const steering = driverSteering(createSteeringRule('center', 1), model, { drive: true, brake: true });
  const world = flatWorld();
  const car = createVehicle(model, world, { s: 10, l: 0, initialSpeed: 0 });
  const input = { steering: 0, throttle: 1, brake: 0, holdGear };
  const seen = new Set();
  for (let tick = 0; tick < seconds / SIM_DT; tick++) {
    updateVehicle(world, car, model, input, steering);
    seen.add(car.powertrain.gear);
  }
  return [...seen];
}

test('a driver holding its gear moves no shift; one not holding it shifts by the rule', () => {
  assert.deepEqual(gears(true, 8), [1]);
  assert.ok(gears(false, 8).length > 1);
});
