import assert from 'node:assert/strict';
import test from 'node:test';
import { COURSE_DOCUMENT_LIMITS } from '../../src/course/course-limits.js';
import { readCourseDocument } from '../../src/course/course-document.js';
import { ringDocument } from './ring-course.mjs';
import { savedCourse } from './saved-course.mjs';

// What a course may not hold because a run would miss what is near: admission alone refuses it, so the race asks nothing.

/** The made ring compiled, its document changed by `change`. */
const ring = await savedCourse('tsukuba', { place: '' });
const compiled = (change) => ring.compile((document) => Object.assign(document, ringDocument(change)));

test('a lap across whose far side two vehicles of the live window could touch is refused', async () => {
  // Three straights and three arcs of 40 m radius, `lap` metres in all.
  const arc = (40 * Math.PI * 120) / 180;
  const lapOf = (lap) =>
    compiled(({ sections }) => {
      for (const { plan } of sections) {
        plan[0].length = lap / 3 - arc;
        Object.assign(plan[1], { radius: 40, length: arc });
      }
    });
  // Vehicles 299.5 m behind the player and 300.8 m ahead of it, 300 m the live window, lie 0.3 m apart on it.
  const short = await lapOf(600.3);
  assert.equal(short.ok, false);
  assert.equal(short.diagnostics[0].path, '/sections');
  assert.match(short.diagnostics[0].message, /lap is .* at least/);
  const least = await lapOf(COURSE_DOCUMENT_LIMITS.lapMeters + 0.001);
  assert.ok(least.ok, JSON.stringify(least.diagnostics));
});

test("a circuit's roads do not part", async () => {
  const edges = ['near', 'far'].map((id, k) => ({
    id,
    knots: [0, 100].map((offset) => ({ at: { joint: 's1', offset }, lateral: 10 + 5 * k })),
  }));
  const parting = (change) =>
    compiled((document) => {
      const [, section] = document.sections;
      section.boundaries = edges;
      section.parting = { side: 'left', roadNotTaken: ['near', 'far'] };
      change(document);
    });
  const linear = await parting((document) => {
    Object.assign(document, { kind: 'LINEAR', maxLaps: 1 });
    document.sections[2].exit = null;
  });
  assert.ok(linear.ok, JSON.stringify(linear.diagnostics));
  const circuit = await parting(() => {});
  assert.equal(circuit.ok, false);
  assert.equal(circuit.diagnostics[0].path, '/sections/1/parting');
});

test('a movable body wider than the road held behind a vehicle answers for is refused', () => {
  const read = (width, movable) =>
    readCourseDocument(
      ringDocument(({ sections }) => {
        sections[0].sprites = [
          {
            kind: 'sprite',
            image: 'board',
            palette: 'DEFAULT',
            at: { joint: 's0', offset: 0 },
            lateral: 0,
            groundOffset: 0,
            body: [{ across: 0, width, movable: movable ? { launchDegrees: 45, near: null } : null }],
          },
        ];
      }),
    );
  const widest = COURSE_DOCUMENT_LIMITS.movableMeters;
  assert.ok(read(widest, true).ok, JSON.stringify(read(widest, true).diagnostics));
  const wide = read(widest + 1, true);
  assert.equal(wide.ok, false);
  assert.match(wide.diagnostics[0].path, /\/body\/0\/width$/);
  // A fixed one has no depth along the road.
  assert.ok(read(widest + 1, false).ok);
});
