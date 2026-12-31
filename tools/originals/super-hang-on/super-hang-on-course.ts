/**
 * SUPER HANG-ON's four courses from its ROMs ([SUPER HANG-ON road
 * data](../../../docs/originals/super-hang-on/road-data.md)): what the road data tool's commands write, the course
 * documents, the pictures their objects show and their skies.
 */
import { romDiffers } from '../shared/conversion-errors.js';
import { CAMERA_DEFINITION } from '../../../src/view/camera-definition.js';
import { cameraDistance } from '../../../src/view/camera.js';
import { instruction, shiftCount, word } from '../cpu/program-words.js';
import { micrometre } from '../shared/section-writing.js';
import type { RomSet } from '../shared/rom-set.js';
import {
  assembleSuperHangOnPrograms,
  assembleSuperHangOnSprites,
  assembleSuperHangOnTiles,
  superHangOnRoadRom,
} from './super-hang-on-rom.js';
import { backgroundScroll, sectionBackground, sectionBands } from './super-hang-on-backgrounds.js';
import { bandTurn, SkyBandsReport, skyYawOrigin } from '../shared/sky-baking.js';
import {
  readCourses,
  readGoal,
  readHeightVectors,
  readSceneryType,
  readSection,
  sectionPositions,
  stageChangeTicks,
  readStripes,
  stripeCopy,
  stripeRates,
  type Section,
} from './super-hang-on-road.js';
import { pathHeadings } from '../shared/heading-plan.js';
import { lensRatio } from '../shared/screen-pieces.js';
import { courseScenery, crowdTurn, endingPlaces, rivalAhead, sceneryRules } from './super-hang-on-scenery.js';
import {
  drawScales,
  hitWidth,
  readGateParts,
  readGrid,
  sizeList,
  spriteList,
  spritePixels,
  readGateBringOuts,
} from './super-hang-on-sprites.js';
import { roadCrossSection } from './super-hang-on-cross-section.js';
import { pictureNames, superHangOnPictures, type PictureUse } from './super-hang-on-boards.js';
import { shownGateParts, superHangOnJoining } from './super-hang-on-joined.js';
import { floats } from '../shared/sprite-rules.js';
import { superHangOnCourse } from './super-hang-on-layout.js';
import { superHangOnAccount } from './super-hang-on-account.js';
import { ENDING, SHADOW_PALETTE } from './super-hang-on-constants.js';
import { coloredColumns, paletteName } from '../shared/pixel-grid.js';
import { BACK_WIDTH, PIXEL_ASPECT, SCREEN_ROWS } from '../sega-16/display.js';
import { metresAPosition } from '../shared/road-position.js';
import { fidelityReport, gradeReport, round1, OriginalOutputs, type Conversion } from '../shared/conversion.js';
import { LANE_METRES, TRACK_LANES, VECTOR_UNIT } from '../shared/shared-constants.js';

/** The conversion's version, recorded in the specification beside the courses it wrote. */
export const SUPER_HANG_ON_CONVERSION_VERSION = 60;

/** A course's id and the stem of its Sections' ids. */
export const courseSlug = (name: string) => name.toLowerCase();
export const courseId = (name: string) => `super-hang-on-${courseSlug(name)}`;
/** Section `order` (0 from)'s sky, baked from its background. */
export const skyName = (name: string, order: number) => `shangon-${courseSlug(name)}-${order + 1}-sky`;

/**
 * The program's amounts the courses read beside the tables: the stripes' period (their phases, `stripeCopy`, a phase
 * each 34 speed units, the `moveq #$22, d2` at 0x6594) and where a CHECK gate comes out inside a section (`cmpi.w
 * #$400, d0` at 0x6DA4).
 */
function programAmounts(main: Uint8Array) {
  const [moveq] = instruction(main, 0x6594, [null], "the stripes' speed units");
  if (moveq! >> 8 !== 0x74) throw romDiffers("The program at 0x6594 does not set the stripes' speed units");
  const [middle] = instruction(main, 0x6da4, [0x0c40, null], "the CHECK gate's middle position");
  return {
    phases: stripeCopy(main).phases,
    speedUnits: moveq! & 0xff,
    middle: middle!,
  };
}

/** The km/h the display shows a speed unit as: v × 0x117 / 0xF0 (the `mulu.w #$117` and `divu.w #$F0` at 0x15DA). */
function displayKmh(main: Uint8Array): number {
  const [multiplier] = instruction(main, 0x15da, [0xc0fc, null], "the speed display's factor");
  const [divisor] = instruction(main, 0x15de, [0x80fc, null], "the speed display's divisor");
  return multiplier! / divisor!;
}

