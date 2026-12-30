/**
 * WEC LE MANS 24's objects ([WEC LE MANS 24 road
 * data](../../../docs/originals/wec-le-mans-24/road-data.md#its-objects)): its race's roadside list, each record a road
 * position, a lateral and a type, and what each type puts on the road, read from the main program's routines by the few
 * forms they are written in, each form's words checked.
 */
import { instruction, long, matched, signedWord, sword, word } from '../cpu/program-words.js';
import { romDiffers } from '../shared/conversion-errors.js';
import { LAP } from './wec-le-mans-24-road.js';

/** A record of the roadside list: its road position, its lateral (object units, right of the road's centre) and type. */
export interface RoadsideRecord {
  readonly position: number;
  readonly lateral: number;
  /** Its type word: its low byte the type, its high byte the slot's second byte (a variant). */
  readonly type: number;
}

/** A piece a type puts on the road: its picture, lateral and height (object units), colour code and mirroring. */
export interface ObjectPiece {
  readonly picture: number;
  readonly lateral: number;
  readonly height: number;
  readonly code: number;
  readonly mirrored: boolean;
  /** Where the player's car's centre hits it: the middle's offset from its lateral and the half width; none if not tested. */
  readonly hit: { readonly centre: number; readonly half: number } | null;
  /** What its step shows in turn after it, each for `ticks`; null where it stays as it is. */
  readonly cycle: { readonly ticks: number; readonly looks: readonly PieceLook[] } | null;
}

/** What a piece shows in turn: a picture in a colour code, and how far right of and above the piece (object units). */
export interface PieceLook {
  readonly picture: number;
  readonly code: number;
  readonly right: number;
  readonly up: number;
}

/** Colour codes taken in turn, again and again, each for `ticks`. */
interface CodeCycle {
  readonly ticks: number;
  readonly codes: readonly number[];
}

/** What a type is drawn at: the race's lap (its lap word, 0 to 3) and time of day (its colours' word, 0 to 7). */
export interface ObjectConditions {
  readonly lap: number;
  readonly time: number;
}

/** Positions a block of the roadside list holds (M 0x87B4: the position's bits 13 on, doubled, its offset's word). */
const BLOCK = 0x2000;

/**
 * The race's roadside list (M 0x879C): the long at 0xB004 names the lists' base, whose second long names the race's
 * (the first is the list before a race, the lap word −1), a word for each block of 0x2000 positions, its records' offset
 * from the base; a record is its position in its block doubled (bit 15 ends the block), its lateral and its type. The
 * program puts a record out as the position 0x4000 ahead passes it, that position kept within the lap (M 0x8754): a
 * record at or past the lap's end is never put out (`putOut`).
 */
export function roadside(main: Uint8Array): RoadsideRecord[] {
  const [high, low] = instruction(main, 0x879c, [0x2079, null, null], 'the roadside list read (M 0x879C)');
  instruction(
    main,
    0x87a2,
    [0x342e, 0x0408, 0xd47c, 0x0001, 0x6702, 0x7404, 0x2670, 0x2000],
    "the race's roadside list chosen (M 0x87A2)",
  );
  instruction(main, 0x87cc, [0x3818, 0x6b20, 0xe24c], 'a record read (M 0x87CC)');
  instruction(
    main,
    0x880a,
    [0x3e28, 0x0002, 0x1a87, 0xe05f, 0x1b47, 0x0001, 0x3b50, 0x0002],
    "a record's type and lateral put in its slot (M 0x880A)",
  );
  const base = long(main, (high! << 16) | low!);
  const blocks = long(main, base + 4);
  const records: RoadsideRecord[] = [];
  for (let block = 0; block * BLOCK < LAP; block++)
    for (let at = base + word(main, blocks + 2 * block); !(word(main, at) & 0x8000); at += 6) {
      const position = block * BLOCK + (word(main, at) >> 1);
      records.push(Object.freeze({ position, lateral: sword(main, at + 2), type: word(main, at + 4) }));
    }
  return records;
}

/** Whether the program ever puts record `record` out: its position lies within the lap. */
export const putOut = (record: RoadsideRecord) => record.position < LAP;

