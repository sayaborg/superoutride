/**
 * CISCO HEAT's course tables ([CISCO HEAT road data](../../../docs/cisco-heat-road-data.md#its-course-tables)): where
 * its road CPUs hold the board's (`jaleco/road-tables`), the stretches its main program holds the car on a road over,
 * each stage's goal and checkpoint, and a road position's length; each table found by the instruction that reads it.
 */
import { instruction, long, sword, word } from '../cpu/program-words.js';
import { heldStretches, type HeldStretch, type RoadNumber, type RoadTablesAt } from '../jaleco/road-tables.js';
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
 * The car's top speed, units, a unit a position a tick: the top its speedometer holds its speed within (the `cmpi.l` at
 * M 0x15CCA, 160 units).
 */
export function topSpeed(main: Uint8Array): number {
  const [high, low] = instruction(main, 0x15cca, [0x0c80, null, null], "the speedometer's top (cmpi.l)");
  return (high * 0x10000 + low) / 0x10000;
}

/**
 * The speed its speedometer shows a unit of the car's speed, km/h (M 0x15CBA): the speed (`$f319a`, 16.16 units) held
 * within 0 and its top (the `cmpi.l` at 0x15CCA, 160 units), four times its whole units the index of its three digits
 * (M 0x3B00, 6 bytes an index; each word 0 a blank or 4(k + 1) digit k, the offset of its picture at M 0x15EBA): the
 * speed shown at its top over its top, 280 km/h at 160 units. With its switch for miles (`$f000a` bit 6) it first takes
 * the index times 0x9FC4 or 0xA08C ÷ 65,536; the conversion reads the kilometres.
 */
