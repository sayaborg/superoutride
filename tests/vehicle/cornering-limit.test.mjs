import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { compileVehicleDefinitions, loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadVehicleSpriteFacts } from '../../src/content/vehicle-sprite-index.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { VEHICLE_GRAVITY } from '../../src/vehicle/physics/vehicle-state.js';
import { createVehicleLimits } from '../../src/vehicle/vehicle-limits.js';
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
