/**
 * TOP SPEED REJOINED ([TOP SPEED road data](../../../docs/originals/top-speed/road-data.md#top-speed-rejoined)): four
 * courses the original does not have, composed of its own (K, 2026-12-20). Its stages are the original's with four
 * links removed (`rejoinedStages`), and its runs those read over them, their roads split and merging
 * (`rejoinedRuns`): values made of values, no program or table read here.
 */
import { contractUnmet, romDiffers } from '../shared/conversion-errors.js';
import type { CoursePath } from '../shared/course-path.js';
import type { MirroredStretch } from '../shared/lane-mask.js';
import { RECORD_METRES } from './top-speed-plan.js';
import {
  STAGE_RECORDS,
  STAGES,
  TOP_SPEED_ROUTES,
  type TopSpeedRecord,
  type TopSpeedRoute,
  type TopSpeedStage,
} from './top-speed-road.js';
import type { ForkPicture, RoadLeaving, RoadMerging, TopSpeedRun } from './top-speed-run.js';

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

const HALF = STAGE_RECORDS / 2;
/** The stage a road leaving parts in. */
const stageOf = (n: RoadLeaving) => Math.floor((n.from - 1) / STAGE_RECORDS);

/** The path records lay. */
type PathOf = (records: readonly TopSpeedRecord[]) => CoursePath;

/** How far across from the course's road another is drawn, metres: past the side of all the view but its farthest rows. */
const APART = 40;

/**
 * Road `other`'s P's lateral, metres right of road `own`'s, at each `step` metres along `own` from the point and heading
 * they part at, where `own`'s cross-section meets it: by their two plans alone, up to the first `APART` off.
 */
function partingOffsets(own: CoursePath, other: CoursePath, step: number): number[] {
  const offsets = [0];
  let t = 0;
  while (Math.abs(offsets.at(-1)!) < APART) {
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

/** `run`'s records with the mask of the record `from` names in place of a record's own; none keeps it. */
const masked = (run: TopSpeedRun, from: (i: number) => number | null) =>
  run.records.map((r, i) => {
    const k = from(i);
    return k === null ? r : { ...r, record: { ...r.record, mask: run.records[k]!.record.mask } };
  });

/** A fork's picture seen in a mirror about its stage's middle. */
const seenInStage = (f: ForkPicture): ForkPicture => {
  const start = Math.floor(f.from / RECORD_METRES / STAGE_RECORDS) * STAGE_RECORDS * RECORD_METRES;
  const seen = (x: number) => 2 * start + STAGE_RECORDS * RECORD_METRES - x;
  return { ...f, from: seen(f.to), to: seen(f.from) };
};

/**
 * `run` with each merge its fork seen in a mirror (K, 2026-12-21): in each stage that forks, each record of its second
 * half takes the mask of the record as far from the stage's end as it lies from the stage's start, so that its lanes
 * close up as they opened: the roads that split last merge first, each merge's road the fork's six-lane road, each half
 * where the fork had it, narrowing back as the road before it widened. Each road leaving comes in again, seen in that
 * mirror, on the side the course did not take, meeting the course's as the other left it, with its fork's picture;
 * `courses` names whose it is, by the road leaving's index. Its curves, heights and things are its own; and its last
 * stage's last records, from its last change of mask on, keep theirs: its END as the original has it, leading on to the
 * road past its goal.
 */
function merged(run: TopSpeedRun, courses: (fork: number) => readonly string[]): TopSpeedRun {
  const { records, leaving, forks } = run;
  const mask = (i: number) => records[i]!.record.mask;
  const mirrored = [...new Set(leaving.map(stageOf))].map((stage): MirroredStretch => {
    const from = stage * STAGE_RECORDS;
    const to = from + STAGE_RECORDS;
    if (leaving.some((n) => stageOf(n) === stage && n.from > from + HALF))
      throw contractUnmet(`${run.name} forks in its stage ${stage + 1}'s second half, which mirrors its first`);
    const end = records.map((_, i) => i > 0 && mask(i) !== mask(i - 1)).lastIndexOf(true);
    return { from, to, until: stage === STAGES - 1 && end >= from + HALF ? end : to };
  });
  return {
    ...run,
    records: masked(run, (i) => {
      const m = mirrored.find((m) => i >= m.from + HALF && i < m.until);
      return m ? m.from + m.to - 1 - i : null;
    }),
    mirrored,
    merging: leaving.map((n, fork): RoadMerging => {
      const start = stageOf(n) * STAGE_RECORDS;
      return {
        beside: n.beside,
        lanes: n.lanes,
        steps: n.steps,
        step: n.step,
        offsets: [...n.offsets].reverse(),
        driven: true,
        to: 2 * start + STAGE_RECORDS - n.from,
        fork,
        courses: courses(fork),
      };
    }),
    forks: [...forks, ...forks.map(seenInStage)],
  };
}

/** The stage at whose end the roads merge as they do at the start, stage 4, counted from 0. */
const GATHERED = 3;

/**
 * `run`, its roads merging (`merged`), with its start as its stage 4's end (K, 2026-12-21): its roads meet just after GO
 * as they meet there, the same merges at the same lengths from one another. Stage 1's first half takes the masks of
 * stage 4's second, record by record, with the roads merging there and their pictures: GO lies on its own road alone,
 * and every course's roads meet at the same records before stage 1's road goes on as the original's, as stage 5's does
 * after stage 4's end.
 */
function gathered(run: TopSpeedRun): TopSpeedRun {
  const end = (GATHERED + 1) * STAGE_RECORDS;
  const source = end - HALF;
  const [first, last] = [source * RECORD_METRES - 1e-6, end * RECORD_METRES + 1e-6];
  return {
    ...run,
    records: masked(run, (i) => (i < HALF ? source + i : null)),
    copied: [{ from: 0, to: HALF, source }],
    merging: [
      ...run.merging,
      ...run.merging
        .filter((m) => m.to * RECORD_METRES - m.steps * m.step >= first && m.to <= end)
        .map((m) => ({ ...m, to: m.to - source, fork: null })),
    ],
    forks: [
      ...run.forks,
      ...run.forks
        .filter((f) => f.from >= first && f.to <= last)
        .map((f) => ({ ...f, from: f.from - source * RECORD_METRES, to: f.to - source * RECORD_METRES })),
    ],
  };
}

/**
 * Its courses, composed of `read`, those of its words read over its stages: each run's roads split at its forks
 * (`split`), merging back (`merged`) and meeting at its start (`gathered`). Whose road comes in at a merge (K,
 * 2026-12-21): the other runs' that took the other side at the fork it mirrors, having taken this one's sides at its
 * stage's forks before it.
 */
export function rejoinedRuns(read: readonly TopSpeedRun[], pathOf: PathOf): TopSpeedRun[] {
  const runs = read.map((run) => split(run, pathOf));
  const inStage = (run: TopSpeedRun, stage: number) => run.leaving.filter((n) => stageOf(n) === stage);
  return runs.map((run) =>
    gathered(
      merged(run, (fork) => {
        const road = run.leaving[fork]!;
        const own = inStage(run, stageOf(road));
        const i = own.indexOf(road);
        return runs
          .filter((other) => {
            const theirs = inStage(other, stageOf(road));
            return (
              own.slice(0, i).every((n, k) => theirs[k]?.beside === n.beside) &&
              theirs[i] !== undefined &&
              theirs[i].beside !== road.beside
            );
          })
          .map((other) => other.id);
      }),
    ),
  );
}
