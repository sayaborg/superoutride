import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { plan } from '../race/field-class.mjs';
import { compilePuffDocument, loadPuffs, PUFF_TEXELS, PUFF_RANGES } from '../../src/content/puff-catalog.js';
import { fly } from '../../src/core/flight.js';
import { puffPictures, puffPictureTexels } from '../../src/image/puff-pictures.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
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
const materialIds = materials.source.materials.map((material) => material.id);
const puffs = await loadPuffs(content, materialIds);

/** A race one step after its start at TSUKUBA: its scene, its player and the camera behind it. */
async function started() {
  const series = await loadSeriesCatalog(
    content,
    definitions.vehicles,
    await loadScreenPictures(content),
    await loadMusic(content, TEXT_COLUMNS),
  );
  const course = await loadDeliveredCourse(content, 'tsukuba', materials);
  const catalog = { vehicles: definitions.vehicles, driving: definitions.driving, materials };
  const planned = plan(series.seriesClass('free-play', 'solo'), course, definitions.vehicles, 'TESTAROSSA');
  const setup = (await prepareRun(content, catalog, planned)).resolve(1);
  const scene = createCourseScene(course.sections[0], course.gates, definitions.vehicles);
  const race = createCourseRace({ setup, runtime: scene.runtime });
  race.start();
  race.advance(null);
  const player = race.observe().player;
  const camera = updateCamera(createCameraRig(), scene.world, player, CAMERA_DEFINITION, DEFAULT_CAMERAS.car);
  return { scene, player, camera };
}

// A step's puffs are bounded by what the live puffs hold, whatever the records ask: bottoming on the start's asphalt, its
// work over four times what that many puffs carry, throws what fits, and lets the rest go.
test('a step throws no more puffs than the live puffs hold, however much its work carries', async () => {
  const { scene, player, camera } = await started();
  const { source } = puffs;
  const fine = {
    ...source,
    sides: { ...source.sides, body: { ...source.sides.body, joulesPerPuff: PUFF_RANGES.joulesPerPuff[0] } },
  };
  const thrown = createPuffs(puffs, definitions.vehicles, () => fine);
  const asked = 4 * PUFF_LIMIT + 1.25;
  const rubbing = { ...player, rubs: { ...player.rubs, bottom: asked * fine.sides.body.joulesPerPuff } };
  // Puffs take their kind's shapes in turn as they are thrown: every one thrown lives on where no turn is skipped.
  const looks = [];
  for (let step = 0; step < 3; step++) {
    thrown.advance([rubbing], camera, scene);
    assert.equal(thrown.count, PUFF_LIMIT, `step ${step}: puffs alive`);
    looks.push(...thrown.sprites(scene.world.coordinates).map((sprite) => sprite.asset));
  }
  const shapes = new Set(looks).size;
  assert.ok(shapes > 1 && Math.floor(asked - PUFF_LIMIT) % shapes > 0, `${shapes} shapes tell a skipped turn`);
  assert.ok(looks.every((look, i) => look === looks[i % shapes]));
});

test('a vehicle beyond the drawing depth carries nothing back into it', async () => {
  const { scene, player, camera } = await started();
  const { joulesPerPuff } = puffs.source.sides.body;
  const rubbing = (share, course = player.course) => ({
    ...player,
    course,
    rubs: { ...player.rubs, bottom: share * joulesPerPuff },
  });
  const count = (...steps) => {
    const thrown = createPuffs(puffs, definitions.vehicles);
    for (const actor of steps) thrown.advance([actor], camera, scene);
    return thrown.count;
  };
  const away = rubbing(0, { ...player.course, s: player.course.s + 2000 });
  assert.equal(count(rubbing(0.9), rubbing(0), rubbing(0.2)), 1);
  assert.equal(count(rubbing(0.9), away, rubbing(0.2)), 0);
});

