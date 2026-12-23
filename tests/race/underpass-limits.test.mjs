import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { createVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { compileBodyContact } from '../../src/vehicle/physics/body-contact.js';
import { createContactFaces } from '../../src/race/body-contacts.js';
import { createBarrierContacts } from '../../src/race/barrier-contacts.js';
import { createContactLog } from '../../src/race/contact-log.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { createPlanCoordinateSample } from '../../src/course/geometry/plan-coordinate.js';
import { lapOccurrences } from './run-steps.mjs';
import { savedCourse } from '../course/saved-course.mjs';

// FINAL LAP 2 JAPAN: its underpass holds a car within its opening by its course limits, as any limit holds it.
const delivered = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(delivered, await loadEngineSounds(delivered));
const { compile } = await savedCourse('final-lap-2-japan');
const entry = definitions.vehicles.find((v) => v.compiledVehicle.id === 'TESTAROSSA');
const model = createVehicleModel(createRunVehicle(entry, definitions.driving), SIM_DT);
const contact = compileBodyContact({ frequencyHertz: 8, dampingRatio: 1, barrierFriction: 0.5 });

/** The course as delivered, and its scene. */
async function course() {
  const compiled = requireLoaded(await compile());
  const scene = createCourseScene(compiled.sections[0], compiled.gates, definitions.vehicles);
  return { compiled, scene };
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

/**
 * The route station and lateral 0.2 m into the left limit at the middle of its stretch where it closes in, the first in
 * a lap.
 */
function intoOpening({ compiled, scene }) {
  const middle = ({ section }) => section.coordinates.domain.end / 2;
  const limitOf = (occurrence) => occurrence.section.barriers.find((b) => b.keep === 1).lateralAt(middle(occurrence));
  const opening = lapOccurrences(scene.runtime, compiled).find(
    (occurrence) => Math.abs(limitOf(occurrence) - OPENING_LEFT) < 1e-3,
  );
  assert.ok(opening, 'a limit of the lap closes in');
  const l = limitOf(opening) - opening.lateralOrigin + (model.compiledVehicle.overallWidth / 2 - 0.2);
  return [opening.start + middle(opening), l];
}

test("the underpass's opening is a course limit: it pushes a car at its edge", async () => {
  const run = await course();
  assert.ok(pushes(run.scene, ...intoOpening(run)));
});
