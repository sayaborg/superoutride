import type { CompiledCourse } from '../../src/course/compiler/compiled-course.js';
import type { CompiledLink, CompiledSection } from '../../src/course/compiler/course-graph.js';
import { courseBoundaryAt } from '../../src/course/course-boundaries.js';
import { courseRoadsAt, openEdges, type CompiledLane } from '../../src/course/course-lanes.js';
import { racingLineStations, type RacingLineLaterals } from '../../src/content/racing-line.js';
import { linkFrame } from '../../src/course/course-route.js';
import { clamp, wrapAngle } from '../../src/core/math.js';
import { createPlanCoordinateSample, type PlanCoordinateReader } from '../../src/course/geometry/plan-coordinate.js';
import { invertPlanarTransform, type PlanarTransform } from '../../src/core/planar-transform.js';
import type { CourseObject } from '../../src/course/course-objects.js';
import { AdmissionError } from '../../src/core/admission.js';
import { PLANNED_DRIVER } from '../../src/race/planned-driver.js';

/** The racing line procedure: its name, version and the values deciding its lines. */
export const RACING_LINE_PROCEDURE = Object.freeze({
  name: 'superoutride.racing-line',
  version: 8,
  /**
   * Per square metre: the length weights λ the lines are solved for, ascending from 0 (the minimum-curvature lines),
   * each from the lines of the one before; the one whose lines the timing driver drives fastest is chosen. Author
   * values: the length term weighs as much as the squared curvature of a turn of radius `1/√λ`, here four to a
   * decade from 316 m, gentler than a turn that limits speed, to 3.2 m, tighter than any road, where the lines are
   * all but the shortest.
   */
  lengthWeights: Object.freeze([
    0,
    ...Array.from({ length: 17 }, (_, k) => Number((10 ** (-5 + k / 4)).toPrecision(3))),
  ]),
  /**
   * The driver policy that times the lines: each timing vehicle's standard driver, whose plan's speeds time them
   * (`plannedLineSeconds`).
   */
  driver: PLANNED_DRIVER,
  /**
   * How many times over a curvature term weighs where either of its chords is flown: a vehicle in the air cannot turn, so the
   * lines run straight there as nearly as the road leaves room.
   */
  flightWeight: 100,
  /**
   * Metres: the width of the vehicle the lines are solved for, every course's (K, 2026-10-26), and the room it keeps
   * from the road's edges and from a fixed body, on the road or beside it. A line keeps half the width plus the room
   * from each.
   */
  vehicleWidth: 2,
  edgeClearance: 0.3,
  bodyClearance: 0.5,
  /**
   * Linearisations of the objective at most, each solved to completion; the laterals move toward each solution by
   * the longest step of 1, 1/2, 1/4, … (at most `halvings` halvings) that lowers the objective, and the passes have
   * converged once one moves no lateral by more than the saved `resolution`, or no step lowers it.
   */
  passes: 50,
  halvings: 20,
  /** Interior-point iterations at most per linearisation, and the complementarity they stop below. */
  iterations: 200,
  complementarity: 1e-14,
  /** The centring of each interior-point step. */
  centring: 0.1,
  /** Metres: the least width of a lateral's bounds (a gap too narrow for its margins bounds it to their middle). */
  leastWidth: 1e-4,
  /** The saved laterals' resolution in metres. */
  resolution: 0.001,
});
export type RacingLineProcedure = typeof RACING_LINE_PROCEDURE;

/** One line of the solve: a Section's, over the whole Section. */
interface Line {
  readonly section: CompiledSection;
  /** The Link the line leaves by: the Section's exit (null at a linear course's end). */
  readonly link: CompiledLink | null;
  /** Whether a Link enters the line's Section: its first sample is a seam's. */
  readonly entered: boolean;
  readonly stations: readonly number[];
  /** The variable of each sample and the offset added to it there (a seam's variable is in its successor's frame). */
  readonly variables: Int32Array;
  readonly offsets: Float64Array;
}

/**
 * A term of the linearised objective: the square of its residual `constant + Σ coefficients_j x[variables[j]]`, over
 * consecutive samples, each the point of lateral `l_j = x[variables[j]] + offsets[j]` at station `stations[j]` of its
 * Section's plan coordinates.
 */
interface Term {
  readonly coordinates: readonly PlanCoordinateReader[];
  readonly stations: readonly number[];
  readonly variables: readonly number[];
  readonly offsets: readonly number[];
  readonly coefficients: Float64Array;
  constant: number;
}

/**
 * A curvature term, `m κ²` at the middle of three samples: `κ` the path's curvature as the planned driver reads it, the
 * heading change of the chord to the third point from the chord from the first over the chords' mean length `m`. Its
 * residual is `√(w m) κ` for its weight `w`.
 */
interface CurvatureTerm extends Term {
  /** How many times over it weighs: the procedure's `flightWeight` beside a flown chord, else 1. */
  readonly weight: number;
  /**
   * A term across a seam, whose points lie on two lines, places its beginning line's points in the ending line's frame
   * by the Link's rigid motion, since each Section's plan coordinates are its own frame; null within one line.
   */
  readonly frame: PlanarTransform | null;
}

/**
 * The chords of a course's lines that its timing vehicles fly over, by Section: each the index of the sample it runs from.
 */
export type FlownChords = ReadonlyMap<CompiledSection, ReadonlySet<number>>;

/** A racing line solution and its timing: the lines, their length weight, and each timing vehicle's seconds. */
export interface RacingLineSolution {
  readonly laterals: RacingLineLaterals;
  readonly lengthWeight: number;
  readonly seconds: readonly number[];
  /** Each timing vehicle's seconds on the minimum-curvature lines (length weight 0). */
  readonly minimumCurvatureSeconds: readonly number[];
  /** Where the corridor the lines were solved in was widened past its margins (`corridorOf`). */
  readonly relaxations: readonly CorridorRelaxation[];
  /**
   * The length weights whose passes, or the iterations of one of them, came to the procedure's most before they
   * converged: their lines are the best found, not the least.
   */
  readonly limited: readonly number[];
}

