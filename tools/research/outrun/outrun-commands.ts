/**
 * OUTRUN's research commands ([Development](../../../docs/development.md#research-tools)): each prints one JSON
 * result, or its diagnostics and exits 1.
 */
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { atomicWrite, namedOption, numberOption } from '../../node/authoring-io.js';
import { hillsAlong } from '../../road-data/out-run-hardware/hills.js';
import { assemblePrograms, OUTRUN_ROMS } from '../../road-data/outrun/outrun-rom.js';
import { readClock, readTopKmh, type Stage } from '../../road-data/outrun/outrun-road.js';
import { pathOffset, pathTurn, takenAt, type HeightTable } from '../../road-data/out-run-hardware/road-tables.js';
import {
  readSource,
  zipOptions,
  type RoadDataOptions,
  type RoadDataCommands,
  command,
  dumpOutput,
} from '../../road-data/road-data-commands.js';
import { round1 } from '../../road-data/shared/conversion.js';
import { outrunDump } from './outrun-dump.js';

/** Positions left out at each end of a curve where its rate is measured. */
const JOIN = 2;

/** The programs from OUTRUN's zip ([`readSource`](../../road-data/road-data-commands.ts)). */
async function readPrograms(options: RoadDataOptions) {
  const { zips, set } = await readSource(OUTRUN_ROMS, options);
  return { zips, set, programs: assemblePrograms(set) };
}

export const OUTRUN_COMMANDS: RoadDataCommands = Object.freeze({
  'outrun-read': command(
    { ...zipOptions(OUTRUN_ROMS), '--out': 'value' },
    async function* (options) {
      // The ROM zip checked and read; every table to the dump.
      const { zips, programs } = await readPrograms(options);
      const dump = outrunDump(programs);
      const { stageLength: length, stages } = dump;
      const out = await dumpOutput(options, OUTRUN_ROMS);
      await atomicWrite(path.join(out, 'outrun.json'), JSON.stringify(dump) + '\n');
      // Each stage's counts, and its path's heading over the stage and over each curve segment.
      const degrees = (radians: number) => Math.round(((radians * 180) / Math.PI) * 100) / 100;
      const summary = stages.map((stage) => {
        const starts = stage.curves.map((c) => c.position);
        // The path aligned with the curves: a stage's path may run ahead of them.
        const offset = pathOffset(stage.curves, stage.path, length),
          last = stage.path.x.length - 1;
        return {
          number: `0x${stage.number.toString(16)}`,
          curves: stage.curves.length,
          widths: stage.widthsHeights.filter((p) => p.kind !== 0).length,
          heights: stage.widthsHeights.filter((p) => p.kind === 0).length,
          scenery: stage.scenery.length,
          beyond: [...stage.curves, ...stage.widthsHeights, ...stage.scenery].filter((p) => p.position >= length),
          pathOffset: offset,
          turn: degrees(pathTurn(stage.path, 0, length)),
          segments: stage.curves.map((c, i) => {
            const end = Math.min(starts[i + 1] ?? length, length);
            // A segment's turn and a curve's rate over the path's positions it covers, 0 to the path's last.
            const covered = (from: number, to: number) =>
              [Math.max(from - offset, 0), Math.max(Math.min(to - offset, last), 0)] as const;
            const span = covered(c.position, end);
            // A curve's rate inside it: a join spreads its turn over a position or two either side.
            const inside = covered(c.position + JOIN, end - JOIN);
            const insideTurn = inside[1] > inside[0] ? Math.abs(pathTurn(stage.path, ...inside)) : 0;
            return {
              from: c.position,
              to: end,
              kind: c.kind,
              radius: c.radius,
              ...(c.kind === 1
                ? { unmeasured: 'a straight' }
                : insideTurn > 0
                  ? { measured: round1((inside[1] - inside[0]) / insideTurn) }
                  : { unmeasured: 'the path does not turn inside it' }),
              turn: degrees(span[1] > span[0] ? pathTurn(stage.path, ...span) : 0),
              ...(span[0] + offset !== c.position || span[1] + offset !== end
                ? { pathCovers: [span[0] + offset, span[1] + offset] }
                : {}),
            };
          }),
        };
      });
      yield {
        ok: true,
        zips,
        out,
        stageLength: length,
        heightTables: Object.keys(dump.heightTables).length,
        sceneryTypes: Object.keys(dump.sceneryTypes).length,
        stages: summary,
      };
    },
    [OUTRUN_ROMS],
  ),
  'outrun-hills': command(
    { ...zipOptions(OUTRUN_ROMS), '--out': 'value', '--kmh': 'value', '--stage': 'value' },
    async function* (options) {
      // The road's top row along each stage by the original's rule, from the dump, at a quarter position's spacing;
      // the holds counted at `--kmh` (default the top speed, `readTopKmh`).
      const out = await dumpOutput(options, OUTRUN_ROMS);
      const dump = JSON.parse(await readFile(path.join(out, 'outrun.json'), 'utf8')) as {
        stageLength: number;
        stages: Stage[];
        heightTables: Record<string, HeightTable>;
      };
      const { programs } = await readPrograms(options);
      const kmh = numberOption(options, '--kmh', { whole: true, min: 1 }, readTopKmh(programs));
      const clock = readClock(programs);
      const tables = new Map(Object.entries(dump.heightTables).map(([n, table]) => [Number(n), table]));
      const positions = Array.from({ length: dump.stageLength * 4 }, (_, i) => i / 4);
      const stages = [];
      const stageName = (stage: Stage) => `0x${stage.number.toString(16)}`;
      for (const stage of namedOption(options, '--stage', dump.stages, stageName)) {
        const name = stageName(stage);
        const taken = takenAt(stage.widthsHeights);
        const tops = hillsAlong(taken, tables, positions, () => kmh, clock);
        await atomicWrite(
          path.join(out, `hills-${name}.json`),
          JSON.stringify({ kmh, step: 0.25, tops: Array.from(tops, (t) => round1(t)) }) + '\n',
        );
        // Each height point's table and the extremes of the top until the next point.
        const points = taken.filter((p) => p.kind === 0);
        stages.push({
          stage: name,
          points: points.map((p, k) => {
            const from = p.position * 4,
              to = Math.min(tops.length, (points[k + 1]?.position ?? dump.stageLength) * 4);
            let least = from,
              most = from;
            for (let i = from; i < to; i++) {
              if (tops[i]! < tops[least]!) least = i;
              if (tops[i]! > tops[most]!) most = i;
            }
            return {
              position: p.position,
              table: p.value,
              kind: tables.get(p.value)?.kind,
              highest: { row: round1(tops[least]!), at: least / 4 },
              lowest: { row: round1(tops[most]!), at: most / 4 },
            };
          }),
        });
      }
      yield { ok: true, kmh, stages };
    },
    [OUTRUN_ROMS],
  ),
});
