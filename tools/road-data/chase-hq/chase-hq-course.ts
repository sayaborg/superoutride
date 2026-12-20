/**
 * CHASE H.Q.'s conversion ([CHASE H.Q. road data](../../../docs/chase-hq-road-data.md)): its five courses, each its
 * stage's road on its side's branch of its fork (`CHASE_HQ_SIDES`) from the stage's start, laid on back for its grid, to its goal's record's end,
 * laid by `road-layout` with its plan, heights, lanes, limits, bands and materials as its programs give them, its skies
 * and its things in their Sections.
 */
import { VERTICAL_RULES } from '../shared/shared-constants.js';
import type {
  CoursePosition,
  EnvironmentDocument,
  LaneDocument,
  Lateral,
  SpriteDocument,
} from '../../../src/course/course-document.js';
import { CAMERA_DEFINITION } from '../../../src/view/camera-definition.js';
import { cameraDistance } from '../../../src/view/camera.js';
import { COURSE_DOCUMENT_LIMITS } from '../../../src/course/course-limits.js';
import { contractUnmet } from '../shared/conversion-errors.js';
import { CoursePath } from '../shared/course-path.js';
import { curveReport, round1, round3, OriginalOutputs, type Conversion } from '../shared/conversion.js';
import { laneWidths, withLanePoints } from '../shared/lane-mask.js';
import { crossings } from '../shared/overpasses.js';
import { layRoad } from '../shared/road-layout.js';
import { profileOf } from '../shared/road-profile.js';
import { partedStrips, type Material } from '../shared/road-surface.js';
import { isKerb } from '../shared/ground-material.js';
import { colorStretches, joinedChanges } from '../shared/color-stretches.js';
import type { RomSet } from '../shared/rom-set.js';
import { micrometre, simplified, spriteElement, stripElement } from '../shared/section-writing.js';
import {
  bandTurn,
  SkyBandsReport,
  pictureShown,
  sectionYawOrigin,
  SKY_HORIZON,
  skyYawOrigin,
} from '../shared/sky-baking.js';
import { gridReach, type StartGrids } from '../shared/grid-rule.js';
import { straightThrough } from '../shared/piecewise-linear.js';
import {
  arrangements,
  compositeOf,
  drawnIntervals,
  narrowGround,
  type FeatureEdge,
  type RoadPicture,
} from '../shared/two-roads.js';
import {
  backgroundMode,
  chaseHqSky,
  farPicture,
  paletteTicks,
  type SkyChange,
  skyChanges,
  SKY_MIDDLE,
  SKY_TURN,
} from './chase-hq-backgrounds.js';
import { chaseHqBands, chaseHqBoards, chaseHqInsideColor, chaseHqMouthFaces } from './chase-hq-boards.js';
import { TOP_SPEED } from './chase-hq-goals.js';
import { FOCAL_ROWS, heightChanges, heightMetres, STEP_METRES, stepGrades } from './chase-hq-heights.js';
import { SCREEN_ROWS } from '../taito/z-system-display.js';
import { lensRatio } from '../shared/screen-pieces.js';
import { laidProfile } from '../shared/vertical-curves.js';
import { coursePieces, RECORD_METRES } from './chase-hq-plan.js';
import {
  drawnMask,
  groundAlong,
  LANES,
  limitCuts,
  maskChanges,
  recordLimits,
  roadMaterial,
  roadNotTaken,
  spanBands,
  beside,
  darkRecord,
  dirtRecord,
} from './chase-hq-road-across.js';
import { chaseHqPlacements, GATE, type ChaseHqHit, type ChaseHqPlacement } from './chase-hq-objects.js';
import { chaseHqRoadLevels, chaseHqRoadPicture, type RoadColor } from './chase-hq-road-picture.js';
import {
  assembleChaseHqMain,
  assembleChaseHqSprites,
  assembleChaseHqSub,
  assembleChaseHqTiles,
  CHASE_HQ_ROAD_ROM,
} from './chase-hq-rom.js';
import {
  CHASE_HQ_GOAL,
  CHASE_HQ_SIDES,
  courseSections,
  chaseHqScale,
  POSITION_METRES,
  readRoadPalette,
  readRoads,
  STAGES,
  type ChaseHqRecord,
} from './chase-hq-road.js';
import { chaseHqPixelLaterals } from './chase-hq-things.js';
import { accountRow, readAccount, tally } from '../shared/read-account.js';
import { SECTION_RECORDS, stepHeight } from '../taito/course-records.js';

export const CHASE_HQ_CONVERSION_VERSION = 31;

/** A stage's far sky set where the original picks one at random: 0 in stages 1, 3 and 5, 2 in 2 and 4 (K, 2026-11-08). */
const STAGE_SETS = Object.freeze([0, 2, 0, 2, 0]);
/** A stage's course's side, the branch of its fork its class runs. */
const sideOf = (stage: number) => (CHASE_HQ_SIDES[stage] === 'R' ? 'right' : 'left');
/**
 * The records a record's things are put out ahead of the camera (M 0x8F44); at a stage's start the camera's record's
 * and the five after it at once (M 0x8FD6 to 0x902E).
 */
const SPAWN_AHEAD = 6;
/** The sky's picture of a far set, a background mode and a scene. */
const skyName = (set: number, mode: number, scene: number) => `chase-hq-sky-${set}-${mode}-${scene}`;

/**
 * A thing's body ([Chosen lines](../../../docs/original-road-data.md#chosen-lines)), metres right of its lateral `at`:
 * each part of its hit (`hit`, laterals `metres` each) as wide as it is, at most its picture's colored columns
 * (`colored`, from its point), and, where a car hits it on its side of P alone, the part on that side alone (P itself
 * the right's, as the lateral's top bit is); none where it has no hit or the hit knocks it away (a movable body).
 */
function bodyOf(hit: ChaseHqHit | null, at: number, metres: number, colored: readonly [number, number]) {
  if (!hit || hit.knocked) return null;
  const width = Math.min(2 * hit.half * metres, colored[1] - colored[0]);
  const parts = hit.middles.flatMap((m) => {
    let [a, b] = [m * metres - width / 2, m * metres + width / 2];
    if (hit.ownSide) [a, b] = at >= 0 ? [Math.max(a, -at), b] : [a, Math.min(b, -at)];
    return b - a > 1e-6 ? [{ across: (a + b) / 2, width: b - a }] : [];
  });
  return parts.length ? parts : null;
}

/** A tunnel's far mouth: its kind's bit 3, as the mouths' composers test it (M 0x45206, 0x4678E). */
const EXIT_MOUTH = 0x08;

/** The lanes set in a record's drawn mask, left to right. */
const setLanes = (sub: Uint8Array, r: ChaseHqRecord) => LANES.filter((_, k) => (drawnMask(sub, r) >> (6 - k)) & 1);

