/**
 * POLE POSITION II's courses from its ROMs ([POLE POSITION II road data](../../../docs/pole-position-ii-road-data.md#pole-position-iis-courses)):
 * its conversion, each course's lap from its curve table laid out by the shared `circuit-layout`.
 */
import { contractUnmet, romDiffers } from '../shared/conversion-errors.js';
import { instruction } from '../cpu/program-words.js';
import { limitBodies } from '../shared/limit-bodies.js';
import { curvePlan, curveRuns, onceRound, skyTurned } from '../shared/curve-plan.js';
import { CoursePath } from '../shared/course-path.js';
import { curveReport, OriginalOutputs, round1, round3, type Conversion } from '../shared/conversion.js';
import type { RomSet } from '../shared/rom-set.js';
import { roadPalette } from '../pole-position-hardware/colors.js';
import { PIXEL_ASPECT, SCREEN_COLUMNS } from '../pole-position-hardware/display.js';
import { bandTurn, SkyBandsReport, skyYawOrigin } from '../shared/sky-baking.js';
import { CAMERA_DEFINITION } from '../../../src/view/camera-definition.js';
import { PANORAMA_COLUMNS, polePositionIISky } from './pole-position-ii-backgrounds.js';
import { assemblePolePositionII, type PolePositionII } from './pole-position-ii-rom.js';
import {
  BAND_UNITS,
  HIGH_UNITS,
  INTERVALS,
  intervalMetres,
  readCurveTables,
  readNames,
  readRoadPalettes,
  readStartLine,
  skyPixelsAValue,
} from './pole-position-ii-road.js';
import { crossSection, leastLaneRadius } from './pole-position-ii-cross-section.js';
import { layCourse } from '../shared/circuit-layout.js';
import { GRADE_LIMIT, VERTICAL_RADII } from '../shared/shared-constants.js';
import { joinedColors } from '../shared/joined-pictures.js';
import {
  COURSE_IDS,
  CRAFT_HEIGHT,
  CRAFT_SCALE,
  LANE,
  LAPS,
  MODELS,
  OPEN_COURSES,
  ROAD_STEP_PIXELS,
  ROAD_WIDTH,
  SKY_COURSES,
  SPEED_ENTRY,
  STEP_METRES,
  TEST,
  TEST_STRAIGHT,
} from './pole-position-ii-constants.js';
import {
  ARCH,
  CRAFT,
  FLAGMAN,
  GANTRY,
  PUDDLE,
  readBoardPictures,
  readCarLimit,
  readCraft,
  readObjectReach,
  readObjects,
  readObjectScales,
  readProjection,
  readPuddleAhead,
  readScenery,
  readSceneryReach,
  readView,
} from './pole-position-ii-scenery.js';
import {
  archSprites,
  craftSprites,
  flagmanSprites,
  gantrySprites,
  puddleSprites,
  type LaidSprite,
} from './pole-position-ii-sprites.js';
import {
  boardName,
  colorPalette,
  composeSprites,
  objectImage,
  objectPart,
  polePositionIIBoards,
  type ObjectPart,
} from './pole-position-ii-boards.js';
import { paletteName } from '../shared/pixel-grid.js';
import { courseModel } from '../shared/course-models.js';
import { EXPLOSION_SCRIPT, polePositionIIExplosion } from './pole-position-ii-explosion.js';
import { SPRITE_SOURCE_TEXELS_PER_METER } from '../../../src/image/sprite.js';
import { courseOnModel, type LapInputs } from '../shared/model-lap.js';
import { polePositionIIAccount } from './pole-position-ii-account.js';

/** The conversion's version, recorded in the specification beside the courses it wrote. */
export const POLE_POSITION_II_CONVERSION_VERSION = 24;

/**
 * TEST's lap with its two long straights made `TEST_STRAIGHT` intervals each (K, 2026-11-04), the intervals added or
 * taken at their beginnings, so that the table's start keeps its place before T1: its values in the table's order from
 * its start, and where each of the table's intervals lies on it (`place`): its interval as laid, or for an interval
 * taken, the start of its straight as laid.
 */