/**
 * A type's scale (M 0x82B4): the word at the long at 0x24004 plus twice its type, by which the program multiplies an
 * object's zoom over 256; a picture's pixel is that over 256 lateral units.
 */
function typeScale(main: Uint8Array, type: number): number {
  instruction(
    main,
    0x82b4,
    [0x2479, 0x0002, 0x4004, 0x1215, 0xd241, 0xc27c, 0x00fe, 0x3232, 0x1000, 0xccc1],
    "a type's scale read (M 0x82B4)",
  );
  return word(main, long(main, 0x24004) + 2 * (type & 0x7f));
}

/** A type's routines: the long at 0x24008 names a table of 8 bytes a type, its step's address and its start's. */
function routinesOf(main: Uint8Array, type: number) {
  instruction(main, 0x807e, [0x2079, 0x0002, 0x4008, 0x2070, 0x0004], "a type's start called (M 0x807E)");
  const at = long(main, 0x24008) + 8 * type;
  return { step: long(main, at), start: long(main, at + 4) };
}

/**
 * The colour codes a type's step takes in turn at one time of day alone, a sign's lights by night: each tick whose
 * count's low bits are clear, its counter ($18, cleared at its start) goes on, round a table of codes (M 0x24B7E, M
 * 0x2528A) or over the codes from one (M 0x253BC); null for a step that takes none.
 */
function codeCycle(main: Uint8Array, step: number): { time: number; ticks: number; codes: readonly number[] } | null {
  const table = matched(main, step, [
    0x4e47,
    0x302e,
    0x0878,
    0xb07c,
    null,
    0x6600,
    null,
    0x3016,
    0xc07c,
    null,
    0x6600,
    null,
    0x7200,
    0x41f9,
    null,
    null,
    0x322d,
    0x0018,
    0xb27c,
    null,
    0x6506,
    0x223c,
    0xffff,
    0xffff,
    0x5281,
    0x3b41,
    0x0018,
    0xd281,
    0xd1c1,
    0x7000,
    0x3010,
    0x1b40,
    0x000a,
  ]);
  if (table) {
    const [time, , mask, , high, low, last] = table as [number, number, number, number, number, number, number];
    const codes = Array.from({ length: last + 1 }, (_, k) => word(main, ((high << 16) | low) + 2 * k));
    return { time: time / 2, ticks: mask + 1, codes };
  }
  const run = matched(main, step, [
    0x4e47,
    0x302d,
    0x0006,
    0x5340,
    0x6b00,
    null,
    0x302e,
    0x0878,
    0xb07c,
    null,
    0x6600,
    null,
    0x3016,
    0xc07c,
    null,
    0x6600,
    null,
    0x302d,
    0x0018,
    0x5280,
    0x3b40,
    0x0018,
    0xc07c,
    null,
    0xd07c,
    null,
    0x1b40,
    0x000a,
  ]);
  if (!run) return null;
  const [, time, , mask, , last, first] = run as [number, number, number, number, number, number, number];
  return { time: time / 2, ticks: mask + 1, codes: Array.from({ length: last + 1 }, (_, k) => first + k) };
}

/** `cycle`'s codes after the one a piece of `picture` starts with, `code`. */
function cycleFrom(
  { ticks, codes }: CodeCycle,
  { picture, code }: Pick<Raw, 'picture' | 'code'>,
): ObjectPiece['cycle'] {
  // Its counter, 0 at its start, goes on before it is read: code 1 comes first, and code 0 last.
  const turn = [...codes.slice(1), codes[0]!];
  const first = turn.indexOf(code);
  if (first < 0) throw romDiffers(`Colour code 0x${code.toString(16)} is none its step takes`);
  const looks = [...turn.slice(first + 1), ...turn.slice(0, first)].map((next) =>
    Object.freeze({ picture, code: next, right: 0, up: 0 }),
  );
  return Object.freeze({ ticks, looks: Object.freeze(looks) });
}

/**
 * A type's default extents (M 0x8960), which its slot takes before its start runs: the long at 0x9AD4 names 8 bytes a
 * type, its word's bit 0 set where the next two words are its hit's middle ($30) and half width ($32); the player's car
 * meets an object of a type whose bit 1 is set (M 0x9A70).
 */
