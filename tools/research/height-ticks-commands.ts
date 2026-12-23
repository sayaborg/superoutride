/**
 * The heights' procedure checked against the original's own code ([Original road data](../../docs/original-road-data.md#hills)):
 * `height-ticks` runs each table the courses name on each original's sub program (`Cpu68000`) and by `procedureTick`
 * side by side, tick by tick at the original's top speed, and compares every tick's 512 line words. It writes nothing.
 */
import { romDiffers } from '../road-data/shared/conversion-errors.js';
import { PHASE_SPEED, phaseGains, type ProgramClock } from '../road-data/out-run-hardware/clock.js';
import { Cpu68000 } from '../road-data/cpu/cpu-68000.js';
import { level, procedureTick } from '../road-data/out-run-hardware/height-procedure.js';
import { assemblePrograms, OUTRUN_ROMS } from '../road-data/outrun/outrun-rom.js';
import { OUTRUN_HEIGHT_TABLES, readClock, readTopKmh, outrunCourseTables } from '../road-data/outrun/outrun-road.js';
import { readHeightTable, type HeightTable } from '../road-data/out-run-hardware/road-tables.js';
import { command, readSource, zipOptions, type RoadDataCommands } from '../road-data/road-data-commands.js';
import { namedOption, numberOption } from '../node/authoring-io.js';
import { assembleTurboOutrunPrograms, TURBO_OUTRUN_ROMS } from '../road-data/turbo-outrun/turbo-outrun-rom.js';
import {
  readConstants,
  readClock as readTurboClock,
  TURBO_OUTRUN_HEIGHT_TABLES,
  turboOutrunCourseTables,
} from '../road-data/turbo-outrun/turbo-outrun-road.js';

/** The sub CPU's work RAM: its start, A5 through the procedure, and its size. */
const RAM = 0x60000;
const RAM_BYTES = 0x10000;
/**
 * The words the procedure reads (offsets in the RAM): the window's buffer ($3C, its words at 0x1C00 + it − 1024, far to
 * near, the first $3A), the phase word and its last ($53C, $542), the state ($536), the point's table ($66) and the
 * bumps' and sway's words left at rest ($730, $736, $740, $74A), as the sub program's start leaves them (S 0x10B8); and
 * the horizon's base (the long $732), the level one the program reads (`readHeightCounts`).
 */
const AT_REST: readonly (readonly [number, number, 2])[] = [
  [0x3a, 0, 2],
  [0x3c, 0x800, 2],
  [0x730, 0, 2],
  [0x736, 1, 2],
  [0x740, 0, 2],
  [0x74a, 0, 2],
  [0x536, 0, 2],
  [0x66, 0, 2],
  [0x53c, 0, 2],
  [0x542, 0, 2],
];
const WINDOW = 0x1c00 - 1024;
/** Each run: the level road this many ticks, then the table's point reached; after the table, this many ticks more. */
const BEFORE = 8;
const AFTER = 30;
/** No run is longer than this many ticks. */
const MOST_TICKS = 200_000;

/** One original's procedure: its sub program, where its state's tick and its window begin, its tables and clock. */
interface Original {
  readonly name: string;
  readonly sub: Uint8Array;
  readonly tick: number;
  readonly window: number;
  readonly smoothing: number;
  readonly tables: (n: number) => HeightTable;
  readonly clock: ProgramClock;
  readonly kmh: number;
  readonly named: readonly number[];
}

