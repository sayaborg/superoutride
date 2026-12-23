import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { createPlanCoordinateReader } from '../../src/course/geometry/plan-coordinate-reader.js';
import { compilePlanPath } from '../../src/course/geometry/plan-path.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { createLaneDriving } from '../../src/race/lane-driving.js';
import { compilePlannedDriver, PLANNED_DRIVER } from '../../src/race/planned-driver.js';
import { createVehicleDriving } from '../../src/race/vehicle-driving.js';
import { createVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { createVehicleLimits } from '../../src/vehicle/vehicle-limits.js';

const content = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const entry = definitions.vehicles.find((v) => v.compiledVehicle.id === 'TESTAROSSA');
const model = createVehicleModel(createRunVehicle(entry, definitions.driving), SIM_DT);
const driver = compilePlannedDriver(model, createVehicleLimits(model), 1, 90);

// A straight level road 2 km long, on whose middle every driver's line runs.
const LENGTH = 2000;
const material = Object.freeze({ id: 'ROAD', gripFactor: 1, rollingResistance: 0.01 });
const path = compilePlanPath({ x: 0, z: 0, heading: 0 }, [{ length: LENGTH, curvature: 0 }]);
const road = {
  coordinates: createPlanCoordinateReader(path.segments, path.length, (_s, out) =>
    Object.assign(out, { left: -8, right: 8 }),
  ),
  height: { sampleDifferential: (_s, out) => Object.assign(out, { y: 0, dYdS: 0 }) },
  surfaces: { sample: () => material },
};
const edges = () => ({ left: -8, right: 8 });

/** Drivers on the road behind a vehicle standing across it at `ahead`, or alone, and `body`, one at station `s`. */
function drivers({ s, speed, phase = 0, line = { at: () => 0, lane: null }, ahead = null }) {
  const bodies = [];
  const bodyAt = (station, initialSpeed, driving) => ({
    vehicle: createVehicle(model, road, { s: station, l: 0, initialSpeed }),
    model,
    driving,
    recovered: false,
    sighting: { path: () => 0, standing: false },
  });
  const body = bodyAt(s, speed, createVehicleDriving(driver, line, s, 0, phase));
  bodies.push(body);
  if (ahead !== null)
    for (const l of [-6, -3, 0, 3, 6]) {
      const standing = bodyAt(ahead, 0, null);
      standing.vehicle.course.l = l;
      bodies.push(standing);
    }
  const laneDriving = createLaneDriving({
    road,
    route: { start: 0, end: LENGTH, terminal: null },
    laneField: { roadEdges: edges, groundEdges: edges, recoveryLane: () => 0 },
    roadsideObjects: { objectReach: () => 0, sight() {} },
    bodies,
    lapLength: null,
    sightAhead: PLANNED_DRIVER.lookahead,
  });
  return { body, bodies, laneDriving };
}

// A way goes as far as the plan whose speeds time it, whoever's it is.
test('an appearing vehicle looks as far ahead as it does at its first plan on the road', () => {
  const [s, speed] = [100, 90];
  let farthest = 0;
  const line = { lane: null, at: (station) => ((farthest = Math.max(farthest, station)), 0) };
  const looked = (look) => {
    farthest = 0;
    look();
    return farthest;
  };
  const { body, bodies, laneDriving } = drivers({ s, speed, line });
  laneDriving.observe();
  const driven = looked(() => laneDriving.drive(body));
  bodies.length = 0;
  assert.equal(
    looked(() => laneDriving.appearanceSpeed(model, s, 0, line, driver)),
    driven,
  );
});

// A plan serves the state it was made from: a recovery ends it.
test('a recovered vehicle drives by a plan of where it stands now, whatever it planned before', () => {
  for (let phase = 0; phase < PLANNED_DRIVER.replanSteps; phase++)
    for (const back of [0, 8]) {
      const recovered = (body) => {
        body.vehicle = createVehicle(model, road, { s: 100 - back, l: 0, initialSpeed: 0 });
        body.recovered = true;
        return body;
      };
      // It brakes for the vehicles standing across the road, which are gone once it recovers.
      const held = drivers({ s: 100, speed: 60, phase, ahead: 110 });
      held.laneDriving.observe();
      assert.ok(held.laneDriving.drive(held.body).brake > 0);
      held.bodies.length = 1;
      recovered(held.body);
      held.laneDriving.observe();
      const input = { ...held.laneDriving.drive(held.body) };
      const fresh = drivers({ s: 100 - back, speed: 0 });
      recovered(fresh.body);
      fresh.laneDriving.observe();
      assert.deepEqual(input, { ...fresh.laneDriving.drive(fresh.body) }, `phase ${phase}, ${back} m back`);
    }
});
