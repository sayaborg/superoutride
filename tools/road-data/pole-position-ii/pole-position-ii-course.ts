/**
 * POLE POSITION II's courses from its ROMs ([POLE POSITION II road data](../../../docs/pole-position-ii-road-data.md#pole-position-iis-courses)):
 * its conversion, each course's lap from its curve table laid out by the shared `circuit-layout`.
 */
import { contractUnmet, romDiffers } from '../shared/conversion-errors.js';
import { instruction } from '../cpu/program-words.js';
import { limitBodies } from '../shared/limit-bodies.js';
import { curvePlan, curveRuns, onceRound, type CurveInterval, type CurveLap } from '../shared/curve-plan.js';
import { CoursePath } from '../shared/course-path.js';
import { curveReport, OriginalOutputs, round1, round3, type Conversion } from '../shared/conversion.js';
import type { RomSet } from '../shared/rom-set.js';
import { roadPalette } from '../pole-position-hardware/colors.js';
import { PIXEL_ASPECT, SCREEN_COLUMNS } from '../pole-position-hardware/display.js';
import { bandTurn, SkyBandsReport, skyYawOrigin } from '../shared/sky-baking.js';
import { CAMERA_DEFINITION } from '../../../src/view/camera-definition.js';
import { cameraDistance } from '../../../src/view/camera.js';
import { PANORAMA_COLUMNS, polePositionIISky, readPanoramaShapes } from './pole-position-ii-backgrounds.js';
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
} from './pole-position-ii-road.js';
import { crossSection, kerbsAreKerbs, leastLaneRadius } from './pole-position-ii-cross-section.js';
import { stageGround } from '../shared/ground-material.js';
import { layCourse } from '../shared/circuit-layout.js';
import { VERTICAL_RULES } from '../shared/shared-constants.js';
import { joinedColors } from '../shared/joined-pictures.js';
import {
  COURSE_IDS,
  CRAFT_HEIGHT,
  CRAFT_SCALE,
  LANE,
  LAPS,
  ROAD_STEP_PIXELS,
  MODELS,
  ROAD_WIDTH,
  SPEED_ENTRY,
  STEP_METRES,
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
  type ObjectPlace,
  type SceneryPlace,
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
import { EXPLOSION_SCRIPT, polePositionIIExplosion } from './pole-position-ii-explosion.js';
import { SPRITE_SOURCE_TEXELS_PER_METER } from '../../../src/image/sprite.js';
import { courseModel } from '../shared/course-models.js';
import { courseOnModel, type LapInputs } from '../shared/model-lap.js';
import { polePositionIIAccount } from './pole-position-ii-account.js';

/** The conversion's version, recorded in the specification beside the courses it wrote. */
export const POLE_POSITION_II_CONVERSION_VERSION = 32;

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
 * TEST's table's intervals, the clock's `metres` each, its two longest straights each laid at the two's mean length, so
 * that its lap closes (K, 2026-11-04): 62 and 70 intervals, 66 intervals' length each.
 */
function evenedStraights(values: readonly number[], metres: number): CurveInterval[] {
  const longest = curveRuns(values)
    .filter((run) => run.sign === 0)
    .sort((x, y) => y.count - x.count)
    .slice(0, 2);
  if (longest.length !== 2) throw romDiffers("TEST's table has no two straights");
  const mean = (longest[0]!.count + longest[1]!.count) / 2;
  const intervals = values.map((value) => ({ value, length: metres }));
  for (const { from, count } of longest)
    for (let k = 0; k < count; k++) intervals[(from + k) % values.length]!.length = (metres * mean) / count;
  return intervals;
}

/** The courses with a model, each its id, its name and what its lap on its model is solved from. */
export function polePositionIIModelLaps(p: PolePositionII): { course: string; name: string; inputs: LapInputs }[] {
  const [tables, names] = [readCurveTables(p), readNames(p)];
  return MODELS.flatMap((id, c) => {
    if (id === null) return [];
    const name = `POLE POSITION II ${names[c]!}`;
    const inputs = { values: tables[c]!, model: courseModel(id, name), roadWidth: ROAD_WIDTH, leastLaneRadius };
    return [{ course: COURSE_IDS[c]!, name, inputs }];
  });
}

/** The least distance between two of `points`, metres. */
const nearest = (points: readonly { x: number; y: number }[]) =>
  Math.min(...points.flatMap((a, i) => points.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));

/** An object's part as a course stands it, on the ground: its image and palette, its place across and its bodies. */
interface StoodPart {
  readonly image: ReturnType<typeof objectImage>;
  readonly palette: string;
  /** Its column: its base point's pixels right of the object's column. */
  readonly column: number;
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
function objectParts(p: PolePositionII, scales: ReturnType<typeof readObjectScales>, pixel: number, beyond: number) {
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
    list.push({ image, palette: palettes[0]!.name, column, bodies: how.bodies ?? [] });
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
  return { parts, joined: joinedReport };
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
  const camera = path.aside((slot.s - cameraDistance(CAMERA_DEFINITION) + path.length) % path.length, slot.lateral);
  const craft = path.aside(at, 0);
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
  const shapes = readPanoramaShapes(p);
  const outputs = new OriginalOutputs();
  const skyBands = new SkyBandsReport();
  // The boards: their places, pictures and reach, a lateral unit and a source pixel in metres by the road's steps.
  const scenery = readScenery(p);
  const specials = COURSE_IDS.map((_, c) => readObjects(p, c));
  // The boards' and objects' records the courses' sprites came from.
  const placedRecords = new Set<SceneryPlace | ObjectPlace>();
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
  const scales = readObjectScales(p);
  const { parts, joined } = objectParts(p, scales, pixelMetres, (reached.beyond * lateralMetres) / pixelMetres);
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
  const explosion = polePositionIIExplosion(p, pixelMetres, scales.get(PUDDLE)!, metres);
  for (const { image } of [...explosion.pictures, ...explosion.debrisPictures]) outputs.file(image.path, image.bytes);
  outputs.file(EXPLOSION_SCRIPT, explosion.script);
  // Each course's lap, on its model where it has one, else its table's, turned once round.
  const onModels = new Map(polePositionIIModelLaps(p).map((lap) => [lap.course, lap]));
  const courses = COURSE_IDS.map((id, c) => {
    const name = names[c]!;
    const onModel = onModels.get(id);
    const lap: CurveLap = onModel
      ? courseOnModel(id, onModel.name, onModel.inputs)
      : onceRound(evenedStraights(tables[c]!, metres));
    const { intervals, scale, length } = lap;
    const pieces = curvePlan(intervals, scale);
    // A road position's high word at its curve table position on the lap as laid: its interval's start and its share.
    const starts = [0];
    for (const { length: l } of intervals) starts.push(starts.at(-1)! + l);
    const station = (position: number) => {
      const i = Math.floor(position / HIGH_UNITS);
      return starts[i]! + (position / HIGH_UNITS - i) * intervals[i]!.length;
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
        record: place,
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
      tread?: string;
      record?: ObjectPlace;
    }[] = specials[c]!.flatMap((place) =>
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
          // A puddle is water a tire treads.
          ...(place.kind === PUDDLE && { tread: 'WATER' }),
          record: place,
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
    // The road across: its palettes in turn along an interval, a band each, and the start line's rows.
    const palette = (k: number) => roadPalette(p.road, p.colors, k);
    if (palettes[c]!.length * BAND_UNITS !== HIGH_UNITS)
      throw romDiffers("A course's palettes do not fill an interval");
    const bands = palettes[c]!.map(palette);
    const kerbs = kerbsAreKerbs(bands);
    const across = crossSection(bands, kerbs);
    const interval = length / INTERVALS;
    // The start line's rows at their curve table positions.
    const rows = Array.from({ length: startLine.width / startLine.row }, (_, r) => {
      const at = startLine.from + r * startLine.row;
      const two = startLine.palettes[c]!;
      const turn = Math.floor(at / startLine.row) % two.length;
      return {
        from: station(at),
        to: station(at + startLine.row),
        bands: crossSection([palette(two[turn]!)], kerbs).bands,
      };
    });
    const sky = `${id}-sky`;
    skyBands.lay(sky, () => polePositionIISky(p, c, shapes), PIXEL_ASPECT);
    // The ground beyond the road's Strips: its picture's edge, step 0, in the course's first palette.
    const ground = bands[0]![0]!;
    const limits = {
      left: [
        [0, -carLimit],
        [length, -carLimit],
      ] as const,
      right: [
        [0, carLimit],
        [length, carLimit],
      ] as const,
      // Its ground's material by its color (`stageGround`).
      ground: stageGround('pole-position-ii', name, 'left', ground),
    };
    const laid = layCourse({
      ...VERTICAL_RULES['pole-position-ii'],
      id: name.toLowerCase(),
      name,
      lap: { pieces, length },
      crossSection: across,
      // Drawn, out from the picture's edges as far as the course reaches; its material the limits' ground's.
      beyond: ground,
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
    outputs.course(id, laid.document, ground);
    for (const { record } of [...objects, ...placed]) if (record) placedRecords.add(record);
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
      craft: craftReport(path, laid.grid[0] as { s: number; lateral: number }, craftAt, lowest),
      limits: {
        left: round3(-carLimit),
        right: round3(carLimit),
        bodies: limitBodies(limits, [...objects, ...placed], across.edge),
      },
      gantryFromLine: round3(placed.find((o) => o.kind === GANTRY)!.s - rows[0]!.from),
      ...curveReport(laid.heights),
      ...lap.report,
    };
  });
  // The read account: the special objects are the race's objects besides the gantry and the flagman.
  const account = polePositionIIAccount({
    boards: scenery.flat(),
    specials: specials.flat().filter((o) => o.kind === PUDDLE || o.kind === ARCH),
    placed: placedRecords,
    roadPalettes: palettes,
    startLine,
    shapes,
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