/** Table `table` run on the original's code and by the procedure: the ticks run, and the first tick and line unlike. */
function compare(o: Original, table: number, kmh: number) {
  const cpu = new Cpu68000(o.sub, new Uint8Array(RAM_BYTES), RAM);
  for (const [offset, value, size] of AT_REST) cpu.ramWrite(offset, size, value);
  cpu.ramWrite(0x732, 4, o.clock.heights.level);
  const s = level(o.clock.heights.level);
  const gains = phaseGains(o.clock, kmh);
  let phase = 0,
    after: number | null = null,
    period = '';
  for (let tick = 0; tick < MOST_TICKS; tick++) {
    const gain = gains.next().value as number;
    phase = (phase + gain) & 0xffff;
    cpu.ramWrite(0x53c, 2, phase);
    if (tick === BEFORE) {
      cpu.ramWrite(0x66, 2, table);
      s.pending = table;
    }
    cpu.call(o.tick);
    cpu.call(o.window);
    cpu.call(o.smoothing);
    const words = procedureTick(s, gain, o.clock.heights, o.tables)();
    const buffer = WINDOW + cpu.ramRead(0x3c, 2);
    for (let k = 0; k < words.length; k++) {
      const code = (cpu.ramRead(buffer + 2 * (words.length - 1 - k), 2) << 16) >> 16;
      if (code !== words[k])
        return { ticks: tick + 1, unlike: { tick: tick - BEFORE, line: k, code, model: words[k]! } };
    }
    if (tick > BEFORE && after === null && s.state === 1 && s.pending === 0) after = tick;
    // The gains repeat every `PHASE_SPEED` ticks: a state that comes back to itself over them never runs on.
    if (after === null && tick > BEFORE && tick % PHASE_SPEED === 0) {
      const now = JSON.stringify(s);
      if (now === period) throw new RangeError(`Table ${table} of ${o.name} does not run on at ${kmh} km/h`);
      period = now;
    }
    if (after !== null && tick - after >= AFTER) return { ticks: tick + 1, unlike: null };
  }
  throw romDiffers(`Table ${table} of ${o.name} runs past ${MOST_TICKS} ticks`);
}

export const HEIGHT_TICKS_COMMANDS: RoadDataCommands = Object.freeze({
  'height-ticks': command(
    { ...zipOptions(OUTRUN_ROMS, TURBO_OUTRUN_ROMS), '--table': 'value', '--kmh': 'value' },
    async function* (options) {
      const outrun = assemblePrograms((await readSource(OUTRUN_ROMS, options)).set);
      const turbo = assembleTurboOutrunPrograms((await readSource(TURBO_OUTRUN_ROMS, options)).set);
      const named = { outrun: outrunCourseTables(outrun), turbo: turboOutrunCourseTables(turbo) };
      const originals: Original[] = [
        {
          name: 'OUTRUN',
          sub: outrun.sub,
          tick: 0x1b12,
          window: 0x1f00,
          smoothing: 0x13b8,
          tables: (n) => readHeightTable(outrun.sub, n, OUTRUN_HEIGHT_TABLES),
          clock: readClock(outrun),
          kmh: readTopKmh(outrun),
          named: named.outrun,
        },
        {
          name: 'TURBO OUTRUN',
          sub: turbo.sub,
          tick: 0x1a5e,
          window: 0x1e4c,
          smoothing: 0x1304,
          tables: (n) => readHeightTable(turbo.sub, n, TURBO_OUTRUN_HEIGHT_TABLES),
          clock: readTurboClock(turbo),
          kmh: readConstants(turbo.main).topSpeed,
          named: named.turbo,
        },
      ];
      // Every table the courses name, or those `--table` names; each at the original's top speed or `--kmh`.
      const all = originals.flatMap((o) => o.named.map((table) => ({ o, table })));
      const runs = namedOption(options, '--table', all, ({ table }) => String(table));
      let ticks = 0;
      const unlike: unknown[] = [];
      for (const { o, table } of runs) {
        const run = compare(o, table, numberOption(options, '--kmh', { whole: true, min: 1 }, o.kmh));
        ticks += run.ticks;
        if (run.unlike) unlike.push({ original: o.name, table, ...run.unlike });
      }
      if (unlike.length)
        throw Object.assign(new Error("The heights' procedure differs from the original's code"), {
          diagnostics: unlike.map((u) => ({ kind: 'tool', code: 'unlike', path: '', message: JSON.stringify(u) })),
        });
      yield { ok: true, runs: runs.length, of: all.length, ticks };
    },
    [OUTRUN_ROMS, TURBO_OUTRUN_ROMS],
  ),
});
