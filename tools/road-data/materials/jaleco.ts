/**
 * The Jaleco originals' materials rows (`research-materials`): BIG RUN's and CISCO HEAT's road lines' painted runs
 * (`paintedRuns`), each run's colors over a stripe's period in its stage's palette, as their conversions' `runsOf`
 * read them: a record's picture a set, its outer runs the ground, its edge runs its bands.
 */
import type { RomSet } from '../shared/rom-set.js';
import { groundMaterial } from '../shared/ground-material.js';
import { lanesOverTwoRoads } from '../shared/two-roads.js';
import { lineRuns, metresAcross, paintedRuns, roadPictureOf, type PaintedRun } from '../jaleco/road-lines.js';
import type { RoadNumber, RoadPlanRecord } from '../jaleco/road-tables.js';
import { roadTables } from '../jaleco/road-tables.js';
import { STAGES as BIG_RUN_STAGES } from '../big-run/big-run-backgrounds.js';
import {
  nearestLine as bigRunLine,
  rowEntry as bigRunEntry,
  stagePalettes as bigRunPalettes,
  stripes,
  townEnd,
} from '../big-run/big-run-road-picture.js';
import { assembleBigRunMain, assembleBigRunRoadCpu, BIG_RUN_ROAD_ROMS, concatenated } from '../big-run/big-run-rom.js';
import { bigRunRoadTables, stageGoal as bigRunGoal } from '../big-run/big-run-road.js';
import { STAGES as CISCO_STAGES } from '../cisco-heat/cisco-heat-backgrounds.js';
import {
  colourSteps,
  drawnEntry,
  stagePalettes as ciscoPalettes,
  STRIPE_PERIOD as CISCO_PERIOD,
} from '../cisco-heat/cisco-heat-road-colours.js';
import {
  ciscoHeatLanePicture,
  ciscoHeatPaints,
  nearestLine as ciscoLine,
} from '../cisco-heat/cisco-heat-road-picture.js';
import {
  assembleCiscoHeatMain,
  assembleCiscoHeatRoadCpu,
  assembleCiscoHeatRoadLines,
} from '../cisco-heat/cisco-heat-rom.js';
import { CISCO_HEAT_TABLES, ciscoHeatRightAngles, topSpeed } from '../cisco-heat/cisco-heat-road.js';
import { stageEnd } from '../cisco-heat/cisco-heat-screen-frames.js';
import { bandRow, distinct, groundRow, within } from './materials-rows.js';

/** BIG RUN's stages' names, as its conversion names its courses (K, 2026-11-09). */
const BIG_RUN_NAMES = [
  'STARTING RUN',
  'SPECIAL STAGE 1',
  'SPECIAL STAGE 2',
  'SPECIAL STAGE 3',
  'SPECIAL STAGE 4',
  'VICTORY RUN',
];
/** BIG RUN's stage's end past its goal at most (its conversion's RUN_OUT). */
const RUN_OUT = 2000;

/** One picture's runs as a set: its runs, each run's colors (every phase of its stripe), its stretch along. */
interface PictureSet {
  readonly original: string;
  readonly stage: string;
  readonly set: string;
  readonly runs: readonly PaintedRun[];
  readonly colorsOf: (run: PaintedRun) => readonly number[];
  /** The material its conversion gives a run of road not the ground. */
  readonly road: string;
  /** Where along the stage it stands. */
  readonly along: string;
  readonly source: string;
}

/**
 * A picture's rows: its ground each side (the outer runs) and each edge run right of its centre a band, its surface's
 * and lines' colors those of its runs so painted; `unit` metres a unit across, `lanes` the lanes' reach in units.
 */
function pictureRows(p: PictureSet, unit: number, lanes: number) {
  const drawn = p.runs.filter((r) => r.pen !== null);
  const one = drawn.length === 1;
  const colorsOf = (paint: string) => distinct(drawn.filter((r) => r.paint === paint).flatMap(p.colorsOf));
  const [first, last] = [p.runs[0]!, p.runs.at(-1)!];
  const grounds: { run: PaintedRun; side: 'both' | 'left' | 'right' }[] = one
    ? [{ run: drawn[0]!, side: 'both' }]
    : [
        ...(first.paint === 'outside' ? [{ run: first, side: 'left' as const }] : []),
        ...(last.paint === 'outside' ? [{ run: last, side: 'right' as const }] : []),
      ];
  const surface = colorsOf('surface');
  const lines = colorsOf('line');
  const bands = drawn.filter((r) => r.paint === 'edge' && r.to > 0);
  return [
    ...grounds.map(({ run, side }) =>
      groundRow({
        original: p.original,
        stage: p.stage,
        set: p.set,
        side,
        colors: distinct(p.colorsOf(run)),
        source: `${p.source}, pen ${run.pen}`,
        material: groundMaterial(p.colorsOf(run)[0]!),
        note: `${p.along}${one ? ' (a picture of one run, all ground)' : ''}`,
      }),
    ),
    ...bands.map((run) => {
      const [inner, outer] = [Math.max(0, run.from), run.to];
      return bandRow({
        original: p.original,
        stage: p.stage,
        set: p.set,
        band: `edge pen ${run.pen}, units ${inner} to ${outer}`,
        inner: inner * unit,
        outer: outer * unit,
        colors: p.colorsOf(run),
        surface,
        lines,
        withinLanes: within(inner, outer, lanes) * unit,
        along: 'part',
        material: p.road,
        source: `${p.source}, pen ${run.pen}`,
        note: p.along,
      });
    }),
  ];
}

