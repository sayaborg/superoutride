import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { createCourseMap } from '../../src/course/course-map.js';
import { ringDocument, withCourses } from './ring-course.mjs';

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);

// The map of a linear course of the ring's Sections as 200 m straights, each writing its centre lane at its own lateral.
async function map(laterals) {
  const straight = ringDocument((document) => {
    document.kind = 'LINEAR';
    document.maxLaps = 1;
    document.sections.forEach((section, k) => {
      section.plan.pop();
      section.centerLateral = laterals[k];
    });
    document.sections.at(-1).exit = null;
  });
  return createCourseMap(await loadDeliveredCourse(withCourses(content, { straight }), 'straight', materials));
}

test('a map is of the road, wherever its Sections write their lateral 0', async () => {
  const at0 = await map([0, 0, 0]);
  for (const point of at0.centreline) assert.ok(Math.abs(point.east) < 1e-9, 'a straight road is drawn straight');
  // Moved whole by the entry's own lateral: seen from its start, the same road.
  const seen = ({ centreline, checkpoints, start, lengthMeters }) => ({
    points: [...centreline, ...checkpoints].flatMap((p) => [p.east - start.point.east, p.north - start.point.north]),
    direction: start.direction,
    lengthMeters,
  });
  const expected = seen(at0);
  for (const laterals of [
    [0, 10, 0],
    [-4, 10, 7],
  ]) {
    const { points, ...rest } = seen(await map(laterals));
    assert.deepEqual(rest, { direction: expected.direction, lengthMeters: expected.lengthMeters });
    assert.equal(points.length, expected.points.length);
    points.forEach((value, i) => assert.ok(Math.abs(value - expected.points[i]) < 1e-9, `${laterals}: number ${i}`));
  }
});
