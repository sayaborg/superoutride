/**
 * WEC LE MANS 24's course from its ROMs ([WEC LE MANS 24 road
 * data](../../../docs/originals/wec-le-mans-24/road-data.md#its-road)): its conversion, its course LE MANS, its
 * original's race laid end to end, its heights and its road across its original's.
 */
import { instruction, long, shiftCount } from '../cpu/program-words.js';
import { leastLaneRadius } from '../../../src/course/plan-clearance.js';
import { curveReport, OriginalOutputs, round1, round3, type Conversion } from '../shared/conversion.js';
import { romDiffers } from '../shared/conversion-errors.js';
import { groundMaterial } from '../shared/ground-material.js';
import { readAccount, recordsRow, wholeTable } from '../shared/read-account.js';
import type { ColorStretch } from '../shared/color-stretches.js';
import type { RomSet } from '../shared/rom-set.js';
import { VERTICAL_RULES, LANE_METRES, TRACK_LANES } from '../shared/shared-constants.js';
import { bandTurn, SkyBandsReport, skyYawOrigin } from '../shared/sky-baking.js';
import { cloudBand, cloudBankBand, timeSteps, type TimeOfDay } from './wec-le-mans-24-sky.js';
import { laidProfile } from '../shared/vertical-curves.js';
import { PIXEL_ASPECT } from '../konami/gx602-display.js';
import { wecLeMans24Boards, type LaidPiece } from './wec-le-mans-24-boards.js';
import { putOut, roadside, roadsideTypes, type RoadsideRecord } from './wec-le-mans-24-objects.js';
import {
  assembleWecLeMans24Main,
  assembleWecLeMans24Road,
  assembleWecLeMans24Sprites,
  assembleWecLeMans24Sub,
  assembleWecLeMans24Tiles,
} from './wec-le-mans-24-rom.js';
import { raceCrossings, raceEnd, raceStations, wecLeMans24Race } from './wec-le-mans-24-race.js';
import { LAP, LINE, roadTable } from './wec-le-mans-24-road.js';
import { DAY, raceColours, skyRows, wecLeMans24RoadPicture } from './wec-le-mans-24-road-picture.js';

/** The conversion's version: raised when its outputs change. */
export const WEC_LE_MANS_24_CONVERSION_VERSION = 20;

/** Its original's id, which its skies are named by. */
const ORIGINAL = 'wec-le-mans-24';
/** Its original's race, end to end: its id and name (K, 2026-12-13). */
const RACE_ID = 'wec-le-mans-24-le-mans';
const RACE_NAME = 'LE MANS';
/** Its ticks a second: the frame interrupt's work every second frame of its 60 (M 0x124C, $1CA bit 7). */
const TICKS_A_SECOND = 30;

/**
 * Its clock, each by the instruction that reads it: its lap (M 0x8722) and line (M 0x27AC) in road positions, the
 * player's place at GO (`goPlace`), its laps (M 0x27C6: the race ends at the line's fourth crossing, and its player
 * starts past the line), and a road position's metres: the speed word over 2^7 is the positions a tick (M 0x89BA), its shown km/h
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
    laps: crossings,
    metres: kmhAWord / 3.6 / TICKS_A_SECOND / positionsAWord,
  };
}

/**
 * The player's place at GO, its lap's position 0: the place its race's setting up puts it at (M 0x80E2), moved on as it
 * puts out the objects ahead (M 0x80EA, M 0x80F0), then again as the camera comes up behind the line-up before the
 * signal (M 0x2336, M 0x2340): each a count of ticks at a speed, the position moved on by it (M 0x8716) and a whole lap
 * taken off at its end (M 0x8722).
 */
function goPlace(main: Uint8Array): number {
  const [high, low] = instruction(main, 0x80e2, [0x2d7c, null, null, 0x0046], 'the place set up (move.l #, $46)');
  instruction(main, 0x8716, [0x342e, 0x0028, 0x202e, 0x0046, 0x2200, 0xd282], 'the position moved on by the speed');
  const moved = (count: number, speed: number, loop: number, what: string) => {
    const [ticks] = instruction(main, count, [0x3e3c, null, 0x3f07], `${what}'s ticks (move.w #, d7)`);
    const [positions] = instruction(main, speed, [0x3d7c, null, 0x0028], `${what}'s speed (move.w #, $28)`);
    instruction(main, loop, [0x51cf], `${what}'s ticks counted (dbra d7)`);
    return (ticks + 1) * positions;
  };
  const place =
    high * 0x10000 +
    low +
    moved(0x80ea, 0x80f0, 0x8106, 'the setting up') +
    moved(0x2336, 0x2340, 0x2382, "the line-up's approach");
  if (place !== LAP) throw romDiffers("The player's place at GO is not its lap's start");
  return 0;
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
 * Its colours from gate to gate, its race's crossings of its line, CP1 and CP2 as its program steps its times of day at each (K,
 * 2026-12-12, 2026-12-14): before its first gate its first set; from each gate to the next, its last to `end`, the set its
 * step there steps to, a step that changes the time mixing from the set before over the whole stretch, one that holds
 * it the same set throughout.
 */
