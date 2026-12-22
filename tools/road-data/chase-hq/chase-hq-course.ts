/**
 * CHASE H.Q.'s conversion ([CHASE H.Q. road data](../../../docs/chase-hq-road-data.md)): its five courses, each its
 * stage's road on its side's branch of its fork (`CHASE_HQ_SIDES`) from the stage's start, laid on back for its grid, to its goal's record's end,
 * laid by `road-layout` with its plan, heights, lanes, limits, bands and materials as its programs give them, its skies
 * and its things in their Sections.
 */
import { VERTICAL_RULES } from '../shared/shared-constants.js';
import type { LaneDocument, SpriteDocument } from '../../../src/course/course-document.js';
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
import type { Material } from '../shared/road-surface.js';
import { isKerb } from '../shared/ground-material.js';
import { colorStretches, joinedChanges } from '../shared/color-stretches.js';
import type { RomSet } from '../shared/rom-set.js';
import { lateralLine, micrometre, spriteElement, stripElement, widthLine } from '../shared/section-writing.js';
import { bandTurn, SkyBandsReport, pictureShown, skyYawOrigin } from '../shared/sky-baking.js';
import { gridReach, type StartGrids } from '../shared/grid-rule.js';
import {
  backgroundModes,
  chaseHqSky,
  farPicture,
  paletteTicks,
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
  drawnMasks,
  groundAlong,
  LANES,
  limitCuts,
  maskChanges,
  recordLimits,
  roadMaterial,
  roadNotTaken,
  spanBands,
  darkRecord,
  dirtRecord,
} from './chase-hq-road-across.js';
import { chaseHqPlacements, GATE, type ChaseHqHit, type ChaseHqPlacement } from './chase-hq-objects.js';
import { chaseHqRoadStrips, roadNotTakenStrips, type Place, type RoadDrawing } from './chase-hq-road-strips.js';
import { centreLaneFrom, laneWidthAt } from '../taito/centre-lane.js';
import { sectionEnvironments, type CourseSkies } from '../taito/section-environments.js';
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
  readRoadPalettes,
  readRoads,
  STAGES,
  type ChaseHqRecord,
} from './chase-hq-road.js';
import { chaseHqPixelLaterals } from './chase-hq-things.js';
import { accountRow, readAccount, tally } from '../shared/read-account.js';
import { SECTION_RECORDS, stepHeights } from '../taito/course-records.js';

export const CHASE_HQ_CONVERSION_VERSION = 32;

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
const setLanes = (mask: number) => LANES.filter((_, k) => (mask >> (6 - k)) & 1);