/**
 * One road position in metres, from the main CPU's program: at speed v the display shows v × `displayKmh` km/h, each
 * tick advances the road `advance` × v / 65536 positions (0x97, the scenery's rules' long at 0x8848), and the clock
 * counts 60 ticks a second (the `moveq #$3C, d1` at 0x544E).
 */
export function positionMetres(main: Uint8Array, advance: number): number {
  const [moveq] = instruction(main, 0x544e, [null], "the clock's ticks a second");
  if (moveq! >> 8 !== 0x72) throw romDiffers("The program at 0x544E does not set the clock's ticks a second");
  const ticks = moveq! & 0xff;
  return metresAPosition(displayKmh(main), 1 / ticks, advance / 65536);
}

/**
 * The hills' focal length, scanlines: the sub CPU turns a step by the camera's pitch at 2^14 (the `moveq #$E, d1` at
 * 0x1682) and raises its lines by that over its depth, shifted down 4 bits into a line's height (0x14AC) and 4 bits again
 * to a scanline (0x154C): 2^(14 − 4 − 4) = 64.
 */
function hillsFocalLength(sub: Uint8Array): number {
  const [pitch] = instruction(sub, 0x1682, [null], "the hills' pitch's unit");
  const [lineShift] = instruction(sub, 0x14ac, [null], "the lines' heights' shift");
  const [drawShift] = instruction(sub, 0x154c, [null], "the lines' scanline shift");
  const asr = (op: number) => shiftCount(op, 0xe040, "hills' projection");
  if (pitch! >> 8 !== 0x72) throw romDiffers("The sub CPU's hills are not projected as read");
  return 2 ** ((pitch! & 0xff) - asr(lineShift!) - asr(drawShift!));
}

/**
 * The sines along a course from its `sections`' height points, each section `length` positions, the goal level after:
 * each point starts its table's (`x / √(x² + y²)`, a vector's rise a position along it) where the road reaches it,
 * unless a table runs, until its projection meets its end, `ahead` positions before it; a point reached then is passed
 * by, as the sub CPU takes a new table only once it has none.
 */
function courseGrades(sub: Uint8Array, sections: readonly Section[], length: number, total: number) {
  const [steps] = instruction(sub, 0x16ba, [null], "the hills' steps");
  if (steps! >> 8 !== 0x7c) throw romDiffers("The program at 0x16BA does not set the hills' steps");
  const ahead = 2 * (steps! & 0xff);
  const grades = new Array<number>(total).fill(0);
  let running = -Infinity;
  const passed: { section: number; position: number; table: number }[] = [];
  sections.forEach((section, k) => {
    for (const point of section.heights) {
      const at = length * k + point.position;
      const { vectors } = readHeightVectors(sub, point.table);
      if (at < running) {
        passed.push({ section: k, position: point.position, table: point.table });
        continue;
      }
      running = at + vectors.length - ahead;
      vectors.forEach(([x, y], i) => {
        if (at + i < total) grades[at + i] = x / Math.hypot(x, y);
      });
    }
  });
  return { grades, passed };
}

