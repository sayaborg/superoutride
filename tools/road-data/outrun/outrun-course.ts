/** OUTRUN's conversion ([OUTRUN road data](../../../docs/outrun-road-data.md)). */
import { CAMERA_DEFINITION } from '../../../src/view/camera-definition.js';
import { boardName, boardNames, boardShapes, sceneryBoards, type BoardUse } from './outrun-boards.js';
import { joinedOutrun } from './outrun-joined.js';
import { positionMetres } from '../out-run-hardware/clock.js';
import { sceneryRoutine, startObjects } from './outrun-sprites.js';
import { cameraDistance } from '../../../src/view/camera.js';
import { OUTRUN_NAMES, OUTRUN_ROUTES } from './outrun-constants.js';
import { outrunRoad, routeName, routeSpans, type RoadPictures, type RouteInputs } from './outrun-layout.js';
import { CENTRE_INSIDE, checkRoadRom, readStartWidth, UNIT_METRES } from './outrun-cross-section.js';
import { instruction, word } from '../cpu/program-words.js';
import { micrometre } from '../shared/section-writing.js';
import {
  readScenery,
  roadObjects,
  type EntryRead,
  type ObjectPlacement,
  type ReadOutcome,
  type SceneryReads,
} from './outrun-scenery.js';
import { outrunAccount } from './outrun-account.js';
import { stageSky } from './outrun-backgrounds.js';
import { SKY_HORIZON, SkyBandsReport } from '../shared/sky-baking.js';
import { lineAhead } from '../out-run-hardware/object-approach.js';
import { goalFigurePlacements, readGoalScenes, readGoalStop } from './outrun-goal-figures.js';
import {
  readStages,
  readForkStretch,
  readGoalStretches,
  goalNumber,
  lineDistances,
  farColors,
  stripeStart,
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

/** The conversion's version, recorded in the specification beside the courses it wrote. */
export const CONVERSION_VERSION = 100;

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
  const distances = lineDistances(programs, clock);
  const ahead = (line: number) => lineAhead(distances, line);
  const far = farColors(programs, clock);
  const read = {
    tables,
    distances,
    farColors: far,
    stripeStart: stripeStart(programs, clock),
    kmh: readTopKmh(programs),
    changeFrames: readStageChangeFrames(programs, clock),
    cameraDistance: cameraDistance(CAMERA_DEFINITION),
    stageName: (stage: Stage) => OUTRUN_NAMES.get(stage.number)!,
    sky: (stage: Stage) => ({ image: skyName(stage.number), horizonY: SKY_HORIZON }),
  };
  const scenes = readGoalScenes(programs.main, goals.stretches.length);
  const figures = scenes.flatMap((scene) => scene.figures.map((figure) => figure.use));
  const starts = startObjects(programs.main);
  const scenery = readScenery(programs.main, sceneryTypes(programs, inputs), starts, figures);
  const goalStop = readGoalStop(programs.main);
  const { objects } = scenery;
  // Each board's width and reach across, by the name its use among them all has.
  const uses = sceneryUses(scenery, figures);
  const words = assembleSprites(set);
  const { colored, extents } = boardShapes(objects, words, uses);
  const boardImage = boardNames(objects, uses);
  const shapeOf =
    <T>(shapes: ReadonlyMap<string, T>) =>
    (o: ObjectPlacement) =>
      shapes.get(boardImage(o.image, o.shades))!;
  const [coloredOf, extentOf] = [shapeOf(colored), shapeOf(extents)];
  // What every road's run read, for the read account.
  const [entries, startReads, goalsRaised] = [[] as EntryRead[], [] as ReadOutcome[][], new Set<number>()];
  // Every road, each named among them.
  const routes = OUTRUN_ROUTES.map((route) => ({ ...route, name: routeName(route, OUTRUN_ROUTES) }));
  const prepared = routes.map((route) =>
    outrunRoad(routeSpans(route, inputs), {
      ...read,
      id: route.id,
      name: route.name,
      objects: (points, road) => {
        const run = roadObjects(scenery, points, { ...road, ahead, clock });
        const { placements, checkpoints, dropped, ended, start } = run;
        entries.push(...run.entries);
        startReads.push(run.startReads);
        for (const goal of road.goals) goalsRaised.add(goal.number);
        // The figures after each goal, standing before where the camera stops.
        const figures = goalFigurePlacements(objects, scenes, goalStop, road.goals, { ...road, ahead });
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
  // The things of several pieces, joined over every road.
  const all = prepared.map((road) => road.objects.placements);
  const joined = joinedOutrun(objects, words, positionMetres(clock), coloredOf, all);
  // The uses that remain boards: all but those drawn only as pieces of a joined thing, named by themselves alone.
  const useKey = (name: string, shaded: boolean) => `${name} ${shaded}`;
  const placed = new Set(all.flat().map((o) => useKey(o.image, o.shades)));
  const standing = new Set(
    joined.roads.flat().flatMap((o) => (joined.pictures.has(o.image) ? [] : [useKey(o.image, o.shades)])),
  );
  const remaining = uses.filter((u) => {
    const key = useKey(boardName(objects, u), u.shadows);
    return !placed.has(key) || standing.has(key);
  });
  const nameOf = boardNames(objects, remaining);
  const pictures: RoadPictures = {
    extent: (o) => joined.pictures.get(o.image)?.extent ?? extentOf(o),
    colored: coloredOf,
    name: (o) => (joined.pictures.has(o.image) ? o.image : nameOf(o.image, o.shades)),
  };
  const roads = prepared.map((road, k) => road.place(joined.roads[k]!, pictures));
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
  const boards = sceneryBoards(objects, words, remaining, reach);
  for (const board of boards) outputs.file(board.image.path, board.image.bytes);
  // The things of several pieces, each one picture from the ROMs' pixels.
  for (const { image } of joined.pictures.values()) outputs.file(image.path, image.bytes);
  for (const piece of joined.pieces) outputs.piece(piece);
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
      joined: [...joined.pictures.values()].map((thing) => thing.report),
      plan: routes.map((route, k) => ({ route: route.id, ...joined.plan[k]! })),
      unlayered: joined.unlayered,
      skies: rows.flat().map(skyName),
      skyBands: skyBands.bands,
      skyBelow: skyBands.below,
      skyStacked: skyBands.stacked,
      account: outrunAccount(programs.main, {
        stages: rows.flat().map((number) => stages.get(number)!),
        far: new Set(far.map((c) => c.index)),
        rows,
        entries,
        startReads,
        goals: [...goalsRaised].map((g) => scenes[g]!),
      }),
    },
  };
};

/** The scenery types OUTRUN's roads bring out: its stages' points' to their length, its fork and goal stretches'. */
export function sceneryTypes(programs: OutrunPrograms, { stages, fork, goals }: RouteInputs): number[] {
  const length = stageLength(programs.main);
  const points = [
    ...[...stages.values()].flatMap((stage) => stage.scenery.filter((p) => p.position < length)),
    ...fork.scenery,
    ...goals.stretches.flatMap((s) => s.scenery),
  ];
  return [...new Set(points.map((p) => p.type))].sort((a, b) => a - b);
}

/**
 * Every way OUTRUN's scenery shows a sprite: its types' entries, the figures after each goal and the objects at the
 * start; an entry of a drawing no handler is read for shows none.
 */
function sceneryUses({ objects, types, starts }: SceneryReads, figures: readonly BoardUse[]): BoardUse[] {
  const entries = [...types.values()].flatMap((type) => type.entries);
  return [
    ...entries.flatMap((e) => {
      const shown = sceneryRoutine(objects, e.flags, e.y);
      return shown ? [{ sprite: e.sprite, mirrored: (e.flags & 1) !== 0, palette: e.palette, ...shown }] : [];
    }),
    ...figures,
    ...starts.map((o) => ({
      sprite: o.sprite,
      mirrored: (o.flags & 1) !== 0,
      anchor: o.anchor & 15,
      routine: o.routine,
      palette: o.palette,
      shadows: o.shadows,
    })),
  ];
}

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

/** A stage's name as it lies in its images' and Sections' names. */
export const slug = (name: string) => name.toLowerCase().replace(/'/g, '').replace(/ /g, '-');

/** Stage `number`'s sky image. */
export const skyName = (number: number) => `outrun-${slug(OUTRUN_NAMES.get(number)!)}-sky`;
