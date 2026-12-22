import { createVehicleSprites } from '../../src/view/vehicle-sprites.js';
import assert from 'node:assert/strict';
import { IndexedPattern } from '../../src/image/indexed-image.js';
import test from 'node:test';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { createVehicle, placeVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { loadVehicleDefinitions, loadVehicleSpriteSets } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { wrapAngle } from '../../src/core/math.js';
import { createCourseRace } from '../../src/race/course-race.js';
import { resolveRunSetup } from '../../src/race/run-setup.js';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { createCameraRig, resetCameraRig, updateCamera } from '../../src/view/camera.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { createRaceSprites } from '../../src/view/race-sprites.js';
import { fieldPlan } from '../race/field-class.mjs';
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

test('a vehicle and its camera cross a seam of the route, forward and back, as they move along any road', async () => {
  const { course, scene, compiledVehicle } = await setup();
  const { runtime, world } = scene;
  // Route readers only, without a race: the one vehicle is placed directly, 1 m before the seam and 1 m past it.
  const seam = course.sections[0].exit.from.section.coordinates.domain.end;
  const model = createVehicleModel(compiledVehicle, SIM_DT);
  const vehicle = createVehicle(model, world, { s: seam - 1, l: 0, initialSpeed: 0 });
  const rig = createCameraRig();
  const at = (s) => {
    placeVehicle(runtime.readers, vehicle, model, { s, l: 0, turn: 0, speed: 0 });
    runtime.refresh(s, s);
    resetCameraRig(rig);
    const camera = updateCamera(rig, world, vehicle, CAMERA_DEFINITION, 'FACING');
    return { ordinal: runtime.route.at(s).ordinal, x: vehicle.x, z: vehicle.z, camera };
  };
  const before = at(seam - 1),
    past = at(seam + 1);
  assert.deepEqual([before.ordinal, past.ordinal], [0, 1]);
  const near = (value, expected, what) => assert.ok(Math.abs(value - expected) < 0.01, `${what}: ${value}`);
  near(Math.hypot(past.x - before.x, past.z - before.z), 2, 'the vehicle moves');
  near(Math.hypot(past.camera.x - before.camera.x, past.camera.z - before.camera.z), 2, 'the camera moves');
  near(past.camera.s - before.camera.s, 2, "the camera's station moves");
  near(wrapAngle(past.camera.yaw - before.camera.yaw), 0, 'the camera turns');
  assert.deepEqual(at(seam - 1), before);
});

test('the view assembles fifteen rival sprites from race observations', async () => {
  const { course, scene, compiledVehicle } = await setup();
  const id = compiledVehicle.vehicleDefinition.compiledVehicle.id;
  const field = fieldPlan(course, definitions.vehicles, id, { rivals: 15 });
  const settings = resolveRunSetup(field, 0, compiledVehicle, null, {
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
    sprites.map((s) => s.vehicle),
    observed.rivals.map((a) => a.id),
  );
  assert.ok(sprites.every((s) => s.asset && Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.z)));
});

test('the opponent is the competitor just above the player, or second when the player leads; the frame marks it', async () => {
  const { course, scene, compiledVehicle } = await setup();
  const id = compiledVehicle.vehicleDefinition.compiledVehicle.id;
  const raceOf = (rivals, playerSlot = 'last') => {
    const field = fieldPlan(course, definitions.vehicles, id, { rivals, playerSlot });
    const setup = resolveRunSetup(field, 0, compiledVehicle, null, {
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
    const watched = others.find((picture) => picture.vehicle === race.opponent.id);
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
      vehicle: undefined,
      sRender: watched.sRender - 1,
      asset: { name: 'cover', levels: [level] },
    };
    assert.equal(render([...others, cover], race.opponent.id)[0], null);
    // An image named as the opponent is no vehicle: far or near of it, or alone, the mark is the vehicle's own.
    const namesake = (d) => ({
      ...watched,
      vehicle: undefined,
      sRender: watched.sRender + d,
      asset: { ...watched.asset, name: race.opponent.id },
    });
    assert.deepEqual(render([namesake(5), ...others], race.opponent.id)[0], open);
    assert.equal(render([namesake(0)], race.opponent.id)[0], null);
  }
  // A picture the frame does not draw is not found.
  const camera = updateCamera(rig, scene.world, race.observe().player, CAMERA_DEFINITION, 'FACING');
  assert.equal(scene.render(frame, null, camera, [], [], [], null, race.opponent.id), null);
  // The marker stands whole within the frame wherever the picture is: the pixels it draws lie as one drawn mid-frame's.
  const text = createTextLayer(await loadTextTiles(definitionContent));
  const { width, height } = frame;
  const marks = (at) => {
    const blank = createLogicalFrame();
    drawRivalMarker(blank, text, at, '12th');
    const drawn = [...blank.pixels.entries()].filter(([, pixel]) => pixel !== 0);
    const left = Math.min(...drawn.map(([i]) => i % width)),
      top = Math.min(...drawn.map(([i]) => Math.floor(i / width)));
    return drawn.map(([i, pixel]) => [(i % width) - left, Math.floor(i / width) - top, pixel]);
  };
  const whole = marks({ x: width / 2, top: height / 2 });
  assert.ok(whole.length > 0);
  for (const at of [shown, { x: -50, top: -100 }, { x: 400, top: 500 }]) assert.deepEqual(marks(at), whole);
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
