/**
 * BIG RUN's course tables ([BIG RUN road data](../../../docs/originals/big-run/road-data.md#its-course-tables)): where
 * its road CPUs hold the board's (`jaleco/road-tables`); each stage's goal, checkpoint and grid, held by the main
 * program; a road position's length; each table found by the instruction that reads it.
 */
import { instruction, long, signedWord, sword, word } from '../cpu/program-words.js';
import {
  ANGLE_RADIANS,
  TURN_UNITS,
  type HeldStretch,
  type RoadNumber,
  type RoadProfileRecord,
  type RoadTables,
} from '../jaleco/road-tables.js';
import type { ArcPlanLimits } from '../shared/arc-plan.js';
import { contractUnmet, romDiffers } from '../shared/conversion-errors.js';
import { profileOf, type Bend, type Kink, type Profile } from '../shared/road-profile.js';
import { metresAPosition } from '../shared/road-position.js';
import { STAGES } from './big-run-backgrounds.js';

/** The interval of BIG RUN's tick: its main loop waits for interrupt 4, every second frame (K, 2026-11-08). */
export const TICK_SECONDS = 1 / 30;

/**
 * A road position, metres: a speed unit shows 0xB6DB / 65,536 km/h (M 0x15DEA) and gains the road half a position a tick
 * straight ahead (M 0x3248: the speed halved, times the heading's cosine).
 */
export function positionMetres(main: Uint8Array): number {
  const [kmh] = instruction(main, 0x15dea, [0x3039, 0x000f, 0x3056, 0xc0fc, null, 0x4840], 'the speed shown (mulu.w)');
  instruction(main, 0x3248, [0x382e, 0x0016, 0xe24c], "the speed's advance (lsr.w #1)");
  return metresAPosition(kmh / 0x10000, TICK_SECONDS, 1 / 2);
}

/** Where each road CPU reads its stage's four tables: road 1's (R1 0xA1E), road 2's (R2 0xA0E). */
const STAGE_TABLES: Readonly<Record<RoadNumber, number>> = Object.freeze({ 1: 0xa1e, 2: 0xa0e });
/** A plan record's and a profile record's bytes, a stage's pointers' and a turn of its headings and grades. */
const PLAN_BYTES = 26;
const PROFILE_BYTES = 24;
const STAGE_BYTES = 16;
const BIG_RUN_TURN = 0x4000;
/** Its angles in the board's units (`TURN_UNITS`): 4 a unit of its own. */
const TO_BOARD = TURN_UNITS / BIG_RUN_TURN;

/** A table's starts from `at`, up to `end`: increasing, ending at one no later than the one before or at 0xFFFFFFFF. */
function starts(program: Uint8Array, at: number, end: number) {
  const out: number[] = [];
  for (let a = at; a + 4 <= program.length; a += 4) {
    const s = long(program, a);
    if (s === 0xffffffff || (out.length > 0 && s <= out.at(-1)!) || s >= end) break;
    out.push(s);
  }
  if (!out.length || out[0] !== 0) throw romDiffers(`A road table at 0x${at.toString(16)} does not start at 0`);
  return out;
}

/**
 * Road `road`'s tables in stage `stage`, from `program`, its road CPU's, to the first record starting at `end` or later,
 * in the board's units: its road CPU takes its stage's four pointers (its plan's starts and records, its profile's) from
 * a table 16 bytes a stage (lea, asl.w #4, four movea.l); a plan record's flag (+0), radius (+2), position (+6, +0xA),
 * heading (+0xE) and picture (+0x16, +0x18), 26 bytes a record; a profile record's flag (+0), radius (+2), height (+6)
 * and grade (+0xE), 24 bytes a record; a turn of a heading or a grade 16,384, four of the board's units each. Its
 * records hold no stripes' word nor level mark (0 and unmarked).
 */
