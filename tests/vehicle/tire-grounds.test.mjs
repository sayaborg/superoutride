import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { createVehicle, updateVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { createSteeringRule, driverSteering } from '../../src/vehicle/steering-rule.js';
import { TREAD_TIRE_WIDTH } from '../../src/course/surface-material.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { flatWorld } from './flat-world.mjs';

const content = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const water = Object.freeze({
  id: 'WATER',
  gripFactor: 0.5,
  rollingResistance: 0,
  tread: { depth: 0.01, density: 1000 },
});

// Water left of the centre line alone: what each tire stands on and pushes aside is what the physics met, tire by tire.
test('each tire observes the ground it stood on and the mass it pushed aside there at its own speed', () => {
  const entry = definitions.vehicles.find((v) => v.compiledVehicle.id === 'TESTAROSSA');
  const model = createVehicleModel(createRunVehicle(entry, definitions.driving), SIM_DT);
  const steering = driverSteering(createSteeringRule('center', 1), model, { drive: false, brake: false });
  const dry = flatWorld();
  const wet = { material: water, tread: { tread: { material: water } } };
  const world = {
    ...dry,
    surfaces: {
      read: (s, l, out) => (l < 0 ? void Object.assign(out, wet) : dry.surfaces.read(s, l, out)),
      sample: (s, l) => (l < 0 ? water : dry.surfaces.sample(s, l)),
    },
  };
  const car = createVehicle(model, world, { s: 10, l: 0, initialSpeed: 30 });
  car.yawRate = 1;
  updateVehicle(world, car, model, { steering: 0, throttle: false, brake: false }, steering);
  const { tires, yawRate } = car;
  for (const [tire, track] of [
    [tires.front, model.compiledVehicle.frontTrack],
    [tires.rear, model.compiledVehicle.rearTrack],
  ]) {
    const [left, right] = tire.grounds;
    assert.deepEqual([left.lateral, right.lateral], [-track / 2, track / 2]);
    assert.deepEqual([left.material.id, left.tread?.tread.material.id], ['WATER', 'WATER']);
    assert.deepEqual([right.material.id, right.tread, right.pushedMass], ['REFERENCE', null, 0]);
    // The turn carries the left tire forward faster than the middle of its axle.
    const forward = tire.longitudinalVelocity + (yawRate * track) / 2;
    const mass = 1000 * TREAD_TIRE_WIDTH * 0.01 * Math.hypot(forward, tire.lateralVelocity);
    assert.ok(Math.abs(left.pushedMass / mass - 1) < 0.01, `${left.pushedMass} of ${mass} kg/s`);
  }
});
