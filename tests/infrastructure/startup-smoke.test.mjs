import { createVehicleSprites } from '../../src/view/vehicle-sprites.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { createRenderMeasurements } from '../../src/view/renderer.js';
import { createVehicle, updateVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { driverSteering } from '../../src/vehicle/steering-rule.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { loadVehicleDefinitions, loadVehicleSpriteSets } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createCameraRig, updateCamera } from '../../src/view/camera.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { createLogicalFrame, createSceneFrame } from '../../src/view/display-scale.js';
import { courseStartGrid } from '../../src/course/compiler/course-rules.js';
import { createPlanCoordinateSample } from '../../src/course/geometry/plan-coordinate.js';
import { routePosition } from '../../src/course/course-route.js';
import { routeCamera } from '../../src/view/route-camera.js';

const definitionContent = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(definitionContent, await loadEngineSounds(definitionContent));
const sets = await loadVehicleSpriteSets(definitionContent);

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
/** What a rendering reads and may not write: the vehicle, the Route's window and its readers' answers at the camera. */
const stateOf = ({ runtime }, vehicle, s) => ({
  vehicle: JSON.stringify(vehicle),
  occurrences: runtime.route.occurrences.map(({ ordinal, section, start, end }) => [ordinal, section.id, start, end]),
  answers: [0, 40, 120].map((ahead) => {
    const { coordinates, height } = runtime.readers;
    return [{ ...coordinates.toWorld(s + ahead, 1, createPlanCoordinateSample()) }, height.sample(s + ahead)];
  }),
});

for (const { id: stem } of content.manifest.files.filter((file) => file.kind === 'course'))
  test(`${stem} compiles and starts through the shared driving scene`, async () => {
    const course = await loadDeliveredCourse(content, stem, materials);
    const entry = definitions.vehicles[0];
    const scene = createCourseScene(course.sections[0], course.gates, definitions.vehicles);
    const sprites = createVehicleSprites(sets[entry.spriteSet.id], entry.listing.visuals.palette);
    const model = createVehicleModel(createRunVehicle(entry, definitions.driving), SIM_DT);
    const steering = driverSteering(definitions.driving.compiledDriving.defaultSteering, model);
    // The player's grid slot, as a product run places it.
    const slot = courseStartGrid(course.gates, entry.listing.form === 'bike').at(-1);
    const start = routePosition(scene.runtime.route.beginning, slot.at.s, slot.l);
    const vehicle = createVehicle(model, scene.world, {
      ...start,
      initialSpeed: 0,
    });
    const rig = createCameraRig(),
      target = createLogicalFrame();
    const player = { vehicle, set: sprites.off };
    for (let frame = 0; frame < 3; frame++) {
      updateVehicle(scene.world, vehicle, model, { steering: 0, throttle: true, brake: false }, steering);
      const camera = updateCamera(rig, scene.world, vehicle, CAMERA_DEFINITION, 'FACING');
      target.pixels.fill(0);
      const result = createRenderMeasurements();
      scene.render(target, player, camera, [], [], [], result);
      assert.ok(result.stripGround.outputPixels > 0);
      // Rendering again over a cleared frame draws the same pixels, and changes neither the vehicle, the Route's window
      // nor what its readers answer.
      const state = () => stateOf(scene, vehicle, camera.s);
      const before = state(),
        drawn = target.pixels.slice();
      target.pixels.fill(0);
      scene.render(target, player, camera, [], [], [], result);
      assert.deepEqual(state(), before);
      assert.deepEqual(target.pixels, drawn);
      assert.ok([vehicle.x, vehicle.y, vehicle.z, camera.s].every(Number.isFinite));
      assert.ok(
        target.pixels.some((pixel) => pixel !== 0),
        `frame ${frame} was not drawn`,
      );
      // A camera ahead of the grid looking back draws the road it reads the other way.
      const back = routeCamera(
        scene.world,
        { s: start.s + 20, l: 0, height: 2, aim: 0, back: true },
        CAMERA_DEFINITION,
      );
      scene.render(target, null, back, [], [], [], result);
      assert.ok(result.stripGround.outputPixels > 0, `backward frame ${frame} drew no ground`);
    }
    // Finer scene frames, k = 2 and k = 4.5, draw the same scene.
    for (const m of [160, 360]) {
      const fine = createSceneFrame(m),
        camera = updateCamera(rig, scene.world, vehicle, CAMERA_DEFINITION, 'FACING');
      const result = createRenderMeasurements();
      scene.render(fine, player, camera, [], [], [], result);
      assert.ok(result.stripGround.outputPixels > 0, `the ${fine.width}×${fine.height} frame drew no ground`);
    }
  });
