/**
 * CISCO HEAT's conversion ([CISCO HEAT road data](../../../docs/cisco-heat-road-data.md#its-conversion)): its five
 * courses, each its stage from its start to the first record past its goal, laid as the board's (`jaleco/board-course`),
 * its heights read back from its screen, its pictures, colors, materials, skies and objects as its programs give them.
 */
import { requireInput } from '../../authoring/authoring-error.js';
import type { CoursePath } from '../shared/course-path.js';
import { GRADE_LIMIT, LANE_METRES } from '../shared/shared-constants.js';
import { COURSE_DOCUMENT_LIMITS } from '../../../src/course/course-limits.js';
import { round1, round3, OriginalOutputs, type Conversion } from '../shared/conversion.js';
import { contractUnmet } from '../shared/conversion-errors.js';
import { groundMaterial } from '../shared/ground-material.js';
import type { Material } from '../shared/road-surface.js';
import type { Change } from '../shared/road-profile.js';
import type { RomSet } from '../shared/rom-set.js';
import { accountRow, readAccount, tally, type AccountRow, type NotPlacedReason } from '../shared/read-account.js';
import { lensRatio, placedChanges, screenPieces } from '../shared/screen-pieces.js';
import { cellPositionsOf } from '../shared/screen-frames.js';
import { micrometre } from '../shared/section-writing.js';
import { bandTurn, SkyBandsReport, sectionYawOrigin, SKY_WIDTH, skyYawOrigin } from '../shared/sky-baking.js';
import { lanesOverTwoRoads } from '../shared/two-roads.js';
import { VERTICAL_RADII } from '../shared/shared-constants.js';
import { layBoardCourse, LIMIT_UNITS, type BoardCourseRoads, type BoardSkyKnot } from '../jaleco/board-course.js';
import { boardScenes, boardSky, sceneWidth, skyRamp, SKY_MIDDLE } from '../jaleco/ms1-skies.js';
import { boardUses, zoomBoards } from '../jaleco/zoom-boards.js';
import { spritePen } from '../jaleco/zoom-sprites.js';
import { ANGLE_RADIANS, roadTables, type HeldStretch, type RoadNumber } from '../jaleco/road-tables.js';
import { ciscoHeatSkies, planeMoves, STAGES } from './cisco-heat-backgrounds.js';
import { joinedChanges } from '../shared/color-stretches.js';
import {
  carUnits,
  ciscoHeatDescriptor,
  ciscoHeatObjects,
  ciscoHeatPlace,
  ciscoHeatSpritePalette,
  objectMotion,
  sedanFrames,
  spritePixelUnits,
  type CiscoHeatObject,
} from './cisco-heat-objects.js';
import {
  colourChanges,
  drawnEntry,
  LAST_SKY_SET,
  skyFade,
  stagePalettes,
  STRIPE_PERIOD,
} from './cisco-heat-road-colours.js';
import { ciscoHeatLanePicture, ciscoHeatPaints, nearestLine } from './cisco-heat-road-picture.js';
import {
  assembleCiscoHeatMain,
  assembleCiscoHeatRoadCpu,
  assembleCiscoHeatRoadLines,
  assembleCiscoHeatSprites,
  CISCO_HEAT_TILE_ROMS,
} from './cisco-heat-rom.js';
import {
  CISCO_HEAT_TABLES,
  ciscoHeatHeld,
  ciscoHeatFolds,
  ciscoHeatRightAngles,
  positionMetres,
  stageCheckpoint,
  stageGoal,
  TICK_SECONDS,
} from './cisco-heat-road.js';
import {
  ciscoHeatInputs,
  ciscoHeatStageRoads,
  focalRows,
  readCiscoHeatScreen,
  stageEnd,
  type CiscoHeatScreen,
  type CiscoHeatStageRoad,
} from './cisco-heat-screen-frames.js';
import { SCREEN_ROWS } from './cisco-heat-camera.js';

/**
 * The descriptors whose hits span the road across its middle, which would leave the car no way past (the course format
 * refuses a road its bodies close): drawn, with no body (K's to confirm).
 */
const OPEN: ReadonlySet<number> = new Set([0x0ff0, 0x5484, 0x5490]);
/** The most runs a road's picture lays with their stripes, half the format's active strips: past it, one color a run. */
const PICTURE_RUNS = COURSE_DOCUMENT_LIMITS.activeStrips / 2;

/** The conversion's version: its outputs' format. */
export const CISCO_HEAT_CONVERSION_VERSION = 8;

/**
 * How far a record may depart from its table's next heading and position: K's limits (2026-11-09, 2026-11-11); its
 * tables keep within 0.01° and 13.6 positions.
 */
const PLAN_LIMITS = Object.freeze({ heading: (0.03 * Math.PI) / 180, position: 14 });

/** The angle its right angles' two streets cross at, degrees (K, 2026-11-27). */
const CORNER_DEGREES = 45;

/** The kinds of its pictures its tables draw at a right angle: a street across (22) and a patterned surface (14). */
const ACROSS_KINDS: ReadonlySet<number> = new Set([14, 22]);

/** The arrow board the original stands across the street ahead of most of its right angles. */
const ARROW_BOARD = 0x0ff0;

/**
 * How far past a right angle's mark the original stands what stands across the street ahead, positions: its boards
 * stand at most 893 past.
 */
const ACROSS_REACH = 1000;

/** Objects standing together across the street ahead: within this many positions of the first. */
const TOGETHER = 100;

/** Positions between a board's trial places on the street ahead. */
const BOARD_STEP = 4;

/** Its own car, the sedan: the Ford LTD Crown Victoria of 1990's width, metres (Edmunds), its vehicles' scale. */
const CAR_METRES = 1.969;

/**
 * Its standing vehicles' descriptors, by their pictures: cars, vans, pickups, trucks, buses, a motorcycle and a cable
 * car, which keep their size at its own car's scale, only their places across laid at its scale across (K, 2026-12-02).
 */