/**
 * A place where the corridor the racing lines keep to could not keep its margins and was widened to the procedure's
 * least width about a middle. Its kind says why:
 * - `clearance`: the gap fits the procedure's vehicle, but not with its clearance from the edges or bodies beside it;
 *   the line runs closer than its room, as intended where a road narrows.
 * - `vehicle`: the gap is narrower than the vehicle itself (a road ending in almost no width, or bodies close together); no
 *   line through it keeps the vehicle on the road.
 * - `seam`: the corridors of the lines meeting at a seam overlap there by less than the least width, or not at all (its
 *   bounds reversed); the seam's one lateral takes the middle between them.
 */
export interface CorridorRelaxation {
  readonly kind: 'clearance' | 'vehicle' | 'seam';
  /** The Section of the line (for a seam, the Section it begins), and the station in it. */
  readonly section: string;
  readonly station: number;
  /** What bounds it: the road's edges alone, a body standing on the road, or the lines meeting at a seam. */
  readonly constraint: 'edges' | 'body' | 'seam';
  /** Metres: the gap's width (for a seam, the overlap of its lines' corridors, negative: how far apart they are). */
  readonly width: number;
  /** Metres: how much narrower the gap (or the overlap) is than its margins and the least width: what was given up. */
  readonly relaxed: number;
}

/** The corridor of the racing lines: each variable's bounds, and where they were widened past their margins. */
export interface RacingLineCorridor {
  readonly lower: Float64Array;
  readonly upper: Float64Array;
  readonly relaxations: readonly CorridorRelaxation[];
}

/**
 * The racing lines of `course`: for each Section a lateral at each schedule station (its 5 m stations and its end).
 * For a length weight λ they minimise `Σ m κ² + λ Σ len`: the summed squared path
 * curvature, measured on the chords between the stations' points as the planned driver reads it and weighted by the
 * chords' mean length, plus λ times the lines' length, the sum of their chords. They are kept within the road each line
 * drives less its margins from the road's edges and the fixed bodies, and solved jointly over the course graph as
 * one sparse problem: every seam shares one lateral among the lines ending and beginning there, and curvature terms span
 * each seam, so the slope carries across it. Of the procedure's length weights, the one whose lines `time` (each timing vehicle's seconds on them) sums least
 * is chosen, the smaller on a tie.
 *
 * Where the timing vehicles fly (`fly`, each one's flown chords along the lanes' centres) a vehicle cannot turn, and
 * the curvature terms weigh `flightWeight` times over.
 *
 * The lines are solved from their lanes' centres, and lines one of which turns by a right angle or more at a sample
 * total Infinity, so no step leads to them: a line doubling back across a wide road turns seldom over long chords, and
 * would sum to less than a smooth one.
 *
 * Each pass linearises the objective at the current laterals (each curvature term's residual, and each chord's length
 * to second order), solves the box-constrained quadratic by a primal–dual interior-point method and steps toward its
 * solution as far as lowers the objective; each Newton step eliminates every line's inner samples, a banded system
 * per line, leaving a small dense system over the samples at and beside seams.
 *
 * Lines that cannot be solved throw, naming the weight and the pass: two samples of a line standing at one point, where
 * the path has no heading, a line turning back at a sample from its first step, or a system whose matrix is not positive and
 * finite, whose solution means nothing.
 */
