import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { createCourseRoute } from '../../src/course/course-route.js';
import { createCourseRouteVisualReaders } from '../../src/view/course-route-visual-readers.js';
import { createRoadsideObjects } from '../../src/race/object-contacts.js';
import { ringDocument, withCourses } from '../course/ring-course.mjs';

test('what stands at a seam is drawn as often as it is met, whichever Section it is written in and whatever is held', async () => {
  const content = await readDeliveredContent();
  // A post at each Section's start, each of another picture at its end, and one within it.
  const post = (joint, offset, lateral) => ({
    kind: 'sprite',
    image: 'outrun-015',
    palette: 'p054',
    at: { joint, offset },
    lateral,
    groundOffset: 0,
    body: [{ across: 0, width: 1, movable: null }],
  });
  const ring = ringDocument(({ sections }) =>
    sections.forEach((section, k) => {
      section.sprites = [post(`s${k}`, 0, -9), post(`s${k}`, 100, -9), post('end', 0, 9)];
    }),
  );
  const course = await loadDeliveredCourse(withCourses(content, { ring }), 'ring', await loadSurfaceMaterials(content));
  const { route, hold } = createCourseRoute(course.sections[0]);
  const drawn = createCourseRouteVisualReaders(route);
  const objects = createRoadsideObjects({ route, extent: route });
  // One Section held, then two and a lap and more: every held Section's three, its end's before and after the next is held.
  for (const to of [10, route.end + 10, 5 * route.end]) {
    hold(0, to);
    const met = [];
    objects.sight(-Infinity, Infinity, (s, l) => met.push([s, l]));
    const places = drawn.read().worldSprites.map(({ sRender, l }) => [sRender, l]);
    assert.equal(met.length, 3 * route.occurrences.length);
    assert.deepEqual(places.sort(), met.sort());
  }
});
