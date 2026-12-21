/**
 * CISCO HEAT's conversion ([CISCO HEAT road data](../../../docs/cisco-heat-road-data.md#its-conversion)): its five
 * courses, each its stage from its start to as far past its goal as its objects are drawn, laid as the board's
 * (`jaleco/board-course`), its heights from its tables, its pictures, colors, materials, skies and objects as its programs give them.
 */
import { COURSE_DOCUMENT_LIMITS } from '../../../src/course/course-limits.js';
import { round1, round3, OriginalOutputs, type Conversion } from '../shared/conversion.js';
import { contractUnmet } from '../shared/conversion-errors.js';
import { groundMaterial, isKerb } from '../shared/ground-material.js';
import type { Material } from '../shared/road-surface.js';
import type { Change } from '../shared/road-profile.js';
import type { RomSet } from '../shared/rom-set.js';
import { accountRow, readAccount, tally, type AccountRow, type NotPlacedReason } from '../shared/read-account.js';
import { cellPositionsOf } from '../shared/screen-frames.js';
import { SkyBandsReport } from '../shared/sky-baking.js';
import { lanesOverTwoRoads } from '../shared/two-roads.js';
import { VERTICAL_RULES } from '../shared/shared-constants.js';
import {
  faceHeight,
  layBoardCourse,
  LIMIT_UNITS,
  PARTED,
  partedStretches,
  PARTED_STEP,
  type BoardCourseRoads,
  type BoardSprite,
} from '../jaleco/board-course.js';
import { boardScenes, boardSkies, skyRamp } from '../jaleco/ms1-skies.js';
import { boardUses, zoomBoards } from '../jaleco/zoom-boards.js';
import { shadingNames, spriteTable, tableKey } from '../shared/sprite-rules.js';
import { SPRITE_TILE, spritePen } from '../jaleco/zoom-sprites.js';
import { roadTables, type HeldStretch, type RoadNumber, type RoadProfileRecord } from '../jaleco/road-tables.js';
import { ciscoHeatSkies, STAGES } from './cisco-heat-backgrounds.js';
import {
  carUnits,
  ciscoHeatDescriptor,
  ciscoHeatObjects,
  ciscoHeatPlace,
  ciscoHeatStarts,
  ciscoHeatTaxi,
  ciscoHeatSpritePalette,
  objectMotion,
  sedanFrames,
  spritePixelUnits,
  type CiscoHeatObject,
} from './cisco-heat-objects.js';
import {
  colourSteps,
  drawnEntry,
  LAST_SKY_SET,
  SHOWN_SKY_LAYER,
  shownSkyFade,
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
  ciscoHeatCarRoads,
  ciscoHeatRightAngles,
  positionMetres,
  stageCheckpoint,
  stageGoal,
  TICK_SECONDS,
  topSpeed,
} from './cisco-heat-road.js';
import { stageEnd } from './cisco-heat-screen-frames.js';
import { arcRoad } from '../jaleco/road-heights.js';
import { roadsTogether } from '../jaleco/road-plan.js';
import { metresAcross } from '../jaleco/road-lines.js';

/** The most runs a road's picture lays with their stripes, half the format's active strips: past it, one color a run. */
const PICTURE_RUNS = COURSE_DOCUMENT_LIMITS.activeStrips / 2;

/** The conversion's version: its outputs' format. */
export const CISCO_HEAT_CONVERSION_VERSION = 36;

/** The descriptors of the puddles, which lie (K's table) and a tire treads (Stage TR). */
const PUDDLES: readonly number[] = [0x55b0, 0x55bc];

/**
 * A puddle's material by its palette (Stage TR): STAGE 1's and 4's pale water (p122), STAGE 5's dark olive oil (p103).
 * The original treats both alike, a scripted push this game does not copy; the oil's slide is its low grip's.
 */
const PUDDLE_MATERIALS: ReadonlyMap<string, string> = new Map([
  ['p122', 'WATER'],
  ['p103', 'OIL'],
]);

/**
 * How far a record may depart from its table's next heading and position: K's limits (2026-11-09, 2026-11-11); its
 * tables keep within 0.01° and 13.6 positions.
 */
const PLAN_LIMITS = Object.freeze({ heading: (0.03 * Math.PI) / 180, position: 14 });

/** The angle its right angles' two streets cross at, degrees (K, 2026-11-27). */
const CORNER_DEGREES = 45;

/** The kind of the road's picture of the street crossing it at a right angle, its last record at the corner. */
const CROSSING_KIND = 22;
/** The step at which a line along the road is followed toward a crossing street's carriageway, positions. */
const BLOCK_STEP = 8;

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
 * (none where they clear their plane), each at the row offset it is loaded at; its sky's sets, its first and its last
 * placed, those between the fade's steps (`effect`); and where its fade begins.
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
  // The fade the screen shows is placed; one past the end is off the course, and one over layer 0 alone, which the
  // shown layer covers, a palette moved that no screen shows: an effect.
  const shown = shownSkyFade(main, stage, end) !== null;
  const unshown = skyFade(main, stage).at < end ? 'effect' : 'off-course';
  const sets = accountRow({
    table: `the sky's sets, ${name}`,
    read: 'M 0xED9C',
    records: LAST_SKY_SET + 1,
    placed: shown ? 2 : 1,
    // The sets between the first and the last are the fade's steps, the palette moved over time: an effect.
    notPlaced: shown ? { effect: LAST_SKY_SET - 1 } : { [unshown]: LAST_SKY_SET },
  });
  const change = accountRow({
    table: `the sky's fade, ${name}`,
    read: 'M 0xEFF6',
    records: 1,
    placed: shown ? 1 : 0,
    notPlaced: shown ? {} : { [unshown]: 1 },
  });
  return [...scenes, sets, change];
}