/** The four courses' documents and reports, the pictures they show, their skies and the read account. */
export function superHangOnCourses(set: RomSet) {
  const programs = assembleSuperHangOnPrograms(set);
  const words = assembleSuperHangOnSprites(set);
  const planes = assembleSuperHangOnTiles(set);
  const skyBands = new SkyBandsReport();
  const { main } = programs;
  const positions = sectionPositions(main);
  const rules = sceneryRules(main);
  const metres = positionMetres(main, rules.advance);
  // A section's change at the top speed: its ticks, each `advance` × the speed / 65536 positions.
  const changeMetres = ((stageChangeTicks(main) * rules.advance * rules.speed) / 65536) * metres;
  const scales = drawScales(main);
  const amounts = programAmounts(main);
  const cross = roadCrossSection(superHangOnRoadRom(set), scales.rowUnits);
  // A road unit, metres: its road is a racing road whose track, from its edge bands' inner edges, is `TRACK_LANES` lanes
  // (K, 2026-12-08); a lane, either side of P, reaches its lines' inner edges.
  const unit = (TRACK_LANES['super-hang-on'] * LANE_METRES) / (2 * cross.edgesIn);
  const lane = cross.linesIn * unit;
  const goal = readGoal(programs);
  const gates = readGateParts(main);
  const bringOuts = readGateBringOuts(main);
  const yawOrigin = skyYawOrigin(backgroundScroll(main).middle, bandTurn(BACK_WIDTH));
  const ending = endingPlaces(main, rules, positions.finish);
  const uses: PictureUse[] = [];
  const pictureName = pictureNames(main);
  const coloredWidths = new Map<number, number>();
  const picture = (list: number, mirrored: boolean, palette: number) => {
    const use = { list, mirrored, palette };
    uses.push(use);
    if (!coloredWidths.has(list)) {
      const { width, pixels } = spritePixels(words, sizeList(main, list)[0]!);
      coloredWidths.set(list, coloredColumns(pixels, width) * scales.pixelUnits * unit);
    }
    return { image: pictureName(use), palette: paletteName(palette), colored: coloredWidths.get(list)! };
  };
  const courses = readCourses(main).map((course, c) => {
    const sections = course.sections.map((n) => readSection(programs, n, positions.length));
    const backgrounds = sections.map((_, order) => sectionBackground(main, c, order));
    const scenery = courseScenery(
      main,
      sections.map((s) => s.scenery),
      positions.length,
    );
    const crowd = goal.scenery[c]!.flatMap((point) => readSceneryType(main, point.type).items);
    // What its original draws as shadow alone (`SHADOW_PALETTE`) is not placed, and counted.
    const spots = scenery.spots.filter((spot) => spot.item.palette !== SHADOW_PALETTE);
    const figures = crowd.filter((item) => item.palette !== SHADOW_PALETTE);
    const shadows = scenery.spots.length - spots.length + crowd.length - figures.length;
    return { course, sections, backgrounds, scenery: { ...scenery, spots }, crowd: figures, shadows };
  });
  // A gate's things of several pieces, laid where the bike's row, the last, draws its parts 1:1, by the plan over every
  // gate and every other placement of the four courses.
  const pixel = scales.pixelUnits * unit;
  const joining = superHangOnJoining(
    main,
    words,
    pixel,
    scales.pixelUnits,
    { row: scales.gateDivisors.nearest, ...scales.gateDivisors },
    {
      gates: {
        start: shownGateParts(gates, bringOuts.start, scales.gateLift),
        check: shownGateParts(gates, bringOuts.check, scales.gateLift),
        goal: shownGateParts(gates, bringOuts.goal, scales.gateLift),
      },
      others: [
        ...courses.flatMap(({ scenery, crowd }) =>
          [...scenery.spots.map((spot) => spot.item), ...crowd].map((item) => ({
            id: pictureName({ list: spriteList(main, item.sprite), mirrored: item.mirrored }),
            floats: false,
          })),
        ),
        ...ENDING.flat().map((figure) => ({
          id: pictureName({ list: figure.list, mirrored: false }),
          floats: floats(figure.height, scales.pixelUnits),
        })),
      ],
    },
  );
  // The grades: each course's sines, times one factor for the four, the hills' lens ratio (K, 2026-12-06).
  const sines = courses.map(({ sections }) =>
    courseGrades(programs.sub, sections, positions.length, sections.length * positions.length + goal.path.x.length),
  );
  const factor = lensRatio(hillsFocalLength(programs.sub), SCREEN_ROWS);
  // SAND reaches the bike's lateral limit, from P: 0x812C, after steering and the slide, holds its x (0x260022) within
  // the word it reads at 0x8850 either side.
  const [high, low] = instruction(main, 0x812c, [0x3239, null, null], "the bike's lateral limit");
  const limit = word(main, high! * 0x10000 + low!) * unit;
  const built = courses.flatMap(({ course, sections, backgrounds, scenery, crowd }, c) => {
    // The heading table: the sections' road paths, then the goal's.
    const headings = pathHeadings({
      x: [...sections.flatMap((s) => s.path.x), ...goal.path.x],
      y: [...sections.flatMap((s) => s.path.y), ...goal.path.y],
    });
    // The grades: the sections' height tables, then the goal's level straight.
    const hills = sines[c]!;
    const { spots, dropped } = scenery;
    const road = superHangOnCourse({
      id: courseId(course.name),
      name: course.name,
      slug: courseSlug(course.name),
      sections,
      headings,
      sines: hills.grades.map((sine) => sine / VECTOR_UNIT),
      gradeUnit: factor * VECTOR_UNIT,
      metres,
      length: positions.length,
      middle: amounts.middle,
      transition: positions.transition,
      change: micrometre(changeMetres),
      stripe: (amounts.phases * amounts.speedUnits * rules.advance) / 65536,
      stripes: stripeRates(readStripes(main)),
      gatePass: rules.passing,
      startGate: rules.ahead(gates[0]!.depth),
      scales,
      cross,
      scenery: spots,
      crowd,
      crowdAt: ending.crowdAt,
      crowdTurn: crowdTurn(main),
      ending: ENDING[c]!,
      endingAt: ending.endingAt,
      picture,
      gate: joining.gate,
      spriteList: (sprite) => spriteList(main, sprite),
      hitWidth: (sprite) => hitWidth(main, sprite),
      sky: (order) => skyName(course.name, order),
      yawOrigin,
      cameraDistance: cameraDistance(CAMERA_DEFINITION),
      lane,
      limit,
      rivals: readGrid(main, c).map((rival) => ({ position: rivalAhead(main, rules, rival.depth), x: rival.x * unit })),
    });
    const skies = sections.map((section, order) => {
      const name = skyName(course.name, order);
      skyBands.lay(name, () => sectionBands(main, planes, backgrounds[order]!, section.sky.rgb555), PIXEL_ASPECT);
      return name;
    });
    return [{ course, dropped, road, skies, passed: hills.passed }];
  });
  const pictures = superHangOnPictures(main, words, uses, scales.pixelUnits * unit);
  const joined = joining.pictures();
  const ground = micrometre(limit - lane);
  const written = built.map((b) => ({
    ...b,
    road: {
      ...b.road,
      document: b.road.write(ground),
    },
  }));
  const account = superHangOnAccount(
    main,
    courses.map(({ sections, backgrounds, scenery }, c) => ({
      sections,
      backgrounds,
      runs: scenery.runs.flat(),
      placed: new Set(scenery.spots.map((spot) => spot.run)),
      goal: goal.scenery[c]!,
    })),
    gates,
    bringOuts,
  );
  // The top speed with the turbo as the display shows it.
  const topKmh = rules.turbo * displayKmh(main);
  return {
    built: written,
    pictures,
    shadowOnly: courses.reduce((n, { shadows }) => n + shadows, 0),
    joined,
    joinedPieces: joining.pieces(),
    planned: joining.planned(),
    metres,
    cross,
    unit,
    rules,
    amounts,
    ground,
    factor,
    topKmh,
    skyBands,
    account,
  };
}