export function bigRunRoadTables(program: Uint8Array, road: RoadNumber, stage: number, end: number): RoadTables {
  if (!(Number.isInteger(stage) && stage >= 0 && stage < STAGES)) throw new RangeError(`BIG RUN has no stage ${stage}`);
  const lea = STAGE_TABLES[road];
  const [disp] = instruction(
    program,
    lea,
    [0x41fa, null, 0xe940, 0xd0c0, 0x2258, 0x2458, 0x2858, 0x2a58],
    "a road's stage tables (lea, asl.w #4)",
  );
  const at = lea + 2 + signedWord(disp) + STAGE_BYTES * stage;
  const [planStarts, plan, profileStarts, profile] = [0, 4, 8, 12].map((k) => long(program, at + k)) as [
    number,
    number,
    number,
    number,
  ];
  return {
    plan: starts(program, planStarts, end).map((start, k) => {
      const r = plan + PLAN_BYTES * k;
      return {
        start,
        radius: word(program, r + 2),
        side: word(program, r) & 0x8000 ? 'right' : 'left',
        heading: (word(program, r + 0xe) * TO_BOARD) % TURN_UNITS,
        x: long(program, r + 0xa) | 0,
        y: long(program, r + 6) | 0,
        kind: word(program, r + 0x16),
        variant: word(program, r + 0x18),
        stripes: 0,
      };
    }),
    profile: starts(program, profileStarts, end).map((start, k): RoadProfileRecord => {
      const r = profile + PROFILE_BYTES * k;
      return {
        start,
        radius: word(program, r + 2),
        rising: (word(program, r) & 0x8000) !== 0,
        height: long(program, r + 6) | 0,
        grade: sword(program, r + 0xe) * TO_BOARD,
        level: false,
      };
    }),
  };
}

/**
 * A road's profile to `end` (positions up, positions along), from its records: each record's grade its height's rise a
 * position, the sine of its grade's angle where it starts, as the table's heights rise; a vertical arc's grade changing
 * evenly to the next record's, a straight's at once where it ends, the last record's arc to its angle at `end` by its
 * radius. Returns the profile, laid from the first record at height 0, and the most it departs from the table's
 * heights where each record starts.
 */
export function bigRunProfile(records: readonly RoadProfileRecord[], end: number) {
  const unit = ANGLE_RADIANS;
  if (!records.length || records[0]!.start !== 0) throw contractUnmet("A road's profile does not start at 0");
  const sine = (grade: number) => Math.sin(grade * unit);
  const bends: Bend[] = [];
  const kinks: Kink[] = [{ at: 0, change: sine(records[0]!.grade) }];
  records.forEach((r, i) => {
    const next = records[i + 1];
    const to = next?.start ?? end;
    if (!(to > r.start)) throw contractUnmet(`A profile record at ${r.start} has no length`);
    const last = next?.grade ?? r.grade + ((r.rising ? 1 : -1) * (r.radius ? (to - r.start) / r.radius : 0)) / unit;
    const change = sine(last) - sine(r.grade);
    if (change === 0) return;
    if (r.radius) bends.push({ from: r.start, to, curvature: change / (to - r.start) });
    else if (next) kinks.push({ at: to, change });
  });
  const profile: Profile = profileOf(bends, [], kinks);
  const departure = Math.max(
    ...records.map((r) => Math.abs(profile.height(r.start) - (r.height - records[0]!.height))),
  );
  return { profile, departure };
}

/** How far a record may depart from its table's next heading and position (K, 2026-11-09; record by record, 2026-11-11). */
export const PLAN_LIMITS: ArcPlanLimits = Object.freeze({ heading: (0.03 * Math.PI) / 180, position: 14 });

/** A stage's goal, positions (M 0x10A2: a long a stage). */
export function stageGoal(main: Uint8Array, stage: number): number {
  return long(main, pcTable(main, 0x10a2, "the stages' goals") + 4 * stage);
}

/** A stage's checkpoint, positions (M 0x10B8: a long a stage), or none where it lies at 999,999. */
export function stageCheckpoint(main: Uint8Array, stage: number): number | null {
  const at = long(main, pcTable(main, 0x10b8, "the stages' checkpoints") + 4 * stage);
  return at === NO_CHECKPOINT ? null : at;
}

const NO_CHECKPOINT = 999_999;

