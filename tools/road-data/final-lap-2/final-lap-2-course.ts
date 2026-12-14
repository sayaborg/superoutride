/**
 * FINAL LAP 2's courses from its ROMs ([FINAL LAP 2 road data](../../../docs/final-lap-2-road-data.md#final-lap-2s-courses)):
 * its conversion, each course's lap from its curve table laid out by the shared `circuit-layout`.
 */
import { leastLaneRadius as laneRadius } from '../../../src/course/plan-clearance.js';
import { curvePlan, onceRound, type CurveInterval } from '../shared/curve-plan.js';
import { CoursePath } from '../shared/course-path.js';
import { curveReport, OriginalOutputs, round1, round3, type Conversion } from '../shared/conversion.js';
import type { RomSet } from '../shared/rom-set.js';
import { layCourse } from '../shared/circuit-layout.js';
import { GRADE_LIMIT, PASSAGE_STEP, VERTICAL_RADII } from '../shared/shared-constants.js';
import type { Band } from '../shared/road-surface.js';
import { bandScale, bandTurn, SkyBandsReport, skyYawOrigin } from '../shared/sky-baking.js';
import { profileOf, type Bend, type Profile } from '../shared/road-profile.js';
import { laidProfile } from '../shared/vertical-curves.js';
import { screenPieces, steepestGrade, type Piece } from '../shared/screen-pieces.js';
import { requireInput } from '../../authoring/authoring-error.js';
import { finalLap2Inputs, readProjection } from './final-lap-2-screen-frames.js';
import { assembleFinalLap2, type FinalLap2 } from './final-lap-2-rom.js';
import {
  INTERVAL_UNITS,
  INTERVALS,
  ROW_UNITS,
  STEP_UNITS,
  LAP_UNITS,
  intervalMetres,
  readCurveTables,
  readGrid,
  readLaps,
  readLine,
  readNames,
  readRoadPalette,
  readRoadStep,
  readRoadTiles,
  readSlopeTables,
} from './final-lap-2-road.js';
import { crossSection, leftEdges, pictureRows, scaleAcross } from './final-lap-2-cross-section.js';
import { finalLap2Surface } from './final-lap-2-surface.js';
import {
  hitHalfWidth,
  lateralMetres,
  readScenery,
  underpassOpening,
  underpassReach,
  UNDERPASS_CLASS,
} from './final-lap-2-scenery.js';
import { finalLap2Boards, underpassBoards } from './final-lap-2-boards.js';
import { limitsReader, type StepLimits } from './final-lap-2-limits.js';
import { crossings } from '../shared/overpasses.js';
import { limitBodies } from '../shared/limit-bodies.js';
import { contractUnmet } from '../shared/conversion-errors.js';
import { PIXEL_ASPECT } from '../namco-system-2/display.js';
import { paletteName } from '../shared/pixel-grid.js';
import { COURSE_IDS, MODELS, OPEN_COURSES, USA } from './final-lap-2-constants.js';
import { BACK_WIDTH, finalLap2Front, finalLap2Sky, frontMotion, groundColor } from './final-lap-2-backgrounds.js';
import { frontWords, sectionFronts } from './final-lap-2-front-sections.js';
import { joinedChanges } from '../shared/color-stretches.js';
import { courseModel } from '../shared/course-models.js';
import { courseOnModel, type LapInputs } from '../shared/model-lap.js';
import { finalLap2Account, type AccountCourses } from './final-lap-2-account.js';

/** The conversion's version, recorded in the specification beside the courses it wrote. */
export const FINAL_LAP_2_CONVERSION_VERSION = 26;

/**
 * A lap's intervals from the line, `line` units into its table ([Places and
 * patterns](../../../docs/original-road-data.md#places-and-patterns)): the line's interval from the line on, the rest in
 * turn, then the line's interval up to the line.
 */
function fromLine(intervals: readonly CurveInterval[], line: number): CurveInterval[] {
  const [i, share] = [Math.floor(line / INTERVAL_UNITS), (line % INTERVAL_UNITS) / INTERVAL_UNITS];
  const n = intervals.length;
  const at = intervals[i]!;
  return [
    { value: at.value, length: at.length * (1 - share) },
    ...Array.from({ length: n - 1 }, (_, k) => intervals[(i + 1 + k) % n]!),
    ...(share > 0 ? [{ value: at.value, length: at.length * share }] : []),
  ];
}

