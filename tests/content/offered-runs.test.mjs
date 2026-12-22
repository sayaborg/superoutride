import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { admitCourseVehicles } from '../../src/content/course-vehicles.js';
import { loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { planRun } from '../../src/race/run-plan.js';
import { withOffer } from '../race/field-class.mjs';
import { spriteSetColors } from '../../src/vehicle/vehicle-sprite-set.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';

// The build plans every run the selection offers with the function run assembly plans a request with (audit C04),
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
  // SUNDAY DRIVERS' family cars, its one grid entry, the player's whichever car, taken by the Nova.
  const named = series.seriesClass('sunday-drivers', 'family-cars');
  const alone = withOffer(named, 'outrun-a', ({ entries }) => ({
    entries: entries.map((entry) => ({ ...entry, car: { vehicle: 'CHEVROLET_NOVA_1975', color: 'none' } })),
  }));
  for (const session of ['RACE', 'TIME_ATTACK'])
    assert.throws(
      () =>
        planRun(
          { runClass: alone, session, vehicleId: 'VOLKSWAGEN_BEETLE_1500_1968', color: null },
          course,
          vehicles,
          'trial',
        ),
      /no grid entry of VOLKSWAGEN_BEETLE_1500_1968/,
    );
});

test('a crossing car is refused where it is written unless it drives a catalog vehicle in one of its colors', () => {
  const vehicle = vehicles[0];
  const [color] = spriteSetColors(vehicle.spriteSet);
  const course = ({ palette = color, ...crossing }) => ({
    sections: [
      { id: 'one', crossings: [], appearance: { crossingPalettes: [] } },
      {
        id: 'two',
        crossings: [{ vehicle: vehicle.compiledVehicle.id, s: 12, ...crossing }],
        appearance: { crossingPalettes: [palette] },
      },
    ],
  });
  assert.equal(admitCourseVehicles(course({}), vehicles, 'trial').ok, true);
  for (const crossing of [{ palette: 'NO SUCH COLOR' }, { vehicle: 'NO_SUCH_VEHICLE' }]) {
    const result = admitCourseVehicles(course(crossing), vehicles, 'trial');
    assert.equal(result.ok, false);
    assert.equal(result.diagnostics[0].path, '/sections/1/crossings');
  }
});
