/**
 * CISCO HEAT's course tables ([CISCO HEAT road data](../../../docs/cisco-heat-road-data.md#its-course-tables)): where
 * its road CPUs hold the board's (`jaleco/road-tables`), the stretches its main program holds the car on a road over,
 * each stage's goal and checkpoint, and a road position's length; each table found by the instruction that reads it.
 */
import { instruction, long, word } from '../cpu/program-words.js';
import { heldStretches, type HeldStretch, type RoadTablesAt } from '../jaleco/road-tables.js';
import { metresAPosition } from '../shared/road-position.js';
import { STAGES } from './cisco-heat-backgrounds.js';

/**
 * The interval of CISCO HEAT's tick ([its board](../../../docs/cisco-heat-road-data.md#its-board)): interrupt 4's, from
 * which its main loop waits (M 0x44C, 0x800), given every second frame of 60 a second (MAME's description).
 */
export const TICK_SECONDS = 1 / 30;

/** The table its speedometer reads a speed's digits from (M 0x3B00): three words an index. */
const SPEED_DIGITS = 0x3b00;

/**
 * The speed its speedometer shows a unit of the car's speed, km/h (M 0x15CBA): the speed (`$f319a`, 16.16 units) held
 * within 0 and its top (the `cmpi.l` at 0x15CCA, 160 units), four times its whole units the index of its three digits
 * (M 0x3B00, 6 bytes an index; each word 0 a blank or 4(k + 1) digit k, the offset of its picture at M 0x15EBA): the
 * speed shown at its top over its top, 280 km/h at 160 units. With its switch for miles (`$f000a` bit 6) it first takes
 * the index times 0x9FC4 or 0xA08C ÷ 65,536; the conversion reads the kilometres.
 */
export function speedometerKmh(main: Uint8Array): number {
  const [high, low] = instruction(main, 0x15cca, [0x0c80, null, null], "the speedometer's top (cmpi.l)");
  instruction(main, 0x15cda, [0xd080, 0xd080, 0x4840], 'four times the speed, its whole units (add.l, add.l, swap)');
  instruction(main, 0x15d0c, [0x49f9, SPEED_DIGITS >>> 16, SPEED_DIGITS & 0xffff], "the speed's digits (lea.l)");
  const top = (high * 0x10000 + low) / 0x10000;
  const at = SPEED_DIGITS + 6 * Math.floor(4 * top);
  const shown = [0, 2, 4].reduce((n, k) => {
    const w = word(main, at + k);
    if (w === 0) return n;
    if (!(w % 4 === 0 && w >= 4 && w <= 40)) throw new Error(`A speed's digit at ${at + k} is ${w}`);
    return 10 * n + (w / 4 - 1);
  }, 0);
  return shown / top;
}

/**
 * A road position, metres: a unit of the car's speed shows `speedometerKmh` and gains the road a position a tick
 * ([Stage CS](../../../docs/NEXT.md#stage-cs--cisco-heat-from-the-roms), K, 2026-11-09).
 */
export const positionMetres = (main: Uint8Array): number => metresAPosition(speedometerKmh(main), TICK_SECONDS, 1);

/** The long a stage the main program reads from the table of a `lea d(pc), a0` at `at` (by `$f011a`, 4 bytes). */
function stageLong(main: Uint8Array, at: number, what: string, stage: number): number {
  if (!(Number.isInteger(stage) && stage >= 0 && stage < STAGES))
    throw new RangeError(`CISCO HEAT has no stage ${stage}`);
  const [disp] = instruction(main, at, [0x41fa, null], `${what} (lea pc)`);
  return long(main, at + 2 + ((disp << 16) >> 16) + 4 * stage);
}

/**
 * A stage's goal, positions (M 0x224E, to `$f0234`): 350,000 in STAGE 1 and 600,000 in the others. The program ends
 * the stage where its car's position plus 90 (`$f02c0`, M 0x5FC0) reaches it (M 0x17B44).
 */
export function stageGoal(main: Uint8Array, stage: number): number {
  instruction(main, 0x2254, [0x23f0, 0x1000, 0x000f, 0x0234], "the stage's goal (move.l to $f0234)");
  instruction(main, 0x17b44, [0x2239, 0x000f, 0x02c0, 0xb2b9, 0x000f, 0x0234], 'its end (cmp.l $f0234)');
  return stageLong(main, 0x224e, "the stages' goals", stage);
}

/**
 * A stage's checkpoint, positions (M 0x225C, to `$f0250`: where the car's position plus 90 passes it, the program sets
 * `$f025c` bit 6 and a count of 90 frames, M 0x18010), or none where it lies past its goal (STAGE 1's, at 800,000).
 */
export function stageCheckpoint(main: Uint8Array, stage: number): number | null {
  instruction(main, 0x2262, [0x23f0, 0x1000, 0x000f, 0x0250], "the stage's checkpoint (move.l to $f0250)");
  const at = stageLong(main, 0x225c, "the stages' checkpoints", stage);
  return at < stageGoal(main, stage) ? at : null;
}

/**
 * Where CISCO HEAT's road CPUs read their tables: a stage's four pointers from a table 16 bytes a stage (R1 0x1652 for
 * road 1, R2 0x1642 for road 2).
 */
export const CISCO_HEAT_TABLES: RoadTablesAt = Object.freeze({
  stages: STAGES,
  stageTables: Object.freeze([0x1652, 0x1642] as const),
});

