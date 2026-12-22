import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { createVehicle, updateVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { createSteeringRule, driverSteering } from '../../src/vehicle/steering-rule.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { flatWorld } from './flat-world.mjs';

// The handbrake on a flat straight of unit grip: the rear brake's full torque, which ABS does not limit, on the
// A70 DRIFT SPEC's rear wheels alone, and the clutch open, so the engine revs freely.
const content = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const a70 = definitions.vehicles.find((entry) => entry.compiledVehicle.id === 'A70_DRIFT_TUNED');

/** After `seconds` from 30 m/s with `input`, with ABS: the rear and front wheels' speeds over the vehicle's (rolling
 * radius times omega over speed), and the engine's rpm. */
function after(input, seconds) {
  const model = createVehicleModel(createRunVehicle(a70, definitions.driving), SIM_DT);
  const steering = driverSteering(createSteeringRule('center', 1), model, { drive: false, brake: true });
  const world = flatWorld();
  const car = createVehicle(model, world, { s: 10, l: 0, initialSpeed: 30 });
  for (let tick = 0; tick < seconds / SIM_DT; tick++) updateVehicle(world, car, model, input, steering);
  const speed = Math.hypot(car.velocityX, car.velocityZ);
  const { frontStation, rearStation } = model.compiledVehicle;
  return {
    rear: (car.rearWheelOmega * rearStation.rollingRadius) / speed,
    front: (car.frontWheelOmega * frontStation.rollingRadius) / speed,
    rpm: car.powertrain.engineRpm,
    redline: model.compiledVehicle.powertrain.redlineRpm,
    applied: car.control.rearBrakeApplied,
  };
}

test('the handbrake brakes the rear wheels alone', () => {
  const pulled = after({ steering: 0, throttle: 0, brake: 0, handbrake: true }, 0.5);
  assert.ok(pulled.rear < 0.97, `rear ${pulled.rear}`);
  assert.ok(pulled.front > 0.99, `front ${pulled.front}`);
});

test('the handbrake opens the clutch: the engine revs with the throttle while the rear wheels are braked', () => {
  const pulled = after({ steering: 0, throttle: 1, brake: 0, handbrake: true }, 1);
  assert.ok(pulled.rear < 0.97, `rear ${pulled.rear}`);
  assert.ok(pulled.rpm > pulled.redline * 0.9, `rpm ${pulled.rpm}`);
});

test("the applied share is the pedal brake's: what ABS takes shows with the handbrake pulled as without it", () => {
  const pedal = { steering: 0, throttle: 0, brake: 1 };
  for (const handbrake of [false, true]) {
    const { applied } = after({ ...pedal, handbrake }, 0.3);
    assert.ok(applied < 0.9, `${applied} of the pedal brake, the handbrake ${handbrake}`);
  }
  assert.equal(after({ ...pedal, brake: 0, handbrake: true }, 0.3).applied, 1);
});