function hitOf(main: Uint8Array, type: number) {
  instruction(
    main,
    0x8960,
    [0x2079, 0x0000, 0x9ad4, 0x3230, 0x0000, 0x0801, 0x0000, 0x6706, 0x2b70, 0x0002, 0x0030],
    "a type's extents read (M 0x8960)",
  );
  instruction(main, 0x9a70, [0x2479, 0x0000, 0x9ad4], "the objects' hits' table (M 0x9A70)");
  instruction(main, 0x9aa8, [0x0832, 0x0001, 0x1001], 'a type tested for a hit (M 0x9AA8)');
  instruction(
    main,
    0x9ab4,
    [0x3628, 0x0030, 0x0828, 0x0000, 0x000b, 0x6702, 0x4443, 0x9443, 0x9440, 0x6a02, 0x4442],
    "a hit's middle, mirrored, from the car's centre (M 0x9AB4)",
  );
  instruction(main, 0x9aca, [0xb468, 0x0032], "a hit's half width (M 0x9ACA)");
  const at = long(main, 0x9ad4) + 8 * type;
  const flags = word(main, at);
  return {
    tested: (flags & 2) !== 0,
    extents: flags & 1 ? { centre: sword(main, at + 2), half: sword(main, at + 4) } : { centre: 0, half: 0 },
  };
}

/** The address a branch's 16-bit displacement `d` at `at` (its extension word) reaches. */
const branch16 = (at: number, d: number) => at + signedWord(d);

/** A routine's end that frees its slot: `clr.l (a5)` and `rts`, or `bra.w` to the routine clearing it (M 0x25CE8). */
function freed(main: Uint8Array, at: number): boolean {
  if (matched(main, at, [0x4295, 0x4e75])) return true;
  const to = matched(main, at, [0x6000, null]);
  return !!to && !!matched(main, branch16(at + 2, to[0]!), [0x204d, 0x7e0f, 0x4280, 0x20c0, 0x51cf, 0xfffc]);
}

/** A piece of a type read from its routine: its extents raw (tested or not by the type). */
type Raw = Omit<ObjectPiece, 'hit' | 'cycle'> & {
  readonly extents: { readonly centre: number; readonly half: number };
  readonly cycle?: ObjectPiece['cycle'];
};

/** What a type's routine puts on the road, read once: its pieces for a record's lateral and variant in the conditions. */
type Form = (lateral: number, variant: number, conditions: ObjectConditions) => readonly Raw[];

/** One of the forms the routines are written in: `start`'s routine (and its `step`'s) read as it, or null where it is not. */
type FormReader = (main: Uint8Array, start: number, extents: Raw['extents'], step: number) => Form | null;

/** One picture at the record's lateral, on the ground. */
const one = (
  extents: Raw['extents'],
  lateral: number,
  { picture, code, mirrored = false }: { readonly picture: number; readonly code: number; readonly mirrored?: boolean },
): Raw[] => [{ picture, lateral, height: 0, code: code & 0xff, mirrored, extents }];

/**
 * The lap gate a routine may open with: `cmp.w #n` of the lap word, then `bcc.w`, `bcs.w` or `bne.w` to its end, the
 * type drawn on laps below n, from n, or on n alone. Its length in words and which laps pass it.
 */
function lapGate(main: Uint8Array, at: number): { words: number; drawn: (lap: number) => boolean } {
  const gate = matched(main, at, [0x302e, 0x0408, 0xb07c, null, null, null]);
  if (!gate) return { words: 0, drawn: () => true };
  const [n, op, d] = gate as [number, number, number];
  if (!freed(main, branch16(at + 10, d)))
    throw romDiffers(`The lap gate at 0x${at.toString(16)} does not end its routine`);
  const drawn = {
    0x6400: (lap: number) => lap < n,
    0x6500: (lap: number) => lap >= n,
    0x6600: (lap: number) => lap === n,
  }[op];
  if (!drawn) throw romDiffers(`The lap gate at 0x${at.toString(16)} is no branch this reading knows`);
  return { words: 6, drawn };
}

