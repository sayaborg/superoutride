/**
 * TOP SPEED's conversion ([TOP SPEED road data](../../../docs/originals/top-speed/road-data.md)): its eight courses, A
 * to D and their REJOINED, each its road from its start through its five stages to its goal, laid on back for its grid
 * and on past its goal as far as the original draws a thing from it. Each course is read from the original's tables as
 * a run (`readRun`), REJOINED's composed of such runs (`rejoinedRuns`), and every run is laid alike, in stages, each
 * from the ones before it: what its records put out (`top-speed-spawned`), their pictures, drawn once for all
 * (`top-speed-pictures`), its road (`top-speed-road-laid`), its things' places (`top-speed-placed`), its colors and
 * skies (`top-speed-looks`) and its Sections (`top-speed-sections`). Its report and its read account count what those
 * stages give, the account the original's own four courses' alone.
 */
import { curveReport, round1, round3, OriginalOutputs, type Conversion } from '../shared/conversion.js';
import { CoursePath } from '../shared/course-path.js';
import { crossings } from '../shared/overpasses.js';
import { accountRow, readAccount, tally, wholeTable } from '../shared/read-account.js';
import { layRoad } from '../shared/road-layout.js';
import { profileOf } from '../shared/road-profile.js';
import type { RomSet } from '../shared/rom-set.js';
import { lensRatio } from '../shared/screen-pieces.js';
import { VERTICAL_RULES } from '../shared/shared-constants.js';
import { bandTurn, SkyBandsReport, skyYawOrigin } from '../shared/sky-baking.js';
import { laidProfile } from '../shared/vertical-curves.js';
import { stepHeights } from '../taito/course-records.js';
import { SKY_MIDDLE, SKY_TURN, topSpeedInsideColor, topSpeedSky } from './top-speed-backgrounds.js';
import { FOCAL_ROWS, STEP_METRES } from './top-speed-heights.js';
import { topSpeedLooks, type TopSpeedLooks } from './top-speed-looks.js';
import { topSpeedPictures } from './top-speed-pictures.js';
import { placeTopSpeedThings, type FlatRun, type TopSpeedPlaced } from './top-speed-placed.js';
import { coursePieces, RECORD_METRES } from './top-speed-plan.js';
import { readTopSpeed } from './top-speed-reads.js';
import { rejoinedRuns, rejoinedStages, TOP_SPEED_REJOINED_ROUTES } from './top-speed-rejoined.js';
import { layTopSpeedRoad, type TopSpeedRoad } from './top-speed-road-laid.js';
import { SCREEN_ROWS } from './top-speed-road-picture.js';
import {
  POSITION_METRES,
  readStages,
  STAGE_RECORDS,
  STAGES,
  TOP_SPEED_ROUTES,
  type TopSpeedRecord,
  type TopSpeedRoute,
} from './top-speed-road.js';
import { readRun } from './top-speed-run.js';
import { topSpeedSections } from './top-speed-sections.js';
import { topSpeedSpawning, type SpawnedThing } from './top-speed-spawned.js';

export const TOP_SPEED_CONVERSION_VERSION = 54;

/** Its heights' factor: its lens ratio (K, 2026-12-06). */
const HEIGHT_FACTOR = lensRatio(FOCAL_ROWS, SCREEN_ROWS);

/** A course as its stages lay it. */
interface LaidCourse {
  readonly road: TopSpeedRoad;
  readonly placed: TopSpeedPlaced;
  readonly looks: TopSpeedLooks;
}