export function solveRacingLines(
  course: CompiledCourse,
  procedure: RacingLineProcedure,
  time: (laterals: RacingLineLaterals) => readonly number[],
  fly: (laterals: RacingLineLaterals) => FlownChords,
): RacingLineSolution {
  const { lines, centres } = layoutLines(course);
  const count = centres.length;
  const { lower, upper, relaxations } = corridorOf({ lines, centres }, procedure);
  const scale = 1 / procedure.resolution;
  const lateralsOf = (x: Float64Array): RacingLineLaterals => {
    const sections = new Map<string, readonly number[]>();
    for (const line of lines)
      sections.set(
        line.section.id,
        line.stations.map((_, i) => Math.round((x[line.variables[i]!]! + line.offsets[i]!) * scale) / scale + 0),
      );
    return sections;
  };
  const curvatures = curvatureTerms(lines, fly(lateralsOf(centres)), procedure.flightWeight);
  const chords = chordTerms(lines);
  const terms = [...curvatures, ...chords];
  const system = createSystem(lines, curvatures, terms, count);
  const x = centres.map((centre, v) => clamp(centre, lower[v]!, upper[v]!)),
    solution = new Float64Array(count),
    trial = new Float64Array(count),
    linear = new Float64Array(count);
  const unsolved = (weight: number, pass: number, why: string): never => {
    throw new AdmissionError(
      'line_unsolved',
      '/lines',
      `The racing lines cannot be solved at length weight ${weight}, pass ${pass + 1}: ${why}`,
    );
  };
  const objective = (weight: number, at: Float64Array) =>
    linearise(curvatures, at) + weight * lineariseChords(chords, weight, at, linear);
  // Solve the quadratic last linearised, into `solution`; whether it came to its end.
  const solve = (weight: number, pass: number): boolean => {
    solution.set(x);
    const end = interiorPoint(system, terms, linear, solution, lower, upper, procedure);
    if (end === 'unsolvable') unsolved(weight, pass, 'the matrix of its equations is not positive and finite');
    return end === 'converged';
  };
  // The longest step from the laterals toward `solution` that lowers `total`, into `trial`, and its total (one with no
  // total lowers none); the bounds are a box, so every step keeps them.
  const step = (weight: number, total: number): number => {
    let next = Infinity;
    for (let halving = 0, size = 1; halving <= procedure.halvings && !(next < total); halving++, size /= 2) {
      for (let v = 0; v < count; v++) trial[v] = x[v]! + size * (solution[v]! - x[v]!);
      next = objective(weight, trial);
    }
    return next;
  };
  // The first step is from the lanes' centres, as near them as the corridor lets the lines, toward the least-curvature
  // lines as linearised about the centres themselves: a body may turn the first back, and a
  // tight corner the second, seldom all between.
  if (Number.isNaN(objective(0, centres))) unsolved(0, 0, 'two samples of a line stand at one point');
  solve(0, 0);
  if (!(step(0, Infinity) < Infinity)) unsolved(0, 0, 'a line turns back at a sample');
  x.set(trial);
  // Minimise the objective at length weight `weight` from the current laterals; whether it converged.
  const minimise = (weight: number): boolean => {
    let complete = true;
    let total = objective(weight, x);
    for (let pass = 0; pass < procedure.passes; pass++) {
      if (!solve(weight, pass)) complete = false;
      const next = step(weight, total);
      if (!(next < total)) return complete;
      let moved = 0;
      for (let v = 0; v < count; v++) moved = Math.max(moved, Math.abs(trial[v]! - x[v]!));
      x.set(trial);
      total = next;
      if (moved <= procedure.resolution) return complete;
    }
    return false;
  };
  const sum = (seconds: readonly number[]) => seconds.reduce((total, value) => total + value, 0);
  let chosen: Pick<RacingLineSolution, 'laterals' | 'lengthWeight' | 'seconds'> | null = null,
    minimumCurvatureSeconds: readonly number[] = [];
  const limited: number[] = [];
  for (const lengthWeight of procedure.lengthWeights) {
    if (!minimise(lengthWeight)) limited.push(lengthWeight);
    const laterals = lateralsOf(x);
    const seconds = time(laterals);
    if (lengthWeight === 0) minimumCurvatureSeconds = seconds;
    if (!chosen || sum(seconds) < sum(chosen.seconds)) chosen = { laterals, lengthWeight, seconds };
  }
  return { ...chosen!, minimumCurvatureSeconds, relaxations, limited };
}

/** The lines of the solve, and the lateral of each variable at its Section's lane's centre (`lineLane`). */
interface Layout {
  readonly lines: readonly Line[];
  readonly centres: Float64Array;
}

/**
 * The lines of the solve and their variables: one variable per sample, but one shared at each seam, at a Section's
 * start that the Section before leaves by, in that Section's frame.
 */
function layoutLines(course: CompiledCourse): Layout {
  const lines: Line[] = [];
  let count = 0;
  const entered = new Set(course.sections.flatMap((section) => (section.exit ? [section.exit.to.section] : [])));
  const seams = new Map<CompiledSection, number>();
  for (const section of course.sections) if (entered.has(section)) seams.set(section, count++);
  for (const section of course.sections) {
    const link = section.exit;
    const stations = racingLineStations(section);
    const variables = new Int32Array(stations.length),
      offsets = new Float64Array(stations.length);
    const begins = seams.get(section);
    stations.forEach((_, i) => {
      if (i === 0 && begins !== undefined) variables[i] = begins;
      else if (i === stations.length - 1 && link) {
        // The lateral in the successor's frame is the lateral here less the cut's origin plus the entry's.
        variables[i] = seams.get(link.to.section)!;
        offsets[i] = link.from.lateralOrigin - link.to.lateralOrigin;
      } else variables[i] = count++;
    });
    lines.push({ section, link, entered: begins !== undefined, stations, variables, offsets });
  }
  const centres = new Float64Array(count);
  for (const line of lines)
    line.stations.forEach((s, i) => {
      if (!line.link || i < line.stations.length - 1)
        centres[line.variables[i]!] = courseBoundaryAt(lineLane(line).center, s);
    });
  return { lines, centres };
}

function corridorOf({ lines, centres }: Layout, procedure: RacingLineProcedure): RacingLineCorridor {
  const count = centres.length;
  const lower = new Float64Array(count).fill(-Infinity),
    upper = new Float64Array(count).fill(Infinity);
  const relaxations: CorridorRelaxation[] = [];
  // Where each variable was first bounded, to name a seam's place by.
  const places: ({ section: string; station: number } | undefined)[] = [];
  // The variables a line's own relaxation bounds to the least width already.
  const relaxed = new Set<number>();
  const bodies = variableBodies(lines, count);
  for (const line of lines) {
    const passage = linePassage(line, centres, bodies, procedure);
    line.stations.forEach((s, i) => {
      const bound = passage[i]!;
      const v = line.variables[i]!;
      if (bound.relaxation) {
        relaxations.push(bound.relaxation);
        relaxed.add(v);
      }
      places[v] ??= { section: line.section.id, station: s };
      lower[v] = Math.max(lower[v]!, bound.lower);
      upper[v] = Math.min(upper[v]!, bound.upper);
    });
  }
  // Bounds narrower than the least width take it about their middle. No line's own are, but by the rounding of the least
  // width, so it is a seam's, whose lines' corridors overlap by less there: a relaxation.
  for (let v = 0; v < count; v++) {
    const width = upper[v]! - lower[v]!;
    if (width >= procedure.leastWidth) continue;
    if (width < 0 || !relaxed.has(v))
      relaxations.push({
        kind: 'seam',
        ...places[v]!,
        constraint: 'seam',
        width,
        relaxed: procedure.leastWidth - width,
      });
    const middle = (lower[v]! + upper[v]!) / 2;
    lower[v] = middle - procedure.leastWidth / 2;
    upper[v] = middle + procedure.leastWidth / 2;
  }
  return { lower, upper, relaxations };
}

