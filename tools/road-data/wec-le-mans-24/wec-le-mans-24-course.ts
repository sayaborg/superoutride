/**
 * WEC LE MANS 24's course from its ROMs ([WEC LE MANS 24 road data](../../../docs/wec-le-mans-24-road-data.md#its-course)):
 * its conversion, its course LA SARTHE laid on its model's plane
 * ([A course laid on its model's plane](../../../docs/original-road-data.md#a-course-laid-on-its-models-plane)) by the
 * shared `circuit-layout`, its heights and its road across its original's.
 */
import { instruction, long, shiftCount, word } from '../cpu/program-words.js';
import { leastLaneRadius } from '../../../src/course/plan-clearance.js';
import { layCourse } from '../shared/circuit-layout.js';
import { curveReport, OriginalOutputs, round1, round3, type Conversion } from '../shared/conversion.js';
import { courseModel } from '../shared/course-models.js';
import { CoursePath } from '../shared/course-path.js';
import { romDiffers } from '../shared/conversion-errors.js';
import { groundMaterial } from '../shared/ground-material.js';
import { positionMap, type PositionMap } from '../shared/position-map.js';
import { accountRow, readAccount } from '../shared/read-account.js';
import { colorStretches, joinedChanges, type ColorChange } from '../shared/color-stretches.js';
import type { Bend, Kink } from '../shared/road-profile.js';
import type { RomSet } from '../shared/rom-set.js';
import { GRADE_LIMIT, LANE_METRES, TRACK_LANES, VERTICAL_RADII } from '../shared/shared-constants.js';
import { bandTurn, SkyBandsReport, skyYawOrigin } from '../shared/sky-baking.js';
import { cloudBand, cloudBankBand, timeSteps, timesOfDay, type TimeOfDay } from './wec-le-mans-24-sky.js';
import { laidProfile } from '../shared/vertical-curves.js';
import { PIXEL_ASPECT } from '../konami/gx602-display.js';
import { wecLeMans24Boards, type LaidPiece } from './wec-le-mans-24-boards.js';
import { objectPieces, putOut, roadside, typeScale } from './wec-le-mans-24-objects.js';
import {
  assembleWecLeMans24Main,
  assembleWecLeMans24Road,
  assembleWecLeMans24Sprites,
  assembleWecLeMans24Sub,
  assembleWecLeMans24Tiles,
} from './wec-le-mans-24-rom.js';
import { raceCrossings, raceEnds, raceStations, wecLeMans24Race } from './wec-le-mans-24-race.js';
import { corners, gradeAngle, LAP, LINE, roadTable, type RoadRecord } from './wec-le-mans-24-road.js';
import { raceColours, skyRows, wecLeMans24RoadPicture } from './wec-le-mans-24-road-picture.js';

/** The conversion's version: raised when its outputs change. */
export const WEC_LE_MANS_24_CONVERSION_VERSION = 8;

/** Its original's id, which its skies are named by. */
const ORIGINAL = 'wec-le-mans-24';
/** Its course on its model's plane: its id and name (K, 2026-12-13), and its model and the model's course (K, 2026-12-11). */
const ID = 'wec-le-mans-24-la-sarthe';
const NAME = 'LA SARTHE';
const MODEL = 'sarthe_1986';
const MODEL_COURSE = 'WEC LE MANS 24 LE MANS';
/** Its original's race, end to end: its id and name (K, 2026-12-13). */
const RACE_ID = 'wec-le-mans-24-le-mans';
const RACE_NAME = 'LE MANS';
/**
 * The times of day at its line, CP1 and CP2, of its main program's five (`timesOfDay`): day, evening and night (K's
 * default, 2026-12-12). Any of the five may stand at each.
 */
const LINE_TIMES = [0, 1, 2];
/** Its ticks a second: the frame interrupt's work every second frame of its 60 (M 0x124C, $1CA bit 7). */
const TICKS_A_SECOND = 30;
/** An arc of its height table laid at this many points along it, its grade straight between them. */
const ARC_POINTS = 32;

/**
 * Its clock, each by the instruction that reads it: its lap (M 0x8722) and line (M 0x27AC) in road positions, the
 * player's place at GO (`goPlace`), its laps (M 0x27C6: the race ends at the line's fourth crossing, the first its
 * start's), and a road position's metres: the speed word over 2^7 is the positions a tick (M 0x89BA), its shown km/h
 * the word over 2^3 to its first three digits (M 0x209E).
 */