function testLap(values: readonly number[]) {
  const n = values.length;
  const runs = curveRuns(values);
  const longest = runs
    .map((run, i) => ({ count: run.count, straight: run.sign === 0, i }))
    .filter((r) => r.straight)
    .sort((x, y) => y.count - x.count || x.i - y.i)
    .slice(0, 2)
    .map((r) => r.i);
  if (longest.length !== 2) throw romDiffers("TEST's table has no two straights");
  const out: number[] = [];
  const laid = new Array<number>(n);
  const kept = new Array<boolean>(n);
  let start = -1;
  runs.forEach((run, i) => {
    const made = longest.includes(i) ? TEST_STRAIGHT : run.count;
    // Intervals taken from, or added at, the run's beginning: the rest keep their places from its end.
    const shift = made - run.count;
    const first = out.length;
    for (let k = 0; k < made; k++) out.push(values[(run.from + Math.max(0, k - shift)) % n]!);
    for (let j = 0; j < run.count; j++) {
      laid[(run.from + j) % n] = first + Math.max(0, j + shift);
      kept[(run.from + j) % n] = j + shift >= 0;
    }
    const zero = (n - run.from) % n;
    if (zero < run.count && zero + shift >= 0) start = first + zero + shift;
  });
  if (start < 0) throw romDiffers("TEST's table start lies in no straight kept");
  return {
    values: [...out.slice(start), ...out.slice(0, start)],
    place: (j: number) => ({ interval: (laid[j]! - start + out.length) % out.length, kept: kept[j]! }),
  };
}

/**
 * Where the sky faces: the background's column at the screen's middle at GO, its scroll 0 there (the second program's
 * 0x05AE), the road vanishing at the middle.
 */
function skyFacing(p: PolePositionII) {
  instruction(p.second, 0x05ae, [0x8d08, 0xa101, 0x5d00, 0x8180, 0x6f00, 0xc000], "the background's scroll at GO");
  return skyYawOrigin(SCREEN_COLUMNS / 2, bandTurn(PANORAMA_COLUMNS * 8));
}

/**
 * How far behind the line the player stands at GO: the second program's 0x0658 takes this from its place, a share of
 * the interval before the line, `interval` metres as laid.
 */
function playerBehind(p: PolePositionII, interval: number) {
  const [units] = instruction(p.second, 0x0656, [0xa110, 0x0300, null, 0x6f00, 0x8184], "the player's place at GO");
  return (units! / HIGH_UNITS) * interval;
}

/**
 * The grid as the second program's 0x061C lays it at GO, its rule: the rivals ahead of the player from the line
 * (position 0) back in rows of two (its 0x0640), a row's first at lateral −0x300 (its 0x06AE), its second at +0x240 (its
 * 0x067C), each row 0x80 units behind the one before (its 0x0648); the player in the next place, its x 0x2600 in a
 * row's first (its 0x0650) and 0xE200 in its second (its 0x06B6), on the same sides.
 */
function readGrid(p: PolePositionII) {
  instruction(p.second, 0x061c, [0x210b, 0x8b00, 0x2101, 0x0000], 'the grid from the line');
  const [row] = instruction(p.second, 0x0640, [0xdfca, 0xab00, 0xe638, 0xdfe6, 0x0301, null], 'the rows of two');
  const [second] = instruction(p.second, 0x067c, [0x4db5, 0x0006, null], "a row's second lateral");
  const [first] = instruction(p.second, 0x06ae, [0x4db5, 0x0006, null], "a row's first lateral");
  const [firstX] = instruction(p.second, 0x0650, [0x4d05, 0x8188, null], "the player's x in a row's first place");
  const [secondX] = instruction(p.second, 0x06b6, [0x4d05, 0x8188, null], "the player's x in a row's second place");
  const word = (w: number) => (w << 16) >> 16;
  if (Math.sign(word(first!)) === Math.sign(word(firstX!)) || Math.sign(word(second!)) === Math.sign(word(secondX!)))
    throw romDiffers("The player's x at GO does not stand on its place's side");
  return {
    /** Slot k's place, units behind the line, and its lateral. */
    behind: (k: number) => Math.floor(k / 2) * row!,
    lateral: (k: number) => word(k % 2 === 0 ? first! : second!),
    x: [word(firstX!), word(secondX!)] as const,
  };
}