export function chaseHqCourses(set: RomSet) {
  const main = assembleChaseHqMain(set),
    sub = assembleChaseHqSub(set),
    tiles = assembleChaseHqTiles(set);
  const roads = readRoads(main);
  const picture = chaseHqRoadPicture(main, sub, set.data(CHASE_HQ_ROAD_ROM));
  const scale = chaseHqScale(main, picture.programLane);
  const levels = chaseHqRoadLevels(sub);
  const paletteOf = readRoadPalettes(main);
  const modeOf = backgroundModes(main);
  const drawnMask = drawnMasks(sub);
  const limitsOf = recordLimits(main, scale);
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
    const lanesAtStart = setLanes(drawnMask(first));
    const own = lanesAtStart.at(-1)!;
    const ownLateral = (LANES.indexOf(own) - 3 + 0.5) * scale.lane;
    const [limitLeft, limitRight] = limitsOf(first);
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
    const limitsCut = limitCuts(limitsOf, records);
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
      return limitsOf(records[k]!);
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
    const groundRuns = groundAlong(records, (e) => paletteOf(e).ground);
    const ground = {
      left: groundRuns.left.map(([s, m], i) => [i === 0 ? 0 : s + back, m] as const),
      right: groundRuns.right.map(([s, m], i) => [i === 0 ? 0 : s + back, m] as const),
    };
    const reach = Math.max(...records.map((r) => Math.max(...limitsOf(r).map(Math.abs))));
    // Its skies and colors: the stage's start's, then each change of set, mode, scene or road palette where its record
    // starts, over the ticks it takes (the scene's fade, the road palette's steps, the longer) at top speed without
    // the turbo; changes the next of which begins before it has ended joined into one (`joinedChanges`).
    const recordChanges = skyChanges(
      records.map((r) => ({ mode: modeOf(r), scene: r.scene, palette: r.palette })),
      STAGE_SETS[stage]!,
      (a, b) => {
        const [p, q] = [paletteOf(a), paletteOf(b)];
        return paletteTicks([...p.body, ...p.ground], [...q.body, ...q.ground]);
      },
    );
    const changes = joinedChanges(
      recordChanges,
      recordChanges.slice(1).map((c) => ({ at: c.record * RECORD_METRES + back, length: c.ticks * tickMetres })),
    );
    for (const r of records) {
      const mode = modeOf(r);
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
      const p = paletteOf(palette);
      return [...p.body, ...p.ground][c.road]!;
    };
    const centreFrom = (from: number) => centreLaneFrom(name, lanes, ['c', 'd'], cuts, length, from);
    // A record's drawn mask's sides, metres right of P.
    const maskSides = (r: ChaseHqRecord): readonly [number, number] => {
      const set = setLanes(drawnMask(r)).map((l) => LANES.indexOf(l));
      return [(set[0]! - 3) * scale.lane, (set.at(-1)! - 2) * scale.lane];
    };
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
    const placesOf =
      (recs: readonly ChaseHqRecord[], course: boolean) =>
      (s: number): Place => {
        const r = recs[Math.min(recs.length - 1, Math.max(0, Math.floor(at(s) / RECORD_METRES + 1e-9)))]!;
        if (course && dirtRecord(r)) return 'dirt';
        const gated = course && gates.some(([from, to]) => s >= from - 1e-9 && s < to - 1e-9);
        return darkRecord(r) || gated ? 'dark' : 'lit';
      };
    // A tunnel is placed where its two knots are: as many as its records' dark stretches.
    counted.tunnels.records += runsOf(records, darkRecord).length;
    counted.tunnels.placed += tunnels.length;
    counted.dirt += records.filter(dirtRecord).length;
    counted.gates.records += records.filter((r) => r.event === GATE).length;
    counted.gates.dark += gates.length;
    const drawing: RoadDrawing = {
      picture,
      levels,
      lane: scale.lane,
      back,
      lanes,
      stretches,
      colorOf: color,
      places: [
        { at: placesOf(records, true), ends: gates.flat() },
        { at: placesOf(other, false), ends: [] },
      ],
    };
    const strips = chaseHqRoadStrips(drawing);
    const notTakenLaid = { road: notTaken, stationAt: notTakenAt, offsetAt, records: other };
    const mouthOf = ({ s, kind, lateral }: (typeof things)[number]) => ({ s, image: faces.get(kind)!.name, lateral });
    const courseSkies: CourseSkies = {
      path: new CoursePath(pieces),
      skyKnots,
      yawOrigin: skyYawOrigin(SKY_MIDDLE, bandTurn(SKY_TURN)),
      tunnels: tunnels.map(({ entry, exit }) => ({ entry: mouthOf(entry), exit: mouthOf(exit) })),
      inside: inside.color,
      nameAt: () => name,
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
        const widthOf = (k: number, s: number) => laneWidthAt(lanes[k]!, s, s === span.to);
        const widths = LANES.map((_, k) =>
          steps(span.from, span.to).map((s): [number, number] => [s, micrometre(widthOf(k, s))]),
        );
        const present = LANES.filter((_, k) => widths[k]!.some(([, w]) => w !== 0));
        const frame = { from: span.from, to: span.to, size: positionAt(span.to).offset, positionAt, present };
        const laneDocs: LaneDocument[] = present.map((lane) => ({
          kind: 'lane',
          id: lane,
          width: widthLine(widths[LANES.indexOf(lane)]!, positionAt),
        }));
        const center = centreFrom(span.from);
        const centre = steps(span.from, span.to).map((s): [number, number] => [
          s,
          micrometre((center.side * widthOf(LANES.indexOf(center.lane), s)) / 2),
        ]);
        // The stretch of the fork's 197 m within the Section, where the road not taken is drawn.
        const twoRoads = [Math.max(span.from, forkAt), Math.min(span.to, forkEnd)] as const;
        const drawn = twoRoads[1] - twoRoads[0] > 1e-6;
        const across =
          span.from >= narrowing - 1e-6 && span.to <= forkAt + 1e-6 ? maskSides(recordAt(at(forkAt) - 1)) : undefined;
        const bands = spanBands(
          drawnMask,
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
          return strips.parted(from, to, q.left, q.right, q.band === 1 ? 'body' : 'edge', q.material, frame);
        });
        // Its lines, where the road not taken is not drawn: the course's road's picture alone, straight between the
        // lanes' steps.
        const lineStrips = [
          [span.from, drawn ? twoRoads[0] : span.to],
          [drawn ? twoRoads[1] : span.to, span.to],
        ]
          .filter(([sa, sb]) => sb! - sa! > 1e-6)
          .flatMap(([sa, sb]) => strips.lines(sa!, sb!, steps(sa!, sb!), frame, across));
        const notTakenParts = drawn
          ? roadNotTakenStrips(drawing, strips, notTakenLaid, twoRoads, limitsAt(twoRoads[0]), frame)
          : { strips: [], over: [], boundaries: [] };
        const [left, right] = limitsAt(span.from);
        // The ground beyond the road's outermost bands, striped.
        const beyond = [-1, 1].flatMap((sideOf) =>
          strips.parted(
            span.from,
            span.to,
            sideOf < 0 ? null : bands.outermost[1].right,
            sideOf < 0 ? bands.outermost[0].left : null,
            'ground',
            null,
            frame,
          ),
        );
        const sprites: SpriteDocument[] = standing
          .filter((t) => t.s >= span.from && (t.s < span.to || (span.to >= length - 1e-6 && t.s <= span.to)))
          .flatMap((t) =>
            t.sprites.map((sprite) =>
              spriteElement({ ...sprite, at: positionAt(t.s), lateral: t.lateral + sprite.lateral }),
            ),
          );
        return {
          lanes: laneDocs,
          centerLane: center.lane,
          centerLateral: lateralLine(centre, positionAt),
          linkLane: centreFrom(span.to).lane,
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
          environments: sectionEnvironments(courseSkies, span, positionAt),
          sprites,
        };
      },
    });
    outputs.course(id, laid.document);
    // The road before its vertical curves, and as laid.
    const original = profileOf(rises.bends, [], rises.kinks);
    const profile = laidProfile(laid.heights);
    // The road as the sub program adds its steps.
    const stepped = stepHeights(grades, STEP_METRES);
    let departs = 0;
    for (let p = 0; p * STEP_METRES <= goal; p++)
      departs = Math.max(departs, Math.abs(original.height(station(p)) - stepped(p * STEP_METRES)));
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
        original: round3(stepped(at(b)) - stepped(at(a))),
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
