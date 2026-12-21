import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { VEHICLE_GRAVITY } from '../../src/vehicle/physics/vehicle-state.js';
import { createVehicleLimits } from '../../src/vehicle/vehicle-limits.js';
import { SIM_DT } from '../../src/race/fixed-step.js';

const content = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));

// Off the ground the tires carry no force: over a crest a curved path's cornering speed is at most the speed at which
// the load factor falls to 0, and it falls as the crest sharpens; a straight path's is the top speed whatever the crest.
test('over a crest a vehicle corners no faster than it stays on the ground, and slower the sharper the crest', () => {
  for (const entry of definitions.vehicles) {
    const id = entry.compiledVehicle.id;
    const limits = createVehicleLimits(createVehicleModel(createRunVehicle(entry, definitions.driving), SIM_DT));
    const top = limits.corneringSpeed(0, 0, 0, 1, 0.01, 1);
    for (const grade of [0, 0.1]) {
      let before = Infinity;
      for (const vertical of [0, -0.001, -0.002, -0.0035, -0.004, -0.01, -0.03]) {
        assert.equal(limits.corneringSpeed(0, grade, vertical, 1, 0.01, 1), top, `${id} straight at ${vertical}`);
        const speed = limits.corneringSpeed(0.02, grade, vertical, 1, 0.01, 1);
        const lifts = vertical < 0 ? Math.sqrt((VEHICLE_GRAVITY * Math.cos(grade)) / -vertical) : Infinity;
        assert.ok(speed <= lifts, `${id} at ${vertical}: ${speed} m/s, lifting at ${lifts}`);
        assert.ok(speed <= before, `${id} at ${vertical}: ${speed} m/s after ${before}`);
        before = speed;
      }
    }
  }
});
