/**
 * BIG RUN's conversion ([BIG RUN road data](../../../docs/big-run-road-data.md#its-conversion)): its six courses, each
 * its stage from its start to as far past its goal as its objects are drawn, laid as the board's (`jaleco/board-course`), its heights,
 * pictures, colors, materials, skies and objects as its programs give them.
 */
import { instruction, word } from '../cpu/program-words.js';
import { contractUnmet } from '../shared/conversion-errors.js';
import { round1, round3, OriginalOutputs, type Conversion } from '../shared/conversion.js';
import { groundMaterial, isKerb } from '../shared/ground-material.js';
import { accountRow, readAccount, tally, type AccountRow, type NotPlacedReason } from '../shared/read-account.js';
import type { Profile } from '../shared/road-profile.js';
import type { Material } from '../shared/road-surface.js';
import type { RomSet } from '../shared/rom-set.js';
import { lensRatio } from '../shared/screen-pieces.js';
import { shadingNames } from '../shared/sprite-rules.js';
import { THROWN, VERTICAL_RULES } from '../shared/shared-constants.js';
import { SkyBandsReport } from '../shared/sky-baking.js';
import { lanesOverTwoRoads } from '../shared/two-roads.js';
import { faceHeight, layBoardCourse, PARTED, partedStretches, type BoardCourseRoads } from '../jaleco/board-course.js';
import { zoomBoards, boardUses } from '../jaleco/zoom-boards.js';
import {
  bigRunDescriptor,
  bigRunHits,
  bigRunPieces,
  bigRunStarts,
  bigRunObjects,
  drawnAhead,
  hitEffects,
  NOT_MET_ON_ROAD_2,
  objectZoom,
  NOT_MET_PRIORITY_ON_ROAD_2,
  objectDrawing,
  objectPriority,
  ownCarPoint,
  ownCarUnits,
  spritePalette,
  type BigRunObject,
  type ObjectPriority,
} from './big-run-objects.js';
import { SPRITE_TILE, spritePen } from '../jaleco/zoom-sprites.js';
import { BIG_RUN_SKIES, STAGES } from './big-run-backgrounds.js';
import { boardSkies } from '../jaleco/ms1-skies.js';
import {
  nearestLine,
  rowEntry,
  SKY_ENTRIES,
  roadColourSteps,
  skyChangeAt,
  stagePalettes,
  STRIPE_PERIOD,
  stripes,
  townEnd,
  type LayerPalette,
} from './big-run-road-picture.js';
import { lineRuns, metresAcross, paintedRuns, roadPictureOf } from '../jaleco/road-lines.js';
import {
  assembleBigRunMain,
  assembleBigRunRoadCpu,
  assembleBigRunSprites,
  BIG_RUN_ROAD_ROMS,
  BIG_RUN_TILE_ROMS,
  concatenated,
} from './big-run-rom.js';
import {
  PLAN_LIMITS,
  bigRunCarRoads,
  bigRunProfile,
  bigRunRoadTables,
  positionMetres,
  stageCheckpoint,
  stageGoal,
  stageGrid,
  TICK_SECONDS,
} from './big-run-road.js';
import { type HeldStretch, type RoadNumber } from '../jaleco/road-tables.js';
import { roadsTogether } from '../jaleco/road-plan.js';

export const BIG_RUN_CONVERSION_VERSION = 28;

/**
 * The course's heights, metres, `f` times its roads' profiles: the profile of the road it takes (`taken.course`: the
 * held road where the original holds the car on one, P elsewhere), each road's bends and kinks within the stretches the
 * course takes it over, a kink where it changes road by the two grades' difference there; how far apart the original's
 * two roads lie, where they part (more than `PARTED` metres apart, sampled every `PARTED_STEP` positions; K,
 * 2026-12-11, 2026-12-12), and how far road `road` lies above the road the course takes (`rise`).
 */
function courseHeights(
  taken: BoardCourseRoads,
  held: readonly HeldStretch[],
  end: number,
  metres: number,
  f: number,
  roads: readonly [Profile, Profile],
) {
  const switches = [...new Set([...held.flatMap((h) => [h.from, h.to]), taken.switchAt])]
    .filter((p) => p > 0 && p < end)
    .sort((a, b) => a - b)
    .filter((p) => taken.course(p - 1) !== taken.course(p));
  const stretches = [0, ...switches].map((from, k) => ({ from, to: switches[k] ?? end, road: taken.course(from) }));
  const bends = stretches.flatMap(({ from, to, road }) =>
    roads[road - 1]!.bends.flatMap((b) => {
      const [a, z] = [Math.max(b.from, from), Math.min(b.to, to)];
      return z > a ? [{ from: a, to: z, curvature: (b.curvature * f) / metres }] : [];
    }),
  );
  const kinks = [
    ...stretches.flatMap(({ from, to, road }) =>
      roads[road - 1]!.kinks.filter((k) => (k.at > from || (k.at === 0 && from === 0)) && k.at < to),
    ),
    ...switches.flatMap((p) => {
      const change = roads[taken.course(p) - 1]!.grade(p + 1e-6) - roads[taken.course(p - 1) - 1]!.grade(p - 1e-6);
      return change === 0 ? [] : [{ at: p, change }];
    }),
  ]
    .map((k) => ({ at: k.at, change: k.change * f }))
    .sort((a, b) => a.at - b.at);
  const apart = (p: number) => Math.abs(roads[0].height(p) - roads[1].height(p)) * f * metres;
  return {
    bends,
    kinks,
    apart,
    parted: partedStretches(apart, end),
    rise: (road: RoadNumber, p: number) =>
      (roads[road - 1]!.height(p) - roads[taken.course(p) - 1]!.height(p)) * f * metres,
  };
}

