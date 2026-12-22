import assert from 'node:assert/strict';
import test from 'node:test';
import { createContactFaces, createContactPush } from '../../src/race/body-contacts.js';
import { createCrossingCars } from '../../src/race/crossing-cars.js';
import { createRoadsideObjects } from '../../src/race/object-contacts.js';

// A step's contacts are its starting state's: whatever order the vehicles are held in, each is pushed alike and what
// they push moves alike; and a contact begins where it pushes, not where two bodies part.
const STEP = 1 / 60;
const RESPONSE = { angularFrequency: 30, dampingRatio: 0.5, barrierFriction: 0 };
const coordinates = { toWorld: (s, l) => ({ x: l, z: s, heading: 0 }) };
const quiet = { start() {} };

/** A 1 m, 1000 kg vehicle standing at (`s`, `l`), `from` where it was a step earlier. */
const body = (id, s, l, from = s) => ({
  id,
  vehicle: { course: { s, l }, y: 0, velocityX: 0, velocityZ: 0 },
  model: { compiledVehicle: { footprint: 1, overallHeight: 1, desiredCgHeight: 0, mass: 1000 } },
  previous: { s: from, l },
  contactForce: { x: 0, y: 0, z: 0 },
});

/** A straight road of `laps` laps of a Section 100 m long that holds `parts`, each 4 m up, as its contacts read it. */
function road(parts, laps = 1) {
  const section = { id: 'road', coordinates: { domain: { start: 0, end: 100 } }, objects: [], crossings: [], ...parts };
  section.appearance = { crossingPalettes: section.crossings.map(() => '') };
  const occurrences = Array.from({ length: laps }, (_, ordinal) => {
    const start = 100 * ordinal;
    return { section, ordinal, start, end: start + 100, lateralOrigin: 0, heightOrigin: 4 * ordinal };
  });
  return {
    route: { occurrences },
    coordinates,
    height: { sample: (s) => 4 * Math.floor(s / 100) },
    extent: { start: 0, end: 100 * laps },
    faces: createContactFaces(coordinates, RESPONSE),
    step: STEP,
    log: quiet,
  };
}

/** The pushes on `bodies` by id, and what `after` reads, held in the order given and in the other. */
function bothWays(make, run) {
  const [one, other] = [(list) => list, (list) => list.toReversed()].map((order) => {
    const bodies = make();
    const after = run(order(bodies));
    return [...bodies.flatMap(({ contactForce }) => [contactForce.x, contactForce.z]), ...after];
  });
  one.forEach((value, i) => assert.ok(Math.abs(value - other[i]) < 1e-9 * (1 + Math.abs(value)), `${one} / ${other}`));
  return one;
}

test('a crossing car meets every vehicle as it sets off, whichever comes first', () => {
  const crossing = { vehicle: 'car', s: 10, l: 0, to: 50, meters: 0, speedS: 0, speedL: 1 };
  const run = (bodies) => {
    const cars = createCrossingCars({
      ...road({ crossings: [crossing] }),
      vehicleOf: () => ({ mass: 1000, footprint: 1, overallHeight: 1 }),
    });
    cars.contacts(bodies);
    cars.advance();
    const [{ course }] = cars.observe();
    return [course.s, course.l];
  };
  // One each side of it, both near enough to start it; then the right one alone, the left one just past it.
  const [left, , right] = bothWays(() => [body('left', 10, -0.8), body('right', 10, 0.8)], run);
  assert.ok(left < 0 && right > 0 && right > -left, `pushed ${left} and ${right}`);
  bothWays(() => [body('left', 10.1, -0.8), body('right', 10, 0.8)], run);
});