/** super-hang-on's conversion: its courses, pictures and skies raised from the ROMs, and its report. */
export const SUPER_HANG_ON_CONVERSION: Conversion = (set) => {
  // SUPER HANG-ON's courses, pictures and skies from the ROMs, written to content, or with `--check` compared.
  const outputs = new OriginalOutputs();
  const built = superHangOnCourses(set);
  const courses = [];
  for (const { course, road, dropped, passed } of built.built) {
    const file = outputs.course(courseId(course.name), road.document);
    courses.push({
      course: file,
      sections: road.document.sections.length,
      metres: round1(road.path.length),
      objects: road.objects,
      notBroughtOut: dropped,
      runs: road.plan.runs.length,
      elements: road.plan.elements.length,
      ...fidelityReport(road.plan.fidelity),
      // The profile: its rise table's runs, the height points passed by, and its grades as every original reports them.
      hills: {
        runs: road.hills.runs,
        departure: road.hills.departure,
        passed,
        ...gradeReport(road.heights, road.profile),
      },
    });
  }
  for (const { image } of built.pictures) outputs.file(image.path, image.bytes);
  // Each gate's things of several pieces, one picture each from the ROMs' pixels.
  for (const { image } of built.joined) outputs.file(image.path, image.bytes);
  for (const piece of built.joinedPieces) outputs.piece(piece);
  // Each section's sky, baked from its background over the courses.
  const skies = built.built.flatMap(({ skies }) => skies);
  built.skyBands.write(outputs);
  return {
    outputs,
    report: {
      conversion: SUPER_HANG_ON_CONVERSION_VERSION,
      metresAPosition: built.metres,
      metresAUnit: built.unit,
      factor: built.factor,
      topKmh: built.topKmh,
      ground: built.ground,
      courses,
      pictures: built.pictures.length,
      shadowOnly: built.shadowOnly,
      joined: built.joined.map((thing) => thing.report),
      plan: built.planned,
      skies: skies.length,
      skyBands: built.skyBands.bands,
      skyBelow: built.skyBands.below,
      skyStacked: built.skyBands.stacked,
      skyRecolored: built.skyBands.recolored,
      account: built.account,
    },
  };
};