const VEHICLES: ReadonlySet<number> = new Set([
  0x0324, 0x0330, 0x033c, 0x0348, 0x036c, 0x0378, 0x0e4c, 0x0e64, 0x0e70, 0x0e7c, 0x0ef4, 0x11c4, 0x11d0, 0x11dc,
  0x123c, 0x1248, 0x1254, 0x27c0, 0x27cc, 0x2808, 0x2814, 0x2820, 0x282c, 0x2838, 0x2844, 0x45c0, 0x45e4, 0x45f0,
  0x45fc, 0x4608, 0x4614, 0x462c, 0x4650, 0x465c, 0x56b8, 0x56c4, 0x56d0, 0x56dc, 0x56e8, 0x56f4, 0x5718, 0x5730,
  0x573c, 0x5748, 0x5754, 0x5760, 0x5838, 0x5844,
]);

/** Its screen's pixel's width over its height: 256 × 224 shown at 4:3. */
const PIXEL_ASPECT = 7 / 6;

/** The ground where its pictures give none, beneath a clear run, between its roads and beyond its limits: the city's. */
const CITY: Material = 'ASPHALT';

/** The speed a sky's fade is laid at, km/h: its ticks laid over the road a car covers at it. */
const FADE_KMH = 200;

/** A scene's record whose columns are this clears its plane, showing no picture (M 0xA2E6). */
const NO_COLUMNS = 0xffffffff;

/**
 * Stage `stage`'s sky rows of its read account (end `end`): each plane's scenes, placed where they start before its end
 * (none where they clear their plane); each plane's scenes' steps, placed where they leave their plane at its scene's
 * own offset, as a sky lays it; its sky's sets, its first and its last placed, those between the fade's steps (`effect`);
 * and where its fade begins.
 */
function skyAccount(main: Uint8Array, board: ReturnType<typeof ciscoHeatSkies>, stage: number, end: number) {
  const name = nameOf(stage);
  const scenes = ([0, 1] as const).map((plane) =>
    accountRow({
      table: `plane ${plane}'s scenes, ${name}`,
      read: plane === 0 ? 'M 0xA600' : 'M 0xA1A6',
      ...tally(boardScenes(main, board, plane, stage), (sc) =>
        sc.start >= end ? 'off-course' : sc.from === NO_COLUMNS ? 'empty' : 'placed',
      ),
    }),
  );
  const steps = ([0, 1] as const).map((plane) =>
    accountRow({
      table: `plane ${plane}'s scenes' steps, ${name}`,
      read: plane === 0 ? 'M 0xA804' : 'M 0xA3F8',
      ...tally(
        planeMoves(main, board, plane, stage, end).flatMap((scene) => scene.laid),
        (laid) => (laid ? 'placed' : 'unread'),
      ),
    }),
  );
  const fade = skyFade(main, stage);
  const faded = fade.at < end;
  const sets = accountRow({
    table: `the sky's sets, ${name}`,
    read: 'M 0xED9C',
    records: LAST_SKY_SET + 1,
    placed: faded ? 2 : 1,
    // The sets between the first and the last are the fade's steps, the palette moved over time: an effect.
    notPlaced: faded ? { effect: LAST_SKY_SET - 1 } : { 'off-course': LAST_SKY_SET },
  });
  const change = accountRow({
    table: `the sky's fade, ${name}`,
    read: 'M 0xEFF6',
    records: 1,
    placed: faded ? 1 : 0,
    notPlaced: { 'off-course': faded ? 0 : 1 },
  });
  return [...scenes, ...steps, sets, change];
}

/** The tightest a fold is laid, metres: the tightest arc its plan lays (`leastLaneRadius`) and a margin. */
const FOLD_RADIUS = 30;
/** How far from a fold's start, metres, the plan's turn for it may begin. */
const FOLD_REACH = 15;

/**
 * The turn path `path` lays for a fold at station `at`: the run of its elements tighter than `FOLD_RADIUS` the
 * nearest to it within `FOLD_REACH`, its end and its turn, degrees; none where the fold is not on the path (road 1's).
 */
function foldTurn(path: CoursePath, at: number) {
  const tight = (k: number) => {
    const e = path.elements[k];
    return !!e && e.turn !== 0 && e.length / Math.abs(e.turn) < FOLD_RADIUS;
  };
  const near = path.elements
    .map((e, k) => ({ k, away: Math.abs(e.start - at) }))
    .filter(({ k, away }) => tight(k) && away <= FOLD_REACH)
    .sort((a, b) => a.away - b.away)[0];
  if (!near) return null;
  let [from, to] = [near.k, near.k];
  while (tight(from - 1)) from--;
  while (tight(to + 1)) to++;
  const run = path.elements.slice(from, to + 1);
  return {
    end: run.at(-1)!.start + run.at(-1)!.length,
    degrees: (run.reduce((sum, e) => sum + e.turn, 0) * 180) / Math.PI,
  };
}

const idOf = (stage: number) => `cisco-heat-stage-${stage + 1}`;
const nameOf = (stage: number) => `STAGE ${stage + 1}`;

/** A step of a road's grade at a position: its grade changing by `change` at once there. */
interface Step {
  readonly at: number;
  readonly change: number;
}

/**
 * A road's grade and height along a stage, metres from its start, by its read parts' changes (metres) and its steps
 * (positions, `metres` a position).
 */
class ReadRoad {
  constructor(
    readonly changes: readonly Change[],
    readonly steps: readonly Step[],
    readonly metres: number,
  ) {}
  /** Its grade at `x` metres, past a step there where `past` (else before it). */
  grade(x: number, past = true) {
    let g = 0;
    for (const c of this.changes) g += c.change * Math.min(1, Math.max(0, (x - c.from) / (c.to - c.from)));
    for (const k of this.steps) if (past ? k.at * this.metres <= x : k.at * this.metres < x) g += k.change;
    return g;
  }
  /** Its height at `x` metres, from 0 at its start. */
  height(x: number) {
    let h = 0;
    for (const c of this.changes) {
      const span = c.to - c.from;
      if (x <= c.from) continue;
      // The grade's ramp over the change, integrated to `x`: its half where within it, then its whole.
      h += x >= c.to ? c.change * (x - c.from - span / 2) : (c.change * (x - c.from) ** 2) / (2 * span);
    }
    for (const k of this.steps) if (x > k.at * this.metres) h += k.change * (x - k.at * this.metres);
    return h;
  }
}