/**
 * What course `c`, named `name`, has its lap on its model solved from: its curve table, its model (POLE POSITION II's
 * `name`'s), its road's width and least radius.
 */
function lapInputs(tables: readonly (readonly number[])[], c: number, name: string): LapInputs {
  const model = courseModel(MODELS.get(c)!, `POLE POSITION II ${name}`);
  return { values: tables[c]!, model, roadWidth: ROAD_WIDTH, leastLaneRadius };
}

/** The courses with a model, each its id and what its lap on its model is solved from, for the solving command. */
export function polePositionIIModelLaps(set: RomSet): { course: string; inputs: LapInputs }[] {
  const p = assemblePolePositionII(set);
  const [tables, names] = [readCurveTables(p), readNames(p)];
  return [...MODELS.keys()].map((c) => ({ course: COURSE_IDS[c]!, inputs: lapInputs(tables, c, names[c]!) }));
}

/**
 * Course `c`'s lap: TEST's from its own table, and an open course's (`open`) from its table as it is, each with no
 * model, turned once round, or a sky course's (`sky`) `sky` radians a value a metre; a course with a model, its lap on
 * its model as solved (`model-laps.json`), which must meet the rule. With its report's figures, and where each of its
 * table's intervals lies on it (`place`, TEST's `testLap`'s).
 */
function courseLap(
  tables: readonly (readonly number[])[],
  c: number,
  metres: number,
  name: string,
  open: boolean,
  sky: number | null,
) {
  if (c === TEST) {
    const { values, place } = testLap(tables[c]!);
    if (values.length !== INTERVALS) throw new Error("TEST's lap lost intervals");
    return { ...onceRound(values.map((value) => ({ value, length: metres }))), place };
  }
  if (open)
    return {
      ...(sky === null
        ? onceRound(tables[c]!.map((value) => ({ value, length: metres })))
        : skyTurned(tables[c]!, metres, sky, PANORAMA_COLUMNS * 8)),
      place: (j: number) => ({ interval: j, kept: true }),
    };
  return {
    ...courseOnModel(COURSE_IDS[c]!, name, lapInputs(tables, c, name)),
    place: (j: number) => ({ interval: j, kept: true }),
  };
}

/** The least distance between two of `points`, metres. */
const nearest = (points: readonly { x: number; y: number }[]) =>
  Math.min(...points.flatMap((a, i) => points.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));

/** An object's part as a course stands it: its image, palette, place in the object and how it stands. */
interface StoodPart {
  readonly image: ReturnType<typeof objectImage>;
  readonly palette: string;
  readonly part: ObjectPart;
  /** Its column: its base point's pixels right of the object's column. */
  readonly column: number;
  /** Whether it floats at its bottom's height. */
  readonly floats: boolean;
  /** Its body's parts: each its middle's column, pixels right of the object's column, and its width, metres. */
  readonly bodies: readonly { readonly column: number; readonly width: number }[];
}

/**
 * The objects' parts by kind ([its objects](../../../docs/pole-position-ii-road-data.md#pole-position-iis-objects)),
 * each kind's pixel its share of a board's (`pixel`): the gantry (unlit, K, 2026-11-05) and the arch each one picture
 * of its sprites as the second program lays them ([Things of several
 * pieces](../../../docs/original-road-data.md#things-of-several-pieces)), standing, its sides' bodies its body's
 * parts, a side where its columns' middles lie `beyond` lateral units or more from its middle, its lamps not; a puddle
 * lying about its middle row at its column; the flagman standing at its column.
 */
