import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { createSteeringRule, driverSteering } from '../../src/vehicle/steering-rule.js';
import { createVehicle, placeVehicle, updateVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { createRecoveryState, recoverVehicleToPlanCoordinate } from '../../src/race/recovery.js';
import { createPlanProjectionWorkspace } from '../../src/course/geometry/plan-coordinate.js';
import { Profile } from '../../src/course/geometry/profile.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { flatWorld } from './flat-world.mjs';

const content = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));

/** The level road, or one bent at `curvature`, climbing `grade` along its whole length. */
const slope = (grade, curvature = 0) => {
  const world = flatWorld({ length: 1000, curvature });
  world.height = new Profile(1000, [
    { s: 0, y: 0, curveLength: 0 },
    { s: 1000, y: 1000 * grade, curveLength: 0 },
  ]);
  return world;
};

// Whether a place is free, where a step begins and how far a vehicle has come are all read from the place it was given:
// it stands there and nowhere else, on a slope as on the level, however it is put on the road.
test('a vehicle stands over the very place it is put at, its ride height off the ground, uphill, downhill and level', () => {
  const entry = definitions.vehicles.find((v) => v.compiledVehicle.id === 'TESTAROSSA');
  const model = createVehicleModel(createRunVehicle(entry, definitions.driving), SIM_DT);
  for (const curvature of [0, 1 / 300])
    for (const grade of [-0.1, 0, 0.1]) {
      const world = slope(grade, curvature);
      const [s, l] = [400, 3];
      const spawned = createVehicle(model, world, { s, l, initialSpeed: 20 });
      const placed = createVehicle(model, world, { s: 100, l: 0, initialSpeed: 0 });
      placeVehicle(world, placed, model, { s, l, turn: 0, speed: 20 });
      const recovered = createVehicle(model, world, { s: 100, l: 0, initialSpeed: 0 });
      const state = createRecoveryState(recovered);
      recoverVehicleToPlanCoordinate(world, recovered, model, { state, target: { s, l }, reason: 'manual' });
      assert.equal(state.lastSafeS, s);
      // Across the inside or outside of a bend the ground climbs its grade over a shorter or longer way.
      const along = 1 - l * curvature;
      for (const [how, vehicle] of Object.entries({ spawned, placed, recovered })) {
        const name = `${how}, grade ${grade}, curvature ${curvature}`;
        assert.deepEqual({ ...vehicle.course }, { s, l, inDomain: true }, name);
        const seen = world.coordinates.locateLocal(
          vehicle,
          s,
          { s: 0, l: 0, inDomain: false },
          createPlanProjectionWorkspace(),
        );
        assert.ok(Math.abs(seen.s - s) < 1e-9 && Math.abs(seen.l - l) < 1e-9, `${name}: seen at ${seen.s}, ${seen.l}`);
        const off = (vehicle.y - s * grade) * Math.cos(Math.atan(grade / along));
        assert.ok(Math.abs(off - model.compiledVehicle.desiredCgHeight) < 1e-9, `${name}: ${off} m off the ground`);
      }
    }
});

test('a vehicle just put on the road neither sinks nor jumps in its first step, whichever it is', () => {
  for (const entry of definitions.vehicles) {
    const model = createVehicleModel(createRunVehicle(entry, definitions.driving), SIM_DT);
    const steering = driverSteering(createSteeringRule('center', 1), model, { drive: false, brake: false });
    for (const grade of [-0.1, 0, 0.1])
      for (const initialSpeed of [0, 20]) {
        const world = slope(grade);
        const vehicle = createVehicle(model, world, { s: 400, l: 0, initialSpeed });
        updateVehicle(world, vehicle, model, { steering: 0, throttle: false, brake: false }, steering);
        const off = (vehicle.y - vehicle.course.s * grade) * Math.cos(Math.atan(grade));
        const moved = off - model.compiledVehicle.desiredCgHeight;
        assert.ok(Math.abs(moved) < 1e-4, `${model.compiledVehicle.id} at ${initialSpeed} m/s, ${grade}: ${moved} m`);
      }
  }
});