/** A stretch of a part read from its tables, positions: its grade from `g0` at `from` changing evenly to `g1` at `to`. */
interface TableGrade {
  readonly from: number;
  readonly to: number;
  readonly g0: number;
  readonly g1: number;
}

/**
 * A part read from its tables, its grade its records' angle's sine (its heights' change a position along it) times
 * `factor`: on a straight its record's, along a vertical arc changing evenly over each cell or less of it
 * (`cellPositions`), as its 3D road lays them (`arcRoad`); with its steepest grade, its angle's tangent.
 */
function tableGrades(part: CiscoHeatStageRoad, factor: number, cellPositions: number) {
  const out: TableGrade[] = [];
  let steepest = 0;
  part.profile.forEach((r, k) => {
    const [from, to] = [Math.max(part.from, r.start), Math.min(part.to, part.profile[k + 1]?.start ?? Infinity)];
    if (!(to > from)) return;
    const bend = r.radius ? (r.rising ? 1 : -1) / r.radius : 0;
    const angle = (s: number) => r.grade * ANGLE_RADIANS + bend * (s - r.start);
    const steps = bend ? Math.ceil((to - from) / cellPositions) : 1;
    for (let i = 0; i < steps; i++) {
      const [a, b] = [from + ((to - from) * i) / steps, from + ((to - from) * (i + 1)) / steps];
      out.push({ from: a, to: b, g0: factor * Math.sin(angle(a)), g1: factor * Math.sin(angle(b)) });
      steepest = Math.max(steepest, Math.abs(Math.tan(angle(a))), Math.abs(Math.tan(angle(b))));
    }
  });
  return { grades: out, steepest };
}

/**
 * Each stage's two roads as their parts read them (`ciscoHeatStageRoads`), from its start at height 0 and level: a
 * part read from its screen by its piece (`screen-pieces`, CISCO HEAT's `STAGE n road r part k`), solved from these
 * ROMs' screen alone, its changes laid whole from its start and cut only where its road ends, adding where they reach
 * into the next part's, its grade 0 at its ends; a part under records marked level by its tables (`tableGrades`), laid
 * on from the height where it starts; a part a cell long or less straight on at the grade the part before it ends at.
 * Where a part starts at another grade than the one before it ends at, the road kinks there. `factor` is the tables'
 * (`tableFactor`).
 */
function readRoads(
  parts: readonly CiscoHeatStageRoad[],
  metres: number,
  factor: number,
  inputs: (r: CiscoHeatStageRoad) => string,
) {
  const pieces = screenPieces('cisco-heat');
  const file = '/tools/road-data/shared/screen-pieces.json';
  const cellPositions = cellPositionsOf(metres);
  const roads = new Map<string, { changes: Change[]; steps: Step[]; grade: number }>();
  const ends = new Map<string, number>();
  for (const part of parts) {
    const key = `${part.stage} ${part.road}`;
    ends.set(key, Math.max(ends.get(key) ?? 0, part.to));
  }
  for (const part of parts) {
    const key = `${part.stage} ${part.road}`;
    const road = roads.get(key) ?? { changes: [], steps: [], grade: 0 };
    roads.set(key, road);
    // Its grade where it starts, a step from the grade the part before it ends at.
    const step = (at: number, grade: number) => {
      if (grade !== road.grade) road.steps.push({ at, change: grade - road.grade });
      road.grade = grade;
    };
    if (part.reading === 'straight') continue;
    if (part.reading === 'tables') {
      for (const t of tableGrades(part, factor, cellPositions).grades) {
        step(t.from, t.g0);
        if (t.g1 !== t.g0) road.changes.push({ from: t.from * metres, to: t.to * metres, change: t.g1 - t.g0 });
        road.grade = t.g1;
      }
      continue;
    }
    const piece = pieces.piece(part.piece);
    requireInput(piece, file, `CISCO HEAT's ${part.piece} has no piece`);
    requireInput(
      piece.inputs === inputs(part),
      file,
      `CISCO HEAT's ${part.piece} was solved from other inputs than these ROMs': solve it again (screen-pieces)`,
    );
    step(part.from, 0);
    road.changes.push(...placedChanges(piece, part.from * metres, ends.get(key)! * metres));
  }
  return (stage: number, road: RoadNumber) => {
    const r = roads.get(`${stage} ${road}`);
    return new ReadRoad(r?.changes ?? [], r?.steps ?? [], metres);
  };
}

/**
 * Its tables' factor ([its heights](../../../docs/cisco-heat-road-data.md#its-heights)), one for the original: its lens
 * ratio (`lensRatio`, its rows' focal length, `focalRows`), or less, `GRADE_LIMIT` over the steepest grade of its parts
 * read from their tables, every stage's (Stage CR's to decide).
 */
function tableFactor(parts: readonly CiscoHeatStageRoad[], screen: CiscoHeatScreen, metres: number) {
  const cellPositions = cellPositionsOf(metres);
  const steepest = Math.max(
    ...parts.filter((p) => p.reading === 'tables').map((p) => tableGrades(p, 1, cellPositions).steepest),
  );
  return { factor: Math.min(lensRatio(focalRows(screen), SCREEN_ROWS), GRADE_LIMIT / steepest), steepest };
}

/**
 * The course's heights, metres: the read grades of the road it takes (`taken.course`: the held road where the original
 * holds the car on one, P elsewhere; K, 2026-11-11), each road's changes within the stretches the course takes it over,
 * a kink where it changes road by the two grades' difference there; how far apart the original's two roads lie.
 */