/** A fixed body across the road, in the frame of the variable it bounds. */
interface Body {
  readonly l: number;
  readonly width: number;
}

/**
 * The fixed bodies bounding each variable: those standing between a sample of it and the sample either side, since a
 * line runs straight from one sample to the next. A seam's are those of every line meeting there. A movable object is
 * knocked aside and bounds none, nor does one at the GOAL alone, which stands on no lap raced.
 */
function variableBodies(lines: readonly Line[], count: number): readonly (readonly Body[])[] {
  const bodies = Array.from({ length: count }, (): Body[] => []);
  for (const { section, stations, variables, offsets } of lines) {
    const bound = (i: number, { l, width }: CourseObject) => bodies[variables[i]!]!.push({ l: l - offsets[i]!, width });
    let k = 0;
    for (const object of section.objects) {
      if (object.movable || object.goal) continue;
      while (k + 1 < stations.length && stations[k + 1]! <= object.s) k++;
      bound(k, object);
      if (stations[k]! < object.s && k + 1 < stations.length) bound(k + 1, object);
    }
  }
  return bodies;
}

/** A gap across the road at a sample: the bounds it gives the line, and the margins given up in it. */
interface Gap {
  readonly lower: number;
  readonly upper: number;
  readonly relaxation: CorridorRelaxation | null;
}

/**
 * The gaps `line` takes, one at each sample, each in the frame of its variable: of every way through its samples' gaps (`lineGaps`), the one that swerves
 * least from its lane, the leftmost of equals. A gap's swerve is from the lane's centre to the nearest lateral in it,
 * none where the centre lies in it, and a way's is the sum of its changes from each sample to the next, from none before
 * the first and to none after the last. So a gap holds the lane where the bodies leave it clear, however wide the road
 * beyond them, unless coming back to it between two bodies swerves more, and bodies on it are passed on one side together. At a seam, whose lines share one gap, only the gap of
 * least swerve is taken.
 */
function linePassage(
  line: Line,
  centres: Float64Array,
  bodies: readonly (readonly Body[])[],
  procedure: RacingLineProcedure,
): readonly Gap[] {
  // The least way to each gap of a sample, by the way to the sample before.
  interface Way {
    readonly gap: Gap;
    readonly swerve: number;
    readonly total: number;
    readonly before: Way | null;
  }
  const least = (ways: readonly Way[], swerve: number) =>
    ways.reduce((best, way) =>
      way.total + Math.abs(swerve - way.swerve) < best.total + Math.abs(swerve - best.swerve) ? way : best,
    );
  let ways: readonly Way[] = [];
  line.stations.forEach((_, i) => {
    const before = ways;
    const v = line.variables[i]!,
      centre = centres[v]!;
    ways = lineGaps(line, i, bodies[v]!, procedure).map((gap) => {
      const swerve = clamp(centre, gap.lower, gap.upper) - centre;
      const from = before.length ? least(before, swerve) : null;
      const total = from ? from.total + Math.abs(swerve - from.swerve) : Math.abs(swerve);
      return { gap, swerve, total, before: from };
    });
    if (i === 0 ? line.entered : line.link && i === line.stations.length - 1)
      ways = [ways.reduce((best, way) => (Math.abs(way.swerve) < Math.abs(best.swerve) ? way : best))];
  });
  const passage: Gap[] = [];
  for (let way: Way | null = least(ways, 0); way; way = way.before) passage.push(way.gap);
  return passage.reverse();
}

/**
 * The gaps across the road `line` drives at its sample `i`, left to right, in the frame of the sample's variable: each the room that its edges and `bodies` leave
 * the middle of the procedure's vehicle, half its width plus their clearance from each. A body keeps its clearance
 * wherever it stands, on the road or beside it, so the bounds move no farther than it does. Where every gap is narrower
 * than its margins there is one, the widest within them (the leftmost of equals), and it bounds the line to the least
 * width about its middle, a relaxation; a road of no width throws, and one the bodies close.
 */
function lineGaps(line: Line, i: number, bodies: readonly Body[], procedure: RacingLineProcedure): Gap[] {
  const s = line.stations[i]!,
    offset = line.offsets[i]!;
  const [left, right] = roadAt(line, s).map((edge) => edge - offset) as [number, number];
  const closed = (why: string) =>
    new AdmissionError('road_closed', `/sections/${line.section.id}`, `${why} at station ${s.toFixed(3)} m`);
  if (!(right > left)) throw closed('The road has no width');
  const body = procedure.vehicleWidth / 2 + procedure.bodyClearance;
  const least = left + procedure.vehicleWidth / 2 + procedure.edgeClearance,
    most = right - procedure.vehicleWidth / 2 - procedure.edgeClearance;
  // From the road's left, each gap from what closes it on the left (`from`) to a body or the right edge.
  const gaps: { readonly lower: number; readonly upper: number; readonly width: number }[] = [];
  let [from, lower] = [left, least];
  const gap = (to: number, upper: number) => {
    if (to > from) gaps.push({ lower, upper, width: to - from });
  };
  const standing = bodies.map(({ l, width }) => [l - width / 2, l + width / 2] as const).sort(([a], [b]) => a - b);
  for (const [a, b] of standing) {
    gap(Math.min(a, right), Math.min(a - body, most));
    [from, lower] = [Math.max(from, b), Math.max(lower, b + body)];
  }
  gap(right, most);
  if (!gaps.length) throw closed('Bodies close the road');
  const kept = gaps.filter(({ lower, upper }) => upper - lower >= procedure.leastWidth);
  if (kept.length) return kept.map(({ lower, upper }) => ({ lower, upper, relaxation: null }));
  const widest = gaps.reduce((best, each) => (each.upper - each.lower > best.upper - best.lower ? each : best));
  const middle = (widest.lower + widest.upper) / 2;
  return [
    {
      lower: middle - procedure.leastWidth / 2,
      upper: middle + procedure.leastWidth / 2,
      relaxation: {
        kind: widest.width >= procedure.vehicleWidth ? 'clearance' : 'vehicle',
        section: line.section.id,
        station: s,
        constraint: widest.lower > least || widest.upper < most ? 'body' : 'edges',
        width: widest.width,
        relaxed: procedure.leastWidth - (widest.upper - widest.lower),
      },
    },
  ];
}