/** Course `course`'s document, its heights its records' times the factor, and its row of the report. */
function layCourse(reads: ReturnType<typeof readTopSpeed>, { road, placed, looks }: LaidCourse, inside: number) {
  const { run, back, goal, length, pieces } = road;
  const { id, name } = run;
  const mouthOf = ({ s, face, lateral }: TopSpeedLooks['tunnels'][number]['entry']) => ({
    s,
    image: face.name,
    lateral,
  });
  const skies = {
    path: new CoursePath(pieces),
    skyKnots: looks.skyKnots,
    yawOrigin: skyYawOrigin(SKY_MIDDLE, bandTurn(SKY_TURN)),
    tunnels: looks.tunnels.map(({ entry, exit }) => ({ entry: mouthOf(entry), exit: mouthOf(exit) })),
    inside,
    nameAt: (s: number) => `STAGE ${road.records[road.recordOf(s)]!.stage + 1}`,
  };
  const kinks = road.kinks.map((k) => ({ ...k, change: HEIGHT_FACTOR * k.change }));
  const laid = layRoad({
    id,
    name,
    pieces,
    cuts: road.cuts,
    reach: road.reach,
    road: { bends: [], kinks },
    ...VERTICAL_RULES['top-speed'],
    grids: road.grids,
    checkpoints: Array.from({ length: STAGES - 1 }, (_, k) => ({
      id: `${id}-CP${k + 1}`,
      s: back + (k + 1) * STAGE_RECORDS * RECORD_METRES,
    })),
    finish: { id: `${id}-GOAL`, s: back + goal },
    section: topSpeedSections(reads, road, placed, looks, skies),
  });
  // The road before its vertical curves, as laid, and as the sub program adds its steps.
  const straight = profileOf([], [], kinks);
  const profile = laidProfile(laid.heights);
  const stepped = stepHeights(
    road.stepGrades.map((g) => HEIGHT_FACTOR * g),
    STEP_METRES,
  );
  let departs = 0;
  for (let p = 0; p * STEP_METRES <= goal; p++)
    departs = Math.max(departs, Math.abs(straight.height(back + p * STEP_METRES) - stepped(p * STEP_METRES)));
  const { own, beside } = placed;
  const metresOf = (runs: readonly FlatRun[]) => ({
    runs: runs.length,
    metres: round1(runs.reduce((sum, w) => sum + w.to - w.from, 0)),
  });
  const besideFlats = beside.flats.flat();
  const report = {
    course: `courses/${id}.course.json`,
    name,
    records: road.records.length,
    laidBack: back,
    length: round3(length),
    goal: round3(goal - road.go),
    // Its road past its goal, metres, and the things on it.
    past: {
      metres: round3(length - back - goal),
      things: own.standing
        .filter((t) => t.s >= back + goal)
        .map((t) => ({
          at: round3(t.s - back - goal),
          lateral: round3(t.lateral),
          sprites: t.sprites.map((s) => ({ image: s.image, body: s.body })),
        })),
    },
    sections: laid.spans.length,
    // Its cloud banks, and how far over the road each is held, metres.
    banks: {
      count: own.banks.length,
      held: [...new Set(own.banks.map((t) => round3(t.sprites[0]!.groundOffset)))],
    },
    gates: own.gates,
    // Its roads merging, and its own things not placed as they would stand on a road the field drives: the record each
    // stands in, where, metres, how far out, metres, and its picture.
    merging: {
      roads: run.merging.length,
      off: own.off.map((t) => ({
        record: t.record,
        at: round1(t.s),
        lateral: round3(t.lateral),
        image: t.sprites[0]?.image ?? '',
      })),
    },
    // The things beside its roads not taken, their water's runs, those the car could reach within its limits, and how
    // far the nearest's hit or water lies beyond them, metres.
    notTaken: {
      roads: run.leaving.length,
      things: beside.standing.length,
      water: besideFlats.filter((w) => w.kind === 'water').length,
      patches: besideFlats.filter((w) => w.kind === 'patch').length,
      reached: beside.reached,
      clear: round3(beside.clear),
    },
    // Its water's and its ground patches' runs beside its own road, and their metres along it.
    water: metresOf(own.flats.filter((w) => w.kind === 'water')),
    patches: metresOf(own.flats.filter((w) => w.kind === 'patch')),
    // Where it crosses itself, metres along it; how far its second passage lies above its first before its vertical
    // curves, and the original's own, times the factor; and how far the curves move each passage.
    crossings: crossings(pieces, length, STEP_METRES).map(([a, b]) => ({
      at: [round1(a), round1(b)],
      apart: round3(straight.height(b) - straight.height(a)),
      moved: [a, b].map((s) => round3(profile.height(s) - straight.height(s))),
      original: round3(stepped(b - back) - stepped(a - back)),
    })),
    heights: { factor: round3(HEIGHT_FACTOR), departs: round3(departs), ...curveReport(laid.heights) },
    skies: looks.skyKnots.map((k) => ({ at: round1(k.s), image: k.image, transition: round1(k.transition) })),
    // Its tunnels, metres: each near mouth's and far mouth's knot, and their faces.
    windows: looks.tunnels.map((t) => [round1(t.entry.s), round1(t.exit.s), t.entry.face.name, t.exit.face.name]),
    ground: road.ground.left.map(([s, m]) => [round1(s), m]),
  };
  return { document: laid.document, report };
}