/**
 * What course `c`, named `name`, has its lap on its model solved from: its curve table, its model (FINAL LAP 2's
 * `name`'s), its road's width and least radius.
 */
function lapInputs(tables: readonly (readonly number[])[], c: number, width: number, name: string): LapInputs {
  return {
    values: tables[c]!,
    model: courseModel(MODELS.get(c)!, `FINAL LAP 2 ${name}`),
    roadWidth: width,
    leastLaneRadius: laneRadius(width / 2),
  };
}

/** The road across of course `c`: its picture's first row. */
function courseAcross(p: FinalLap2, c: number, tiles: Uint8Array, palette: readonly number[], metres: number) {
  return crossSection(p, readRoadStep(p, c, 0)[0]!, tiles, palette, metres);
}

/** The courses with a model, each its id and what its lap on its model is solved from, for the solving command. */
export function finalLap2ModelLaps(set: RomSet): { course: string; inputs: LapInputs }[] {
  const p = assembleFinalLap2(set);
  const [tables, tiles, palette, names] = [readCurveTables(p), readRoadTiles(p), readRoadPalette(p), readNames(p)];
  const metres = scaleAcross(p, tiles, palette).road;
  return [...MODELS.keys()].map((c) => ({
    course: COURSE_IDS[c]!,
    inputs: lapInputs(tables, c, courseAcross(p, c, tiles, palette, metres).width, names[c]!),
  }));
}

/**
 * Course `c`'s lap, its intervals in its table's order: an open course's (`open`) and USA's, its own table's, its
 * intervals the clock's, turned once round; a course with a model, its lap on its model as solved (`model-laps.json`),
 * which must meet the rule. With its report's figures.
 */
function courseLap(
  tables: readonly (readonly number[])[],
  c: number,
  interval: number,
  width: number,
  name: string,
  open: boolean,
) {
  if (open) return onceRound(tables[c]!.map((value) => ({ value, length: interval })));
  if (c === USA) {
    const values = tables[c]!;
    const turning = values.reduce((sum, v) => sum + v, 0) * interval;
    const scale = (2 * Math.PI * Math.sign(turning)) / turning;
    const intervals = values.map((value) => ({ value, length: interval }));
    return { intervals, scale, length: INTERVALS * interval, report: {} };
  }
  return courseOnModel(COURSE_IDS[c]!, name, lapInputs(tables, c, width, name));
}

/**
 * The road across under its surface: its bands of one material joined, each in its widest band's colors.
 */
function byMaterial(bands: readonly Band[]): Band[] {
  const out: { band: Band; widest: Band }[] = [];
  for (const band of bands) {
    const last = out.at(-1);
    if (last && last.band.material === band.material) {
      last.band = { ...last.band, right: band.right };
      if (band.right - band.left > last.widest.right - last.widest.left) last.widest = band;
    } else out.push({ band, widest: band });
  }
  return out.map(({ band, widest }) => ({ ...band, colors: widest.colors }));
}

/**
 * Where a table position lies on a lap as laid, metres from its line `line` units into its table, its intervals
 * `intervals` in the table's order ([Places and patterns](../../../docs/original-road-data.md#places-and-patterns)):
 * its interval's start there and its share of the interval's length.
 */
function lapStations(intervals: readonly CurveInterval[], line: number) {
  const starts = [0];
  for (const { length } of intervals) starts.push(starts.at(-1)! + length);
  const length = starts.at(-1)!;
  const fromStart = (u: number) => {
    const i = Math.floor(u / INTERVAL_UNITS);
    return starts[i]! + ((u % INTERVAL_UNITS) / INTERVAL_UNITS) * intervals[i]!.length;
  };
  const atLine = fromStart(line);
  return (u: number) => (((fromStart(u) - atLine) % length) + length) % length;
}

