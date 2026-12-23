import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { createVehicle, updateVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { createVehicleLimits } from '../../src/vehicle/vehicle-limits.js';
import {
  compilePlannedDriver,
  createPlannedDriverWorkspace,
  PLANNED_DRIVER,
  samplePlannedDrivingInput,
  vehicleDrivingStyle,
} from '../../src/race/planned-driver.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { flatWorld } from '../vehicle/flat-world.mjs';

// A grip driver's pedals ask no more than its vehicle gives while the steering asks its lateral of the same tires.
const content = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const vehicles = definitions.vehicles
  .map((entry) => {
    const model = createVehicleModel(createRunVehicle(entry, definitions.driving), SIM_DT);
    return { id: entry.compiledVehicle.id, model, limits: createVehicleLimits(model) };
  })
  .filter(({ model }) => vehicleDrivingStyle(model) === 'grip');

/**
 * Drive `vehicle` along lateral 0 of `world` for `seconds` at `utilization`, from standstill at lateral `l` turned `yaw`
 * from the road; `step` sees each step.
 */
function drive({ model, limits }, world, utilization, { l, yaw }, seconds, step) {
  const driver = compilePlannedDriver(model, limits, utilization, limits.speedCap(0), 'grip');
  const car = createVehicle(model, world, { s: 1000, l, initialSpeed: 0 });
  car.yaw += yaw;
  const ws = createPlannedDriverWorkspace();
  const domain = { start: world.extent.start, end: world.extent.end, terminal: null };
  for (let tick = 0; tick < seconds / SIM_DT; tick++) {
    updateVehicle(world, car, model, samplePlannedDrivingInput(world, car, driver, 0, ws, domain), driver.steering);
    step(car, tick);
  }
  return car;
}

test('a vehicle that drives away beside its line comes to it', () => {
  // From 2 m beside it, going no farther than as much again while a motorcycle's front wheel comes down: one whose
  // pedals hold that wheel up runs wide of the road.
  for (const vehicle of vehicles) {
    let widest = 0;
    const car = drive(vehicle, flatWorld(), 0.9, { l: 2, yaw: 0 }, 12, ({ course }) => {
      widest = Math.max(widest, Math.abs(course.l));
    });
    assert.ok(widest < 4, `${vehicle.id}: ${widest} m from its line`);
    assert.ok(Math.abs(car.course.l) < 0.1, `${vehicle.id}: ${car.course.l} m from its line after 12 s`);
  }
});

test('a vehicle standing across its line on slippery ground gets away, whatever its steering asks', () => {
  const snow = Object.freeze({ id: 'SNOW', gripFactor: 0.25, rollingResistance: 0.025 });
  const surfaces = {
    read: (_s, _l, out) => void Object.assign(out, { material: snow, tread: null }),
    sample: () => snow,
  };
  const world = { ...flatWorld(), surfaces };
  for (const vehicle of vehicles) {
    let standing = 0;
    const car = drive(vehicle, world, 0.7, { l: 8, yaw: 1.4 }, 5, (car) => {
      if (car.speed < PLANNED_DRIVER.speedDeadzone) standing++;
    });
    assert.ok(standing * SIM_DT < PLANNED_DRIVER.standingSeconds / 2, `${vehicle.id}: stood ${standing} steps`);
    assert.ok(car.speed > 2, `${vehicle.id}: ${car.speed} m/s after 5 s`);
  }
});
