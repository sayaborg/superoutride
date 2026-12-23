import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { compileVehicleMechanicsDocument } from '../../src/vehicle/definition-document.js';
import { createVehicle, updateVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { createSteeringRule, driverSteering } from '../../src/vehicle/steering-rule.js';
import { createVehicleLimits } from '../../src/vehicle/vehicle-limits.js';
import {
  compilePlannedDriver,
  createPlannedCornering,
  createPlannedDriverWorkspace,
  createPlannedInput,
  PLANNED_DRIVER,
  plannedPedals,
  plannedSpeedAhead,
  plannedSteering,
  readRoadAhead,
} from '../../src/race/planned-driver.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { wrapAngle } from '../../src/core/math.js';
import { flatWorld } from '../vehicle/flat-world.mjs';
import { BRAKING_ALLOWANCES, tuningCheck } from './tuning-allowances.mjs';

// The plan's model against the mechanics, for each catalog vehicle on a flat reference surface of unit grip and no
// rolling resistance: a steady 100 m circle at the plan's cornering speed, and a straight full stop from 30 m/s. Each
// drives as planned drivers do, with wheel slip protection on both sides whatever the vehicle's own `wheelSlip`. A
// TESTAROSSA with the grip balance 0.1, made here alone, is checked as well.
const content = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const PROTECTED = Object.freeze({ drive: true, brake: true });
const UTILIZATION = 0.9,
  RADIUS = 100;
// What the plan's model guarantees: the mechanics hold its steady circle, radius and lateral acceleration, within 5 %, at
// every step once it has settled.
const MODEL_TOLERANCE = 0.05;
// What the plan's approximation keeps to: its braking distance, without the actuator's response or load transfer,
// within 5 % of the mechanics'. A vehicle K is still tuning may miss it by its allowance (`BRAKING_ALLOWANCES`).
const PLAN_TOLERANCE = 0.05;

const testarossa = definitions.vehicles.find((entry) => entry.compiledVehicle.id === 'TESTAROSSA');
const balanced = compileVehicleMechanicsDocument(
  { ...testarossa.mechanics, gripBalance: 0.1 },
  'TESTAROSSA',
  'TESTAROSSA.json',
  null,
);
assert.ok(balanced.ok);
const checked = [
  ...definitions.vehicles.map((entry) => [entry.compiledVehicle.id, entry]),
  [
    'TESTAROSSA at grip balance 0.1',
    { ...testarossa, mechanics: balanced.value.source, compiledVehicle: balanced.value.compiledVehicle },
  ],
];
const holdBraking = tuningCheck(
  PLAN_TOLERANCE,
  BRAKING_ALLOWANCES,
  checked.map(([id]) => id),
);

for (const [id, entry] of checked) {
  const model = createVehicleModel(createRunVehicle(entry, definitions.driving), SIM_DT);
  const limits = createVehicleLimits(model);

  test(`${id} holds a 100 m circle at the plan's cornering speed`, () => {
    const world = flatWorld();
    const steering = driverSteering(createSteeringRule('center', UTILIZATION), model, PROTECTED);
    const planned = limits.steadySpeed(1 / RADIUS, 0, 0, 1, 0, UTILIZATION);
    const car = createVehicle(model, world, { s: 10000, l: 0, initialSpeed: planned });
    // The circle's centre lies to the right of the start, so the path turns right.
    const cx = car.x + RADIUS * Math.cos(car.yaw),
      cz = car.z - RADIUS * Math.sin(car.yaw);
    const input = createPlannedInput();
    const plan = planned ** 2 / RADIUS;
    for (let tick = 0; tick < 20 / SIM_DT; tick++) {
      const distance = Math.hypot(car.x - cx, car.z - cz);
      const travel = car.yaw + Math.atan2(car.lateralSpeed, car.longitudinalSpeed);
      const tangent = Math.atan2(car.z - cz, -(car.x - cx));
      const v = Math.hypot(car.longitudinalSpeed, car.lateralSpeed);
      input.steering = plannedSteering(
        model,
        steering,
        car,
        1,
        1 / RADIUS,
        RADIUS - distance,
        wrapAngle(travel - tangent),
      );
      plannedPedals(model, limits, car, (planned - v) / PLANNED_DRIVER.speedSeconds + limits.drag(v), input);
      updateVehicle(world, car, model, input, steering);
      if (tick * SIM_DT >= 8) {
        // At every step, so that a circle it only swings about is no steady one.
        const at = `${id} at ${(tick * SIM_DT).toFixed(2)} s`;
        assert.ok(Math.abs(distance / RADIUS - 1) <= MODEL_TOLERANCE, `${at}: radius ${distance.toFixed(1)} m`);
        const lateral = v ** 2 / distance;
        assert.ok(
          Math.abs(lateral / plan - 1) <= MODEL_TOLERANCE,
          `${at}: lateral ${lateral.toFixed(2)} m/s² against the plan's ${plan.toFixed(2)}`,
        );
      }
    }
  });

  test(`${id}: at utilization 1 the plan corners at the model's lateral limit itself`, () => {
    // Most of a 100 m circle, read from its start at the model's cornering speed at full utilization; the grip style's
    // plan, which a DRIFT SPEC vehicle's own drift style replaces with its drift speed.
    const world = flatWorld({ length: 1.5 * Math.PI * RADIUS, curvature: 1 / RADIUS });
    const limit = limits.corneringSpeed(1 / RADIUS, 0, 0, 1, 0, 1);
    const driver = compilePlannedDriver(model, limits, 1, Infinity, 'grip');
    const car = createVehicle(model, world, { s: 10, l: 0, initialSpeed: limit });
    const ws = createPlannedDriverWorkspace();
    const domain = { start: world.extent.start, end: world.extent.end, terminal: null };
    readRoadAhead(world, car, 0, ws, domain);
    const planned = plannedSpeedAhead(driver, ws, createPlannedCornering(), domain, limit, 100);
    // A vehicle whose drive cannot hold the limit's speed on the circle slows toward what it holds.
    const held = limits.steadySpeed(1 / RADIUS, 0, 0, 1, 0, 1);
    if (held / limit > 1 - 1e-3)
      assert.ok(Math.abs(planned / limit - 1) < 1e-3, `${id}: planned ${planned} at ${limit} m/s`);
    else assert.ok(planned < limit && planned >= held * (1 - 1e-3), `${id}: planned ${planned} at ${held} m/s`);
  });

  test(`${id} stops from 30 m/s within the plan's braking distance`, () => {
    const world = flatWorld();
    const steering = driverSteering(createSteeringRule('center', 1), model, PROTECTED);
    const car = createVehicle(model, world, { s: 10000, l: 0, initialSpeed: 30 });
    // Measured from the moment the brake actuator is fully applied, as the plan's braking has no actuator response.
    let start = null,
      from = 0;
    for (let tick = 0; tick < 20 / SIM_DT && car.speed > 0.05; tick++) {
      updateVehicle(world, car, model, { steering: 0, throttle: 0, brake: 1 }, steering);
      if (start === null && car.actuator.brake >= 1) [start, from] = [car.course.s, car.speed];
    }
    assert.ok(start !== null, `${id}: the brake is never fully applied`);
    assert.ok(car.speed <= 0.05, `${id}: still at ${car.speed} m/s after 20 s`);
    const distance = car.course.s - start;
    let plan = 0;
    const dv = 0.01;
    for (let v = from; v > 0; v -= dv)
      plan += (v * dv * limits.inertia) / (limits.brakeLimit(1, 1, 1, 0) + limits.drag(v));
    holdBraking(
      id,
      (tolerance) => Math.abs(distance / plan - 1) <= tolerance,
      `${id}: stopped in ${distance.toFixed(2)} m against the plan's ${plan.toFixed(2)} m`,
    );
  });
}