/**
 * A course's road heights from its lap's piece ([Its heights](../../../docs/final-lap-2-road-data.md#its-heights)): the
 * piece's grades at their curve table positions on the lap as laid, a unit's grade the piece's as far into its lap,
 * laid at that unit's station, times one factor a lap, its length by the clock over its length as laid (K, 2026-11-06),
 * so that the grade does not step where intervals laid at different lengths meet; less its mean over its lap, so that
 * the lap closes in height, unless the lap is `open` (Stage OL, K, 2026-12-14), its grades then the table's. `metres` a
 * unit's by the clock, `station` a unit's on the lap as laid, `length` the lap's; from the line, `line` units into its
 * table, round the lap. With the factor.
 */
export function lapHeights(
  piece: Piece,
  metres: number,
  station: (u: number) => number,
  length: number,
  line: number,
  open = false,
) {
  const stretch = LAP_UNITS * metres;
  const factor = stretch / length;
  // The piece's height at its lap's end, its grade's mean over its lap times the lap; an open lap's kept.
  const rise = open
    ? 0
    : piece.changes.reduce((h, c) => h + c.change * (stretch - (c.from + c.to) / 2), piece.grade * stretch);
  const grade = (u: number) => {
    const x = (u % LAP_UNITS) * metres;
    return (
      factor *
      piece.changes.reduce(
        (g, c) => g + c.change * Math.min(1, Math.max(0, (x - c.from) / (c.to - c.from))),
        piece.grade - rise / stretch,
      )
    );
  };
  // Each interval from the line round the lap, cut at the line: its stations and its laid grades at its ends.
  const parts: { s0: number; s1: number; g0: number; g1: number }[] = [];
  for (let a = line; a < line + LAP_UNITS;) {
    const b = Math.min(line + LAP_UNITS, (Math.floor(a / INTERVAL_UNITS) + 1) * INTERVAL_UNITS);
    const s0 = a === line ? 0 : station(a % LAP_UNITS);
    const s1 = b === line + LAP_UNITS ? length : station(b % LAP_UNITS);
    parts.push({ s0, s1, g0: grade(a), g1: grade(b) });
    a = b;
  }
  const bends: Bend[] = parts
    .filter((p) => p.g1 !== p.g0)
    .map((p) => ({ from: p.s0, to: p.s1, curvature: (p.g1 - p.g0) / (p.s1 - p.s0) }));
  // The lap closed in height to the last digit: what the sums leave taken from its grade over its whole length.
  const left = open ? 0 : profileOf(bends, [], [{ at: 0, change: parts[0]!.g0 }]).height(length);
  const first = parts[0]!.g0 - left / length;
  return { bends, kinks: first === 0 ? [] : [{ at: 0, change: first }], factor };
}

/**
 * How many steps a limit's move is spread over before the step it moves at (K, 2026-11-07): a line along the road
 * slanted as one step's move would push a car running along it across the road ([FINAL LAP 2's road
 * across](../../../docs/final-lap-2-road-data.md#final-lap-2s-road-across)).
 */
const LIMIT_MOVE_STEPS = 16;

/**
 * Each step's value of a lap's limit (`values`, a step each, round the lap), its moves spread: where it moves at step
 * c, straight from its old value at step c − `LIMIT_MOVE_STEPS` to its new one at step c. Moves nearer than that stop
 * the conversion.
 */
function movedOver(values: readonly number[]) {
  const n = values.length;
  const moves = values.flatMap((v, c) => (v !== values[(c - 1 + n) % n] ? [c] : []));
  moves.forEach((c, i) => {
    const before = moves[(i - 1 + moves.length) % moves.length]!;
    if (moves.length > 1 && (c - before + n) % n <= LIMIT_MOVE_STEPS)
      throw contractUnmet(`A limit moves again within ${LIMIT_MOVE_STEPS} steps of step ${c}`);
  });
  const out = [...values];
  for (const c of moves) {
    const [from, to] = [values[(c - 1 + n) % n]!, values[c]!];
    for (let j = 1; j < LIMIT_MOVE_STEPS; j++)
      out[(c - LIMIT_MOVE_STEPS + j + n) % n] = from + ((to - from) * j) / LIMIT_MOVE_STEPS;
  }
  return (k: number) => out[k]!;
}

