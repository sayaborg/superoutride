import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { plan, withOffer } from './field-class.mjs';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { courseStartGrid } from '../../src/course/compiler/course-rules.js';
import { resolveRunSetup } from '../../src/race/run-setup.js';

const content = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const catalog = { vehicles: definitions.vehicles };
const series = await loadSeriesCatalog(
  content,
  definitions.vehicles,
  await loadScreenPictures(content),
  await loadMusic(content, TEXT_COLUMNS),
);
const course = await loadDeliveredCourse(content, 'tsukuba', await loadSurfaceMaterials(content));
const vehicle = createRunVehicle(
  definitions.vehicles.find((v) => v.compiledVehicle.id === 'TESTAROSSA'),
  definitions.driving,
);

/**
 * FREE PLAY's RACE on TSUKUBA with the TESTAROSSA, its field cut to `rivals` rivals: its run's entries, resolved without
 * a source of other vehicles, so a rival planned in one is refused.
 */
function freePlayRace(rivals) {
  const runClass = withOffer(series.seriesClass('free-play', 'race'), course.id, ({ entries }) => ({
    entries: entries.slice(0, rivals + 1),
  }));
  const planned = plan(runClass, course, catalog.vehicles, 'TESTAROSSA');
  return resolveRunSetup(planned, 0, vehicle).entries;
}

test("FREE PLAY's RACE fills the grid from the front, the rivals first and the player behind them", () => {
  const grid = courseStartGrid(course.gates, false);
  for (const rivals of [0, 3, 15]) {
    const entries = freePlayRace(rivals);
    const slotOf = new Map(entries.map((entry) => [entry.id, grid.indexOf(entry.slot)]));
    assert.equal(slotOf.get('PLAYER'), rivals, `${rivals} rivals`);
    for (let k = 0; k < rivals; k++) assert.equal(slotOf.get(`RIVAL_${String(k + 1).padStart(2, '0')}`), k);
  }
  // Its rivals are the player's vehicle, in colors the run's seed draws apart from the player's while it has others.
  const entries = freePlayRace(3);
  assert.ok(entries.every((entry) => entry.vehicle === vehicle));
  assert.ok(entries.slice(1).every((entry) => entry.color !== entries[0].color));
});