/** The body of a type's pieces' loop, by the record each piece reads: its fields in the table's order. */
const PIECE_LOOPS = [
  {
    // lateral, height, picture, $30, $32; the parent's code and mirroring.
    fields: ['lateral', 'height', 'picture', 'centre', 'half'],
    words: [
      0x1010, 0x662e, 0x3095, 0x542d, 0x0001, 0x3159, 0x0002, 0x3159, 0x0004, 0x316d, 0x0006, 0x0006, 0x3159, 0x0008,
      0x3159, 0x0030, 0x3159, 0x0032, 0x316d, 0x000a, 0x000a, 0x51cf, 0x0006, 0x4295, 0x4e75,
    ],
  },
  {
    // lateral, height, picture, the mirroring's byte, $30, $32; the parent's code.
    fields: ['lateral', 'height', 'picture', 'mirror', 'centre', 'half'],
    words: [
      0x1010, 0x6634, 0x3095, 0x542d, 0x0001, 0x3159, 0x0002, 0x3159, 0x0004, 0x316d, 0x0006, 0x0006, 0x3159, 0x0008,
      0x3419, 0x3159, 0x0030, 0x3159, 0x0032, 0x1b42, 0x000b, 0x316d, 0x000a, 0x000a, 0x51cf, 0x0006, 0x4295, 0x4e75,
    ],
  },
] as const;

/** A record of a pieces' table: its mirroring's word only where its loop reads one. */
interface PieceRow extends Record<Exclude<PieceField, 'mirror'>, number> {
  readonly mirror?: number;
}
type PieceField = (typeof PIECE_LOOPS)[number]['fields'][number];

/** `count` records of `fields` from `table`, each word a field. */
const records = <F extends string>(main: Uint8Array, table: number, count: number, fields: readonly F[]) =>
  Array.from({ length: count }, (_, k) =>
    Object.fromEntries(fields.map((f, i) => [f, sword(main, table + 2 * (k * fields.length + i))])),
  ) as Record<F, number>[];

/** The count a `moveq #n,d7` sets, checked. */
const loopCount = (op: number) => {
  if ((op & 0xff00) !== 0x7e00) throw romDiffers(`0x${op.toString(16)} is not a loop's count (moveq to d7)`);
  return (op & 0xff) + 1;
};

/** One picture: its code and picture, then its end, an animation's counter cleared, or mirrored right of the centre. */
const single: FormReader = (main, start, extents) => {
  const read = matched(main, start, [0x1b7c, null, 0x000a, 0x3b7c, null, 0x0008]);
  if (!read) return null;
  const [code, picture] = read;
  const tail = start + 12;
  if (matched(main, tail, [0x4e75]) || matched(main, tail, [0x2b7c, 0x0000, 0x0000, 0x0018, 0x4e75]))
    return (lateral) => one(extents, lateral, { picture, code });
  if (matched(main, tail, [0x302d, 0x0002, 0x6b06, 0x1b7c, 0x0001, 0x000b, 0x4e75]))
    return (lateral) => one(extents, lateral, { picture, code, mirrored: lateral >= 0 });
  return null;
};

/** One picture mirrored right of the centre, another at one time of day. */
const timed: FormReader = (main, start, extents) => {
  const read = matched(main, start, [
    0x302d,
    0x0002,
    0x6b06,
    0x1b7c,
    0x0001,
    0x000b,
    0x3b7c,
    null,
    0x0008,
    0x302e,
    0x0878,
    0xb07c,
    null,
    0x6606,
    0x3b7c,
    null,
    0x0008,
    0x1b7c,
    null,
    0x000a,
    0x4e75,
  ]);
  if (!read) return null;
  const [picture, time, other, code] = read;
  return (lateral, _, conditions) =>
    one(extents, lateral, { picture: conditions.time * 2 === time ? other : picture, code, mirrored: lateral >= 0 });
};