export function speedometerKmh(main: Uint8Array): number {
  instruction(main, 0x15cda, [0xd080, 0xd080, 0x4840], 'four times the speed, its whole units (add.l, add.l, swap)');
  instruction(main, 0x15d0c, [0x49f9, SPEED_DIGITS >>> 16, SPEED_DIGITS & 0xffff], "the speed's digits (lea.l)");
  const top = topSpeed(main);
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

/** Why the car changes road where it does: the stage's start, a hold, the two roads at one place, or a corner. */
export type CarRoadCause = 'start' | 'hold' | 'together' | 'corner';

/** A stretch the car is on a road over, positions `[from, to)`, and what puts it on that road at `from`. */
export interface CarRoadStretch extends HeldStretch {
  readonly cause: CarRoadCause;
}

/** How far ahead of a right angle the main program takes the corner, positions (M 0x61F6, 0x623C). */
const CORNER_AHEAD = 0x4e20;
/** The ticks it lets pass after a corner before the road's rule runs again (M 0x6396). */
const CORNER_TICKS = 3;
/**
 * A stage's starting grid (`$f0504`, M 0x222A to 0x2238): a record a car's place, 14 bytes, its position at +0, its
 * place across at +8 and its road at +0xA (0 road 2, negative road 1); the places' offsets at M 0x5DE8, by the car's
 * place (`$f01c0`). The player's place is its cabinet's (`$f0020`, M 0x4FC, 0x2D74) in the order earlier results make
 * (M 0x2536 to 0x25C4), neither read here: the course starts from the grid's first place.
 */
const GRID_PLACE = 0;
const GRID_ROAD = 0xa;
/** A plan record of the main program's first two lists: 12 bytes, its start at +4 and its flags at +0xA. */
const PLAN_BYTES = 12;
/** A plan record's flags: bit 15 lets the car onto its road, bit 14 marks a right angle. */
const ONTO_FLAG = 0x8000;
const CORNER_FLAG = 0x4000;

/**
 * The road the main program puts its car on along stage `stage` to `end` ([CISCO HEAT road
 * data](../../../docs/cisco-heat-road-data.md#the-road-its-car-is-on)): its car at its road's centre at `speed`
 * positions a tick, the two roads at one place over `together`. The player's +0x14 (`$f0218`, M 0x706A) is 1 on road 1
 * and 0 on road 2: at a race's start (`$f0022` not 0, M 0x5B8A) its place's on the starting grid, 1 where its +0xA is
 * negative (M 0x5B94 to 0x5BC8), from the grid's first place (`GRID_PLACE`). Each tick
 * (M 0x5F50 to 0x5F68), after the car's lists move on (M 0x5DF8: its +0x54 to the record of road 2's plan starting
 * next), the road's rule (M 0x76EE to 0x77E0) runs where no corner is taken (`$f025e` 0) and its ticks are past
 * (`$f026e`): a hold of road 1 (+0x58, flags' bit 1) puts it on road 1, else one of road 2 (+0x5C) on road 2; else road
 * 2's centre at the car's row as near the screen's middle as road 1's or nearer (`$903ae`, `$983ae`, from 0x180) and
 * that record of road 2's letting it on (+0xA bit 15) put it on road 2, or road 1's nearer and the next record of road
 * 1's plan (+0x50) likewise on road 1. A car at its road's centre so leaves road 1 for road 2 only where the two lie at
 * one place, and road 2 for road 1 only by a hold or a corner. A corner (M 0x619C to 0x63B4) is taken from
 * `CORNER_AHEAD` before a record of road 1's plan marked a right angle (+0xA bit 14) and not yet taken (M 0x6234 to
 * 0x6252), putting the car on road 1 there (M 0x6268: `$f3194`, the player's +0x14), the road's rule not run until its
 * turn ends (M 0x6382), here at the corner, the rule then waiting 3 ticks; the next corner is looked for from the next
 * tick. Each change lies where what makes it begins, the rule's ticks positions at `speed`.
 */
export function ciscoHeatCarRoads(
  main: Uint8Array,
  stage: number,
  end: number,
  speed: number,
  together: readonly { readonly from: number; readonly to: number }[],
): readonly CarRoadStretch[] {
  if (!(Number.isInteger(stage) && stage >= 0 && stage < STAGES))
    throw new RangeError(`CISCO HEAT has no stage ${stage}`);
  if (!(speed > 0)) throw new RangeError(`A car's speed is ${speed}`);
  const [disp] = instruction(main, 0x220e, [0x41fa, null], "the main's lists of the roads (lea pc)");
  instruction(main, 0x5d84, [0x41f9, 0x000f, 0x0240, 0x2d58, 0x0050, 0x2d58, 0x0054], "the car's lists (+0x50, +0x54)");
  instruction(main, 0x5b8a, [0x4a79, 0x000f, 0x0022, 0x6700], 'a race or the attract demo (tst.w $f0022)');
  const [places] = instruction(main, 0x5b94, [0x41fa, null], "the grid's places (lea pc)");
  instruction(main, 0x5b9a, [0x3039, 0x000f, 0x01c0, 0xd040, 0x3030, 0x0000, 0x2079, 0x000f, 0x0504], 'its place');
  instruction(main, 0x5bb8, [0x3d68, GRID_ROAD, 0x0014, 0x6a00], "its road from its place's (+0xA)");
  instruction(main, 0x5bc2, [0x3d7c, 0x0001, 0x0014], 'road 1 where negative');
  instruction(main, 0x2238, [0x23f0, 0x1000, 0x000f, 0x0504], "the stage's grid ($f0504)");
  const grid = stageLong(main, 0x222a, 'the starting grids', stage);
  const place = grid + sword(main, 0x5b96 + ((places << 16) >> 16) + 2 * GRID_PLACE);
  instruction(main, 0x76ee, [0x4a79, 0x000f, 0x025e, 0x6600], 'no corner taken (tst.w $f025e)');
  instruction(main, 0x7738, [0x3039, 0x0009, 0x03ae, 0x0440, 0x0180], "road 2's centre from the middle ($903ae)");
  instruction(main, 0x7748, [0x3239, 0x0009, 0x83ae, 0x0441, 0x0180], "road 1's centre from the middle ($983ae)");
  instruction(main, 0x7758, [0xb240, 0x6400], 'road 2 as near or nearer (cmp.w, bcc)');
  instruction(main, 0x77a2, [0x206e, 0x0054, 0x4a68, 0x000a, 0x6a00], "road 2's plan lets it on (tst.w $a, bpl)");
  instruction(main, 0x61f6, [0x0680, 0x0000, CORNER_AHEAD], "a corner's look ahead (addi.l)");
  instruction(main, 0x6222, [0x3229, 0x000a, 0x0241, CORNER_FLAG], "a corner's mark (andi.w #$4000)");
  instruction(main, 0x6260, [0x33fc, 0x0001, 0x000f, 0x025e, 0x33fc, 0x0001, 0x000f, 0x3194], 'taken on road 1');
  instruction(main, 0x6382, [0x3d7c, 0x0001, 0x0014, 0x4279, 0x000f, 0x025e], 'its turn ends on road 1');
  instruction(main, 0x6396, [0x33fc, CORNER_TICKS, 0x000f, 0x026e], "its rule's ticks after it");
  const table = 0x2210 + ((disp << 16) >> 16) + 16 * stage;
  const lists = [0, 4, 8].map((k) => long(main, table + k));
  // Road 1's plan list and road 2's: its starts and flags, each list to the next.
  const [plan1, plan2] = ([0, 1] as const).map((k) => {
    const out: { start: number; flags: number }[] = [];
    for (let at = lists[k]!; at + PLAN_BYTES <= lists[k + 1]!; at += PLAN_BYTES)
      out.push({ start: long(main, at + 4), flags: word(main, at + 10) });
    return out;
  }) as [{ start: number; flags: number }[], { start: number; flags: number }[]];
  const held = ciscoHeatHeld(main, stage);
  const holds = (road: RoadNumber, p: number) => held.some((h) => h.road === road && h.from <= p && p < h.to);
  const atOne = (p: number) => together.some((t) => t.from <= p && p < t.to);
  const letsOnto2 = (p: number) => ((plan2.find((r) => r.start > p)?.flags ?? 0) & ONTO_FLAG) !== 0;
  const corners = plan1.filter((r) => r.flags & CORNER_FLAG).map((r) => r.start);
  // Where what the rule reads may change: its holds, the roads' meeting and parting, road 2's records and the corners.
  const events = new Set([
    0,
    ...held.flatMap((h) => [h.from, h.to]),
    ...together.flatMap((t) => [t.from, t.to]),
    ...plan2.map((r) => r.start),
    ...corners.flatMap((c) => [c - CORNER_AHEAD, c]),
  ]);
  let road: RoadNumber = sword(main, place + GRID_ROAD) === 0 ? 2 : 1;
  let waits = 0;
  let corner: number | null = null;
  const out: CarRoadStretch[] = [{ road, from: 0, to: end, cause: 'start' }];
  const put = (onto: RoadNumber, p: number, cause: CarRoadCause) => {
    if (onto === road) return;
    road = onto;
    out[out.length - 1] = { ...out.at(-1)!, to: p };
    out.push({ road, from: p, to: end, cause });
  };
  events.add(waits);
  const order = () => [...events].filter((p) => p >= 0 && p < end).sort((a, b) => a - b);
  let last = -1;
  for (let k = 0, at = order(); k < at.length; k++) {
    const p = at[k]!;
    if (corner !== null) {
      if (p < corner) continue;
      [last, corner, waits] = [corner, null, corner + CORNER_TICKS * speed];
      events.add(last + speed).add(waits);
      at = order();
      continue;
    }
    if (p >= waits) {
      if (holds(1, p)) put(1, p, 'hold');
      else if (holds(2, p)) put(2, p, 'hold');
      else if (road === 1 && atOne(p) && letsOnto2(p)) put(2, p, 'together');
    }
    const ahead = corners.find((c) => c - CORNER_AHEAD <= p && p <= c && c > last);
    if (ahead !== undefined) {
      corner = ahead;
      put(1, p, 'corner');
    }
  }
  return out;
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
