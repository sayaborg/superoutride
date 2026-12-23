import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createSteadyLoads, evaluateVehicleWrench, readSteadyLoads } from '../../src/vehicle/physics/vehicle-wrench.js';
import { TREAD_TIRE_WIDTH } from '../../src/course/surface-material.js';

// Pitch protection and integration read one wrench, so every force on the body is in it once: a tire pushing a tread's
// layer aside pushes the body back in the wrench protection evaluates, not after it.
const content = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const vehicle = definitions.vehicles[0].compiledVehicle;
const snow = Object.freeze({ id: 'SNOW', tread: { depth: 0.05, density: 400 } });

const v = (x, y, z) => ({ x, y, z });
const wheel = { tire: { fx: 0, fy: 0 }, omegaDot: 0 };
// A body at 20 m/s along +z, its centre 0.5 m up; a loaded contact at `z` on flat ground, its one tire on `tread`.
const body = { position: v(0, 0.5, 0), velocity: v(0, 0, 20), omegaWorld: v(0, 0, 0), right: v(1, 0, 0) };
function contact(z, tread) {
  return {
    forceTransmitting: true,
    normalLoad: 5000,
    surface: { normal: v(0, 1, 0) },
    tireForward: v(0, 0, 1),
    tireRight: v(1, 0, 0),
    wheelAxis: v(1, 0, 0),
    contactPoint: v(0, 0, z),
    tires: [{ lateral: 0, tread: tread && { material: tread, color: 0 } }],
  };
}
const wrench = (tread) => {
  const [front, rear] = [contact(1.3, tread), contact(-1.3, null)];
  const loads = readSteadyLoads(vehicle, body, front, rear, createSteadyLoads());
  const { force, moment } = evaluateVehicleWrench(vehicle, body, front, rear, loads, wheel, wheel);
  return { force: { ...force }, moment: { ...moment } };
};

test('the wrench protection evaluates holds the treads’ push', () => {
  const bare = wrench(null);
  const on = wrench(snow);
  // ½ ρ v² w d against the velocity, at the front tire's place 0.5 m below and 1.3 m ahead of the centre.
  const push = 0.5 * snow.tread.density * 20 ** 2 * TREAD_TIRE_WIDTH * snow.tread.depth;
  assert.ok(push > 0);
  assert.ok(Math.abs(on.force.z - bare.force.z + push) < 1e-6, `force ${on.force.z - bare.force.z}`);
  // arm (0, −0.5, 1.3) × (0, 0, −push): the x moment is 0.5·push, nose down.
  assert.ok(Math.abs(on.moment.x - bare.moment.x - 0.5 * push) < 1e-6, `moment ${on.moment.x - bare.moment.x}`);
});

test('a material without a layer pushes nothing, whatever it is named', () => {
  assert.deepEqual(wrench(Object.freeze({ id: 'constructor' })), wrench(null));
});