/** A car's place on a stage's grid: its lateral (units), the road it starts on and its position. */
export interface BigRunGridSlot {
  readonly lateral: number;
  readonly road: RoadNumber;
  readonly position: number;
}

/** The grid's slots a stage, 8 bytes each (M 0xF54 to 0xF96: lsl.w #6 the stage, the slot's road at +2). */
const GRID_SLOTS = 8;

/**
 * A stage's grid: its eight slots, each its lateral (+0), the road it starts on (+2: 0 road 2, the car's `$f047e` 0;
 * any other road 1) and its position (+4).
 */
export function stageGrid(main: Uint8Array, stage: number): readonly BigRunGridSlot[] {
  const at = pcTable(main, 0xf54, "the stages' grids");
  instruction(main, 0xf60, [0xed48], 'a grid of 64 bytes (lsl.w #6)');
  return Array.from({ length: GRID_SLOTS }, (_, k) => {
    const slot = at + 64 * stage + 8 * k;
    return {
      lateral: sword(main, slot),
      road: word(main, slot + 2) === 0 ? 2 : 1,
      position: long(main, slot + 4),
    };
  });
}

/** The address a `lea d(pc), a0` at `at` takes. */
function pcTable(main: Uint8Array, at: number, what: string) {
  const [disp] = instruction(main, at, [0x41fa, null], `${what} (lea pc)`);
  return at + 2 + signedWord(disp);
}

/** The main program's copy of a road's profile records: 10 bytes each, a held record's flag bit 1 of its +8. */
const HELD_BYTES = 10;
const HELD_FLAG = 2;

/**
 * The stretches the main program holds the car on a road over in stage `stage` (M 0xEDE to 0xF02, 0x4B2E to 0x4BEE):
 * its copies of the roads' profile records, 16 bytes a stage, road 1's read as `$f0154` and road 2's as `$f0158`: a
 * record whose +8's bit 1 is set holds the car on its road from the end (+4) of the record before to its own, joined
 * where they follow one another; a list's first record ending at 0 lies before the road, and it ends at a record ending
 * no later than the one before (the board's `heldStretches`, of 10-byte records).
 */
export function bigRunHeld(main: Uint8Array, stage: number): readonly HeldStretch[] {
  const table = pcTable(main, 0xede, "the main's copies of the roads");
  instruction(main, 0xee8, [0xe948], 'a stage of 16 bytes (lsl.w #4)');
  instruction(main, 0xefa, [0x23f0, 0x0008, 0x000f, 0x0154], "road 1's copy ($f0154)");
  instruction(main, 0xf02, [0x23f0, 0x000c, 0x000f, 0x0158], "road 2's copy ($f0158)");
  const out: HeldStretch[] = [];
  for (const road of [1, 2] as const) {
    let [at, from] = [long(main, table + 16 * stage + (road === 1 ? 8 : 12)), 0];
    if (long(main, at + 4) === 0) at += HELD_BYTES;
    for (;;) {
      const end = long(main, at + 4);
      if (end <= from) break;
      if (word(main, at + 8) & HELD_FLAG) {
        const last = out.at(-1);
        if (last && last.road === road && last.to === from) out[out.length - 1] = { ...last, to: end };
        else out.push({ road, from, to: end });
      }
      [at, from] = [at + HELD_BYTES, end];
    }
  }
  return out.sort((a, b) => a.from - b.from);
}

/** How far ahead of the car the main program reads its roads' records, positions (M 0x3792, 0x37C0, 0x37EE). */
const READ_AHEAD = 0xc5;
/** A record of the main program's lists of the roads' plans: 12 bytes, its start at +4 and its flags at +0xA. */
const MAIN_PLAN_BYTES = 12;
/** A plan record's flags: bit 15 lets the road's rule compare the two roads' centres (`$f0152`, M 0x383A to 0x3842). */
const NEAR_FLAG = 0x8000;