/** The lane `line` drives: the lane it leaves by, its Link's, or the centre lane at a terminal. */
const lineLane = ({ section, link }: Line): CompiledLane => link?.from.lane ?? section.lanes.center;

/**
 * The open lanes of the road `line` drives at station `s`: the road of its lane (`lineLane`), or the road nearest that lane's centre where
 * the lane has no width.
 */
function roadAt(line: Line, s: number): [number, number] {
  const { section } = line;
  const lane = lineLane(line);
  const roads = courseRoadsAt(section.lanes, s);
  const centre = courseBoundaryAt(lane.center, s);
  const middle = (road: { left: number; right: number }) => (road.left + road.right) / 2;
  const road =
    roads.find((candidate) => candidate.lanes.includes(lane)) ??
    roads.reduce<(typeof roads)[number] | undefined>(
      (best, candidate) =>
        best && Math.abs(middle(best) - centre) <= Math.abs(middle(candidate) - centre) ? best : candidate,
      undefined,
    );
  const { left, right } = road ? openEdges(road, s) : { left: centre, right: centre };
  return [left, right];
}

/**
 * The curvature terms: one at each interior sample of every line, and one at each seam for every line ending there and
 * every line beginning there.
 */
function curvatureTerms(lines: readonly Line[], flown: FlownChords, flightWeight: number): CurvatureTerm[] {
  const terms: CurvatureTerm[] = [];
  const flies = (line: Line, chord: number) => flown.get(line.section)?.has(chord) ?? false;
  const add = (points: readonly (readonly [Line, number])[], frame: PlanarTransform | null) =>
    terms.push({
      coordinates: points.map(([line]) => line.section.coordinates),
      stations: points.map(([line, i]) => line.stations[i]!),
      variables: points.map(([line, i]) => line.variables[i]!),
      offsets: points.map(([line, i]) => line.offsets[i]!),
      weight: flies(...points[0]!) || flies(...points[1]!) ? flightWeight : 1,
      frame,
      coefficients: new Float64Array(3),
      constant: 0,
    });
  for (const line of lines)
    for (let i = 1; i + 1 < line.stations.length; i++)
      add(
        [
          [line, i - 1],
          [line, i],
          [line, i + 1],
        ],
        null,
      );
  // Across each seam: the second-to-last sample of a line ending there, the seam and the second sample of a line
  // beginning there, each in its own line's frame.
  for (const ending of lines) {
    const n = ending.stations.length;
    if (!ending.link || n < 2) continue;
    // The ending Section's frame from its successor's, the inverse of the Link's.
    const frame = invertPlanarTransform(linkFrame(ending.link));
    for (const beginning of lines) {
      if (beginning.section !== ending.link.to.section || beginning.stations.length < 2) continue;
      add(
        [
          [ending, n - 2],
          [beginning, 0],
          [beginning, 1],
        ],
        frame,
      );
    }
  }
  return terms;
}

/**
 * Linearise each term's residual `√m κ = Δφ/√m` at the laterals `x` and return the summed squared curvature there,
 * `Σ m κ²`, Infinity where a term's path turns by a right angle or more. A point moves
 * with its lateral along its plan normal `N`, so each chord `d` turns by `(d × N)/|d|²` and lengthens by `(d · N)/|d|` per metre of either end's lateral, and the residual by `(Δφ' − κ m'/2)/√m`.
 */
function linearise(terms: readonly CurvatureTerm[], x: Float64Array): number {
  const sample = createPlanCoordinateSample();
  const px = [0, 0, 0],
    pz = [0, 0, 0],
    nx = [0, 0, 0],
    nz = [0, 0, 0];
  let total = 0;
  for (const term of terms) {
    for (let j = 0; j < term.variables.length; j++) {
      const point = term.coordinates[j]!.toWorld(term.stations[j]!, x[term.variables[j]!]! + term.offsets[j]!, sample);
      px[j] = point.x;
      pz[j] = point.z;
      nx[j] = Math.cos(point.heading);
      nz[j] = -Math.sin(point.heading);
      // A seam term's beginning points, in the ending line's frame.
      const frame = j > 0 ? term.frame : null;
      if (frame) {
        const { cosine, sine, translation } = frame;
        [px[j], pz[j]] = [
          translation.x + px[j]! * cosine + pz[j]! * sine,
          translation.z - px[j]! * sine + pz[j]! * cosine,
        ];
        [nx[j], nz[j]] = [nx[j]! * cosine + nz[j]! * sine, -nx[j]! * sine + nz[j]! * cosine];
      }
    }
    const ax = px[1]! - px[0]!,
      az = pz[1]! - pz[0]!,
      bx = px[2]! - px[1]!,
      bz = pz[2]! - pz[1]!;
    const a2 = ax * ax + az * az,
      b2 = bx * bx + bz * bz,
      a = Math.sqrt(a2),
      b = Math.sqrt(b2);
    if (!(ax * bx + az * bz > 0)) total = Infinity;
    const m = (a + b) / 2;
    const kappa = wrapAngle(Math.atan2(bx, bz) - Math.atan2(ax, az)) / m;
    // Each chord's turn and lengthening per metre of an end's lateral along `(vx, vz)`.
    const turnA = (vx: number, vz: number) => (az * vx - ax * vz) / a2,
      turnB = (vx: number, vz: number) => (bz * vx - bx * vz) / b2,
      lengthA = (vx: number, vz: number) => (ax * vx + az * vz) / a,
      lengthB = (vx: number, vz: number) => (bx * vx + bz * vz) / b;
    const turns = [turnA(nx[0]!, nz[0]!), -turnA(nx[1]!, nz[1]!) - turnB(nx[1]!, nz[1]!), turnB(nx[2]!, nz[2]!)];
    const lengths = [
      -lengthA(nx[0]!, nz[0]!) / 2,
      (lengthA(nx[1]!, nz[1]!) - lengthB(nx[1]!, nz[1]!)) / 2,
      lengthB(nx[2]!, nz[2]!) / 2,
    ];
    const root = Math.sqrt(m),
      weigh = Math.sqrt(term.weight);
    term.constant = weigh * root * kappa;
    for (let j = 0; j < term.variables.length; j++) {
      term.coefficients[j] = (weigh * (turns[j]! - (kappa * lengths[j]!) / 2)) / root;
      term.constant -= term.coefficients[j]! * x[term.variables[j]!]!;
    }
    total += term.weight * m * kappa * kappa;
  }
  return total;
}

