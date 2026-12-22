import assert from 'node:assert/strict';
import { layCourseLap } from '../../src/course/course-route.js';
import { READY_SECONDS } from '../../src/course/run-rules.js';
import { STEPS_PER_SECOND } from '../../src/race/fixed-step.js';

/**
 * Takes `step` until `done()`, and answers how many it took: a wait always ends, for what has not come within `limit`
 * steps fails.
 */
export function stepUntil(done, step, limit, what) {
  let steps = 0;
  for (; !done(); steps++) {
    assert.ok(steps < limit, `${what}: not within ${limit} steps`);
    step();
  }
  return steps;
}

/** Takes a started `race` through READY to GO, `input` given at every step. */
export function throughReady(race, input = null) {
  stepUntil(
    () => race.outcome.status !== 'READY',
    () => race.advance(input),
    READY_SECONDS * STEPS_PER_SECOND + 1,
    'GO',
  );
}

/** The occurrences of one lap of `course` from where the Route of its `runtime` starts, its road held as far. */
export function lapOccurrences(runtime, course) {
  const { route } = runtime;
  const { start } = route;
  const end = start + layCourseLap(course.sections[0]).length;
  runtime.refresh(start, end);
  return route.occurrences.filter((occurrence) => occurrence.start < end);
}