/** Its courses' names, a stage each (K, 2026-11-09). */
const NAMES = Object.freeze([
  'STARTING RUN',
  'SPECIAL STAGE 1',
  'SPECIAL STAGE 2',
  'SPECIAL STAGE 3',
  'SPECIAL STAGE 4',
  'VICTORY RUN',
]);
const idOf = (name: string) => `big-run-${name.toLowerCase().replace(/ /g, '-')}`;

/**
 * Its own car, a Peugeot 405 Turbo 16 Grand Raid: its straight picture (`ownCarUnits`) 1.76 m wide (Ultimatecarpage),
 * its vehicles' scale.
 */
const CAR_METRES = 1.76;

/**
 * Its standing vehicles' descriptors, by their pictures: two wrecks, a car and a truck, and its service trucks, which
 * keep their size at its own car's scale, only their places across laid at its scale across, as CISCO HEAT's (K,
 * 2026-12-02).
 */
const VEHICLES: ReadonlySet<number> = new Set([0x1164, 0x1170, 0x1308, 0x1314, 0x1320, 0x132c]);

/** Its screen: 224 rows shown at 4:3 of 256 columns, a pixel 7/6 as wide as high. */
const SCREEN_ROWS = 224;
const PIXEL_ASPECT = 7 / 6;
/**
 * Its eye's focal length, pixels: a row's depth z and scale s (R1's tables at 0x1ADC and 0x1B9A, s 16,384 a pixel a
 * unit) keep (z + F) × s = F × 16,384; the slice whose scale is nearest half gives F.
 */
function focalRows(road1: Uint8Array) {
  const at = (k: number) =>
    [
      road1[0x1adc + 2 * k]! * 256 + road1[0x1adc + 2 * k + 1]!,
      road1[0x1b9a + 2 * k]! * 256 + road1[0x1b9a + 2 * k + 1]!,
    ] as const;
  let k = 0;
  while (at(k)[1] > 0x2000) k++;
  const [z, s] = at(k);
  return (z * s) / (0x4000 - s);
}

/** The material beneath a clear run, which shows no ground: the desert's. */
const CLEAR_GROUND: Material = 'SAND';
/** The ramp's sets: the first, and the last its change fades to. */
const LAST_SKY_SET = 15;
/** The sky's change: two of its entries a call, a call a tick, through its 16 sets (M 0xBC66 to 0xBCD6). */
const SKY_FADE_TICKS = 48;
/** The speed a sky's change is laid at, km/h: its fade's ticks laid over the road a car covers at it. */
const FADE_KMH = 200;

/**
 * A sprite's pixel at its descriptor's scale 128, units across: the objects' zoom at distance d (M 0xAB28: the table at
 * 0x11DE00, a word a position, its low byte the zoom, 128 a tile's own size) over the road's pixels a unit there,
 * 600 ÷ (d + 600) ([its camera](../../../docs/big-run-road-data.md#its-camera)), at the nearest distance, 0, where the
 * table's whole numbers round its 153,000 ÷ (d + 600) least.
 */
function spritePixelUnits(main: Uint8Array) {
  return (nearestZoom(main) & 0xff) / 128;
}

/** The objects' zoom at the nearest distance, 0, the word the course's objects are drawn at (`objectZoom`). */
function nearestZoom(main: Uint8Array) {
  const [high, low] = instruction(main, 0xab28, [0x43f9, null, null], "the objects' zoom (lea)");
  return word(main, high * 0x10000 + low);
}
/** An object's flags: mirrored (bit 8, M 0xB186). */
const MIRRORED = 0x100;
/** A screen pixel's height over its width: 256 × 224 shown at 4:3. */
const SCREEN_PIXEL_HEIGHT = 6 / 7;

/** An object's flags' bit 15: its lateral and height drawn by its own rule. */