/** The chord terms: one between each pair of consecutive samples of every line, in the line's frame. */
function chordTerms(lines: readonly Line[]): Term[] {
  const terms: Term[] = [];
  for (const line of lines)
    for (let i = 0; i + 1 < line.stations.length; i++)
      terms.push({
        coordinates: [line.section.coordinates, line.section.coordinates],
        stations: [line.stations[i]!, line.stations[i + 1]!],
        variables: [line.variables[i]!, line.variables[i + 1]!],
        offsets: [line.offsets[i]!, line.offsets[i + 1]!],
        coefficients: new Float64Array(2),
        constant: 0,
      });
  return terms;
}

/**
 * Model `weight` times each chord's length to second order at the laterals `x`, and return the summed length there. A
 * chord `d` between points that move along their plan normals `N` lengthens by `±(d · N)/|d|` per metre of either end's
 * lateral, which `linear` collects as the model's constant gradient, and its length's curvature is `(t · ΔN)²/|d|`
 * along the unit normal `t` of `d`, which the chord's residual carries: `√(weight/(2|d|)) t · (N_b Δl_b − N_a Δl_a)`.
 * Where a chord's ends stand at one point it has no direction, and the length returned is no number.
 */
function lineariseChords(chords: readonly Term[], weight: number, x: Float64Array, linear: Float64Array): number {
  const sample = createPlanCoordinateSample();
  linear.fill(0);
  let total = 0;
  for (const chord of chords) {
    const a = chord.coordinates[0]!.toWorld(chord.stations[0]!, x[chord.variables[0]!]! + chord.offsets[0]!, sample);
    const ax = a.x,
      az = a.z,
      ha = a.heading;
    const b = chord.coordinates[1]!.toWorld(chord.stations[1]!, x[chord.variables[1]!]! + chord.offsets[1]!, sample);
    const dx = b.x - ax,
      dz = b.z - az,
      length = Math.hypot(dx, dz);
    // The ends' normals, the chord's direction and its unit normal.
    const nax = Math.cos(ha),
      naz = -Math.sin(ha),
      nbx = Math.cos(b.heading),
      nbz = -Math.sin(b.heading);
    const ux = dx / length,
      uz = dz / length;
    linear[chord.variables[0]!]! -= weight * (ux * nax + uz * naz);
    linear[chord.variables[1]!]! += weight * (ux * nbx + uz * nbz);
    const scale = Math.sqrt(weight / (2 * length));
    chord.coefficients[0] = -scale * (uz * nax - ux * naz);
    chord.coefficients[1] = scale * (uz * nbx - ux * nbz);
    chord.constant =
      -chord.coefficients[0]! * x[chord.variables[0]!]! - chord.coefficients[1]! * x[chord.variables[1]!]!;
    total += length > 0 ? length : NaN;
  }
  return total;
}

/** A term's coefficient of its `j`th variable. */
const coefficient = (term: Term, j: number) => term.coefficients[j]!;

/**
 * The sparse structure of the problem's Hessian: each line's inner variables (its own samples not at or beside a seam,
 * in order) as one band of width two, and the border variables (every seam, and each sample beside one) apart. Inner
 * variables of different lines never share a term.
 */
function createSystem(
  lines: readonly Line[],
  curvatures: readonly CurvatureTerm[],
  terms: readonly Term[],
  count: number,
) {
  const borderOf = new Int32Array(count).fill(-1),
    innerOf = new Int32Array(count).fill(-1),
    blockOf = new Int32Array(count).fill(-1);
  const border: number[] = [];
  const addBorder = (v: number) => {
    if (borderOf[v]! < 0) borderOf[v] = border.push(v) - 1;
  };
  // Every variable of a term reaching across a seam, and every seam, is a border variable.
  for (const term of curvatures) if (term.frame) term.variables.forEach(addBorder);
  for (const line of lines) {
    if (line.entered) addBorder(line.variables[0]!);
    if (line.link) addBorder(line.variables[line.variables.length - 1]!);
  }
  const blocks: { readonly variables: Int32Array; readonly terms: Term[]; readonly coupled: Set<number> }[] = [];
  for (const line of lines) {
    const inner = [...line.variables].filter((v) => borderOf[v]! < 0);
    if (!inner.length) continue;
    inner.forEach((v, i) => {
      innerOf[v] = i;
      blockOf[v] = blocks.length;
    });
    blocks.push({ variables: Int32Array.from(inner), terms: [], coupled: new Set() });
  }
  // Each block's terms, and the border variables coupled to its inner ones.
  for (const term of terms) {
    const touched = new Set<number>();
    for (const v of term.variables) if (blockOf[v]! >= 0) touched.add(blockOf[v]!);
    for (const b of touched) {
      blocks[b]!.terms.push(term);
      for (const v of term.variables) if (borderOf[v]! >= 0) blocks[b]!.coupled.add(borderOf[v]!);
    }
  }
  return {
    count,
    border,
    borderOf,
    innerOf,
    blocks: blocks.map((block, b) => ({
      index: b,
      variables: block.variables,
      terms: block.terms,
      coupled: Int32Array.from([...block.coupled].sort((p, q) => p - q)),
    })),
    blockOf,
  };
}
type RacingLineSystem = ReturnType<typeof createSystem>;

