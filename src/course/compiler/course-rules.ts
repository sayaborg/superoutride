import { readonlyMap } from '../../core/admission.js';
import type { compileCourseTopology } from './course-links.js';
import type { CourseDocument, CourseGridSlotDocument, CourseLandmarkDocument } from '../course-document.js';
import { requireCourse } from '../course-diagnostics.js';
import { resolveCoursePosition, type CompiledCoursePosition, type CourseJoints } from '../course-geometry.js';
import { courseBoundaryAt } from '../course-boundaries.js';
import { courseRoadsAt } from '../course-lanes.js';
import { resolveCourseLateral } from './course-lateral.js';
import { stripSupportsInterval } from '../strip-material.js';
import { RUN_RULE_LIMITS } from '../run-rules.js';
import type { CompiledSection } from './course-graph.js';

/** A grid slot: its Position in the start's Section and its resolved lateral. */
export interface CompiledGridSlot {
  readonly at: CompiledCoursePosition;
  readonly l: number;
}

export interface CompiledCourseLandmark {
  readonly id: string;
  readonly section: CompiledSection;
  readonly at: CompiledCoursePosition;
}

/** Canonical references and ordinary geometry; no live race, driver or vehicle catalog dependency. */
export function compileCourseGates(
  document: CourseDocument,
  type: ReturnType<typeof compileCourseTopology>,
  sections: readonly CompiledSection[],
  entry: CompiledSection,
  joints: ReadonlyMap<CompiledSection, CourseJoints>,
) {
  const source = { maxLaps: document.maxLaps };
  const check = (condition: boolean, path: string, message: string) =>
    requireCourse(condition, path, message, 'invalid_gate');
  const authored = document.sections.flatMap((source, i) =>
    source.gates.map((gate, j) => ({ gate, section: sections[i]!, path: `/sections/${i}/gates/${j}` })),
  );
  const starts = authored.filter(
    (item): item is typeof item & { gate: Extract<typeof item.gate, { kind: 'start' }> } => item.gate.kind === 'start',
  );
  // A circuit may start in the Section returning to its entry, before its line; every other course in its entry.
  const returning = (section: CompiledSection) =>
    type === 'CIRCUIT' && section !== entry && section.outgoing[0]!.to.section === entry;
  check(
    starts.length === 1 && (starts[0]!.section === entry || returning(starts[0]!.section)),
    starts[0]?.path ?? `/sections/${sections.indexOf(entry)}/gates`,
    "Exactly one start gate must belong to the entry Section, or to a circuit's Section returning to it",
  );
  const start = starts[0]!;
  const startSection = start.section;
  const startGate = start.gate;

  const resolve = (section: CompiledSection, position: CourseLandmarkDocument['at'], path: string) =>
    resolveCoursePosition(position, joints.get(section)!, path);
  const endS = (section: CompiledSection) => section.coordinates.domain.end;
  const compile = (g: CourseLandmarkDocument, section: CompiledSection, path: string): CompiledCourseLandmark => {
    const position = resolve(section, g.at, path + '/at');
    check(
      position.s > 0 && position.s <= endS(section),
      path,
      'Landmark must lie after entry and no later than its ownership exit',
    );
    // The line spans the course; every lane there is supported.
    const roads = courseRoadsAt(section.lanes, position.s);
    check(
      roads.length > 0 &&
        roads.every((road) =>
          road.lanes.every((lane) =>
            stripSupportsInterval(
              section.material,
              position.s,
              courseBoundaryAt(lane.left, position.s),
              courseBoundaryAt(lane.right, position.s),
            ),
          ),
        ),
      path,
      'Landmark requires supported lanes',
    );
    return Object.freeze({ id: g.id, section, at: position });
  };
  const landmarks = authored.flatMap(({ gate, section, path }) =>
    gate.kind === 'checkpoint' || gate.kind === 'finish'
      ? [{ kind: gate.kind, value: compile(gate, section, path), path }]
      : [],
  );
  const checkpoints = landmarks.filter((g) => g.kind === 'checkpoint').map((g) => g.value);
  const finishes = landmarks.filter((g) => g.kind === 'finish').map((g) => g.value);
  requireCourse(
    type === 'CIRCUIT' || source.maxLaps === 1,
    '/maxLaps',
    'Only CIRCUIT has repeated laps',
    'invalid_rules',
  );
  const gatePath = (value: CompiledCourseLandmark) => landmarks.find((g) => g.value === value)!.path;
  const intervals = sections.map((section, index) => {
    const path = `/sections/${index}/gates`;
    const gates = checkpoints.filter((g) => g.section === section);
    const goals = finishes.filter((g) => g.section === section);
    const terminal = type === 'CIRCUIT' ? section.outgoing[0]!.to.section === entry : section.outgoing.length === 0;
    check(
      goals.length === Number(terminal),
      goals[0] ? gatePath(goals.at(-1)!) : path,
      'Each terminal or circuit return-to-entry Section needs exactly one FINISH; other Sections have none',
    );
    const finish = goals[0] ?? null;
    if (type === 'CIRCUIT' && finish)
      check(finish.at.s === endS(section), gatePath(finish), 'Circuit FINISH must coincide with its loop exit');
    let previous = 0;
    for (const gate of gates) {
      check(
        gate.at.s > previous && (finish ? gate.at.s < finish.at.s : gate.at.s <= endS(section)),
        gatePath(gate),
        'Checkpoints must be strictly ordered inside their Section interval',
      );
      previous = gate.at.s;
    }
    // The partings, in order along the Section.
    let last = -Infinity;
    const partings = authored.flatMap(({ gate, section: owner, path: at }) => {
      if (gate.kind !== 'parting' || owner !== section) return [];
      const position = resolve(section, gate.at, `${at}/at`);
      check(
        position.s >= 0 && position.s <= endS(section) && position.s > last,
        at,
        'Partings lie in their Section in order',
      );
      last = position.s;
      return [Object.freeze({ at: position, side: gate.side })];
    });
    return Object.freeze({ section, checkpoints: Object.freeze(gates), finish, partings: Object.freeze(partings) });
  });
  const surface = startSection.material;
  const first = intervals.find((i) => i.section === startSection)!;
  const firstGate = first.checkpoints[0]?.at.s ?? first.finish?.at.s ?? endS(startSection);
  const lines = { boundaries: readonlyMap(startSection.boundaries.map((b) => [b.id, b])), lanes: startSection.lanes };
  // Grid order runs from the front of the grid to its back.
  const compileGrid = (slots: readonly CourseGridSlotDocument[], path: string) => {
    check(slots.length > 0, path, 'Grid must contain the player');
    let front = Infinity;
    const points: { readonly s: number; readonly l: number }[] = [];
    return Object.freeze(
      slots.map((slot, i): CompiledGridSlot => {
        const position = resolve(startSection, slot.at, `${path}/${i}/at`);
        check(
          position.s >= 0 && position.s < firstGate,
          `${path}/${i}`,
          "Grid must lie between its Section's start and the first gate",
        );
        check(position.s <= front, `${path}/${i}`, 'Grid slots must be ordered from front to back');
        front = position.s;
        const l = resolveCourseLateral(slot.lateral, position.s, lines, `${path}/${i}/lateral`);
        check(surface.sample(position.s, l) !== null, `${path}/${i}`, 'Grid must be supported');
        // Each slot stands at a point of its own.
        const same = points.findIndex((point) => point.s === position.s && point.l === l);
        check(same < 0, `${path}/${i}`, `Grid slots ${same} and ${i} stand at the same point`);
        points.push({ s: position.s, l });
        return Object.freeze({ at: position, l });
      }),
    );
  };
  const grid = compileGrid(startGate.grid, `${start.path}/grid`);
  const bikeGrid = startGate.bikeGrid && compileGrid(startGate.bikeGrid, `${start.path}/bikeGrid`);
  return Object.freeze({
    /** The start's Section: the entry, or a circuit's Section returning to it, whose grid lies before its line. */
    start: startSection,
    /** Every run's grid, front to back. */
    grid,
    /** The grid of a run whose competitors all ride bikes, front to back; null when `grid` serves it too. */
    bikeGrid,
    intervals: Object.freeze(intervals),
  });
}

type CourseGrids = Pick<ReturnType<typeof compileCourseGates>, 'grid' | 'bikeGrid'>;

/**
 * The slots a run starts from: the course's bike grid when every competitor rides a bike and the course has one,
 * else its grid; of either, only the first `RUN_RULE_LIMITS.competitors` (16) slots.
 */
export function courseStartGrid(gates: CourseGrids, bikesOnly: boolean): readonly CompiledGridSlot[] {
  return Object.freeze(((bikesOnly && gates.bikeGrid) || gates.grid).slice(0, RUN_RULE_LIMITS.competitors));
}

/** How many competitors, the player included, every run of a course can start: the fewer slots its grids use. */
export function courseGridCapacity(gates: CourseGrids): number {
  return Math.min(courseStartGrid(gates, false).length, courseStartGrid(gates, true).length);
}