/** BIG RUN's courses from its ROM set. */
export function bigRunCourses(set: RomSet) {
  const main = assembleBigRunMain(set);
  const cpus = [assembleBigRunRoadCpu(set, 0), assembleBigRunRoadCpu(set, 1)] as const;
  const programOf = (road: RoadNumber) => cpus[road - 1]!;
  const rom = concatenated(set, BIG_RUN_ROAD_ROMS);
  const tiles = [concatenated(set, BIG_RUN_TILE_ROMS[0]!), concatenated(set, BIG_RUN_TILE_ROMS[1]!)] as const;
  const outputs = new OriginalOutputs();
  // Its town's picture, whose lanes its two roads keep wherever they go (K, 2026-11-11).
  const town = paintedRuns(lineRuns(rom, nearestLine(programOf(2), 2, 0, 0, true)));
  const picture = roadPictureOf(town);
  const lanes = lanesOverTwoRoads(picture);
  // Each stage's end, past its goal as far as its objects are drawn ahead of the car, so that what the original shows
  // past the goal from before it is laid (K, 2026-12-18); and its tables to it, each road's last record laid on to it.
  const ahead = drawnAhead(main);
  const stages = Array.from({ length: STAGES }, (_, stage) => {
    const goal = stageGoal(main, stage);
    const end = goal + ahead;
    return {
      stage,
      goal,
      end,
      roads: [bigRunRoadTables(programOf(1), 1, stage, end), bigRunRoadTables(programOf(2), 2, stage, end)] as const,
    };
  });
  // Its heights' factor, as every 3D road's (K, 2026-12-16): its lens ratio; its grades past its limit the vertical
  // curves' rule holds.
  const f = lensRatio(focalRows(cpus[0]), SCREEN_ROWS);
  const skies = new Set<string>();
  // Its planes show through its road's clear pens below the horizon too (K, 2026-12-11).
  const skyBands = new SkyBandsReport(true);
  const account: AccountRow[] = [];
  const sprites = assembleBigRunSprites(set);
  const carUnits = ownCarUnits(main, (tile, x, y) => spritePen(sprites, tile, x, y));
  const carPoint = ownCarPoint(main, (tile, x, y) => spritePen(sprites, tile, x, y));
  const hitOf = bigRunHits(main);
  const effectOf = hitEffects(main);
  const priorityOf = objectPriority(main);
  // Its scale across, a public road's (K, 2026-12-16): its middle lane, between its lane lines' middles, a lane.
  const ACROSS = metresAcross(picture);
  // Its vehicles' scale: its own car's straight picture as wide as its car.
  const VEHICLE_ACROSS = CAR_METRES / carUnits;
  const acrossOf = (o: BigRunObject) => (VEHICLES.has(o.descriptor) ? VEHICLE_ACROSS : ACROSS);
  // A unit up, metres: a screen pixel's height over its width of a unit across, as the pictures are drawn.
  const UP = ACROSS * SCREEN_PIXEL_HEIGHT;
  const upOf = (o: BigRunObject) => acrossOf(o) * SCREEN_PIXEL_HEIGHT;
  // An object's scales across and down (1 a sprite's own size): its descriptor's (128 its own size) times the zooms its
  // flags draw it at over the objects' zoom (`objectZoom`), both at the nearest distance; and those zooms where they
  // are not the objects' own.
  const zoom = nearestZoom(main);
  const [zoomAcross, zoomDown] = [zoom >> 8, zoom & 0xff];
  const scalesOf = (o: BigRunObject) => {
    const d = bigRunDescriptor(main, o.descriptor);
    const drawn = objectZoom(main, o, zoom);
    return {
      across: (d.xScale / 128) * (drawn.across / zoomAcross),
      down: (d.yScale / 128) * (drawn.down / zoomDown),
      zoomed: drawn.across !== zoomAcross || drawn.down !== zoomDown ? drawn : null,
    };
  };
  // An object's sprite's drawn height, units up: its rows of tiles at its scale down.
  const drawnUnits = (o: BigRunObject) =>
    bigRunDescriptor(main, o.descriptor).down * SPRITE_TILE * spritePixelUnits(main) * scalesOf(o).down;
  // A sprite's pixel at scale 128, metres: its zoom at a distance over the road's pixels a unit there (M 0x11DE00).
  const unitMetres = spritePixelUnits(main) * ACROSS;
  const unitOf = (o: BigRunObject) => spritePixelUnits(main) * acrossOf(o);
  // An object's sprite's width, units across.
  const widthUnits = (o: BigRunObject) =>
    bigRunDescriptor(main, o.descriptor).across * SPRITE_TILE * spritePixelUnits(main) * scalesOf(o).across;
  // Each stage's objects its course lays (before its end, each the program draws where its record puts it: `notLaid`).
  // Why an object is not placed where it is not: moved by the program, or a picture drawn far off in place of the
  // pieces near at its place, which are placed (`objectDrawing`). A picture its kind's routine picks stands as its
  // first, one that breaks where the car meets it as it stands. One of its own height or lateral rule (bit 15) is placed
  // as any other, its height and lateral all shrunk with the road's, as the program draws them where the car meets it.
  const drawing = objectDrawing(main);
  const notLaid = (o: BigRunObject): NotPlacedReason | null => {
    if (o.face) return null;
    const d = drawing(o);
    return d === 'far' ? 'effect' : null;
  };
  const laid = stages.map(({ stage, end }) =>
    bigRunObjects(main, stage).filter((o) => !notLaid(o) && o.position < end),
  );
  // Its objects' boards: one a descriptor, zoom and mirroring over every stage, one at a zoom not the objects' own named
  // by it (`-zoom<across>`, `-zoom<across>x<down>` where they differ), its pen 0 a shadow or a color as its record
  // asks (M 0xB52A), a palette each set of its colors a stage's sprites' palette gives the entry its objects take; a
  // picture drawn both ways two boards, the one of color `-unshaded` (`shadingNames`).
  const zoomName = (o: BigRunObject) => {
    const z = scalesOf(o).zoomed;
    return !z ? '' : z.across === z.down ? `-zoom${z.across}` : `-zoom${z.across}x${z.down}`;
  };
  const pictureOf = (o: BigRunObject) =>
    `bigrun-${o.descriptor.toString(16).padStart(4, '0')}${zoomName(o)}${(o.flags & MIRRORED) !== 0 ? '-mirrored' : ''}`;
  const shading = shadingNames(laid.flat(), pictureOf, (o) => o.shadow);
  const unshaded = (o: BigRunObject) => (shading(pictureOf(o), o.shadow) === pictureOf(o) ? '' : '-unshaded');
  const boardOf = (o: BigRunObject) => {
    const d = bigRunDescriptor(main, o.descriptor);
    return {
      name: pictureOf(o) + unshaded(o),
      tile: d.tile,
      across: d.across,
      down: d.down,
      xScale: scalesOf(o).across,
      yScale: scalesOf(o).down,
      mirrored: (o.flags & MIRRORED) !== 0,
      shadows: o.shadow,
    };
  };
  // An object's body (K, 2026-12-12: the original's two tables), where one of its descriptor's states stops the car or
  // slows it to a stop (`hitEffects`): fixed where one stops it, else one that breaks (`slows`, K 2026-12-19); one that
  // only shakes it, which the original's car drives through, is passable and has none (K, 2026-11-13). Its body is its
  // box across at its picture's scale from its picture's left edge, where the car's point reaches its box down at its
  // height and the program meets it on the road the course takes there.
  type Unmet = 'no-states' | 'passable' | 'no-width' | 'above-car' | 'road-2';
  const bodyOf = (
    o: BigRunObject,
    stage: number,
    takes: RoadNumber,
  ): { body: { across: number; width: number }[] | null; unmet?: Unmet } => {
    const hit = hitOf(o.descriptor);
    if (!hit || hit.states.every((s) => s === 0)) return { body: null, unmet: 'no-states' };
    if (!hit.states.some((s) => s && effectOf(s) === 'stop') && !slows(o)) return { body: null, unmet: 'passable' };
    const [left, width] = hit.across;
    if (width === 0) return { body: null, unmet: 'no-width' };
    const d = bigRunDescriptor(main, o.descriptor);
    const down = spritePixelUnits(main) * scalesOf(o).down;
    const [top, height] = hit.down;
    const [boxTop, boxBottom] = [o.height - top * down, o.height - (top + height) * down];
    // A picture between the roads is drawn down from one road's row to the other's: its box reaches the car's point.
    if (!o.face && !(boxBottom < carPoint.point && carPoint.point < boxTop + carPoint.reach))
      return { body: null, unmet: 'above-car' };
    if (takes === 2) {
      if (o.descriptor === NOT_MET_ON_ROAD_2) return { body: null, unmet: 'road-2' };
      const leaves = (q: ObjectPriority): number[] =>
        typeof q === 'number'
          ? [q]
          : q.test === 'carOnRoad1'
            ? leaves(q.no)
            : q.test === 'word416Is25'
              ? leaves(q.no)
              : [...leaves(q.yes), ...leaves(q.no)];
      if (leaves(priorityOf(o, stage, o.position)).every((q) => q === NOT_MET_PRIORITY_ON_ROAD_2))
        return { body: null, unmet: 'road-2' };
    }
    const pixel = unitOf(o) * scalesOf(o).across;
    const from = (o.flags & MIRRORED) !== 0 ? d.across * SPRITE_TILE - left - width : left;
    return { body: [{ across: (from + width / 2) * pixel, width: width * pixel }] };
  };
  const uses = boardUses();
  const vehicles = boardUses();
  const usesOf = (o: BigRunObject) => (VEHICLES.has(o.descriptor) ? vehicles : uses);
  // Its pictures between the roads (bit 14 on road 2): each its descriptor's sprite at its own scale across, stretched
  // down to `height` metres without mixing colors (as chosen lines shrink a picture), one a descriptor, height and
  // mirroring, named by its height in centimetres; baked once the courses have placed them.
  const faceUses = boardUses();
  const faceOf = (o: BigRunObject, height: number) => {
    const sprite = boardOf(o);
    const rows = sprite.down * SPRITE_TILE * unitMetres * SCREEN_PIXEL_HEIGHT;
    const mirrored = sprite.mirrored ? '-mirrored' : '';
    const face = `bigrun-${o.descriptor.toString(16).padStart(4, '0')}${zoomName(o)}-face-${Math.round(height * 100)}cm`;
    const name = `${face}${mirrored}${unshaded(o)}`;
    return { ...sprite, name, yScale: height / rows };
  };
  // The pieces an object that breaks throws (`bigRunPieces`): each its descriptor's sprite at its own size, its pen 0 a
  // shadow, drawn in its object's palette entry; named by its object's board, so that they take its palettes' names.
  const pieces = bigRunPieces(main);
  const starts = bigRunStarts(main);
  const pieceBoards = (o: BigRunObject) =>
    pieces.map((offset, k) => {
      const d = bigRunDescriptor(main, offset);
      return {
        name: `${boardOf(o).name}-piece${k + 1}`,
        tile: d.tile,
        across: d.across,
        down: d.down,
        xScale: 1,
        yScale: 1,
        mirrored: false,
        shadows: true,
      };
    });
  // An object whose states slow the car to a stop but none stops it breaks where the car meets it, as what breaks
  // does (K, 2026-12-19: the original's car only slows, its picture whole).
  const slows = (o: BigRunObject) => {
    const states = hitOf(o.descriptor)?.states ?? [];
    return (
      !o.face && states.some((s) => s && effectOf(s) === 'slow') && !states.some((s) => s && effectOf(s) === 'stop')
    );
  };
  const breaks = (o: BigRunObject) => !o.face && drawing(o) === 'breaks';
  // What breaks weighs as its box's face, metres across times up (its picture's where its box is 0 wide or high), at
  // one density: the one at which what the program breaks weighs, at its faces' median, the originals' mass (`THROWN`).
  const boxFace = (o: BigRunObject) => {
    const hit = hitOf(o.descriptor);
    const [across, down] = [hit?.across[1] ?? 0, hit?.down[1] ?? 0];
    const width = across > 0 ? across * unitOf(o) * scalesOf(o).across : widthUnits(o) * acrossOf(o);
    const height = down > 0 ? down * spritePixelUnits(main) * scalesOf(o).down * upOf(o) : drawnUnits(o) * upOf(o);
    return width * height;
  };
  const brokenFaces = laid
    .flat()
    .filter(breaks)
    .map(boxFace)
    .sort((a, b) => a - b);
  if (!brokenFaces.length) throw new Error('BIG RUN breaks none of its objects to weigh what breaks by');
  const density = THROWN.massKilograms / brokenFaces[Math.floor(brokenFaces.length / 2)]!;
  const massOf = (o: BigRunObject) => round1(density * boxFace(o));
  // The boards of what breaks: every object drawing one gives its pieces its palette, as it gives the board.
  const breaking = new Set(
    laid
      .flat()
      .filter((o) => breaks(o) || slows(o))
      .map((o) => boardOf(o).name),
  );
  for (const { stage } of stages) {
    const colors = spritePalette(main, stage);
    for (const o of laid[stage]!) {
      if (o.face) continue;
      const entry = colors[o.color];
      if (!entry)
        throw contractUnmet(`${NAMES[stage]}'s objects take sprite colors ${o.color} its stage loads none of`);
      usesOf(o).add(boardOf(o), stage, o.color, entry);
      if (breaking.has(boardOf(o).name))
        for (const piece of pieceBoards(o)) usesOf(o).add(piece, stage, o.color, entry);
    }
  }
  const boards = new Map(
    [
      ...zoomBoards(sprites, uses.uses(), unitMetres, SCREEN_PIXEL_HEIGHT),
      ...zoomBoards(sprites, vehicles.uses(), spritePixelUnits(main) * VEHICLE_ACROSS, SCREEN_PIXEL_HEIGHT),
    ].map((b) => [b.name, b]),
  );
  for (const b of boards.values()) outputs.file(b.image.path, b.image.bytes);
  const courses = stages.map(({ stage, goal, end, roads: [road1, road2] }) => {
    const name = NAMES[stage]!;
    const id = idOf(name);
    const town0 = stage === 0 ? townEnd(programOf(2), 2) : 0;
    const inTown = (p: number) => p < town0;
    // The road the original puts its car on, its car at its road's centre: the course's road (K, 2026-12-12).
    const grid = stageGrid(main, stage);
    const held = bigRunCarRoads(main, stage, end, grid[0]!.road, roadsTogether(road1!.plan, road2!.plan, end));
    const profiles = [bigRunProfile(road1.profile, end), bigRunProfile(road2.profile, end)] as const;
    // A road's palette, its layer's (road 1 the first road CPU's), by its stage and sky's set.
    const palettes = [stagePalettes(main, stage), stagePalettes(main, stage, LAST_SKY_SET)] as const;
    // Its road colors as its colour changes lay them along it, a step each round of its entries, at FADE_KMH.
    const colourSteps = roadColourSteps(main, stage, (FADE_KMH / 3.6) * (TICK_SECONDS / ACROSS), end);
    const paletteAt = (p: number) => colourSteps.filter((step) => step.at <= p).at(-1)?.palettes ?? palettes[0];
    // Its objects up to its end: those the program draws where their records put them; the others (`notLaid`) are not
    // placed (counted).
    const objects = bigRunObjects(main, stage).filter((o) => o.position < end);
    const plain = objects.filter((o) => !notLaid(o));
    const unplaced = new Map<BigRunObject, NotPlacedReason>();
    const stripeOf = [stripes(programOf(1), 1), stripes(programOf(2), 2)] as const;
    // Its skies: the board's (`boardSkies`), its ramp's last set from where its change begins, where it changes its
    // ramp's colors, over its fade at FADE_KMH.
    const skyRecord = skyChangeAt(main, stage);
    const [first, last] = SKY_ENTRIES;
    const rampChanges = Array.from(
      { length: last - first + 1 },
      (_, e) => palettes[0][1][first + e]!.join() !== palettes[1][1][first + e]!.join(),
    ).some(Boolean);
    const skiesOf = boardSkies({
      main,
      board: BIG_RUN_SKIES,
      tiles,
      road: programOf(2),
      stage,
      end,
      name: 'big-run-sky',
      palettes: [palettes[0][1], palettes[1][1]],
      lastSet: LAST_SKY_SET,
      change: rampChanges ? { at: skyRecord, metres: (SKY_FADE_TICKS * TICK_SECONDS * FADE_KMH) / 3.6 } : null,
      aspect: PIXEL_ASPECT,
    });
    // Its heights as laid, for its objects each at its own road's height.
    let own: ReturnType<typeof courseHeights> | undefined;
    let takes: ((p: number) => RoadNumber) | undefined;
    const unmet = new Map<string, number>();
    let atOwnHeight = 0,
      broken = 0,
      slowing = 0,
      started = 0;
    // Its pictures between the roads' heights as placed, hanging and standing, and where one is held at its most.
    const [hanging, standing, capped]: [number[], number[], number[]] = [[], [], []];
    const { laid, plan, path, station, placed, skyKnots, heights, openEdges } = layBoardCourse({
      id,
      name,
      planLimits: PLAN_LIMITS,
      ...VERTICAL_RULES['big-run'],
      roads: [road1, road2],
      goal,
      end,
      checkpoint: stageCheckpoint(main, stage),
      // Its one scale: a position along a unit across (K, 2026-12-17).
      unit: ACROSS,
      held,
      grid,
      lanes,
      // Its heights, f times its roads' profiles, in metres.
      heights: (on) => (
        (takes = (p) => on.course(p)),
        (own = courseHeights(on, held, end, ACROSS, f, [profiles[0].profile, profiles[1].profile]))
      ),
      cuts: town0 ? [town0] : [],
      colorChanges: colourSteps.map((step) => step.at),
      rightAngles: [],
      acrossKinds: new Set(),
      stripePeriod: STRIPE_PERIOD,
      clearGround: CLEAR_GROUND,
      laneGround: 'PACKED_DIRT',
      // A road's picture at `p` across: its painted runs and each run's colors over a stripe's period, its material.
      runsOf: (road, r, p) => {
        const t = inTown(p);
        const line = nearestLine(programOf(road), road, r.kind, r.variant, t);
        const palette: LayerPalette = paletteAt(p)[road - 1]!;
        const runs = paintedRuns(lineRuns(rom, line));
        const one = runs.filter((x) => x.pen !== null).length === 1;
        const colorsOf = (run: (typeof runs)[number]) =>
          stripeOf[road - 1]!.map((stripe) => {
            if (run.pen === null) return null;
            const color = palette[rowEntry(r.kind, r.variant, t, stripe)]![run.pen];
            if (color === undefined) throw contractUnmet(`${name}'s road ${road} takes a pen its palette lacks`);
            return color;
          });
        const distinct = (colors: readonly (number | null)[]) => [
          ...new Set(colors.filter((c): c is number => c !== null)),
        ];
        // Its surface's colors, which its town's edge bands are kerbs against (`isKerb`), outside its lanes.
        const surface = runs.filter((x) => x.paint === 'surface').flatMap((x) => distinct(colorsOf(x)));
        return runs.map((run) => {
          const colors = colorsOf(run);
          const river = r.kind === 2;
          const kerb =
            t &&
            run.paint === 'edge' &&
            isKerb(distinct(colors), surface, run.from < lanes.inside && run.to > -lanes.inside);
          const material: Material | null =
            run.pen === null
              ? null
              : river || one || run.paint === 'outside'
                ? groundMaterial(distinct(colors))
                : kerb
                  ? 'KERB'
                  : t
                    ? 'ASPHALT'
                    : 'PACKED_DIRT';
          if (material === 'WATER' && !(river && r.variant === 0))
            throw contractUnmet(`${name}'s ground at ${p} reads as water where no river is`);
          return { run, colors, material };
        });
      },
      skies: (context) => skiesOf(context, skyBands, skies),
      // Each object's place: its road's centre, its lateral its picture's left edge, its height its picture's top edge
      // over its road, its sprite drawn down from it (its foot its drawn height below), a unit up a screen pixel's
      // height over its width of a unit across, as its picture is drawn; at its own road's height, the course's where the
      // course takes it and the other road's where it lies apart from it (K, 2026-12-11), and none past the road not taken.
      sprites: ({ station, shown1, leavesAt, notTakenEnd }) => {
        // A picture between the roads at road 2's centre and its lateral, from the course's height to the other road's,
        // their difference rounded to `FACE_STEP` and at most `FACE_MOST` times its picture's own height: hanging from
        // it where the other road lies lower, standing on it where higher; none where it rounds to nothing.
        const faceAt = (o: BigRunObject) => {
          const p = o.position;
          const apart = own!.rise(1, p) + own!.rise(2, p);
          const { height, capped: held } = faceHeight(apart, drawnUnits(o) * UP);
          if (height === 0) {
            unplaced.set(o, 'empty');
            return null;
          }
          if (held) capped.push(p);
          const sprite = faceOf(o, height);
          const colors = spritePalette(main, stage);
          faceUses.add(sprite, stage, o.color, colors[o.color]!);
          (apart < 0 ? hanging : standing).push(height);
          const { body, unmet: why } = bodyOf(o, stage, takes!(p));
          if (why) unmet.set(why, (unmet.get(why) ?? 0) + 1);
          return {
            s: station(p),
            image: sprite.name,
            palette: faceUses.paletteOf(sprite.name, stage, o.color),
            lateral: o.lateral * ACROSS,
            groundOffset: apart < 0 ? -height : 0,
            body,
          };
        };
        const placeOf = (o: BigRunObject) => {
          if (o.face) return faceAt(o);
          const p = o.position;
          // Its lateral from road 2's centre where it is placed across from it (bit 14 on road 1).
          const centre = o.road === 2 || o.acrossFromOtherRoad ? 0 : shown1.at(p);
          const lift = (o.height - drawnUnits(o)) * upOf(o);
          if (o.road === 1 && p >= leavesAt && p >= notTakenEnd) {
            unplaced.set(o, 'off-course');
            return null;
          }
          const board = boards.get(boardOf(o).name);
          if (!board) {
            unplaced.set(o, 'empty');
            return null;
          }
          const palette = usesOf(o).paletteOf(board.name, stage, o.color);
          const rise = own!.rise(o.road, p);
          if (Math.abs(rise) > PARTED) atOwnHeight++;
          if (breaks(o)) {
            // What breaks where the car meets it is a movable body on its lateral, as wide as its box across (its
            // picture's width where it has none), flying as its six pieces in its palette (Stage MO).
            const box = hitOf(o.descriptor)?.across[1] ?? 0;
            const width = box > 0 ? box * unitOf(o) * scalesOf(o).across : widthUnits(o) * acrossOf(o);
            const thrown = pieceBoards(o).map((piece) => piece.name);
            if (thrown.some((piece) => usesOf(o).paletteOf(piece, stage, o.color) !== palette))
              throw contractUnmet(`${name}'s pieces at ${p} take another palette than their object's`);
            broken++;
            return {
              s: station(p),
              image: board.name,
              palette,
              lateral: (centre + o.lateral) * ACROSS + (widthUnits(o) / 2) * (ACROSS - acrossOf(o)),
              groundOffset: lift + rise,
              body: width,
              knocked: thrown.map((piece) => ({ airborne: piece, landed: piece })),
              mass: massOf(o),
            };
          }
          if (drawing(o) === 'moves') {
            // What the program moves sets off by itself as the car comes near: a movable body on its lateral, as wide
            // as its picture, from its routine's start across, level at its routine's speed across (Stage MO). A
            // tick is the program's (TICK_SECONDS); 0x3C to 0x4B's dust crosses once, where the program sends it back.
            const start = starts(o);
            started++;
            return {
              s: station(p),
              image: board.name,
              palette,
              lateral: (centre + o.lateral + start.across) * ACROSS + (widthUnits(o) / 2) * (ACROSS - acrossOf(o)),
              groundOffset: lift + rise,
              body: Math.min(widthUnits(o) * acrossOf(o), board.width),
              knocked: [{ airborne: board.name, landed: board.name }],
              near: { meters: start.from * ACROSS, along: 0, across: (-start.speed * ACROSS) / TICK_SECONDS, up: 0 },
            };
          }
          const { body, unmet: why } = bodyOf(o, stage, takes!(p));
          if (why) unmet.set(why, (unmet.get(why) ?? 0) + 1);
          if (body && slows(o)) {
            // What slows the car to a stop breaks where the car meets it (K, 2026-12-19): as what the program breaks,
            // a movable body on its lateral, as wide as its box across, flying as the six pieces what breaks throws.
            const [{ width }] = body as [{ across: number; width: number }];
            slowing++;
            return {
              s: station(p),
              image: board.name,
              palette,
              lateral: (centre + o.lateral) * ACROSS + (widthUnits(o) / 2) * (ACROSS - acrossOf(o)),
              groundOffset: lift + rise,
              body: width,
              knocked: pieceBoards(o).map(({ name: piece }) => ({ airborne: piece, landed: piece })),
              mass: massOf(o),
            };
          }
          return {
            s: station(p),
            image: board.name,
            palette,
            // A vehicle at its own scale about its picture's middle, laid at the scale across.
            lateral: (centre + o.lateral) * ACROSS + (widthUnits(o) / 2) * (ACROSS - acrossOf(o)),
            groundOffset: lift + rise,
            body,
          };
        };
        return plain.flatMap((o) => {
          const at = placeOf(o);
          return at ? [at] : [];
        });
      },
    });
    outputs.course(id, laid.document);
    const objectRow = accountRow({
      table: `objects, ${name}`,
      read: 'M 0xAAF8',
      ...tally(objects, (o) => notLaid(o) ?? unplaced.get(o) ?? 'placed'),
    });
    if (objectRow.placed !== placed.length)
      throw new Error(`${name}: ${placed.length} objects placed, ${objectRow.placed} counted`);
    account.push(objectRow);
    const faces = objects.filter((o) => o.face);
    const spread = (values: readonly number[]) => {
      const sorted = [...values].sort((a, b) => a - b);
      return sorted.length ? [sorted[0]!, sorted[Math.floor(sorted.length / 2)]!, sorted.at(-1)!].map(round1) : [];
    };
    return {
      course: `courses/${id}.course.json`,
      name,
      records: [road1!.plan.length, road2!.plan.length],
      length: round1(path.length),
      goal: round1(station(goal)),
      sections: laid.document.sections.length,
      plan: {
        heading: round3((plan.p.fidelity.heading * 180) / Math.PI),
        position: round1(plan.p.fidelity.position),
        departure: [round3((plan.p.departure.heading * 180) / Math.PI), round1(plan.p.departure.position)],
        partings: plan.beside.partings.map((g) => [g.from, g.to, g.meets, round1(g.miss)]),
      },
      heights: {
        departure: profiles.map((p) => round1(p.departure)),
        apart: round1(Math.max(...Array.from({ length: Math.ceil(end / 64) }, (_, k) => heights.apart(k * 64)))),
      },
      held: held.map((h) => [h.road, h.from, h.to]),
      // Its objects: placed, their hits and those at their own road's height apart from the course's (those not placed
      // are its account's).
      objects: {
        placed: placed.length,
        hits: placed.filter((t) => t.body).length,
        broken,
        slowing,
        started,
        unmet: Object.fromEntries([...unmet].sort()),
        atOwnHeight,
      },
      // Where its roads part in height, and its road not taken's picture is not drawn beside the course's, positions.
      parted: heights.parted.map((g) => [g.from, g.to]),
      // Where its road is open at a side, its far view showing below the horizon: from, to and the side.
      openEdges: openEdges.map((e) => [e.from, e.to, e.side < 0 ? 'left' : 'right']),
      // Its pictures between the roads: how many, those hanging and standing, their heights least, median and most,
      // none where one rounds to nothing, and where one is held at its most.
      faces: {
        count: faces.length,
        hanging: hanging.length,
        standing: standing.length,
        heights: spread([...hanging, ...standing]),
        flat: faces.filter((o) => unplaced.get(o) === 'empty').length,
        capped,
      },
      skies: skyKnots.map((k) => ({ at: round1(k.s), image: k.image, transition: round1(k.transition) })),
    };
  });
  // Its pictures between the roads' boards, baked from every course's.
  const faceBoards = zoomBoards(sprites, faceUses.uses(), unitMetres, SCREEN_PIXEL_HEIGHT, { terrain: true });
  for (const b of faceBoards) outputs.file(b.image.path, b.image.bytes);
  skyBands.write(outputs);
  return {
    outputs,
    report: {
      positionMetres: Number(positionMetres(main).toPrecision(6)),
      carUnits: round1(carUnits),
      acrossMetres: Number(ACROSS.toPrecision(6)),
      factor: round3(f),
      skies: skies.size,
      courses,
      account: readAccount(account),
    },
  };
}

export const BIG_RUN_CONVERSION: Conversion = (set) => {
  const { outputs, report } = bigRunCourses(set);
  return { outputs, report: { conversion: BIG_RUN_CONVERSION_VERSION, ...report } };
};