/** The read account of courses `courses`: each table its display routines read, a row summed over them. */
function accountOf(courses: readonly LaidCourse[], inside: ReturnType<typeof topSpeedInsideColor>) {
  const looks = courses.map((c) => c.looks);
  const total = (of: (look: TopSpeedLooks) => number) => looks.reduce((sum, l) => sum + of(l), 0);
  const thingsRow = (name: string, read: string, table: SpawnedThing['table']) =>
    accountRow({
      table: name,
      read,
      ...tally(
        courses.flatMap((c) => c.placed.outcomes).filter((o) => o.table === table),
        (o) => o.outcome,
      ),
    });
  const shownRow = (table: string, read: string, what: 'pictures' | 'sets' | 'colors') => {
    const shown = new Set<string | number>(looks.flatMap((l): readonly (string | number)[] => l.shown[what]));
    const records = new Set<string | number>(looks.flatMap((l): readonly (string | number)[] => l.read[what]));
    return accountRow({ table, read, ...tally(records, (v) => (shown.has(v) ? 'placed' : 'unread')) });
  };
  const [overpasses, dark] = [total((l) => l.read.overpasses), total((l) => l.shown.overpasses)];
  return readAccount([
    thingsRow('roadside things', 'S 0x6812', 'roadside'),
    thingsRow("events' things", 'S 0x69DE', 'events'),
    thingsRow('cloud banks', 'S 0x6BB0', 'banks'),
    shownRow("bands' pictures", 'M 0x8E62', 'pictures'),
    shownRow("bands' colors", 'M 0x86F4', 'sets'),
    wholeTable(
      'sky changes',
      'M 0x890C',
      total((l) => l.read.changes),
    ),
    shownRow("road's and ground's colors", 'M 0x47D6', 'colors'),
    wholeTable(
      'tunnels',
      'S 0x6A60',
      total((l) => l.tunnels.length),
    ),
    accountRow({
      table: "the tunnel's inside color",
      read: `M 0x${inside.address.toString(16).toUpperCase()}`,
      records: inside.words,
      placed: total((l) => l.tunnels.length) ? inside.words : 0,
    }),
    accountRow({
      table: "overpasses' dark road",
      read: 'M 0x3A0C',
      records: overpasses,
      placed: dark,
      notPlaced: { unread: overpasses - dark },
    }),
  ]);
}

export function topSpeedCourses(set: RomSet) {
  const reads = readTopSpeed(set);
  const { main, sub, tiles } = reads;
  const outputs = new OriginalOutputs();
  // Its courses' runs: A to D read over the original's stages, and REJOINED's composed of those read over its own.
  const stages = readStages(sub);
  const read = (over: typeof stages) => (route: TopSpeedRoute) =>
    readRun(main, over, route, reads.fork, reads.pixelMetres);
  const pathOf = (records: readonly TopSpeedRecord[]) => new CoursePath(coursePieces(main, records));
  const originals = TOP_SPEED_ROUTES.map(read(stages));
  const runs = [...originals, ...rejoinedRuns(TOP_SPEED_REJOINED_ROUTES.map(read(rejoinedStages(stages))), pathOf)];
  const { past, spawn } = topSpeedSpawning(reads);
  const spawned = runs.map(spawn);
  const pictures = topSpeedPictures(reads, spawned, outputs);
  // Its tunnels' inside, its sky's color set 0.
  const inside = topSpeedInsideColor(main);
  const courses = runs.map((run, i): LaidCourse => {
    const road = layTopSpeedRoad(reads, run, past);
    const placed = placeTopSpeedThings(reads, pictures, road, spawned[i]!);
    return { road, placed, looks: topSpeedLooks(reads, road, placed.own) };
  });
  const skies = new Map(courses.flatMap((c) => c.looks.skyKnots).map((k) => [k.image, k.state]));
  const skyBands = new SkyBandsReport();
  for (const [image, { a, b, sky }] of skies) skyBands.lay(image, () => topSpeedSky(main, tiles, a, b, sky), 1);
  const laid = courses.map((c) => layCourse(reads, c, inside.color));
  laid.forEach(({ document }, i) => outputs.course(runs[i]!.id, document));
  skyBands.write(outputs);
  return {
    outputs,
    report: {
      account: accountOf(courses.slice(0, originals.length), inside),
      positionMetres: Number(POSITION_METRES.toPrecision(6)),
      edgeMetres: round3(reads.across.edge),
      skies: skies.size,
      skyBands: skyBands.bands,
      skyBelow: skyBands.below,
      skyStacked: skyBands.stacked,
      skyRecolored: skyBands.recolored,
      // Its tunnels' inside: its color, its word and where its first is read; and its mouths' faces, metres wide and
      // texels high.
      inside: { color: inside.color, word: inside.word, read: `M 0x${inside.address.toString(16).toUpperCase()}` },
      faces: [...pictures.faces.values()].map((f) => ({ name: f.name, width: round3(f.width), height: f.height })),
      courses: laid.map((l) => l.report),
    },
  };
}

export const TOP_SPEED_CONVERSION: Conversion = (set) => {
  const { outputs, report } = topSpeedCourses(set);
  return { outputs, report: { conversion: TOP_SPEED_CONVERSION_VERSION, ...report } };
};