/** A road's records before `end`, each with its stretch's end (the next record's start, or `end`). */
const stretches = (plan: readonly RoadPlanRecord[], end: number) =>
  plan.filter((r) => r.start < end).map((r, k, all) => ({ r, to: Math.min(end, all[k + 1]?.start ?? end) }));

/** BIG RUN: each stage's records' pictures on both roads, the town's and the open road's, in its first palette. */
export function bigRunRows(set: RomSet) {
  const main = assembleBigRunMain(set);
  const cpus = [assembleBigRunRoadCpu(set, 0), assembleBigRunRoadCpu(set, 1)] as const;
  const programOf = (road: RoadNumber) => cpus[road - 1]!;
  const rom = concatenated(set, BIG_RUN_ROAD_ROMS);
  const picture = roadPictureOf(paintedRuns(lineRuns(rom, bigRunLine(programOf(2), 2, 0, 0, true))));
  const unit = metresAcross(picture);
  const lanes = lanesOverTwoRoads(picture).inside;
  const stripeOf = [stripes(programOf(1), 1), stripes(programOf(2), 2)] as const;
  return Array.from({ length: BIG_RUN_STAGES }, (_, stage) => {
    const goal = bigRunGoal(main, stage);
    const reach = (road: RoadNumber) => bigRunRoadTables(programOf(road), road, stage, goal + RUN_OUT);
    const after = ([1, 2] as const)
      .flatMap((road) => [...reach(road).plan, ...reach(road).profile].map((p) => p.start))
      .filter((s) => s > goal);
    const end = Math.min(goal + RUN_OUT, ...after);
    const town0 = stage === 0 ? townEnd(programOf(2), 2) : 0;
    return ([1, 2] as const).flatMap((road) => {
      const layer = bigRunPalettes(main, stage)[road - 1]!;
      return stretches(reach(road).plan, end).flatMap(({ r, to }) =>
        [true, false]
          .filter((t) => (t ? r.start < town0 : to > town0))
          .flatMap((t) => {
            const line = bigRunLine(programOf(road), road, r.kind, r.variant, t);
            return pictureRows(
              {
                original: 'big-run',
                stage: BIG_RUN_NAMES[stage] ?? `STAGE ${stage + 1}`,
                set: `road ${road} kind ${r.kind} variant ${r.variant}${t ? ' town' : ''}`,
                runs: paintedRuns(lineRuns(rom, line)),
                colorsOf: (run) =>
                  run.pen === null
                    ? []
                    : distinct(stripeOf[road - 1]!.map((s) => layer[bigRunEntry(r.kind, r.variant, t, s)]![run.pen!]!)),
                road: t ? 'ASPHALT' : 'DIRT',
                along: `positions ${Math.max(r.start, t ? 0 : town0)}-${t ? Math.min(to, town0) : to}`,
                source: `road ROM line ${line}, layer ${road} palette`,
              },
              unit,
              lanes,
            );
          }),
      );
    });
  }).flat();
}

/** CISCO HEAT: each stage's records' pictures on both roads, in each colour step that stands over them. */
export function ciscoHeatRows(set: RomSet) {
  const main = assembleCiscoHeatMain(set);
  const cpus = [assembleCiscoHeatRoadCpu(set, 0), assembleCiscoHeatRoadCpu(set, 1)] as const;
  const programOf = (road: RoadNumber) => cpus[road - 1]!;
  const rom = assembleCiscoHeatRoadLines(set);
  const picture = ciscoHeatLanePicture(programOf(2), rom);
  const unit = metresAcross(picture);
  const lanes = lanesOverTwoRoads(picture).inside;
  return Array.from({ length: CISCO_STAGES }, (_, stage) => {
    const end = stageEnd(main, cpus, stage);
    const first = ciscoPalettes(main, stage);
    const colours = colourSteps(
      main,
      stage,
      ciscoHeatRightAngles(main, stage).map((a) => a.at),
      topSpeed(main),
      end,
    );
    const steps = [
      { at: 0, palettes: first, name: 'stage palette' },
      ...colours.steps.map((s, k) => ({ ...s, name: `colour step ${k + 1}` })),
    ];
    return ([1, 2] as const).flatMap((road) =>
      stretches(roadTables(programOf(road), CISCO_HEAT_TABLES, road, stage, end).plan, end).flatMap(({ r, to }) =>
        steps
          .filter((s, k) => {
            const next = steps[k + 1]?.at ?? Infinity;
            return s.at < to && next > r.start;
          })
          .flatMap((s) => {
            const layer = s.palettes[road - 1]!;
            const line = ciscoLine(programOf(road), r.kind);
            return pictureRows(
              {
                original: 'cisco-heat',
                stage: `STAGE ${stage + 1}`,
                set: `road ${road} kind ${r.kind}, ${s.name}`,
                runs: ciscoHeatPaints(rom, line),
                colorsOf: (run) =>
                  run.pen === null
                    ? []
                    : distinct(
                        Array.from(
                          { length: CISCO_PERIOD },
                          (_, phase) => layer[drawnEntry(programOf(road), road, r, phase)]![run.pen!]!,
                        ),
                      ),
                road: 'ASPHALT',
                along: `positions ${r.start}-${to}`,
                source: `road ROM line ${line}, layer ${road} palette`,
              },
              unit,
              lanes,
            );
          }),
      ),
    );
  }).flat();
}
