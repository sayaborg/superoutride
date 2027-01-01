/**
 * TOP SPEED REJOINED ([TOP SPEED road data](../../../docs/originals/top-speed/road-data.md#top-speed-rejoined)): four
 * courses the original does not have, composed of its own (K, 2026-12-20). Its stages are the original's with four
 * links removed (`rejoinedStages`), and its runs those read over them, their roads split and merging
 * (`rejoinedRuns`): values made of values, no program or table read here.
 */
import { contractUnmet, romDiffers } from '../shared/conversion-errors.js';
import type { CoursePath } from '../shared/course-path.js';
import { RECORD_METRES } from './top-speed-plan.js';
import {
  STAGE_RECORDS,
  STAGES,
  TOP_SPEED_ROUTES,
  type TopSpeedRecord,
  type TopSpeedRoute,
  type TopSpeedStage,
} from './top-speed-road.js';
import type { ForkPicture, RoadMerging, TopSpeedRun } from './top-speed-run.js';

/** Its four courses, of A to D's words, over the stages as `rejoinedStages` leaves them. */
export const TOP_SPEED_REJOINED_ROUTES: readonly TopSpeedRoute[] = Object.freeze(
  TOP_SPEED_ROUTES.map(({ id, name, forks }) => ({ id: `${id}-rejoined`, name: `${name} REJOINED`, forks })),
);

/**
 * The links it removes, each its stage (0 to 4), its section and the next it no longer takes (K, 2026-12-20): stage 4's
 * crossings 3 to 8 and 4 to 7, stage 4's 6 to 13 and stage 5's 5 to 11, so that every road left is run by a course.
 */
const REMOVED = Object.freeze([
  { stage: 3, section: 3, next: 8 },
  { stage: 3, section: 4, next: 7 },
  { stage: 3, section: 6, next: 13 },
  { stage: 4, section: 5, next: 11 },
]);

/**
 * The stages it runs: `stages` with each link of `REMOVED` gone, its section going on to its other next alone and its
 * fork's record joining nothing, so that no fork is left there.
 */
export function rejoinedStages(stages: readonly TopSpeedStage[]): readonly TopSpeedStage[] {
  return stages.map((stage, s) => ({
    ...stage,
    sections: stage.sections.map((section, k) => {
      const removed = REMOVED.find((r) => r.stage === s && r.section === k);
      if (!removed) return section;
      const kept = section.next.find((n) => n !== removed.next);
      if (kept === undefined || !section.next.includes(removed.next))
        throw romDiffers(`Stage ${s + 1}'s section ${k} does not split to ${removed.next}`);
      return {
        records: section.records.map((r) => (r.join === 3 ? { ...r, join: 0 } : r)),
        next: [kept, kept] as const,
      };
    }),
  }));
}

/** The stage record `i` lies in. */
const stageOf = (i: number) => Math.floor(i / STAGE_RECORDS);

/** The path records lay. */
type PathOf = (records: readonly TopSpeedRecord[]) => CoursePath;

/** How far across from the course's road another is drawn, metres: past the side of all the view but its farthest rows. */
const APART = 40;
/** The records a merge takes either side of it, as many as a fork's picture opens over before its fork. */
const MERGE = 4;

/**
 * Road `other`'s P's lateral, metres right of road `own`'s, at each `step` metres along `own` from the point and heading
 * they part at, where `own`'s cross-section meets it: by their two plans alone, up to the first `APART` off or `MERGE`
 * records on.
 */
function partingOffsets(own: CoursePath, other: CoursePath, step: number): number[] {
  const offsets = [0];
  let t = 0;
  while (Math.abs(offsets.at(-1)!) < APART && offsets.length * step < MERGE * RECORD_METRES + 1e-6) {
    const p = own.pose(offsets.length * step);
    const [cos, sin] = [Math.cos(p.heading), Math.sin(p.heading)];
    // How far along `own`'s heading `other` lies at `t`, closed to none by the angle between them.
    for (let k = 0; k < 20; k++) {
      const q = other.pose(t);
      t -= ((q.x - p.x) * cos + (q.y - p.y) * sin) / Math.cos(q.heading - p.heading);
    }
    const q = other.pose(t);
    offsets.push((q.x - p.x) * sin - (q.y - p.y) * cos);
  }
  return offsets;
}

