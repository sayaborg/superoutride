import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { courseRoadsAt } from '../../src/course/course-lanes.js';

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const STEP = 0.25;
const WIDEST_SEAM = 0.05;

test("CISCO HEAT's two roads' pictures leave no clear wedge between painted strips on a road", async () => {
  const target = { count: 0, active: 0, colors: new Int32Array(64), edges: new Float64Array(64) };
  const wedges = [];
  for (let stage = 1; stage <= 5; stage++) {
    const course = await loadDeliveredCourse(content, `cisco-heat-stage-${stage}`, materials);
    for (const section of course.sections) {
      for (let s = 0; s < section.appearance.color.length; s += STEP) {
        section.appearance.color.reader.readStation(s, target);
        const roads = courseRoadsAt(section.lanes, s);
        for (let k = 1; k < target.count - 1; k++) {
          if (target.colors[k] !== -1 || target.colors[k - 1] === -1 || target.colors[k + 1] === -1) continue;
          const [from, to] = [target.edges[k], target.edges[k + 1]];
          if (to - from > WIDEST_SEAM && roads.some((road) => road.left < to && from < road.right))
            wedges.push(`STAGE ${stage} ${section.id} ${s.toFixed(2)} m: ${from.toFixed(2)}..${to.toFixed(2)}`);
        }
      }
    }
  }
  assert.deepEqual(wedges.slice(0, 20), []);
});
