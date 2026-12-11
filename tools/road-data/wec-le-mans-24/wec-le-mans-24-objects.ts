/**
 * WEC LE MANS 24's objects ([WEC LE MANS 24 road data](../../../docs/wec-le-mans-24-road-data.md#its-objects)): its
 * race's roadside list, each record a road position, a lateral and a type, and what each type puts on the road, read from
 * the main program's routines by the few forms they are written in, each form's words checked.
 */
import { long, sword, word } from '../cpu/program-words.js';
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
}

/** What a type is drawn at: the race's lap (its lap word, 1 to 3) and time of day (its colours' word, 0 to 7). */
export interface ObjectConditions {
  readonly lap: number;
  readonly time: number;
}

/** Positions a block of the roadside list holds (M 0x87B4: the position's bits 13 on, doubled, its offset's word). */
const BLOCK = 0x2000;

/** A pattern's words: a number is the word the program holds there, null an operand read. */
type Pattern = readonly (number | null)[];

/** The operands of `pattern` at `at` in `main`, or null where a word differs. */
function match(main: Uint8Array, at: number, pattern: Pattern): number[] | null {
  const operands: number[] = [];
  for (const [k, w] of pattern.entries()) {
    const actual = word(main, at + 2 * k);
    if (w === null) operands.push(actual);
    else if (actual !== w) return null;
  }
  return operands;
}

const must = (operands: number[] | null, what: string) => {
  if (!operands) throw romDiffers(`The main program is not ${what}`);
  return operands;
};

/**
 * The race's roadside list (M 0x879C): the long at 0xB004 names the lists' base, whose second long names the race's
 * (the first is the list before a race, the lap word −1), a word for each block of 0x2000 positions, its records' offset
 * from the base; a record is its position in its block doubled (bit 15 ends the block), its lateral and its type. The
 * program puts a record out as the position 0x4000 ahead passes it, that position kept within the lap (M 0x8754): a
 * record at or past the lap's end is never put out (`putOut`).
 */