export function chaseHqCourses(set: RomSet) {
  const main = assembleChaseHqMain(set),
    sub = assembleChaseHqSub(set),
    tiles = assembleChaseHqTiles(set);
  const roads = readRoads(main);
  const picture = chaseHqRoadPicture(main, sub, set.data(CHASE_HQ_ROAD_ROM));
  const scale = chaseHqScale(main, picture.programLane);
  const levels = chaseHqRoadLevels(sub);
  const tickMetres = TOP_SPEED * POSITION_METRES;
  const outputs = new OriginalOutputs();
  const skies = new Set<string>();
  const skyBands = new SkyBandsReport();
  // Each course's records to the end of its goal's, each with its road's index and its place in that road.
  const courseRecords = (stage: number, side: 'left' | 'right') =>
    courseSections(roads, stage, side)
      .flatMap(([road, section]) =>
        roads[road]![section]!.records.map((record, k) => ({
          record,
          road,
          section,
          index: section * SECTION_RECORDS + k,
        })),
      )
      .slice(0, Math.floor(CHASE_HQ_GOAL / RECORD_METRES) + 1);
  // The things each course's records place, and their kinds' pictures, a pixel at its full size by the projection.
  const place = chaseHqPlacements(main);
  const metresAcross = scale.lateral;
  // A record's things, put out as the camera enters the record six behind it, from the table of the road the camera
  // is on (0x10A019, turned to the chase road as the camera enters it, M 0x8F12 to 0x8F24); none of record 6's, as the
  // camera starts in record 0.
  const spawned = (recs: ReturnType<typeof courseRecords>, k: number) =>
    k === SPAWN_AHEAD
      ? []
      : place(recs[Math.max(0, k - SPAWN_AHEAD)]!.road, recs[k]!.index, recs[k]!.record).map((thing) => ({
          ...thing,
          record: k,
        }));
  const courseThings = Array.from({ length: STAGES }, (_, stage) => {
    const recs = courseRecords(stage, sideOf(stage));
    return recs.flatMap((_, k) => spawned(recs, k));
  });
  // The things of the fork's branch not taken: its first six records', put out as the course's are (M 0x9006 to
  // 0x9020, 0x9052 to 0x9098).
  const notTakenThings = Array.from({ length: STAGES }, (_, stage) => {
    const recs = courseRecords(stage, sideOf(stage));
    const others = courseRecords(stage, sideOf(stage) === 'left' ? 'right' : 'left');
    const fork = others.findIndex((r, k) => r.road !== recs[k]!.road || r.section !== recs[k]!.section);
    if (fork <= SPAWN_AHEAD) throw contractUnmet(`STAGE ${stage + 1}'s fork lies within the start's records`);
    return others.slice(fork, fork + SPAWN_AHEAD).flatMap((_, j) => spawned(others, fork + j));
  });
  // A gate's middle and a bank of cloud bands across the road; a tunnel's mouth its face.
  const sprites = assembleChaseHqSprites(set);
  const pixel = chaseHqPixelLaterals(main) * metresAcross;
  const kindsOf = (across?: 'gate' | 'mouth' | 'bank') =>
    [...courseThings, ...notTakenThings]
      .flat()
      .filter((thing) => thing.across === across)
      .map((thing) => thing.kind);
  const boards = chaseHqBoards(main, sprites, kindsOf(), pixel);
  const bands = [
    ...chaseHqBands(main, sprites, kindsOf('gate'), pixel),
    ...chaseHqBands(main, sprites, kindsOf('bank'), pixel, true),
  ];
  const faces = chaseHqMouthFaces(main, sprites, kindsOf('mouth'), pixel);
  // Its tunnels' inside: its far mouths' palette line's one color.
  const inside = chaseHqInsideColor(
    main,
    kindsOf('mouth').filter((kind) => kind & EXIT_MOUTH),
  );
  for (const image of [
    ...boards.map((b) => b.image),
    ...bands.map((b) => b.image),
    ...[...faces.values()].map((f) => f.image),
  ])
    outputs.file(image.path, image.bytes);
  const boardOf = new Map(boards.map((b) => [b.kind, b]));
  const bandOf = new Map(bands.map((b) => [b.kind, b]));
  /** A thing's sprites, each its image, palette, lateral right of the thing's, height and body. */
  const spritesOf = (thing: ChaseHqPlacement, lateral: number) => {
    if (thing.across === 'gate' || thing.across === 'bank') {
      const band = bandOf.get(thing.kind)!;
      // A bank floats at its height above the road, its picture's clear rows above that.
      const height = (thing.height ?? 0) * heightMetres(scale);
      return [
        { image: band.name, palette: band.palette, lateral: 0, groundOffset: height + band.groundOffset, body: null },
      ];
    }
    if (thing.across === 'mouth') {
      const face = faces.get(thing.kind)!;
      return [
        {
          image: face.name,
          palette: face.palette,
          lateral: 0,
          groundOffset: 0,
          // No body: a tunnel's walls, its limits from face to face, are where the car meets it (K, 2026-12-20).
          body: null,
        },
      ];
    }
    const board = boardOf.get(thing.kind)!;
    const sprite = {
      image: board.name,
      palette: board.palette,
      lateral: 0,
      groundOffset: board.groundOffset,
      body: bodyOf(thing.hit, lateral, metresAcross, board.colored),
    };
    // What a hit knocks away is thrown whole: a movable body on its point, as wide as its hit, at most its picture.
    if (!thing.hit?.knocked) return [sprite];
    const width = Math.min(2 * thing.hit.half * metresAcross, board.colored[1] - board.colored[0]);
    return [{ ...sprite, body: width, thrown: true as const }];
  };
  // Its heights' factor: its lens ratio (K, 2026-12-06).
  const factor = lensRatio(FOCAL_ROWS, SCREEN_ROWS);
  // What its read account counts, over its five courses.
  const counted = {
    tableThings: [] as boolean[],
    eventThings: [] as boolean[],
    read: { sets: new Set<number>(), modes: new Set<number>(), scenes: new Set<number>(), palettes: new Set<number>() },
    shown: {
      sets: new Set<number>(),
      modes: new Set<number>(),
      scenes: new Set<number>(),
      palettes: new Set<number>(),
    },
    // The palettes the stages' changes show, before any is joined with the next.
    changed: new Set<number>(),
    changes: 0,
    tunnels: { records: 0, placed: 0 },
    dirt: 0,
    gates: { records: 0, dark: 0 },
  };
  const courses = Array.from({ length: STAGES }, (_, stage) => {
    const side = sideOf(stage);
    const id = `chase-hq-${stage + 1}`;
    const name = `STAGE ${stage + 1}`;
    const goal = CHASE_HQ_GOAL;
    const sectioned = courseRecords(stage, side);
    const records = sectioned.map((r) => r.record);
    // The fork's other branch, the road not taken, its records beside the course's.
    const other = courseSections(roads, stage, side === 'left' ? 'right' : 'left')
      .flatMap(([road, section]) => roads[road]![section]!.records)
      .slice(0, records.length);
    const notTaken = roadNotTaken(
      scale,
      sub,
      records,
      other,
      sectioned.map((r) => r.section),
    );
    const first = records[0]!;
    const recordAt = (s: number) =>
      records[Math.min(records.length - 1, Math.max(0, Math.floor(s / RECORD_METRES + 1e-9)))]!;
    // The own car alone at GO in its stage's start's rightmost lane, the general form on it and its left neighbour.
    const lanesAtStart = setLanes(sub, first);
    const own = lanesAtStart.at(-1)!;
    const ownLateral = (LANES.indexOf(own) - 3 + 0.5) * scale.lane;
    const [limitLeft, limitRight] = recordLimits(main, scale, first);
    const stand = (s: number): StartGrids => ({
      origin: { s, lateral: { lane: own, side: 'center', offset: 0 } },
      originals: { car: { places: [{ ahead: 0, right: 0 }] } },
      limits: [ownLateral - limitLeft, limitRight - ownLateral],
      lanes: [LANES[LANES.indexOf(own) - 1]!, own],
      meet: -scale.lane / 2,
      laneWidth: scale.lane,
    });
    // Laid on back for its grids and the camera behind their rearmost slot, as TURBO OUTRUN's leg is.
    const back = Math.ceil(gridReach(stand(0)) + cameraDistance(CAMERA_DEFINITION));
    const at = (s: number) => s - back;
    // Its plan: the start's heading laid on back straight, then its records turned as the sky turns.
    const pieces = [{ length: back, turn: 0 }, ...coursePieces(main, records)];
    const length = back + records.length * RECORD_METRES;
    // Its things at their stations, in station order, those placed off the course left out.
    const onCourse = (s: number) => s >= 0 && s <= length;
    for (const thing of courseThings[stage]!)
      (thing.table ? counted.tableThings : counted.eventThings).push(
        onCourse(back + thing.record * RECORD_METRES + thing.ahead * POSITION_METRES),
      );
    const things = courseThings[stage]!.map((thing) => {
      const lateral = thing.lateral * metresAcross;
      return {
        s: back + thing.record * RECORD_METRES + thing.ahead * POSITION_METRES,
        lateral,
        kind: thing.kind,
        record: thing.record,
        across: thing.across,
        hit: thing.hit,
        sprites: spritesOf(thing, lateral),
      };
    })
      .filter((t) => onCourse(t.s))
      .sort((a, b) => a.s - b.s || a.lateral - b.lateral);
    // Its tunnels ([Tunnels](../../../docs/original-road-data.md#tunnels)): each near mouth and the far mouth after it,
    // each mouth placed once, their windows its knots.
    const mouths = things.filter((t) => t.across === 'mouth');
    const tunnels = mouths.flatMap((entry, i) => {
      if (entry.kind & EXIT_MOUTH) return [];
      const exit = mouths[i + 1];
      if (!exit || !(exit.kind & EXIT_MOUTH))
        throw contractUnmet(`A tunnel's near mouth at ${round1(entry.s)} m has no far one`);
      return [{ entry, exit }];
    });
    // A tunnel's walls are its limits from its near mouth's face to its far mouth's (K, 2026-12-20): the original's
    // begin at the near mouth's record's start and end at the far mouth's record's end, half a record beyond each face,
    // where the limits are the outside's instead.
    const recordIndex = (s: number) =>
      Math.min(records.length - 1, Math.max(0, Math.floor(at(s) / RECORD_METRES + 1e-9)));
    const limitsCut = limitCuts(main, scale, records);
    const walls = tunnels.map(({ entry, exit }) => {
      const [first, last] = [recordIndex(entry.s), recordIndex(exit.s)];
      for (const k of [first, last + 1])
        if (!limitsCut.some((c) => Math.abs(c - k * RECORD_METRES) < 1e-6))
          throw contractUnmet(`A tunnel's walls do not change the limits at its mouth's record (${round1(entry.s)} m)`);
      return { first, last, entry: entry.s, exit: exit.s };
    });
    const limitsAt = (s: number) => {
      let k = recordIndex(s);
      for (const w of walls) {
        if (k === w.first && s < w.entry - 1e-6) k = w.first - 1;
        else if (k === w.last && s >= w.exit - 1e-6) k = w.last + 1;
      }
      return recordLimits(main, scale, records[k]!);
    };
    const crossed = crossings(pieces, back + goal, STEP_METRES);
    // Its heights: each record's grade as the sub program adds it, times the factor; and the program's own sum of a
    // grade a step, which they are compared with.
    const read = heightChanges(
      scale,
      sub,
      records.map((r) => r.grade),
      (k) => back + k * RECORD_METRES,
    );
    const rises = {
      bends: read.bends.map((b) => ({ ...b, curvature: factor * b.curvature })),
      kinks: read.kinks.map((k) => ({ ...k, change: factor * k.change })),
    };
    const grades = stepGrades(
      scale,
      sub,
      [...records, records.at(-1)!].map((r) => r.grade),
    ).map((g) => factor * g);
    const station = (p: number) => back + p * STEP_METRES;
    // Its lanes, limits and ground.
    const masks = maskChanges(scale, sub, records);
    // A record's start on the heights' steps, so that the Sections' cuts are the profile's breaks to the bit.
    const recordStation = (s: number) =>
      station(Math.round(s / RECORD_METRES) * Math.round(RECORD_METRES / STEP_METRES));
    // The fork's record's start, and the start of the 12.3 m before it over which its lanes narrow while its picture
    // stays the original's one road, cut apart.
    const forkSteps = Math.round(notTaken.from / RECORD_METRES) * Math.round(RECORD_METRES / STEP_METRES);
    const forkAt = station(forkSteps);
    const narrowing = station(forkSteps - Math.round(masks.lanes.smoothing / STEP_METRES));
    const notTakenAt = (k: number) => station(forkSteps + (k * notTaken.step) / STEP_METRES);
    const forkEnd = notTakenAt(notTaken.steps);
    /** The road not taken's P at station `s`, metres right of the course's, straight between its table's steps. */
    const offsetAt = (s: number) => {
      const k = (s - forkAt) / (notTakenAt(1) - forkAt),
        k0 = Math.floor(k + 1e-9);
      return notTaken.offset(k0) + (notTaken.offset(k0 + 1) - notTaken.offset(k0)) * (k - k0);
    };
    // The things beside the road not taken, those on it as it is drawn, each at its lateral from that road's P, its
    // picture with no body: the car, held within its limits, reaches none, and one whose hit lies within them is
    // reported (`reached`).
    const notTakenRecord = notTakenThings[stage]![0]?.record;
    if (notTakenRecord !== undefined && Math.abs(notTakenRecord * RECORD_METRES - (forkAt - back)) > 1e-6)
      throw contractUnmet(`STAGE ${stage + 1}'s road not taken is not drawn from its branch's first record`);
    const reached: { at: number; lateral: number; image: string }[] = [];
    const besideThings = notTakenThings[stage]!.flatMap((thing) => {
      const s = back + thing.record * RECORD_METRES + thing.ahead * POSITION_METRES;
      const drawn = s >= forkAt - 1e-6 && s <= forkEnd + 1e-6;
      (thing.table ? counted.tableThings : counted.eventThings).push(drawn);
      if (!drawn) return [];
      const lateral = offsetAt(s) + thing.lateral * metresAcross;
      const sprites = spritesOf(thing, lateral).map((sprite) => ({ ...sprite, body: null, thrown: undefined }));
      const [limitLeft, limitRight] = limitsAt(s);
      const half = (thing.hit?.half ?? 0) * metresAcross;
      if (
        thing.hit?.middles.some(
          (m) =>
            Math.min(limitRight, lateral + m * metresAcross + half) -
              Math.max(limitLeft, lateral + m * metresAcross - half) >
            1e-6,
        )
      )
        reached.push({ at: round1(s), lateral: round3(lateral), image: sprites[0]?.image ?? '' });
      return [{ s, lateral, kind: thing.kind, record: thing.record, across: thing.across, hit: thing.hit, sprites }];
    });
    const standing = [...things, ...besideThings].sort((a, b) => a.s - b.s || a.lateral - b.lateral);
    // Its Sections' cuts: where its limits change and where the fork narrows; and in a long passage at a record's start
    // where the sprites since the cut before would pass the Section's `spritePlacements`, expanded.
    const firstCuts = [
      ...limitsCut.map(
        (c) =>
          walls.find((w) => Math.abs(c - w.first * RECORD_METRES) < 1e-6)?.entry ??
          walls.find((w) => Math.abs(c - (w.last + 1) * RECORD_METRES) < 1e-6)?.exit ??
          recordStation(c),
      ),
      narrowing,
    ];
    const spriteCuts: number[] = [];
    let since = 0;
    for (let k = 0; k < records.length; k++) {
      const [from, to] = [recordStation(k * RECORD_METRES), recordStation((k + 1) * RECORD_METRES)];
      if (firstCuts.some((c) => c >= from - 1e-6 && c < to - 1e-6)) since = 0;
      const n = standing
        .filter((t) => (k === 0 || t.s >= from - 1e-6) && t.s < to - 1e-6)
        .reduce((sum, t) => sum + t.sprites.length, 0);
      if (since + n > COURSE_DOCUMENT_LIMITS.spritePlacements) {
        spriteCuts.push(from);
        since = 0;
      }
      since += n;
    }
    const cuts = [...new Set([...firstCuts, ...spriteCuts])].sort((a, b) => a - b);
    const lanes = laneWidths(
      masks.lanes,
      0,
      masks.first,
      masks.changes.map((c) => ({ ...c, at: recordStation(c.at) })),
      cuts,
    );
    const groundRuns = groundAlong(records, (e) => readRoadPalette(main, e).ground);
    const ground = {
      left: groundRuns.left.map(([s, m], i) => [i === 0 ? 0 : s + back, m] as const),
      right: groundRuns.right.map(([s, m], i) => [i === 0 ? 0 : s + back, m] as const),
    };
    const reach = Math.max(...records.map((r) => Math.max(...recordLimits(main, scale, r).map(Math.abs))));
    // Its skies and colors: the stage's start's, then each change of set, mode, scene or road palette where its record
    // starts, over the ticks it takes (the scene's fade, the road palette's steps, the longer) at top speed without
    // the turbo; changes the next of which begins before it has ended joined into one (`joinedChanges`).
    const recordChanges = skyChanges(
      records.map((r) => ({ mode: backgroundMode(main, r), scene: r.scene, palette: r.palette })),
      STAGE_SETS[stage]!,
      (a, b) => {
        const [p, q] = [readRoadPalette(main, a), readRoadPalette(main, b)];
        return paletteTicks([...p.body, ...p.ground], [...q.body, ...q.ground]);
      },
    );
    const changes = joinedChanges(
      recordChanges,
      recordChanges.slice(1).map((c) => ({ at: c.record * RECORD_METRES + back, length: c.ticks * tickMetres })),
    );
    for (const r of records) {
      const mode = backgroundMode(main, r);
      if (mode !== null) {
        counted.read.modes.add(mode);
        for (const set of mode === 4 ? [1] : [0, 2]) counted.read.sets.add(set);
      }
      counted.read.scenes.add(r.scene);
      counted.read.palettes.add(r.palette);
    }
    for (const c of recordChanges) counted.changed.add(c.palette);
    for (const c of changes.colors) {
      counted.shown.sets.add(c.set);
      counted.shown.modes.add(c.mode);
      counted.shown.scenes.add(c.scene);
      counted.shown.palettes.add(c.palette);
    }
    counted.changes += recordChanges.length;
    const stretches = colorStretches(changes.colors, changes.changes, 0, length);
    // Its sky's knots, each its far band's picture facing where the original lays it (`SKY_MIDDLE`).
    const skyKnots = pictureShown(
      changes.colors.map((c, i) => ({
        s: i === 0 ? 0 : changes.changes[i - 1]!.at,
        image: skyName(c.set, c.mode, c.scene),
        transition: i === 0 ? 0 : changes.changes[i - 1]!.length,
        sky: c,
      })),
      (k) => farPicture(k.sky.set, k.sky.mode),
    );
    for (const k of skyKnots) {
      skies.add(k.image);
      skyBands.lay(k.image, () => chaseHqSky(main, tiles, k.sky.set, k.sky.mode, k.sky.scene), 1);
    }
    const path = new CoursePath(pieces);
    const yawOrigin = skyYawOrigin(SKY_MIDDLE, bandTurn(SKY_TURN));
    // Its edges' material by record: a kerb's where its edge's colors over the lit banks are a kerb's against its body's
    // (`isKerb`), in its road palette entry, the same in a tunnel; the dirt road's its own.
    const kerbs = new Map<number, boolean>();
    const kerbIn = (palette: number) => {
      if (!kerbs.has(palette)) {
        const of = (pick: (b: (typeof picture.banks)[number]) => RoadColor) =>
          picture.banks.map((b) => color(pick(b), palette));
        kerbs.set(
          palette,
          isKerb(
            of((b) => b.edge[0]!),
            of((b) => b.body),
          ),
        );
      }
      return kerbs.get(palette)!;
    };
    const edgeMaterial = (r: ChaseHqRecord): Material =>
      dirtRecord(r) ? roadMaterial(r) : kerbIn(r.palette) ? 'KERB' : roadMaterial(r);
    // A color of the road's in a road palette entry (a change's).
    const color = (c: RoadColor, palette: number) => {
      if ('stage' in c) return picture.stageColors(stage)[c.stage]!;
      if ('fixed' in c) return c.fixed;
      const p = readRoadPalette(main, palette);
      return [...p.body, ...p.ground][c.road]!;
    };
    // A Section's centre lane, which the Link before it continues: the first of c, d, b, e, a and f wide all the way
    // from its start to the next cut, within which every Section that starts there ends.
    // A lane's width at `s`, at a cut the one after it, or with `before` the one before it.
    const laneWidthAt = (k: number, s: number, before = false) => {
      const pieces = lanes[k]!.pieces;
      return ([...pieces].reverse().find((p) => p.from <= s + (before ? -1e-9 : 1e-9)) ?? pieces[0]!).width(s);
    };
    const centreFrom = (from: number) => {
      const to = cuts.find((c) => c > from + 1e-6) ?? length;
      const along = [
        from,
        ...Array.from({ length: Math.ceil((to - from) / STEP_METRES) }, (_, k) =>
          Math.min(to, from + (k + 1) * STEP_METRES),
        ),
      ];
      const lane = ['c', 'd', 'b', 'e', 'a', 'f'].find((l) =>
        along.every((s) => laneWidthAt(LANES.indexOf(l), s, s === to) > 0),
      );
      if (!lane) throw contractUnmet(`${name} has no lane wide all the way from ${from} m`);
      return lane;
    };
    // A record's drawn mask's sides, metres right of P.
    const maskSides = (r: ChaseHqRecord): readonly [number, number] => {
      const set = setLanes(sub, r).map((l) => LANES.indexOf(l));
      return [(set[0]! - 3) * scale.lane, (set.at(-1)! - 2) * scale.lane];
    };
    // The course's lanes' sides at station `s`, metres right of P.
    const laneSides = (s: number): readonly [number, number] => [
      -[0, 1, 2].reduce((sum, k) => sum + laneWidthAt(k, s), 0),
      [3, 4, 5].reduce((sum, k) => sum + laneWidthAt(k, s), 0),
    ];
    const edge = picture.edgeMetres;
    // Its stripes: the banks step along the road from the stage's start, eight a record, each Strip's colors its
    // bank's in its colors' stretch (`partedStrips`).
    // A Section as its Strips are written: its start's station, its size as written and its stations' Positions.
    interface SectionFrame {
      readonly from: number;
      readonly to: number;
      readonly size: number;
      readonly positionAt: (s: number) => CoursePosition;
    }
    // The stretches of records `recs` where `holds` holds, metres from the course's start.
    const runsOf = (recs: readonly ChaseHqRecord[], holds: (r: ChaseHqRecord) => boolean) => {
      const out: [number, number][] = [];
      recs.forEach((r, i) => {
        if (!holds(r)) return;
        const [from, to] = [back + i * RECORD_METRES, back + (i + 1) * RECORD_METRES];
        const last = out.at(-1);
        if (last && Math.abs(last[1] - from) < 1e-6) last[1] = to;
        else out.push([from, to]);
      });
      return out.map(([from, to]) => [round1(from), round1(to)]);
    };
    // Under each gate, from its first middle to its second, the course's road is dark: the main program gives the sub
    // program the two middles' places (M 0x45A30 to 0x45A96, 0x4064C), which darkens road A's rows between them
    // (S 0x33B0), at once at both ends.
    const gates = [...new Set(things.filter((t) => t.across === 'gate').map((t) => t.record))].map((record) => {
      const middles = things.filter((t) => t.across === 'gate' && t.record === record).map((t) => t.s);
      return [Math.min(...middles), Math.max(...middles)] as const;
    });
    // Each road's places along it as its records give them: lit, dark (a tunnel's records, at once at their ends, and
    // the course's road under its gates) or the dirt road's (the course's road alone, the sub program drawing the dirt
    // road on road A); where they may change, the records' ends and the gates'.
    type Place = 'lit' | 'dark' | 'dirt';
    const placesOf =
      (recs: readonly ChaseHqRecord[], course: boolean) =>
      (s: number): Place => {
        const r = recs[Math.min(recs.length - 1, Math.max(0, Math.floor((s - back) / RECORD_METRES + 1e-9)))]!;
        if (course && dirtRecord(r)) return 'dirt';
        const gated = course && gates.some(([from, to]) => s >= from - 1e-9 && s < to - 1e-9);
        return darkRecord(r) || gated ? 'dark' : 'lit';
      };
    const places = [placesOf(records, true), placesOf(other, false)];
    // A tunnel is placed where its two knots are: as many as its records' dark stretches.
    counted.tunnels.records += runsOf(records, darkRecord).length;
    counted.tunnels.placed += tunnels.length;
    counted.dirt += records.filter(dirtRecord).length;
    counted.gates.records += records.filter((r) => r.event === GATE).length;
    counted.gates.dark += gates.length;
    const placeEnds = [gates.flat(), []] as const;
    // A band's part: its edges, its body, the ground beyond, or a body line's pen.
    type Part = 'edge' | 'body' | 'ground' | number;
    // A part's colors by bank in a set, at a place: the dirt road its one color across the whole view.
    const partBanks =
      (part: Part, place: Place) =>
      (set: SkyChange): readonly number[] =>
        place === 'dirt'
          ? picture.banks.map(() => color(picture.dirt, set.palette))
          : (place === 'dark' ? picture.dark : picture.banks).map((b) =>
              color(
                part === 'edge' ? b.edge[0]! : part === 'body' ? b.body : part === 'ground' ? b.ground : b.pens[part]!,
                set.palette,
              ),
            );
    // A band's part's Strips over stations `[a, b]` of a Section on road `road`, cut where its places change, each in
    // its place's colors (a line only where its colors are not its body's), in Section metres as the Section writes
    // them, so that a repeat's last stripe ends within it as the Section resolves it.
    const parted = (
      a: number,
      b: number,
      left: Lateral | null,
      right: Lateral | null,
      part: Part,
      material: Material | null,
      frame: SectionFrame,
      road = 0,
    ) => {
      const placeAt = places[road]!;
      const ends = [...placeEnds[road]!];
      for (let k = Math.floor((a - back) / RECORD_METRES) + 1; back + k * RECORD_METRES < b - 1e-9; k++)
        ends.push(back + k * RECORD_METRES);
      const cuts = [
        a,
        ...[...new Set(ends)]
          .filter((s) => s > a + 1e-9 && s < b - 1e-9 && placeAt(s) !== placeAt(s - 1e-6))
          .sort((x, y) => x - y),
        b,
      ];
      const local = (s: number) => Math.min(frame.size, micrometre(s - frame.from));
      const at = (x: number) => frame.positionAt(x >= frame.size - 1e-9 ? frame.to : frame.from + x);
      return cuts.slice(0, -1).flatMap((from, j) => {
        const place = placeAt((from + cuts[j + 1]!) / 2);
        return partedStrips(
          stretches.map((t) => ({ ...t, from: t.from - frame.from, to: t.to - frame.from })),
          partBanks(part, place),
          typeof part === 'number' ? partBanks('body', place) : null,
          RECORD_METRES,
          back - frame.from,
          local(from),
          local(cuts[j + 1]!),
          material,
          (x, y, c, m) => stripElement(at(x), at(y), left, right, c, m),
        );
      });
    };
    // A road's picture as the TC0150ROD draws it at its nearest row, metres from its centre: an edge band, its body
    // over six lanes with the lines its body line draws (those beyond six lanes lie under its edges), an edge band. A
    // road laid where it passes (`compositeOf`) draws its lines only within its body's sides, each clipped to them.
    const half = 3 * scale.lane;
    const lines = picture.lines.filter((l) => l.left >= -half && l.right <= half);
    const road: RoadPicture = [
      { at: -half - edge, right: 'edge' },
      { at: -half, right: 'surface' },
      ...lines.flatMap((l) => [
        { at: l.left, right: 'line' as const },
        { at: l.right, right: 'surface' as const },
      ]),
      { at: half, right: 'edge' },
      { at: half + edge, right: 'outside' },
    ];
    const lineAt = lines.flatMap((l) => [l.left, l.right]);
    const feature = (e: FeatureEdge) => road.findIndex((f) => f.at === e.at);
    /** A road as its picture is laid: its body's sides at `s` (metres right of P), its centre, and how each is written. */
    interface LaidRoad {
      readonly sides: (s: number) => readonly [number, number];
      readonly centre: (s: number) => number;
      readonly written: readonly [Lateral, Lateral];
      readonly line: (x: number) => Lateral;
    }
    // A laid road's picture's edges at `s`, its lines clipped to its body's sides, and which side each line's edge is
    // clipped to (-1, 1, or 0 where it lies within).
    const placed = (r: LaidRoad, s: number) => {
      const [l, rr] = r.sides(s);
      const c = r.centre(s);
      // A line's edge within a micrometre of a side lies on it, as the Section writes laterals.
      const clips = lineAt.map((x) => (c + x < l + 1e-6 ? -1 : c + x > rr - 1e-6 ? 1 : 0));
      return {
        edges: [l - edge, l, ...lineAt.map((x, k) => (clips[k]! < 0 ? l : clips[k]! > 0 ? rr : c + x)), rr, rr + edge],
        clips,
      };
    };
    // The Strips of laid roads' pictures over `[a, b]`, the roads straight between `knots`: each line, and with
    // `edges` each edge band, the pictures show in the TC0150ROD's order, between its two features' edges, cut where
    // the arrangement changes (`arrangements`, a line clipped where a body's side crosses it) and drawn in where it
    // narrows to nothing (`drawnIntervals`), striped by its banks, a line only where its color is not the body's.
    const pictureStrips = (
      a: number,
      b: number,
      roads: readonly LaidRoad[],
      knots: readonly number[],
      edges: boolean,
      frame: SectionFrame,
    ) => {
      const breaks = [...knots];
      for (let i = 0; i + 1 < knots.length; i++) {
        const [s0, s1] = [knots[i]!, knots[i + 1]!];
        for (const r of roads)
          for (const x of lineAt)
            for (const k of [0, 1]) {
              const d = (s: number) => r.centre(s) + x - r.sides(s)[k]!;
              const [d0, d1] = [d(s0), d(s1)];
              if (d0 * d1 < 0) breaks.push(s0 + ((s1 - s0) * d0) / (d0 - d1));
            }
      }
      const edgesAt = (s: number) => roads.map((r) => placed(r, s).edges);
      const regimes = arrangements(
        a,
        b,
        breaks,
        (s) => edgesAt(s).flat(),
        (s) => {
          const clips = roads.map((r) => placed(r, s).clips);
          const list = compositeOf(
            edgesAt(s),
            roads.map(() => road),
            levels,
          ).map((i) => ({ ...i, clips }));
          return { key: JSON.stringify(list), intervals: list };
        },
      );
      const writtenAt = (e: FeatureEdge, clips: readonly (readonly number[])[]) => {
        const r = roads[e.road]!;
        const k = feature(e);
        if (k === 0) return beside(r.written[0], -edge);
        if (k === road.length - 1) return beside(r.written[1], edge);
        if (k === 1) return r.written[0];
        if (k === road.length - 2) return r.written[1];
        const clip = clips[e.road]![k - 2]!;
        return clip < 0 ? r.written[0] : clip > 0 ? r.written[1] : r.line(lineAt[k - 2]!);
      };
      const across = (i: { left: FeatureEdge; right: FeatureEdge }) => (s: number) =>
        edgesAt(s)[i.right.road]![feature(i.right)]! - edgesAt(s)[i.left.road]![feature(i.left)]!;
      return [...drawnIntervals(regimes, across)].flatMap(({ interval, from, to }) => {
        if (interval.paint === 'edge' && !edges) return [];
        const [left, right] = [writtenAt(interval.left, interval.clips), writtenAt(interval.right, interval.clips)];
        if (interval.paint === 'edge') return parted(from, to, left, right, 'edge', null, frame, interval.left.road);
        const k = [feature(interval.left), feature(interval.right)].find((j) => j >= 2 && j < road.length - 2)!;
        const pen = lines[Math.floor((k - 2) / 2)]!.pen;
        return parted(from, to, left, right, pen, null, frame, interval.left.road);
      });
    };
    // Sides as a Section writes them: their values at `knots` to the micrometre, straight between.
    const writtenSides = (knots: readonly number[], f: (s: number) => readonly [number, number]) => {
      const values = knots.map((s) => f(s).map(micrometre) as unknown as readonly [number, number]);
      return (s: number): readonly [number, number] => {
        let i = 0;
        while (i + 2 < knots.length && s > knots[i + 1]!) i++;
        const [a, b] = [knots[i]!, knots[i + 1] ?? knots[i]!];
        const t = b > a ? Math.min(1, Math.max(0, (s - a) / (b - a))) : 0;
        const [p, q] = [values[i]!, values[i + 1] ?? values[i]!];
        return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      };
    };
    // The course's lanes' sides at `s` as a Section writes its lanes, each lane's width to the micrometre.
    // (at its Section's end `end`, the widths before the cut).
    const writtenLaneSides =
      (end: number) =>
      (s: number): readonly [number, number] => [
        -[0, 1, 2].reduce((sum, k) => sum + micrometre(laneWidthAt(k, s, s === end)), 0),
        [3, 4, 5].reduce((sum, k) => sum + micrometre(laneWidthAt(k, s, s === end)), 0),
      ];
    // The course's road laid over a Section straight between `knots`: its lanes' sides, or `across` (metres right of P)
    // where its picture is not its lanes'; its centre P.
    const courseRoad = (
      present: readonly string[],
      knots: readonly number[],
      end: number,
      across?: readonly [number, number],
    ): LaidRoad => ({
      sides: across ? () => across : writtenSides(knots, writtenLaneSides(end)),
      centre: () => 0,
      written: across ?? [
        { lane: present[0]!, side: 'left', offset: 0 },
        { lane: present.at(-1)!, side: 'right', offset: 0 },
      ],
      line: (x) => micrometre(x),
    });
    // The road not taken over a Section's stretch `[a, b]` of the fork's 197 m, drawn with the course's road as two
    // roads (`pictureStrips`) in the TC0150ROD's order (`levels`), the course's road 0 (its road A) and the road not
    // taken road 1 (its road B): its sides and its centre three Boundaries straight between its table's steps; its
    // body over its lanes, striped as the course's, and each edge band and line the pictures show; its material
    // within the limits, and the ground between the two roads where it is no wider than `OPEN` asphalt
    // (`narrowGround`, each road's facing half its edge band beyond its lanes).
    const roadNotTakenParts = (
      [a, b]: readonly [number, number],
      present: readonly string[],
      end: number,
      frame: SectionFrame,
    ) => {
      const { positionAt } = frame;
      // Every edge is straight between the table's steps, on which the lanes' steps lie, and the lanes' points.
      const knots = withLanePoints(
        [
          a,
          ...Array.from({ length: notTaken.steps + 1 }, (_, k) => notTakenAt(k)).filter(
            (s) => s > a + 1e-6 && s < b - 1e-6,
          ),
          b,
        ],
        lanes,
      );
      // The knots on the heights' steps and the lanes' points, where the Section writes its lanes, straight between.
      const onSteps = withLanePoints(
        knots.filter(
          (s, i) =>
            i === 0 ||
            i === knots.length - 1 ||
            Math.abs((s - back) / STEP_METRES - Math.round((s - back) / STEP_METRES)) < 1e-6,
        ),
        lanes,
      );
      const sideOf = (s: number) => {
        const [l, r] = notTaken.edges(at(s));
        return [offsetAt(s) + l, offsetAt(s) + r] as const;
      };
      const boundaryOf = (id: string, f: (s: number) => number) => ({
        id,
        knots: simplified(knots.map((s) => [s, micrometre(f(s))] as [number, number])).map(([s, lateral]) => ({
          at: positionAt(s),
          lateral,
        })),
      });
      const boundaries = [
        boundaryOf('not-taken-left', (s) => sideOf(s)[0]),
        boundaryOf('not-taken-right', (s) => sideOf(s)[1]),
        boundaryOf('not-taken-centre', offsetAt),
      ];
      const left = { boundary: 'not-taken-left', offset: 0 },
        right = { boundary: 'not-taken-right', offset: 0 };
      const notTakenRoad: LaidRoad = {
        sides: writtenSides(knots, sideOf),
        centre: offsetAt,
        written: [left, right],
        line: (x) => ({ boundary: 'not-taken-centre', offset: micrometre(x) }),
      };
      // Its colors and stripes the course's (`chaseHqRoadLevels`: its banks are the course's row by row).
      const strips = [
        ...parted(a, b, left, right, 'body', null, frame, 1),
        ...pictureStrips(a, b, [courseRoad(present, onSteps, end), notTakenRoad], knots, true, frame),
      ];
      // Its material where its inner edge band lies within the limit on its side (a tunnel's wall may leave it all
      // out), and the ground between the roads where it is no wider than OPEN, both measured outward from the course:
      // that from the course's edge band to the road not taken's lanes, sides that never cross where the ground
      // narrows to nothing.
      const material = roadMaterial(other[Math.floor(at(a) / RECORD_METRES + 1e-9)]!);
      const [limitLeft, limitRight] = limitsAt(a);
      const onRight = notTaken.beside === 'right';
      const outward = (f: (s: number) => number) =>
        straightThrough(knots.map((s) => [s, (onRight ? 1 : -1) * f(s)] as const));
      const inner = outward((s) => (onRight ? sideOf(s)[0] - edge : sideOf(s)[1] + edge));
      const apart = outward((s) => (onRight ? sideOf(s)[0] - laneSides(s)[1] : sideOf(s)[1] - laneSides(s)[0]) / 2);
      const course = courseRoad(present, onSteps, end).written;
      const over = [
        ...inner
          .atMost(onRight ? limitRight : -limitLeft)
          .map((q) =>
            onRight
              ? stripElement(
                  positionAt(q.from),
                  positionAt(q.to),
                  beside(left, -edge),
                  { boundary: 'outer-right', offset: 0 },
                  null,
                  material,
                )
              : stripElement(
                  positionAt(q.from),
                  positionAt(q.to),
                  { boundary: 'outer-left', offset: 0 },
                  beside(right, edge),
                  null,
                  material,
                ),
          ),
        ...narrowGround(apart, [edge, edge], 1).map((q) =>
          onRight
            ? stripElement(positionAt(q.from), positionAt(q.to), beside(course[1], edge), left, null, material)
            : stripElement(positionAt(q.from), positionAt(q.to), right, beside(course[0], -edge), null, material),
        ),
      ];
      return { strips, over, boundaries };
    };
    const laid = layRoad({
      id,
      name,
      pieces,
      cuts,
      reach,
      road: rises,
      ...VERTICAL_RULES['chase-hq'],
      grids: stand(back),
      checkpoints: [],
      finish: { id: `${id}-GOAL`, s: back + goal },
      section: (span, positionAt) => {
        const frame = { from: span.from, to: span.to, size: positionAt(span.to).offset, positionAt };
        // The heights' steps from `from` to `to`, and the lanes' points between them, where the Section writes its lanes.
        const steps = (from: number, to: number) => {
          const out = [from];
          for (
            let s = Math.ceil((from - back) / STEP_METRES + 1e-3) * STEP_METRES + back;
            s < to - 1e-3;
            s += STEP_METRES
          )
            out.push(s);
          return withLanePoints([...out, to], lanes);
        };
        const widthOf = (k: number, s: number) => laneWidthAt(k, s, s === span.to);
        const widths = LANES.map((_, k) =>
          simplified(steps(span.from, span.to).map((s) => [s, micrometre(widthOf(k, s))])),
        );
        const present = LANES.filter((_, k) => widths[k]!.some(([, w]) => w !== 0));
        const laneDocs: LaneDocument[] = present.map((lane) => {
          const knots = widths[LANES.indexOf(lane)]!;
          return {
            kind: 'lane',
            id: lane,
            width: knots.every(([, w]) => w === knots[0]![1])
              ? knots[0]![1]
              : knots.map(([s, w]) => ({ at: positionAt(s), width: w })),
          };
        });
        // P lies between lanes c and d: the centre lane c's centre half its width left of it, else d's half right.
        const centerLane = centreFrom(span.from);
        const centre = simplified(
          steps(span.from, span.to).map((s) => [
            s,
            micrometre(((centerLane === 'c' ? -1 : 1) * widthOf(LANES.indexOf(centerLane), s)) / 2),
          ]),
        );
        const linkLane = centreFrom(span.to);
        // The stretch of the fork's 197 m within the Section, where the road not taken is drawn.
        const twoRoads = [Math.max(span.from, forkAt), Math.min(span.to, forkEnd)] as const;
        const drawn = twoRoads[1] - twoRoads[0] > 1e-6;
        const across =
          span.from >= narrowing - 1e-6 && span.to <= forkAt + 1e-6 ? maskSides(recordAt(at(forkAt) - 1)) : undefined;
        const bands = spanBands(
          sub,
          scale,
          records,
          { from: at(span.from), to: at(span.to) },
          picture.edgeMetres,
          [present[0]!, present.at(-1)!],
          across,
          drawn ? { from: at(twoRoads[0]), to: at(twoRoads[1]) } : undefined,
          [],
          edgeMaterial,
        );
        // Its road's bands, striped, an edge the picture of two roads colors its material alone.
        const bandStrips = bands.pieces.flatMap((q) => {
          const [from, to] = [q.from + back, q.to + back];
          if (q.pictured) return [stripElement(positionAt(from), positionAt(to), q.left, q.right, null, q.material)];
          return parted(from, to, q.left, q.right, q.band === 1 ? 'body' : 'edge', q.material, frame);
        });
        // Its lines, where the road not taken is not drawn: the course's road's picture alone, straight between the
        // lanes' steps.
        const lineStrips = [
          [span.from, drawn ? twoRoads[0] : span.to],
          [drawn ? twoRoads[1] : span.to, span.to],
        ]
          .filter(([sa, sb]) => sb! - sa! > 1e-6)
          .flatMap(([sa, sb]) =>
            pictureStrips(
              sa!,
              sb!,
              [courseRoad(present, steps(sa!, sb!), span.to, across)],
              steps(sa!, sb!),
              false,
              frame,
            ),
          );
        const notTakenParts = drawn
          ? roadNotTakenParts(twoRoads, present, span.to, frame)
          : { strips: [], over: [], boundaries: [] };
        const [left, right] = limitsAt(span.from);
        // The ground beyond the road's outermost bands, striped.
        const beyond = [-1, 1].flatMap((sideOf) =>
          parted(
            span.from,
            span.to,
            sideOf < 0 ? null : bands.outermost[1].right,
            sideOf < 0 ? bands.outermost[0].left : null,
            'ground',
            null,
            frame,
          ),
        );
        // Its environments: the sky's knots, but those that begin within a tunnel, and each tunnel's two, the near
        // mouth's the inside's color and the far mouth's the sky in force there, each with its mouth's window.
        const skyAt = (s: number) => [...skyKnots].reverse().find((k) => k.s <= s + 1e-6)!;
        const within = (s: number) => tunnels.find((t) => s > t.entry.s + 1e-6 && s < t.exit.s - 1e-6);
        // A knot's sky: its picture facing as where the original shows it, turned as the road turns from there.
        const sky = (k: (typeof skyKnots)[number]) => ({
          image: k.image,
          horizonY: SKY_HORIZON,
          yawOrigin: micrometre(
            sectionYawOrigin(yawOrigin, ((path.pose(span.from).heading - path.pose(k.shown).heading) * 180) / Math.PI),
          ),
        });
        const windowOf = (mouth: (typeof things)[number]) => ({
          image: faces.get(mouth.kind)!.name,
          lateral: mouth.lateral,
          groundOffset: 0,
        });
        type Knot = {
          s: number;
          background: EnvironmentDocument['background'];
          window: EnvironmentDocument['window'];
          transition: number;
        };
        const knots: Knot[] = [
          ...skyKnots
            .filter((k) => !within(k.s))
            .map((k) => ({ s: k.s, background: sky(k), window: null, transition: micrometre(k.transition) })),
          ...tunnels.flatMap((t) => [
            { s: t.entry.s, background: { color: inside.color }, window: windowOf(t.entry), transition: 0 },
            { s: t.exit.s, background: sky(skyAt(t.exit.s)), window: windowOf(t.exit), transition: 0 },
          ]),
        ].sort((a, b) => a.s - b.s);
        // At the Section's start, the knot in force there: a change begun in a Section before continues into this
        // one, which begins with its new sky; within a tunnel, the inside without a window.
        const before = [...knots].reverse().find((k) => k.s <= span.from + 1e-6)!;
        const first: Knot =
          before.s >= span.from - 1e-6
            ? before
            : within(span.from)
              ? { s: span.from, background: { color: inside.color }, window: null, transition: 0 }
              : { ...before, s: span.from, window: null, transition: 0 };
        const environment = (k: Knot): EnvironmentDocument => ({
          at: positionAt(k.s),
          name: `STAGE ${stage + 1}`,
          background: k.background,
          window: k.window,
          transition: k.transition,
        });
        const sprites: SpriteDocument[] = standing
          .filter((t) => t.s >= span.from && (t.s < span.to || (span.to >= length - 1e-6 && t.s <= span.to)))
          .flatMap((t) =>
            t.sprites.map((sprite) =>
              spriteElement({ ...sprite, at: positionAt(t.s), lateral: t.lateral + sprite.lateral }),
            ),
          );
        return {
          lanes: laneDocs,
          centerLane,
          centerLateral: centre.every(([, v]) => v === centre[0]![1])
            ? centre[0]![1]
            : centre.map(([s, lateral]) => ({ at: positionAt(s), lateral })),
          linkLane,
          strips: [...beyond, ...bandStrips, ...lineStrips, ...notTakenParts.strips],
          boundaries: notTakenParts.boundaries,
          over: notTakenParts.over,
          outermost: bands.outermost,
          limits: {
            left: [
              [span.from, left],
              [span.to, left],
            ],
            right: [
              [span.from, right],
              [span.to, right],
            ],
            ground,
          },
          environments: [
            environment(first),
            ...knots.filter((k) => k.s > span.from + 1e-6 && k.s < span.to - 1e-6).map(environment),
          ],
          sprites,
        };
      },
    });
    outputs.course(id, laid.document);
    // The road before its vertical curves, and as laid.
    const original = profileOf(rises.bends, [], rises.kinks);
    const profile = laidProfile(laid.heights);
    let departs = 0;
    for (let p = 0; p * STEP_METRES <= goal; p++)
      departs = Math.max(
        departs,
        Math.abs(original.height(station(p)) - stepHeight(grades, STEP_METRES, p * STEP_METRES)),
      );
    return {
      course: `courses/${id}.course.json`,
      name,
      records: records.length,
      laidBack: back,
      length: round3(length),
      goal,
      sections: laid.spans.length,
      // Where it crosses itself, metres along it; how far its second passage lies above its first before its vertical
      // curves, and the original's own, times the factor; and how far the curves move each passage.
      crossings: crossed.map(([a, b]) => ({
        at: [round1(a), round1(b)],
        apart: round3(original.height(b) - original.height(a)),
        moved: [a, b].map((s) => round3(profile.height(s) - original.height(s))),
        original: round3(stepHeight(grades, STEP_METRES, at(b)) - stepHeight(grades, STEP_METRES, at(a))),
      })),
      // Where the original changes its lanes at once and the course over 12.3 m (K, 2026-11-08), metres.
      lanesAtOnce: masks.atOnce.map((s) => round1(s + back)),
      heights: { factor: round3(factor), departs: round3(departs), ...curveReport(laid.heights) },
      skies: skyKnots.map((k) => ({ at: round1(k.s), image: k.image, transition: round1(k.transition) })),
      // Its tunnels' and its dirt road's stretches, metres, by their records; the road not taken's tunnels.
      tunnels: runsOf(records, darkRecord),
      notTakenTunnels: runsOf(other.slice(0, Math.ceil((forkEnd - back) / RECORD_METRES)), darkRecord),
      dirt: runsOf(records, dirtRecord),
      // How many of its records' changes joined the change before them, as one.
      joined: recordChanges.length - changes.colors.length,
      ground: ground.left.map(([s, m]) => [round1(s), m]),
      // Its things, those with a body, and its kinds; those beside its road not taken, and any the car would reach.
      things: things.length,
      notTaken: { things: besideThings.length, reached },
      bodies: things.filter((t) => t.sprites.some((sprite) => sprite.body)).length,
      kinds: new Set(things.map((t) => t.kind)).size,
      // Its tunnels, metres: each near mouth's and far mouth's knot.
      windows: tunnels.map((t) => [round1(t.entry.s), round1(t.exit.s)]),
    };
  });
  skyBands.write(outputs);
  // The read account: each table its display routines read, a row summed over the five courses.
  const shownOf = (read: ReadonlySet<number>, shown: ReadonlySet<number>) =>
    tally(read, (v) => (shown.has(v) ? 'placed' : 'unread'));
  const onCourse = (things: readonly boolean[]) => tally(things, (on) => (on ? 'placed' : 'off-course'));
  const account = readAccount([
    accountRow({ table: "roads' things", read: 'M 0x9170', ...onCourse(counted.tableThings) }),
    accountRow({ table: "events' things", read: 'M 0x92AA', ...onCourse(counted.eventThings) }),
    accountRow({ table: 'far bands', read: 'M 0x60A4', ...shownOf(counted.read.sets, counted.shown.sets) }),
    accountRow({ table: 'nearer bands', read: 'M 0x6048', ...shownOf(counted.read.modes, counted.shown.modes) }),
    accountRow({ table: "scenes' colors", read: 'M 0xEA6', ...shownOf(counted.read.scenes, counted.shown.scenes) }),
    accountRow({ table: 'sky changes', read: 'M 0x5FA0', records: counted.changes, placed: counted.changes }),
    accountRow({
      table: 'road palette',
      read: 'M 0xF20',
      // A palette a change shows only between two the next change joins it with is the fade's step: an effect.
      ...tally(counted.read.palettes, (v) =>
        counted.shown.palettes.has(v) ? 'placed' : counted.changed.has(v) ? 'effect' : 'unread',
      ),
    }),
    accountRow({ table: "stages' edge colors", read: 'M 0xE46', records: STAGES, placed: STAGES }),
    accountRow({ table: 'dirt road', read: 'S 0x4ED2', records: counted.dirt, placed: counted.dirt }),
    accountRow({
      table: 'tunnels',
      read: 'S 0x340C',
      records: counted.tunnels.records,
      placed: counted.tunnels.placed,
    }),
    accountRow({
      table: "the tunnel's inside color",
      read: `M 0x${inside.address.toString(16).toUpperCase()}`,
      records: inside.words,
      placed: counted.tunnels.placed ? inside.words : 0,
    }),
    accountRow({
      table: "gates' dark road",
      read: 'M 0x45A30',
      records: counted.gates.records,
      placed: counted.gates.dark,
      notPlaced: { 'off-course': counted.gates.records - counted.gates.dark },
    }),
  ]);
  return {
    outputs,
    report: {
      account,
      positionMetres: Number(POSITION_METRES.toPrecision(6)),
      laneMetres: round3(scale.lane),
      edgeMetres: round3(picture.edgeMetres),
      skies: skies.size,
      skyBands: skyBands.bands,
      skyBelow: skyBands.below,
      skyStacked: skyBands.stacked,
      // The things' pictures: how many, and the most colors one drew.
      things: {
        pictures: boards.length,
        mostColors: Math.max(...boards.map((b) => b.distinct)),
        bands: bands.length,
      },
      // Its tunnels' inside: its color, its palette line and where that is read; and its mouths' faces, metres wide and
      // texels high.
      inside: { color: inside.color, line: inside.line, read: `M 0x${inside.address.toString(16).toUpperCase()}` },
      faces: [...faces].map(([kind, f]) => ({ kind: kind.toString(16), width: round3(f.width), height: f.height })),
      courses,
    },
  };
}

export const CHASE_HQ_CONVERSION: Conversion = (set) => {
  const { outputs, report } = chaseHqCourses(set);
  return { outputs, report: { conversion: CHASE_HQ_CONVERSION_VERSION, ...report } };
};
