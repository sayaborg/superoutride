import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { createVehicle, updateVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { createSteeringRule, driverSteering } from '../../src/vehicle/steering-rule.js';
import { compileSurfaceMaterialDocument } from '../../src/course/surface-material.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { flatWorld } from './flat-world.mjs';

const content = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const admitted = (materials) =>
  compileSurfaceMaterialDocument({ format: 'superoutride.surface-materials', version: 5, materials }, 'surface');

test('a surface’s numbers beyond its ranges are refused where they are written', () => {
  const material = { id: 'M', gripFactor: 1, rollingResistance: 0, tread: { depth: 0.01, density: 1000 } };
  assert.ok(admitted([material]).ok);
  for (const [path, change] of [
    ['/gripFactor', { gripFactor: 1e308 }],
    ['/gripFactor', { gripFactor: 1e-300 }],
    ['/rollingResistance', { rollingResistance: 1e308 }],
    ['/tread/depth', { tread: { depth: 1e200, density: 1000 } }],
    ['/tread/density', { tread: { depth: 0.01, density: 1e200 } }],
  ])
    assert.deepEqual(
      admitted([{ ...material, ...change }]).diagnostics?.map((d) => [d.code, d.path]),
      [['invalid_numeric_domain', `/materials/0${path}`]],
    );
});

test('a vehicle drives, turns and brakes on every pair of surfaces the ranges admit', () => {
  // Every corner of the ranges, beneath the left tires and beneath the right.
  const { materials } = admitted(
    [0.01, 2].flatMap((gripFactor) =>
      [0, 1].flatMap((rollingResistance) =>
        [undefined, { depth: 1, density: 10_000 }].map((tread, k) => ({
          ...{ id: `G${gripFactor * 100}R${rollingResistance}T${k}`, gripFactor, rollingResistance },
          ...(tread && { tread }),
        })),
      ),
    ),
  ).value.source;
  const flat = flatWorld();
  for (const id of ['TESTAROSSA', 'NSR500_1984']) {
    const entry = definitions.vehicles.find((v) => v.compiledVehicle.id === id);
    const model = createVehicleModel(createRunVehicle(entry, definitions.driving), SIM_DT);
    const steering = driverSteering(createSteeringRule('center', 1), model, { drive: false, brake: false });
    for (const left of materials)
      for (const right of materials) {
        const on = (l) => (l < 0 ? left : right);
        const world = {
          ...flat,
          surfaces: {
            read: (_s, l, out) =>
              void Object.assign(out, { material: on(l), tread: on(l).tread ? { material: on(l), color: 0 } : null }),
            sample: (_s, l) => on(l),
          },
        };
        const vehicle = createVehicle(model, world, { s: 1000, l: 0, initialSpeed: 60 });
        for (let step = 0; step < 90; step++) {
          updateVehicle(
            world,
            vehicle,
            model,
            { steering: step % 60 < 30 ? 1 : -1, throttle: step < 45, brake: step >= 45 },
            steering,
          );
          assert.ok(
            [vehicle.x, vehicle.y, vehicle.z, vehicle.yaw, vehicle.yawRate].every(Number.isFinite),
            `${id} on ${left.id} and ${right.id}, step ${step}`,
          );
        }
      }
  }
});
