import assert from 'node:assert/strict';
import test from 'node:test';
import { createCompetitorObservation } from '../../src/race/competitor-observation.js';
import {
  createVehicleTireObservation,
  initializeVehicleTireObservation,
} from '../../src/vehicle/physics/vehicle-tire-observation.js';

test('every tire at rest is its own: loading one vehicle’s tires changes no other’s, nor any copy', () => {
  const [own, other] = [createVehicleTireObservation(), createVehicleTireObservation()];
  const copy = createCompetitorObservation('A', 'V', 'red', 'car').tires;
  assert.deepEqual(copy, own);
  initializeVehicleTireObservation(own, 1000, 2000);
  assert.deepEqual([own.front.load, own.rear.load], [1000, 2000]);
  for (const tires of [other, copy]) assert.deepEqual([tires.front.load, tires.rear.load], [0, 0]);
  // At rest again, whatever it held.
  Object.assign(own.front, { slidingPower: 5, surface: 'ASPHALT' });
  initializeVehicleTireObservation(own, 0, 0);
  assert.deepEqual(own, other);
});
