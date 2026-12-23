import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { createCourseRoute } from '../../src/course/course-route.js';
import { createCourseRouteReaders } from '../../src/course/course-route-readers.js';
import {
  createPlanCoordinateSample,
  createPlanProjectionWorkspace,
} from '../../src/course/geometry/plan-coordinate.js';
import { ringDocument, withCourses } from './ring-course.mjs';

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);

test('a point found in the domain is in the domain at the station it is found at, where a seam widens or narrows it', async () => {
  // The ground beside the lanes, left and right, of each of the ring's Sections: narrower, wider and moved across.
  const beside = [
    [8, 20],
    [3, 3],
    [12, 5],
  ];
  const seams = ringDocument(({ sections }) =>
    sections.forEach(({ strips: [strip] }, k) => {
      strip.left.offset = -beside[k][0];
      strip.right.offset = beside[k][1];
    }),
  );
  const course = await loadDeliveredCourse(withCourses(content, { seams }), 'seams', materials);
  const { route, hold } = createCourseRoute(course.sections[0]);
  hold(0, 4000);
  const { coordinates, surfaces } = createCourseRouteReaders(route);
  const found = { s: 0, l: 0, inDomain: false },
    bounds = { left: 0, right: 0 };
  let inside = 0;
  for (const { start } of route.occurrences.slice(1, 5))
    for (const s of [start - 0.01, start, start + 0.01])
      for (let l = -24; l <= 24; l += 0.5)
        for (const from of [s - 1, s, s + 1]) {
          const point = coordinates.toWorld(s, l, createPlanCoordinateSample());
          coordinates.locateLocal(point, from, found, createPlanProjectionWorkspace());
          if (!found.inDomain) continue;
          inside++;
          coordinates.domain.lateralAt(found.s, bounds);
          const what = `(${s}, ${l}) from ${from} m is found at (${found.s}, ${found.l})`;
          assert.ok(found.l >= bounds.left && found.l <= bounds.right, what);
          assert.notEqual(surfaces.sample(found.s, found.l), null, what);
        }
  assert.ok(inside > 0);
});
