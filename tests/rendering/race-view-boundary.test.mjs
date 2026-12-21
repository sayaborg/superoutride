import { createVehicleSprites } from '../../src/view/vehicle-sprites.js';
import assert from 'node:assert/strict';
import { IndexedPattern } from '../../src/image/indexed-image.js';
import test from 'node:test';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { createVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { loadVehicleDefinitions, loadVehicleSpriteSets } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { createCourseRace } from '../../src/race/course-race.js';
import { resolveRunSetup } from '../../src/race/run-setup.js';
import { compileRunConfiguration } from '../../src/race/run-configuration.js';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { createCameraRig, updateCamera } from '../../src/view/camera.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { createRaceSprites } from '../../src/view/race-sprites.js';
import { fieldClass } from '../race/field-class.mjs';
import { createLogicalFrame } from '../../src/view/display-scale.js';
import { createTextLayer } from '../../src/view/text-layer.js';
import { loadTextTiles } from '../../src/content/text-tiles-catalog.js';
import { drawRivalMarker } from '../../src/view/rival-marker.js';

const definitionContent = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(definitionContent, await loadEngineSounds(definitionContent));
const sets = await loadVehicleSpriteSets(definitionContent);

async function setup() {
  const materials = await loadSurfaceMaterials(definitionContent);
  const course = await loadDeliveredCourse(definitionContent, 'tsukuba', materials);
  const testarossa = definitions.vehicles.find((v) => v.compiledVehicle.id === 'TESTAROSSA');
  const scene = createCourseScene(course.sections[0], course.gates, definitions.vehicles);
  const assets = createVehicleSprites(sets[testarossa.spriteSet.id], testarossa.listing.visuals.palette);
  const compiledVehicle = createRunVehicle(
    definitions.vehicles.find((v) => v.compiledVehicle.id === 'TESTAROSSA'),
    definitions.driving,
  );
  return { course, materials, assets, scene, compiledVehicle };
}

test('shared route keeps vehicle and camera coordinates across forward and reverse seams', async () => {
  const { course, scene, compiledVehicle } = await setup();
  // Route readers only, without a race: vehicles are placed directly at the seam.
  const model = createVehicleModel(compiledVehicle, SIM_DT);
  const spawn = (s) => createVehicle(model, scene.world, { s, l: 0, initialSpeed: 0 });
  const link = course.sections[0].exit;
  const seam = link.from.section.coordinates.domain.end;
  scene.runtime.refresh(0, seam + 100);
  const rig = createCameraRig();
  rig.yaw = 0.7;
  rig.initialized = true;
  for (const [s, ordinal] of [
    [seam + 1, 1],
    [seam - 1, 0],
  ]) {
    const vehicle = spawn(s);
    const before = { ...rig };
    const pose = { x: vehicle.x, z: vehicle.z, yaw: vehicle.yaw, s: vehicle.course.s, l: vehicle.course.l };
    scene.runtime.refresh(s, s);
    assert.equal(scene.runtime.route.at(s).ordinal, ordinal);
    assert.deepEqual(rig, before, 'race must not mutate an observer camera');
    assert.deepEqual({ x: vehicle.x, z: vehicle.z, yaw: vehicle.yaw, s: vehicle.course.s, l: vehicle.course.l }, pose);
  }
});

test('the view assembles fifteen rival sprites from race observations', async () => {
  const { course, scene, compiledVehicle } = await setup();
  const id = compiledVehicle.vehicleDefinition.compiledVehicle.id;
  const field = fieldClass(course, id, { rivals: 15 });
  const configuration = compileRunConfiguration({ mode: 'RACE', vehicleId: id, color: null }, course, field, {
    vehicles: definitions.vehicles,
  });
  const settings = resolveRunSetup(course, field, configuration, 0, compiledVehicle, null, {
    vehicleOf: () => ({ vehicle: compiledVehicle }),
  });
  const race = createCourseRace({ setup: settings, runtime: scene.runtime });
  assert.equal(race.rivals.length, 15);
  assert.deepEqual(race.advance({ steering: 0, throttle: false, brake: false }), { recovered: false, barriers: [] });
  const observed = race.observe();
  assert.equal(observed.rivals.length, 15);
  const camera = updateCamera(createCameraRig(), scene.world, observed.player, CAMERA_DEFINITION, 'FACING');
  const sprites = createRaceSprites(
    definitions.vehicles,
    (id) => sets[id],
    () => true,
  )(observed.rivals, camera, scene.world);
  assert.equal(sprites.length, observed.rivals.length);
  assert.deepEqual(
    sprites.map((s) => s.name),
    observed.rivals.map((a) => a.id),
  );
  assert.ok(sprites.every((s) => s.asset && Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.z)));
});