function wecLeMans24Clock(main: Uint8Array) {
  const [lapHigh, lapLow] = instruction(main, 0x8722, [0x263c, null, null], 'the lap (move.l #, d3)');
  const [lineHigh, lineLow] = instruction(main, 0x27ac, [0x0cae, null, null, 0x0046], 'the line (cmpi.l #, $46)');
  const [crossings] = instruction(main, 0x27c6, [0x0c6e, null, 0x0408], "the line's crossings to the goal (cmpi.w)");
  if (lapHigh * 0x10000 + lapLow !== LAP || lineHigh * 0x10000 + lineLow !== LINE)
    throw new Error("WEC LE MANS 24's lap and line are not its road tables'");
  const [advance] = instruction(main, 0x89ba, [null], "the speed word's positions a tick (lsr.w)");
  const [shown] = instruction(main, 0x209e, [null], "the speed word's km/h (lsr.w)");
  const positionsAWord = 1 / 2 ** shiftCount(advance, 0xe048, 'positions a tick');
  const kmhAWord = 1 / 2 ** shiftCount(shown, 0xe048, 'km/h shown') / 10;
  return {
    grid: goPlace(main),
    laps: crossings - 1,
    metres: kmhAWord / 3.6 / TICKS_A_SECOND / positionsAWord,
  };
}

/**
 * The player's place at GO: the place its race's setting up puts it at (M 0x80E2), moved on as it puts out the objects
 * ahead (M 0x80EA: a count of ticks, each at a speed, M 0x80F0, its position moved on by that speed, M 0x8716), where
 * nothing puts it back.
 */
function goPlace(main: Uint8Array): number {
  const [high, low] = instruction(main, 0x80e2, [0x2d7c, null, null, 0x0046], 'the place set up (move.l #, $46)');
  const [ticks] = instruction(main, 0x80ea, [0x3e3c, null, 0x3f07], "the setting up's ticks (move.w #, d7)");
  const [speed] = instruction(main, 0x80f0, [0x3d7c, null, 0x0028], "the setting up's speed (move.w #, $28)");
  instruction(main, 0x8716, [0x342e, 0x0028, 0x202e, 0x0046, 0x2200, 0xd282], 'the position moved on by the speed');
  instruction(main, 0x8106, [0x51cf], 'the ticks counted (dbra d7)');
  return high * 0x10000 + low + (ticks + 1) * speed;
}

/**
 * Its race's step of its times of day at its start: its count of races' first, 0 ($226, M 0x43D4), its counter's long
 * from the table there, a step each 1,024 of it (`changeTicks`).
 */
function startStep(main: Uint8Array, ticks: number): number {
  instruction(main, 0x43da, [0x302e, 0x0226, 0xc07c, 0x0003, 0xe748], "the races' count (move.w $226)");
  const [d] = instruction(main, 0x43e4, [0x41fb, null, 0x2d58, 0x0872], "its counter's table (lea, move.l)");
  return Math.floor(long(main, 0x43e6 + (d! & 0xff)) / ticks);
}

/** The ticks a step of its times of day takes: a step ends where its counter's low bits come to 0 (M 0x445E). */
function changeTicks(main: Uint8Array): number {
  const [mask] = instruction(main, 0x445e, [0xc07c, null, 0x6606], "a step's ticks (and.w #)");
  return mask! + 1;
}

/**
 * Its positions a tick at its top speed: its high gear's word (the table at M 0x89F4) times its accelerator's most,
 * 0xFF, over 16 (M 0x8A06) is the speed it rises to, its speed word twice that at most (M 0x8A14); the word over 2^7 the
 * positions a tick (M 0x89BA).
 */
function topAdvance(main: Uint8Array): number {
  const [d] = instruction(main, 0x89f4, [0x41fa, null], "the gears' table (lea)");
  instruction(main, 0x8a06, [0xc4c0, 0xe88a], 'the speed risen to (mulu, lsr.l #4)');
  instruction(main, 0x8a14, [0xd643, 0xb443], 'the speed word twice against it (add.w, cmp.w)');
  const [advance] = instruction(main, 0x89ba, [null], "the speed word's positions a tick (lsr.w)");
  const high = word(main, 0x89f6 + d! + 2);
  return Math.floor(Math.floor((high * 0xff) / 16) / 2) >> shiftCount(advance!, 0xe048, 'positions a tick');
}

