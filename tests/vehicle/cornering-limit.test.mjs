import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { compileVehicleDefinitions, loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { retuneVehicleMechanics } from '../../src/vehicle/definition-document.js';
import { loadVehicleSpriteFacts } from '../../src/content/vehicle-sprite-index.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { VEHICLE_GRAVITY } from '../../src/vehicle/physics/vehicle-state.js';
import { createVehicleLimits } from '../../src/vehicle/vehicle-limits.js';
import { createVehicle, updateVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { createSteeringRule, driverSteering } from '../../src/vehicle/steering-rule.js';
import { flatWorld } from './flat-world.mjs';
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

test('a speed cap is one the vehicle drives up to, whatever speed above a dip in its drive would hold', () => {
  const entry = definitions.vehicles.find(({ compiledVehicle }) => compiledVehicle.id === '911_TURBO_3_3_1986');
  const model = createVehicleModel(createRunVehicle(entry, definitions.driving), SIM_DT);
  const { compiledVehicle } = model;
  // The drive dies in the top gear just past the third's end, and is back above it.
  const torqueCurve = [
    [950, 137.6],
    [4480, 400],
    [4500, 2],
    [5100, 2],
    [5120, 430],
    [6800, 400],
  ].map(([rpm, torqueNewtonMeters]) => ({ rpm, torqueNewtonMeters }));
  const limits = createVehicleLimits({
    ...model,
    compiledVehicle: { ...compiledVehicle, powertrain: { ...compiledVehicle.powertrain, torqueCurve } },
  });
  const holds = (v) => limits.drive(v) >= limits.drag(v);
  const cap = limits.speedCap(0);
  for (let v = 0.5; v < cap; v += 0.5) assert.ok(holds(v), `${v} m/s does not hold below the cap ${cap}`);
  assert.ok(!holds(cap + 0.1));
  assert.ok(Array.from({ length: 200 }, (_, i) => cap + i / 5).some((v) => v > cap + 0.2 && holds(v)));
});

test('a speed cap is found in a bounded number of tries, however far past its redline an engine runs', () => {
  const entry = definitions.vehicles.find(({ compiledVehicle }) => compiledVehicle.id === '911_TURBO_3_3_1986');
  const model = createVehicleModel(createRunVehicle(entry, definitions.driving), SIM_DT);
  const { compiledVehicle, powertrain } = model;
  const limits = createVehicleLimits({
    ...model,
    compiledVehicle: { ...compiledVehicle, quadraticDrag: 0 },
    powertrain: { ...powertrain, fuelCutEnterRedlineRatio: 1e14 },
  });
  assert.ok(Number.isFinite(limits.speedCap(0)));
});

// A driver plans to its vehicle's braking, so a vehicle without any is none.
test('a vehicle brakes on both axles', async () => {
  const [sprites, sounds, driving, mechanics, listings] = await Promise.all([
    loadVehicleSpriteFacts(content),
    loadEngineSounds(content),
    ...['driving', 'vehicle', 'vehicle-listing'].map((kind) => content.documents(kind)),
  ]);
  for (const field of ['frontBrakeTorqueMax', 'rearBrakeTorqueMax']) {
    const changed = mechanics.map((file) =>
      file.id === 'TESTAROSSA' ? { ...file, value: { ...file.value, [field]: 0 } } : file,
    );
    const { ok, diagnostics } = compileVehicleDefinitions(sprites, sounds, driving, changed, listings);
    assert.equal(ok, false, field);
    assert.equal(diagnostics[0].path, `/${field}`);
  }
});

/** The TESTAROSSA as `change` changes its document: its model and limits, or why it is refused. */
async function changed(change) {
  const entry = definitions.vehicles.find(({ compiledVehicle }) => compiledVehicle.id === 'TESTAROSSA');
  const { value } = (await content.documents('vehicle')).find(({ id }) => id === 'TESTAROSSA');
  const definition = retuneVehicleMechanics(entry, { ...value, ...change }, 'changed');
  if (!definition.ok) return { diagnostics: definition.diagnostics };
  const model = createVehicleModel(createRunVehicle(definition.value, definitions.driving), SIM_DT);
  return { model, limits: createVehicleLimits(model) };
}

// Soft and short, a vehicle stands on its springs only while its centre of mass is low.
test('every vehicle admitted stands on its springs, brakes and drives; one that would tip over is refused', async () => {
  const seen = new Set();
  for (const desiredCgHeight of [0.08, 0.1, 0.12, 0.13, 0.2, 0.55, 0.57, 0.8]) {
    const { model, limits, diagnostics } = await changed({
      desiredCgHeight,
      frontAxle: 0.5,
      rearAxle: 0.5,
      frontRideFrequency: 0.75,
      rearRideFrequency: 0.75,
      frontDampingRatio: 0.7,
      rearDampingRatio: 0.7,
      frontQTravel: 0.6,
      rearQTravel: 0.6,
    });
    seen.add(!diagnostics);
    if (diagnostics) {
      assert.deepEqual(
        diagnostics.map(({ path }) => path),
        ['/desiredCgHeight'],
      );
      continue;
    }
    assert.ok(limits.brakeLimit(0.8, 1, 1, 0) > 0, `brakes at ${desiredCgHeight} m`);
    assert.ok(limits.driveLimit(10, 0.8, 1, 1, 0) > 0, `drives at ${desiredCgHeight} m`);
    const world = flatWorld();
    const steering = driverSteering(createSteeringRule('center', 1), model, { drive: false, brake: false });
    const car = createVehicle(model, world, { s: 1000, l: 0, initialSpeed: 0 });
    car.pitch = 0.002;
    for (let step = 0; step < 10 / SIM_DT; step++)
      updateVehicle(world, car, model, { steering: 0, throttle: false, brake: false }, steering);
    assert.ok(Math.abs(car.pitch) < 0.002, `at ${desiredCgHeight} m it leans ${car.pitch} rad after 10 s`);
  }
  assert.equal(seen.size, 2);
});

test('an all-wheel drive is bounded by the forces its axles take, whatever radii turn its torque into them', async () => {
  const { value } = (await content.documents('vehicle')).find(({ id }) => id === 'TESTAROSSA');
  // Torque enough that the tires bound the drive.
  const powertrain = {
    ...value.powertrain,
    torqueCurve: value.powertrain.torqueCurve.map(({ rpm, torqueNewtonMeters }) => ({
      rpm,
      torqueNewtonMeters: torqueNewtonMeters * 10,
    })),
  };
  const bound = async (frontDriveTorqueFraction, frontWheelRadius, rearWheelRadius) => {
    const { limits } = await changed({ frontDriveTorqueFraction, frontWheelRadius, rearWheelRadius, powertrain });
    const force = limits.driveLimit(10, 1, 1, 1, 0);
    assert.ok(force > 0 && force < limits.drive(10));
    return force;
  };
  for (const split of [0, 0.3, 0.5, 1])
    for (const [front, rear] of [
      [0.2, 0.4],
      [0.4, 0.2],
    ]) {
      const forces = [split / front, (1 - split) / rear];
      const alike = await bound(forces[0] / (forces[0] + forces[1]), 0.3, 0.3);
      const force = await bound(split, front, rear);
      assert.ok(Math.abs(force - alike) < 1e-3 * alike, `${split} at ${front} and ${rear} m: ${force}, not ${alike}`);
    }
});

// An axle the lateral overloads at rest carries it once the force along the road has moved load enough to it, so the
// forces an axle pair takes may begin above 0. Each axle a metre from the centre of mass, and a load transfer of 0.04 of
// an axle's static load to the m/s².
test('the longitudinal limits are the largest force the axles take, also where they take none smaller', async () => {
  const TRANSFER = 0.04,
    rigid = TRANSFER * VEHICLE_GRAVITY,
    frequency = 2;
  const { model } = await changed({
    frontAxle: 1,
    rearAxle: 1,
    frontRideFrequency: frequency,
    rearRideFrequency: frequency,
    desiredCgHeight: rigid / (1 + (rigid * VEHICLE_GRAVITY) / (2 * Math.PI * frequency) ** 2),
    frontDriveTorqueFraction: 1,
  });
  // The axle `loaded` m/s² of force loads and the one it unloads, each of a friction circle of `grip`: what each leaves
  // of half the vehicle's force under `lateral`, null where it cannot carry that.
  const leaves = (grip, load, lateral) => {
    const radius = grip * VEHICLE_GRAVITY * load;
    return radius > lateral ? Math.sqrt(radius ** 2 - lateral ** 2) / 2 : null;
  };
  const above = { drive: 0, brake: 0 };
  let none = 0;
  for (const [front, rear] of [
    [1.25, 0.75],
    [0.75, 1.25],
    [1, 1],
  ]) {
    const { tires } = model;
    const limits = createVehicleLimits({
      ...model,
      tireLoadSensitivity: 0,
      tires: { front: { ...tires.front, grip: front }, rear: { ...tires.rear, grip: rear } },
    });
    const brakes = [model.compiledVehicle.frontStation, model.compiledVehicle.rearStation].map(
      ({ maxBrakeTorque, rollingRadius }) => maxBrakeTorque / rollingRadius / model.compiledVehicle.mass,
    );
    const drives = (force, lateral) => {
      const own = leaves(front, 1 - TRANSFER * force, lateral);
      return own !== null && own >= force && leaves(rear, 1 + TRANSFER * force, lateral) !== null;
    };
    const stops = (force, lateral) => {
      const axles = [leaves(front, 1 + TRANSFER * force, lateral), leaves(rear, 1 - TRANSFER * force, lateral)];
      return !axles.includes(null) && Math.min(brakes[0], axles[0]) + Math.min(brakes[1], axles[1]) >= force;
    };
    for (let lateral = 0; lateral < 12; lateral += 0.1)
      for (const [kind, most, takes, limit] of [
        ['drive', limits.drive(10), drives, limits.driveLimit(10, 1, 1, 1, lateral)],
        ['brake', limits.brake, stops, limits.brakeLimit(1, 1, 1, lateral)],
      ]) {
        const forces = Array.from({ length: 5001 }, (_, k) => (most * k) / 5000).filter((f) => takes(f, lateral));
        // A range narrower than the bisection's step may be missed.
        if (forces.length > 0 && forces.length < 5) continue;
        const largest = forces.at(-1) ?? 0;
        assert.ok(
          Math.abs(limit - largest) <= most / 2000,
          `${kind}, grips ${front} and ${rear}, lateral ${lateral.toFixed(1)}: ${limit}, not ${largest}`,
        );
        if (forces.length === 0) none++;
        else if (forces[0] > 0) above[kind]++;
      }
  }
  assert.ok(above.drive > 1 && above.brake > 1 && none > 1, JSON.stringify({ above, none }));
});
