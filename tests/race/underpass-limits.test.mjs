import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { readCourseImages } from '../../tools/authoring/read-course-images.ts';
import { compileCourseImages } from '../../tools/authoring/compile-course-images.ts';
import { courseFileSha256 } from '../../tools/authoring/course-file-id.ts';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { compileCourseDocument } from '../../src/course/compiler/compiled-course.js';
import { courseImageNames, readCourseDocument, readCourseDocumentBytes } from '../../src/course/course-document.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { createVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { compileBodyContact } from '../../src/vehicle/physics/body-contact.js';
import { createContactFaces } from '../../src/race/body-contacts.js';
import { createBarrierContacts } from '../../src/race/barrier-contacts.js';
import { createContactLog } from '../../src/race/contact-log.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { createPlanCoordinateSample } from '../../src/course/geometry/plan-coordinate.js';

// FINAL LAP 2 JAPAN: its underpass holds a car within its opening by its course limits, as any limit holds it.
const content = new URL('../../content/originals/', import.meta.url);
const delivered = await readDeliveredContent();
const materials = await loadSurfaceMaterials(delivered);
const definitions = await loadVehicleDefinitions(delivered, await loadEngineSounds(delivered));
const read = await readCourseDocumentBytes(
  new Uint8Array(await readFile(new URL('courses/final-lap-2-japan.course.json', content))),
  'final-lap-2-japan.course.json',
);
assert.ok(read.ok);
const prepared = await compileCourseImages(
  read.value,
  await readCourseImages(
    courseImageNames(read.value),
    async (name) => new Uint8Array(await readFile(new URL(`images/${name}`, content))),
  ),
);
const entry = definitions.vehicles.find((v) => v.compiledVehicle.id === 'TESTAROSSA');
const model = createVehicleModel(createRunVehicle(entry, definitions.driving), SIM_DT);
const contact = compileBodyContact({ frequencyHertz: 8, dampingRatio: 1, barrierFriction: 0.5 });

/** The course as delivered. */
async function course() {
  const admitted = readCourseDocument(structuredClone(prepared.document));
  assert.ok(admitted.ok);
  const compiled = await compileCourseDocument(
    admitted.value,
    'wall-rub',
    await courseFileSha256(admitted.value),
    prepared.images,
    materials,
  );
  assert.ok(compiled.ok, JSON.stringify(compiled.diagnostics));
  return createCourseScene(compiled.value.sections[0], compiled.value.gates, definitions.vehicles);
}

/**
 * Whether one step of the barrier contacts pushes a vehicle at route station `s` and route lateral `l`, moving 20 m/s
 * along the road, backward where `backward`, and 5 m/s to its right.
 */
function pushes(scene, s, l, backward = false) {
  const { runtime } = scene;
  runtime.refresh(Math.max(runtime.route.start, s - 50), s + 50);
  const vehicle = createVehicle(model, runtime.readers, { s, l, initialSpeed: 20 });
  if (backward) {
    vehicle.velocityX = -vehicle.velocityX;
    vehicle.velocityZ = -vehicle.velocityZ;
  }
  const { heading } = runtime.readers.coordinates.toWorld(s, l, createPlanCoordinateSample());
  vehicle.velocityX += 5 * Math.cos(heading);
  vehicle.velocityZ -= 5 * Math.sin(heading);
  const body = {
    id: 'A',
    vehicle,
    model,
    previous: { s, l },
    recovered: false,
    contactForce: { x: 0, y: 0, z: 0 },
  };
  const barriers = createBarrierContacts(
    runtime.readers.coordinates,
    runtime.window,
    runtime.route,
    contact,
    createContactFaces(runtime.readers.coordinates, contact),
    SIM_DT,
    createContactLog('A'),
  );
  let pushed = false;
  barriers([body], () => (pushed = true));
  return pushed;
}

/** The underpass's opening's left edge, metres right of P: where its course limit closes in. */
const OPENING_LEFT = -5.023348;

/** The route station and lateral 0.2 m into the left limit at the middle of the Section where it closes in. */
function intoOpening(scene) {
  const { runtime } = scene;
  runtime.refresh(runtime.route.start, runtime.route.start + 100);
  let reach = runtime.route.start + 100;
  const closes = (o) =>
    o.section.barriers.some((b) => b.keep === 1 && Math.abs(b.lateralAt((b.start + b.end) / 2) - OPENING_LEFT) < 1e-3);
  let occurrence;
  while (!(occurrence = runtime.route.occurrences.find(closes))) {
    assert.ok(reach < runtime.route.start + 20000, `no Section whose limit closes in the first ${reach} m`);
    runtime.refresh(reach, (reach += 1000));
  }
  const line = occurrence.section.barriers.find((b) => b.keep === 1);
  const middle = (line.start + line.end) / 2;
  const l = line.lateralAt(middle) - occurrence.lateralOrigin + (model.compiledVehicle.overallWidth / 2 - 0.2);
  return [occurrence.start + middle, l];
}

test("the underpass's opening is a course limit: it pushes a car at its edge", async () => {
  const scene = await course();
  assert.ok(pushes(scene, ...intoOpening(scene)));
});
