import type { CompiledSection } from '../../src/course/compiler/course-graph.js';
import type { CompiledCourse } from '../../src/course/compiler/compiled-course.js';
import { courseStartGrid } from '../../src/course/compiler/course-rules.js';
import { routePosition, sectionPosition, type CourseRoute } from '../../src/course/course-route.js';
import { createRouteCrossSections } from '../../src/course/route-cross-sections.js';
import type { CompiledVehicleDefinition } from '../../src/vehicle/definition-document.js';
import { RACING_LINE_SPACING, type RacingLines } from '../../src/content/racing-line.js';
import type { RunVehicle } from '../../src/content/run-vehicle.js';
import { createRunMechanics } from '../../src/race/run-setup.js';
import {
  PLANNED_DRIVER,
  compilePlannedDriver,
  createPlannedDriverWorkspace,
  plannedNode,
} from '../../src/race/planned-driver.js';
import { VEHICLE_GRAVITY } from '../../src/vehicle/physics/vehicle-state.js';
import type { FlownChords } from './racing-line.js';
import { createCourseScene } from '../../src/view/course-scene.js';

/** A run a planned driver plans: a course, the lines it drives, its vehicle, the catalog and its utilization. */
export type PlannedRun = readonly [
  course: CompiledCourse,
  lines: RacingLines,
  vehicle: RunVehicle,
  catalog: readonly CompiledVehicleDefinition[],
  utilization: number,
];

/** One step of a planned run, from a node of the plan to the next: route stations, speeds, and seconds from rest. */
interface PlannedStep {
  readonly from: number;
  readonly to: number;
  readonly speed: number;
  readonly next: number;
  readonly seconds: number;
  readonly duration: number;
}

/**
 * A planned driver at `utilization` along `course`'s racing lines `lines` in `vehicle`, by its own speed plan alone,
 * through the run's completing FINISH: from rest at the last slot of the grid the vehicle starts from, stepping from
 * each node of the plan to the next at the speeds it allows, as a driver that kept its plan exactly would. The run is
 * the race's own (its race lines, `createRouteCrossSections`) of two laps on a CIRCUIT and one elsewhere. The vehicle's
 * dynamics and steering take no part.
 */
function plannedRun(...[course, lines, vehicle, catalog, utilization]: PlannedRun) {
  const { model, limits, speedCap } = createRunMechanics(vehicle);
  const driver = compilePlannedDriver(model, limits, utilization, speedCap);
  const grid = courseStartGrid(course.gates, vehicle.vehicleDefinition.listing.form === 'bike');
  const { runtime } = createCourseScene(course.sections[0], course.gates, catalog);
  const race = createRouteCrossSections(course, course.type === 'CIRCUIT' ? 2 : 1);
  function* steps(): Generator<PlannedStep> {
    const lane = racingLineLane(runtime.route, lines);
    const workspace = createPlannedDriverWorkspace();
    const node = { s: 0, distance: 0, speed: 0 };
    const slot = grid.at(-1)!;
    let { s } = routePosition(runtime.route.beginning, slot.at.s, slot.l),
      speed = 0,
      seconds = 0;
    for (;;) {
      runtime.refresh(s, s);
      const next = plannedNode(runtime.readers, s, speed, driver, lane, workspace, runtime.route, true, node);
      const duration = next && (2 * next.distance) / (speed + next.speed);
      if (!next || !(duration! > 0 && Number.isFinite(duration)))
        throw new RangeError(`${course.id}: the plan stops short`);
      yield { from: s, to: next.s, speed, next: next.speed, seconds, duration: duration! };
      for (let line = race.after(s); line && line.s <= next.s; line = race.after(line.s)) if (line.finish) return;
      seconds += duration!;
      s = next.s;
      speed = next.speed;
    }
  }
  return { race, runtime, steps: steps() };
}

/**
 * The time a planned driver takes along a course's racing lines (`plannedRun`): its run's last lap, as the race times a
 * lap, from the FINISH line ending the lap before (from rest at its grid on a run of one lap) to the completing FINISH.
 * On a CIRCUIT it is the second lap, else the time to its FINISH.
 */
export function plannedLineSeconds(...run: PlannedRun): number {
  const { race, steps } = plannedRun(...run);
  let before = 0,
    last = 0;
  for (const { from, to, seconds, duration } of steps)
    for (let line = race.after(from); line && line.s <= to; line = race.after(line.s)) {
      if (line.kind !== 'finish') continue;
      [before, last] = [last, seconds + (duration * (line.s - from)) / (to - from)];
      if (line.finish) break;
    }
  return last - before;
}

/** Metres: the steps in which a planned run's flights are read along the road. */
const FLIGHT_GRAIN = 0.5;

/**
 * The chords of the lines that the planned `runs` fly over, each from a driver's response (`responseSeconds`) before it
 * leaves the road, when it must already point where it will land. A vehicle leaves the road where the road falls away
 * from the arc gravity gives it at its planned speed, and flies that arc until the road comes up to it again.
 */
export function flownChords(runs: readonly PlannedRun[]): FlownChords {
  const chords = new Map<CompiledSection, Set<number>>();
  for (const run of runs) {
    const { runtime, steps } = plannedRun(...run);
    const { route, readers } = runtime;
    const fly = (s: number) => {
      const occurrence = route.at(s)!;
      const flown = chords.get(occurrence.section) ?? new Set();
      chords.set(occurrence.section, flown.add(Math.floor(sectionPosition(occurrence, s, 0).s / RACING_LINE_SPACING)));
    };
    const heightAt = (s: number) => readers.height.sampleDifferential(s, { y: 0, dYdS: 0 });
    // The arc flown: where it leaves the road, its height and slope there, and what gravity bends it by.
    let arc: { readonly s: number; readonly y: number; readonly slope: number; readonly bend: number } | null = null;
    const above = ({ s, y, slope, bend }: NonNullable<typeof arc>, at: number) =>
      y + slope * (at - s) - bend * (at - s) ** 2 > heightAt(at).y;
    let start: number | null = null;
    for (const { from, to, speed, next } of steps) {
      start ??= from;
      for (let s = from; s < to; s += FLIGHT_GRAIN) {
        if (!arc || !above(arc, s)) {
          const { y, dYdS: slope } = heightAt(s);
          const squared = speed ** 2 + ((next ** 2 - speed ** 2) * (s - from)) / (to - from);
          arc = { s, y, slope, bend: (VEHICLE_GRAVITY * (1 + slope * slope)) / (2 * squared) };
          if (above(arc, s + FLIGHT_GRAIN)) {
            const response = Math.sqrt(squared) * PLANNED_DRIVER.responseSeconds;
            for (let q = Math.max(start, s - response); q < s; q += FLIGHT_GRAIN) fly(q);
          } else arc = null;
        }
        if (arc) fly(s);
      }
    }
  }
  return chords;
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