test('flames that leave no puff, off the road, take none of another vehicle’s', async () => {
  const { scene, player, camera } = await started();
  const thrown = createPuffs(puffs, definitions.vehicles);
  const firing = (afterfire) => [
    { ...player, id: 'off', x: player.x + 1e5, powertrain: { ...player.powertrain, afterfire: afterfire * 1000 } },
    { ...player, powertrain: { ...player.powertrain, afterfire: afterfire * 2 } },
  ];
  thrown.advance(firing(0), camera, scene);
  assert.equal(thrown.count, 0);
  thrown.advance(firing(1), camera, scene);
  assert.equal(thrown.count, 2);
});

test('a number beyond its range, or pictures beyond their texels, are refused before anything is baked', () => {
  const { source } = puffs,
    [name] = Object.keys(source.kinds);
  // The document with one kind's values changed: null where admitted, else where it is refused.
  const refused = (changes) => {
    const result = compilePuffDocument(
      { ...source, kinds: { ...source.kinds, [name]: { ...source.kinds[name], ...changes } } },
      '',
      materialIds,
    );
    return result.ok ? null : result.diagnostics[0].path;
  };
  const still = { growthMps: 0, startDiameterMeters: 1, lifeSeconds: 0.01 };
  for (const field of Object.keys(source.kinds[name]).filter((key) => key !== 'color')) {
    const [least, most] = PUFF_RANGES[field];
    for (const value of [least, most]) assert.equal(refused({ ...still, [field]: value }), null, `${field} ${value}`);
    for (const value of [least - 1e-6, most + 1e-6, 2 ** 32])
      assert.equal(refused({ ...still, [field]: value }), `/kinds/${name}/${field}`, `${field} ${value}`);
  }
  assert.equal(refused({ particles: 1.5 }), `/kinds/${name}/particles`);
  const grown = { startDiameterMeters: 10, growthMps: 20, lifeSeconds: 60 };
  assert.ok(puffPictureTexels({ ...source.kinds[name], ...grown }) > PUFF_TEXELS);
  assert.equal(refused(grown), `/kinds/${name}/growthMps`);
});

test('the kinds thrown share one limit of texels, which a kind only held takes nothing of', () => {
  const { source } = puffs,
    { tire, body } = source.sides;
  // Of over half the limit each, one of them holds alone and two do not.
  const large = { ...source.kinds[tire.kind], startDiameterMeters: 10, growthMps: 7, lifeSeconds: 1 };
  assert.ok(puffPictureTexels(large) <= PUFF_TEXELS && 2 * puffPictureTexels(large) > PUFF_TEXELS);
  const refused = (kinds) => {
    const result = compilePuffDocument({ ...source, kinds: { ...source.kinds, ...kinds } }, '', materialIds);
    return result.ok ? null : result.diagnostics[0].path;
  };
  assert.equal(refused({ [tire.kind]: large, held: large }), null);
  assert.equal(refused({ [tire.kind]: large, [body.kind]: large }), '/kinds');
});

test('at either end of their ranges a puff flies to the end of its life with finite places and speeds', () => {
  for (const holdSeconds of PUFF_RANGES.responseSeconds)
    for (const rise of PUFF_RANGES.riseMps) {
      const point = { s: 0, l: 0, y: 0, speedS: 100, speedL: 100, speedY: 100 };
      const air = { holdSeconds, pullMps2: rise / holdSeconds };
      for (let t = 0; t < PUFF_RANGES.lifeSeconds[1]; t += SIM_DT) fly(point, SIM_DT, air, () => -1e6);
      for (const [key, value] of Object.entries(point)) assert.ok(Number.isFinite(value), `${key} ${value}`);
    }
});

test("a kind's color bakes no pictures anew, and its shape does", () => {
  const [name, kind] = Object.entries(puffs.source.kinds).find(([, { color }]) => color !== undefined);
  const pictures = puffPictures(name, kind);
  assert.equal(puffPictures(name, { ...kind, color: 1 }), pictures);
  const other = puffPictures(name, { ...kind, particles: kind.particles + 1 });
  assert.notEqual(other, pictures);
  // One generation of a kind is kept: the one before is baked again.
  assert.notEqual(puffPictures(name, kind), pictures);
});