/** A picture and code by the variant's bits, past the last its fallback; one entry mirrored left of the centre. */
const byVariant: FormReader = (main, start, extents) => {
  const read = matched(main, start, [
    0x7000,
    0x102d,
    0x0001,
    0xc07c,
    null,
    0xb03c,
    null,
    0x6304,
    0x103c,
    null,
    0xb03c,
    null,
    0x660c,
    0x322d,
    0x0002,
    0x6a06,
    0x1b7c,
    0x0001,
    0x000b,
    0xd040,
    0x41fb,
    null,
    0x3b58,
    0x0008,
    0x3010,
    0x1b40,
    0x000a,
    0x4e75,
  ]);
  if (!read) return null;
  const [mask, last, fallback, mirroredAt, d] = read;
  if (d >> 8) throw romDiffers(`The variants' table at 0x${start.toString(16)} is indexed by another register`);
  return (lateral, variant) => {
    const index = (variant & mask) > (last & 0xff) ? fallback & 0xff : variant & mask;
    const entry = start + 42 + ((d << 24) >> 24) + 2 * index;
    const mirrored = index === (mirroredAt & 0xff) && lateral < 0;
    return one(extents, lateral, { picture: word(main, entry), code: word(main, entry + 2), mirrored });
  };
};

/** A picture by the variant's high bits less a word of the program, the next one left of the centre. */
const family: FormReader = (main, start, extents) => {
  const read = matched(main, start, [
    0x1b7c,
    null,
    0x000a,
    0x7000,
    0x102d,
    0x0001,
    0xc03c,
    0x00f0,
    0x9079,
    null,
    null,
    0x6700,
    null,
    0xe418,
    0x41f9,
    null,
    null,
    0x322d,
    0x0002,
    0x6a02,
    0x5440,
    0xd0c0,
    0x3b50,
    0x0008,
    0x4e75,
  ]);
  if (!read) return null;
  const [code, high, low, , tableHigh, tableLow] = read;
  const less = word(main, (high << 16) | low);
  return (lateral, variant) => {
    const step = (variant & 0xf0) - less;
    if (!(step > 0)) throw romDiffers(`Variant 0x${variant.toString(16)} draws no picture of its family`);
    const index = (((step & 0xff) >> 2) | ((step << 6) & 0xc0)) + (lateral < 0 ? 2 : 0);
    return one(extents, lateral, { picture: word(main, ((tableHigh << 16) | tableLow) + index), code });
  };
};

/** Pieces from a table, each in a slot of its own, behind a lap gate or none; the parent freed. */
const table: FormReader = (main, start) => {
  const gate = lapGate(main, start);
  const at = start + 2 * gate.words;
  const head = matched(main, at, [0x1b7c, null, 0x000a, 0x41ed, 0x0040, 0x43fa, null, null]);
  const loop = head && PIECE_LOOPS.find((l) => matched(main, at + 16, l.words));
  if (loop) {
    const [code, d, count] = head as [number, number, number];
    const rows: readonly PieceRow[] = records(main, branch16(at + 12, d), loopCount(count), loop.fields);
    const pieces = rows.map((r) => ({
      picture: r.picture,
      lateral: r.lateral,
      height: r.height,
      code: code & 0xff,
      mirrored: ((r.mirror ?? 0) & 1) === 1,
      extents: { centre: r.centre, half: r.half },
    }));
    return (_, __, { lap }) => (gate.drawn(lap) ? pieces : []);
  }
  if (!gate.words) return null;
  // A type drawn on one lap alone, the finish's, past the race's laps: its gate is all that is read.
  return (_, __, { lap }) => {
    if (matched(main, start + 8, [0x6600]) && !gate.drawn(lap)) return [];
    throw romDiffers(`The routine at 0x${start.toString(16)} is no form this reading knows`);
  };
};