/**
 * A course's limits as the report gives them: each side's values, metres from P, with the metres and steps of the lap
 * at each (each step at its length on the lap as laid) and how often it changes; and the bodies it reaches within its
 * limits `limits` and the picture's edges `edge` (`limitBodies`).
 */
function limitsReport(
  steps: readonly StepLimits[],
  limits: {
    readonly left: readonly (readonly [number, number])[];
    readonly right: readonly (readonly [number, number])[];
  },
  lateral: number,
  station: (u: number) => number,
  length: number,
  objects: Parameters<typeof limitBodies>[1],
  edge: number,
) {
  const side = (value: (l: StepLimits) => number) => {
    const at = new Map<number, { metres: number; steps: number }>();
    let changes = 0;
    steps.forEach((l, k) => {
      const next = (k + 1) % steps.length;
      const metres = (((station(next * STEP_UNITS) - station(k * STEP_UNITS)) % length) + length) % length;
      const v = round3(value(l) * lateral);
      const was = at.get(v) ?? { metres: 0, steps: 0 };
      at.set(v, { metres: was.metres + metres, steps: was.steps + 1 });
      if (value(steps[next]!) !== value(l)) changes++;
    });
    const values = [...at].sort(([a], [b]) => a - b);
    return {
      values: values.map(([v, { metres, steps: n }]) => ({ at: v, metres: round1(metres), steps: n })),
      changes,
    };
  };
  return {
    left: side((l) => l.left),
    right: side((l) => l.right),
    bodies: limitBodies(limits, objects, edge),
  };
}

/** A lap's heights as the report gives them: its steepest grade, %, and its highest and lowest, metres from the line's. */
function heightsReport(profile: Profile, length: number) {
  const heights = Array.from({ length: Math.ceil(length) + 1 }, (_, k) => profile.height(Math.min(k, length)));
  return {
    steepest: round1(100 * steepestGrade(profile)),
    highest: round1(Math.max(...heights)),
    lowest: round1(Math.min(...heights)),
    closes: round3(profile.height(length)),
  };
}

/**
 * Where course `c`'s road's left edge line lies along its lap, as `layCourse` takes it: its tile rows' (`leftEdges`), at
 * each step of its picture (`STEP_UNITS`), its first row's, at their stations, straight between them as [a lateral
 * changed straight between points](../../../docs/original-road-data.md#a-lateral-changed-straight-between-points) is,
 * from the line to the line again, the knots that lie straight between others dropped; none where it stays.
 */
function edgesAlong(edges: Float64Array, station: (u: number) => number, length: number, right: number) {
  if (edges.every((x) => x === edges[0])) return undefined;
  return { left: lapLine((k) => edges[(k * STEP_UNITS) / ROW_UNITS]!, station, length), right };
}

/**
 * A value at each step of the lap (`value(k)`, step k's start) as a line along it: each at its step's start station,
 * straight between, from the line to the line again (its value there straight between the steps either side of it
 * round the lap), the knots that lie straight between others dropped.
 */
function lapLine(value: (k: number) => number, station: (u: number) => number, length: number) {
  const points = Array.from(
    { length: LAP_UNITS / STEP_UNITS },
    (_, k) => [station(k * STEP_UNITS), value(k)] as [number, number],
  ).sort((a, b) => a[0] - b[0]);
  const [first, last] = [points[0]!, points.at(-1)!];
  const share = (length - last[0]) / (length - last[0] + first[0]);
  const atLine = last[1] + (first[1] - last[1]) * share;
  return straightest([[0, atLine], ...points.filter(([s]) => s > 0), [length, atLine]]);
}

/** How far from a straight line a dropped point may lie, metres: a micrometre, as a course writes a lateral. */
const STRAIGHT = 1e-6;

/** Points `points` without those that lie straight between the points kept either side of them, within `STRAIGHT`. */
function straightest(points: readonly [number, number][]): [number, number][] {
  const kept = [points[0]!];
  let from = 0;
  for (let j = 2; j < points.length; j++) {
    const [a, b] = [points[from]!, points[j]!];
    const straight = points
      .slice(from + 1, j)
      .every(([s, v]) => Math.abs(v - (a[1] + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0]))) <= STRAIGHT);
    if (!straight) {
      from = j - 1;
      kept.push(points[from]!);
    }
  }
  kept.push(points.at(-1)!);
  return kept;
}

