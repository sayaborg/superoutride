/**
 * A course of TOP SPEED's as it is laid ([TOP SPEED's
 * courses](../../../docs/originals/top-speed/road-data.md#top-speeds-courses)): its records with the roads beside its
 * own and its forks' pictures, all values. `readRun` reads one from the original's tables; TOP SPEED REJOINED's are
 * composed of such runs (`rejoinedRuns`), and every run is laid alike.
 */
import { contractUnmet } from '../shared/conversion-errors.js';
import type { CopiedStretch, MirroredStretch } from '../shared/lane-mask.js';
import { STEP_POSITIONS } from './top-speed-heights.js';
import { RECORD_METRES } from './top-speed-plan.js';
import type { topSpeedForkPicture } from './top-speed-road-picture.js';
import { courseRecords, roadsNotTaken, type CourseRecord, type RoadNotTaken } from './top-speed-road-across.js';
import { courseSections, STAGE_RECORDS, STAGES, type TopSpeedRoute, type TopSpeedStage } from './top-speed-road.js';

/** A road leaving the course's at a fork, and whether a car drives it: one the original draws no one does. */
export interface RoadLeaving extends RoadNotTaken {
  readonly driven: boolean;
}

/** A road merging into the course's, which cars drive: a road beside it up to record `to`. */
export interface RoadMerging extends Pick<RoadLeaving, 'beside' | 'lanes' | 'steps' | 'step' | 'offsets' | 'driven'> {
  readonly to: number;
  /** The road leaving, by its index, at whose fork the two parted; none where they part on no road of the course. */
  readonly fork: number | null;
  /** The courses whose road it is, by id. */
  readonly courses: readonly string[];
}

/**
 * A fork's picture over a stretch, metres from the course's start: the halves `left` and `right` metres from P, the
 * ground's color between them, and which half's band is drawn at its P.
 */
export interface ForkPicture {
  readonly from: number;
  readonly to: number;
  readonly left: number;
  readonly right: number;
  readonly halves: Readonly<Record<'left' | 'right', boolean>>;
}

/** A course as it is laid. */
export interface TopSpeedRun {
  readonly id: string;
  readonly name: string;
  /** Its five stages' records, from its start. */
  readonly records: readonly CourseRecord[];
  /** The stretches of its lanes that are others' seen in a mirror or repeated, in records from its start. */
  readonly mirrored: readonly MirroredStretch[];
  readonly copied: readonly CopiedStretch[];
  /** The roads beside its own, and its forks' pictures. */
  readonly leaving: readonly RoadLeaving[];
  readonly merging: readonly RoadMerging[];
  readonly forks: readonly ForkPicture[];
}

/**
 * The forks' pictures (`topSpeedForkPicture`) of a road of records `records`, by the camera's record: over each fork's
 * record and those before it in its section that look ahead to it, each half's band at its P in place of the line
 * there, the halves apart over the gap's records; and on from each fork over its road not taken's length, the course's
 * own half's band.
 */
function forkPictures(
  records: readonly CourseRecord[],
  notTaken: readonly RoadNotTaken[],
  fork: ReturnType<typeof topSpeedForkPicture>,
  pixelMetres: number,
): ForkPicture[] {
  return notTaken.flatMap((n) => {
    const i = n.from - 1;
    const first = records.findIndex((r, j) => j >= i - fork.records + 1 && r.section === records[i]!.section);
    const parts: ForkPicture[] = [];
    for (let j = first; j <= i; j++) {
      const gap = fork.gaps.find((g) => g.record === fork.gaps.at(-1)!.record - (i - j));
      const [left, right] = [(gap?.left ?? 0) * pixelMetres, (gap?.right ?? 0) * pixelMetres];
      const to = (j + 1) * RECORD_METRES;
      const last = parts.at(-1);
      if (last && last.left === left && last.right === right) parts[parts.length - 1] = { ...last, to };
      else parts.push({ from: j * RECORD_METRES, to, left, right, halves: { left: true, right: true } });
    }
    return [
      ...parts,
      {
        from: n.from * RECORD_METRES,
        to: n.from * RECORD_METRES + n.steps * n.step,
        left: 0,
        right: 0,
        halves: { left: n.beside === 'right', right: n.beside === 'left' },
      },
    ];
  });
}

/**
 * The run of course `route` over `stages` as the original draws it: its records, the roads not taken at its forks, which
 * no one drives, and its forks' pictures; no road merges.
 */
export function readRun(
  main: Uint8Array,
  stages: readonly TopSpeedStage[],
  { id, name, forks }: TopSpeedRoute,
  fork: ReturnType<typeof topSpeedForkPicture>,
  pixelMetres: number,
): TopSpeedRun {
  const sections = courseSections(stages, forks);
  const records = courseRecords(sections);
  if (records.length !== STAGES * STAGE_RECORDS) throw contractUnmet(`${name} is not five stages of 160 records`);
  const notTaken = roadsNotTaken(main, stages, sections, pixelMetres, STEP_POSITIONS);
  const joins = records.flatMap((r, i) => (r.record.join === 3 ? [i + 1] : []));
  if (joins.join() !== notTaken.map((n) => n.from).join())
    throw contractUnmet(`${name}'s forks' records are not its roads not taken's`);
  return {
    id,
    name,
    records,
    mirrored: [],
    copied: [],
    leaving: notTaken.map((n) => ({ ...n, driven: false })),
    merging: [],
    forks: forkPictures(records, notTaken, fork, pixelMetres),
  };
}