/** Its corners with no counterpart on its model, whose objects are not placed (K, 2026-12-11, decision 5). */
const NO_COUNTERPART = [12, 13];
/** The lap its objects are put out on: its first (a type's lap gate and a flag's mirroring read it). */
const FIRST_LAP = 1;

/**
 * Its objects on its course: the roadside list's records the program puts out, but those within a corner with no
 * counterpart, each where the position map puts it, its pieces as its type puts them out on the first lap at the time of
 * day `timeAt` its station; with the records each reason leaves out, and those whose corner turns the other way on its
 * model.
 */
function wecLeMans24Objects(
  main: Uint8Array,
  curve: readonly RoadRecord[],
  map: PositionMap,
  path: CoursePath,
  timeAt: (s: number) => number,
) {
  const records = roadside(main);
  const runs = corners(curve);
  const within = (p: number, [from, to]: readonly [number, number]) =>
    to > LAP ? p >= from || p < to - LAP : p >= from && p < to;
  const kept = records.filter((r) => putOut(r) && !NO_COUNTERPART.some((n) => within(r.position, runs[n - 1]!)));
  const laid: LaidPiece[] = kept.flatMap((r, record) => {
    const s = round3(map(r.position));
    const time = timeAt(s);
    return objectPieces(main, r, { lap: FIRST_LAP, time }).map((piece, order) => ({
      course: ID,
      record,
      s,
      scale: typeScale(main, r.type),
      piece,
      order,
      time,
    }));
  });
  // A record within a corner of its curve table that its model turns the other way at its station.
  const turnAt = (p: number) => {
    const c = [...curve].reverse().find((r) => r.position <= p) ?? curve.at(-1)!;
    return c.radius ? (c.right ? -1 : 1) : 0;
  };
  const opposite = kept.flatMap((r) => {
    const original = turnAt(r.position);
    const s = map(r.position);
    const model = Math.sign(
      path.pose(Math.min(s + 0.5, path.length)).heading - path.pose(Math.max(s - 0.5, 0)).heading,
    );
    return original && model && original !== model
      ? [{ position: `0x${r.position.toString(16)}`, s: round1(s), type: `0x${r.type.toString(16)}` }]
      : [];
  });
  return {
    laid,
    records: records.length,
    placed: kept.length,
    offCourse: records.length - kept.length,
    beyondLap: records.filter((r) => !putOut(r)).length,
    pieces: laid.length,
    opposite,
  };
}

/**
 * Its objects on its race: every record its program puts out, lap by lap, from its place at GO to its road's end `end`
 * (road positions), each at its station by `station`; the program puts a record out as the position `ahead` of the
 * player passes it (M 0x8754), at the lap word then, its line's crossings so far (M 0x27C2), those ahead of GO as its
 * race is set up (`goPlace`) at 0 (M 0x191C), its pieces drawn as its type draws them at that lap word and at the time
 * of day `timeAt` its station; each record numbered on from `first`.
 */
function wecLeMans24RaceObjects(
  main: Uint8Array,
  go: number,
  end: number,
  station: (p: number) => number,
  first: number,
  timeAt: (s: number) => number,
) {
  const [high, low] = instruction(
    main,
    0x8754,
    [0xd0bc, null, null],
    'the place ahead objects are put out at (add.l #)',
  );
  const ahead = high * 0x10000 + low;
  const kept = roadside(main).filter(putOut);
  const placed: { position: number; lap: number; record: (typeof kept)[number] }[] = [];
  for (let lap = 0; lap * LAP < end; lap++)
    for (const record of kept) {
      const position = lap * LAP + record.position;
      if (position <= go || position > end) continue;
      const crossings = Math.max(0, Math.floor((position - ahead - LINE) / LAP) + 1);
      placed.push({ position, lap: crossings, record });
    }
  const laid: LaidPiece[] = placed.flatMap(({ position, lap, record: r }, k) => {
    const s = round3(station(position));
    const time = timeAt(s);
    return objectPieces(main, r, { lap, time }).map((piece, order) => ({
      course: RACE_ID,
      record: first + k,
      s,
      scale: typeScale(main, r.type),
      piece,
      order,
      time,
    }));
  });
  const byLapWord: Record<number, number> = {};
  for (const { lap } of placed) byLapWord[lap] = (byLapWord[lap] ?? 0) + 1;
  return { laid, records: placed.length, byLapWord };
}

