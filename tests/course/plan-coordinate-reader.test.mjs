import assert from 'node:assert/strict';
import test from 'node:test';
import { compileCourseGeometry } from '../../src/course/course-geometry.js';
import { createPlanCoordinateReader } from '../../src/course/geometry/plan-coordinate-reader.js';
import {
  createPlanCoordinateSample,
  createPlanProjectionWorkspace,
} from '../../src/course/geometry/plan-coordinate.js';

const near = (actual, expected, tolerance = 1e-8) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);

test('arc projection is independent of accumulated heading winding', () => {
  // Twelve right-angle bends between short straights wind the heading three times round.
  const plan = compileCourseGeometry(
    {
      plan: Array.from({ length: 12 }, (_, i) => [
        { kind: 'straight', id: `straight-${i}`, length: 10 },
        { kind: 'arc', id: `turn-${i}`, length: 50 * Math.PI, radius: 100, turn: 'right' },
      ]).flat(),
    },
    '/section',
  );
  const reader = createPlanCoordinateReader(plan.segments, plan.length, (_s, out) =>
    Object.assign(out, { left: -10, right: 10 }),
  );
  const primitive = plan.segments.at(-1);
  const s = primitive.sStart + (primitive.sEnd - primitive.sStart) * 0.37;
  const point = reader.toWorld(s, 2, createPlanCoordinateSample());
  const projected = reader.locateLocal(point, s, { s: 0, l: 0, inDomain: false }, createPlanProjectionWorkspace());

  near(projected.s, s);
  near(projected.l, 2);
  assert.equal(projected.inDomain, true);
  assert.ok(Math.abs(point.heading) <= Math.PI);
});

test('an arc turns less than once round, and every station of one that does is found from its point', () => {
  const plan = (length, turn) =>
    compileCourseGeometry({ plan: [{ kind: 'arc', id: 'arc', length, radius: 20, turn }] }, '/sections/0');
  for (const turn of ['left', 'right']) {
    // 125 m round a radius of 20 m is 0.66 m short of a full turn.
    const { segments, length } = plan(125, turn);
    const reader = createPlanCoordinateReader(segments, length, (_s, out) =>
      Object.assign(out, { left: -6, right: 6 }),
    );
    for (let s = 0; s <= length; s += 5) {
      const point = reader.toWorld(s, 2, createPlanCoordinateSample());
      const projected = reader.locateLocal(point, s, { s: 0, l: 0, inDomain: false }, createPlanProjectionWorkspace());
      near(projected.s, s);
      near(projected.l, 2);
    }
    for (const length of [126, 180, Number.MAX_VALUE])
      assert.throws(() => plan(length, turn), { code: 'invalid_plan', path: '/sections/0/plan/0' });
  }
});

test('the end of view is where the road first turns 90° from it, walked either way, however short the stretch turned away', () => {
  // A right bend of 20 m radius that passes 90° from its start's heading by `over` radians and a left one back, between
  // straights: the road turns away over 40 × `over` metres alone.
  const planOf = (over) => {
    const arc = 20 * (Math.PI / 2 + over);
    return compileCourseGeometry(
      {
        plan: [
          { kind: 'straight', id: 'in', length: 30 },
          { kind: 'arc', id: 'away', length: arc, radius: 20, turn: 'right' },
          { kind: 'arc', id: 'back', length: arc, radius: 20, turn: 'left' },
          { kind: 'straight', id: 'out', length: 30 },
        ],
      },
      '/section',
    );
  };
  const readerOf = (plan) =>
    createPlanCoordinateReader(plan.segments, plan.length, (_s, out) => Object.assign(out, { left: -10, right: 10 }));
  for (const over of [0.005, 0.01, 0.3, 0]) {
    const plan = planOf(over),
      reader = readerOf(plan);
    const { heading } = plan.segments[0].start,
      away = plan.segments[1];
    const ahead = 30 + 20 * (Math.PI / 2);
    near(reader.forwardEnd(0, plan.length, heading), ahead, 1e-6);
    // Read back from its other end, looking back along it, the same stretch is met from its other side.
    near(reader.forwardEnd(plan.length, 0, heading + Math.PI), plan.length - ahead, 1e-6);
    // Reached from within the bend, and a stretch that ends before the road turns away, whole.
    near(reader.forwardEnd(away.sStart + 5, plan.length, heading), ahead, 1e-6);
    assert.equal(reader.forwardEnd(0, ahead - 1, heading), ahead - 1);
    assert.equal(reader.forwardEnd(plan.length, plan.length - ahead + 1, heading + Math.PI), plan.length - ahead + 1);
  }
  // A bend short of 90° never ends the view.
  const plan = planOf(-0.01),
    reader = readerOf(plan),
    { heading } = plan.segments[0].start;
  assert.equal(reader.forwardEnd(0, plan.length, heading), plan.length);
  assert.equal(reader.forwardEnd(plan.length, 0, heading + Math.PI), 0);
});

test('a point looked for wholly beyond an end is off the plan at that end, whatever was found before', () => {
  const { segments, length } = compileCourseGeometry(
    {
      plan: [
        { kind: 'straight', id: 'in', length: 30 },
        { kind: 'arc', id: 'bend', length: 40, radius: 50, turn: 'right' },
      ],
    },
    '/section',
  );
  const reader = createPlanCoordinateReader(segments, length, (_s, out) => Object.assign(out, { left: -5, right: 5 }));
  const found = { s: 10, l: 1, inDomain: true };
  for (const [previous, end] of [
    [-51, 0],
    [-50, 0],
    [length + 50, length],
    [length + 80, length],
  ]) {
    const point = reader.toWorld(end, 3, createPlanCoordinateSample());
    for (const out of [found, { s: 0, l: 0, inDomain: false }]) {
      const { s, l, inDomain } = reader.locateLocal(point, previous, { ...out }, createPlanProjectionWorkspace());
      assert.equal(s, end);
      near(l, 3);
      assert.equal(inDomain, false);
    }
  }
});

test('one formula lays every curvature: a small radius, the largest finite one and a straight', () => {
  const plan = (element) => compileCourseGeometry({ plan: [{ id: 'arc', length: 100, ...element }] }, '/sections/0');
  const read = ({ segments, length }) =>
    createPlanCoordinateReader(segments, length, (_s, out) => Object.assign(out, { left: -1, right: 1 }));
  const straight = read(plan({ kind: 'straight' }));
  for (const radius of [16, 1e3, 1e8, 1e17, 1e308, Number.MAX_VALUE])
    for (const turn of ['left', 'right']) {
      const reader = read(plan({ kind: 'arc', radius, turn }));
      for (let s = 0; s <= 100; s += 10) {
        const point = reader.toWorld(s, 0.5, createPlanCoordinateSample());
        const projected = reader.locateLocal(
          point,
          s,
          { s: 0, l: 0, inDomain: false },
          createPlanProjectionWorkspace(),
        );
        near(projected.s, s);
        near(projected.l, 0.5);
        if (radius < 1e17) continue;
        const on = straight.toWorld(s, 0.5, createPlanCoordinateSample());
        near(point.x, on.x);
        near(point.z, on.z);
      }
      // Before its start a point is off it, however large the circle: its foot is there, not once round.
      const before = reader.locateLocal(
        { x: 0, z: -1 },
        0,
        { s: 0, l: 0, inDomain: true },
        createPlanProjectionWorkspace(),
      );
      assert.equal(before.inDomain, false);
    }
});