const idOf = (stage: number) => `cisco-heat-stage-${stage + 1}`;
const nameOf = (stage: number) => `STAGE ${stage + 1}`;

/** A step of a road's grade at a position: its grade changing by `change` at once there. */
interface Step {
  readonly at: number;
  readonly change: number;
}

/**
 * A road's grade and height along a stage, metres from its start, by its changes (metres) and its steps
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

/**
 * Its grade a record's angle's sine times this (K, 2026-12-07): the original's road CPU draws its far road about twice
 * as high as its angles' tangents give (CR-7).
 */
const GRADE_FACTOR = 2;

/** An unmarked piece of a road, positions, and the angle its grade is levelled by, radians. */
interface LevelledPiece {
  readonly from: number;
  readonly to: number;
  readonly angle: number;
}

/**
 * The length-weighted median of stretches' angles, each from `a` to `b` evenly along its `length`: the angle with as
 * much length below it as above it; an error where no single angle is.
 */
function medianAngle(stretches: readonly { readonly a: number; readonly b: number; readonly length: number }[]) {
  const half = stretches.reduce((sum, t) => sum + t.length, 0) / 2;
  // The length at angles below `x`, or at most `x` where `inclusive`.
  const below = (x: number, inclusive: boolean) =>
    stretches.reduce((sum, t) => {
      const [lo, hi] = [Math.min(t.a, t.b), Math.max(t.a, t.b)];
      if (lo === hi) return sum + ((inclusive ? lo <= x : lo < x) ? t.length : 0);
      return sum + t.length * Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
    }, 0);
  const ends = [...new Set(stretches.flatMap((t) => [t.a, t.b]))].sort((x, y) => x - y);
  for (let k = 0; k < ends.length; k++) {
    const x = ends[k]!;
    const next = ends[k + 1];
    if (below(x, true) === half && next !== undefined && below(next, false) === half)
      throw contractUnmet(`An unmarked piece's angles have no single median: any from ${x} to ${next} rad`);
    if (below(x, true) >= half) {
      if (below(x, false) >= half && k > 0) {
        // Within the arcs between the angle before and this one, the length below rises evenly.
        const prev = ends[k - 1]!;
        const [at, by] = [below(prev, true), below(x, false)];
        return prev + ((half - at) / (by - at)) * (x - prev);
      }
      return x;
    }
  }
  throw new Error('A median lies beyond its stretches');
}

/**
 * A stage's road from its tables to `end` ([its heights](../../../docs/cisco-heat-road-data.md#its-heights)), its grade
 * `GRADE_FACTOR` times its 3D road's angle's sine (`arcRoad`), changing evenly over each cell or less of a record whose
 * angle changes along it (`cellPositions`): under records marked level its angle; elsewhere its angle less its piece's,
 * each run of unmarked records cut where its angle kinks up, levelled by the length-weighted median of its angles
 * (`medianAngle`).
 */
function levelledRoad(profile: readonly RoadProfileRecord[], end: number, metres: number) {
  const cellPositions = cellPositionsOf(metres);
  const arc = arcRoad(profile, end);
  const records = profile.flatMap((r, k) => {
    const [from, to] = [Math.max(0, r.start), Math.min(end, profile[k + 1]?.start ?? end)];
    // Its angle along it: its own at its end where the next kinks there.
    return to > from ? [{ ...r, from, to, angle: (s: number) => arc.angle(s, s < to) }] : [];
  });
  const kinksUp = new Set(arc.kinks.filter((k) => k.change > 0).map((k) => k.at));
  const runs: (typeof records)[] = [];
  records.forEach((r, k) => {
    const before = records[k - 1];
    if (r.level) return;
    if (!before || before.level || kinksUp.has(r.from)) runs.push([r]);
    else runs.at(-1)!.push(r);
  });
  const pieces: LevelledPiece[] = runs.map((run) => ({
    from: run[0]!.from,
    to: run.at(-1)!.to,
    angle: medianAngle(run.map((r) => ({ a: r.angle(r.from), b: r.angle(r.to), length: r.to - r.from }))),
  }));
  const changes: Change[] = [];
  const steps: Step[] = [];
  let grade = 0;
  for (const r of records) {
    const level = r.level ? 0 : pieces.find((p) => p.from <= r.from && r.to <= p.to)!.angle;
    const cells = r.angle(r.from) !== r.angle(r.to) ? Math.ceil((r.to - r.from) / cellPositions) : 1;
    for (let i = 0; i < cells; i++) {
      const [a, b] = [r.from + ((r.to - r.from) * i) / cells, r.from + ((r.to - r.from) * (i + 1)) / cells];
      const [g0, g1] = [a, b].map((s) => GRADE_FACTOR * Math.sin(r.angle(s) - level)) as [number, number];
      if (g0 !== grade) steps.push({ at: a, change: g0 - grade });
      if (g1 !== g0) changes.push({ from: a * metres, to: b * metres, change: g1 - g0 });
      grade = g1;
    }
  }
  return { road: new ReadRoad(changes, steps, metres), pieces };
}

