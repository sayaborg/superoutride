import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { plan } from '../race/field-class.mjs';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';

const content = await readDeliveredContent();
const { vehicles } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const catalog = await loadSeriesCatalog(
  content,
  vehicles,
  await loadScreenPictures(content),
  await loadMusic(content, TEXT_COLUMNS),
);
const materials = await loadSurfaceMaterials(content);
const runClass = catalog.seriesClass('cannonball', 'sports-cars');

/** A vehicle's peak power over its mass, from its mechanics' torque curve. */
const powerToWeight = (id) => {
  const vehicle = vehicles.find((entry) => entry.compiledVehicle.id === id).mechanics;
  const power = Math.max(
    ...vehicle.powertrain.torqueCurve.map((point) => (point.torqueNewtonMeters * point.rpm * 2 * Math.PI) / 60),
  );
  return power / vehicle.mass;
};

test('CANNONBALL: sixteen sports cars, one of each, on the grid by power to weight, the player last', () => {
  assert.equal(runClass.vehicles.length, 16);
  assert.equal(new Set(runClass.vehicles).size, 16);
  const ratios = runClass.vehicles.map(powerToWeight);
  assert.deepEqual(
    ratios,
    [...ratios].sort((a, b) => a - b),
  );
  assert.equal(runClass.playerSlot, 'last');
});

test("CANNONBALL: TURBO OUTRUN's sections and TOP SPEED's roads, each with its lane traffic, without a clock", async () => {
  const courses = [1, 2, 3, 4]
    .map((n) => `turbo-outrun-section-${n}`)
    .concat(['a', 'b', 'c', 'd'].map((x) => `top-speed-${x}`));
  for (const courseId of courses) {
    const course = await loadDeliveredCourse(content, courseId, materials);
    const race = plan(runClass, course, vehicles, 'FERRARI_F40_1988');
    assert.equal(race.timeMargin, null);
    assert.deepEqual(
      race.traffic.map((group) => [group.path, group.speedKilometersPerHour]),
      [['lane', 90]],
    );
    assert.deepEqual(
      race.entries.map((entry) => [entry.vehicleId, race.grid.indexOf(entry.slot)]).sort((a, b) => a[1] - b[1]),
      runClass.vehicles.map((id, slot) => [id, slot]),
    );
  }
});