function objectParts(p: PolePositionII, pixel: number, beyond: number) {
  const scales = readObjectScales(p);
  const parts = new Map<number, StoodPart[]>();
  const joinedReport: JoinedReport[] = [];
  const stood = (
    kind: number,
    name: string,
    part: ObjectPart | undefined,
    palettes: readonly { readonly name: string; readonly colors: readonly number[] }[],
    how: { lies?: boolean; anchor?: number; bodies?: StoodPart['bodies'] } = {},
  ) => {
    if (!part) return;
    const metres = pixel * scales.get(kind)!;
    const image = objectImage(name, part, palettes, metres, how);
    const column = how.anchor === undefined ? part.left + part.picture.width / 2 : 0;
    const list = parts.get(kind) ?? [];
    list.push({ image, palette: palettes[0]!.name, part, column, floats: false, bodies: how.bodies ?? [] });
    parts.set(kind, list);
  };
  const joined = (kind: number, routine: number, laid: readonly LaidSprite[], lamps: number) => {
    const composed = composeSprites(p, laid);
    const limit = beyond / scales.get(kind)!;
    const side = (at: number) => {
      const middle = composed.left + (at % composed.width) + 0.5;
      return Math.abs(middle) >= limit ? Math.sign(middle) : 0;
    };
    const body = (at: number) => composed.owner[at]! >= lamps;
    const name = `polepos2-${routine.toString(16).padStart(4, '0')}`;
    const metres = pixel * scales.get(kind)!;
    // Each side's body as its own picture's would be: as wide as its colored columns, at most its width on the grid.
    const bodies = [-1, 1].flatMap((sign) => {
      const part = objectPart(composed, (at) => body(at) && side(at) === sign);
      if (!part) return [];
      const alone = objectImage(name, part, [colorPalette(p, laid[lamps]!.color)], metres);
      return [{ column: part.left + part.picture.width / 2, width: Math.min(alone.colored, alone.width) }];
    });
    const colors = joinedColors(
      composed,
      laid.map((sprite) => [colorPalette(p, sprite.color)]),
    );
    stood(
      kind,
      name,
      objectPart({ ...composed, pens: colors.picture.pixels }, () => true),
      colors.palettes,
      {
        bodies,
      },
    );
    joinedReport.push(joinedFigures(parts.get(kind)!.at(-1)!.image, laid.length, colors, bodies.length));
  };
  joined(GANTRY, 0x136e, gantrySprites(p, 0), 2);
  joined(ARCH, 0x1a9e, archSprites(p), 0);
  const puddle = puddleSprites(p);
  const pool = objectPart(composeSprites(p, puddle), () => true);
  stood(PUDDLE, 'polepos2-150a', pool, [colorPalette(p, puddle[0]!.color)], {
    lies: true,
    anchor: pool ? -pool.left : 0,
  });
  const flagman = flagmanSprites(p, 0);
  const flag = objectPart(composeSprites(p, flagman), () => true);
  stood(FLAGMAN, 'polepos2-180e', flag, [colorPalette(p, flagman[0]!.color)], { anchor: flag ? -flag.left : 0 });
  return { parts, scales, joined: joinedReport };
}

/** What a joined picture's report says: its name, pieces, size in texels, colors, share replaced and bodies' parts. */
type JoinedReport = ReturnType<typeof joinedFigures>;
const joinedFigures = (
  image: ReturnType<typeof objectImage>,
  pieces: number,
  colors: ReturnType<typeof joinedColors>,
  parts: number,
) => ({
  name: image.name,
  pieces,
  texels: [image.grid.width, image.grid.height],
  colors: colors.distinct,
  replaced: round3(colors.replaced),
  parts,
});

