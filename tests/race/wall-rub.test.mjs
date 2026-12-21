import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { readCourseImages } from '../../tools/course/read-course-images.ts';
import { compileCourseImages } from '../../tools/course/compile-course-images.ts';
import { courseFileSha256 } from '../../tools/course/course-file-id.ts';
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

// FINAL LAP 2 JAPAN: its two underpass walls are solid, drawn by the pictures beside them.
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
  return createCourseScene(compiled.value.entry, compiled.value.gates, definitions.vehicles);
}

/**
 * The rubbing work one step of the barrier contacts takes from a vehicle at route station `s` and route lateral `l`,
 * moving 20 m/s along the road, backward where `backward`, and 5 m/s to its right; it must be pushed.
 */
function rubbed(scene, s, l, backward = false) {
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
    wallRub: { work: 0, side: 0 },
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
  assert.ok(pushed, 'a line pushes the vehicle');
  return body.wallRub.work;
}

/** The route station and lateral 0.2 m into `line` of the walls' Section, at the middle of its first wall. */
function into(scene, pick) {
  const { runtime } = scene;
  runtime.refresh(runtime.route.start, runtime.route.start + 100);
  let reach = runtime.route.start + 100;
  let occurrence;
  while (!(occurrence = runtime.route.occurrences.find((o) => o.section.barriers.some((b) => b.keep === 0)))) {
    assert.ok(reach < runtime.route.start + 100_000, `no Section with a wall in the first ${reach} m`);
    runtime.refresh(reach, (reach += 1000));
  }
  const lines = occurrence.section.barriers;
  const wall = lines.find((b) => b.keep === 0);
  const middle = (wall.start + wall.end) / 2;
  const line = pick(lines);
  // On the side the line keeps: a limit's own, a wall's toward the Section's centre line.
  const side = line.keep !== 0 ? line.keep : -Math.sign(line.lateralAt(middle));
  const l = line.lateralAt(middle) - occurrence.lateralOrigin + side * (model.compiledVehicle.overallWidth / 2 - 0.2);
  return [occurrence.start + middle, l];
}

const firstWall = (lines) => lines.find((line) => line.keep === 0);
const leftLimit = (lines) => lines.find((line) => line.keep === 1);

test('the body rubs a solid wall, never a course limit or a Route end', async () => {
  const scene = await course();
  assert.ok(rubbed(scene, ...into(scene, firstWall)) > 0, 'a wall is rubbed');
  assert.equal(rubbed(scene, ...into(scene, leftLimit)), 0, 'a course limit is no thing to rub');
  // A fresh scene, its window at the Route's start.
  const fresh = await course();
  const start = fresh.runtime.route.start;
  assert.equal(rubbed(fresh, start + model.compiledVehicle.footprint / 2 - 0.2, 0, true), 0, 'nor is the Route start');
});
