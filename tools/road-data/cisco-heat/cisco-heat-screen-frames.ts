/**
 * CISCO HEAT's screen ([CISCO HEAT road data](../../../docs/cisco-heat-road-data.md)): a road's rows as its road CPU
 * draws them, each row of its depth table raised by the road's height ahead of the car, pitched by its angle under the
 * car, at the row's scale; and a stage's end.
 */
import { instruction, word } from '../cpu/program-words.js';
import type { ArcRoad } from '../jaleco/road-heights.js';
import { roadTables, type RoadProfileRecord } from '../jaleco/road-tables.js';
import { SCREEN_ROWS } from './cisco-heat-camera.js';
import { CISCO_HEAT_TABLES, stageGoal } from './cisco-heat-road.js';

/** The screen row its nearest road row lies on: its last. */
const NEAREST_ROW = SCREEN_ROWS - 1;
/** A unit of its pitch's sine and cosine and of a row's scale: 16,384 a whole. */
const UNIT = 0x4000;

/** What its road CPUs draw a road's rows by: each row's depth ahead of the car, positions, and its scale. */
export interface CiscoHeatScreen {
  readonly depths: readonly number[];
  readonly scales: readonly number[];
  /** The first road CPU's program, which its reading camera is read from. */
  readonly road1: Uint8Array;
}

/**
 * Its rows (R1 0x19F0 to 0x1B24): 91 rows up from the nearest (the `moveq` at 0x19F6), their depths from R1 0x3234
 * (the `lea` at 0x19F0, a word a row) and each row's scale 0xB8 bytes on (the `muls.w` at 0x216A); its camera level
 * where the car's profile record is marked (the `tst.w`, `bmi` at 0x17E8, `levelMarks`).
 */
export function readCiscoHeatScreen(road1: Uint8Array): CiscoHeatScreen {
  const [, table] = instruction(road1, 0x19f0, [0x47f9, null, null], "the rows' depths (lea.l)");
  instruction(road1, 0x19f6, [0x7e5a], 'its 91 rows (moveq)');
  instruction(road1, 0x2136, [0xc3f9, 0x000c, 0x0052], "the height by the pitch's cosine (muls.w)");
  instruction(road1, 0x2142, [0xc5f9, 0x000c, 0x0050], "the run by the pitch's sine (muls.w)");
  const [scaleAt] = instruction(road1, 0x216a, [0xc5eb, null], "the row's scale (muls.w)");
  instruction(road1, 0x17e8, [0x4a6d, 0x0016, 0x6b00], "the car's record's level mark (tst.w $16(a5), bmi)");
  const rows = 91;
  return Object.freeze({
    depths: Object.freeze(Array.from({ length: rows }, (_, k) => word(road1, table + 2 * k))),
    scales: Object.freeze(Array.from({ length: rows }, (_, k) => word(road1, table + scaleAt + 2 * k))),
    road1,
  });
}

/**
 * A road's level marks: whether its profile record at position `p` is marked level, under which neither road CPU tilts
 * its camera (R1 0x17E8 and R2 0x17D8, `tst.w $16(a5)`, `bmi`).
 */
export function levelMarks(profile: readonly RoadProfileRecord[]): (p: number) => boolean {
  return (p) => {
    let level = false;
    for (const r of profile) if (r.start <= p) level = r.level;
    return level;
  };
}

/**
 * The rows of `road`'s lines with the car at position `p`, from the top of its screen (R1 0x2120 to 0x2174): the row
 * k + 1 up from the nearest at depth z, the road's point there taken from its point under the car, its height by the
 * pitch's cosine less its run by its sine (the pitch the road's angle under the car; none where the car's record is
 * marked `level`, its height alone, R1 0x2126), times the row's scale, rows up from that row, to whole rows as the
 * program shifts them.
 */
export function rowsAt(screen: CiscoHeatScreen, road: ArcRoad, p: number, level: boolean): Float64Array {
  const pitch = level ? 0 : road.angle(p);
  const [cos, sin] = [Math.round(Math.cos(pitch) * UNIT), Math.round(Math.sin(pitch) * UNIT)];
  const [run, height] = [road.run(p), road.height(p)];
  return Float64Array.from(screen.depths, (z, k) => {
    const [dh, dx] = [Math.round(road.height(p + z) - height), Math.round(road.run(p + z) - run)];
    const up = Math.floor((Math.floor((dh * cos - dx * sin) / UNIT) * screen.scales[k]!) / UNIT);
    return NEAREST_ROW - (k + 1) - up;
  });
}

/** How far a stage's road runs past its goal at most, positions: the camera's distance behind the car, as the finish needs. */
const RUN_OUT = 2000;

/**
 * A stage's end: its goal, and on to the first record of either road past it (`cpus`, its road CPUs' programs), at most
 * `RUN_OUT` positions.
 */
export function stageEnd(main: Uint8Array, cpus: readonly [Uint8Array, Uint8Array], stage: number): number {
  const goal = stageGoal(main, stage);
  const after = ([1, 2] as const).flatMap((road) => {
    const t = roadTables(cpus[road - 1]!, CISCO_HEAT_TABLES, road, stage, goal + RUN_OUT);
    return [...t.plan, ...t.profile].map((r) => r.start).filter((s) => s > goal);
  });
  return Math.min(goal + RUN_OUT, ...after);
}