export function roadside(main: Uint8Array): RoadsideRecord[] {
  const [high, low] = must(match(main, 0x879c, [0x2079, null, null]), 'the roadside list read (M 0x879C)');
  must(
    match(main, 0x87a2, [0x342e, 0x0408, 0xd47c, 0x0001, 0x6702, 0x7404, 0x2670, 0x2000]),
    "the race's roadside list chosen (M 0x87A2)",
  );
  must(match(main, 0x87cc, [0x3818, 0x6b20, 0xe24c]), 'a record read (M 0x87CC)');
  must(
    match(main, 0x880a, [0x3e28, 0x0002, 0x1a87, 0xe05f, 0x1b47, 0x0001, 0x3b50, 0x0002]),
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
export function typeScale(main: Uint8Array, type: number): number {
  must(
    match(main, 0x82b4, [0x2479, 0x0002, 0x4004, 0x1215, 0xd241, 0xc27c, 0x00fe, 0x3232, 0x1000, 0xccc1]),
    "a type's scale read (M 0x82B4)",
  );
  return word(main, long(main, 0x24004) + 2 * (type & 0x7f));
}

/** A type's routines: the long at 0x24008 names a table of 8 bytes a type, its step's address and its start's. */
function startOf(main: Uint8Array, type: number) {
  must(match(main, 0x807e, [0x2079, 0x0002, 0x4008, 0x2070, 0x0004]), "a type's start called (M 0x807E)");
  return long(main, long(main, 0x24008) + 8 * type + 4);
}

/**
 * A type's default extents (M 0x8960), which its slot takes before its start runs: the long at 0x9AD4 names 8 bytes a
 * type, its word's bit 0 set where the next two words are its hit's middle ($30) and half width ($32); the player's car
 * meets an object of a type whose bit 1 is set (M 0x9A70).
 */
function hitOf(main: Uint8Array, type: number) {
  must(
    match(main, 0x8960, [0x2079, 0x0000, 0x9ad4, 0x3230, 0x0000, 0x0801, 0x0000, 0x6706, 0x2b70, 0x0002, 0x0030]),
    "a type's extents read (M 0x8960)",
  );
  must(match(main, 0x9a70, [0x2479, 0x0000, 0x9ad4]), "the objects' hits' table (M 0x9A70)");
  must(match(main, 0x9aa8, [0x0832, 0x0001, 0x1001]), 'a type tested for a hit (M 0x9AA8)');
  must(
    match(main, 0x9ab4, [0x3628, 0x0030, 0x0828, 0x0000, 0x000b, 0x6702, 0x4443, 0x9443, 0x9440, 0x6a02, 0x4442]),
    "a hit's middle, mirrored, from the car's centre (M 0x9AB4)",
  );
  must(match(main, 0x9aca, [0xb468, 0x0032]), "a hit's half width (M 0x9ACA)");
  const at = long(main, 0x9ad4) + 8 * type;
  const flags = word(main, at);
  return {
    tested: (flags & 2) !== 0,
    extents: flags & 1 ? { centre: sword(main, at + 2), half: sword(main, at + 4) } : { centre: 0, half: 0 },
  };
}

/** The address a branch's 16-bit displacement `d` at `at` (its extension word) reaches. */
const branch16 = (at: number, d: number) => at + ((d << 16) >> 16);

/** A routine's end that frees its slot: `clr.l (a5)` and `rts`, or `bra.w` to the routine clearing it (M 0x25CE8). */
function freed(main: Uint8Array, at: number): boolean {
  if (match(main, at, [0x4295, 0x4e75])) return true;
  const to = match(main, at, [0x6000, null]);
  return !!to && !!match(main, branch16(at + 2, to[0]!), [0x204d, 0x7e0f, 0x4280, 0x20c0, 0x51cf, 0xfffc]);
}

/** A piece of a type read from its routine: its extents raw (tested or not by the type). */
type Raw = Omit<ObjectPiece, 'hit'> & { readonly extents: { readonly centre: number; readonly half: number } };

/**
 * The lap gate a routine may open with: `cmp.w #n` of the lap word, then `bcc.w`, `bcs.w` or `bne.w` to its end, the
 * type drawn on laps below n, from n, or on n alone. Its length in words and whether `lap` passes it.
 */
function lapGate(main: Uint8Array, at: number, lap: number): { words: number; drawn: boolean } {
  const gate = match(main, at, [0x302e, 0x0408, 0xb07c, null, null, null]);
  if (!gate) return { words: 0, drawn: true };
  const [n, op, d] = gate as [number, number, number];
  if (!freed(main, branch16(at + 10, d)))
    throw romDiffers(`The lap gate at 0x${at.toString(16)} does not end its routine`);
  const drawn = { 0x6400: lap < n, 0x6500: lap >= n, 0x6600: lap === n }[op];
  if (drawn === undefined) throw romDiffers(`The lap gate at 0x${at.toString(16)} is no branch this reading knows`);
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

type Field = (typeof PIECE_LOOPS)[number]['fields'][number] | 'offset' | 'code';

/** `count` records of `fields` from `table`, each word a field. */
const records = (main: Uint8Array, table: number, count: number, fields: readonly Field[]) =>
  Array.from({ length: count }, (_, k) =>
    Object.fromEntries(fields.map((f, i) => [f, sword(main, table + 2 * (k * fields.length + i))])),
  ) as Record<Field, number>[];

/** The count a `moveq #n,d7` sets, checked. */
const loopCount = (op: number) => {
  if ((op & 0xff00) !== 0x7e00) throw romDiffers(`0x${op.toString(16)} is not a loop's count (moveq to d7)`);
  return (op & 0xff) + 1;
};

/**
 * The pieces a record of type word `type`, at lateral `lateral`, puts on the road in `conditions`, its type's
 * routine read as one of the forms below; none where its type is not drawn in them. A form unknown stops the reading.
 */
export function objectPieces(
  main: Uint8Array,
  record: Pick<RoadsideRecord, 'lateral' | 'type'>,
  conditions: ObjectConditions,
): ObjectPiece[] {
  const [type, variant] = [record.type & 0x7f, record.type >> 8];
  if ((record.type & 0xff) !== type) throw romDiffers(`Roadside type 0x${record.type.toString(16)} sets bit 7`);
  const start = startOf(main, type);
  const { tested, extents } = hitOf(main, type);
  const pieces = read(main, start, record.lateral, variant, conditions, extents);
  return pieces.map(({ extents: e, ...piece }) =>
    Object.freeze({ ...piece, hit: tested && e.half > 0 ? Object.freeze({ ...e }) : null }),
  );
}

function read(
  main: Uint8Array,
  start: number,
  lateral: number,
  variant: number,
  conditions: ObjectConditions,
  extents: Raw['extents'],
): Raw[] {
  const one = (picture: number, code: number, mirrored = false): Raw[] => [
    { picture, lateral, height: 0, code: code & 0xff, mirrored, extents },
  ];
  // One picture: its code and picture, then its end, an animation's counter cleared, or mirrored right of the centre.
  const single = match(main, start, [0x1b7c, null, 0x000a, 0x3b7c, null, 0x0008]);
  if (single) {
    const [code, picture] = single as [number, number];
    const tail = start + 12;
    if (match(main, tail, [0x4e75]) || match(main, tail, [0x2b7c, 0x0000, 0x0000, 0x0018, 0x4e75]))
      return one(picture, code);
    if (match(main, tail, [0x302d, 0x0002, 0x6b06, 0x1b7c, 0x0001, 0x000b, 0x4e75]))
      return one(picture, code, lateral >= 0);
  }
  // One picture mirrored right of the centre, another at one time of day.
  const timed = match(main, start, [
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
  if (timed) {
    const [picture, time, other, code] = timed as [number, number, number, number];
    return one(conditions.time * 2 === time ? other : picture, code, lateral >= 0);
  }
  // A picture and code by the variant's bits, past the last its fallback; one entry mirrored left of the centre.
  const byVariant = match(main, start, [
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
  if (byVariant) {
    const [mask, last, fallback, mirroredAt, d] = byVariant as [number, number, number, number, number];
    if (d >> 8) throw romDiffers(`The variants' table at 0x${start.toString(16)} is indexed by another register`);
    const index = (variant & mask) > (last & 0xff) ? fallback & 0xff : variant & mask;
    const entry = start + 42 + ((d << 24) >> 24) + 2 * index;
    return one(word(main, entry), word(main, entry + 2), index === (mirroredAt & 0xff) && lateral < 0);
  }
  // A picture by the variant's high bits less a word of the program, the next one left of the centre.
  const family = match(main, start, [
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
  if (family) {
    const [code, high, low, , tableHigh, tableLow] = family as [number, number, number, number, number, number];
    const step = (variant & 0xf0) - word(main, (high << 16) | low);
    if (!(step > 0)) throw romDiffers(`Variant 0x${variant.toString(16)} draws no picture of its family`);
    const index = (((step & 0xff) >> 2) | ((step << 6) & 0xc0)) + (lateral < 0 ? 2 : 0);
    return one(word(main, ((tableHigh << 16) | tableLow) + index), code);
  }
  // Pieces from a table, each in a slot of its own, behind a lap gate or none; the parent freed.
  const gate = lapGate(main, start, conditions.lap);
  const at = start + 2 * gate.words;
  const head = match(main, at, [0x1b7c, null, 0x000a, 0x41ed, 0x0040, 0x43fa, null, null]);
  if (head) {
    const [code, d, count] = head as [number, number, number];
    const loop = PIECE_LOOPS.find((l) => match(main, at + 16, l.words));
    if (loop) {
      if (!gate.drawn) return [];
      return records(main, branch16(at + 12, d), loopCount(count), loop.fields).map((r) => ({
        picture: r.picture,
        lateral: r.lateral,
        height: r.height,
        code: code & 0xff,
        mirrored: 'mirror' in r && (r.mirror! & 1) === 1,
        extents: { centre: r.centre, half: r.half },
      }));
    }
  }
  if (gate.words) {
    // A type drawn on one lap alone, the finish's, past the race's laps: its gate is all that is read.
    if (match(main, start + 8, [0x6600]) && !gate.drawn) return [];
    throw romDiffers(`The routine at 0x${start.toString(16)} is no form this reading knows`);
  }
  // Two pieces about the parent's lateral, from one table or, the variant's bit 6 set, another; their code the parent's.
  const pair = match(main, start, [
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
  if (pair) {
    const [, d, count, otherHigh, otherLow, code] = pair as [number, number, number, number, number, number];
    const table = variant & 0x40 ? (otherHigh << 16) | otherLow : branch16(start + 18, d);
    const fields = ['offset', 'height', 'picture', 'mirror', 'centre', 'half'] as const;
    return records(main, table, loopCount(count), fields).map((r) => ({
      picture: r.picture,
      lateral: lateral + r.offset,
      height: r.height,
      code: code & 0xff,
      mirrored: (r.mirror & 1) === 1,
      extents: { centre: r.centre, half: r.half },
    }));
  }
  // Pieces at the parent's lateral, each its height, picture and code.
  const stack = match(main, start, [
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
  if (stack) {
    const [d, count] = stack as [number, number];
    const fields = ['height', 'picture', 'code', 'centre', 'half'] as const;
    return records(main, branch16(start + 6, d), loopCount(count), fields).map((r) => ({
      picture: r.picture,
      lateral,
      height: r.height,
      code: r.code & 0xff,
      mirrored: false,
      extents: { centre: r.centre, half: r.half },
    }));
  }
  // A pole at the parent's lateral and a flag beside it, mirrored on odd laps; the flag's first frame (its step waves it).
  const flag = match(main, start, [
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
  if (flag) {
    const [pole, poleCode, , high, low, , code] = flag as [number, number, number, number, number, number, number];
    const table = (high << 16) | low;
    return [
      ...one(pole, poleCode),
      {
        picture: word(main, table),
        lateral: lateral + sword(main, table + 2),
        height: sword(main, table + 4),
        code: code & 0xff,
        mirrored: (conditions.lap & 1) === 1,
        extents: { centre: 0, half: 0 },
      },
    ];
  }
  throw romDiffers(`The routine at 0x${start.toString(16)} is no form this reading knows`);
}