/**
 * Its checkpoints, road positions, each by the instructions that test the player's crossing of it, its position before
 * a tick ($42) short of it and after the tick ($46) at it or past: the first (M 0x2850) and the second (M 0x2816).
 */
function checkpointPositions(main: Uint8Array): number[] {
  return [0x2850, 0x2816].map((at, k) => {
    const what = `checkpoint ${k + 1}`;
    const after = instruction(main, at, [0x0cae, null, null, 0x0046], `${what} reached (cmpi.l #, $46)`);
    const before = instruction(main, at + 10, [0x0cae, null, null, 0x0042], `${what} not yet (cmpi.l #, $42)`);
    if (after[0] !== before[0] || after[1] !== before[1]) throw romDiffers(`${what}'s two tests name two positions`);
    return after[0] * 0x10000 + after[1];
  });
}

/**
 * Its stripes' period, road positions: a row's colours are the second set where its position's bit 9 is set, the first
 * otherwise (S 0x50F0).
 */
function stripePeriod(sub: Uint8Array): number {
  const [bit] = instruction(sub, 0x50f0, [0x0801, null, 0x6700, 0x000a, 0x317c, 0x00ff], "a row's colour set (btst)");
  return 2 ** (bit + 1);
}

/**
 * The road's heights before the vertical curves' rule, by decision 6 (K, 2026-12-11): the height table's grade at factor
 * 1, at each record's position and at `ARC_POINTS` along an arc, taken to its station on the model by the map, straight
 * between them; the lap's mean grade taken off, so that it closes in height.
 */
function roadHeights(height: readonly RoadRecord[], map: PositionMap, length: number) {
  const fromLine = (p: number) => (((p - LINE) % LAP) + LAP) % LAP;
  const along = new Set<number>([0]);
  height.forEach((r, k) => {
    const end = height[k + 1]?.position ?? LAP;
    const points = r.radius ? ARC_POINTS : 1;
    for (let j = 0; j < points; j++) along.add(fromLine(r.position + ((end - r.position) * j) / points));
  });
  const points = [...along]
    .sort((a, b) => a - b)
    .map((u) => [map((u + LINE) % LAP), Math.tan(gradeAngle(height, (u + LINE) % LAP))] as [number, number]);
  points.push([length, points[0]![1]]);
  let rise = 0;
  for (let k = 1; k < points.length; k++)
    rise += ((points[k]![1] + points[k - 1]![1]) / 2) * (points[k]![0] - points[k - 1]![0]);
  const mean = rise / length;
  const bends: Bend[] = [];
  for (let k = 1; k < points.length; k++) {
    const [[a, g], [b, h]] = [points[k - 1]!, points[k]!];
    if (b > a && h !== g) bends.push({ from: a, to: b, curvature: (h - g) / (b - a) });
  }
  const start = points[0]![1] - mean;
  const kinks: Kink[] = start ? [{ at: 0, change: start }] : [];
  const grades = points.map(([, g]) => g - mean);
  return { bends, kinks, mean, steepest: Math.max(...grades.map(Math.abs)) };
}

