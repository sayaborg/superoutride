/**
 * WEC LE MANS 24's road tables ([WEC LE MANS 24 road data](../../../docs/wec-le-mans-24-road-data.md#its-road-tables)):
 * its lap and line in road positions, read from its main program, and its sub program's curve and height tables, each
 * record at a road position.
 */
import { long, sword, word } from '../cpu/program-words.js';
import { romDiffers } from '../shared/conversion-errors.js';
import { curveRuns } from '../shared/curve-plan.js';

/** The lap, road positions (M 0x8722), and its line's position (M 0x27AC). */
export const LAP = 0x9f7ed;
export const LINE = 0x9f6ed;

/** A turn's units: a record's heading and angle count 16,384 a turn. */
export const TURN_UNITS = 16384;

/**
 * A record of a table: its road position; its side (the flag 0x8000: the road turns right, or its grade falls), its
 * radius in road positions (0 straight) and angle in turn units, and its heading at its position, turn units.
 */
export interface RoadRecord {
  readonly position: number;
  readonly right: boolean;
  readonly radius: number;
  readonly angle: number;
  readonly heading: number;
}

/** A table: its positions' longs and its records of 22 bytes, as the sub program names them (S 0x12B4). */
const TABLES = Object.freeze({
  curve: { positions: 0x793c, records: 0x7d08 },
  height: { positions: 0x7428, records: 0x74f0 },
});
const RECORD = 0x16;
const END = 0xffff;
const MOST_RECORDS = 1024;

/** Table `table`'s records of the sub program `sub`, to its end mark or the lap's end, their positions rising. */
export function roadTable(sub: Uint8Array, table: keyof typeof TABLES): RoadRecord[] {
  const { positions, records } = TABLES[table];
  const out: RoadRecord[] = [];
  for (let k = 0; ; k++) {
    if (k >= MOST_RECORDS) throw romDiffers(`WEC LE MANS 24's ${table} table has no end`);
    const at = records + RECORD * k;
    const position = long(sub, positions + 4 * k);
    if (word(sub, at) === END || position >= LAP) break;
    if (out.length && !(position > out.at(-1)!.position))
      throw romDiffers(`WEC LE MANS 24's ${table} table's positions do not rise at record ${k}`);
    const flags = word(sub, at);
    out.push(
      Object.freeze({
        position,
        right: (flags & 0x8000) !== 0,
        radius: word(sub, at + 2),
        angle: word(sub, at + 4),
        heading: sword(sub, at + 14),
      }),
    );
  }
  if (!out.length || out[0]!.position !== 0) throw romDiffers("WEC LE MANS 24's tables start at position 0");
  return out;
}

/** Each record's length to the next, or to the lap's end, road positions. */
export const recordLengths = (records: readonly RoadRecord[]): number[] =>
  records.map((r, k) => (records[k + 1]?.position ?? LAP) - r.position);

/**
 * The curve table's corners, in order from the line: each run of records turning one way
 * ([Plan from a curve table](../../../docs/original-road-data.md#plan-from-a-curve-table)), its first position and the
 * position it ends at, past the lap's end where it runs over it.
 */
export function corners(curve: readonly RoadRecord[]): [number, number][] {
  const lengths = recordLengths(curve);
  const values = curve.map((r) => (r.radius ? (r.right ? -1 : 1) / r.radius : 0));
  const runs = curveRuns(values).filter((run) => run.sign !== 0);
  const out = runs.map((run) => {
    const start = curve[run.from]!.position;
    let end = start;
    for (let i = 0; i < run.count; i++) end += lengths[(run.from + i) % curve.length]!;
    return [start, end] as [number, number];
  });
  const from = (p: number) => (((p - LINE) % LAP) + LAP) % LAP;
  return out.sort((a, b) => from(a[0]) - from(b[0]));
}

/** The grade's angle at road position `p` of the height table `height`, radians: its record's heading, turned along its arc. */
export function gradeAngle(height: readonly RoadRecord[], p: number): number {
  let k = 0;
  while (k + 1 < height.length && height[k + 1]!.position <= p) k++;
  const r = height[k]!;
  const turned = r.radius ? (p - r.position) / r.radius : 0;
  return (r.heading * 2 * Math.PI) / TURN_UNITS + (r.right ? -turned : turned);
}
