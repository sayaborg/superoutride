import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { admitCourseVehicles } from '../../src/content/course-vehicles.js';
import { classOnCourse, loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { compileRunConfiguration } from '../../src/race/run-configuration.js';
import { spriteSetColors } from '../../src/vehicle/vehicle-sprite-set.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';

// The build admits every run the selection offers with the functions run assembly admits a request with (audit C04),
// and every course's crossing cars against the vehicle catalog (C02).
const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const { vehicles } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const series = await loadSeriesCatalog(
  content,
  vehicles,
  await loadScreenPictures(content),
  await loadMusic(content, TEXT_COLUMNS),
);

test('a candidate without its own grid entry starts no run, in RACE or TIME ATTACK', async () => {
  const course = await loadDeliveredCourse(content, 'outrun-a', materials);
  // SUNDAY DRIVERS' family cars, the Beetle's only grid entry taken by the Nova.
  const named = series.seriesClass('sunday-drivers', 'family-cars');
  const settings = classOnCourse(named, course, 'VOLKSWAGEN_BEETLE_1500_1968', vehicles);
  const alone = {
    ...settings,
    entries: settings.entries.map((entry) =>
      entry.vehicle === 'VOLKSWAGEN_BEETLE_1500_1968' ? { ...entry, vehicle: 'CHEVROLET_NOVA_1975' } : entry,
    ),
  };
  for (const mode of ['RACE', 'TIME_ATTACK'])
    assert.throws(
      () =>
        compileRunConfiguration({ mode, vehicleId: 'VOLKSWAGEN_BEETLE_1500_1968', color: null }, course, alone, {
          vehicles,
        }),
      /no grid entry of VOLKSWAGEN_BEETLE_1500_1968/,
    );
});

test('a crossing car is refused where it is written unless it drives a catalog vehicle in one of its colors', () => {
  const vehicle = vehicles[0];
  const [color] = spriteSetColors(vehicle.spriteSet);
  const course = (crossing) => ({
    sections: [
      { id: 'one', crossings: [] },
      { id: 'two', crossings: [{ vehicle: vehicle.compiledVehicle.id, palette: color, s: 12, ...crossing }] },
    ],
  });
  assert.equal(admitCourseVehicles(course({}), vehicles, 'trial').ok, true);
  for (const crossing of [{ palette: 'NO SUCH COLOR' }, { vehicle: 'NO_SUCH_VEHICLE' }]) {
    const result = admitCourseVehicles(course(crossing), vehicles, 'trial');
    assert.equal(result.ok, false);
    assert.equal(result.diagnostics[0].path, '/sections/1/crossings');
  }
});