/**
 * The airship's or plane's picture in course `c` ([its objects](../../../docs/pole-position-ii-road-data.md#its-craft)):
 * its arrangement's sprites as one picture ([Things of several
 * pieces](../../../docs/original-road-data.md#things-of-several-pieces)), each sprite in its own color, a source pixel
 * `pixel` metres, named by the arrangement's first sprite's code; its base point its colored middle and lowest colored
 * row.
 */
function craftPicture(p: PolePositionII, c: number, x: number, pixel: number) {
  const laid = craftSprites(p, c, x);
  const composed = composeSprites(p, laid);
  const colors = joinedColors(
    composed,
    laid.map((sprite) => [colorPalette(p, sprite.color)]),
  );
  const whole = objectPart({ ...composed, pens: colors.picture.pixels }, () => true)!;
  const name = `polepos2-16fc-${laid[0]!.code.toString(16).padStart(2, '0')}`;
  const image = objectImage(name, whole, colors.palettes, pixel);
  return { image, palette: colors.palettes[0]!.name, report: joinedFigures(image, laid.length, colors, 0) };
}

/**
 * Where the craft lies as seen from this game's camera at GO: its distance and height from the camera, and its lateral
 * from the camera's facing, the camera `CAMERA_DEFINITION`'s distance behind the grid's first slot, `slot` (a station
 * of the lap and its lateral from P), where a run alone starts.
 */
function craftReport(
  path: CoursePath,
  slot: { readonly s: number; readonly lateral: number },
  at: number,
  lowest: number,
) {
  const behind = CAMERA_DEFINITION.focalLength / 40;
  const before = path.aside((slot.s - behind + path.length) % path.length, slot.lateral);
  const craft = path.aside(at, 0);
  // A camera on the lap before the line's, carried as the lap's end is to its line: the lap not closing in place on an
  // open course, nor in heading on a sky course.
  const [end, line] = [path.aside(path.length, 0), path.aside(0, 0)];
  const turn = line.heading - end.heading;
  const [ex, ey] = [before.x - end.x, before.y - end.y];
  const camera = {
    x: line.x + ex * Math.cos(turn) - ey * Math.sin(turn),
    y: line.y + ex * Math.sin(turn) + ey * Math.cos(turn),
    heading: before.heading + turn,
  };
  const [dx, dy] = [craft.x - camera.x, craft.y - camera.y];
  return {
    station: round3(at),
    distance: round1(Math.hypot(dx, dy)),
    height: round1(lowest - CAMERA_DEFINITION.height),
    aside: round1(dx * Math.sin(camera.heading) - dy * Math.cos(camera.heading)),
  };
}