test('a movable object two vehicles hit in one step takes both pushes', () => {
  const movable = { mass: 10, launchRadians: 0, centreHeight: 0.5, near: null };
  const pieces = [{ across: 0, up: 0, centreAcross: 0, centreUp: 0 }];
  const object = { s: 10, l: 0, width: 1, bottom: 0, top: 1, movable: { ...movable, pieces } };
  const forces = bothWays(
    () => [body('left', 10, -0.8, 9), body('behind', 9.2, 0.3, 8)],
    (bodies) => {
      const objects = createRoadsideObjects(road({ objects: [object] }));
      objects.contacts(bodies);
      objects.advance();
      return objects.knocked.flatMap(({ s, l }) => [s, l]);
    },
  );
  assert.ok(forces[0] !== 0 || forces[1] !== 0, 'the first is pushed');
  assert.ok(forces[2] !== 0 || forces[3] !== 0, 'the second is pushed');
});

test("what becomes of an object is its own lap's: the next lap meets it standing, and its pieces go with its lap", () => {
  const pieces = [{ across: 0, up: 0, centreAcross: 0, centreUp: 0 }];
  const movable = { mass: 10, launchRadians: 0.5, centreHeight: 0.5, pieces, near: null };
  const near = { meters: 5, speedS: 0, speedL: 1, speedY: 1, between: null };
  const objects = [
    { s: 10, l: 0, width: 1, bottom: 0, top: 1, movable },
    { s: 20, l: 5, width: 1, bottom: 0, top: 1, movable: { ...movable, near } },
  ];
  const laps = road({ objects }, 3);
  const placed = createRoadsideObjects(laps);
  const standing = () => {
    const seen = [];
    placed.sight(-Infinity, Infinity, (s) => seen.push(s));
    return seen;
  };
  // Hit in the second lap, and come near enough there to start the other, while all three laps are held.
  for (const s of [109.2, 116]) {
    const one = body('one', s, 0.2, s - 0.1);
    Object.assign(one.vehicle, { y: 4, velocityZ: 6 });
    placed.contacts([one]);
    placed.advance();
  }
  assert.deepEqual(standing(), [10, 20, 210, 220]);
  assert.deepEqual(
    placed.knocked.map(({ occurrence, object }) => [occurrence.ordinal, object]),
    [
      [1, 0],
      [1, 1],
    ],
  );
  for (let step = 0; step < 600; step++) placed.advance();
  // Each has landed once, on its own lap's road.
  assert.ok(placed.knocked.every(({ state, y }) => state === 'landed' && y === 4));
  laps.route.occurrences.splice(0, 2);
  placed.advance();
  assert.equal(placed.knocked.length, 0);
  assert.deepEqual(standing(), [210, 220]);
});

test('a contact begins with its first push', () => {
  // Two 1 m bodies one behind the other: `gap` between their centres and the second's height, step by step, and its speed.
  const starts = (steps, speed) => {
    const faces = createContactFaces(coordinates, RESPONSE);
    const push = createContactPush();
    const party = (key, s, previousS, bottom, velocityZ) => {
      const across = { l: 0, previousL: 0, length: 1, width: 1, mass: 1000, velocityX: 0 };
      return { key, s, previousS, bottom, top: bottom + 1, velocityZ, ...across };
    };
    let before = steps[0][0];
    return steps.map(([gap, height]) => {
      faces.beginStep();
      const met = faces.push(party('a', 0, 0, 0, 0), party('b', gap, before, height, speed), push);
      before = gap;
      return met && push.began;
    });
  };
  // Parting as it comes down: never met.
  assert.deepEqual(starts([[0.9, 2], [1.1, 0.5]], 10), [false, false]); // prettier-ignore
  // Coming down on the other: met as the heights meet, once.
  assert.deepEqual(starts([[0.9, 2], [0.9, 0.9], [0.9, 0.8]], 0), [false, true, false]); // prettier-ignore
  // Through the other within a step: met.
  assert.deepEqual(starts([[1.5, 0], [-1.5, 0]], -180), [false, true]); // prettier-ignore
  // Overlapping while parting too fast to be pushed: not met yet.
  assert.deepEqual(starts([[1.5, 0], [0.9, 0]], 10), [false, false]); // prettier-ignore
});
