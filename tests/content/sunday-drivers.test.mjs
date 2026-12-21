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
const course = await loadDeliveredCourse(content, 'outrun-b', await loadSurfaceMaterials(content));
const runClass = catalog.seriesClass('sunday-drivers', 'family-cars');

test("SUNDAY DRIVERS: the player alone in whichever of its three cars, among OUTRUN's lane cars in DRIFT SPEC at full speed on the racing line", () => {
  assert.deepEqual(runClass.vehicles, [
    'VOLKSWAGEN_BEETLE_1500_1968',
    'CHEVROLET_NOVA_1975',
    'FORD_LTD_COUNTRY_SQUIRE_1979',
  ]);
  for (const vehicleId of runClass.vehicles) {
    const race = plan(runClass, course, vehicles, vehicleId);
    assert.deepEqual(
      race.entries.map((entry) => [entry.vehicleId, race.grid.indexOf(entry.slot)]),
      [[vehicleId, 0]],
    );
    assert.equal(race.timeMargin, 1.35);
    assert.deepEqual(
      race.traffic.map((group) => [
        group.path,
        group.speedKilometersPerHour,
        group.vehicles.every((id) => id.endsWith('_DRIFT_TUNED')),
      ]),
      [['line', null, true]],
    );
  }
});