/** POLE POSITION II's courses, from the ROM set: each one's document and report. */
export function polePositionIICourses(set: RomSet) {
  const p = assemblePolePositionII(set);
  const tables = readCurveTables(p);
  const names = readNames(p);
  const palettes = readRoadPalettes(p);
  const startLine = readStartLine(p);
  const outputs = new OriginalOutputs();
  const skyBands = new SkyBandsReport();
  // The boards: their places, pictures and reach, a lateral unit and a source pixel in metres by the road's steps.
  const scenery = readScenery(p);
  const pictures = readBoardPictures(p);
  const reach = readSceneryReach(p);
  const projection = readProjection(p);
  const lateralMetres = (STEP_METRES * projection.lateral) / ROAD_STEP_PIXELS;
  const pixelMetres = (STEP_METRES * projection.pixel) / ROAD_STEP_PIXELS;
  // The player's car's limits, the program's ([POLE POSITION II's road
  // across](../../../docs/pole-position-ii-road-data.md#pole-position-iis-road-across)): its x's word's ends, metres.
  const carLimit = readCarLimit(p) * lateralMetres;
  const boards = polePositionIIBoards(
    p,
    scenery.flat().map((place) => pictures[place.kind]!),
    pixelMetres,
  );
  for (const { image } of boards) outputs.file(image.path, image.bytes);
  // The objects beside the boards: their parts, each kind's pixel its share of a board's.
  const reached = readObjectReach(p);
  const { parts, scales, joined } = objectParts(p, pixelMetres, (reached.beyond * lateralMetres) / pixelMetres);
  const ahead = readPuddleAhead(p);
  // The airship or plane: at a third of the original's screen's size, distance and height above its eye about the
  // original's camera (CRAFT_SCALE); a source pixel a board's at the line it is drawn 1:1 on, as far as boards are drawn.
  const craft = readCraft(p);
  const view = readView(p);
  const craftPixel = (pixelMetres * (view.farthest + view.behind) * CRAFT_SCALE) / (view.oneToOne + view.behind);
  const eye = (STEP_METRES / ROAD_STEP_PIXELS) * PIXEL_ASPECT;
  const crafts = COURSE_IDS.map((_, c) => craftPicture(p, c, craft.x, craftPixel));
  const objectImages = [
    ...new Map([...[...parts.values()].flat(), ...crafts].map((part) => [part.image.name, part.image])).values(),
  ];
  for (const { image } of objectImages) outputs.file(image.path, image.bytes);
  const boardOf = new Map(boards.map((b) => [b.name, b]));
  const grid = readGrid(p);
  const { factor, metres } = intervalMetres(p, SPEED_ENTRY);
  // The player's car's explosion: its script, its fireball's and debris' pictures, about the car's road line.
  const explosion = polePositionIIExplosion(p, pixelMetres, readObjectScales(p).get(PUDDLE)!, metres);
  for (const { image } of [...explosion.pictures, ...explosion.debrisPictures]) outputs.file(image.path, image.bytes);
  outputs.file(EXPLOSION_SCRIPT, explosion.script);
  // The courses, and after them each open one, a course's own table raised with no model, and each sky one, an open
  // one turned as its background turns.
  const pixels = skyPixelsAValue(p);
  const raised = [
    ...COURSE_IDS.map((id, c) => ({ id, c, open: false, skyPixels: null })),
    ...[...OPEN_COURSES].map(([c, id]) => ({ id, c, open: true, skyPixels: null })),
    ...[...SKY_COURSES].map(([c, id]) => ({ id, c, open: true, skyPixels: pixels })),
  ];
  const courses = raised.map(({ id, c, open, skyPixels }) => {
    const name = open ? `${names[c]!} ${skyPixels === null ? 'OPEN' : 'SKY'}` : names[c]!;
    const { intervals, scale, length, report, place } = courseLap(tables, c, metres, names[c]!, open, skyPixels);
    const pieces = curvePlan(intervals, scale);
    // A road position's high word at its curve table position on the lap as laid: its interval's start and its share
    // of it, an interval TEST's lap took at its straight's start as laid.
    const starts = [0];
    for (const { length: l } of intervals) starts.push(starts.at(-1)! + l);
    const station = (position: number) => {
      const { interval: i, kept } = place(position >> 8);
      return starts[i]! + (kept ? ((position & 255) / HIGH_UNITS) * intervals[i]!.length : 0);
    };
    const objects = scenery[c]!.map((place) => {
      const picture = pictures[place.kind]!;
      const board = boardOf.get(boardName(picture))!;
      return {
        s: station(place.position),
        lateral: -place.lateral * lateralMetres,
        image: board.name,
        palette: paletteName(picture.color),
        body: Math.min(board.colored, 2 * reach.across * lateralMetres),
      };
    });
    // Each object at its curve table position (a puddle's 0x64 units nearer, as it is drawn) and its lateral, on the
    // ground, its body's parts at their places across it.
    const placed: {
      kind: number;
      s: number;
      lateral: number;
      height: number;
      image: string;
      palette: string;
      body: readonly { across: number; width: number }[] | null;
    }[] = readObjects(p, c).flatMap((place) =>
      parts.get(place.kind)!.map((part) => {
        const metres = pixelMetres * scales.get(place.kind)!;
        return {
          kind: place.kind,
          s: station(place.kind === PUDDLE ? place.position - ahead : place.position),
          lateral: -place.lateral * lateralMetres + part.column * metres,
          height: 0,
          image: part.image.name,
          palette: part.palette,
          body: part.bodies.length
            ? part.bodies.map((b) => ({ across: (b.column - part.column) * metres, width: b.width }))
            : null,
        };
      }),
    );
    // The craft at one station, the original's camera's distance a third of the boards' farthest ahead of the car's
    // place at GO, measured by the clock's interval; its lowest pixel at the original's eye + a third of the rest.
    const go = length - playerBehind(p, intervals.at(-1)!.length);
    const forward = ((view.farthest + view.behind) * CRAFT_SCALE - view.behind) * (metres / HIGH_UNITS);
    const craftAt = (go + forward) % length;
    const lowest = eye + (CRAFT_HEIGHT - eye) * CRAFT_SCALE;
    placed.push({
      kind: CRAFT,
      s: craftAt,
      lateral: 0,
      height: lowest,
      image: crafts[c]!.image.name,
      palette: crafts[c]!.palette,
      body: null,
    });
    const lap = { pieces, length };
    // The road across: its palettes in turn along an interval, a band each, and the start line's rows.
    const palette = (k: number) => roadPalette(p.road, p.colors, k);
    if (palettes[c]!.length * BAND_UNITS !== HIGH_UNITS)
      throw romDiffers("A course's palettes do not fill an interval");
    const across = crossSection(palettes[c]!.map(palette));
    const interval = length / INTERVALS;
    // The start line's rows at their curve table positions.
    const rows = Array.from({ length: startLine.width / startLine.row }, (_, r) => {
      const at = startLine.from + r * startLine.row;
      const two = startLine.palettes[c]!;
      const turn = Math.floor(at / startLine.row) % two.length;
      return { from: station(at), to: station(at + startLine.row), bands: crossSection([palette(two[turn]!)]).bands };
    });
    // An open course shows its course's sky.
    const sky = `${COURSE_IDS[c]!}-sky`;
    skyBands.lay(sky, () => polePositionIISky(p, c), PIXEL_ASPECT);
    const limits = {
      left: [
        [0, -carLimit],
        [length, -carLimit],
      ] as const,
      right: [
        [0, carLimit],
        [length, carLimit],
      ] as const,
      ground: 'GRASS' as const,
    };
    const laid = layCourse({
      radii: VERTICAL_RADII['pole-position-ii'],
      limit: GRADE_LIMIT,
      id: name.toLowerCase().replace(' ', '-'),
      name,
      lap,
      crossSection: across,
      limits,
      skies: [{ s: 0, image: sky, transition: 0 }],
      laps: LAPS,
      // The cars by the second program's rule, each at its curve table position behind the line, beside P as an object.
      grid: {
        rule: (k) => ({
          ahead: grid.behind(k) === 0 ? 0 : station(tables[c]!.length * HIGH_UNITS - grid.behind(k)) - length,
          right: -grid.lateral(k) * lateralMetres,
        }),
      },
      interval,
      startLine: rows,
      objects: [...objects, ...placed],
      skyYawOrigin: skyFacing(p),
      lane: LANE,
      leastLaneRadius,
    });
    // The ground beyond the road's Strips is its picture's edge, step 0, in the course's first palette.
    outputs.course(id, laid.document, palette(palettes[c]![0]!)[0]!);
    const path = new CoursePath(pieces);
    const tightest = Math.min(...path.elements.filter((e) => e.turn !== 0).map((e) => e.length / Math.abs(e.turn)));
    if (tightest < leastLaneRadius) throw contractUnmet(`${name}'s tightest arc is tighter than its lanes keep`);
    return {
      course: `courses/${id}.course.json`,
      name,
      intervals: intervals.length,
      pieces: path.elements.length,
      length: round3(path.length),
      sections: laid.sections,
      valueCurvature: Number(scale.toPrecision(4)),
      tightestRadius: round1(tightest),
      objects: objects.length,
      nearestObjects: round1(nearest(objects.map((o) => path.aside(o.s, o.lateral)))),
      placed: placed.map((o) => ({
        image: o.image,
        s: round3(o.s),
        lateral: round3(o.lateral),
        height: round3(o.height),
        body: o.body === null ? null : o.body.map((b) => ({ across: round3(b.across), width: round3(b.width) })),
      })),
      gridFromLine: [laid.grid[0]!, laid.grid.at(-1)!].map((slot) => round3(length - slot.s)),
      craft: craftReport(new CoursePath(pieces), laid.grid[0] as { s: number; lateral: number }, craftAt, lowest),
      limits: {
        left: round3(-carLimit),
        right: round3(carLimit),
        bodies: limitBodies(limits, [...objects, ...placed], across.edge),
      },
      gantryFromLine: round3(placed.find((o) => o.kind === GANTRY)!.s - rows[0]!.from),
      ...curveReport(laid.heights),
      ...report,
    };
  });
  // The read account: the special objects are the race's objects besides the gantry and the flagman.
  const account = polePositionIIAccount(p, {
    boards: scenery,
    boardPlaced: (place) => boardOf.has(boardName(pictures[place.kind]!)),
    specials: COURSE_IDS.map((_, c) => readObjects(p, c).filter((o) => o.kind === PUDDLE || o.kind === ARCH)),
    objectPlaced: (place) => (parts.get(place.kind)?.length ?? 0) > 0,
    roadPalettes: palettes,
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
      speedFactor: factor,
      intervalMetres: round3(metres),
      laps: LAPS,
      boards: boards.map((b) => ({ name: b.name, colored: round3(b.colored), width: round3(b.width) })),
      objectImages: objectImages.map((o) => ({ name: o.name, width: round3(o.width), bytes: o.image.bytes.length })),
      // The things of several pieces each one picture.
      joined: [...joined, ...new Map(crafts.map((craft) => [craft.report.name, craft.report])).values()],
      lateralMetres: Number(lateralMetres.toPrecision(5)),
      pixelMetres: Number(pixelMetres.toPrecision(5)),
      // A row's first and second cars' laterals, metres right of P, and the player's x in those places.
      grid: { right: [0, 1].map((k) => round3(-grid.lateral(k) * lateralMetres)), playerX: grid.x },
      explosion: explosionReport(explosion),
      courses,
    },
  };
}