/**
 * The road the main program puts its car on along stage `stage` to `end` ([BIG RUN road
 * data](../../../docs/originals/big-run/road-data.md#the-road-its-car-is-on)): its car at its road's centre, starting
 * on its grid's first slot's road (`slotRoad`), the two roads at one place over `together`. `$f047e` is 1 on road 1 and
 * 0 on road 2, set at the start from the slot's +2 (M 0xF42 to 0xF96). Each tick the main program moves its lists on to
 * the records `READ_AHEAD` ahead of the car (M 0x3786 to 0x3846) and its road's rule (M 0x4B2E to 0x4C14) runs: a hold
 * of road 1 (`$f0154`, +8 bit 1) puts it on road 1, else one of road 2 (`$f0158`) on road 2 (`bigRunHeld`); else, where
 * its own road's plan record next ahead lets it (`$f0152`, from road 1's list at `$f0134` or road 2's at `$f0138`, +0xA
 * bit 15), the road whose centre at the car's row is nearer the screen's middle (`$883be`, `$8c3be`, from 0x180), road
 * 2 where they are as near; else it keeps its road. A car at its road's centre so changes road only by a hold, or onto
 * road 2 where the two lie at one place. Each change lies where its record is read, `READ_AHEAD` before it.
 */
export function bigRunCarRoads(
  main: Uint8Array,
  stage: number,
  end: number,
  slotRoad: RoadNumber,
  together: readonly { readonly from: number; readonly to: number }[],
): readonly HeldStretch[] {
  const lists = pcTable(main, 0xede, "the main's lists of the roads");
  instruction(main, 0xeea, [0x23f0, 0x0000, 0x000f, 0x0134], "road 1's plan ($f0134)");
  instruction(main, 0xef2, [0x23f0, 0x0004, 0x000f, 0x0138], "road 2's plan ($f0138)");
  for (const at of [0x3792, 0x37c0, 0x37ee]) instruction(main, at, [0x0681, 0x0000, READ_AHEAD], 'read ahead (addi.l)');
  instruction(main, 0x383a, [0x3028, 0x000a, 0x6a0a], 'its record lets it (move.w $a, bpl)');
  instruction(main, 0x4b52, [0x3039, 0x000f, 0x0152, 0x6604], 'the rule compares ($f0152)');
  instruction(main, 0x4b7e, [0xb240, 0x644e], 'road 2 as near or nearer (cmp.w, bcc)');
  instruction(main, 0xf76, [0x3230, 0x0002, 0x671a], "its slot's road (+2)");
  // Each road's plan records' starts and flags, to a record starting no later than the one before.
  const plans = ([0, 4] as const).map((k) => {
    const out: { start: number; flags: number }[] = [];
    for (let at = long(main, lists + 16 * stage + k); out.length === 0 || long(main, at + 4) > out.at(-1)!.start;) {
      out.push({ start: long(main, at + 4), flags: word(main, at + 10) });
      at += MAIN_PLAN_BYTES;
    }
    return out;
  });
  const held = bigRunHeld(main, stage);
  // What the rule reads at the car's position `p`: the records `READ_AHEAD` ahead.
  const holds = (road: RoadNumber, p: number) =>
    held.some((h) => h.road === road && h.from < p + READ_AHEAD && p + READ_AHEAD <= h.to);
  const near = (road: RoadNumber, p: number) =>
    ((plans[road - 1]!.find((r) => r.start >= p + READ_AHEAD)?.flags ?? 0) & NEAR_FLAG) !== 0;
  const atOne = (p: number) => together.some((t) => t.from <= p && p < t.to);
  const events = [
    0,
    ...held.flatMap((h) => [h.from, h.to].map((q) => q - READ_AHEAD + 1)),
    ...plans.flat().map((r) => r.start - READ_AHEAD + 1),
    ...together.flatMap((t) => [t.from, t.to]),
  ];
  const out: HeldStretch[] = [{ road: slotRoad, from: 0, to: end }];
  for (const p of [...new Set(events)].filter((q) => q > 0 && q < end).sort((a, b) => a - b)) {
    const road = out.at(-1)!.road;
    const onto = holds(1, p) ? 1 : holds(2, p) ? 2 : near(road, p) && atOne(p) ? 2 : road;
    if (onto === road) continue;
    out[out.length - 1] = { ...out.at(-1)!, to: p };
    out.push({ road: onto, from: p, to: end });
  }
  return out;
}