function courseHeights(
  taken: BoardCourseRoads,
  held: readonly HeldStretch[],
  end: number,
  metres: number,
  roads: readonly [ReadRoad, ReadRoad],
) {
  const switches = [...new Set([...held.flatMap((h) => [h.from, h.to]), taken.switchAt])]
    .filter((p) => p > 0 && p < end)
    .sort((a, b) => a - b)
    .filter((p) => taken.course(p - 1) !== taken.course(p));
  const stretches = [0, ...switches].map((from, k) => ({ from, to: switches[k] ?? end, road: taken.course(from) }));
  const bends = stretches.flatMap(({ from, to, road }) =>
    roads[road - 1]!.changes.flatMap((c) => {
      const [a, b] = [Math.max(c.from, from * metres), Math.min(c.to, to * metres)];
      return b > a ? [{ from: a / metres, to: b / metres, curvature: c.change / (c.to - c.from) }] : [];
    }),
  );
  // Each road's own steps within the stretches it is taken over (at its start, the course's), and where the course
  // changes road, the grade the road it takes has past there less the one the road it leaves has before.
  const steps = stretches.flatMap(({ from, to, road }) =>
    roads[road - 1]!.steps.filter((k) => (k.at > from || k.at === 0) && k.at < to),
  );
  const kinks = [
    ...steps,
    ...switches.flatMap((p) => {
      const x = p * metres;
      const change = roads[taken.course(p) - 1]!.grade(x) - roads[taken.course(p - 1) - 1]!.grade(x, false);
      return change === 0 ? [] : [{ at: p, change }];
    }),
  ].sort((a, b) => a.at - b.at);
  return { bends, kinks, apart: (p: number) => Math.abs(roads[0].height(p * metres) - roads[1].height(p * metres)) };
}

/**
 * What the original stands across the street ahead of a right angle at `at`, within `ACROSS_REACH` past it and before
 * the next at `next` (K, 2026-11-27): its arrow boards, the first of `ARROW_BOARD` and those standing together with it,
 * and every object before them whose picture spans the road's middle; or where it stands none, a row: the first
 * position's objects where more than one stand within the road's picture, `half` units either side of its middle, on
 * both sides of it, and those standing together with them.
 */
function aheadOfCorner(
  plain: readonly CiscoHeatObject[],
  at: number,
  next: number,
  width: (o: CiscoHeatObject) => number,
  half: number,
) {
  const past = plain.filter((o) => o.position > at && o.position < Math.min(next, at + ACROSS_REACH));
  const first = past.find((o) => o.descriptor === ARROW_BOARD);
  if (first) {
    const boards = past.filter(
      (o) =>
        (o.descriptor === ARROW_BOARD && o.position - first.position <= TOGETHER) ||
        (o.position < first.position && o.lateral < 0 && o.lateral + width(o) > 0),
    );
    return { boards, row: [] };
  }
  for (const p of [...new Set(past.map((o) => o.position))].sort((a, b) => a - b)) {
    const here = past.filter((o) => o.position === p);
    const within = here.filter((o) => o.lateral < half && o.lateral + width(o) > -half);
    if (within.length > 1 && within.some((o) => o.lateral < 0) && within.some((o) => o.lateral + width(o) > 0))
      return { boards: [], row: past.filter((o) => o.position >= p && o.position - p <= TOGETHER) };
  }
  return { boards: [], row: [] };
}

/** Heights' 10, 50 and 90 % points, metres, and how many lie above 1 m. */
function bottoms(heights: readonly number[]) {
  const sorted = [...heights].sort((a, b) => a - b);
  const at = (f: number) => round1(sorted[Math.min(sorted.length - 1, Math.floor(f * sorted.length))] ?? 0);
  return { percent10: at(0.1), percent50: at(0.5), percent90: at(0.9), above1m: sorted.filter((h) => h > 1).length };
}