/**
 * Minimise the linearised objective, the terms' squared residuals plus `linear · x`, within `lower ≤ x ≤ upper` from
 * `x`, writing the minimiser to `x`: a primal–dual interior-point method on the bound slacks, with a fixed centring.
 * Returns how it ended: converged, at the procedure's most iterations, or at a system that cannot be solved.
 */
function interiorPoint(
  system: RacingLineSystem,
  terms: readonly Term[],
  linear: Float64Array,
  x: Float64Array,
  lower: Float64Array,
  upper: Float64Array,
  procedure: RacingLineProcedure,
): 'converged' | 'limit' | 'unsolvable' {
  const n = system.count;
  // Start strictly inside the bounds.
  for (let v = 0; v < n; v++) {
    const inset = (upper[v]! - lower[v]!) * 0.01;
    x[v] = Math.min(upper[v]! - inset, Math.max(lower[v]! + inset, x[v]!));
  }
  const zLower = new Float64Array(n).fill(1e-3),
    zUpper = new Float64Array(n).fill(1e-3);
  const gradient = new Float64Array(n),
    diagonal = new Float64Array(n),
    rhs = new Float64Array(n),
    step = new Float64Array(n),
    dzLower = new Float64Array(n),
    dzUpper = new Float64Array(n);
  for (let iteration = 0; iteration < procedure.iterations; iteration++) {
    gradient.set(linear);
    for (const term of terms) {
      let residual = term.constant;
      for (let j = 0; j < term.variables.length; j++) residual += coefficient(term, j) * x[term.variables[j]!]!;
      for (let j = 0; j < term.variables.length; j++)
        gradient[term.variables[j]!]! += 2 * coefficient(term, j) * residual;
    }
    let gap = 0;
    for (let v = 0; v < n; v++) gap += (x[v]! - lower[v]!) * zLower[v]! + (upper[v]! - x[v]!) * zUpper[v]!;
    const mu = gap / (2 * n);
    if (mu < procedure.complementarity) return 'converged';
    const target = procedure.centring * mu;
    for (let v = 0; v < n; v++) {
      const s1 = x[v]! - lower[v]!,
        s2 = upper[v]! - x[v]!;
      diagonal[v] = zLower[v]! / s1 + zUpper[v]! / s2;
      rhs[v] = -gradient[v]! + target / s1 - target / s2;
    }
    if (!solveNewton(system, terms, diagonal, rhs, step)) return 'unsolvable';
    // The longest steps keeping the slacks and duals positive, shortened to stay inside.
    let primal = 1,
      dual = 1;
    for (let v = 0; v < n; v++) {
      const s1 = x[v]! - lower[v]!,
        s2 = upper[v]! - x[v]!,
        dx = step[v]!;
      dzLower[v] = target / s1 - zLower[v]! - (zLower[v]! / s1) * dx;
      dzUpper[v] = target / s2 - zUpper[v]! + (zUpper[v]! / s2) * dx;
      if (dx < 0) primal = Math.min(primal, (-0.99 * s1) / dx);
      if (dx > 0) primal = Math.min(primal, (0.99 * s2) / dx);
      if (dzLower[v]! < 0) dual = Math.min(dual, (-0.99 * zLower[v]!) / dzLower[v]!);
      if (dzUpper[v]! < 0) dual = Math.min(dual, (-0.99 * zUpper[v]!) / dzUpper[v]!);
    }
    for (let v = 0; v < n; v++) {
      x[v]! += primal * step[v]!;
      zLower[v]! += dual * dzLower[v]!;
      zUpper[v]! += dual * dzUpper[v]!;
    }
  }
  return 'limit';
}

/** Whether a factorisation's pivot is one of a positive finite matrix. */
const isPivot = (value: number) => value > 0 && value < Infinity;

/**
 * Solve `(H + diag(diagonal)) step = rhs` for the Hessian H of the terms: each block's inner variables are eliminated
 * by its banded factorisation, the border variables solved densely from their Schur complement, then the inner
 * variables substituted back. False where the matrix is not positive and finite: then `step` holds no solution.
 */
