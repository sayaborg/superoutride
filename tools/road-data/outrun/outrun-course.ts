/** OUTRUN's conversion ([OUTRUN road data](../../../docs/outrun-road-data.md)). */
import { CAMERA_DEFINITION } from '../../../src/view/camera-definition.js';
import { boardName, boardNames, boardShapes, liftedUse, sceneryBoards, type BoardUse } from './outrun-boards.js';
import { outrunJoining } from './outrun-joined.js';
import { positionMetres } from '../out-run-hardware/clock.js';
import { sceneryRoutine, startObjects } from './outrun-sprites.js';
import { cameraDistance } from '../../../src/view/camera.js';
import { OUTRUN_NAMES, OUTRUN_ROAD_SETS } from './outrun-constants.js';
import { outrunRoad, routeName, routeSpans } from './outrun-layout.js';
import { CENTRE_INSIDE, checkRoadRom, readStartWidth } from './outrun-cross-section.js';
import { instruction, word } from '../cpu/program-words.js';
import { micrometre } from '../shared/section-writing.js';
import { roadObjects, type EntryRead, type ObjectPlacement, type ReadOutcome } from './outrun-scenery.js';
import { outrunAccount } from './outrun-account.js';
import { stageSky } from './outrun-backgrounds.js';
import { SKY_HORIZON, SkyBandsReport } from '../shared/sky-baking.js';
import { lineAhead } from '../out-run-hardware/object-approach.js';
import { figureUse, goalFigurePlacements, goalFigures, readGoalStop } from './outrun-goal-figures.js';
import {
  readStages,
  readForkStretch,
  readGoalStretches,
  readSceneryType,
  goalNumber,
  lineDistances,
  farColors,
  readClock,
  readStage,
  readStageChangeFrames,
  readTopKmh,
  stageLength,
  type Stage,
  OUTRUN_HEIGHT_TABLES,
} from './outrun-road.js';
import { readHeightTable } from '../out-run-hardware/road-tables.js';
import { fidelityReport, gradeReport, round1, OriginalOutputs, type Conversion } from '../shared/conversion.js';
import type { OutrunPrograms } from './outrun-rom.js';
import { assemblePrograms, assembleTiles, assembleSprites } from './outrun-rom.js';
import { PIXEL_ASPECT } from '../sega-16/display.js';
import { UNIT_METRES } from '../out-run-hardware/constants.js';

/** The conversion's version, recorded in the specification beside the courses it wrote. */
export const CONVERSION_VERSION = 89;

