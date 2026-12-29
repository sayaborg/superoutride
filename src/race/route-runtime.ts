import type { CompiledSection } from '../course/compiler/course-graph.js';
import { createCourseRoute } from '../course/course-route.js';
import { createCourseRouteReaders } from '../course/course-route-readers.js';
import type { LoadingCoverage } from './loading-coverage.js';

/**
 * The shared Route's one owner, with the physical readers on it: it holds the road about the vehicles
 * (`LoadingCoverage`), so what a run keeps of its road does not grow with the distance driven.
 */
export function createRouteRuntime(
  entry: CompiledSection,
  start: CompiledSection,
  coverage: LoadingCoverage,
  laps: number | null,
) {
  const { route, hold } = createCourseRoute(entry, start, laps);
  return Object.freeze({
    route,
    readers: createCourseRouteReaders(route),
    coverage,
    /** Hold the road for vehicles from station `minS` through `maxS`. */
    refresh: (minS: number, maxS: number) => hold(minS - coverage.rearMeters, maxS + coverage.forwardMeters),
  });
}