function solveNewton(
  system: RacingLineSystem,
  terms: readonly Term[],
  diagonal: Float64Array,
  rhs: Float64Array,
  step: Float64Array,
): boolean {
  const { border, borderOf, innerOf, blockOf, blocks } = system;
  const size = border.length;
  const schur = new Float64Array(size * size),
    reduced = new Float64Array(size);
  border.forEach((v, p) => {
    schur[p * size + p] = diagonal[v]!;
    reduced[p] = rhs[v]!;
  });
  // The border-to-border Hessian.
  for (const term of terms)
    for (let j = 0; j < term.variables.length; j++) {
      const p = borderOf[term.variables[j]!]!;
      if (p < 0) continue;
      for (let k = 0; k < term.variables.length; k++) {
        const q = borderOf[term.variables[k]!]!;
        if (q >= 0) schur[p * size + q]! += 2 * coefficient(term, j) * coefficient(term, k);
      }
    }
  const eliminated: { inner: Float64Array; solved: Map<number, Float64Array> }[] = [];
  for (const block of blocks) {
    const m = block.variables.length;
    const d0 = Float64Array.from(block.variables, (v) => diagonal[v]!),
      d1 = new Float64Array(m),
      d2 = new Float64Array(m);
    const columns = new Map<number, Float64Array>();
    for (const p of block.coupled) columns.set(p, new Float64Array(m));
    for (const term of block.terms)
      for (let j = 0; j < term.variables.length; j++) {
        const vj = term.variables[j]!;
        if (blockOf[vj] !== block.index) continue;
        const i = innerOf[vj]!;
        for (let k = 0; k < term.variables.length; k++) {
          const vk = term.variables[k]!,
            value = 2 * coefficient(term, j) * coefficient(term, k);
          if (borderOf[vk]! >= 0) columns.get(borderOf[vk]!)![i]! += value;
          else {
            const q = innerOf[vk]!;
            if (q === i) d0[i]! += value;
            else if (q === i + 1) d1[i]! += value;
            else if (q === i + 2) d2[i]! += value;
          }
        }
      }
    if (!factorBand(d0, d1, d2)) return false;
    const inner = Float64Array.from(block.variables, (v) => rhs[v]!);
    solveBand(d0, d1, d2, inner);
    const solved = new Map<number, Float64Array>();
    for (const [p, column] of columns) {
      const y = Float64Array.from(column);
      solveBand(d0, d1, d2, y);
      solved.set(p, y);
    }
    // Eliminate the block: its share of the Schur complement and of the reduced right-hand side.
    for (const [p, column] of columns) {
      for (const [q, y] of solved) {
        let dot = 0;
        for (let i = 0; i < m; i++) dot += column[i]! * y[i]!;
        schur[p * size + q]! -= dot;
      }
      let dot = 0;
      for (let i = 0; i < m; i++) dot += column[i]! * inner[i]!;
      reduced[p]! -= dot;
    }
    eliminated.push({ inner, solved });
  }
  if (!choleskySolve(schur, reduced, size)) return false;
  border.forEach((v, p) => (step[v] = reduced[p]!));
  blocks.forEach((block, b) => {
    const { inner, solved } = eliminated[b]!;
    for (const [p, y] of solved) for (let i = 0; i < inner.length; i++) inner[i]! -= y[i]! * reduced[p]!;
    block.variables.forEach((v, i) => (step[v] = inner[i]!));
  });
  return true;
}

/**
 * Factor a symmetric positive band of width two in place as `LDLᵀ`: D on the diagonal `d0`, L's first and second
 * sub-diagonals over the band's `d1` and `d2` (entry `i` below row `i`). False where it is not positive and finite.
 */
function factorBand(d0: Float64Array, d1: Float64Array, d2: Float64Array): boolean {
  const m = d0.length;
  for (let i = 0; i < m; i++) {
    // A's (i, i−2) and (i, i−1) entries are d2[i−2] and d1[i−1], which L's overwrite.
    const l2 = i >= 2 ? d2[i - 2]! / d0[i - 2]! : 0;
    const l1 = i >= 1 ? (d1[i - 1]! - (i >= 2 ? l2 * d1[i - 2]! * d0[i - 2]! : 0)) / d0[i - 1]! : 0;
    if (i >= 2) d2[i - 2] = l2;
    if (i >= 1) d1[i - 1] = l1;
    d0[i] = d0[i]! - l1 * l1 * (i >= 1 ? d0[i - 1]! : 0) - l2 * l2 * (i >= 2 ? d0[i - 2]! : 0);
    if (!isPivot(d0[i]!)) return false;
  }
  return true;
}

/** Solve with a factored band, in place. */
function solveBand(d0: Float64Array, l1: Float64Array, l2: Float64Array, r: Float64Array) {
  const m = d0.length;
  for (let i = 0; i < m; i++)
    r[i] = r[i]! - (i >= 1 ? l1[i - 1]! * r[i - 1]! : 0) - (i >= 2 ? l2[i - 2]! * r[i - 2]! : 0);
  for (let i = 0; i < m; i++) r[i] = r[i]! / d0[i]!;
  for (let i = m - 1; i >= 0; i--)
    r[i] = r[i]! - (i + 1 < m ? l1[i]! * r[i + 1]! : 0) - (i + 2 < m ? l2[i]! * r[i + 2]! : 0);
}

/**
 * Solve a dense symmetric positive system in place by its Cholesky factorisation; false where it is not positive and
 * finite.
 */
function choleskySolve(a: Float64Array, b: Float64Array, n: number): boolean {
  for (let j = 0; j < n; j++) {
    let d = a[j * n + j]!;
    for (let k = 0; k < j; k++) d -= a[j * n + k]! * a[j * n + k]!;
    if (!isPivot(d)) return false;
    d = Math.sqrt(d);
    a[j * n + j] = d;
    for (let i = j + 1; i < n; i++) {
      let s = a[i * n + j]!;
      for (let k = 0; k < j; k++) s -= a[i * n + k]! * a[j * n + k]!;
      a[i * n + j] = s / d;
    }
  }
  for (let i = 0; i < n; i++) {
    let s = b[i]!;
    for (let k = 0; k < i; k++) s -= a[i * n + k]! * b[k]!;
    b[i] = s / a[i * n + i]!;
  }
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i]!;
    for (let k = i + 1; k < n; k++) s -= a[k * n + i]! * b[k]!;
    b[i] = s / a[i * n + i]!;
  }
  return true;
}