function gateStretches<T extends { readonly time: TimeOfDay }>(
  gates: readonly number[],
  end: number,
  sets: readonly T[],
): ColorStretch<T>[] {
  const same = (a: TimeOfDay, b: TimeOfDay) => a.time === b.time && a.overcast === b.overcast;
  return [
    ...(gates[0]! > 0 ? [{ from: 0, to: gates[0]!, colors: sets[0]!, before: null }] : []),
    ...gates.map((from, k) => ({
      from,
      to: gates[k + 1] ?? end,
      colors: sets[k + 1]!,
      before: same(sets[k]!.time, sets[k + 1]!.time) ? null : sets[k]!,
    })),
  ];
}

/**
 * Its objects on its race: every record its program puts out, lap by lap, from its place at GO to its road's end `end`
 * (road positions), each at its station by `station`; the program puts a record out as the position `ahead` of the
 * player passes it (M 0x8754), at the lap word then, its line's crossings so far (M 0x27C2), those ahead of GO as its
 * race is set up (`goPlace`) at 0 (M 0x191C), its pieces drawn as its type draws them at that lap word and at the time
 * of day `timeAt` its station.
 */
function wecLeMans24RaceObjects(
  main: Uint8Array,
  records: readonly RoadsideRecord[],
  go: number,
  end: number,
  station: (p: number) => number,
  timeAt: (s: number) => number,
) {
  const [high, low] = instruction(
    main,
    0x8754,
    [0xd0bc, null, null],
    'the place ahead objects are put out at (add.l #)',
  );
  const ahead = high * 0x10000 + low;
  const kept = records.filter(putOut);
  const typeOf = roadsideTypes(main, kept);
  const placed: { position: number; lap: number; record: RoadsideRecord }[] = [];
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
    const { scale, pieces } = typeOf(r.type);
    return pieces(r, { lap, time }).map((piece, order) => ({
      course: RACE_ID,
      record: k,
      s,
      scale,
      piece,
      order,
      time,
    }));
  });
  const byLapWord: Record<number, number> = {};
  for (const { lap } of placed) byLapWord[lap] = (byLapWord[lap] ?? 0) + 1;
  return { laid, records: placed.map(({ record }) => record), byLapWord };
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