/** outrun's conversion: its courses, pictures and skies raised from the ROMs, and its report. */
export const OUTRUN_CONVERSION: Conversion = (set) => {
  // OUTRUN's roads from the ROMs, the boards of every sprite its stages, fork and goal stretches and start show, and
  // each stage's sky as published, written to content, or with `--check` compared with the ones there.
  const outputs = new OriginalOutputs();
  const programs = assemblePrograms(set);
  const tiles = assembleTiles(set);
  // The roads' lines and edges as this conversion draws them are the road ROM's.
  checkRoadRom(set);
  const inputs = outrunRouteInputs(programs);
  const { rows, stages, fork, goals, clock } = inputs;
  const names = new Set(
    [...stages.values(), fork, ...goals.stretches].flatMap((s) =>
      s.widthsHeights.filter((p) => p.kind === 0).map((p) => p.value),
    ),
  );
  const tables = new Map([...names].map((n) => [n, readHeightTable(programs.sub, n, OUTRUN_HEIGHT_TABLES)]));
  const nameOf = (stage: Stage) => OUTRUN_NAMES.get(stage.number)!;
  const kmh = readTopKmh(programs);
  const distances = lineDistances(programs, clock);
  const ahead = (line: number) => lineAhead(distances, line);
  // What lies on the ground, its materials beneath it, and each board's width and reach across.
  const { uses } = outrunSceneryUses(programs);
  const words = assembleSprites(set);
  const { colored, extents, lower } = boardShapes(programs.main, words, uses);
  const boardImage = boardNames(programs.main, uses);
  // A board's width and reach by its sprite's name alone, however it is drawn.
  const byName = <T>(shapes: ReadonlyMap<string, T>) =>
    new Map(
      uses.map((u) => [boardName(programs.main, u), shapes.get(boardImage(boardName(programs.main, u), u.shadows))!]),
    );
  const [rawColored, rawExtents, rawLower] = [byName(colored), byName(extents), byName(lower)];
  // Things of several pieces, joined road by road; the pictures their pieces would have drawn as they remain.
  const joining = outrunJoining(programs.main, words, positionMetres(clock), (o) => rawColored.get(o.image)!);
  const joinedKey = (u: BoardUse) => `${boardName(programs.main, u)} ${u.shadows}`;
  const [joinedUses, placedUses] = [new Set<string>(), new Set<string>()];
  let finalName: ((name: string, shaded: boolean) => string) | undefined;
  const starts = startObjects(programs.main);
  const goalStop = readGoalStop(programs.main);
  // What every road's run read, for the read account.
  const [entries, startReads, goalsRaised] = [[] as EntryRead[], [] as ReadOutcome[][], new Set<number>()];
  // Every set's roads, OUTRUN's own first, each named among its set.
  const routes = OUTRUN_ROAD_SETS.flatMap(({ title, routes: set }) =>
    set.map((route) => ({ ...route, name: routeName(route, set, title) })),
  );
  const prepared = routes.map((route) =>
    outrunRoad(routeSpans(route, inputs), {
      id: route.id,
      name: route.name,
      tables,
      distances,
      farColors: farColors(programs, clock),
      kmh,
      changeFrames: readStageChangeFrames(programs, clock),
      cameraDistance: cameraDistance(CAMERA_DEFINITION),
      stageName: nameOf,
      sky: (stage) => ({ image: skyName(stage.number), horizonY: SKY_HORIZON }),
      extents: { get: (name: string) => joining.extents.get(name) ?? rawExtents.get(name) },
      colored: rawColored,
      // A joined thing's picture as named, a board's as the uses that remain name it.
      pictureName: (o) => (joining.extents.has(o.image) ? o.image : finalName!(o.image, o.shades)),
      objects: (points, road) => {
        const run = roadObjects(programs.main, points, { ...road, ahead, starts, clock });
        const { placements, checkpoints, dropped, ended, start } = run;
        entries.push(...run.entries);
        startReads.push(run.startReads);
        for (const goal of road.goals) goalsRaised.add(goal.number);
        // The figures after each goal, standing before where the camera stops.
        const figures = goalFigurePlacements(programs.main, road.goals, { ...road, ahead });
        // No car passes where the original stops it after a goal: what stands beyond has no body, as the figures.
        const beyond = (o: ObjectPlacement) => road.goals.some(({ position }) => o.position > position + goalStop);
        const unreached = placements.filter((o) => o.hit !== null && beyond(o)).length;
        const reached = placements.map((o) => (o.hit !== null && beyond(o) ? { ...o, hit: null } : o));
        return {
          placements: [...reached, ...figures],
          // The checkpoint banner's left half (drawing 6) passing the car: the original's time extension.
          checkpoints,
          report: { dropped, ended, start, figures: figures.length, unreached },
        };
      },
    }),
  );
  // The things of several pieces, planned over every road, then joined road by road; which uses remain drawn as boards.
  const plan = joining.plan(prepared.map((road) => road.objects.placements));
  const roads = prepared.map((road, k) => {
    const all = road.objects.placements;
    const joined = joining.joinRoad(k, all, (o) => rawLower.get(o.image)!);
    for (const o of all) joinedUses.add(joinedKey(o.use));
    for (const o of joined) if (!joining.extents.has(o.image)) placedUses.add(joinedKey(o.use));
    return road.place(joined);
  });
  // The uses that remain boards: all but those drawn only as pieces of a joined thing, named by themselves alone.
  const remaining = uses.filter((u) => !joinedUses.has(joinedKey(u)) || placedUses.has(joinedKey(u)));
  finalName = boardNames(programs.main, remaining);
  // SAND reaches the car's lateral limit: 0xC2B0 holds its x (0x260050) within the word it adds at 0xC2CA (0xE2F4)
  // of its road's centre, that far beyond the road's three lanes about it (to its outer lines' middle, `CENTRE_INSIDE`).
  const [high, low] = instruction(programs.main, 0xc2ca, [0xd079, null, null], "the car's lateral limit");
  const ground = micrometre((word(programs.main, high! * 0x10000 + low!) - CENTRE_INSIDE) * UNIT_METRES);
  const courses = [];
  for (const [k, route] of routes.entries()) {
    const road = roads[k]!;
    const document = road.write(ground);
    const file = outputs.course(route.id, document);
    courses.push({
      course: file,
      sections: document.sections.length,
      metres: round1(road.end),
      objects: road.objects,
      placing: road.placing,
      // Each span's fidelity, the most over the spans and their widened turns.
      ...(() => {
        const spans = road.fidelity.map((f) => fidelityReport(f, f.span));
        return {
          heading: Math.max(...spans.map((f) => f.heading)),
          beyond: spans.reduce((n, f) => n + f.beyond, 0),
          positionDrift: Math.max(...spans.map((f) => f.positionDrift)),
          widened: spans.flatMap((f) => f.widened),
        };
      })(),
      ...gradeReport(road.heights, road.screenProfile, road.overlaps),
    });
  }
  // The boards, in the ROMs' pixels, a strip that does not loop to the scenery's reach across every road.
  const reach = Math.max(...roads.map((road) => road.reach));
  const boards = sceneryBoards(programs.main, words, remaining, reach);
  for (const board of boards) outputs.file(board.image.path, board.image.bytes);
  // The things of several pieces, each one picture from the ROMs' pixels.
  const joined = joining.pictures();
  for (const thing of joined) outputs.file(thing.image.path, thing.image.bytes);
  for (const piece of joining.pieces()) outputs.piece(piece);
  // Each stage's sky, baked from its background over the courses.
  const skyBands = new SkyBandsReport();
  for (const number of rows.flat())
    skyBands.lay(skyName(number), () => stageSky(programs.main, tiles, stages.get(number)!), PIXEL_ASPECT);
  skyBands.write(outputs);
  return {
    outputs,
    report: {
      conversion: CONVERSION_VERSION,
      ground,
      reach,
      courses,
      boards: boards.map((b) => b.name),
      joined: joined.map((thing) => thing.report),
      plan: routes.map((route, k) => ({ route: route.id, ...plan[k]! })),
      unlayered: joining.unlayered(),
      skies: rows.flat().map(skyName),
      skyBands: skyBands.bands,
      skyBelow: skyBands.below,
      skyStacked: skyBands.stacked,
      account: outrunAccount(programs.main, {
        stages: rows.flat().map((number) => stages.get(number)!),
        far: new Set(farColors(programs, clock).map((c) => c.index)),
        rows,
        entries,
        startReads,
        goals: goalsRaised,
      }),
    },
  };
};

