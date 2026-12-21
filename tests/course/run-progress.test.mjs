import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { createCourseRoute } from '../../src/course/course-route.js';
import { createRouteCrossSections } from '../../src/course/route-cross-sections.js';
import { layCourseRun } from '../../src/course/course-run.js';
import { createRouteProgress } from '../../src/race/route-progress.js';

// A run reaches its goal: a competitor's progress, made on race lines not yet read (as the race makes it at its
// start), crosses each of the run's race lines in turn, in the stage each one ends, through the completing FINISH of its
// last lap. A run whose progress awaits no line never ends (audit of #2492). One course of each kind of run: a course
// of checkpoints, one that parts, one that rejoins, and a circuit; every course passes (all of them load in two
// minutes, too long to load here).
const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const courses = await Promise.all(
  ['super-hang-on-africa', 'outrun-a', 'top-speed-a-rejoined', 'tsukuba'].map((id) =>
    loadDeliveredCourse(content, id, materials),
  ),
);

test('a run crosses every race line of its course in turn and reaches its goal', () => {
  for (const course of courses)
    for (const laps of course.type === 'CIRCUIT' ? [1, 2] : [1]) {
      const name = `${course.id}, ${laps} lap(s)`;
      // The race lines the run crosses, as content compilation lays them.
      const expected = layCourseRun(course, laps).lines.race;
      const goal = expected.findIndex((line) => line.finish);
      assert.ok(goal >= 0, `${name}: a completing FINISH`);
      // The race's own: a Route from the start's Section and its lines, read first by the progress made on them.
      const builder = createCourseRoute(course.sections[0], course.gates.start);
      // Laid past the first line, as the race lays it ahead of its grid.
      while (builder.route.end <= expected[0].s && builder.extend());
      const lines = createRouteCrossSections(builder.route, course, laps);
      const progress = createRouteProgress(lines, { s: 0, l: 0 });
      const crossed = [];
      while (progress.state.status === 'RUNNING') {
        let next = progress.state.next;
        // A line beyond the Route as laid: the Route is laid on, as the race lays it ahead, and the progress refreshed.
        // A line the Route already holds is awaited at once.
        while (!next) {
          assert.ok(
            builder.route.end <= expected[crossed.length].s,
            `${name}: awaits line ${crossed.length}, on the Route as laid`,
          );
          if (!builder.extend()) break;
          progress.crossings({ s: 0, l: 0 }, { s: 0, l: 0 }, false);
          next = progress.state.next;
        }
        assert.ok(next, `${name}: awaits a line after ${crossed.length} crossed`);
        assert.equal(
          lines.stageAt(next.s - 1e-6),
          crossed.length + 1,
          `${name}: the stage before line ${crossed.length}`,
        );
        const l = (next.left + next.right) / 2;
        const step = progress.crossings({ s: next.s - 1, l }, { s: next.s + 1, l }, false);
        assert.ok(step.length > 0, `${name}: line ${crossed.length} crossed`);
        for (const crossing of step) {
          progress.accept();
          crossed.push(crossing);
        }
        assert.ok(crossed.length <= expected.length, `${name}: no more lines than the run's`);
      }
      assert.deepEqual(
        crossed.map((c) => `${c.landmark.id}/${c.lap}`),
        expected.slice(0, goal + 1).map((line) => `${line.landmark.id}/${line.lap}`),
        name,
      );
      assert.equal(
        progress.state.acceptedFinishCount,
        course.type === 'CIRCUIT' ? laps : crossed.filter((c) => c.kind === 'finish').length,
      );
    }
});