/** FINAL LAP 2's courses, from the ROM set: each one's document and report. */
export function finalLap2Courses(set: RomSet) {
  const p = assembleFinalLap2(set);
  const names = readNames(p);
  const tables = readCurveTables(p);
  const laps = readLaps(p);
  const line = readLine(p);
  const slot = readGrid(p);
  const { unit, interval } = intervalMetres(p);
  const tiles = readRoadTiles(p);
  const palette = readRoadPalette(p);
  const pixel = scaleAcross(p, tiles, palette);
  const metres = pixel.road;
  const outputs = new OriginalOutputs();
  const skyBands = new SkyBandsReport();
  // The heights: each lap's piece of the grades' rule, solved from these ROMs' screen alone.
  const projection = readProjection(p);
  const slopes = readSlopeTables(p);
  const pieces = screenPieces('final-lap-2');
  const lapPiece = (c: number) => {
    const piece = pieces.piece(names[c]!);
    const file = '/tools/road-data/shared/screen-pieces.json';
    requireInput(piece, file, `FINAL LAP 2's ${names[c]} has no piece`);
    requireInput(
      piece.inputs === finalLap2Inputs(projection, slopes[c]!, unit),
      file,
      `FINAL LAP 2's ${names[c]} was solved from other inputs than these ROMs': solve it again (screen-pieces)`,
    );
    return piece;
  };
  // The objects: their places, pictures and bodies, a lateral and a sprite's pixel in metres (`scaleAcross`). A kind
  // whose picture shows nothing has no body either (at most its colored columns) and is not placed.
  const read = COURSE_IDS.map((_, c) => readScenery(p, c));
  // JAPAN's underpass (class 5), its walls solid beyond its opening either side.
  const underpasses = COURSE_IDS.map((_, c) => readScenery(p, c, UNDERPASS_CLASS));
  const lateral = lateralMetres(p, metres);
  const allBoards = finalLap2Boards(
    p,
    read.flatMap((objects) => objects.map((o) => o.kind)),
    pixel.object,
  );
  const boards = allBoards.filter((b) => b.colored > 0);
  for (const { image } of boards) outputs.file(image.path, image.bytes);
  const boardOf = new Map(boards.map((b) => [b.kind, b] as const));
  // The underpass's picture, its bank under its sprites, and its band's boards, by its course's colors.
  const underpassCourses = underpasses.flatMap((u, c) => (u.length ? [c] : []));
  if (underpassCourses.length > 1) throw contractUnmet('More than one course has an underpass, its pictures one');
  const underpassBoard =
    underpassCourses.length > 0 ? underpassBoards(p, underpassCourses[0]!, pixel.object) : undefined;
  if (underpassBoard)
    for (const { image } of [underpassBoard, ...underpassBoard.bands]) outputs.file(image.path, image.bytes);
  const reachUnits = underpassReach(p);
  const carLimits = limitsReader(p);
  const opening = underpassOpening(p) * lateral;
  // The walls' parts: from the opening's edge, their inner face, out to the picture's colored columns, either side.
  const walls = underpassBoard
    ? [
        { face: -opening, outer: underpassBoard.reach[0] },
        { face: opening, outer: underpassBoard.reach[1] },
      ]
        .map((part) => ({ ...part, width: Math.abs(part.outer - part.face) }))
        .filter((part) => part.width > 0)
    : [];
  const scenery = read.map((objects) => objects.filter((o) => boardOf.has(o.kind)));
  const motion = frontMotion(p);
  const fronts: AccountCourses['fronts'][number][] = [];
  // Each course's sky pictures by what they show, shared with its open course.
  const imagesOf = COURSE_IDS.map(() => new Map<string, string>());
  // The courses, and after them each open one, a course's own table raised with no model.
  const raised = [
    ...COURSE_IDS.map((id, c) => ({ id, c, open: false })),
    ...[...OPEN_COURSES].map(([c, id]) => ({ id, c, open: true })),
  ];
  const courses = raised.map(({ id, c, open }) => {
    const name = open ? `${names[c]!} OPEN` : names[c]!;
    const across = courseAcross(p, c, tiles, palette, metres);
    const lap = courseLap(tables, c, interval, across.width, names[c]!, open);
    const { scale, length, report } = lap;
    const intervals = fromLine(lap.intervals, line);
    const pieces = curvePlan(intervals, scale);
    const station = lapStations(lap.intervals, line);
    const laidHeights = lapHeights(lapPiece(c), unit, station, length, line, open);
    const road = laidHeights;
    const columns = leftEdges(p, c, tiles, palette, across);
    const left = columns.map((column) => (column - across.centre) * metres);
    const right = across.edges[1].middle;
    const edges = edgesAlong(left, station, length, right);
    // The narrowest road and where it lies, and where its middle lies farthest from P.
    const narrowest = left.reduce((k, x, j) => (x > left[k]! ? j : k), 0);
    const lane = across.width / 2;
    // Each underpass: its picture and its bands once, where the lap as laid passes under itself (K, 2026-12-04), the
    // lower of its crossing's two passages; and the stretch the master hits its walls over, moved with it, each wall a
    // line along its part's inner face (K, 2026-12-05), led in from the part's outer edge over its width before and
    // after the stretch, its ends there free and as thick as the part.
    const crossed = crossings(pieces, length, PASSAGE_STEP);
    const heightAt = profileOf(road.bends, [], road.kinks).height;
    const placed = underpasses[c]!.map((o) => {
      if (crossed.length !== 1)
        throw contractUnmet(`FINAL LAP 2's ${names[c]} has an underpass but crosses itself ${crossed.length} times`);
      const s = crossed[0]!.reduce((x, y) => (heightAt(y) < heightAt(x) ? y : x));
      const table = station(o.step * STEP_UNITS);
      const [from, to] = [-1, 1].map((side) => s + station(o.step * STEP_UNITS + side * reachUnits.walls) - table);
      return { o, s, table, from: from!, to: to! };
    });
    const wallLines = placed.flatMap(({ o, from, to }, k) =>
      walls.map((part, j) => ({
        id: `underpass-${k + 1}-${j ? 'right' : 'left'}`,
        knots: (
          [
            [from - part.width, part.outer],
            [from, part.face],
            [to, part.face],
            [to + part.width, part.outer],
          ] as const
        ).map(([at, across]) => [at, o.x * lateral + across] as const),
        free: part.width,
        from: from - part.width,
        to: to + part.width,
      })),
    );
    // Its limits, the program's ([FINAL LAP 2's road
    // across](../../../docs/final-lap-2-road-data.md#final-lap-2s-road-across)): each step's at its start, straight
    // between.
    const stepLimits = Array.from({ length: LAP_UNITS / STEP_UNITS }, (_, k) => carLimits.at(c, k));
    const limits = {
      left: lapLine(movedOver(stepLimits.map((l) => l.left * lateral)), station, length),
      right: lapLine(movedOver(stepLimits.map((l) => l.right * lateral)), station, length),
      ground: 'SAND' as const,
    };
    const objects = [
      ...scenery[c]!.map((o) => {
        const board = boardOf.get(o.kind)!;
        const half = hitHalfWidth(p, o.kind);
        return {
          s: station(o.step * STEP_UNITS),
          lateral: o.x * lateral,
          image: board.name,
          palette: paletteName(0),
          body: half === null ? null : Math.min(2 * half * lateral, board.colored),
        };
      }),
      ...placed.flatMap(({ o, s }) =>
        [underpassBoard!, ...underpassBoard!.bands].map((board) => ({
          s,
          lateral: o.x * lateral,
          image: board.name,
          palette: paletteName(0),
          body: null,
        })),
      ),
    ];
    // Its skies, a section's each, those of one front one sky, and where along the lap each comes in.
    const front = finalLap2Front(p, c);
    const planned = sectionFronts(front, motion, lap.intervals, scale);
    const images = imagesOf[c]!;
    const imageFor = (f: (typeof planned.fronts)[number], name: string) => {
      const key = `${f.middle}:${f.columns.join()}`;
      if (!images.has(key)) {
        images.set(key, name);
        skyBands.lay(name, () => finalLap2Sky(p, c, front, f.columns, f.middle), PIXEL_ASPECT);
      }
      return images.get(key)!;
    };
    const imageOf = planned.fronts.map((f) => imageFor(f, `${COURSE_IDS[c]!}-sky-${f.section}`));
    // A section's second sky, at once where it comes in ([its skies](../../../docs/final-lap-2-road-data.md#its-skies)).
    const secondOf = planned.seconds.map((s) => imageFor(s.front, `${COURSE_IDS[c]!}-sky-${s.front.section}-end`));
    const at = (u: number) => station(u % LAP_UNITS);
    const lineSection = front.starts.filter((u) => u <= line).length - 1;
    const changes = planned.changes
      .map(({ section, from, to }) => ({
        image: imageOf[section]!,
        at: at(from),
        length: (at(to) - at(from) + length) % length,
      }))
      .concat(planned.seconds.map((s, k) => ({ image: secondOf[k]!, at: at(s.at), length: 0 })))
      .sort((a, b) => a.at - b.at)
      .filter((change, k, all) => change.image !== (k ? all[k - 1]!.image : imageOf[lineSection]));
    const joined = joinedChanges(
      [imageOf[lineSection]!, ...changes.map((change) => change.image)],
      changes.map(({ at, length }) => ({ at, length })),
    );
    const skies = [
      { s: 0, image: joined.colors[0]!, transition: 0 },
      ...joined.changes.map((change, k) => ({ s: change.at, image: joined.colors[k + 1]!, transition: change.length })),
    ].filter((knot, k, all) => k === 0 || knot.image !== all[k - 1]!.image);
    if (!open) fronts.push({ words: frontWords(front, motion, planned), changes: front.starts.length - 1 });
    const laid = layCourse({
      radii: VERTICAL_RADII['final-lap-2'],
      limit: GRADE_LIMIT,
      id: `${names[c]!.toLowerCase()}${open ? '-open' : ''}`,
      name,
      lap: { pieces, length },
      crossSection: { ...across, bands: byMaterial(across.bands) },
      surface: finalLap2Surface({
        ...pictureRows(p, c, tiles, palette),
        edges: Array.from({ length: LAP_UNITS / STEP_UNITS }, (_, s) => columns[(s * STEP_UNITS) / ROW_UNITS]!),
        centre: across.centre,
        metres,
        line,
        station,
        length,
      }),
      laps,
      // The cars by the master's rule, behind the line by the table's metres, beside P.
      grid: { rule: (k) => ({ ahead: -slot(k).behind * unit, right: slot(k).x * lateral }) },
      skies,
      beyond: groundColor(p, c),
      road,
      interval,
      startLine: [],
      // The skies' pixel 0, the line's heading, at the camera's centre at the course's start.
      skyYawOrigin: skyYawOrigin(0, bandTurn(BACK_WIDTH)),
      objects,
      lines: wallLines.map(({ id, knots }) => ({ id, knots })),
      walls: wallLines.map(({ id, from, to, free }) => ({ line: id, from, to, free })),
      limits,
      lane,
      leastLaneRadius: laneRadius(lane),
      ...(edges && { edges }),
    });
    outputs.course(id, laid.document);
    const path = new CoursePath(pieces);
    const tightest = Math.min(...path.elements.filter((e) => e.turn !== 0).map((e) => e.length / Math.abs(e.turn)));
    return {
      course: `courses/${id}.course.json`,
      name,
      intervals: tables[c]!.length,
      pieces: path.elements.length,
      length: round3(path.length),
      sections: laid.sections,
      valueCurvature: Number(scale.toPrecision(4)),
      tightestRadius: round1(tightest),
      lane: round3(lane),
      roadWidth: round3(across.width),
      pictureEdge: round3(across.edge),
      limits: limitsReport(stepLimits, limits, lateral, station, length, objects, across.edge),
      objects: scenery[c]!.length,
      // Where it crosses itself, its two passages' stations and heights before the vertical curves, metres.
      passagesCrossing: crossed.map((x) => ({ at: x.map(round1), heights: x.map((s) => round3(heightAt(s))) })),
      underpasses: placed.map(({ o, s, table, from, to }) => ({
        at: round3(s),
        // Its table's station, and how far it moved from it.
        table: round3(table),
        moved: round3(s - table),
        lateral: round3(o.x * lateral),
        // Where its walls hit, and its sound, metres.
        walls: [round3(from), round3(to)],
        sound: [-1, 1].map((side) => round3(s + station(o.step * STEP_UNITS + side * reachUnits.sound) - table)),
      })),
      gridFromLine: [laid.grid[0]!, laid.grid.at(-1)!].map((slot) => round3(length - slot.s)),
      heights: {
        ...heightsReport(laidProfile(laid.heights), length),
        ...curveReport(laid.heights),
        // The grades' factor: the lap's, its length by the clock over its length as laid.
        factor: round3(laidHeights.factor),
      },
      ...(edges && {
        narrowest: {
          width: round3(right - left[narrowest]!),
          at: round1(station(narrowest * ROW_UNITS)),
          lane: round3((right - left[narrowest]!) / 2),
          middleFromP: round3((left[narrowest]! + right) / 2),
        },
      }),
      // Its front by sections: its columns a turn and their scale, each section's indices and first column, its skies.
      front: {
        columnsATurn: planned.columnsATurn,
        scale: round3(bandScale(planned.columnsATurn * 8)),
        sections: planned.fronts.map((f) => ({
          section: f.section,
          from: round1(at(f.from)),
          indices: f.indices.map(round1),
          first: f.first,
          // Its indices whose word lies outside the course's lists or on their end, drawn as no column.
          none: f.columns.flatMap((at, k) => (at === null ? [f.first + k] : [])),
          image: imageOf[f.section],
        })),
        // Each section's second sky: where it comes in, its first index and its image.
        seconds: planned.seconds.map((s, k) => ({
          section: s.front.section,
          at: round1(at(s.at)),
          first: s.front.first,
          none: s.front.columns.flatMap((at, j) => (at === null ? [s.front.first + j] : [])),
          image: secondOf[k],
        })),
        skies: skies.map((k) => ({ at: round1(k.s), image: k.image, transition: round1(k.transition) })),
      },
      ...report,
    };
  });
  // The read account: a class 3 object is placed where its kind's picture shows.
  const account = finalLap2Account(p, {
    scenery: read,
    shows: (kind) => boardOf.has(kind),
    underpasses,
    underpassPlaced: underpassBoard !== undefined,
    fronts,
  });
  skyBands.write(outputs);
  return {
    outputs,
    report: {
      account,
      skyBands: skyBands.bands,
      skyBelow: skyBands.below,
      skyStacked: skyBands.stacked,
      names,
      unitMetres: Number(unit.toPrecision(6)),
      intervalMetres: round3(interval),
      laps,
      line,
      roadPixelMetres: Number(metres.toPrecision(5)),
      lateralMetres: Number(lateral.toPrecision(5)),
      // The underpass's picture and its walls' parts, metres.
      underpass: underpassBoard && {
        name: underpassBoard.name,
        width: round3(underpassBoard.width),
        colors: underpassBoard.distinct,
        replaced: round3(underpassBoard.replaced),
        reach: underpassBoard.reach.map(round3),
        opening: round3(opening),
        walls: walls.map((w) => ({ face: round3(w.face), outer: round3(w.outer), width: round3(w.width) })),
        // Its bank's band and window, pixels high, and its band's boards.
        bank: underpassBoard.bank,
        bands: underpassBoard.bands.map((b) => ({ name: b.name, width: round3(b.width) })),
      },
      boards: boards.map((b) => ({
        name: b.name,
        colored: round3(b.colored),
        width: round3(b.width),
        colors: b.distinct,
        replaced: round3(b.replaced),
      })),
      courses,
    },
  };
}

export const FINAL_LAP_2_CONVERSION: Conversion = (set) => {
  const { outputs, report } = finalLap2Courses(set);
  return { outputs, report: { conversion: FINAL_LAP_2_CONVERSION_VERSION, ...report } };
};