test('the opponent is the competitor just above the player, or second when the player leads; the frame marks it', async () => {
  const { course, scene, compiledVehicle } = await setup();
  const id = compiledVehicle.vehicleDefinition.compiledVehicle.id;
  const raceOf = (rivals, playerSlot = 'last') => {
    const field = { ...fieldClass(course, id, { rivals }), playerSlot };
    const configuration = compileRunConfiguration({ mode: 'RACE', vehicleId: id, color: null }, course, field, {
      vehicles: definitions.vehicles,
    });
    const setup = resolveRunSetup(course, field, configuration, 0, compiledVehicle, null, {
      vehicleOf: () => ({ vehicle: compiledVehicle }),
    });
    return createCourseRace({ setup, runtime: scene.runtime });
  };
  const race = raceOf(1);
  race.start();
  // The rival stands in the slot in front of the player: the opponent, first and measured ahead of it.
  assert.deepEqual([race.opponent.id, race.opponent.rank, race.opponent.gap > 0], [race.rivals[0].id, 1, true]);
  const frame = createLogicalFrame();
  const rig = createCameraRig();
  const pictures = createRaceSprites(
    definitions.vehicles,
    (id) => sets[id],
    () => true,
  );
  const frameShows = () => {
    const observed = race.observe();
    const camera = updateCamera(rig, scene.world, observed.player, CAMERA_DEFINITION, 'FACING');
    return scene.render(
      frame,
      null,
      camera,
      pictures(observed.rivals, camera, scene.world),
      [],
      [],
      null,
      race.opponent.id,
    );
  };
  // On the grid it stands beside the camera's view, off the frame: no marker.
  assert.equal(frameShows(), null);
  // Once the field runs, it comes into view ahead, its picture entering the frame from the side.
  let shown = null;
  for (let step = 0; step < 900 && !shown; step++) {
    race.advance(null);
    shown = frameShows();
  }
  assert.ok(shown && Number.isFinite(shown.x) && shown.top < frame.height, 'the rival comes into view');
  // Behind a picture of one of its own colors, it shows nowhere: what shows is which picture a pixel holds, not its
  // color. The frame finished with the mark is the frame without it.
  {
    const observed = race.observe();
    const camera = updateCamera(rig, scene.world, observed.player, CAMERA_DEFINITION, 'FACING');
    const others = pictures(observed.rivals, camera, scene.world);
    const watched = others.find((picture) => picture.name === race.opponent.id);
    const render = (drawn, id) => [
      scene.render(frame, null, camera, drawn, [], [], null, id),
      new Uint16Array(frame.pixels),
    ];
    const [open, marked] = render(others, race.opponent.id);
    const [, plain] = render(others, null);
    const [, without] = render(
      others.filter((picture) => picture !== watched),
      null,
    );
    assert.ok(open !== null);
    assert.deepEqual(marked, plain);
    const color = plain[plain.findIndex((pixel, i) => pixel !== without[i])];
    const W = 1600,
      H = 800;
    const level = {
      width: W,
      height: H,
      anchorX: (W - 1) / 2,
      anchorY: H - 0.5,
      pattern: new IndexedPattern(W, H, new Uint8Array(W * H).fill(1)),
      paletteRgb555: [0, color],
      shadow: null,
    };
    const cover = {
      ...watched,
      name: 'cover',
      sRender: watched.sRender - 1,
      asset: { name: 'cover', levels: [level] },
    };
    assert.equal(render([...others, cover], race.opponent.id)[0], null);
  }
  // A picture the frame does not draw is not found.
  const camera = updateCamera(rig, scene.world, race.observe().player, CAMERA_DEFINITION, 'FACING');
  assert.equal(scene.render(frame, null, camera, [], [], [], null, race.opponent.id), null);
  // The marker stands within the frame wherever the picture is.
  const text = createTextLayer(await loadTextTiles(definitionContent));
  for (const at of [shown, { x: -50, top: -100 }, { x: 400, top: 500 }])
    assert.doesNotThrow(() => drawRivalMarker(frame, text, at, '12th'));
  // With two rivals ahead of it on the grid, the player's opponent is the second, the one just above it.
  const two = raceOf(2);
  two.start();
  assert.deepEqual([two.standing.rank, two.opponent.rank, two.opponent.gap > 0], [3, 2, true]);
  const second = two.rivals.find((rival) => rival.id === two.opponent.id);
  const first = two.rivals.find((rival) => rival.id !== two.opponent.id);
  assert.ok(first.progress.s > second.progress.s);
  // Leading on the grid, the player's opponent is the second, behind it.
  const leading = raceOf(2, 'first');
  leading.start();
  assert.deepEqual([leading.standing.rank, leading.opponent.rank, leading.opponent.gap < 0], [1, 2, true]);
  // Alone, the player has none.
  const alone = raceOf(0);
  alone.start();
  assert.equal(alone.opponent, null);
});