/** Two pieces about the parent's lateral, from one table or, the variant's bit 6 set, another; their code the parent's. */
const pair: FormReader = (main, start) => {
  const read = matched(main, start, [
    0x41ed,
    0x0040,
    0xb1fc,
    0x0004,
    0x3640,
    0x6400,
    null,
    0x2448,
    0x43fa,
    null,
    null,
    0x1010,
    0x664e,
    0x08ad,
    0x0006,
    0x0001,
    0x6706,
    0x43f9,
    null,
    null,
    0x3095,
    0x542d,
    0x0001,
    0x1b7c,
    null,
    0x000a,
    0x302d,
    0x0002,
    0xd059,
    0x3140,
    0x0002,
    0x3159,
    0x0004,
    0x316d,
    0x0006,
    0x0006,
    0x3159,
    0x0008,
    0x116d,
    0x000a,
    0x000a,
    0x3019,
    0x1140,
    0x000b,
    0x3159,
    0x0030,
    0x3159,
    0x0032,
    0x51cf,
    0x0006,
    0x4295,
    0x4e75,
  ]);
  if (!read) return null;
  const [, d, count, otherHigh, otherLow, code] = read;
  const fields = ['offset', 'height', 'picture', 'mirror', 'centre', 'half'] as const;
  const [plain, other] = [branch16(start + 18, d), (otherHigh << 16) | otherLow].map((at) =>
    records(main, at, loopCount(count), fields),
  );
  return (lateral, variant) =>
    (variant & 0x40 ? other! : plain!).map((r) => ({
      picture: r.picture,
      lateral: lateral + r.offset,
      height: r.height,
      code: code & 0xff,
      mirrored: (r.mirror & 1) === 1,
      extents: { centre: r.centre, half: r.half },
    }));
};

/** Pieces at the parent's lateral, each its height, picture and code. */
const stack: FormReader = (main, start) => {
  const read = matched(main, start, [
    0x41ed,
    0x0040,
    0x43fa,
    null,
    null,
    0x1010,
    0x6630,
    0x3095,
    0x542d,
    0x0001,
    0x3159,
    0x0004,
    0x316d,
    0x0006,
    0x0006,
    0x316d,
    0x0002,
    0x0002,
    0x3159,
    0x0008,
    0x3019,
    0x1140,
    0x000a,
    0x3159,
    0x0030,
    0x3159,
    0x0032,
    0x51cf,
    0x0006,
    0x4295,
    0x4e75,
  ]);
  if (!read) return null;
  const [d, count] = read;
  const fields = ['height', 'picture', 'code', 'centre', 'half'] as const;
  const pieces = records(main, branch16(start + 6, d), loopCount(count), fields);
  return (lateral) =>
    pieces.map((r) => ({
      picture: r.picture,
      lateral,
      height: r.height,
      code: r.code & 0xff,
      mirrored: false,
      extents: { centre: r.centre, half: r.half },
    }));
};

