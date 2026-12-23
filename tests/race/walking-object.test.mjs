import assert from 'node:assert/strict';
import test from 'node:test';
import { createContactFaces } from '../../src/race/body-contacts.js';
import { createRoadsideObjects } from '../../src/race/object-contacts.js';
import { FORMAT_STEP_METERS } from '../../src/course/course-coordinate-domain.js';
import { readCourseDocument } from '../../src/course/course-document.js';
import { ringDocument } from '../course/ring-course.mjs';

// A walking point is at one place at each time since it set off, whatever its walk's width against one step's way.
const STEP = 1 / 60;

/** Each step's lateral and facing of a point set off from lateral 0 at `across` m/s, turning back at `between`. */
function walk(across, between, steps) {
  const movable = { mass: 1, near: { meters: 30, speedS: 0, speedL: across, speedY: 0, between } };
  const section = {
    id: 'walk',
    coordinates: { domain: { start: 0, end: 100 } },
    objects: [{ s: 50, l: 0, width: 1, bottom: 0, top: 1, movable }],
  };
  const occurrence = { section, ordinal: 0, start: 0, end: 100, lateralOrigin: 0, heightOrigin: 0 };
  const coordinates = {
    toWorld: () => ({ x: 0, z: 0, heading: 0 }),
    metricsAt: () => ({ curvature: 0, offsetMetric: 1 }),
  };
  const objects = createRoadsideObjects({
    route: { at: () => occurrence, occurrences: [occurrence], numbered: () => occurrence },
    coordinates,
    height: { sample: () => 0 },
    extent: { start: 0, end: 100 },
    // Nothing touches: the vehicle only comes near.
    faces: createContactFaces(coordinates, null),
    step: STEP,
    log: { start() {} },
  });
  const vehicle = { course: { s: 30, l: 0 }, y: 0, velocityX: 0, velocityZ: 0 };
  const model = { compiledVehicle: { footprint: 2, overallHeight: 1, desiredCgHeight: 0, mass: 1000 } };
  objects.contacts([{ id: 'player', vehicle, model, previous: vehicle.course, contactForce: { x: 0, y: 0, z: 0 } }]);
  return Array.from({ length: steps }, () => {
    objects.advance();
    const [{ l, mirrored }] = objects.knocked;
    return { l, mirrored };
  });
}

test('a walking point stays within its walk however many times it turns back in a step', () => {
  // 4 m/s goes 67 mm in a step: the walk 20 mm wide turns it back three or four times in each.
  for (const across of [4, -4])
    for (const { l } of walk(across, [-0.01, 0.01], 600)) assert.ok(Math.abs(l) <= 0.01 + 1e-12, `at ${l}`);
});

test('a walking point turns back at each end, either way it sets off, and faces back until it turns again', () => {
  // A metre a step: 2 m one way, 1 m the other, so it lands on each end.
  const places = [1, 2, 1, 0, -1, 0, 1, 2];
  for (const way of [1, -1]) {
    const seen = walk(way * 60, way > 0 ? [-1, 2] : [-2, 1], places.length);
    seen.forEach(({ l }, i) => assert.ok(Math.abs(l - way * places[i]) < 1e-9, `step ${i + 1} at ${l}`));
    // Walking back between the ends, and not while it walks the way it set off.
    for (const i of [2, 3]) assert.equal(seen[i].mirrored, true, `step ${i + 1}`);
    for (const i of [0, 5, 6]) assert.equal(seen[i].mirrored, false, `step ${i + 1}`);
  }
});

test('a walk is admitted from the least width the format writes, at which its point stays finite, and refused below it', () => {
  const read = (between) =>
    readCourseDocument(
      ringDocument(({ sections: [section] }) => {
        section.sprites = [
          {
            kind: 'sprite',
            image: 'outrun-015',
            palette: 'p054',
            at: { joint: 's0', offset: 50 },
            lateral: 0,
            groundOffset: 0,
            body: [
              {
                across: 0,
                width: 1.5,
                movable: { launchDegrees: 30, near: { meters: 30, along: 0, across: 4, up: 0, between } },
              },
            ],
          },
        ];
      }),
    );
  for (const between of [
    [0, FORMAT_STEP_METERS],
    [-FORMAT_STEP_METERS, 0],
  ]) {
    assert.equal(read(between).ok, true);
    for (const { l } of walk(4, between, 60)) assert.ok(l >= between[0] - 1e-9 && l <= between[1] + 1e-9, `at ${l}`);
  }
  const refused = read([0, 5e-324]);
  assert.equal(refused.ok, false);
  assert.match(refused.diagnostics[0].path, /\/near\/between$/);
});
