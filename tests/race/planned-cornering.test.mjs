import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { createPlanCoordinateReader } from '../../src/course/geometry/plan-coordinate-reader.js';
import { compilePlanPath } from '../../src/course/geometry/plan-path.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { createVehicleLimits } from '../../src/vehicle/vehicle-limits.js';
import {
  compilePlannedDriver,
  createPlannedDriverWorkspace,
  planDriving,
  plannedFreeSpeed,
  plannedSpeed,
} from '../../src/race/planned-driver.js';
import { SIM_DT } from '../../src/race/fixed-step.js';

const content = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const f40 = definitions.vehicles.find((entry) => entry.compiledVehicle.id === 'FERRARI_F40_1988');
const model = createVehicleModel(createRunVehicle(f40, definitions.driving), SIM_DT);
const limits = createVehicleLimits(model);
const driver = compilePlannedDriver(model, limits, 1, 90, 'grip');

// A road whose plan repeats every 490 m exactly, a circle twice round read again from its start, so a workspace's cells
// at 0 m and at 490 m share their curvature and grip; its height, flat to 490 m and then `rise`, and its rolling
// resistance, `rolling`, may differ there.
function repeatingRoad(rolling, rise) {
  const radius = 490 / (4 * Math.PI);
  const plan = compilePlanPath({ x: 0, z: 0, heading: 0 }, [{ length: 4 * Math.PI * radius, curvature: 1 / radius }]);
  const circle = createPlanCoordinateReader(plan.segments, plan.length, (_s, out) => {
    out.left = -50;
    out.right = 50;
    return out;
  });
  const coordinates = { toWorld: (s, l, out) => circle.toWorld(s % 490, l, out) };
  const height = {
    sampleDifferential(s, out) {
      out.y = rise(s);
      out.dYdS = (rise(s + 1e-3) - rise(s - 1e-3)) / 2e-3;
      return out;
    },
  };
  const material = (s) => Object.freeze({ id: 'ROAD', gripFactor: 1, rollingResistance: rolling(s) });
  return { coordinates, height, surfaces: { sample: (s) => material(s), tread: () => null } };
}

// A plan's speed at a place is the same whatever its workspace read before: each of the cornering inputs the cache
// does not otherwise see (grade, vertical curvature, rolling resistance) changes at 490 m alone.
test("a plan's speed at 490 m does not depend on the plan its workspace made at 0 m", () => {
  const domain = { start: 0, end: 550, terminal: null };
  const flat = () => 0;
  for (const [name, rolling, rise] of [
    ['vertical curvature and grade', () => 0.01, (s) => (s <= 490 ? 0 : (0.004 * (s - 490) ** 2) / 2)],
    ['grade', () => 0.01, (s) => (s <= 490 ? 0 : 0.05 * (s - 490))],
    ['rolling resistance', (s) => (s < 490 ? 0.01 : 0.2), flat],
  ]) {
    const road = repeatingRoad(rolling, rise);
    const reused = createPlannedDriverWorkspace();
    plannedSpeed(road, 0, driver, 0, domain, null, false, reused);
    const after = plannedSpeed(road, 490, driver, 0, domain, null, false, reused);
    const fresh = plannedSpeed(road, 490, driver, 0, domain, null, false, createPlannedDriverWorkspace());
    assert.equal(after, fresh, `${name}: ${after} after a plan at 0 m, ${fresh} fresh`);
  }
});

test('a driver of the least utilization still plans to drive and to brake', () => {
  const road = repeatingRoad(
    () => 0.01,
    () => 0,
  );
  const domain = { start: 0, end: 490, terminal: null };
  for (const utilization of [0.004, 0.005, 0.01]) {
    const least = compilePlannedDriver(model, limits, utilization, 90, 'grip');
    const hundredth = compilePlannedDriver(model, limits, 0.01, 90, 'grip');
    assert.equal(least.braking, hundredth.braking, `${utilization}`);
    const speed = plannedSpeed(road, 0, least, 0, domain);
    assert.ok(speed > 0, `${utilization}: ${speed} m/s`);
    assert.equal(speed, plannedSpeed(road, 0, hundredth, 0, domain), `${utilization}`);
  }
});

// A plan stops reading where nothing farther changes the driver's input now; whoever reads its speeds farther ahead, as
// a way does, asks for the whole of it.
test('a whole plan knows the end of the road, and a corner, beyond what the input now needs', () => {
  const slow = compilePlannedDriver(model, limits, 1, 15, 'grip');
  const flat = { sampleDifferential: (_s, out) => Object.assign(out, { y: 0, dYdS: 0 }) };
  const material = Object.freeze({ id: 'ROAD', gripFactor: 1, rollingResistance: 0.01 });
  const roadOf = (segments) => {
    const plan = compilePlanPath({ x: 0, z: 0, heading: 0 }, segments);
    const coordinates = createPlanCoordinateReader(plan.segments, plan.length, (_s, out) =>
      Object.assign(out, { left: -8, right: 8 }),
    );
    return { coordinates, height: flat, surfaces: { sample: () => material, tread: () => null } };
  };
  const car = { course: { s: 0, l: 0 }, longitudinalSpeed: 15, lateralSpeed: 0 };
  const speedAt = (road, domain, s, whole) => {
    const ws = createPlannedDriverWorkspace();
    planDriving(road, car, slow, 0, ws, domain, null, false, whole);
    return plannedFreeSpeed(ws, s, { node: 0 });
  };
  const straight = roadOf([{ length: 600, curvature: 0 }]);
  const ending = { start: 0, end: 110, terminal: 110 };
  assert.equal(speedAt(straight, ending, 105, true), 0);
  assert.ok(speedAt(straight, ending, 105, false) > 14);
  const bend = roadOf([
    { length: 90, curvature: 0 },
    { length: 5 * Math.PI, curvature: 1 / 5 },
    { length: 500, curvature: 0 },
  ]);
  const open = { start: 0, end: 600, terminal: null };
  assert.ok(speedAt(bend, open, 100, true) < 12);
  assert.ok(speedAt(bend, open, 100, false) > 14);
});