/**
 * The explosion as the report gives it: the player's car's depth, road line and size, a screen pixel there, the
 * debris' units and picture's pixel, metres, and its pictures' sizes, metres; its frames' count to the car's return and
 * the frame command 6 sets $81FE.
 */
function explosionReport(explosion: ReturnType<typeof polePositionIIExplosion>) {
  const { car, scales } = explosion;
  const four = (v: number) => Number(v.toPrecision(4));
  return {
    car: { depth: car.depth, line: car.line, size: car.size },
    screenPixel: four(scales.screenPixel),
    debris: { across: four(scales.debris.across), up: four(scales.debris.up), along: four(scales.debris.along) },
    debrisPixel: four(scales.debrisPixel),
    pictures: explosion.pictures.map((p) => ({
      name: p.name,
      width: round3(p.width),
      height: round3(p.grid.height / SPRITE_SOURCE_TEXELS_PER_METER),
    })),
    debrisPictures: explosion.debrisPictures.map((p) => ({ name: p.name, width: round3(p.width) })),
    recovers: explosion.document.recovers,
    signal: explosion.signal,
  };
}

export const POLE_POSITION_II_CONVERSION: Conversion = (set) => {
  const { outputs, report } = polePositionIICourses(set);
  return { outputs, report: { conversion: POLE_POSITION_II_CONVERSION_VERSION, ...report } };
};