/**
 * Every way OUTRUN's scenery shows a sprite: its stages' points to their length, every point of its fork and goal
 * stretches, the figures after each goal and the objects at the start; an entry of a drawing no handler is read for
 * shows none.
 */
export function outrunSceneryUses(programs: OutrunPrograms) {
  const length = stageLength(programs.main);
  const uses: BoardUse[] = [];
  const points = [
    ...readStages(programs.main)
      .flat()
      .flatMap((n) => readStage(programs, n).scenery.filter((p) => p.position < length)),
    ...readForkStretch(programs).scenery,
    ...readGoalStretches(programs).stretches.flatMap((s) => s.scenery),
  ];
  const types = [...new Set(points.map((p) => p.type))].sort((a, b) => a - b);
  for (const type of types)
    for (const e of readSceneryType(programs.main, type).entries) {
      const shown = sceneryRoutine(programs.main, e.flags, e.y);
      if (!shown) continue;
      uses.push(
        liftedUse(
          programs.main,
          {
            sprite: e.sprite,
            mirrored: (e.flags & 1) !== 0,
            palette: e.palette,
            shadow: (e.flags & 2) !== 0,
            ...shown,
          },
          e.y,
        ),
      );
    }
  readGoalStretches(programs).stretches.forEach((_, g) =>
    uses.push(
      ...goalFigures(programs.main, g).map((figure) => ({
        ...figureUse(programs.main, figure),
        shadows: figure.shadows,
      })),
    ),
  );
  for (const o of startObjects(programs.main))
    uses.push(
      liftedUse(
        programs.main,
        {
          sprite: o.sprite,
          mirrored: (o.flags & 1) !== 0,
          anchor: o.anchor & 15,
          routine: o.routine,
          palette: o.palette,
          shadow: (o.flags & 0x10) !== 0,
          shadows: o.shadows,
        },
        o.y,
      ),
    );
  return { uses };
}

/** A stage's name as it lies in its images' and Sections' names. */
/** What OUTRUN's roads are built from (`routeSpans`): its stages, fork and goal stretches, as its programs give them. */
export function outrunRouteInputs(programs: OutrunPrograms) {
  const rows = readStages(programs.main);
  return {
    rows,
    stages: new Map(rows.flat().map((number) => [number, readStage(programs, number)])),
    fork: readForkStretch(programs),
    goals: readGoalStretches(programs),
    goalOf: (row: number, column: number) => goalNumber(programs.main, row, column),
    idOf: (stage: Stage) => slug(OUTRUN_NAMES.get(stage.number)!),
    startWidth: readStartWidth(programs.main),
    clock: readClock(programs),
  };
}

export const slug = (name: string) => name.toLowerCase().replace(/'/g, '').replace(/ /g, '-');

/** Stage `number`'s sky image. */
export const skyName = (number: number) => `outrun-${slug(OUTRUN_NAMES.get(number)!)}-sky`;
