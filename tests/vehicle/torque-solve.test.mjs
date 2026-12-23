import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import {
  beginWheelPair,
  createWheelPairStep,
  solveProtectedWheelPair,
} from '../../src/vehicle/physics/torque-protection.js';

// The locked engine's inertia through a split drive is solved by narrowing a bracket to a fixed width in newton metres.
// At a torque whose neighbouring numbers lie farther apart than that width, no bracket ever gets that narrow.
const content = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const { compiledVehicle } = definitions.vehicles[0];
// Its wheels of inertia 1, driven by halves.
const station = (own) => ({ ...own, wheelInertia: 1 });
const vehicle = {
  ...compiledVehicle,
  frontDriveTorqueFraction: 0.5,
  frontStation: station(compiledVehicle.frontStation),
  rearStation: station(compiledVehicle.rearStation),
};

const v = (x, y, z) => ({ x, y, z });
const body = { position: v(0, 5, 0), velocity: v(0, 0, 0), omegaWorld: v(0, 0, 0), right: v(1, 0, 0) };
const contact = (z) => ({
  forceTransmitting: false,
  normalLoad: 0,
  surface: { normal: v(0, 1, 0), coordinate: { inDomain: true } },
  tireForward: v(0, 0, 1),
  tireRight: v(1, 0, 0),
  wheelAxis: v(1, 0, 0),
  contactPoint: v(0, 0, z),
  tires: [{ lateral: 0, tread: null }],
});
// Wheels in the air, at rest, undriven until the engine term is split between them.
const wheel = {
  omegaPrevious: 0,
  inertia: 1,
  rollingRadius: 0.3,
  longitudinalVelocity: 0,
  lateralVelocity: 0,
  normalLoad: 0,
  gripFactor: 1,
  characteristics: definitions.driving.compiledDriving.tire,
  rollingResistance: 0,
  brakeTorque: 0,
  handbrakeTorque: 0,
  dt: 1 / 120,
};
const policy = { wheelSlip: { brake: null, drive: null }, pitchLimit: null };

test('the locked engine’s inertia torque is found at any engine torque', () => {
  for (const engine of [1000, 1e12 + 1]) {
    const step = createWheelPairStep(vehicle, body, contact(1.3), contact(-1.3), { ...wheel }, { ...wheel }, policy);
    beginWheelPair(step, policy, 7);
    const pair = solveProtectedWheelPair(step, engine);
    // Each wheel turns up by half the drive left, D/2, and the engine's inertia takes 7 · D/2 of the term: D = 2/9 of it.
    const expected = engine / 9;
    assert.ok(Math.abs(pair.frontWheel.omegaDot / expected - 1) < 1e-9, `${pair.frontWheel.omegaDot} of ${expected}`);
  }
});