/**
 * The course's heights, metres: the read grades of the road it takes (`taken.course`: the road its car is on; K,
 * 2026-11-11), each road's changes within the stretches the course takes it over, a kink where it changes road by the
 * two grades' difference there; how far apart the original's two roads lie, where they part (more than `PARTED` apart,
 * sampled every `PARTED_STEP` positions; K, 2026-12-11), and how far road `road` lies above the road the course takes
 * (`rise`).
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
  // Each road's own steps within the stretches it is taken over (at the course's start, its own), and where the course
  // changes road, the grade the road it takes has past there less the one the road it leaves has before.
  const steps = stretches.flatMap(({ from, to, road }) =>
    roads[road - 1]!.steps.filter((k) => (k.at > from || (k.at === 0 && from === 0)) && k.at < to),
  );
  const kinks = [
    ...steps,
    ...switches.flatMap((p) => {
      const x = p * metres;
      const change = roads[taken.course(p) - 1]!.grade(x) - roads[taken.course(p - 1) - 1]!.grade(x, false);
      return change === 0 ? [] : [{ at: p, change }];
    }),
  ].sort((a, b) => a.at - b.at);
  const height = (road: RoadNumber, p: number) => roads[road - 1]!.height(p * metres);
  const apart = (p: number) => Math.abs(height(1, p) - height(2, p));
  return {
    bends,
    kinks,
    apart,
    parted: partedStretches(apart, end),
    rise: (road: RoadNumber, p: number) => height(road, p) - height(taken.course(p), p),
  };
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

/** Values' least, median and most, to a tenth. */
function spread(values: readonly number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? [sorted[0]!, sorted[Math.floor(sorted.length / 2)]!, sorted.at(-1)!].map(round1) : [];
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
  const sprites = assembleCiscoHeatSprites(set);
  // Its most common picture's lanes, which its two roads keep wherever they go.
  const picture = ciscoHeatLanePicture(programOf(2), rom);
  const lanes = lanesOverTwoRoads(picture);
  // Its scale across, a public road's: its inner lane, from its centre line's middle to its lane line's, a lane (K,
  // 2026-12-02).
  const ACROSS = metresAcross(picture);
  // Its vehicles' scale: its own car's straight picture as wide as the sedan.
  const CAR_UNITS = carUnits(main, sedanFrames(main), (tile, x, y) => spritePen(sprites, tile, x, y));
  const VEHICLE_ACROSS = CAR_METRES / CAR_UNITS;
  const acrossOf = (o: CiscoHeatObject) => (VEHICLES.has(o.descriptor) ? VEHICLE_ACROSS : ACROSS);
  const outputs = new OriginalOutputs();
  const board = ciscoHeatSkies();
  const skies = new Set<string>();
  // Its planes show through its road's clear pens below the horizon too (K, 2026-12-11).
  const skyBands = new SkyBandsReport(true);
  // Its standing objects to each stage's end, each at its first frame, each a board of its descriptor's sprite at its record's scale and
  // mirroring, its pen 0 a shadow or a color as its record asks, in its stage's sprites' palette; a sprite's pixel at its
  // own size `pixel` units across, and a unit up a screen pixel's height over its width of a unit across, as its pictures
  // are drawn; a vehicle's at its own scale.
  const pixel = spritePixelUnits(main);
  const upOf = (o: CiscoHeatObject) => acrossOf(o) / PIXEL_ASPECT;
  const motion = objectMotion(main);
  // What sets off by itself as the car comes near (the balloons, the runners) is placed, a movable body (Stage MO).
  const starts = ciscoHeatStarts(main);
  // Each taxi crosses the road as a car (Stage MO-3).
  const taxi = ciscoHeatTaxi(main);
  const pictureOf = (o: CiscoHeatObject) =>
    `ciscoheat-${o.descriptor.toString(16).padStart(4, '0')}-${o.scale * 8}${o.mirrored ? '-mirrored' : ''}`;
  // Each stage's objects before its end, and those standing, which its boards draw.
  const objects = Array.from({ length: STAGES }, (_, stage) => {
    const end = stageEnd(main, stage);
    const all = ciscoHeatObjects(main, stage).filter((o) => o.position < end);
    return { all, plain: all.filter((o) => motion(o) === 'standing' || starts(o)) };
  });
  // A picture drawn with its pen 0 a shadow by one object and a color by another is two boards (`shadingNames`).
  const shading = shadingNames(
    objects.flatMap((o) => o.plain),
    pictureOf,
    (o) => o.shadows,
  );
  const boardOf = (o: CiscoHeatObject) => {
    const d = ciscoHeatDescriptor(main, o.descriptor);
    return {
      name: shading(pictureOf(o), o.shadows),
      tile: d.tile,
      across: d.across,
      down: d.down,
      xScale: o.scale,
      yScale: o.scale,
      mirrored: o.mirrored,
      shadows: o.shadows,
    };
  };
  const uses = boardUses();
  const vehicles = boardUses();
  // Its read account, a row a table: the sky's rows, then each stage's.
  const ramp = skyRamp(programOf(2), board, stagePalettes(main, 0)[1]).rows.length;
  const account: AccountRow[] = [
    accountRow({ table: "the sky's rows", read: 'R2 0x1B80', records: ramp, placed: ramp }),
  ];
  objects.forEach(({ plain }, stage) => {
    const colors = ciscoHeatSpritePalette(main, stage);
    for (const o of plain) {
      if (o.face) continue;
      const entry = colors[o.color];
      if (!entry)
        throw contractUnmet(`${nameOf(stage)}'s objects take sprite colors ${o.color} its stage loads none of`);
      (VEHICLES.has(o.descriptor) ? vehicles : uses).add(boardOf(o), stage, o.color, entry);
    }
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
  // Its pictures between the roads (flags' bit 11): each its descriptor's sprite at its record's scale across, stretched
  // down to `height` metres without mixing colors, one a descriptor, scale, height and mirroring, named by its height in
  // centimetres; baked once the courses have placed them, as BIG RUN's are.
  const faceUses = boardUses();
  const faceOf = (o: CiscoHeatObject, height: number) => {
    const board = boardOf(o);
    const metres = (board.down * SPRITE_TILE * pixel * ACROSS) / PIXEL_ASPECT;
    const mirrored = o.mirrored ? '-mirrored' : '';
    const name = `${pictureOf(o).replace(/-mirrored$/, '')}-face-${Math.round(height * 100)}cm${mirrored}`;
    return { ...board, name, yScale: height / metres };
  };
  const courses = Array.from({ length: STAGES }, (_, stage) => {
    const [id, name] = [idOf(stage), nameOf(stage)];
    const goal = stageGoal(main, stage);
    const end = stageEnd(main, stage);
    const roads = [
      roadTables(programOf(1), CISCO_HEAT_TABLES, 1, stage, end),
      roadTables(programOf(2), CISCO_HEAT_TABLES, 2, stage, end),
    ] as const;
    // Its heights from its tables, each road's levelled alike.
    const levelled = roads.map((r) => levelledRoad(r.profile, end, ACROSS));
    const read = [levelled[0]!.road, levelled[1]!.road] as const;
    const palettes = [stagePalettes(main, stage), stagePalettes(main, stage, LAST_SKY_SET)] as const;
    // Its skies: the board's (`boardSkies`) in the shown layer's colours, its ramp's last set from where a fade the
    // screen shows begins (`shownSkyFade`), laid over its ticks at FADE_KMH.
    const fade = shownSkyFade(main, stage, end);
    const skiesOf = boardSkies({
      main,
      board,
      tiles,
      road: programOf(2),
      stage,
      end,
      name: 'cisco-heat-sky',
      palettes: [palettes[0][SHOWN_SKY_LAYER], palettes[1][SHOWN_SKY_LAYER]],
      lastSet: LAST_SKY_SET,
      change: fade && { at: fade.at, metres: (fade.ticks * TICK_SECONDS * FADE_KMH) / 3.6 },
      aspect: PIXEL_ASPECT,
    });
    // The road the original puts its car on, as its course's road: its car at its road's centre at its top speed.
    const held = ciscoHeatCarRoads(main, stage, end, topSpeed(main), roadsTogether(roads[0].plan, roads[1].plan, end));
    // Its own car on that road at its start, at the centre of the lane right of the road's middle.
    const grid = [{ lateral: lanes.lanes(0).e / 2, road: held[0]!.road, position: 0 }];
    // Its right angles, each with what the original stands across the street ahead of it: a corner whose row crosses
    // that street, with no arrow board, is a T, no street drawn ahead of it.
    const angles = ciscoHeatRightAngles(main, stage).filter((a) => a.at < end);
    const widthOf = (o: CiscoHeatObject) => ciscoHeatPlace(main, o, pixel).width;
    const stands = angles.map((a, i) =>
      aheadOfCorner(objects[stage]!.plain, a.at, angles[i + 1]?.at ?? Infinity, widthOf, LIMIT_UNITS),
    );
    // Its road colors: its colour changes' steps at the car's top speed, each from where it stands.
    const colours = colourSteps(
      main,
      stage,
      ciscoHeatRightAngles(main, stage).map((a) => a.at),
      topSpeed(main),
      end,
    );
    const paletteAt = (p: number) => colours.steps.filter((step) => step.at <= p).at(-1)?.palettes ?? palettes[0];
    const corners = angles.map((a, i) => ({
      ...a,
      degrees: CORNER_DEGREES,
      ahead: !(stands[i]!.boards.length === 0 && stands[i]!.row.length > 0),
    }));
    // Where each corner's board and row stand, filled as its sprites are placed.
    const across: { at: number; boards: (number | null)[]; row: [number, number] }[] = [];
    // Why each of its standing objects its sprites do not place is not placed.
    const unplaced = new Map<CiscoHeatObject, NotPlacedReason>();
    // Its heights as laid, and its pictures between the roads: the heights of those hanging and standing, those at
    // their own size where the roads lie at one height, and where one is held at its most; its objects at their own
    // road's height apart from the course's.
    let own: ReturnType<typeof courseHeights> | undefined;
    const [hanging, standing, ownSize, capped]: [number[], number[], number[], number[]] = [[], [], [], []];
    let atOwnHeight = 0;
    // Its objects on the road the course does not take, at that road's centre and height: how many, and those standing
    // within the course's road's limits where that road lies apart from it, across or in height.
    let otherRoad = 0,
      started = 0;
    const onCourse: (string | number)[][] = [];
    // Where the road not taken is drawn to, as its sprites are given it.
    let drawnTo = Infinity;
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
      openEdges,
    } = layBoardCourse({
      id,
      name,
      planLimits: PLAN_LIMITS,
      ...VERTICAL_RULES['cisco-heat'],
      rightAngles: corners,
      acrossKinds: ACROSS_KINDS,
      roads,
      goal,
      end,
      checkpoint: stageCheckpoint(main, stage),
      // Its one scale: a position along a unit across (K, 2026-12-17).
      unit: ACROSS,
      held,
      grid,
      lanes,
      heights: (on) => (own = courseHeights(on, held, end, ACROSS, read)),
      cuts: [],
      colorChanges: colours.steps.map((step) => step.at),
      stripePeriod: STRIPE_PERIOD,
      clearGround: CITY,
      laneGround: CITY,
      // A road's picture at `p` across: its painted runs, each run's colors over a stripe's period, its material.
      runsOf: (road, r, p) => {
        const palette = paletteAt(p)[road - 1]!;
        const runs = ciscoHeatPaints(rom, nearestLine(programOf(road), r.kind));
        const one = runs.filter((x) => x.pen !== null).length === 1;
        const colorsOf = (run: (typeof runs)[number], colours = palette) =>
          Array.from({ length: STRIPE_PERIOD }, (_, phase) => {
            if (run.pen === null) return null;
            const color = colours[drawnEntry(programOf(road), road, r, phase)]![run.pen];
            if (color === undefined)
              throw contractUnmet(`${name}'s road ${road} takes a pen its palette lacks at ${p}`);
            return color;
          });
        const distinct = (colors: readonly (number | null)[]) => [
          ...new Set(colors.filter((c): c is number => c !== null)),
        ];
        // Its materials by its stage's first colors, whatever its colour changes make of them: its ground's by its
        // colors (`groundMaterial`), its edge bands outside its lanes kerbs against its surface (`isKerb`).
        const first = palettes[0][road - 1]!;
        const surface = runs.filter((x) => x.paint === 'surface').flatMap((x) => distinct(colorsOf(x, first)));
        const colored = runs.map((run) => {
          const colors = colorsOf(run);
          const kerb =
            run.paint === 'edge' &&
            isKerb(distinct(colorsOf(run, first)), surface, run.from < lanes.inside && run.to > -lanes.inside);
          const material: Material | null =
            run.pen === null
              ? null
              : one || run.paint === 'outside'
                ? groundMaterial(distinct(colorsOf(run, first)))
                : kerb
                  ? 'KERB'
                  : 'ASPHALT';
          return { run, colors, material };
        });
        // Neighbouring runs of one paint and one color along the stripe are one, of its widest run's material (where
        // a later palette paints a kerb's step as its neighbour, the kerb goes with the wider run, the steps no more
        // strips than their colors): its picture's runs laid as they are, its thin rails among them.
        const merged: { run: (typeof colored)[number]['run']; widest: (typeof colored)[number] }[] = [];
        for (const c of colored) {
          const last = merged.at(-1);
          if (
            last &&
            last.run.paint === c.run.paint &&
            (last.run.pen === null) === (c.run.pen === null) &&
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
      skies: (context) => skiesOf(context, skyBands, skies),
      // Each object's place: its road's centre, its lateral its picture's left edge, its height its picture's bottom
      // edge over its road, at its own road's height, and none past the road not taken; a hit where its
      // program meets the car with it, within its picture. Where two streets cross, what stands across the street
      // ahead stands beyond the course's limit (K, 2026-11-27): its arrow board on the street ahead where its picture
      // first lies wholly beyond it; a T's row along the far side of the street taken, each object as far from the
      // corner as it stands from the road's middle, on the course's road past the corner on the side it turns to and
      // on the street back on the other, across as the next object of its picture past it stands, none within the
      // course's limits.
      // Each taxi a crossing car, its two halves (0x5A, 0x5B) one: K's 1975 Nova in GM's Bright Yellow (K,
      // 2026-12-17), about the middle of its halves' pictures, from where its routine starts it, across at its speed
      // over its span.
      crossings: ({ station, shown1, roads: on, bend }) => {
        const halves = new Map<number, CiscoHeatObject[]>();
        for (const o of objects[stage]!.all)
          if (taxi(o)) halves.set(o.position, [...(halves.get(o.position) ?? []), o]);
        return [...halves].map(([p, pair]) => {
          if (pair.length !== 2 || pair[0]!.kind === pair[1]!.kind)
            throw new Error(`${name}: the taxi at ${p} is not one front and one back half`);
          const { from, across, span } = taxi(pair[0]!)!;
          const centre = on.original(2, p) === pair[0]!.road ? 0 : shown1.at(p);
          const left = Math.min(...pair.map((o) => o.lateral)),
            right = Math.max(...pair.map((o) => o.lateral + widthOf(o)));
          const middle = centre + (left + right) / 2;
          return {
            s: station(p),
            vehicle: 'CHEVROLET_NOVA_1975',
            palette: 'bright-yellow',
            lateral: round3(bend(p, middle) * ACROSS),
            to: round3(bend(p, middle + Math.sign(across) * span) * ACROSS),
            near: { meters: round3(from * ACROSS), along: 0, across: round3((across * ACROSS) / TICK_SECONDS), up: 0 },
          };
        });
      },
      sprites: ({ station, shown1, leavesAt, notTakenEnd, roads: on, streets, limit, bend, street }) => {
        drawnTo = Math.max(leavesAt, notTakenEnd);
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
            return place ? round1((place.p - c.at) * ACROSS) : null;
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
            const far = Math.abs(o.lateral);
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
        // Around each crossing its objects keep the original's blocks (CHF-11b): the original crosses its streets at 90°,
        // its crossing street a band of kind CROSSING_KIND records across its road, the last starting at the corner; we
        // cross at 45°. Each object before the corner keeps how far along its street it stands from the near edge of
        // that band, set as far from the near edge of the street taken's carriageway (its lanes' outer edges) where its
        // own middle's line meets it; each after the corner, as far from the far edge of the band and of the street
        // left's carriageway. So the blocks of 45° open and those of 135° close up, as the 45° draws them; one past the
        // corner on its own street's line stays on it. Its arrow boards and a T's row stand as above, and nothing after
        // a T moves.
        const block = new Map<CiscoHeatObject, { p: number; line: (p: number, x: number) => number }>();
        corners.forEach((c) => {
          const plan = roads[1].plan;
          const k = plan.findIndex((r) => r.start === c.at && r.kind === CROSSING_KIND);
          if (k < 0) return;
          let first = k;
          while (first > 0 && plan[first - 1]!.kind === CROSSING_KIND) first--;
          const band = { from: plan[first]!.start, to: plan[k + 1]?.start ?? c.at };
          for (const [half, sign] of [
            ['back', -1],
            ['ahead', 1],
          ] as const) {
            const other = streets.find((t) => t.corner.at === c.at && t.side === half);
            if (!other) continue;
            // Its own street and the one it meets, each drawn on the far side of the corner where its half is.
            const [own, meets] = sign < 0 ? (['leaves', 'takes'] as const) : (['takes', 'leaves'] as const);
            const line = (p: number, x: number) => street(c.at, own, p, x);
            const crosses = (x: number, p: number) => {
              try {
                const [a, b] = [street(c.at, meets, p, -lanes.inside), street(c.at, meets, p, lanes.inside)];
                const at = line(p, x);
                return at >= Math.min(a, b) && at <= Math.max(a, b);
              } catch {
                return false;
              }
            };
            // Where its line `x` first meets the other street's carriageway, coming from the far end of its half.
            const [far, near] = sign < 0 ? [other.from, 2 * c.at - other.from] : [other.to, 2 * c.at - other.to];
            const edgeOf = (x: number) => {
              if (crosses(x, far)) return null;
              for (let out = far, p = far - sign * BLOCK_STEP; sign * (p - near) >= 0; p -= sign * BLOCK_STEP) {
                if (!crosses(x, p)) {
                  out = p;
                  continue;
                }
                let inn = p;
                while (Math.abs(inn - out) > 1) {
                  const m = (inn + out) / 2;
                  if (crosses(x, m)) inn = m;
                  else out = m;
                }
                return inn;
              }
              return null;
            };
            for (const o of objects[stage]!.plain) {
              if (o.face || moved.has(o) || sign * (o.position - c.at) <= 0) continue;
              if (o.position < other.from || o.position > other.to) continue;
              const edge = edgeOf(centreOf(o.road, o.position) + o.lateral + widthOf(o) / 2);
              if (edge === null) continue;
              const p = sign < 0 ? edge - (band.from - o.position) : edge + (o.position - band.to);
              block.set(o, { p, line: sign * (p - c.at) < 0 ? line : bend });
            }
          }
        });
        // A picture between the roads at its road's centre and its lateral, from the course's height to the other
        // road's, their difference rounded to `FACE_STEP` and at most `FACE_MOST` times its picture's own height:
        // hanging from the course's road where the other lies lower, standing on it where higher; at its own size, as
        // the original draws it where the two roads' rows meet, where it rounds to nothing (K, 2026-12-12). It has
        // no body.
        const faceAt = (o: CiscoHeatObject) => {
          const p = o.position;
          const road: RoadNumber = on.original(2, p) === o.road ? 2 : 1;
          const apart = own!.rise(1, p) + own!.rise(2, p);
          const place = ciscoHeatPlace(main, o, pixel);
          const size = place.drawnHeight * upOf(o);
          const face = faceHeight(apart, size);
          const height = face.height === 0 ? size : face.height;
          if (face.height === 0) ownSize.push(p);
          if (face.capped) capped.push(p);
          (face.hanging ? hanging : standing).push(height);
          const sprite = faceOf(o, height);
          faceUses.add(sprite, stage, o.color, ciscoHeatSpritePalette(main, stage)[o.color]!);
          return {
            s: station(p),
            image: sprite.name,
            palette: faceUses.paletteOf(sprite.name, stage, o.color),
            lateral: bend(p, (road === 2 ? 0 : shown1.at(p)) + o.lateral) * ACROSS,
            groundOffset: face.hanging ? -height : 0,
            body: null,
          };
        };
        return objects[stage]!.plain.flatMap((o): BoardSprite[] => {
          if (o.face) return [faceAt(o)];
          const to = moved.get(o);
          // On the street ahead of a corner, which the course does not take, where no place beyond its limit is.
          if (to === null) {
            unplaced.set(o, 'off-course');
            return [];
          }
          const blocked = block.get(o);
          const p = to?.p ?? blocked?.p ?? o.position;
          const road: RoadNumber = on.original(2, p) === o.road ? 2 : 1;
          // Past the road not taken's end.
          if (!to && road === 1 && p >= leavesAt && p >= notTakenEnd) {
            unplaced.set(o, 'off-course');
            return [];
          }
          const place = ciscoHeatPlace(main, o, pixel);
          // At its own road's height: the course's where the course takes it, the other road's where it lies apart
          // from it (K, 2026-12-11).
          const rise = own!.rise(o.road, p);
          if (Math.abs(rise) > PARTED) atOwnHeight++;
          const lift = place.bottom * upOf(o) + rise;
          const scale = acrossOf(o);
          if (!to && o.road !== on.course(p)) {
            otherRoad++;
            const centre = road === 2 ? 0 : shown1.at(p);
            const driven = on.original(2, p) === on.course(p) ? 0 : shown1.at(p);
            const [left, right] = [centre + o.lateral, centre + o.lateral + place.width];
            if (
              (Math.abs(centre - driven) > 1 || Math.abs(rise) > PARTED) &&
              left < driven + LIMIT_UNITS &&
              right > driven - LIMIT_UNITS
            )
              onCourse.push([p, `0x${o.descriptor.toString(16)}`, o.road, o.lateral, round1(rise)]);
          }
          const board = boards.get(boardOf(o).name);
          // A sprite of its shadow alone, which draws no board.
          if (!board) {
            unplaced.set(o, 'empty');
            return [];
          }
          // A hit within its picture's columns, as the course format holds a solid part, where the original meets it:
          // where it stands, as it meets the car where it draws it (M 0xE824), but on a road that lies apart in height
          // from the car's, which it meets only on the car's road (M 0xE83C: STAGE 5's 421,908 to 492,700); none
          // where K's table passes the car through it.
          const meets = (to || o.road === on.course(p) || Math.abs(rise) <= PARTED) &&
            !spriteTable().get(tableKey(board.name))?.noBody &&
            place.meets && {
              from: Math.max(place.meets.from, 0),
              to: Math.min(place.meets.to, place.width),
            };
          // One that sets off by itself is a movable body on its lateral as wide as its picture, level at its
          // routine's speeds from where its routine starts it.
          const start = starts(o);
          if (start) started++;
          return [
            {
              s: station(p),
              image: board.name,
              palette: paletteOf(o, stage),
              // A vehicle at its own scale about its picture's middle, laid at the scale across.
              lateral:
                (to ? to.lateral : (blocked?.line ?? bend)(p, (road === 2 ? 0 : shown1.at(p)) + o.lateral)) * ACROSS +
                (place.width / 2) * (ACROSS - scale),
              groundOffset: lift,
              body: start
                ? Math.min(place.width * scale, board.width)
                : meets && meets.to > meets.from
                  ? [{ across: ((meets.from + meets.to) / 2) * scale, width: (meets.to - meets.from) * scale }]
                  : null,
              // A puddle (0x55B0, 0x55BC) is water or oil a tire treads (Stage TR).
              ...(PUDDLES.includes(o.descriptor) && { tread: PUDDLE_MATERIALS.get(paletteOf(o, stage))! }),
              ...(start && {
                thrown: true as const,
                near: {
                  meters: start.from * ACROSS,
                  // A speed along at its speed's reading of a position, as its car's (K, 2026-12-17).
                  along: (start.along * positionMetres(main)) / TICK_SECONDS,
                  across: (start.across * ACROSS) / TICK_SECONDS,
                  up: 0,
                },
              }),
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
      ...tally(objects[stage]!.all, (o) =>
        motion(o) === 'moving' && !starts(o) && !taxi(o) ? 'moving' : (unplaced.get(o) ?? 'placed'),
      ),
    });
    // A taxi's two halves are placed as one crossing car.
    if (objectRow.placed !== placed.length + objects[stage]!.all.filter((o) => taxi(o)).length)
      throw new Error(`${name}: ${placed.length} objects placed, ${objectRow.placed} counted`);
    // Its colour changes along it, each placed where the car takes it before the end, its steps where any changes a
    // color.
    const colourRow = accountRow({
      table: `the colour changes, ${name}`,
      read: 'M 0xF00A',
      ...tally(colours.changes, (c) => (colours.taken.includes(c) ? 'placed' : 'off-course')),
    });
    account.push(objectRow, ...skyAccount(main, board, stage, end), colourRow);
    // Where its two roads part, how far apart in height their tables lay them, metres.
    const apartOver = (from: number, to: number) => {
      let most = 0;
      for (let p = from; p <= to; p += 64) most = Math.max(most, heights.apart(p) * 1);
      return round1(most);
    };
    return {
      course: `courses/${id}.course.json`,
      name,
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
      // Its heights: each road's unmarked pieces, where and the angle each is levelled by, degrees; how far apart.
      heights: {
        pieces: levelled.map((l) => l.pieces.map((p) => [p.from, p.to, round3((p.angle * 180) / Math.PI)])),
        apart: apartOver(0, end),
      },
      // The road its car is on: each stretch's road, from, to and what puts the car on it.
      carRoads: held.map((h) => [h.road, h.from, h.to, h.cause]),
      // Where the course follows road 1 from, and where the other road is the road not taken from.
      follows: taken.switchAt < Infinity ? [1, taken.switchAt] : [2, 0],
      notTaken: leavesAt < Infinity ? leavesAt : null,
      // Its right angles' turns: where, to which side, at what angle, how long and of what radius, metres; and the
      // streets drawn where two cross, from where to where along the course, metres.
      corners: plan.p.turns.flatMap((t) => {
        const corner = ciscoHeatRightAngles(main, stage).find((a) => t.from <= a.at && a.at <= t.to);
        if (!corner) return [];
        const length = (t.to - t.from) * ACROSS;
        return [[corner.at, corner.side, round1(length), round1(length / Math.abs(t.turn))]];
      }),
      streets: streets.map((t) => [
        t.corner.at,
        t.side,
        round1(station(t.from)),
        round1(station(t.to)),
        ...(t.plain ? [round1(station(t.plain.from)), round1(station(t.plain.to))] : []),
      ]),
      // What stands across each such corner's street ahead: how far on its board stands, metres, and its row's objects
      // placed and not.
      across,
      // Its objects: placed, their hits, and where their pictures' bottom edges lie over their roads, metres: at 10, 50
      // and 90 %, and how many above 1 m (those not placed are its account's).
      objects: {
        placed: placed.length,
        hits: placed.filter((t) => t.body).length,
        bottoms: bottoms(objects[stage]!.plain.map((o) => o.height * upOf(o))),
        atOwnHeight,
        otherRoad,
        started,
        onCourse,
      },
      // Where its roads part in height, and the road the course does not take is not pictured: from, to, the road the
      // course takes, the other road's height over it least and most, metres, and how far apart their centres lie
      // across, least and most, metres, where the road not taken is drawn, sampled every `PARTED_STEP` positions.
      parted: heights.parted.map((g) => {
        const [over, across]: [number[], number[]] = [[], []];
        for (let p = g.from; p < g.to; p += PARTED_STEP) {
          over.push(own!.rise(1, p) + own!.rise(2, p));
          if (p < drawnTo) across.push(Math.abs(plan.beside.lateralAt(p)) * ACROSS);
        }
        const span = (v: number[]) => (v.length ? [round1(Math.min(...v)), round1(Math.max(...v))] : [null, null]);
        return [g.from, g.to, taken.course(g.from), ...span(over), ...span(across)];
      }),
      // Where its road is open at a side, its far view showing below the horizon: from, to and the side.
      openEdges: openEdges.map((e) => [e.from, e.to, e.side < 0 ? 'left' : 'right']),
      // Its pictures between the roads: how many, those hanging and standing, their heights least, median and most,
      // where one is at its own size and where one is held at its most.
      faces: {
        count: objects[stage]!.plain.filter((o) => o.face).length,
        hanging: hanging.length,
        standing: standing.length,
        heights: spread([...hanging, ...standing]),
        ownSize,
        capped,
      },
      skies: skyKnots.map((k) => ({ at: round1(k.s), image: k.image, transition: round1(k.transition) })),
    };
  });
  // Its pictures between the roads' boards, baked from every course's.
  const faceBoards = zoomBoards(sprites, faceUses.uses(), pixel * ACROSS, 1 / PIXEL_ASPECT, { terrain: true });
  for (const b of faceBoards) outputs.file(b.image.path, b.image.bytes);
  skyBands.write(outputs);
  return {
    outputs,
    report: {
      positionMetres: Number(positionMetres(main).toPrecision(6)),
      carUnits: round1(CAR_UNITS),
      acrossMetres: Number(ACROSS.toPrecision(6)),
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