/**
 * `run` with each fork its road split in two at P, one map cars drive both roads of (K, 2026-12-31): from the fork on
 * each half is a road of its own by its own records' curves, so that the road leaving stands off the course's by their
 * two plans (`partingOffsets`), with none of the original's slide, and the course's road is its own half alone.
 */
function split(run: TopSpeedRun, pathOf: PathOf): TopSpeedRun {
  const leaving = run.leaving.map((n) => {
    const own = run.records.slice(n.from, n.from + n.records.length).map((r) => r.record);
    const offsets = partingOffsets(pathOf(own), pathOf(n.records), n.step);
    return { ...n, offsets, steps: offsets.length - 1, driven: true };
  });
  return {
    ...run,
    leaving,
    forks: run.forks.map((f) => {
      const n = leaving.find((n) => n.from * RECORD_METRES === f.from);
      return n ? { ...f, to: f.from + n.steps * n.step } : f;
    }),
  };
}

/** Records `records` as a car going back along them meets them. */
const backward = (records: readonly TopSpeedRecord[]) => records.map((r) => ({ ...r, curve: -r.curve })).reverse();

/** Two records the same in all they hold. */
const same = (a: TopSpeedRecord, b: TopSpeedRecord) =>
  (Object.keys(a) as (keyof TopSpeedRecord)[]).every((k) => a[k] === b[k]);

/**
 * Where run `own` and run `other`, apart before stage `stage`'s end, meet in it: the first record from which on both
 * hold the same records to the stage's end, as the original's goal sections bring their roads together; null where
 * they never part in it.
 */
function meets(own: TopSpeedRun, other: TopSpeedRun, stage: number): number | null {
  let i = (stage + 1) * STAGE_RECORDS;
  while (i > stage * STAGE_RECORDS && same(own.records[i - 1]!.record, other.records[i - 1]!.record)) i--;
  return i > stage * STAGE_RECORDS ? i : null;
}

/** The index of the road leaving `own` in stage `stage` that `other` takes: the first fork the two take two sides at. */
function partsAt(own: TopSpeedRun, other: TopSpeedRun, stage: number): number {
  const fork = own.leaving.findIndex(
    (n) => stageOf(n.from - 1) === stage && !other.leaving.some((m) => m.from === n.from && m.beside === n.beside),
  );
  if (fork < 0) throw contractUnmet(`${own.name} and ${other.name} meet in stage ${stage + 1} and part at no fork`);
  return fork;
}

/**
 * The roads merging into run `own` of `runs` (K, 2027-01-01), each where the original's records bring it in (`meets`),
 * those of one place one road: seen over the `MERGE` records before it, or from `APART` off where nearer, where the two
 * plans put it, laid back from the merge on one heading (`partingOffsets`).
 */