/** A pole at the parent's lateral and a flag beside it, mirrored on odd laps, that its step waves. */
const flag: FormReader = (main, start, extents, step) => {
  const read = matched(main, start, [
    0x3b7c,
    null,
    0x0008,
    0x1b7c,
    null,
    0x000a,
    0x3b6d,
    0x0002,
    0x001c,
    0x204d,
    0xd0fc,
    0x0040,
    0xb1fc,
    0x0004,
    0x3640,
    0x6400,
    null,
    0x1010,
    0x66ee,
    0x3095,
    0x5428,
    0x0001,
    0x43f9,
    null,
    null,
    0x3159,
    0x0008,
    0x7000,
    0x302e,
    0x0408,
    0x0800,
    0x0000,
    0x6706,
    0x117c,
    0x0001,
    0x000b,
    0x7200,
    0x3219,
    0x7000,
    0x1028,
    0x0001,
    0xc03c,
    0x0010,
    0x6706,
    0x117c,
    null,
    0x001a,
    0x102d,
    0x000b,
    0xc07c,
    0x0001,
    0x6702,
    0x4441,
    0xd26d,
    0x0002,
    0x3141,
    0x0002,
    0x3159,
    0x0004,
    0x316d,
    0x0006,
    0x0006,
    0x302d,
    0x001c,
    0x3140,
    0x001c,
    0x117c,
    null,
    0x000a,
    0x4e75,
  ]);
  if (!read) return null;
  const [pole, poleCode, , high, low, phase, code] = read;
  const rows = (high << 16) | low;
  // Its step, each tick whose count's low bits are clear, turns its phase's byte 2 bits on and takes the frame its low 2
  // name: its picture, how far aside (8 a frame's number added, the index left in the register) and height.
  const [, , mask] = instruction(
    main,
    step + 0x10,
    [
      0x102d,
      0x0001,
      0x3200,
      0xc0bc,
      0x0000,
      0x0003,
      0xb03c,
      0x0003,
      0x6500,
      null,
      0xc23c,
      0x0010,
      0x6700,
      null,
      0x7000,
      0x3016,
      0xc07c,
      null,
      0x6600,
      null,
      0x7000,
      0x102d,
      0x001a,
      0x41f9,
      high,
      low,
      0xe418,
      0x1b40,
      0x001a,
      0xc0bc,
      0x0000,
      0x0003,
      0xe758,
      0xd0c0,
      0x3b58,
      0x0008,
      0xd058,
      0x122d,
      0x000b,
      0x6702,
      0x4440,
      0xd06d,
      0x001c,
      0x3b40,
      0x0002,
      0x3b58,
      0x0004,
      0x4e75,
    ],
    "a flag's waving",
  );
  const frames = [0, 2, 4, 6].map((turn) => {
    const frame = (phase >> turn) & 3;
    const at = rows + 8 * frame;
    return { picture: word(main, at), aside: sword(main, at + 2) + 8 * frame, height: sword(main, at + 4) };
  });
  const own = frames[0]!;
  return (lateral, variant, { lap }) => {
    if (!(variant & 0x10)) throw romDiffers('A flag that does not wave');
    const mirrored = (lap & 1) === 1;
    const side = mirrored ? -1 : 1;
    return [
      ...one(extents, lateral, { picture: pole, code: poleCode }),
      {
        picture: own.picture,
        lateral: lateral + side * own.aside,
        height: own.height,
        code: code & 0xff,
        mirrored,
        extents: { centre: 0, half: 0 },
        cycle: Object.freeze({
          ticks: mask! + 1,
          looks: frames
            .slice(1)
            .map(({ picture, aside, height }) =>
              Object.freeze({ picture, code: code & 0xff, right: side * (aside - own.aside), up: height - own.height }),
            ),
        }),
      },
    ];
  };
};

const FORMS: readonly FormReader[] = [single, timed, byVariant, family, table, pair, stack, flag];

/** A roadside type: its scale (`typeScale`) and what a record of it puts on the road in the conditions. */
export interface RoadsideType {
  readonly scale: number;
  readonly pieces: (
    record: Pick<RoadsideRecord, 'lateral' | 'type'>,
    conditions: ObjectConditions,
  ) => readonly ObjectPiece[];
}

/**
 * The roadside type of type word `type`: its routine read as the one of `FORMS` it is written in, its table and extents
 * with it, once for every record of it. A form unknown stops the reading.
 */
function roadsideType(main: Uint8Array, type: number): RoadsideType {
  const { step, start } = routinesOf(main, type);
  const { tested, extents } = hitOf(main, type);
  let form: Form | null = null;
  for (const reader of FORMS) if ((form ??= reader(main, start, extents, step))) break;
  if (!form) throw romDiffers(`The routine at 0x${start.toString(16)} is no form this reading knows`);
  const drawn = form;
  const cycle = codeCycle(main, step);
  return {
    scale: typeScale(main, type),
    pieces: (record, conditions) =>
      drawn(record.lateral, record.type >> 8, conditions).map(({ extents: e, ...piece }) =>
        Object.freeze({
          ...piece,
          hit: tested && e.half > 0 ? Object.freeze({ ...e }) : null,
          cycle: piece.cycle ?? (cycle?.time === conditions.time ? cycleFrom(cycle, piece) : null),
        }),
      ),
  };
}

/** The types of `records`, by type (a type word's low byte, the high one a record's variant). */
export function roadsideTypes(main: Uint8Array, records: readonly RoadsideRecord[]): (type: number) => RoadsideType {
  const types = new Map<number, RoadsideType>();
  for (const { type } of records) {
    if (type & 0x80) throw romDiffers(`Roadside type 0x${type.toString(16)} sets bit 7`);
    if (!types.has(type & 0x7f)) types.set(type & 0x7f, roadsideType(main, type & 0x7f));
  }
  return (type) => types.get(type & 0x7f)!;
}
