import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { createCourseRoute, layCourseLap } from '../../src/course/course-route.js';
import { createRouteCrossSections } from '../../src/course/route-cross-sections.js';
import { createRouteProgress } from '../../src/race/route-progress.js';
import { transformPlanarPoint } from '../../src/core/planar-transform.js';
import { createPlanCoordinateSample } from '../../src/course/geometry/plan-coordinate.js';

// A run without end keeps one lap and the road about its vehicles (audit 2, S2): what it holds, and what it does next,
// are the same on the 400th lap as on the 2nd, however it came there. Circuits starting on their line and before it.
const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const circuits = await Promise.all(
  ['tsukuba', 'pole-position-ii-fuji', 'final-lap-2-japan'].map((id) => loadDeliveredCourse(content, id, materials)),
);
const LAPS = 400;
// The road held behind and ahead of a vehicle.
const BEHIND = 100,
  AHEAD = 300;

const poseAt = (occurrence, s) => {
  const at = occurrence.section.coordinates.toWorld(s, 0, createPlanCoordinateSample());
  return transformPlanarPoint(occurrence.worldFromSection, { x: at.x, z: at.z });
};

test('the road and the lines held do not grow with the laps driven', () => {
  for (const course of circuits) {
    const { route, hold } = createCourseRoute(course.sections[0], course.gates.start);
    const lines = createRouteCrossSections(course, null);
    const { length } = layCourseLap(course.sections[0]);
    const progress = createRouteProgress(lines, { s: 0, l: 0 });
    const perLap = lines.stageAt(length) - 1;
    // What is held and awaited from each place of a lap, on the lap first driven past there after the entry's.
    const seen = new Map();
    const places = 16;
    let previous = { s: 0, l: 0 };
    for (let step = 1; step <= LAPS * places; step++) {
      const lap = Math.floor(step / places),
        place = step % places;
      const current = { s: lap * length + (place * length) / places, l: 0 };
      hold(current.s - BEHIND, current.s + AHEAD);
      for (const line of progress.crossings(previous, current, false)) {
        assert.equal(line.finish, false);
        progress.accept();
      }
      previous = current;
      const { next } = progress.state;
      const held = {
        sections: route.occurrences.map((o) => o.section.id),
        awaits: [next.landmark.id, next.left, next.right, next.lap - lap],
        gates: lines.stageAt(current.s) - lap * perLap,
      };
      if (lap >= 1 && !seen.has(place)) seen.set(place, held);
      else if (lap > 1) assert.deepEqual(held, seen.get(place), `${course.id}: lap ${lap}, place ${place}`);
      assert.ok(route.start <= current.s - BEHIND);
      assert.ok(route.end >= current.s + AHEAD);
      assert.equal(route.terminal, null);
      // Each held Section begins where the one before it ends, in station, world and height.
      for (let i = 1; i < route.occurrences.length; i++) {
        const [a, b] = [route.occurrences[i - 1], route.occurrences[i]];
        assert.equal(a.end, b.start);
        const end = poseAt(a, a.section.coordinates.domain.end),
          start = poseAt(b, 0);
        assert.ok(Math.hypot(end.x - start.x, end.z - start.z) < 1e-5, `${course.id}: a seam on lap ${lap}`);
        const heights = [a.section.height.sample(a.section.coordinates.domain.end), b.section.height.sample(0)];
        assert.ok(Math.abs(heights[0] + a.heightOrigin - heights[1] - b.heightOrigin) < 1e-6);
      }
    }
    assert.equal(progress.state.acceptedFinishCount, LAPS, course.id);
    // Come there at once, by none of the laps between: the same road, and the same line next.
    const there = createCourseRoute(course.sections[0], course.gates.start);
    there.hold(previous.s - BEHIND, previous.s + AHEAD);
    assert.deepEqual(there.route.occurrences, route.occurrences);
    assert.deepEqual(createRouteProgress(lines, previous).state.next, progress.state.next);
  }
});

test('a line at a seam is counted by the Section after it, on every lap, and the last lap ends the run', () => {
  for (const course of circuits) {
    const lap = layCourseLap(course.sections[0]);
    const lines = createRouteCrossSections(course, LAPS);
    const count = lap.sections.length;
    for (let ordinal = count; ordinal <= LAPS * count; ordinal += count) {
      const finish = lines.line(lines.stageAt(lap.startOf(ordinal)) - 2);
      assert.deepEqual(
        [finish.kind, finish.s, finish.lap, finish.finish],
        ['finish', lap.startOf(ordinal), ordinal / count, ordinal === LAPS * count],
      );
    }
    assert.equal(lines.after(LAPS * lap.length), null);
    assert.equal(lines.line(lines.count - 1).finish, true);
    // Before the entry, and on it, the run's first line is the next and its stage the first.
    for (const s of [-Infinity, -1e4, -1, 0]) assert.deepEqual([lines.after(s), lines.stageAt(s)], [lines.line(0), 1]);
  }
});

test("a competitor's progress counts its laps, on whatever lap its station names its place", () => {
  for (const course of circuits) {
    const lines = createRouteCrossSections(course, null);
    const { length } = layCourseLap(course.sections[0]);
    // The same motion by stations going on, and by stations kept on the lap about 0.
    const [on, about] = [0, 1].map(() => createRouteProgress(lines, { s: 0, l: 0 }));
    const crossed = (progress, from, to) => {
      const found = progress.crossings(from, to, false).map(({ landmark, lap, u }) => [landmark.id, lap, u.toFixed(6)]);
      found.forEach(() => progress.accept());
      return found;
    };
    const step = length / 7;
    for (let k = 0; k < 21; k++) {
      const from = { s: k * step, l: 0 },
        to = { s: (k + 1) * step, l: 0 };
      const laps = Math.round(to.s / length) * length;
      assert.deepEqual(
        crossed(about, { s: from.s - laps, l: 0 }, { s: to.s - laps, l: 0 }),
        crossed(on, from, to),
        `${course.id}: ${k}`,
      );
      assert.ok(Math.abs(about.state.s - to.s) < 1e-6);
    }
    assert.ok(on.state.acceptedFinishCount >= 2);
  }
});
