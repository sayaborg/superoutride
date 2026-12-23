import assert from 'node:assert/strict';
import test from 'node:test';
import { createContactFaces, createContactPush } from '../../src/race/body-contacts.js';
import { createBarrierContacts } from '../../src/race/barrier-contacts.js';
import { createCrossingCars } from '../../src/race/crossing-cars.js';
import { createRoadsideObjects } from '../../src/race/object-contacts.js';

// A step's contacts are its starting state's: whatever order the vehicles are held in, each is pushed alike and what
// they push moves alike; and a contact begins where it pushes, not where two bodies part.
const STEP = 1 / 60;
const RESPONSE = { angularFrequency: 30, dampingRatio: 0.5, barrierFriction: 0 };
const coordinates = {
  toWorld: (s, l) => ({ x: l, z: s, heading: 0 }),
  metricsAt: () => ({ curvature: 0, offsetMetric: 1 }),
};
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
  const route = { occurrences, numbered: (k) => route.occurrences.find((o) => o.ordinal === k) ?? null };
  return {
    route,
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

test('a standing crossing car a vehicle pushes sets off with the push, once', () => {
  // It starts by itself only for a vehicle whose centre comes to its station; each vehicle here touches it short of that.
  const crossing = { vehicle: 'car', s: 10, l: 0, to: 50, meters: 0, speedS: 0, speedL: 1 };
  const cars = createCrossingCars({
    ...road({ crossings: [crossing] }),
    vehicleOf: () => ({ mass: 1000, footprint: 1, overallHeight: 1 }),
  });
  const course = () => ({ ...cars.observe()[0].course });
  const advance = (vehicle) => {
    const before = course();
    cars.contacts([vehicle]);
    cars.advance();
    const { s, l } = course();
    return { speedS: (s - before.s) / STEP, speedL: (l - before.l) / STEP };
  };
  assert.deepEqual(advance(body('apart', 8.9, 0)), { speedS: 0, speedL: 0 });
  const behind = body('behind', 9.2, 0, 8.9);
  const set = advance(behind);
  const given = (-behind.contactForce.z * STEP) / 1000;
  assert.ok(given > 0 && Math.abs(set.speedS - given) < 1e-9, `${set.speedS} m/s along, pushed ${given}`);
  assert.ok(Math.abs(set.speedL - 1) < 1e-9, `${set.speedL} m/s across`);
  // Coming to its station afterwards does not start it anew: it keeps the speed the push gave it.
  const { s } = course();
  const on = advance(body('beyond', s, 20, s - 1));
  assert.ok(Math.abs(on.speedS - set.speedS) < 1e-9, `${on.speedS} m/s along`);
  // Pushed back against its way, it goes back.
  let back = on;
  for (let step = 0; step < 30 && back.speedL >= 0; step++)
    back = advance(body('against', course().s, course().l + 0.5));
  assert.ok(back.speedL < 0, `${back.speedL} m/s across`);
});

test('an obstacle pushes a vehicle alike however many fixed objects make it', () => {
  // A 1 m vehicle runs 0.05 m a step into a 2 m board at station 10: from behind it, across its left end, aslant.
  const board = (l, width, top = 2) => ({ s: 10, l, width, bottom: 0, top, movable: null });
  const ways = {
    head: { at: [9.52, 5], move: [0.05, 0] },
    side: { at: [10, 3.52], move: [0, 0.05] },
    aslant: { at: [9.52, 4.48], move: [0.05, 0.05] },
  };
  const met = (objects, { at, move }) => {
    const starts = [];
    const placed = road({ objects });
    placed.log = { start: (...start) => starts.push(start) };
    const roadside = createRoadsideObjects(placed);
    const pushes = [-1, 0, 1, 2].map((step) => {
      const [s, l] = at.map((value, k) => value + step * move[k]);
      const one = body('one', s, l);
      one.previous = { s: s - move[0], l: l - move[1] };
      Object.assign(one.vehicle, { velocityZ: move[0] / STEP, velocityX: move[1] / STEP });
      placed.faces.beginStep();
      roadside.contacts([one]);
      return [one.contactForce.x, one.contactForce.z];
    });
    return { pushes, starts };
  };
  const made = {
    halves: [board(4.5, 1), board(5.5, 1)],
    sixteen: Array.from({ length: 16 }, () => board(5, 2)),
    // Posts it cannot pass between, one taller, and a beam over its head.
    posts: [board(4.1, 0.2), board(5, 0.2, 5), board(5.9, 0.2), { ...board(5, 9), bottom: 3, top: 4 }],
  };
  for (const [way, course] of Object.entries(ways)) {
    const one = met([board(5, 2)], course);
    assert.equal(one.starts.length, 1, `${way}: begins once`);
    for (const [name, objects] of Object.entries(made)) {
      const other = met(objects, course);
      const values = ({ pushes, starts }) => [...pushes.flat(), ...starts.map((start) => start[2])];
      assert.equal(other.starts.length, 1, `${way}, ${name}: begins once`);
      values(other).forEach((value, k) => {
        const wanted = values(one)[k];
        assert.ok(Math.abs(value - wanted) < 1e-9 * (1 + Math.abs(wanted)), `${way}, ${name}: ${value}, not ${wanted}`);
      });
    }
  }
  // Two obstacles it fits between are two: it stands between them untouched.
  assert.deepEqual(met([board(4, 0.5), board(6, 0.5)], { at: [9.6, 5], move: [0.05, 0] }).starts, []);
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
  // Each has landed once, on its own lap's road, and lies there while its lap is held.
  assert.deepEqual(
    placed.knocked.map(({ occurrence, object, state, y }) => [occurrence.ordinal, object, state, y]),
    [
      [1, 0, 'landed', 4],
      [1, 1, 'landed', 4],
    ],
  );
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
    const party = (key, s, previousS, bottom, speedS) => {
      const across = { l: 0, previousL: 0, length: 1, width: 1, mass: 1000, speedL: 0 };
      return { key, s, previousS, bottom, top: bottom + 1, speedS, ...across };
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

test('two that part in the air have parted: one landing beyond the other is not pushed back over it', () => {
  // The second comes from 1.5 m behind the first, touches it, jumps, and lands 10 m past it; then it comes down on it.
  const met = (steps) => {
    const faces = createContactFaces(coordinates, RESPONSE);
    const push = createContactPush();
    const party = (key, s, previousS, bottom) => {
      const across = { l: 0, previousL: 0, speedS: 0, speedL: 0, length: 1, width: 1, mass: 1000 };
      return { key, s, previousS, bottom, top: bottom + 1, ...across };
    };
    let before = steps[0][0];
    return steps.map(([gap, height]) => {
      faces.beginStep();
      const touching = faces.push(party('a', 0, 0, 0), party('b', gap, before, height), push);
      before = gap;
      return touching ? Math.sign(push.z) : 0;
    });
  };
  assert.deepEqual(met([[-1.5, 0], [-0.9, 0], [-0.9, 2], [10, 2], [10, 0]]), [0, -1, 0, 0, 0]); // prettier-ignore
  // Coming down past its middle instead, it is pushed on to the side it is on.
  assert.deepEqual(met([[-1.5, 0], [-0.9, 0], [0.8, 2], [0.8, 0]]), [0, -1, 0, 1]); // prettier-ignore
});

test('a crossing car meets what stands on the way to its end in its last step, and nothing beyond it', () => {
  // It crosses 6 m of the road in one step, from 3 m left of its middle to `to`, past a vehicle standing at `l`.
  const crossed = (l, to) => {
    const crossing = { vehicle: 'car', palette: '', s: 10, l: -3, to, meters: 1, speedS: 0, speedL: 6 / STEP };
    const cars = createCrossingCars({
      ...road({ crossings: [crossing] }),
      vehicleOf: () => ({ mass: 1000, footprint: 1, overallHeight: 1 }),
    });
    const stands = body('standing', 10, l);
    let pushed = false;
    for (let step = 0; step < 3; step++) {
      stands.contactForce.x = 0;
      cars.contacts([stands]);
      pushed ||= stands.contactForce.x !== 0;
      cars.advance();
    }
    assert.equal(cars.observe().length, 0, 'it is gone past its end');
    return pushed;
  };
  assert.ok(crossed(0, 3), 'passed within the last step');
  assert.ok(crossed(1.5, 1), 'met at its end');
  assert.ok(!crossed(2.5, 1), 'beyond its end');
});

/** The contacts begun as one vehicle stands as each of `vehicles` in turn: each one's counterpart and damper's work. */
function limitWork(on, occurrence, vehicles) {
  const works = [];
  const faces = createContactFaces(on, RESPONSE);
  const barriers = createBarrierContacts(
    { at: occurrence, beginning: { start: -1e6 }, terminal: null },
    RESPONSE,
    faces,
    STEP,
    { start: (_, counterpart, work) => works.push([counterpart, work]) },
  );
  for (const vehicle of vehicles) {
    faces.beginStep();
    barriers([vehicle], () => {});
  }
  return works;
}

test("a limit's damper acts on how fast the overlap grows, on a bend as on a straight", () => {
  // A road turning right on a 50 m radius: the place of a station and lateral, and the ones of a place.
  const radius = 50;
  const bend = {
    toWorld: (s, l) => {
      const heading = s / radius;
      return { x: radius - (radius - l) * Math.cos(heading), z: (radius - l) * Math.sin(heading), heading };
    },
    metricsAt: (_, l) => ({ curvature: 1 / radius, offsetMetric: 1 - l / radius }),
  };
  const placeOf = (x, z) => ({ s: radius * Math.atan2(z, radius - x), l: radius - Math.hypot(radius - x, z) });
  // The left limit 0.4 m from the vehicle's centre, coming right by 0.1 m a metre.
  const slope = 0.1;
  for (const [l, across] of [
    [5, 1.9],
    [-5, 1],
  ]) {
    const [s, speed] = [10, 18];
    const lateralAt = (at) => l - 0.4 + slope * (at - s);
    const vehicle = body('a', s, l);
    const { x, z, heading } = bend.toWorld(s, l);
    vehicle.vehicle.velocityX = speed * Math.sin(heading) + across * Math.cos(heading);
    vehicle.vehicle.velocityZ = speed * Math.cos(heading) - across * Math.sin(heading);
    const occurrence = {
      start: 0,
      lateralOrigin: 0,
      incoming: null,
      section: { exit: null, barriers: [{ keep: 1, lateralAt, slopeAt: () => slope }] },
    };
    const works = limitWork(bend, () => occurrence, [vehicle]);
    // The overlap a moment later, measured.
    const dt = 1e-6;
    const later = placeOf(x + vehicle.vehicle.velocityX * dt, z + vehicle.vehicle.velocityZ * dt);
    const growth = (lateralAt(later.s) - later.l + 0.4) / dt;
    const work = 1000 * 2 * RESPONSE.dampingRatio * RESPONSE.angularFrequency * growth ** 2 * STEP;
    assert.equal(works.length, 1);
    assert.ok(Math.abs(works[0][1] - work) < 1e-3 * work, `${works[0][1]} J, the overlap growing makes ${work} J`);
  }
});

test('a side limit is one line over every seam: a vehicle rubbing along it meets it once, and once more after parting', () => {
  const limit = { keep: 1, lateralAt: () => -0.4, slopeAt: () => 0 };
  const sections = [0, 1].map((k) => ({
    start: 10 * k,
    lateralOrigin: 0,
    incoming: null,
    section: { id: `section-${k}`, exit: null, barriers: [limit] },
  }));
  const at = (s) => sections[s < 10 ? 0 : 1];
  const along = (l) => [8, 9, 10, 11].map((s) => body('a', s, l));
  assert.equal(limitWork(coordinates, at, along(0)).length, 1);
  assert.equal(limitWork(coordinates, at, [...along(0), body('a', 12, 2), body('a', 13, 0)]).length, 2);
});
