import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { classOnCourse, loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { loadPuffs } from '../../src/content/puff-catalog.js';
import { prepareRun } from '../../src/race/run-preparation.js';
import { createCourseRace } from '../../src/race/course-race.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { createCameraRig, updateCamera } from '../../src/view/camera.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { DEFAULT_CAMERAS } from '../../src/shell/player-record.js';
import { createPuffs, PUFF_LIMIT } from '../../src/view/puffs.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const puffs = await loadPuffs(
  content,
  materials.source.materials.map((material) => material.id),
);

// A step's puffs are bounded by what the live puffs hold, whatever the records ask: a joule of bottoming on the start's
// asphalt throws 1e17 puffs at a body's `joulesPerPuff` of 1e-17, of which the step throws what fits, and lets the rest go.
test('a step throws no more puffs than the live puffs hold, however much its work carries', async () => {
  const series = await loadSeriesCatalog(
    content,
    definitions.vehicles,
    await loadScreenPictures(content),
    await loadMusic(content, TEXT_COLUMNS),
  );
  const course = await loadDeliveredCourse(content, 'tsukuba', materials);
  const runClass = classOnCourse(series.seriesClass('free-play', 'solo'), course, 'TESTAROSSA', definitions.vehicles);
  const catalog = { vehicles: definitions.vehicles, driving: definitions.driving, materials };
  const request = { mode: 'RACE', vehicleId: 'TESTAROSSA', color: null };
  const setup = (await prepareRun(content, catalog, course, runClass, request, 0)).resolve(1);
  const scene = createCourseScene(course.sections[0], course.gates, definitions.vehicles);
  const race = createCourseRace({ setup, runtime: scene.runtime });
  race.start();
  race.advance(null);
  const player = race.observe().player;
  const camera = updateCamera(createCameraRig(), scene.world, player, CAMERA_DEFINITION, DEFAULT_CAMERAS.car);
  const { source } = puffs;
  const fine = { ...source, sides: { ...source.sides, body: { ...source.sides.body, joulesPerPuff: 1e-17 } } };
  const thrown = createPuffs(puffs, definitions.vehicles, () => fine);
  const rubbing = { ...player, rubs: { ...player.rubs, bottom: 1 } };
  for (let step = 0; step < 3; step++) {
    thrown.advance([rubbing], camera, scene);
    assert.ok(thrown.count > 0 && thrown.count <= PUFF_LIMIT, `${thrown.count} puffs`);
  }
});