/** CISCO HEAT's courses from its ROM set. */
export function ciscoHeatCourses(set: RomSet) {
  const main = assembleCiscoHeatMain(set);
  const cpus = [assembleCiscoHeatRoadCpu(set, 0), assembleCiscoHeatRoadCpu(set, 1)] as const;
  const programOf = (road: RoadNumber) => cpus[road - 1]!;
  const rom = assembleCiscoHeatRoadLines(set);
  const tiles = [set.data(CISCO_HEAT_TILE_ROMS[0]!), set.data(CISCO_HEAT_TILE_ROMS[1]!)] as const;
  const metres = positionMetres(main);
  const sprites = assembleCiscoHeatSprites(set);
  // Its most common picture's lanes, which its two roads keep wherever they go.
  const lanes = lanesOverTwoRoads(ciscoHeatLanePicture(programOf(2), rom));
  // Its scale across: its inner lane, from its centre line's middle to its lane line's, a lane (K, 2026-12-02).
  const ACROSS = LANE_METRES / lanes.line;
  // Its vehicles' scale: its own car's straight picture as wide as the sedan.
  const CAR_UNITS = carUnits(main, sedanFrames(main), (tile, x, y) => spritePen(sprites, tile, x, y));
  const VEHICLE_ACROSS = CAR_METRES / CAR_UNITS;
  const acrossOf = (o: CiscoHeatObject) => (VEHICLES.has(o.descriptor) ? VEHICLE_ACROSS : ACROSS);
  const outputs = new OriginalOutputs();
  const board = ciscoHeatSkies();
  // Its heights read back from its screen, each stage's road in its parts.
  const screen = readCiscoHeatScreen(cpus[0]);
  const parts = ciscoHeatStageRoads(main, cpus, metres);
  const tables = tableFactor(parts, screen, metres);
  const readRoad = readRoads(parts, metres, tables.factor, (r) => ciscoHeatInputs(screen, r, r.from, r.to, metres));
  // A trial for K to drive (CR-8, K 2026-12-06; K decides after driving it): STAGE 4's road read from its tables at
  // twice their grades, its angles' sines, as the original's road CPU draws its far road about twice as high (CR-7), and
  // laid without the vertical radii.
  const TRIAL = { stage: 3, factor: 2 } as const;
  const readTrialRoad = readRoads(parts, metres, TRIAL.factor, (r) => ciscoHeatInputs(screen, r, r.from, r.to, metres));
  const skies = new Set<string>();
  const skyBands = new SkyBandsReport();
  // Its standing objects to each stage's end, each at its first frame, each a board of its descriptor's sprite at its record's scale and
  // mirroring, in its stage's sprites' palette; a sprite's pixel at its own size `pixel` units across, and a unit up a
  // screen pixel's height over its width of a unit across, as its pictures are drawn; a vehicle's at its own scale.
  const pixel = spritePixelUnits(main);
  const upOf = (o: CiscoHeatObject) => acrossOf(o) / PIXEL_ASPECT;
  const boardOf = (o: CiscoHeatObject) => {
    const d = ciscoHeatDescriptor(main, o.descriptor);
    return {
      name: `ciscoheat-${o.descriptor.toString(16).padStart(4, '0')}-${o.scale * 8}${o.mirrored ? '-mirrored' : ''}`,
      tile: d.tile,
      across: d.across,
      down: d.down,
      xScale: o.scale,
      yScale: o.scale,
      mirrored: o.mirrored,
    };
  };
  const uses = boardUses();
  const vehicles = boardUses();
  // Its read account, a row a table: the sky's rows, then each stage's.
  const ramp = skyRamp(programOf(2), board, stagePalettes(main, 0)[1]).rows.length;
  const account: AccountRow[] = [
    accountRow({ table: "the sky's rows", read: 'R2 0x1B80', records: ramp, placed: ramp }),
  ];
  const motion = objectMotion(main);
  const objects = Array.from({ length: STAGES }, (_, stage) => {
    const end = stageEnd(main, cpus, stage);
    const colors = ciscoHeatSpritePalette(main, stage);
    const all = ciscoHeatObjects(main, stage).filter((o) => o.position < end);
    const plain = all.filter((o) => motion(o) === 'standing');
    for (const o of plain) {
      const entry = colors[o.color];
      if (!entry)
        throw contractUnmet(`${nameOf(stage)}'s objects take sprite colors ${o.color} its stage loads none of`);
      (VEHICLES.has(o.descriptor) ? vehicles : uses).add(boardOf(o), stage, o.color, entry);
    }
    return { all, plain };
  });
  const boards = new Map(
    [
      ...zoomBoards(sprites, uses.uses(), pixel * ACROSS, 1 / PIXEL_ASPECT),
      ...zoomBoards(sprites, vehicles.uses(), pixel * VEHICLE_ACROSS, 1 / PIXEL_ASPECT),
    ].map((b) => [b.name, b]),
  );
  const paletteOf = (o: CiscoHeatObject, stage: number) =>
    (VEHICLES.has(o.descriptor) ? vehicles : uses).paletteOf(boardOf(o).name, stage, o.color);
  for (const b of boards.values()) outputs.file(b.image.path, b.image.bytes);
  const courses = Array.from({ length: STAGES }, (_, stage) => {
    const [id, name] = [idOf(stage), nameOf(stage)];
    const goal = stageGoal(main, stage);
    const end = stageEnd(main, cpus, stage);
    const roads = [
      roadTables(programOf(1), CISCO_HEAT_TABLES, 1, stage, end),
      roadTables(programOf(2), CISCO_HEAT_TABLES, 2, stage, end),
    ] as const;
    const readOf = stage === TRIAL.stage ? readTrialRoad : readRoad;
    const read = [readOf(stage, 1), readOf(stage, 2)] as const;
    const palettes = [stagePalettes(main, stage), stagePalettes(main, stage, LAST_SKY_SET)] as const;
    // Its skies: each plane's scene in force at its level, with the ramp's first set, and its last from where its fade
    // begins, laid over its ticks at FADE_KMH; each change from where the original begins it over its length, those
    // that overlap joined.
    const scenes = ([0, 1] as const).map((plane) => boardScenes(main, board, plane, stage));
    const moves = ([0, 1] as const).map((plane) => planeMoves(main, board, plane, stage, end));
    const sceneAt = (plane: 0 | 1, p: number): number => scenes[plane]!.filter((sc) => sc.start <= p).length - 1;
    const fade = skyFade(main, stage);
    // Its folds on P, as its skies keep them.
    let foldsLaid: readonly { at: number; end: number; degrees: number }[] = [];
    const changeAt = fade.at < end ? fade.at : Infinity;
    const fadeMetres = (fade.ticks * TICK_SECONDS * FADE_KMH) / 3.6;
    // Each plane's scene and its level where a change begins at `p`, as the change leaves it.
    const planeAt = (plane: 0 | 1, p: number) => {
      const i = sceneAt(plane, p);
      if (i < 0) return undefined;
      const rows = moves[plane]![i]!.moves.filter((m) => m.at <= p).at(-1)?.rows ?? 0;
      const scene = scenes[plane]![i]!;
      return { index: i, rows, scene: rows === 0 ? scene : { ...scene, y: scene.y + rows } };
    };
    const levelName = (rows: number) => (rows === 0 ? '' : rows > 0 ? `p${rows}` : `m${-rows}`);
    const skyName = (p: number) => {
      const [back, front] = [planeAt(0, p), planeAt(1, p)];
      const set = p >= changeAt ? LAST_SKY_SET : 0;
      const part = (plane: typeof back) => (plane ? `${plane.index}${levelName(plane.rows)}` : 'none');
      return { image: `cisco-heat-sky-${stage}-${part(back)}-${part(front)}-${set}`, back, front, set };
    };
    // Its changes, positions: each scene's start at once, each plane's move over its span, the fade over its metres.
    const skyChanges = [
      ...scenes.flat().map((sc) => ({ at: sc.start, length: 0, metres: 0 })),
      ...moves.flat().flatMap((scene) => scene.moves.map((m) => ({ at: m.at, length: m.length, metres: 0 }))),
      ...(fade.at < end ? [{ at: fade.at, length: 0, metres: fadeMetres }] : []),
    ]
      .filter((c) => c.at > 0 && c.at < end)
      .sort((a, b) => a.at - b.at || a.length - b.length);
    // Its own car on road 2 at its start, at the centre of the lane right of the road's middle.
    const grid = [{ lateral: lanes.lanes(0).e / 2, road: 2 as RoadNumber, position: 0 }];
    const held = ciscoHeatHeld(main, stage).filter((h) => h.from < end);
    // Its right angles, each with what the original stands across the street ahead of it: a corner whose row crosses
    // that street, with no arrow board, is a T, no street drawn ahead of it.
    const angles = ciscoHeatRightAngles(main, stage).filter((a) => a.at < end);
    const widthOf = (o: CiscoHeatObject) => ciscoHeatPlace(main, o, pixel).width;
    const stands = angles.map((a, i) =>
      aheadOfCorner(objects[stage]!.plain, a.at, angles[i + 1]?.at ?? Infinity, widthOf, LIMIT_UNITS),
    );
    const corners = angles.map((a, i) => ({
      ...a,
      degrees: CORNER_DEGREES,
      ahead: !(stands[i]!.boards.length === 0 && stands[i]!.row.length > 0),
    }));
    // Where each corner's board and row stand, filled as its sprites are placed.
    const across: { at: number; boards: (number | null)[]; row: [number, number] }[] = [];
    // Why each of its standing objects its sprites do not place is not placed.
    const unplaced = new Map<CiscoHeatObject, NotPlacedReason>();
    const {
      laid,
      plan,
      path,
      station,
      placed,
      skyKnots,
      roads: taken,
      leavesAt,
      heights,
      streets,
    } = layBoardCourse({
      id,
      name,
      planLimits: PLAN_LIMITS,
      radii: stage === TRIAL.stage ? null : VERTICAL_RADII['cisco-heat'],
      limit: GRADE_LIMIT,
      rightAngles: corners,
      acrossKinds: ACROSS_KINDS,
      roads,
      goal,
      end,
      checkpoint: stageCheckpoint(main, stage),
      metres,
      across: ACROSS,
      held,
      grid,
      lanes,
      heights: (on) => courseHeights(on, held, end, metres, read),
      cuts: [],
      stripePeriod: STRIPE_PERIOD,
      clearGround: CITY,
      laneGround: CITY,
      // A road's picture at `p` across: its painted runs, each run's colors over a stripe's period, its material.
      runsOf: (road, r, p) => {
        const palette = palettes[0][road - 1]!;
        const runs = ciscoHeatPaints(rom, nearestLine(programOf(road), r.kind));
        const one = runs.filter((x) => x.pen !== null).length === 1;
        const colored = runs.map((run) => {
          const colors = Array.from({ length: STRIPE_PERIOD }, (_, phase) => {
            if (run.pen === null) return null;
            const color = palette[drawnEntry(programOf(road), road, r, phase)]![run.pen];
            if (color === undefined)
              throw contractUnmet(`${name}'s road ${road} takes a pen its palette lacks at ${p}`);
            return color;
          });
          const material: Material | null =
            run.pen === null ? null : one || run.paint === 'outside' ? groundMaterial(colors[0]!) : 'ASPHALT';
          return { run, colors, material };
        });
        // Neighbouring runs of one paint and one color along the stripe, and one material, are one: its picture's runs
        // laid as they are, its thin rails among them.
        const merged: { run: (typeof colored)[number]['run']; widest: (typeof colored)[number] }[] = [];
        for (const c of colored) {
          const last = merged.at(-1);
          if (
            last &&
            last.run.paint === c.run.paint &&
            (last.run.pen === null) === (c.run.pen === null) &&
            last.widest.material === c.material &&
            last.widest.colors.every((color, k) => color === c.colors[k])
          ) {
            const wider = c.run.to - c.run.from > last.widest.run.to - last.widest.run.from;
            merged[merged.length - 1] = { run: { ...last.run, to: c.run.to }, widest: wider ? c : last.widest };
          } else merged.push({ run: c.run, widest: c });
        }
        const laid = merged.map(({ run, widest }) => ({ run, colors: widest.colors, material: widest.material }));
        // A picture of more runs than `PICTURE_RUNS` (its rails, kind 12) takes each run's most common color along its
        // stripe alone, so that its runs keep within the format's active strips.
        if (laid.length <= PICTURE_RUNS) return laid;
        return laid.map(({ run, colors, material }) => {
          const counts = new Map<number | null, number>();
          for (const c of colors) counts.set(c, (counts.get(c) ?? 0) + 1);
          const most = [...counts].sort((x, y) => y[1] - x[1])[0]![0];
          return { run, colors: colors.map(() => most), material };
        });
      },
      skies: ({ station, path, back }) => {
        // Each change's start and its stretch, metres: its positions' along the course, or its fade's.
        const changes = skyChanges.map((c) => ({
          at: station(c.at),
          length: c.metres + station(c.at + c.length) - station(c.at),
          p: c.at,
        }));
        // Those that change its sky, each with the sky it leaves.
        const shown = changes
          .map((c) => ({ ...c, sky: skyName(c.p) }))
          .filter((c, k, all) => c.sky.image !== (k ? all[k - 1]!.sky : skyName(0)).image);
        const joined = joinedChanges(
          [skyName(0), ...shown.map((c) => c.sky)],
          shown.map(({ at, length }) => ({ at, length })),
        );
        const changed = [
          { s: 0, transition: 0, ...joined.colors[0]! },
          ...joined.changes.map((c, k) => ({ s: c.at, transition: c.length, ...joined.colors[k + 1]! })),
        ].filter((k, i, all) => i === 0 || k.image !== all[i - 1]!.image);
        // Its folds, which the original turns no plane by: each turn the plan lays for one on P, its end and its turn,
        // degrees, its sky kept as it faced before it from its end, a knot of the same sky there, but where the fold
        // ends within a change, whose own knot keeps it (K, 2026-12-09).
        const folds = ciscoHeatFolds(main, stage)
          .filter((at) => at < end)
          .flatMap((at) => {
            const turn = foldTurn(path, station(at));
            return turn ? [{ at, ...turn }] : [];
          });
        foldsLaid = folds;
        const foldedBy = (u: number) => folds.filter((f) => f.end <= u + 1e-6).reduce((sum, f) => sum + f.degrees, 0);
        const changing = (u: number) => changed.some((k) => k.s < u && u < k.s + k.transition);
        const knots = [
          ...changed,
          ...folds
            .filter((f) => !changing(f.end))
            .map((f) => ({ ...[...changed].reverse().find((k) => k.s <= f.end)!, s: f.end, transition: 0 })),
        ].sort((a, b) => a.s - b.s);
        for (const k of knots) {
          skies.add(k.image);
          const palette = palettes[k.set === 0 ? 0 : 1][1];
          skyBands.lay(
            k.image,
            () => boardSky(main, board, tiles, programOf(2), palette, k.back?.scene, k.front?.scene),
            PIXEL_ASPECT,
          );
        }
        // Each sky's yaw: its facing plane, the back where it shows a picture, faces its middle column where the back's
        // scene loads, turning its pixels a turn (`bandTurn`).
        // A station's heading from the road's start, degrees, less the folds that end by `kept`.
        const turned = (u: number, kept = u) =>
          ((path.pose(u).heading - path.pose(back).heading) * 180) / Math.PI - foldedBy(kept);
        const yawOf = (k: BoardSkyKnot, s: number) => {
          const knot = k as (typeof knots)[number];
          const loaded = knot.back ? turned(station(knot.back.scene.start)) : 0;
          const facing = [knot.back, knot.front].map((plane) => plane && sceneWidth(plane.scene)).find((w) => !!w);
          const turn = facing ? bandTurn(facing) : SKY_WIDTH;
          const origin = skyYawOrigin(SKY_MIDDLE + (turn / 360) * loaded, turn);
          return micrometre(sectionYawOrigin(origin, turned(s, Math.max(s, knot.s + knot.transition))));
        };
        return { knots, yawOf };
      },
      // Each object's place: its road's centre, its lateral its picture's left edge, its height its picture's bottom
      // edge over its road, at the course's height as its road is, and none past the road not taken; a hit where its
      // program meets the car with it, within its picture. Where two streets cross, what stands across the street
      // ahead stands beyond the course's limit (K, 2026-11-27): its arrow board on the street ahead where its picture
      // first lies wholly beyond it; a T's row along the far side of the street taken, each object as far from the
      // corner as it stands from the road's middle, on the course's road past the corner on the side it turns to and
      // on the street back on the other, across as the next object of its picture past it stands, none within the
      // course's limits.
      sprites: ({ station, shown1, leavesAt, notTakenEnd, roads: on, streets, limit, bend }) => {
        const centreOf = (road: RoadNumber, p: number) => (on.original(2, p) === road ? 0 : shown1.at(p));
        const moved = new Map<CiscoHeatObject, { p: number; lateral: number } | null>();
        const clear = (p: number, left: number, right: number) => left > limit(p, 1) || right < limit(p, -1);
        corners.forEach((c, i) => {
          const { boards, row } = stands[i]!;
          const street = (side: 'ahead' | 'back') => streets.find((t) => t.corner.at === c.at && t.side === side);
          const stood = boards.map((board) => {
            const ahead = street('ahead');
            let place: { p: number; lateral: number } | null = null;
            for (let p = c.at; ahead && p <= ahead.to && !place; p += BOARD_STEP) {
              if (p < ahead.from) continue;
              const left = ahead.lateral(p, board.lateral);
              if (clear(p, left, ahead.lateral(p, board.lateral + widthOf(board)))) place = { p, lateral: left };
            }
            moved.set(board, place);
            return place ? round1((place.p - c.at) * metres) : null;
          });
          let placed = 0;
          const later = (o: CiscoHeatObject) =>
            objects[stage]!.plain.find((q) => q.descriptor === o.descriptor && q.position > o.position);
          for (const o of row) {
            // Across as the next object of its picture past it stands, or where none does, just beyond the course's
            // limit on the far side of the street taken, the side away from its turn.
            const next = later(o);
            const farSide = c.side === 'left' ? 1 : -1;
            const across = next
              ? { road: next.road, lateral: next.lateral }
              : { road: o.road, lateral: farSide > 0 ? LIMIT_UNITS + 1 : -(LIMIT_UNITS + 1) - widthOf(o) };
            const far = (Math.abs(o.lateral) * ACROSS) / metres;
            const turning = c.side === 'right' ? o.lateral >= 0 : o.lateral <= 0;
            const back = street('back');
            const p = turning ? c.at + far : c.at - far * Math.cos((c.degrees * Math.PI) / 180);
            // Its picture's edges across P, along its street.
            const along = turning
              ? (x: number) => bend(p, (next ? centreOf(across.road, p) : 0) + x)
              : back && back.from <= p && p <= back.to
                ? (x: number) => back.lateral(p, x)
                : null;
            const lateral = along ? along(across.lateral) : null;
            const place =
              along && lateral !== null && clear(p, lateral, along(across.lateral + widthOf(o)))
                ? { p, lateral }
                : null;
            moved.set(o, place);
            if (place) placed++;
          }
          across.push({ at: c.at, boards: stood, row: [placed, row.length - placed] });
        });
        return objects[stage]!.plain.flatMap((o) => {
          const to = moved.get(o);
          // On the street ahead of a corner, which the course does not take, where no place beyond its limit is.
          if (to === null) {
            unplaced.set(o, 'off-course');
            return [];
          }
          const p = to?.p ?? o.position;
          const road: RoadNumber = on.original(2, p) === o.road ? 2 : 1;
          // Past the road not taken's end.
          if (!to && road === 1 && p >= leavesAt && p >= notTakenEnd) {
            unplaced.set(o, 'off-course');
            return [];
          }
          const place = ciscoHeatPlace(main, o, pixel);
          const lift = place.bottom * upOf(o);
          const scale = acrossOf(o);
          const board = boards.get(boardOf(o).name);
          // A sprite of its shadow alone, which draws no board.
          if (!board) {
            unplaced.set(o, 'empty');
            return [];
          }
          // A hit within its picture's columns, as the course format holds a solid part; none for a descriptor whose
          // hit would close the road (`OPEN`) where it stands on it.
          const meets = (to || !OPEN.has(o.descriptor)) &&
            place.meets && {
              from: Math.max(place.meets.from, 0),
              to: Math.min(place.meets.to, place.width),
            };
          return [
            {
              s: station(p),
              image: board.name,
              palette: paletteOf(o, stage),
              // A vehicle at its own scale about its picture's middle, laid at the scale across.
              lateral:
                (to ? to.lateral : bend(p, (road === 2 ? 0 : shown1.at(p)) + o.lateral)) * ACROSS +
                (place.width / 2) * (ACROSS - scale),
              groundOffset: lift,
              body:
                meets && meets.to > meets.from
                  ? [{ across: ((meets.from + meets.to) / 2) * scale, width: (meets.to - meets.from) * scale }]
                  : null,
            },
          ];
        });
      },
    });
    outputs.course(id, laid.document);
    // Its read account: its objects, each standing placed but where its sprites leave it, those its kind's routine
    // moves `moving`; and its skies.
    const objectRow = accountRow({
      table: `objects, ${name}`,
      read: 'M 0xDDFE',
      ...tally(objects[stage]!.all, (o) => (motion(o) === 'moving' ? 'moving' : (unplaced.get(o) ?? 'placed'))),
    });
    if (objectRow.placed !== placed.length)
      throw new Error(`${name}: ${placed.length} objects placed, ${objectRow.placed} counted`);
    // Its colour changes along it, read and not yet laid.
    const colourRow = accountRow({
      table: `the colour changes, ${name}`,
      read: 'M 0xF00A',
      ...tally(colourChanges(main, stage), (c) => (c.position >= end ? 'off-course' : 'unread')),
    });
    account.push(objectRow, ...skyAccount(main, board, stage, end), colourRow);
    // Where its two roads part, how far apart in height their screens read them, metres.
    const apartOver = (from: number, to: number) => {
      let most = 0;
      for (let p = from; p <= to; p += 64) most = Math.max(most, heights.apart(p) * 1);
      return round1(most);
    };
    return {
      course: `courses/${id}.course.json`,
      name,
      // Its folds whose turn its sky keeps: each one's start, positions, its turn's end, metres, and its turn, degrees.
      folds: foldsLaid.map((f) => [f.at, round1(f.end), round3(f.degrees)]),
      records: [roads[0].plan.length, roads[1].plan.length],
      length: round1(path.length),
      goal: round1(station(goal)),
      sections: laid.document.sections.length,
      plan: {
        heading: round3((plan.p.fidelity.heading * 180) / Math.PI),
        position: round1(plan.p.fidelity.position),
        departure: [round3((plan.p.departure.heading * 180) / Math.PI), round1(plan.p.departure.position)],
        partings: plan.beside.partings.map((g) => [
          g.from,
          g.to,
          g.meets,
          g.jumps,
          round1(g.miss),
          apartOver(g.from, g.to),
        ]),
        jumpsBack: plan.road1.jumpsBack.map((b) => [b.at, round3((b.heading * 180) / Math.PI), round1(b.position)]),
      },
      heights: { parts: parts.filter((r) => r.stage === stage).length, apart: apartOver(0, end) },
      held: held.map((h) => [h.road, h.from, h.to]),
      // Where the course follows road 1 from, and where the other road is the road not taken from.
      follows: taken.switchAt < Infinity ? [1, taken.switchAt] : [2, 0],
      notTaken: leavesAt < Infinity ? leavesAt : null,
      // Its right angles' turns: where, to which side, at what angle, how long and of what radius, metres; and the
      // streets drawn where two cross, from where to where along the course, metres.
      corners: plan.p.turns.flatMap((t) => {
        const corner = ciscoHeatRightAngles(main, stage).find((a) => t.from <= a.at && a.at <= t.to);
        if (!corner) return [];
        const length = (t.to - t.from) * metres;
        return [[corner.at, corner.side, round1(length), round1(length / Math.abs(t.turn))]];
      }),
      streets: streets.map((t) => [t.corner.at, t.side, round1(station(t.from)), round1(station(t.to))]),
      // What stands across each such corner's street ahead: how far on its board stands, metres, and its row's objects
      // placed and not.
      across,
      // Its objects: placed, their hits, and where their pictures' bottom edges lie over their roads, metres: at 10, 50
      // and 90 %, and how many above 1 m (those not placed are its account's).
      objects: {
        placed: placed.length,
        hits: placed.filter((t) => t.body).length,
        bottoms: bottoms(objects[stage]!.plain.map((o) => o.height * upOf(o))),
      },
      skies: skyKnots.map((k) => ({ at: round1(k.s), image: k.image, transition: round1(k.transition) })),
    };
  });
  skyBands.write(outputs);
  return {
    outputs,
    report: {
      positionMetres: Number(metres.toPrecision(6)),
      carUnits: round1(CAR_UNITS),
      acrossMetres: Number(ACROSS.toPrecision(6)),
      // Its tables' factor under its level marks, and the steepest grade there it is held to, %.
      tables: { factor: round3(tables.factor), steepest: round1(100 * tables.steepest) },
      skies: skies.size,
      skyBands: skyBands.bands,
      skyBelow: skyBands.below,
      skyStacked: skyBands.stacked,
      courses,
      account: readAccount(account),
    },
  };
}

export const CISCO_HEAT_CONVERSION: Conversion = (set) => {
  const { outputs, report } = ciscoHeatCourses(set);
  return { outputs, report: { conversion: CISCO_HEAT_CONVERSION_VERSION, ...report } };
};