/**
 * The stretches the main program holds the car on a road over in stage `stage` (M 0x220E to 0x2228, 0x5D84 to 0x5D96,
 * 0x7718 to 0x7734): its four lists a stage from its table (16 bytes a stage, by `$f011a`), road 1's its third, read as
 * the player's +0x58, and road 2's its fourth, +0x5C (`heldStretches`).
 */
export function ciscoHeatHeld(main: Uint8Array, stage: number): readonly HeldStretch[] {
  if (!(Number.isInteger(stage) && stage >= 0 && stage < STAGES))
    throw new RangeError(`CISCO HEAT has no stage ${stage}`);
  const [disp] = instruction(main, 0x220e, [0x41fa, null], "the main's lists of the roads (lea pc)");
  instruction(main, 0x221e, [0xe940], 'a stage of 16 bytes (asl.w #4)');
  instruction(main, 0x5d92, [0x2d58, 0x0058, 0x2d50, 0x005c], "the roads' lists (+0x58, +0x5C)");
  instruction(main, 0x7718, [0x206e, 0x0058, 0x3028, 0x0008, 0x0800, 0x0001], "road 1's hold (btst #1)");
  return heldStretches(main, 0x2210 + ((disp << 16) >> 16), stage);
}

/** A stage's turn at right angles: its marked record's start, positions, and its side. */
export interface CiscoHeatRightAngle {
  readonly at: number;
  readonly side: 'left' | 'right';
}

/**
 * A stage's turns at right angles, as its main program marks them
 * ([research](../../../docs/research/cisco-heat.md#its-right-angles)): M 0x2212 copies a stage's four lists from
 * the table its `lea` at 0x220E names (16 bytes a stage, by `$f011a`), the first road 1's plan, 12 bytes a record (its
 * start the long at +4); M 0x6222 takes a record whose last word (+10) has bit 14 set as a turn about its start, and
 * M 0x6276 its side by bit 11, left where it is set, right where bit 10 is.
 */
export function ciscoHeatRightAngles(main: Uint8Array, stage: number): readonly CiscoHeatRightAngle[] {
  if (!(Number.isInteger(stage) && stage >= 0 && stage < STAGES))
    throw new RangeError(`CISCO HEAT has no stage ${stage}`);
  const [disp] = instruction(main, 0x220e, [0x41fa, null], "the stages' plan lists (lea pc)");
  instruction(main, 0x2212, [0x43f9, 0x000f, 0x0240], 'to $f0240 (lea.l)');
  instruction(main, 0x221e, [0xe940], '16 bytes a stage (asl.w #4)');
  instruction(main, 0x6222, [0x3229, 0x000a, 0x0241, 0x4000], "a record's mark (move.w $a(a1), andi.w #$4000)");
  instruction(main, 0x6276, [0x3229, 0x000a, 0x0241, 0x0800], 'its side (move.w $a(a1), andi.w #$800)');
  const table = 0x2210 + ((disp << 16) >> 16) + 16 * stage;
  const [first, second] = [long(main, table), long(main, table + 4)];
  const angles: CiscoHeatRightAngle[] = [];
  for (let at = first; at + 12 <= second; at += 12) {
    const last = word(main, at + 10);
    if (!(last & 0x4000)) continue;
    const left = (last & 0x800) !== 0;
    if (left === ((last & 0x400) !== 0)) throw new Error(`A right angle's side at ${at} is ${last.toString(16)}`);
    angles.push({ at: long(main, at + 4), side: left ? 'left' : 'right' });
  }
  return angles;
}

/**
 * A stage's folds, as its main program steps its heading (M 0x5E08 to 0x5E20): a record of either of the first two of
 * its plan lists (as `ciscoHeatRightAngles` reads them) whose first word, its bit 15 and bit 14 off, is not 0 steps
 * the heading `$f0220` at its start (+4) by four times it, 65,536 a turn, the less where bit 14 is set; a record marked
 * as a right angle is not a fold. Each fold's start, positions, once a start. The main program moves no plane by it
 * (M 0xA4E6: a right angle's scroll alone), and the step itself only moves the car across (M 0x6B44).
 */
export function ciscoHeatFolds(main: Uint8Array, stage: number): readonly number[] {
  if (!(Number.isInteger(stage) && stage >= 0 && stage < STAGES))
    throw new RangeError(`CISCO HEAT has no stage ${stage}`);
  const [disp] = instruction(main, 0x220e, [0x41fa, null], "the stages' plan lists (lea pc)");
  instruction(main, 0x5e08, [0x3210, 0x0241, 0x7fff], "a record's step (move.w (a0), andi.w #$7fff)");
  instruction(main, 0x5e12, [0x0881, 0x000e], 'its sign (bclr #14)');
  instruction(main, 0x5e1c, [0xd241, 0xd241, 0xd379, 0x000f, 0x0220], 'four times it to the heading (add.w)');
  const table = 0x2210 + ((disp << 16) >> 16) + 16 * stage;
  const [first, second, third] = [long(main, table), long(main, table + 4), long(main, table + 8)];
  const folds = new Set<number>();
  for (const [from, to] of [
    [first, second],
    [second, third],
  ] as const)
    for (let at = from; at + 12 <= to; at += 12) {
      const step = word(main, at) & 0x3fff;
      if (step === 0 || word(main, at + 10) & 0x4000) continue;
      folds.add(long(main, at + 4));
    }
  return Object.freeze([...folds].sort((a, b) => a - b));
}
