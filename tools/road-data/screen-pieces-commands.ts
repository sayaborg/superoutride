/**
 * The grades' pieces solved from the ROM zips ([Original road data](../../docs/original-road-data.md#profile-from-the-originals-screen),
 * The pieces kept): `screen-pieces` solves every piece the originals' courses run and writes `screen-pieces.json`, or
 * with `--check` compares what it solves with the file and writes nothing. Solving them all takes over two hours.
 */
import { contractUnmet } from './shared/conversion-errors.js';
import { GRADE_PLACES, piecesCamera, STATION_PLACES } from './shared/screen-pieces.js';
import { heldKind, tableInputs } from './out-run-hardware/table-grades.js';
import { appendFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { requireInput } from '../authoring/authoring-error.js';
import { formatSavedJson } from '../../src/content/saved-json.js';
import { atomicWrite } from '../course/authoring-io.js';
import { positionMetres, type ProgramClock } from './out-run-hardware/clock.js';
import { assembleEnduroRacerPrograms, ENDURO_RACER_ROMS } from './enduro-racer/enduro-racer-rom.js';
import { positionMetres as enduroRacerPositionMetres, readStages } from './enduro-racer/enduro-racer-road.js';
import {
  CYCLE,
  readEnduroRacerScreen,
  ROW_PARTS as ENDURO_RACER_ROW_PARTS,
  type EnduroRacerScreen,
} from './enduro-racer/enduro-racer-screen.js';
import { assemblePrograms, type OutrunPrograms, OUTRUN_ROMS } from './outrun/outrun-rom.js';
import {
  lineDistances,
  readClock,
  readTopKmh,
  OUTRUN_HEIGHT_TABLES,
  outrunCourseTables,
} from './outrun/outrun-road.js';
import { readHeightTable, type HeightTable } from './out-run-hardware/road-tables.js';
import { command, readSource, zipOptions, type RoadDataCommands } from './road-data-commands.js';
import { cellPositionsOf, closedCellPositions, type PieceFrames } from './shared/screen-frames.js';
import { outrunFrames } from './out-run-hardware/screen-frames.js';
import { climbBeneath, climbsAlong, tableRuns, type Climb } from './out-run-hardware/hills.js';
import { enteredRoad, roadPoints, routeSpans } from './outrun/outrun-layout.js';
import { outrunRouteInputs } from './outrun/outrun-course.js';
import { OUTRUN_ROAD_SETS } from './outrun/outrun-constants.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { cameraDistance } from '../../src/view/camera.js';
import {
  enduroRacerCycleFrames,
  enduroRacerHillFrames,
  enduroRacerInputs,
} from './enduro-racer/enduro-racer-screen-frames.js';
import { heightsOf, screenMeasure } from './shared/screen-measure.js';
import {
  apart,
  flatnessOf,
  flattestRoad,
  flattestWithin,
  round,
  UnsettledSolve,
  type GradeRates,
  type RoundState,
  type StageTrace,
} from './shared/screen-solve.js';
import {
  assembleTurboOutrunPrograms,
  type TurboOutrunPrograms,
  TURBO_OUTRUN_ROMS,
} from './turbo-outrun/turbo-outrun-rom.js';
import {
  readConstants,
  lineDistances as turboLineDistances,
  readClock as readTurboClock,
  TURBO_OUTRUN_HEIGHT_TABLES,
  turboOutrunCourseTables,
} from './turbo-outrun/turbo-outrun-road.js';
import { LOOK_PLACES, PVI_ROWS, SAME_GRADE, SAME_HEIGHT, VERTICAL_RADII } from './shared/shared-constants.js';
import { assembleFinalLap2, FINAL_LAP_2_ROMS } from './final-lap-2/final-lap-2-rom.js';
import { intervalMetres, LAP_UNITS, readNames, readSlopeTables } from './final-lap-2/final-lap-2-road.js';
import {
  finalLap2Inputs,
  finalLap2LapFrames,
  readProjection,
  ROW_PARTS as FINAL_LAP_2_ROW_PARTS,
} from './final-lap-2/final-lap-2-screen-frames.js';
import { assembleCiscoHeatMain, assembleCiscoHeatRoadCpu, CISCO_HEAT_ROMS } from './cisco-heat/cisco-heat-rom.js';
import { positionMetres as ciscoHeatPositionMetres } from './cisco-heat/cisco-heat-road.js';
import {
  ciscoHeatInputs,
  ciscoHeatRoadFrames,
  ciscoHeatStageRoads,
  readCiscoHeatScreen,
} from './cisco-heat/cisco-heat-screen-frames.js';

const FILE = 'tools/road-data/shared/screen-pieces.json';
/** The file's places besides its stations' and grades' (`STATION_PLACES`, `GRADE_PLACES`): heights to the millimetre,
 * steepest to 0.01 %. */
const RISE_PLACES = 3;
const STEEPEST_PLACES = 2;
/**
 * The sensitivity search's shift of the original's rows, rows: far below their sixteenths, far above the solve's
 * rounding. A piece whose heights then move by more than `MOVES` metres is reported.
 */
const SHIFT = 1e-9;
const MOVES = 1e-3;

/**
 * A piece as the file writes it: its stretch, whether it is a lap (`closed`), its grades on its cells' borders, its look
 * and the best look (L*; none where it was solved by the rule before, CISCO HEAT's), the level road's look, its rise and
 * steepest grade, %.
 */
export interface WrittenPiece {
  readonly stretch: number | null;
  readonly closed?: boolean;
  readonly grades: readonly number[];
  readonly look: number | null;
  readonly best: number | null;
  readonly levelLook: number | null;
  readonly rise: number;
  readonly steepest: number;
  /** The long climbs it lies on, one a place it runs, each a grade at each of its borders (`PieceFrames`). */
  readonly beneath?: readonly (readonly number[])[];
}

/**
 * How a piece is solved: the rows its look is held within of L* (`width`), its bends' rates (none for ENDURO RACER), and
 * whether from two starts.
 */
export interface SolveRule {
  readonly width: number;
  readonly rates?: GradeRates;
  readonly twoStarts: boolean;
}

/**
 * An original's rule: its look held within `width` rows of L*, its original's row step (OUTRUN's and TURBO OUTRUN's
 * `rowWords`, ENDURO RACER's and FINAL LAP 2's `ROW_PARTS`; CISCO HEAT's half a row, `PVI_ROWS`); its least vertical radii's grade rates (`VERTICAL_RADII`), over a crest falling and through a
 * dip rising, none where it has none; from two starts where `twoStarts`.
 */
export function ruleOf(original: keyof typeof VERTICAL_RADII, width: number, twoStarts: boolean): SolveRule {
  const radii = VERTICAL_RADII[original];
  return radii ? { width, rates: { fall: 1 / radii.crest, rise: 1 / radii.dip }, twoStarts } : { width, twoStarts };
}

/**
 * A piece solved from its frames by the flattest road's rule (`flattestRoad`) and written: level where its original's
 * screen shows no hill; each start's best look (`looks`). From two starts (level and the best look's road) the two
 * flattest roads must be one, or the solve stops naming `name`; how far apart they lie (`starts`: the most their grades
 * and their heights along the stretch differ, metres).
 */
export function solveWritten(
  frames: PieceFrames,
  rule: SolveRule,
  name: string,
  trace?: (stage: string) => StageTrace,
): {
  readonly piece: WrittenPiece;
  readonly looks?: Readonly<Record<string, number>>;
  readonly starts?: { readonly grade: number; readonly height: number };
} {
  const measure = screenMeasure(frames.frames, frames.camera, frames.cell);
  if (measure.hillFrames === 0)
    return { piece: { stretch: null, grades: [], look: null, best: null, levelLook: null, rise: 0, steepest: 0 } };
  const level = new Float64Array(measure.edges + 1);
  const levelLook = round(measure.look(level), LOOK_PLACES);
  // A stage that does not settle leaves the piece not solved, naming it and what the stage left.
  const settling = <T>(stage: string, solve: () => T): T => {
    try {
      return solve();
    } catch (error) {
      if (error instanceof UnsettledSolve) throw contractUnmet(`${name}'s ${stage} is not solved: ${error.message}`);
      throw error;
    }
  };
  const solved = settling('rule', () => flattestRoad(measure, frames, rule.width, rule.rates, trace));
  const { best, road, grades: g, looks } = solved;
  const { a, b, cell } = frames;
  const stretch = g.slice(a, b + 1);
  let starts: { grade: number; height: number } | undefined;
  if (rule.twoStarts) {
    const other = settling('flattest road from its best look', () =>
      flattestWithin(measure, frames, best, rule.width, road, rule.rates, trace?.('first')),
    ).slice(a, b + 1);
    const { grade, height } = apart(stretch, other, cell);
    if (grade > SAME_GRADE || height > SAME_HEIGHT)
      throw contractUnmet(
        `${name}'s flattest roads from level and from its best look differ by ${grade} in grade and ${height} m ` +
          `(their ∫ g² ${flatnessOf(stretch, cell).q} and ${flatnessOf(other, cell).q} m)`,
      );
    starts = { grade, height };
  }
  const h = heightsOf(stretch, cell);
  const piece: WrittenPiece = {
    stretch: round((b - a) * cell, STATION_PLACES),
    ...(frames.closed ? { closed: true } : {}),
    grades: Array.from(stretch, (v) => round(v, GRADE_PLACES)),
    look: round(measure.look(g), LOOK_PLACES),
    best,
    levelLook,
    rise: round(h[h.length - 1]!, RISE_PLACES),
    steepest: round(100 * Math.max(...stretch.map(Math.abs)), STEEPEST_PLACES),
    ...(frames.beneath ? { beneath: frames.beneath.map((c) => c.map((v) => round(v, GRADE_PLACES))) } : {}),
  };
  return { piece, looks, ...(starts ? { starts } : {}) };
}

/**
 * A piece's traces in `dir` (`--trace`): each stage's lines, with the time, in its `trace.log`, and its state at its
 * last round's end in `<stage>.json`, kept for what the piece is solved from and by (`key`); a state of anything else is
 * not taken.
 */
function fileTraces(dir: string, key: string) {
  mkdirSync(dir, { recursive: true });
  return (stage: string): StageTrace => {
    const file = `${dir}/${stage}.json`;
    return {
      line: (entry) => appendFileSync(`${dir}/trace.log`, `${JSON.stringify({ stage, at: Date.now(), ...entry })}\n`),
      load: () => {
        try {
          const kept = JSON.parse(readFileSync(file, 'utf8')) as { key: string; state: RoundState };
          return kept.key === key ? kept.state : undefined;
        } catch {
          return undefined;
        }
      },
      save: (state) => {
        writeFileSync(`${file}.next`, JSON.stringify({ key, state }));
        renameSync(`${file}.next`, file);
      },
    };
  };
}

/** `frames` with the original's rows each moved by `rows`. */
const shifted = (frames: PieceFrames, rows: number): PieceFrames => ({
  ...frames,
  frames: { ...frames.frames, rows: frames.frames.rows.map((r) => r.map((x) => x + rows)) },
});

/** Whether a piece solved again from its rows shifted either way by `SHIFT` moves: the most its heights move. */
function sensitivity(frames: PieceFrames, piece: WrittenPiece, rule: SolveRule, name: string) {
  let metres = 0;
  for (const rows of [SHIFT, -SHIFT])
    metres = Math.max(metres, heightDifference(solveWritten(shifted(frames, rows), rule, name).piece, piece));
  return { moved: metres > MOVES, metres: round(metres, 4) };
}

/** How far a piece's heights lie from the one kept, metres: everywhere where none is kept or it is of other cells. */
const differenceFrom = (piece: WrittenPiece, old: WrittenPiece | undefined) => {
  const metres = old ? heightDifference(piece, old) : Infinity;
  return Number.isFinite(metres) ? round(metres, 4) : Infinity;
};

/** Where two pieces' heights along their stretches differ most, metres; pieces of other cells (or none), everywhere. */
function heightDifference(a: WrittenPiece, b: WrittenPiece): number {
  if (!a.grades || !b.grades || a.grades.length !== b.grades.length || a.stretch !== b.stretch) return Infinity;
  if (!a.stretch) return 0;
  const cell = a.stretch / (a.grades.length - 1);
  const [h, k] = [heightsOf(Float64Array.from(a.grades), cell), heightsOf(Float64Array.from(b.grades), cell)];
  return Math.max(...h.map((v, j) => Math.abs(v - k[j]!)));
}

/** A table to solve: its number, the speed it holds at (held tables), and the program and clock it runs by. */
interface OutrunTask {
  readonly table: number;
  readonly kmh?: number;
  /** The tables of the program it runs by, and that program's clock. */
  readonly tables: (n: number) => HeightTable;
  readonly clock: ProgramClock;
  /** The program's lines' distances ahead of the car, positions (`lineDistances`). */
  readonly distances: Float64Array;
  readonly runAt: number;
  /** The original whose program it runs by. */
  readonly original: 'outrun' | 'turbo-outrun';
  /** Where it runs on its original's roads, road positions, with the climbs each road lies on (`outrunPlaces`). */
  readonly places: readonly Place[];
}

/** Where a table runs on a road: its run's start, road positions, and the road's climbs (`climbsAlong`). */
interface Place {
  readonly start: number;
  readonly climbs: readonly Climb[];
}

/**
 * Where each of OUTRUN's tables runs on its roads (`OUTRUN_ROAD_SETS`), by its task's key, each road entered and its
 * tables run as its course lays them (`enteredRoad`, `roadPoints`, `tableRuns`), with the climbs its kind 4 tables make
 * at the top speed (`climbsAlong`). TURBO OUTRUN's legs run no kind 4 table.
 */
function outrunPlaces(outrun: OutrunPrograms, tables: (n: number) => HeightTable, kmh: number) {
  const inputs = outrunRouteInputs(outrun);
  const { clock } = inputs;
  const places = new Map<string, Place[]>();
  for (const route of OUTRUN_ROAD_SETS.flatMap((set) => set.routes)) {
    const { road } = enteredRoad(routeSpans(route, inputs), cameraDistance(CAMERA_DEFINITION));
    const { points, resets, end } = roadPoints(road);
    const named = new Map(points.filter((p) => p.kind === 0).map((p) => [p.value, tables(p.value)]));
    named.set(0, tables(0));
    const climbs = climbsAlong(points, resets, end, named, clock, kmh);
    for (const run of tableRuns(points, named, () => kmh, clock)) {
      const key = heldKind(run.table.kind) ? `${run.number}@${kmh}` : `${run.number}`;
      places.set(key, [...(places.get(key) ?? []), { start: run.start, climbs }]);
    }
  }
  return places;
}

/**
 * The climbs a piece lies on (`PieceFrames`' `beneath`): at each of its `places` its stretch's grade beneath each own
 * border, its stretch from the camera's place when the table starts; the places' distinct ones, none where all are
 * level.
 */
function beneathOf(places: readonly Place[], frames: PieceFrames, clock: ProgramClock) {
  const metres = positionMetres(clock);
  const borders = frames.b - frames.a + 1;
  const all = places.map((p) =>
    climbBeneath(
      p.climbs,
      p.start - cameraDistance(CAMERA_DEFINITION) / metres,
      (borders - 1) * frames.cellPositions,
      borders,
    )!,
  );
  const distinct = all.filter((c, k) => all.findIndex((d) => JSON.stringify(d) === JSON.stringify(c)) === k);
  return distinct.some((c) => c.some((g) => g !== 0)) ? distinct : undefined;
}

/**
 * The tables the courses run (`outrunCourseTables`, `turboOutrunCourseTables`) to solve, every kind alike. A held table (kinds 1 to 3) is solved
 * at its original's top speed, the others once.
 */
function outrunTasks(outrun: OutrunPrograms, turbo: TurboOutrunPrograms): OutrunTask[] {
  const [outrunNamed, turboNamed] = [outrunCourseTables(outrun), turboOutrunCourseTables(turbo)];
  const outrunClock = readClock(outrun),
    turboClock = readTurboClock(turbo);
  const outrunDistances = lineDistances(outrun, outrunClock),
    turboDistances = turboLineDistances(turbo, turboClock);
  const outrunKmh = readTopKmh(outrun),
    turboKmh = readConstants(turbo.main).topSpeed;
  const tasks = new Map<string, OutrunTask>();
  const outrunTables = (n: number) => readHeightTable(outrun.sub, n, OUTRUN_HEIGHT_TABLES);
  const turboTables = (n: number) => readHeightTable(turbo.sub, n, TURBO_OUTRUN_HEIGHT_TABLES);
  const places = outrunPlaces(outrun, outrunTables, outrunKmh);
  const add = (
    table: number,
    tables: (n: number) => HeightTable,
    clock: ProgramClock,
    distances: Float64Array,
    top: number,
    original: OutrunTask['original'],
  ) => {
    const { kind } = tables(table);
    // Kinds 1 to 3 hold, counted at the speed.
    const held = heldKind(kind);
    const key = held ? `${table}@${top}` : `${table}`;
    if (!tasks.has(key))
      tasks.set(key, {
        table,
        ...(held ? { kmh: top } : {}),
        tables,
        clock,
        distances,
        runAt: top,
        original,
        places: original === 'outrun' ? (places.get(key) ?? []) : [],
      });
  };
  for (const n of outrunNamed) add(n, outrunTables, outrunClock, outrunDistances, outrunKmh, 'outrun');
  for (const n of turboNamed) add(n, turboTables, turboClock, turboDistances, turboKmh, 'turbo-outrun');
  return [...tasks.values()].sort((x, y) => x.table - y.table || (x.kmh ?? 0) - (y.kmh ?? 0));
}

/** A piece as the file keeps it: its name, what it was solved from and, whole cycles, how many (`OriginalPieces`). */
type KeptPiece = { readonly piece: string; readonly inputs: string; readonly cycles?: number } & WrittenPiece;

/** The pieces' file: each original's, OUTRUN's (and TURBO OUTRUN's) and ENDURO RACER's. */
interface PiecesFile {
  readonly about: string;
  /** This game's camera's values the pieces were solved for (`piecesCamera`). */
  readonly camera: ReturnType<typeof piecesCamera>;
  readonly originals: readonly {
    readonly original: string;
    readonly about: string;
    readonly positionMetres: number;
    readonly cellPositions: number;
    readonly pieces: readonly KeptPiece[];
  }[];
}

const ABOUT =
  "The pieces of the grades' rule (Original road data, Profile from the original's screen), solved from the ROM zips by " +
  "`npm run road-data -- screen-pieces`. Each piece is its grades on its cells' borders over its stretch, evenly " +
  "apart from the stretch's start, linear along each cell; the grade is 0 at both ends but on a lap (`closed`), whose " +
  "grades at its start and end are one. Looks are rows of the original's 224, both ways, over the hill frames: its own, " +
  "the best of the roads allowed (best; none on a piece solved by the rule before, CISCO HEAT's) and the level road's " +
  '(levelLook).';
const OUTRUN_ABOUT =
  "OUTRUN's and TURBO OUTRUN's height tables (TURBO OUTRUN's are OUTRUN's 225), each run alone on a level road; a held " +
  "table (kinds 1 and 3) at a speed, km/h. A stretch starts at the camera's station when the car is where the table " +
  'starts (6 m before it). Table 0 shows no hill.';
const FINAL_LAP_2_ABOUT =
  "FINAL LAP 2's laps, each by its course's name: its screen round its second lap of three alike, read through its " +
  "level camera at this game's focal length. A stretch starts at the camera's station when the car is at its table's " +
  'start; its grade free there and the same at its end, a lap later.';
const CISCO_HEAT_ABOUT =
  "CISCO HEAT's stages' roads in parts, each by its stage, road and part: its road CPU's rows over the part, read " +
  "through its camera tilting with the road at this game's focal length. A road is cut at both ends of each run of at " +
  "least 200 m of the car whose screen shows no hill; a stretch starts at the camera's station when the car is at its " +
  "part's start, the grade 0 there and at its end. Its pieces are the rule's before Stage SR, the fewest vertical " +
  'curves within half a row of the best look, kept until Stage CR reads its screen again.';
const ENDURO_RACER_ABOUT =
  "ENDURO RACER's normal path's cycle (256 positions from P & 0xFF = 0) and each hill's stretch of whole cycles (from " +
  "the cycle start at or before the hill's start; its length in cycles), read through its level camera at this game's " +
  "focal length. A stretch starts at the camera's station when the road position is the stretch's first.";

/**
 * Which pieces: every one, or those `--table` (with `--kmh` for a held one), `--cycle`, `--hill`, `--laps` (FINAL LAP 2's
 * four), `--course`, `--stage` (CISCO HEAT's two roads of each stage it lists, by their numbers) and `--piece` (one by
 * its name) name. CISCO HEAT's are solved only where `--stage` or `--piece` names them: kept until Stage CR reads its
 * screen again.
 */
function chosen(options: ReadonlyMap<string, string>) {
  const table = options.get('--table'),
    hill = options.get('--hill'),
    course = options.get('--course'),
    stage = options.get('--stage'),
    piece = options.get('--piece');
  const some =
    table !== undefined ||
    hill !== undefined ||
    course !== undefined ||
    stage !== undefined ||
    piece !== undefined ||
    options.has('--cycle') ||
    options.has('--laps');
  const named = (name: string) => !some || piece === name;
  return {
    table: (n: number, name: string, kmh?: number) =>
      named(name) ||
      (table !== undefined && Number(table) === n && (kmh === undefined || options.get('--kmh') === String(kmh))),
    cycle: named('cycle') || options.has('--cycle'),
    hill: (k: number, name: string) => named(name) || (hill !== undefined && Number(hill) === k),
    course: (name: string) => named(name) || options.has('--laps') || course === name,
    stage: (n: number, name: string) =>
      piece === name || (stage !== undefined && stage.split(',').map(Number).includes(n)),
  };
}

/** A piece of the file's, by its name: solved where chosen, kept otherwise, when it is taken. */
interface NextPiece {
  readonly piece: string;
  readonly take: () => KeptPiece;
}

export const SCREEN_PIECES_COMMANDS: RoadDataCommands = Object.freeze({
  'screen-pieces': command(
    {
      '--check': 'flag',
      '--table': 'value',
      '--kmh': 'value',
      '--cycle': 'flag',
      '--hill': 'value',
      '--laps': 'flag',
      '--course': 'value',
      '--stage': 'value',
      '--piece': 'value',
      '--sensitivity': 'flag',
      '--starts': 'flag',
      '--trace': 'value',
      ...zipOptions(OUTRUN_ROMS, TURBO_OUTRUN_ROMS, ENDURO_RACER_ROMS, FINAL_LAP_2_ROMS, CISCO_HEAT_ROMS),
    },
    async function* (options) {
      const check = options.has('--check');
      const which = chosen(options);
      const outrun = assemblePrograms((await readSource(OUTRUN_ROMS, options)).set);
      const turbo = assembleTurboOutrunPrograms((await readSource(TURBO_OUTRUN_ROMS, options)).set);
      const er = assembleEnduroRacerPrograms((await readSource(ENDURO_RACER_ROMS, options)).set);
      const screen: EnduroRacerScreen = readEnduroRacerScreen(er);
      const fl2 = assembleFinalLap2((await readSource(FINAL_LAP_2_ROMS, options)).set);
      const cisco = (await readSource(CISCO_HEAT_ROMS, options)).set;
      const kept = JSON.parse(await readFile(FILE, 'utf8')) as PiecesFile;
      const solved: string[] = [];
      const seconds: Record<string, number> = {};
      const cells: Record<string, number> = {};
      // How far apart each piece's two starts' roads lie, where solved from two.
      const startsApart: Record<string, { grade: number; height: number }> = {};
      // Each piece's best look from each start.
      const looksOf: Record<string, Readonly<Record<string, number>>> = {};
      const differ: { piece: string; metres: number }[] = [];
      const moved: { piece: string; metres: number }[] = [];
      const search = options.has('--sensitivity');
      // A piece solved from its frames, compared with the one kept, and with `--sensitivity` solved again from them shifted.
      const kepts = new Map(kept.originals.flatMap((o) => o.pieces.map((p) => [`${o.original}/${p.piece}`, p])));
      const keptPiece = (original: string, name: string) => {
        const old = kepts.get(`${original}/${name}`);
        requireInput(old, `/${FILE}`, `${name} has no piece kept`);
        return old;
      };
      // Each original's rule (`ruleOf`): with `--starts` every chosen piece solved from two starts.
      const starts = options.has('--starts');
      // With `--trace`, each piece solved leaves its traces in the directory, under its original's and its own name.
      const traceDirectory = options.get('--trace');
      const take = (
        original: string,
        head: Omit<KeptPiece, keyof WrittenPiece>,
        frames: PieceFrames,
        old: KeptPiece | undefined,
        rule: SolveRule,
      ) => {
        const name = head.piece;
        const began = performance.now();
        const traces = traceDirectory
          ? fileTraces(`${traceDirectory}/${original}/${name}`, JSON.stringify({ inputs: head.inputs, rule }))
          : undefined;
        const solvedPiece = solveWritten(frames, rule, name, traces);
        const piece: KeptPiece = { ...head, ...solvedPiece.piece };
        seconds[name] = round((performance.now() - began) / 1000, 1);
        if (solvedPiece.starts) startsApart[name] = solvedPiece.starts;
        if (solvedPiece.looks) looksOf[name] = solvedPiece.looks;
        cells[name] = frames.b - frames.a;
        solved.push(name);
        if (JSON.stringify(piece) !== JSON.stringify(old))
          differ.push({ piece: name, metres: differenceFrom(piece, old) });
        if (search) {
          const { moved: moves, metres } = sensitivity(frames, piece, rule, name);
          if (moves) moved.push({ piece: name, metres });
        }
        return piece;
      };
      const outrunPieces = outrunTasks(outrun, turbo).map((t): NextPiece => {
        const name = `table ${t.table}${t.kmh !== undefined ? ` at ${t.kmh} km/h` : ''}`;
        return {
          piece: name,
          take: () => {
            if (!which.table(t.table, name, t.kmh)) return keptPiece('outrun', name);
            const inputs = tableInputs(t.tables(t.table), t.clock, t.distances, t.kmh);
            const read = outrunFrames(t.tables, t.table, t.runAt, t.clock, t.distances);
            const beneath = beneathOf(t.places, read, t.clock);
            const frames = beneath ? { ...read, beneath } : read;
            return take(
              'outrun',
              { piece: name, inputs },
              frames,
              kepts.get(`outrun/${name}`),
              ruleOf(t.original, 1 / t.clock.heights.rowWords, starts),
            );
          },
        };
      });
      const metres = enduroRacerPositionMetres(er);
      const inputs = enduroRacerInputs(screen, metres);
      const cycle: NextPiece = {
        piece: 'cycle',
        take: () =>
          which.cycle
            ? take(
                'enduro-racer',
                { piece: 'cycle', inputs, cycles: 1 },
                enduroRacerCycleFrames(screen, metres),
                kepts.get('enduro-racer/cycle'),
                ruleOf('enduro-racer', 1 / ENDURO_RACER_ROW_PARTS, starts),
              )
            : keptPiece('enduro-racer', 'cycle'),
      };
      const hills = screen.hills.map((_, i): NextPiece => {
        const name = `hill ${i + 1}`;
        return {
          piece: name,
          take: () => {
            if (!which.hill(i + 1, name)) return keptPiece('enduro-racer', name);
            const frames = enduroRacerHillFrames(screen, i + 1, metres, readStages(er).positions);
            const cycles = ((frames.b - frames.a) * frames.cellPositions) / CYCLE;
            return take(
              'enduro-racer',
              { piece: name, inputs, cycles },
              frames,
              kepts.get(`enduro-racer/${name}`),
              ruleOf('enduro-racer', 1 / ENDURO_RACER_ROW_PARTS, starts),
            );
          },
        };
      });
      const projection = readProjection(fl2);
      const fl2Metres = intervalMetres(fl2).unit;
      const slopes = readSlopeTables(fl2);
      const laps = readNames(fl2).map((name, c): NextPiece => ({
        piece: name,
        take: () => {
          if (!which.course(name)) return keptPiece('final-lap-2', name);
          const lap = finalLap2LapFrames(projection, slopes[c]!, fl2Metres);
          const head = { piece: name, inputs: finalLap2Inputs(projection, slopes[c]!, fl2Metres), cycles: 1 };
          return take(
            'final-lap-2',
            head,
            lap,
            kepts.get(`final-lap-2/${name}`),
            ruleOf('final-lap-2', 1 / FINAL_LAP_2_ROW_PARTS, starts),
          );
        },
      }));
      const ciscoMain = assembleCiscoHeatMain(cisco);
      const ciscoCpus = [assembleCiscoHeatRoadCpu(cisco, 0), assembleCiscoHeatRoadCpu(cisco, 1)] as const;
      const ciscoScreen = readCiscoHeatScreen(ciscoCpus[0]);
      const ciscoMetres = ciscoHeatPositionMetres(ciscoMain);
      // A stage's two roads read alike where their 3D roads are one (STAGES 1 to 3): solved once, the other taking it
      // whether chosen or not.
      const solvedFrom = new Map<string, KeptPiece>();
      const stageRoads = ciscoHeatStageRoads(ciscoMain, ciscoCpus, ciscoMetres).map((r): NextPiece => ({
        piece: r.piece,
        take: () => {
          const head = {
            piece: r.piece,
            inputs: ciscoHeatInputs(ciscoScreen, r.arcs, r.from, r.to, ciscoMetres),
          };
          const same = solvedFrom.get(head.inputs);
          if (same) {
            const piece = { ...same, piece: r.piece };
            const old = kepts.get(`cisco-heat/${r.piece}`);
            if (JSON.stringify(piece) !== JSON.stringify(old))
              differ.push({ piece: r.piece, metres: differenceFrom(piece, old) });
            return piece;
          }
          if (!which.stage(r.stage + 1, r.piece)) return keptPiece('cisco-heat', r.piece);
          const frames = ciscoHeatRoadFrames(ciscoScreen, r.arcs, r.from, r.to, ciscoMetres);
          const piece = take(
            'cisco-heat',
            head,
            frames,
            kepts.get(`cisco-heat/${r.piece}`),
            ruleOf('cisco-heat', PVI_ROWS, starts),
          );
          solvedFrom.set(head.inputs, piece);
          return piece;
        },
      }));
      const outrunClock = readClock(outrun);
      const originals = [
        {
          original: 'outrun',
          about: OUTRUN_ABOUT,
          positionMetres: positionMetres(outrunClock),
          cellPositions: cellPositionsOf(positionMetres(outrunClock)),
          pieces: outrunPieces,
        },
        {
          original: 'enduro-racer',
          about: ENDURO_RACER_ABOUT,
          positionMetres: metres,
          cellPositions: cellPositionsOf(metres),
          pieces: [cycle, ...hills],
        },
        {
          original: 'final-lap-2',
          about: FINAL_LAP_2_ABOUT,
          positionMetres: fl2Metres,
          cellPositions: closedCellPositions(fl2Metres, LAP_UNITS),
          pieces: laps,
        },
        {
          original: 'cisco-heat',
          about: CISCO_HEAT_ABOUT,
          positionMetres: ciscoMetres,
          cellPositions: cellPositionsOf(ciscoMetres),
          pieces: stageRoads,
        },
      ];
      // The file as its pieces stand: each one taken so far, the others as kept, those with none kept and an original
      // with none left out.
      const taken = new Map<string, KeptPiece>();
      const fileNow = (): PiecesFile => ({
        about: ABOUT,
        camera: piecesCamera(),
        originals: originals
          .map(({ pieces, ...o }) => ({
            ...o,
            pieces: pieces.flatMap((p) => {
              const key = `${o.original}/${p.piece}`;
              return taken.get(key) ?? kepts.get(key) ?? [];
            }),
          }))
          .filter((o) => o.pieces.length > 0),
      });
      for (const { original, pieces } of originals)
        for (const next of pieces) {
          const count = solved.length;
          taken.set(`${original}/${next.piece}`, next.take());
          if (solved.length === count) continue;
          // Written as each piece is solved, so that a solve stopped keeps the pieces it has solved.
          if (!check) await atomicWrite(FILE, formatSavedJson(fileNow()));
          yield {
            piece: next.piece,
            cells: cells[next.piece],
            seconds: seconds[next.piece],
            ...(looksOf[next.piece] ? { looks: looksOf[next.piece] } : {}),
            ...(startsApart[next.piece] ? { starts: startsApart[next.piece] } : {}),
          };
        }
      if (check)
        requireInput(
          differ.length === 0,
          `/${FILE}`,
          `${differ.map((d) => `${d.piece} (${d.metres} m)`).join(', ')} differ from the pieces kept` +
            (search ? `; ${moved.map((d) => `${d.piece} (${d.metres} m)`).join(', ') || 'none'} move` : ''),
        );
      else await atomicWrite(FILE, formatSavedJson(fileNow()));
      yield { ok: true, checked: check, solved: solved.length, seconds, cells, differ, ...(search ? { moved } : {}) };
    },
    [OUTRUN_ROMS, TURBO_OUTRUN_ROMS, ENDURO_RACER_ROMS, FINAL_LAP_2_ROMS, CISCO_HEAT_ROMS],
  ),
});
