/**
 * A course of TOP SPEED's laid along: its stations, plan, heights, lanes, limits and cuts from its records, and the roads
 * beside its own ([TOP SPEED road data](../../../docs/originals/top-speed/road-data.md)).
 */
import { CAMERA_DEFINITION } from '../../../src/view/camera-definition.js';
import { cameraDistance } from '../../../src/view/camera.js';
import { gridReach, type StartGrids } from '../shared/grid-rule.js';
import { laneWidths } from '../shared/lane-mask.js';
import { LANE_METRES } from '../shared/shared-constants.js';
import { fieldsInForce, skyChangeRecord } from './top-speed-backgrounds.js';
import { recordKinks, STEP_METRES, stepGrades } from './top-speed-heights.js';
import { coursePieces, RECORD_METRES } from './top-speed-plan.js';
import type { TopSpeedReads } from './top-speed-reads.js';
import {
  groundAlong,
  LANES,
  limitCuts,
  limitStretches,
  maskChanges,
  maskLanes,
  type LimitStretch,
} from './top-speed-road-across.js';
import { POSITION_METRES, type TopSpeedRecord } from './top-speed-road.js';
import type { RoadLeaving, RoadMerging, TopSpeedRun } from './top-speed-run.js';

/** Where the car stands at GO, positions into its first section (S 0x13EE0, 0x7CF2), and its lane. */
const GO_POSITIONS = 0x260;
const GO_LANE = 'd';

/** A road beside the course's own, from its picture's start over its slide, `steps` of `step` metres. */
export interface RoadBeside {
  readonly n: RoadLeaving | RoadMerging;
  readonly from: number;
  readonly to: number;
}

/** Road beside `n`'s P's lateral `d` metres along it, metres right of the course's, between its steps on a straight line. */
export function besideOffset(n: RoadBeside['n'], d: number) {
  const k = Math.min(Math.floor(d / n.step + 1e-9), n.offsets.length - 2);
  const [a, b] = [n.offsets[k]!, n.offsets[k + 1]!];
  return a + (b - a) * (d / n.step - k);
}

/** The own car alone at GO in lane d, the general form on it and lane c beside it, its lateral at station `s`. */
function startGrids(s: number, limits: LimitStretch): StartGrids {
  const ownLateral = (LANES.indexOf(GO_LANE) - 3 + 0.5) * LANE_METRES;
  return {
    origin: { s, lateral: { lane: GO_LANE, side: 'center', offset: 0 } },
    originals: { car: { places: [{ ahead: 0, right: 0 }] } },
    limits: [ownLateral - limits.left, limits.right - ownLateral],
    lanes: [LANES[LANES.indexOf(GO_LANE) - 1]!, GO_LANE],
    meet: -LANE_METRES / 2,
    laneWidth: LANE_METRES,
  };
}

/**
 * How far right of its line the course's whole cross-section lies: its forks whose roads merge again, and those merges,
 * are Ys (K, 2026-12-21): of the lateral `c` at which the original draws a road beside from the course's road, the
 * course's own road lies -c/2 from its line and the road beside +c/2, one function with the sign the side's, so that the
 * two mirror each other about the line; held from its fork's slide to its merge's, or from its start where it has no
 * fork. Where a road leaves and none merges, its own goes straight on, as the original's.
 */
function crossSectionShift({ leaving, merging }: TopSpeedRun, back: number) {
  const ys = merging.map((n) => ({
    n,
    from: n.fork === null ? -Infinity : back + leaving[n.fork]!.from * RECORD_METRES,
    to: back + n.to * RECORD_METRES,
    length: n.steps * n.step,
  }));
  const shift = (s: number) =>
    ys.reduce((sum, { n, from, to, length }) => {
      const d = Math.min(length, Math.max(0, s - from), Math.max(0, to - s));
      return sum - besideOffset(n, length - d) / 2;
    }, 0);
  const bends = ys
    .flatMap(({ n, from, to }) =>
      Array.from({ length: n.steps + 1 }, (_, k) => [from + k * n.step, to - k * n.step]).flat(),
    )
    .filter(Number.isFinite);
  return {
    shift,
    /** Stations `stations` with where the shift bends between them. */
    withBends: (stations: readonly number[]) =>
      [...new Set([...stations, ...bends.filter((s) => s > stations[0]! + 1e-6 && s < stations.at(-1)! - 1e-6)])].sort(
        (x, y) => x - y,
      ),
    /** The farthest it lies from its line. */
    reach: Math.max(0, ...bends.map((s) => Math.abs(shift(s)))),
  };
}