function wecLeMans24Course(set: RomSet) {
  const [main, sub, road] = [assembleWecLeMans24Main(set), assembleWecLeMans24Sub(set), assembleWecLeMans24Road(set)];
  const clock = wecLeMans24Clock(main);
  const tiles = assembleWecLeMans24Tiles(set);
  const curve = roadTable(sub, 'curve');
  const height = roadTable(sub, 'height');
  // Its times of day (K, 2026-12-13, 2026-12-14): from its start's step, each crossing of a gate steps from one entry of
  // its table to the next.
  const crossingPlaces = raceCrossings(checkpointPositions(main), clock.laps);
  const first = startStep(main, changeTicks(main));
  const steps = timeSteps(main, first + crossingPlaces.length + 1).slice(first);
  const picture = wecLeMans24RoadPicture(main, sub, road, steps);
  const day = picture.colours(DAY);
  const half = (TRACK_LANES['wec-le-mans-24'] * LANE_METRES) / 2;
  const ground = day.ground[0]!;
  // Its ground's material by its day's two colours (`groundMaterial`), whatever the time.
  const groundIs = groundMaterial(day.ground);
  // Each time's sky: its back layer, its clouds or at an overcast time its bank of cloud, its one band, facing it; its
  // front layer's scenery, a strip along the road rather than a turn, is not laid (K, 2026-12-12).
  const skyBands = new SkyBandsReport();
  const skies = new Map<number, { image: string; yawOrigin: number }>();
  const skyOf = ({ time, overcast }: TimeOfDay) => {
    if (skies.has(time)) return skies.get(time)!;
    const image = `${ORIGINAL}-sky-${time}`;
    const colour = raceColours(main, { time, overcast });
    const back = (overcast ? cloudBankBand : cloudBand)(main, tiles, time);
    skyBands.lay(image, () => ({ layers: [back], facing: 0, ramp: { rows: skyRows(sub).map(colour) } }), PIXEL_ASPECT);
    // Its course's start lies at its original's heading 0, its background's table's first value (M 0x4A12).
    skies.set(time, { image, yawOrigin: skyYawOrigin(back.middle, bandTurn(back.width)) });
    return skies.get(time)!;
  };
  // Its road's and ground's colours at a time of day.
  const colourSet = (time: TimeOfDay) => {
    const { crossSection, ground } = picture.colours(time.time);
    return { time, crossSection, beyond: ground[0]! };
  };
  const period = stripePeriod(sub);
  const raceInputs = { go: clock.grid, metres: clock.metres, limit: picture.limit, lane: half };
  const stations = raceStations(raceInputs);
  const raceStation = stations.station;
  const end = raceEnd(curve, crossingPlaces.at(-1)!);
  // Its colours change from gate to gate.
  const raceColors = gateStretches(crossingPlaces.map(raceStation), raceStation(end), steps.map(colourSet));
  // Its skies: its first time's, then the next time's at each change, over its stretch.
  const raceSkies = [
    { s: 0, ...skyOf(steps[0]!), transition: 0 },
    ...raceColors
      .filter((t) => t.before !== null)
      .map((t) => ({ s: t.from, ...skyOf(t.colors.time), transition: t.to - t.from })),
  ];
  const records = roadside(main);
  const raceObjects = wecLeMans24RaceObjects(
    main,
    records,
    clock.grid,
    end,
    raceStation,
    // Each object at the time of its place's mix nearer it (K, 2026-12-13).
    (s) => {
      const t = raceColors.find((c) => s < c.to) ?? raceColors.at(-1)!;
      return (t.before && s < (t.from + t.to) / 2 ? t.before : t.colors).time.time;
    },
  );
  const boards = wecLeMans24Boards(main, assembleWecLeMans24Sprites(set), raceObjects.laid, picture.unit);
  const race = wecLeMans24Race({
    ...raceInputs,
    id: RACE_ID,
    name: RACE_NAME,
    curve,
    height,
    crossings: crossingPlaces,
    end,
    stations,
    colors: raceColors,
    ground: groundIs,
    period,
    leastLaneRadius: leastLaneRadius(half),
    radii: VERTICAL_RULES['wec-le-mans-24'].radii,
    gradeLimit: VERTICAL_RULES['wec-le-mans-24'].limit,
    skies: raceSkies,
    ticksASecond: TICKS_A_SECOND,
    objects: boards.placements,
  });
  const outputs = new OriginalOutputs();
  outputs.course(RACE_ID, race.document, ground);
  skyBands.write(outputs);
  for (const { image } of boards.images) outputs.file(image.path, image.bytes);
  for (const piece of boards.pieces) outputs.piece(piece);
  // Its curve table's records make its road's plan, its height table's its heights. A roadside record past its lap's end
  // is never put out, and one of a type no lap of its race draws (its gate a lap word past them) stands past its end.
  const recordsOf = (things: readonly { readonly records: readonly number[] }[]) =>
    new Set(things.flatMap((thing) => thing.records.map((k) => raceObjects.records[k]!)));
  const drawn = new Set(raceObjects.laid.map((piece) => raceObjects.records[piece.record]!));
  const account = readAccount([
    wholeTable('curve table', 'S 0x493A', curve.length),
    wholeTable('height table', 'S 0x493A', height.length),
    recordsRow({
      table: 'roadside list',
      read: 'M 0x879C',
      records,
      placed: recordsOf(boards.placements),
      rest: (record) => (drawn.has(record) ? 'unread' : 'off-course'),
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
        // Its times of day: each stretch from gate to gate, metres along it, and its times at its ends.
        times: {
          stretches: raceColors.map((t) => ({
            from: round1(t.from),
            to: round1(t.to),
            length: round1(t.to - t.from),
            times: [(t.before ?? t.colors).time.time, t.colors.time.time],
            overcast: t.colors.time.overcast,
          })),
        },
        // Its objects: records put out, by the lap word they are put out at, and pieces.
        objects: {
          records: raceObjects.records.length,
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
      laps: clock.laps,
      positionMetres: Number(clock.metres.toPrecision(6)),
      pastLine: round1((clock.grid + LAP - LINE) * clock.metres),
      pictures: {
        images: boards.images.length,
        texels: boards.images.reduce((sum, i) => sum + i.texels, 0),
        kept: boards.kept,
      },
      pixelMetres: Number(picture.pixel.toPrecision(5)),
      limit: round3(picture.limit),
      stripes: { positions: period, metres: round3(period * clock.metres) },
      bands: day.crossSection.bands.map((b) => ({
        left: round3(b.left),
        right: round3(b.right),
        colors: b.colors,
      })),
      ground: { color: ground, material: groundIs },
      skyBands: skyBands.bands,
      skyBelow: skyBands.below,
      skyRecolored: skyBands.recolored,
    },
  };
}

export const WEC_LE_MANS_24_CONVERSION: Conversion = (set) => {
  const { outputs, report } = wecLeMans24Course(set);
  return { outputs, report: { conversion: WEC_LE_MANS_24_CONVERSION_VERSION, ...report } };
};
