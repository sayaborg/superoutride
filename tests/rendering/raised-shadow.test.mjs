import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { createCourseRoute } from '../../src/course/course-route.js';
import { createCourseRouteVisualReaders } from '../../src/view/course-route-visual-readers.js';

test("a placed picture's shadow keeps its raise on the route: the height its base point stands above its shadow", async () => {
  const content = await readDeliveredContent();
  const course = await loadDeliveredCourse(content, 'cisco-heat-stage-1', await loadSurfaceMaterials(content));
  const builder = createCourseRoute(course.entry);
  while (builder.route.occurrences.at(-1).section.outgoing[0]) builder.extend();
  const sprites = createCourseRouteVisualReaders(builder.route)
    .read()
    .worldSprites.filter((sprite) => sprite.shadow);
  for (const { name, y, shadow } of sprites) assert.ok(Math.abs(y - shadow.y - shadow.raise) < 1e-9, name);
  // Raised and sunk pictures both, each moved by the light as far as it stands off the ground.
  assert.ok(sprites.some((sprite) => sprite.shadow.raise > 0));
  assert.ok(sprites.some((sprite) => sprite.shadow.raise < 0));
});