/** Course `run` laid along, its road on past its goal over the records `past`. */
export function layTopSpeedRoad({ main, sub }: TopSpeedReads, run: TopSpeedRun, past: readonly TopSpeedRecord[]) {
  const { leaving, merging } = run;
  // Past its goal the camera's record stays its run's last, whose section and colors' field the road there is shown in:
  // the records past the goal with them.
  const held = run.records.at(-1)!;
  const records = [
    ...run.records,
    ...past.map((record) => ({ ...held, record: { ...record, scene: held.record.scene } })),
  ];
  const skyChange = skyChangeRecord(main);
  const changesSky = records.map((r) => skyChange(r.record.scene));
  const inForce = fieldsInForce(changesSky);
  const stretches = limitStretches(sub, records);
  const go = GO_POSITIONS * POSITION_METRES;
  const goal = run.records.length * RECORD_METRES;
  // Laid on back for its grids and the camera behind their rearmost slot, as CHASE H.Q.'s are.
  const back = Math.ceil(gridReach(startGrids(go, stretches[0]!)) + cameraDistance(CAMERA_DEFINITION));
  // A station on the heights' steps, so that the Sections' cuts are the profile's breaks to the bit.
  const onStep = (s: number) => back + Math.round(s / STEP_METRES) * STEP_METRES;
  const atRecord = (i: number) => onStep(i * RECORD_METRES);
  const besides: RoadBeside[] = [
    ...leaving.map((n) => ({ n, from: back + n.from * RECORD_METRES })),
    ...merging.map((n) => ({ n, from: back + n.to * RECORD_METRES - n.steps * n.step })),
  ].map(({ n, from }) => ({ n, from, to: from + n.steps * n.step }));
  // A Section begins where each road beside its own begins, so that its picture begins with it.
  const cuts = [...new Set([...limitCuts(stretches), ...besides.map(({ from }) => from - back)].map(onStep))].sort(
    (a, b) => a - b,
  );
  const lanes = laneWidths(
    maskLanes(sub),
    0,
    records[0]!.record.mask,
    maskChanges(main, records, run.mirrored, run.copied).map((c) => ({ ...c, at: onStep(c.at) })),
    cuts,
    run.mirrored.map((m) => ({ from: atRecord(m.from), to: atRecord(m.to), until: atRecord(m.until) })),
    run.copied.map((c) => ({ from: atRecord(c.from), to: atRecord(c.to), source: atRecord(c.source) })),
  );
  const ground = groundAlong(
    main,
    inForce.map((i) => records[i]!.record.scene),
  );
  const groundSide = (side: 'left' | 'right') => ground[side].map(([s, m], i) => [i === 0 ? 0 : s + back, m] as const);
  const { shift, withBends, reach } = crossSectionShift(run, back);
  const recordOf = (s: number) =>
    Math.min(records.length - 1, Math.max(0, Math.floor((s - back) / RECORD_METRES + 1e-9)));
  const grades = records.map((r) => r.record.grade);
  return {
    run,
    records,
    /** Whether each record changes the sky. */
    changesSky,
    /** The record whose colors' field each record shows. */
    inForce,
    back,
    go,
    goal,
    length: back + records.length * RECORD_METRES,
    grids: startGrids(back + go, stretches[0]!),
    /** The index of the record at station `s`. */
    recordOf,
    /** Its plan: the start's heading laid on back straight, then its records turned as its horizon band turns. */
    pieces: [
      { length: back, turn: 0 },
      ...coursePieces(
        main,
        records.map((r) => r.record),
      ),
    ],
    /** Its heights as the sub program adds them: each record's grade held straight over it, and a grade a step. */
    kinks: recordKinks(sub, grades, (k) => back + k * RECORD_METRES),
    stepGrades: stepGrades(sub, grades),
    cuts,
    lanes,
    ground: { left: groundSide('left'), right: groundSide('right') },
    /** Its limits' stretches at the course's stations, the first from its start. */
    along: stretches.map((x, i) => ({ ...x, from: i === 0 ? 0 : x.from + back, to: x.to + back })),
    besides,
    shift,
    withBends,
    reach: Math.max(...stretches.map((s) => Math.max(Math.abs(s.left), Math.abs(s.right)))) + reach,
    /** The station of a thing `ahead` positions into record `record`. */
    stationOf: ({ record, ahead }: { readonly record: number; readonly ahead: number }) =>
      back + record * RECORD_METRES + ahead * POSITION_METRES,
  };
}
/** A course of TOP SPEED's laid along. */
export type TopSpeedRoad = ReturnType<typeof layTopSpeedRoad>;
