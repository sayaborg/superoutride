import type { CompiledCourse } from '../../src/course/compiler/compiled-course.js';
import { courseStartGrid } from '../../src/course/compiler/course-rules.js';
import { routePosition, sectionPosition, type CourseRoute } from '../../src/course/course-route.js';
import { createRouteCrossSections, type RouteRaceLine } from '../../src/course/route-cross-sections.js';
import type { CompiledVehicleDefinition } from '../../src/vehicle/definition-document.js';
import type { RacingLines } from '../../src/content/racing-line.js';
import type { RunVehicle } from '../../src/content/run-vehicle.js';
import { createRunMechanics } from '../../src/race/run-setup.js';
import { compilePlannedDriver, createPlannedDriverWorkspace, plannedNode } from '../../src/race/planned-driver.js';
import { createCourseScene } from '../../src/view/course-scene.js';

/** A race line a planned driver's plan crosses, and when: seconds from rest at its grid. */
export interface PlannedCrossing {
  readonly line: RouteRaceLine;
  readonly seconds: number;
}

/**
 * The FINISH lines a planned driver at `utilization` crosses along `course`'s racing lines `lines` in `vehicle`, by its
 * own speed plan alone, through the run's completing FINISH: from rest at the last slot of the grid the vehicle starts
 * from, stepping from each node of the plan to the next at the speeds it allows, as a driver that kept its plan exactly
 * would. The run is the race's own (its race lines, `createRouteCrossSections`) of two laps on a CIRCUIT and one
 * elsewhere. The vehicle's dynamics and steering take no part.
 */
export function plannedCrossings(
  course: CompiledCourse,
  lines: RacingLines,
  vehicle: RunVehicle,
  catalog: readonly CompiledVehicleDefinition[],
  utilization: number,
): readonly PlannedCrossing[] {
  const { model, limits, speedCap } = createRunMechanics(vehicle);
  const driver = compilePlannedDriver(model, limits, utilization, speedCap, false);
  const grid = courseStartGrid(course.gates, vehicle.vehicleDefinition.listing.form === 'bike');
  const { runtime } = createCourseScene(course.sections[0], course.gates, catalog);
  const race = createRouteCrossSections(course, course.type === 'CIRCUIT' ? 2 : 1);
  const lane = racingLineLane(runtime.route, lines);
  const workspace = createPlannedDriverWorkspace();
  const node = { s: 0, distance: 0, speed: 0 };
  const crossings: PlannedCrossing[] = [];
  const slot = grid.at(-1)!;
  let { s } = routePosition(runtime.route.beginning, slot.at.s, slot.l),
    speed = 0,
    seconds = 0;
  while (!crossings.at(-1)?.line.finish) {
    runtime.refresh(s, s);
    const next = plannedNode(runtime.readers, s, speed, driver, lane, workspace, runtime.route, true, node);
    const step = next && (2 * next.distance) / (speed + next.speed);
    if (!next || !(step! > 0 && Number.isFinite(step))) throw new RangeError(`${course.id}: the plan stops short`);
    for (let line = race.after(s); line && line.s <= next.s; line = race.after(line.s)) {
      if (line.kind !== 'finish') continue;
      crossings.push({ line, seconds: seconds + (step! * (line.s - s)) / (next.s - s) });
      if (line.finish) break;
    }
    seconds += step!;
    s = next.s;
    speed = next.speed;
  }
  return crossings;
}

/**
 * The time a planned driver takes along a course's racing lines (`plannedCrossings`): its run's last lap, as the race
 * times a lap, from the FINISH line ending the lap before (from rest at its grid on a run of one lap) to the completing
 * FINISH. On a CIRCUIT it is the second lap, else the time to its FINISH.
 */
export function plannedLineSeconds(...args: Parameters<typeof plannedCrossings>): number {
  const crossings = plannedCrossings(...args);
  return crossings.at(-1)!.seconds - (crossings.at(-2)?.seconds ?? 0);
}

/**
 * A planned path along the course's racing line. It changes no other lines, so reference runs keep their path whatever
 * traffic the course sees.
 */
export function racingLineLane(route: CourseRoute, lines: RacingLines): (s: number) => number {
  return (s) => {
    const occurrence = route.at(s)!;
    const section = occurrence.section,
      domain = section.coordinates.domain;
    const at = Math.min(domain.end, Math.max(domain.start, sectionPosition(occurrence, s, 0).s));
    return lines.lateral(section, at) - occurrence.lateralOrigin;
  };
}