function wecLeMans24Course(set: RomSet) {
  const [main, sub, road] = [assembleWecLeMans24Main(set), assembleWecLeMans24Sub(set), assembleWecLeMans24Road(set)];
  const clock = wecLeMans24Clock(main);
  const tiles = assembleWecLeMans24Tiles(set);
  const curve = roadTable(sub, 'curve');
  const height = roadTable(sub, 'height');
  const model = courseModel(MODEL, MODEL_COURSE);
  const map = positionMap('wec_le_mans_24', model, { lap: LAP, corners: corners(curve) });
  const lap = { pieces: model.path.elements.map((e) => ({ length: e.length, turn: e.turn })), length: model.length };
  const picture = wecLeMans24RoadPicture(main, sub, road, LINE_TIMES[0]!);
  const heights = roadHeights(height, map, model.length);
  const half = (TRACK_LANES['wec-le-mans-24'] * LANE_METRES) / 2;
  const ground = picture.ground[0]!;
  const limits = {
    left: [
      [0, -picture.limit],
      [model.length, -picture.limit],
    ] as const,
    right: [
      [0, picture.limit],
      [model.length, picture.limit],
    ] as const,
    ground: groundMaterial(ground),
  };
  // Its checkpoints' gates, where the map puts their positions.
  const checkpoints = checkpointPositions(main).map((p, k) => ({ id: `${ID}-CP${k + 1}`, s: round1(map(p)) }));
  // Its lines, each at its time of day: its line, its checkpoints, its line again.
  const lines = [0, ...checkpoints.map((c) => c.s), model.length];
  const lineTimes = [...LINE_TIMES, LINE_TIMES[0]!].map((t) => {
    const time = timesOfDay(main).find((d) => d.time === t);
    if (!time) throw romDiffers(`Its times of day have no time ${t}`);
    return time;
  });
  const objects = wecLeMans24Objects(
    main,
    curve,
    map,
    new CoursePath(lap.pieces),
    // Its objects at the time of the line nearer them, from each stretch's middle the next's: a picture's colours are
    // not mixed along the road (K, 2026-12-12).
    (s) => {
      const next = lines.findIndex((line, j) => j > 0 && s < line);
      const k = (next < 0 ? lines.length - 1 : next) - 1;
      return lineTimes[s < (lines[k]! + lines[k + 1]!) / 2 ? k : k + 1]!.time;
    },
  );
  // Each time's sky: its back layer, its clouds or at an overcast time its bank of cloud, its one band, facing it; its
  // front layer's scenery, a strip along the lap rather than a turn, is not laid (K, 2026-12-12).
  const skyBands = new SkyBandsReport();
  const skies = new Map<number, { image: string; yawOrigin: number }>();
  const skyOf = ({ time, overcast }: TimeOfDay) => {
    if (skies.has(time)) return skies.get(time)!;
    const image = `${ORIGINAL}-sky-${time}`;
    const colour = raceColours(main, time);
    const back = (overcast ? cloudBankBand : cloudBand)(main, tiles, time);
    skyBands.lay(image, () => ({ layers: [back], facing: 0, ramp: { rows: skyRows(sub).map(colour) } }), PIXEL_ASPECT);
    // Its course's start lies at its original's heading 0, its background's table's first value (M 0x4A12).
    skies.set(time, { image, yawOrigin: skyYawOrigin(back.middle, bandTurn(back.width)) });
    return skies.get(time)!;
  };
  for (const time of lineTimes) skyOf(time);
  const sets = lineTimes.map(({ time }) => {
    const { crossSection, ground } = wecLeMans24RoadPicture(main, sub, road, time);
    return { crossSection, beyond: ground[0]! };
  });
  // From each line to the next its colours change over the whole stretch, from its time's to the next's (K, 2026-12-12).
  const stretches = lines.slice(0, -1).map((from, k) => ({
    from,
    to: lines[k + 1]!,
    colors: sets[k + 1]!,
    before: sets[k]!,
  }));
  const period = stripePeriod(sub);
  // Its race's objects, at the day's colours until its colours are laid (WE-8c); the two courses' pictures one set.
  const raceInputs = { go: clock.grid, metres: clock.metres, limit: picture.limit, lane: half };
  const raceStation = raceStations(raceInputs).station;
  const raceEnd = raceStation(raceEnds(curve, clock.laps).end);
  // Its race's times of day (K, 2026-12-13): from its start's step, each crossing of a gate steps from one entry of its
  // table to the next, a change where the two differ, from the crossing over the ticks of a step at its top speed; the
  // changes that begin before the one before has ended joined (`joinedChanges`).
  const ticks = changeTicks(main);
  const first = startStep(main, ticks);
  const crossings = raceCrossings(checkpointPositions(main), clock.laps).map(raceStation);
  const steps = timeSteps(main, first + crossings.length + 1);
  const changeLength = ticks * topAdvance(main) * clock.metres;
  const stepTimes: TimeOfDay[] = [steps[first]!];
  const stepChanges: ColorChange[] = [];
  crossings.forEach((at, k) => {
    const [from, to] = [steps[first + k]!, steps[first + k + 1]!];
    if (from.time === to.time && from.overcast === to.overcast) return;
    stepTimes.push(to);
    stepChanges.push({ at, length: changeLength });
  });
  const joined = joinedChanges(stepTimes, stepChanges);
  const raceSet = (t: TimeOfDay) => {
    const { crossSection, ground } = wecLeMans24RoadPicture(main, sub, road, t.time);
    return { time: t, crossSection, beyond: ground[0]! };
  };
  const raceColors = colorStretches(joined.colors.map(raceSet), joined.changes, 0, raceEnd);
  const raceSkies = [
    { s: 0, ...skyOf(joined.colors[0]!), transition: 0 },
    ...joined.changes.map((c, k) => ({ s: c.at, ...skyOf(joined.colors[k + 1]!), transition: c.length })),
  ];
  const raceObjects = wecLeMans24RaceObjects(
    main,
    clock.grid,
    raceEnds(curve, clock.laps).end,
    raceStation,
    objects.laid.length,
    // Each object at the time of its place's mix nearer it (K, 2026-12-13).
    (s) => {
      const t = raceColors.find((c) => s < c.to) ?? raceColors.at(-1)!;
      return (t.before && s < (t.from + t.to) / 2 ? t.before : t.colors).time.time;
    },
  );
  const boards = wecLeMans24Boards(
    main,
    assembleWecLeMans24Sprites(set),
    [...objects.laid, ...raceObjects.laid],
    picture.unit,
  );
  const placed = (course: string) => boards.placements.filter((p) => p.course === course);
  const laid = layCourse({
    radii: VERTICAL_RADII['wec-le-mans-24'],
    limit: GRADE_LIMIT,
    id: ID,
    name: NAME,
    lap,
    checkpoints,
    crossSection: picture.crossSection,
    laps: clock.laps,
    // No original places: on its model's plane its grids stand from just before the line (K, 2026-12-12).
    skies: stretches.map((t, k) => ({ s: t.from, ...skies.get(lineTimes[k + 1]!.time)!, transition: t.to - t.from })),
    colors: stretches,
    beyond: ground,
    road: { bends: heights.bends, kinks: heights.kinks },
    interval: period * clock.metres,
    startLine: [],
    skyYawOrigin: skies.get(lineTimes[0]!.time)!.yawOrigin,
    objects: placed(ID),
    limits,
    lane: half,
    leastLaneRadius: leastLaneRadius(half),
  });
  // Its original's race, at the day's colours (WE-8c lays its colours).
  const race = wecLeMans24Race({
    ...raceInputs,
    id: RACE_ID,
    name: RACE_NAME,
    curve,
    height,
    laps: clock.laps,
    checkpoints: checkpointPositions(main),
    colors: () => raceColors,
    ground: limits.ground,
    period,
    leastLaneRadius: leastLaneRadius(half),
    radii: VERTICAL_RADII['wec-le-mans-24'],
    gradeLimit: GRADE_LIMIT,
    skies: raceSkies,
    objects: placed(RACE_ID),
  });
  const outputs = new OriginalOutputs();
  outputs.course(RACE_ID, race.document, ground);
  outputs.course(ID, laid.document, ground);
  skyBands.write(outputs);
  for (const { image } of boards.images) outputs.file(image.path, image.bytes);
  for (const piece of boards.pieces) outputs.piece(piece);
  const path = new CoursePath(lap.pieces);
  const tightest = Math.min(...path.elements.filter((e) => e.turn !== 0).map((e) => e.length / Math.abs(e.turn)));
  const profile = laidProfile(laid.heights);
  const stations = Array.from({ length: Math.floor(model.length) + 1 }, (_, s) => s);
  const lengths = curve.map((r, k) => (curve[k + 1]?.position ?? LAP) - r.position);
  const turned = (right: boolean) =>
    round1(
      curve.reduce(
        (sum, r, k) => sum + (r.radius && r.right === right ? (lengths[k]! / r.radius) * (180 / Math.PI) : 0),
        0,
      ),
    );
  // Its curve table's records make the map's corners, its height table's the road's heights.
  const account = readAccount([
    accountRow({ table: 'curve table', read: 'S 0x493A', records: curve.length, placed: curve.length }),
    accountRow({ table: 'height table', read: 'S 0x493A', records: height.length, placed: height.length }),
    accountRow({
      table: 'roadside list',
      read: 'M 0x879C',
      records: objects.records,
      placed: objects.placed,
      notPlaced: { 'off-course': objects.offCourse },
    }),
  ]);
  const raceProfile = laidProfile(race.heights);
  const raceAlong = Array.from({ length: Math.floor(race.path.length) + 1 }, (_, s) => s);
  const raceHeights = raceAlong.map(raceProfile.height);
  const raceGrades = raceAlong.slice(1).map((s) => raceHeights[s]! - raceHeights[s - 1]!);
  const raceTightest = Math.min(
    ...race.path.elements.filter((e) => e.turn !== 0).map((e) => e.length / Math.abs(e.turn)),
  );
  return {
    outputs,
    report: {
      account,
      // Its original's race: its length, Sections, gates, its place at GO, finish and end, metres along it; its
      // tightest radius; its heights' range, steepest grade a metre and its end's height over its start's.
      leMans: {
        course: `courses/${RACE_ID}.course.json`,
        length: round3(race.path.length),
        sections: race.spans.length,
        gates: race.gates,
        go: round3(race.go),
        finish: round3(race.finish),
        end: round3(race.end),
        tightestRadius: round1(raceTightest),
        // Its times of day: each gate's step, its changes and the changes laid, joined, metres along it.
        times: {
          start: steps[first],
          steps: crossings.map((s, k) => ({
            s: round1(s),
            from: steps[first + k],
            to: steps[first + k + 1],
          })),
          changeLength: round1(changeLength),
          changes: stepChanges.map((c) => round1(c.at)),
          laid: joined.changes.map((c, k) => ({
            from: round1(c.at),
            to: round1(c.at + c.length),
            times: [joined.colors[k]!.time, joined.colors[k + 1]!.time],
          })),
        },
        // Its objects: records put out, by the lap word they are put out at, and pieces.
        objects: {
          records: raceObjects.records,
          pieces: raceObjects.laid.length,
          byLapWord: raceObjects.byLapWord,
        },
        heights: {
          range: [round1(Math.min(...raceHeights)), round1(Math.max(...raceHeights))],
          steepest: round3(Math.max(...raceGrades.map(Math.abs))),
          rise: round1(raceHeights.at(-1)! - raceHeights[0]!),
          ...curveReport(race.heights),
        },
      },
      course: `courses/${ID}.course.json`,
      model: MODEL,
      length: round3(model.length),
      sections: laid.sections,
      tightestRadius: round1(tightest),
      // Its original's lap, metres, and its curve table: its corners and its turning either way, degrees.
      original: {
        lap: round1(LAP * clock.metres),
        positionMetres: Number(clock.metres.toPrecision(6)),
        corners: corners(curve).length,
        right: turned(true),
        left: turned(false),
      },
      laps: clock.laps,
      // Its car grid's front and rear slots, metres before the line; its original's place at GO, its original's metres.
      grid: { front: round3(model.length - laid.grid[0]!.s), rear: round3(model.length - laid.grid.at(-1)!.s) },
      originalGrid: round1((LINE - clock.grid) * clock.metres),
      checkpoints: checkpoints.map((c) => c.s),
      // Its objects: records placed, past the lap's end, pieces, pictures and those turning the other way.
      objects: {
        placed: objects.placed,
        beyondLap: objects.beyondLap,
        noCounterpart: objects.offCourse - objects.beyondLap,
        pieces: objects.pieces,
        images: boards.images.length,
        texels: boards.images.reduce((sum, i) => sum + i.texels, 0),
        kept: boards.kept,
        opposite: objects.opposite,
      },
      pixelMetres: Number(picture.pixel.toPrecision(5)),
      limit: round3(picture.limit),
      stripes: { positions: period, metres: round3(period * clock.metres) },
      bands: picture.crossSection.bands.map((b) => ({
        left: round3(b.left),
        right: round3(b.right),
        colors: b.colors,
      })),
      ground: { color: ground, material: limits.ground },
      heights: {
        meanGrade: Number(heights.mean.toPrecision(4)),
        steepest: round3(heights.steepest),
        range: [round1(Math.min(...stations.map(profile.height))), round1(Math.max(...stations.map(profile.height)))],
        ...curveReport(laid.heights),
      },
      skyBands: skyBands.bands,
      skyBelow: skyBands.below,
    },
  };
}

export const WEC_LE_MANS_24_CONVERSION: Conversion = (set) => {
  const { outputs, report } = wecLeMans24Course(set);
  return { outputs, report: { conversion: WEC_LE_MANS_24_CONVERSION_VERSION, ...report } };
};