function mergesOf(own: TopSpeedRun, runs: readonly TopSpeedRun[], pathOf: PathOf): RoadMerging[] {
  const meetings = Array.from({ length: STAGES }, (_, stage) =>
    runs.flatMap((other) => {
      const to = other === own ? null : meets(own, other, stage);
      return to === null ? [] : [{ to, other, fork: partsAt(own, other, stage) }];
    }),
  ).flat();
  return [...Map.groupBy(meetings, (m) => m.to)]
    .sort(([a], [b]) => a - b)
    .map(([to, met]): RoadMerging => {
      const back = (run: TopSpeedRun) => pathOf(backward(run.records.slice(to - MERGE, to).map((r) => r.record)));
      const { step } = own.leaving[0]!;
      const offsets = partingOffsets(back(own), back(met[0]!.other), step).map((x) => -x);
      const beside = offsets.at(-1)! > 0 ? 'right' : 'left';
      // The original marks a merge's last record by its side, 1 the left road's and 2 the right's, on all but one road.
      const { join } = own.records[to - 1]!.record;
      if (join !== 0 && join !== (beside === 'right' ? 1 : 2))
        throw romDiffers(`${own.name}'s merge at record ${to} is not marked on its side`);
      return {
        beside,
        lanes: 3,
        steps: offsets.length - 1,
        step,
        offsets: offsets.reverse(),
        driven: true,
        to,
        roads: [...Map.groupBy(met, (m) => m.fork)].map(([fork, by]) => ({
          fork,
          courses: by.map(({ other }) => other.id),
        })),
      };
    });
}

/** The stage whose merges lie at the start too, stage 4, counted from 0, and where its goal section starts. */
const GATHERED = 3;
const GOAL_RECORDS = 32;

/**
 * `merging` with its start as its stage 4's goal section (K, 2026-12-21): the player starts alone and the roads meet
 * just after GO as they meet there, as far from the section's start; they parted at no fork of the course.
 */
function gathered(merging: readonly RoadMerging[]): RoadMerging[] {
  const source = (GATHERED + 1) * STAGE_RECORDS - GOAL_RECORDS;
  return [
    ...merging
      .filter((m) => stageOf(m.to - 1) === GATHERED)
      .map((m) => ({
        ...m,
        to: m.to - source,
        roads: [{ fork: null, courses: m.roads.flatMap((r) => r.courses) }],
      })),
    ...merging,
  ];
}

/** The masks of a road's three lanes left and right of P, and of both, its six. */
const HALVES = Object.freeze({ left: 0x70, right: 0x0e });
const WHOLE = HALVES.left | HALVES.right;

/**
 * `run` with the roads `merging` into it, each a fork read backwards, on one rule (K, 2027-01-01): over the `MERGE`
 * records before a merge the course's road is its own three lanes, over the `MERGE` after it both roads' six, with its
 * forks' picture seen in the mirror, and every other record's mask is its own.
 */
function merged(run: TopSpeedRun, merging: readonly RoadMerging[]): TopSpeedRun {
  const maskAt = (i: number) => {
    const m = merging.find((m) => i >= m.to - MERGE && i < m.to + MERGE);
    if (!m) return null;
    return i >= m.to ? WHOLE : HALVES[m.beside === 'right' ? 'left' : 'right'];
  };
  const fork = run.leaving[0]!.from * RECORD_METRES;
  const approach = run.forks.filter((f) => f.to <= fork + 1e-6 && f.to > fork - MERGE * RECORD_METRES + 1e-6);
  return {
    ...run,
    records: run.records.map((r, i) => ({ ...r, record: { ...r.record, mask: maskAt(i) ?? r.record.mask } })),
    merging,
    forks: [
      ...run.forks,
      ...merging.flatMap((m): ForkPicture[] => {
        const at = m.to * RECORD_METRES;
        return [
          {
            from: at - m.steps * m.step,
            to: at,
            left: 0,
            right: 0,
            halves: { left: m.beside === 'right', right: m.beside === 'left' },
          },
          ...approach.map((f) => ({
            ...f,
            from: at + fork - f.to,
            to: at + Math.min(fork - f.from, MERGE * RECORD_METRES),
          })),
        ];
      }),
    ],
  };
}

/**
 * Its courses, composed of `read`, those of its words read over its stages: each run's roads split at its forks
 * (`split`), merge where the original's records bring them together (`mergesOf`) and meet at its start (`gathered`).
 */
export function rejoinedRuns(read: readonly TopSpeedRun[], pathOf: PathOf): TopSpeedRun[] {
  const runs = read.map((run) => split(run, pathOf));
  return runs.map((run) => merged(run, gathered(mergesOf(run, runs, pathOf))));
}
