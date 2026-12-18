/**
 * BIG RUN's objects ([BIG RUN road data](../../../docs/big-run-road-data.md#its-objects), [research
 * notes](../../../docs/research/big-run.md#its-objects)): each stage's records beside its roads, each its picture's
 * descriptor, its road, lateral and height, and what its flags' bits 14 and 15 draw it by; a descriptor's sprite (its
 * tiles, their number across and down, its scales and its attribute); its sprite's priority against the road's rows;
 * and the sprites' palette as a stage loads it. Each table and rule found by the instruction that reads it.
 */
import { instruction, long, sword, word } from '../cpu/program-words.js';
import { contractUnmet, romDiffers } from '../shared/conversion-errors.js';
import { PENS, rgb555Of } from '../jaleco/palette.js';
import type { RoadNumber } from '../jaleco/road-tables.js';

/** A record of an object. */
export interface BigRunObject {
  readonly position: number;
  /** Its picture's descriptor, bytes into the descriptors' table. */
  readonly descriptor: number;
  /** Its word +6: by its flags, a distance's zoom, a kind or an unshrunk part of its lateral (`objectDrawing`). */
  readonly kind: number;
  /** Its road (its flags' bit 7: road 1), lateral from that road's centre (units) and height over it. */
  readonly road: RoadNumber;
  readonly lateral: number;
  readonly height: number;
  /** Its palette entry (its flags' bits 0 to 5, M 0xB284) and its flags. */
  readonly color: number;
  readonly flags: number;
  /**
   * Whether it is a picture between the two roads (its flags' bit 14 on road 2, M 0xB208 to 0xB250): drawn from its own
   * road's row (`faceFrom`, road 2) down to the other road's (`faceTo`, road 1), its zoom down half their rows'
   * difference (`faceZoom`); `faceFrom` and `faceTo` null where it is none.
   */
  readonly face: boolean;
  readonly faceFrom: RoadNumber | null;
  readonly faceTo: RoadNumber | null;
  /** Whether its lateral is from road 2's centre, its height over its own road (its flags' bit 14 on road 1, M 0xB0C6). */
  readonly acrossFromOtherRoad: boolean;
  /**
   * The share of its height (+A) drawn without the road's scale at its distance (its flags' bit 15, by bits 12 and 13,
   * M 0xB1B0 to 0xB1DC): 1/2 (00), none (11), 1/8 (01 or 10); none where bit 15 is clear.
   */
  readonly unshrunkHeight: number;
  /**
   * Whether its pen 0 is drawn as a shadow (its flags' bit 9, the sprite's color word's bit 12, M 0xB52A), else as its
   * palette entry's color 0. Bit 10 with it orders its drawing (M 0xB538); neither is a hit.
   */
  readonly shadow: boolean;
}

/** Its flags' bits: a picture between the roads or across from the other (14), drawn by its own rule (15, 12, 13). */
const FACE = 0x4000;
const OWN_RULE = 0x8000;
const RULE_BITS = 0x3000;
const SHADOW = 0x200;
/** Its flags' bits: its +6 a zoom it is drawn nearer than (6), a kind (11). */
const NEAR = 0x40;
const KIND = 0x800;

/**
 * The rows of the screen a picture between the roads spans at a distance where road 2's row lies `difference` rows
 * above road 1's (road 2's row word less road 1's, M 0xB21A: the word 0x4000 on in the rows' tables): its zoom down is
 * half the difference, at most 0x1FF, a negative difference read as more (unsigned, M 0xB220), so 0xFF at most; drawn
 * at its descriptor's tiles down at that zoom. Where its zoom is 0x80 or more and its rows would pass the screen's
 * bottom (row 0xF0 less its top), the program takes the rows past it, in whole tiles of 16, from its tiles down
 * (M 0xB236 to 0xB24C).
 */
export function faceZoom(difference: number): number {
  const d = difference >= 0 && difference < 0x1ff ? difference : 0x1ff;
  return d >> 1;
}

/**
 * Checks that the main program draws objects' bits 14 and 15 as `BigRunObject` reads them: road 2's rows' tables at
 * 0x883BE (centres) and 0x885BE (rows), road 1's at 0x8C3BE and 0x8C5BE, a road 1 object with bit 14 taking road 2's
 * centres (M 0xB096 to 0xB0CE); a road 2 object with bit 14 zoomed down by its rows' difference (M 0xB208 to 0xB250);
 * bit 15's unshrunk share of its height (M 0xB1A4 to 0xB1DC); bit 9 its sprite's shadow, the color word's bit 12
 * (M 0xB52A), and bit 10 with it its drawing order, the sprite listed by M 0x12CB6 instead (M 0xB538 to 0xB540), and
 * one 0x1800 positions or more ahead with bit 10 not drawn (M 0xAB16 to 0xAB22). Neither bit is a hit; the routine that
 * decides what the car meets is not read. The flags are the record's +C, loaded once (M 0xAB12, M 0xAB3E) and never
 * written after.
 */
function checkObjectRules(main: Uint8Array) {
  instruction(main, 0xb096, [0x0806, 0x0007, 0x6618], "an object's road (btst #7)");
  instruction(main, 0xb09e, [0x43f9, 0x0008, 0x83be, 0x45f9, 0x0008, 0x85be], "road 2's rows (lea $883be, $885be)");
  instruction(main, 0xb0b4, [0x43f9, 0x0008, 0xc3be, 0x45f9, 0x0008, 0xc5be], "road 1's rows (lea $8c3be, $8c5be)");
  instruction(
    main,
    0xb0c6,
    [0x0806, 0x000e, 0x6708, 0x4e71, 0x43f9, 0x0008, 0x83be],
    "bit 14 on road 1: road 2's centres",
  );
  instruction(main, 0xb196, [0x3412, 0x3a22], "an object's row (move.w (a2), -(a2))");
  instruction(
    main,
    0xb1a4,
    [0x3a28, 0x000a, 0xda79, 0x000f, 0x604a, 0x4243, 0x3006, 0x6a20, 0x4e71, 0x0240, 0x3000, 0x660a],
    "an object's height and bit 15 (move.w $a(a0), tst, andi.w #$3000)",
  );
  instruction(main, 0xb1be, [0xe245, 0x3605, 0x6010], 'bit 15, bits 12 and 13 00: half unshrunk (asr.w #1)');
  instruction(main, 0xb1c6, [0x0c40, 0x3000, 0x6708, 0x4e71, 0x3605, 0xe643, 0x9a43], '11: none, else an eighth');
  instruction(main, 0xb1d4, [0xcbc7, 0xda85, 0x4845, 0xd445, 0xd443], 'the shrunk and unshrunk parts (muls.w d7)');
  instruction(main, 0xb208, [0x0806, 0x000e, 0x6746, 0x4e71, 0x0806, 0x0007, 0x663e], 'bit 14 on road 2: a face');
  instruction(
    main,
    0xb218,
    [0x3002, 0x3412, 0x946a, 0x4000, 0x0c42, 0x01ff, 0x6506, 0x4e71, 0x343c, 0x01ff, 0x3a02, 0xe242],
    "the roads' rows' difference (sub.w $4000(a2), cmpi.w #$1ff, asr.w #1)",
  );
  instruction(main, 0xb230, [0x0c42, 0x0080, 0x6530], 'a face of 0x80 or more (cmpi.w #$80)');
  instruction(
    main,
    0xb238,
    [0x4440, 0x0640, 0x00f0, 0x6b26, 0x4e71, 0x9a40, 0x6b20, 0x4e71, 0x0245, 0x00f0, 0x9b6d, 0x0000],
    "its tiles past the screen's bottom (addi.w #$f0, andi.w #$f0, sub.w d5, (a5))",
  );
  instruction(main, 0xb266, [0x0241, 0xff00, 0x302c, 0x0002], "its zoom across (its descriptor's +2)");
  instruction(main, 0xb27e, [0xe15a, 0x3b42, 0x0002], 'its zooms, down in the high byte (rol.w #8)');
  instruction(main, 0xab12, [0x3628, 0x000c], 'its flags (move.w $c(a0), d3)');
  instruction(
    main,
    0xab16,
    [0x0c42, 0x1800, 0x650a, 0x4e71, 0x0803, 0x000a, 0x6600, 0x0b76],
    'bit 10: not drawn 0x1800 positions or more ahead (cmpi.w #$1800, d2; btst #10, d3)',
  );
  instruction(main, 0xab3e, [0x3c03], 'its flags kept (move.w d3, d6)');
  instruction(
    main,
    0xb52a,
    [0x0806, 0x0009, 0x671c, 0x4e71, 0x006d, 0x1000, 0x000e, 0x0806, 0x000a, 0x670e, 0x4e71, 0x4eb9, 0x0001, 0x2cb6],
    'bit 9: its shadow (ori.w #$1000, $e(a5)); bit 10 with it: its drawing order (jsr $12cb6)',
  );
}

/**
 * The zooms an object's sprite is drawn at, across and down (each a byte, 128 a descriptor's scale), from the objects'
 * zoom at its distance `zoom` (the word at 0x11DE00, its across in its high byte and its down in its low, M 0xAB2E), by
 * its flags (M 0xAB9A to 0xAC2E): bits 12 and 13 00 halve both (`asr.w #1`, `andi.w #$7f7f`), and with bit 15 add 0x80
 * to each half, half of it unshrunk; with bit 15, 01 takes both from the table at 0x110F00 by its down, 10 its down
 * from the table at 0x111100 by it, 11 its across 0xF8, unshrunk; else it is the objects' zoom. A descriptor's scales
 * multiply them (M 0xB254 to 0xB280), and an object's box is met at them (M 0x4852, M 0x489C).
 */
export function objectZoom(main: Uint8Array, o: BigRunObject, zoom: number): { across: number; down: number } {
  // A piece seen near and a kind of +6 0x24 or more go on to these rules (M 0xAB54, M 0xAB66); a picture seen far takes
  // the table at 0x965A's zoom (`objectDrawing`) and is not drawn by them.
  if ((o.flags & (NEAR | KIND)) === KIND && o.kind < 0x24)
    throw contractUnmet(`An object of flags 0x${o.flags.toString(16)} and +6 0x${o.kind.toString(16)} is seen far`);
  instruction(main, 0xab54, [0x6044], 'a piece seen near: these rules (bra.b $ab9a)');
  instruction(main, 0xab66, [0x6432], 'a kind of 0x24 or more: these rules (bcc.b $ab9a)');
  const flags = o.flags;
  instruction(main, 0xab9a, [0x0243, 0x3000, 0x6630, 0x4e71, 0x4a46, 0x6a18], 'bits 12 and 13, bit 15 (tst.w d6)');
  instruction(main, 0xaba8, [0x362d, 0x0002, 0xe243, 0x0243, 0x7f7f, 0x0643, 0x8080], '00 and bit 15: half + 0x80');
  instruction(main, 0xabbe, [0x362d, 0x0002, 0xe243, 0x0243, 0x7f7f, 0x3b43, 0x0002], '00: half (andi.w #$7f7f)');
  instruction(main, 0xabd0, [0x4a46, 0x6a5e, 0x4e71, 0x0c43, 0x1000, 0x661c], 'else none without bit 15; 01');
  const [h1, l1] = instruction(main, 0xabde, [0x43f9, null, null, 0x362d, 0x0002, 0x0243, 0x00ff], '01 (lea)');
  instruction(main, 0xabee, [0x3b71, 0x3000, 0x0002], "01: the table's word");
  instruction(main, 0xabf8, [0x0c43, 0x2000, 0x6624], '10');
  const [h2, l2] = instruction(main, 0xac00, [0x43f9, null, null, 0x362d, 0x0002, 0x3a03, 0x0245, 0xff00], '10 (lea)');
  instruction(main, 0xac16, [0xda71, 0x3000], "10: its across and the table's word");
  instruction(main, 0xac22, [0x3a2d, 0x0002, 0x0245, 0x00ff, 0x0645, 0xf800], '11: its across 0xF8');
  const rule = flags & RULE_BITS;
  const unshrunk = (flags & OWN_RULE) !== 0;
  const down = zoom & 0xff;
  const drawn =
    rule === 0
      ? ((zoom >> 1) & 0x7f7f) + (unshrunk ? 0x8080 : 0)
      : !unshrunk
        ? zoom
        : rule === 0x1000
          ? word(main, h1 * 0x10000 + l1 + 2 * down)
          : rule === 0x2000
            ? ((zoom & 0xff00) + word(main, h2 * 0x10000 + l2 + 2 * down)) & 0xffff
            : (down + 0xf800) & 0xffff;
  return { across: drawn >> 8, down: drawn & 0xff };
}

const RECORD_BYTES = 16;
const ROAD_1 = 0x80;
const COLOR = 0x3f;

/**
 * How far ahead of the car its objects are drawn, positions (M 0x9ED6: `addi.l #$24b8, d1`, the car's position plus
 * it, before which M 0x9ECA draws each record not behind the car).
 */
export function drawnAhead(main: Uint8Array): number {
  const [high, low] = instruction(main, 0x9ed6, [0x0681, null, null], "the objects' distance ahead (addi.l)");
  return high * 0x10000 + low;
}

/**
 * Stage `stage`'s objects (M 0x9874: its table of a pointer a stage), 16 bytes each in the order of their positions to
 * one at 0xFFFFFFFF or before the one before: position (+0), descriptor (+4), kind (+6), lateral (+8), height (+A),
 * flags (+C), each on road 1 where its flags' bit 7 is set (M 0xB096), on road 2 else, its palette entry its flags'
 * bits 0 to 5.
 */
export function bigRunObjects(main: Uint8Array, stage: number): readonly BigRunObject[] {
  const [disp] = instruction(main, 0x9874, [0x41fa, null], "the stages' objects (lea pc)");
  const table = 0x9876 + ((disp << 16) >> 16);
  checkObjectRules(main);
  const out: BigRunObject[] = [];
  for (let at = long(main, table + 4 * stage); ; at += RECORD_BYTES) {
    const position = long(main, at);
    if (position === 0xffffffff || (out.length && position < out.at(-1)!.position)) break;
    const flags = word(main, at + 0xc);
    const road: RoadNumber = flags & ROAD_1 ? 1 : 2;
    const face = (flags & FACE) !== 0 && road === 2;
    const rule = flags & RULE_BITS;
    out.push({
      position,
      descriptor: word(main, at + 4),
      kind: word(main, at + 6),
      road,
      lateral: sword(main, at + 8),
      height: sword(main, at + 0xa),
      color: flags & COLOR,
      flags,
      face,
      faceFrom: face ? 2 : null,
      faceTo: face ? 1 : null,
      acrossFromOtherRoad: (flags & FACE) !== 0 && road === 1,
      unshrunkHeight: !(flags & OWN_RULE) ? 0 : rule === 0 ? 1 / 2 : rule === RULE_BITS ? 0 : 1 / 8,
      shadow: (flags & SHADOW) !== 0,
    });
  }
  return out;
}

/**
 * How the program draws an object (`objectDrawing`), by its flags' bits 6 and 11 and its +6:
 * - `plain`: its descriptor's picture where its record puts it (M 0xB076), as a record of +6 0;
 * - `near`: bit 6, +6 a zoom: drawn as `plain` only where its distance's zoom is more (M 0xAB40 to 0xAB50), a piece
 *   seen near;
 * - `far`: bit 11 and +6 below 0x24: drawn as `plain` only where its distance's zoom is the table at 0x965A's +6th
 *   word's or less, at that table's scale (M 0xAB60 to 0xAB96): one picture seen far in place of the pieces near at its
 *   place;
 * - `picks`: bit 11 and +6 0x24 to 0x3B: the picture its kind's routine picks by the clock (`$f6012`), its record's
 *   descriptor the first (M 0xAC70 to 0xACCC, 0xB024 to 0xB072);
 * - `breaks`: bit 11 and +6 0x4C to 0x77 but 0x5C and 0x60: its kind's picture, its record's descriptor, until the car
 *   meets it (the object met, `$f0a60`, M 0x983A to 0x9844), then its frames and pieces thrown (M 0xAE3A to 0xAEE6);
 * - `moves`: bit 11 and +6 0x3C to 0x4B (M 0xAFCA to 0xB020), 0x5C or 0x60 (M 0xAD4C to 0xAE36): moved by the
 *   program from its distance's 0x1F40, 0x2328 or 0x1B58 on, its lateral an index into the routine's tables.
 * Bit 11 and +6 0x78 or more draws as `plain`, its distance taken 0x50 further for its order (M 0xAD2E to 0xAD3C);
 * without bit 11 +6 is no kind, and with bit 15 the part of its lateral not shrunk by its distance (`plain`, M 0xB0F2 to
 * 0xB10A: the screen's x its lateral less +6 times the road's pixels a unit, then +6, so +6 is drawn the same at every
 * distance and the whole lateral where the car meets it, where a unit is a pixel).
 */
export type ObjectDrawing = 'plain' | 'near' | 'far' | 'picks' | 'breaks' | 'moves';

/** Each object's `ObjectDrawing`, the branches read from their instructions. */
export function objectDrawing(main: Uint8Array): (o: BigRunObject) => ObjectDrawing {
  instruction(main, 0xab40, [0x0803, 0x0006, 0x6712, 0x4e71, 0x3a28, 0x0006, 0xba6d, 0x0002, 0x6400], 'bit 6: near');
  instruction(
    main,
    0xab58,
    [0x0803, 0x000b, 0x673c, 0x4e71, 0x0c68, 0x0024, 0x0006, 0x6432, 0x4e71, 0x43fa],
    'bit 11, +6 below 0x24: far (cmpi.w #$24)',
  );
  instruction(main, 0xab72, [0x3a29, 0x0002, 0xba6d, 0x0002, 0x6500], "far within the table's zoom (bcs)");
  instruction(main, 0xac4e, [0x0806, 0x000b, 0x6700, null, 0x0806, 0x0006, 0x6600], 'bit 11 without bit 6: a kind');
  instruction(main, 0xac64, [0x3028, 0x0006, 0x0c40, 0x0024, 0x6500], 'below 0x24: plain');
  instruction(main, 0xad26, [0x0c40, 0x004c, 0x6500, null, 0x0c40, 0x0078, 0x650c], '0x4C, 0x78 (cmpi.w)');
  instruction(main, 0xad36, [0x066e, 0x0050, 0x000a, 0x6000], '0x78 on: plain, 0x50 further (addi.w #$50)');
  instruction(main, 0xafca, [0x0440, 0x003c, 0x6b54], '0x3C on: moves (subi.w #$3c, bmi)');
  instruction(main, 0xaff2, [0x0c6e, 0x1f40, 0x000a], 'from 0x1F40');
  instruction(main, 0xad4c, [0x0c40, 0x0010, 0x6600], '0x5C: moves');
  instruction(main, 0xad6e, [0x0c6e, 0x2328, 0x000a], 'from 0x2328');
  instruction(main, 0xade2, [0x0c40, 0x0014, 0x6652], '0x60: moves');
  instruction(main, 0xae02, [0x0c6e, 0x1b58, 0x000a], 'from 0x1B58');
  instruction(main, 0xae3a, [0x2410, 0xb4b9, 0x000f, 0x0a60, 0x6600], 'the others: until met (cmp.l $f0a60)');
  instruction(main, 0x9844, [0x23c0, 0x000f, 0x0a60], 'the object met (move.l d0, $f0a60)');
  instruction(main, 0xb0f6, [0x4a46, 0x6a5a, 0x4e71, 0x3628, 0x0006, 0x9a43, 0xcbc7], 'bit 15: +6 not shrunk');
  return (o) => {
    if (o.flags & NEAR) return 'near';
    if (!(o.flags & KIND)) return 'plain';
    const k = o.kind;
    if (k < 0x24) return 'far';
    if (k < 0x3c) return 'picks';
    if (k < 0x4c) return 'moves';
    if (k < 0x78) return k === 0x5c || k === 0x60 ? 'moves' : 'breaks';
    return 'plain';
  };
}

/**
 * What an object's priority waits on as the car drives, the words the program reads then (M 0xB284 to 0xB51E), whose
 * meanings are not read:
 * - `roadWordBelow`: its road's word at 0x88040 (road 2) or 0x8C040 (road 1) is not 0 and less than its distance;
 * - `roadWord2Clear`, `roadWordCSet`: that road's word 2 on is 0; its word 0xC on is not;
 * - `road2RowNegative`: road 2's row word at 0x887BE is negative;
 * - `objectWord16Set`: its object's word `$16(a6)` is not 0;
 * - `faceAtMost`: its zoom's high byte, down, is 0xFF (a face whose roads' difference is 0x1FE or more, `faceZoom`);
 * - `word416Is25`: the main's word `$f0416` is 0x25;
 * - `carOnRoad1`: the car's road `$f047e` is not 0 (road 1);
 * - `carRightOf`, `carLeftOf`: the car's lateral `$f0488` is more than 0xC0, or less than −0xC0.
 */
export type PriorityTest =
  | 'roadWordBelow'
  | 'roadWord2Clear'
  | 'roadWordCSet'
  | 'road2RowNegative'
  | 'objectWord16Set'
  | 'faceAtMost'
  | 'word416Is25'
  | 'carOnRoad1'
  | 'carRightOf'
  | 'carLeftOf';

/** A sprite's priority (its +E word's 0x100 to 0x500, 1 to 5 of its bits 8 to 10): one, or the two a test leaves it. */
export type ObjectPriority =
  number | { readonly test: PriorityTest; readonly yes: ObjectPriority; readonly no: ObjectPriority };

/** Undecided: the rule asked a test its answers do not hold yet. */
const UNDECIDED = Symbol('undecided');

/**
 * The priority a rule gives, `ask` each test it reads: a test it reads is asked of each answer in turn, its two results
 * one where they agree.
 */
function decided(rule: (ask: (test: PriorityTest) => boolean) => number): ObjectPriority {
  const go = (answers: ReadonlyMap<PriorityTest, boolean>): ObjectPriority => {
    let open: PriorityTest | null = null;
    try {
      return rule((test) => {
        const answer = answers.get(test);
        if (answer !== undefined) return answer;
        open = test;
        throw UNDECIDED;
      });
    } catch (e) {
      if (e !== UNDECIDED || open === null) throw e;
      const test: PriorityTest = open;
      const yes = go(new Map([...answers, [test, true]]));
      const no = go(new Map([...answers, [test, false]]));
      return JSON.stringify(yes) === JSON.stringify(no) ? yes : { test, yes, no };
    }
  };
  return go(new Map());
}

/** The stage (`$f012a`) compared at `at`: `cmpi.w #stage, $f012a.l`. */
const stageIs = (main: Uint8Array, at: number, stage: number) =>
  instruction(main, at, [0x0c79, stage, 0x000f, 0x012a], `the stage ${stage} (cmpi.w $f012a)`);
/** The position the car's (`$f2a26`) is compared with at `at`: `cmpi.l #p, $f2a26.l`. */
function positionAt(main: Uint8Array, at: number) {
  const [high, low] = instruction(main, at, [0x0cb9, null, null, 0x000f, 0x2a26], 'a position (cmpi.l $f2a26)');
  return high * 0x10000 + low;
}
const windowAt = (main: Uint8Array, from: number, to: number) =>
  [positionAt(main, from), positionAt(main, to)] as const;

/**
 * Each object's sprite's priority (M 0xB284 to 0xB51E) by its record, its stage and the car's position `at`
 * (`$f2a26`), and where it rests on words the program reads as the car drives (`PriorityTest`), on them. With its
 * flags' bit 14: on road 2 (a face) 0x400 at its most zoom down, else 0x200 where `$f0416` is 0x25 and 0x300 where not;
 * on road 1, 0x200, 0x100 where it stands on the side of the road opposite the car's (its lateral's sign against the
 * car's beyond ±0xC0), raised before 0x24DD8. Without: 0x100 or 0x200 by its road's words, its road, its lateral's
 * sign and the stage's windows, raised where they say. Raised: by 0x200, but not in stage 0 before 0x186A0; in stage
 * 2, 0x500 where the car is within 0x20B00 to 0x21900 and its record at 0x22500 or on. The windows' positions are read
 * from their instructions.
 */
export function objectPriority(main: Uint8Array): (o: BigRunObject, stage: number, at: number) => ObjectPriority {
  instruction(main, 0xb284, [0x3006, 0x0240, 0x003f, 0x3b40, 0x000e, 0x0806, 0x000e, 0x6600], 'its color, bit 14');
  instruction(main, 0xb296, [0x3413, 0x6700, null, 0xb46e, 0x000a, 0x6400], "its road's word below its distance");
  instruction(main, 0xb2a4, [0x3a3c, 0x0200, 0x4a6b, 0x0002, 0x6700], "0x200, its road's word 2 on");
  instruction(main, 0xb2b0, [0x4a79, 0x0008, 0x87be, 0x6b00], "road 2's row word (tst.w $887be)");
  instruction(main, 0xb2ba, [0x4a6b, 0x000c, 0x6600], "its road's word 0xC on");
  instruction(main, 0xb2c2, [0x0806, 0x0007, 0x6600], 'its road (btst #7)');
  instruction(main, 0xb2ca, [0x4a68, 0x0008, 0x6b3e], "its lateral's sign (tst.w 8(a0))");
  instruction(main, 0xb33a, [0x0806, 0x0007, 0x6628, 0x4e71, 0x3a3c, 0x0400, 0x0c6d, 0xff00, 0x0002], 'a face, 0x400');
  instruction(main, 0xb350, [0x3a3c, 0x0300, 0x0c79, 0x0025, 0x000f, 0x0416], '0x300, 0x200 where $f0416 is 0x25');
  instruction(main, 0xb37a, [0x0c79, 0x00c0, 0x000f, 0x0488], "the car's lateral right (cmpi.w #$c0)");
  instruction(main, 0xb396, [0x0c79, 0xff40, 0x000f, 0x0488], "the car's lateral left (cmpi.w #$ff40)");
  instruction(main, 0xb3b2, [0x3a3c, 0x0100, 0x4a6e, 0x0016], "0x100, its object's word $16");
  instruction(main, 0xb3ca, [0x4a79, 0x000f, 0x047e], "the car's road (tst.w $f047e)");
  instruction(main, 0xb468, [0x4a79, 0x0008, 0x87be], "road 2's row word (tst.w $887be)");
  instruction(main, 0xb4e4, [0x0645, 0x0200], 'raised (addi.w #$200)');
  const [rh, rl] = instruction(main, 0xb510, [0x0c90, null, null, 0x6506, 0x4e71, 0x3a3c, 0x0500], '0x500, its record');
  instruction(main, 0xb51e, [0xdb6d, 0x000e], 'its priority (add.w d5, $e(a5))');
  for (const [at, stage] of [
    [0xb2d2, 1],
    [0xb2fe, 2],
    [0xb30e, 1],
    [0xb3be, 1],
    [0xb458, 2],
    [0xb472, 1],
    [0xb4e8, 2],
  ] as const)
    stageIs(main, at, stage);
  const first = positionAt(main, 0xb4d6);
  const across = positionAt(main, 0xb36c);
  const last = windowAt(main, 0xb4f4, 0xb502);
  const lastRecord = rh * 0x10000 + rl;
  const w1Ahead = windowAt(main, 0xb2de, 0xb2ec);
  const w1Left = windowAt(main, 0xb31a, 0xb328);
  const w1Road1 = windowAt(main, 0xb3d4, 0xb3e2);
  const w1Near = windowAt(main, 0xb3fc, 0xb40a);
  const w0Road1 = windowAt(main, 0xb430, 0xb43e);
  const w0Row = windowAt(main, 0xb488, 0xb496);
  const w1Row = windowAt(main, 0xb4a8, 0xb4b6);
  return (o, stage, at) => {
    const within = (w: readonly [number, number]) => at >= w[0] && at < w[1];
    const road1 = o.road === 1;
    const right = o.lateral >= 0;
    // Stage 2's last window (M 0xB4F4).
    const lastOf = (d: number) => (stage === 2 && within(last) && o.position >= lastRecord ? 0x500 : d);
    // Raised (M 0xB4CC).
    const raise = (d: number) => (stage === 0 && at < first ? d : stage === 2 ? lastOf(d + 0x200) : d + 0x200);
    const road1Raised = () => (road1 ? raise(0x100) : 0x100);
    return decided((ask) => {
      if (o.flags & FACE) {
        if (!road1) return ask('faceAtMost') ? 0x400 : ask('word416Is25') ? 0x200 : 0x300;
        if (at < across) return raise(0x200);
        if (ask('carRightOf')) return right ? 0x200 : 0x100;
        if (ask('carLeftOf')) return right ? 0x100 : 0x200;
        return 0x200;
      }
      // Its road's word not before it (M 0xB3B2).
      const near = () => {
        if (!ask('objectWord16Set')) {
          if (stage === 1) {
            if (ask('carOnRoad1')) return 0x100;
            if (at >= w1Road1[0]) return at < w1Road1[1] ? road1Raised() : 0x100;
            return within(w1Near) ? raise(0x100) : 0x100;
          }
          if (stage === 0) return ask('carOnRoad1') ? 0x100 : within(w0Road1) ? road1Raised() : 0x100;
          return stage === 2 ? lastOf(0x100) : 0x100;
        }
        if (!ask('road2RowNegative')) return road1Raised();
        if (stage === 1) return within(w1Row) ? road1Raised() : 0x100;
        if (stage === 0) return within(w0Row) ? road1Raised() : 0x100;
        return 0x100;
      };
      if (!ask('roadWordBelow')) return near();
      if (ask('roadWord2Clear')) return raise(0x200);
      if (ask('road2RowNegative')) return near();
      if (ask('roadWordCSet') || road1) return raise(0x200);
      if (!right) return stage !== 1 || !within(w1Left) ? raise(0x200) : 0x200;
      if (stage === 1) return within(w1Ahead) ? raise(0x200) : 0x200;
      return stage === 2 ? lastOf(0x200) : 0x200;
    });
  };
}

/**
 * A picture's descriptor: its sprite's tiles from `tile`, `across` × `down`, its scales across and down (128 its own
 * size), its attribute.
 */
export interface BigRunDescriptor {
  readonly tile: number;
  readonly across: number;
  readonly down: number;
  readonly xScale: number;
  readonly yScale: number;
  readonly attribute: number;
}

/**
 * The descriptor at `offset` bytes into the descriptors' table (M 0xB07A: lea), 12 bytes: its scales down and across
 * (the high bytes of +0 and +2: the program's zooms' word is the sprite's, down in its high byte (MAME's description),
 * its +0's product swapped into it, M 0xB254 to 0xB280), its size (+4: tiles across less 1 in bits 0 to 3, down in
 * bits 4 to 7), its first tile (+6) and its attribute (+0xA).
 */
export function bigRunDescriptor(main: Uint8Array, offset: number): BigRunDescriptor {
  const [high, low] = instruction(main, 0xb07a, [0x43f9, null, null], "the descriptors' table (lea)");
  const at = high * 0x10000 + low + offset;
  const size = word(main, at + 4);
  return {
    tile: word(main, at + 6),
    across: (size & 15) + 1,
    down: ((size >> 4) & 15) + 1,
    xScale: word(main, at + 2) >> 8,
    yScale: word(main, at) >> 8,
    attribute: word(main, at + 0xa),
  };
}

/** The sprites' palette entries, each 16 pens. */
const ENTRIES = 64;
/** The entry a stage's list loads from (M 0xB88E: 0x9EB20, entry 25 of the sprites' palette at 0x9E800). */
const STAGE_FIRST = 25;

/**
 * The sprites' palette in stage `stage`, RGB555, as the main program loads it: its first 24 entries from its table at
 * M 0x179C, then its stage's list from entry 25 on (M 0xB884: a count less 1, then an entry's words' offset, signed, into the
 * table at M 0xB894 for each), the others none (null).
 */
export function spritePalette(main: Uint8Array, stage: number): readonly (readonly number[] | null)[] {
  const [bh, bl] = instruction(main, 0x179c, [0x41f9, null, null, 0x43f9, 0x0009, 0xe800, 0x303c, null], 'boot (lea)');
  const boot = bh * 0x10000 + bl;
  const bootEntries = (word(main, 0x17aa) + 1) / (PENS / 2);
  const [disp] = instruction(main, 0xb884, [0x41fa, null], "the stages' sprite colors (lea pc)");
  const lists = 0xb886 + ((disp << 16) >> 16);
  const [th, tl] = instruction(main, 0xb894, [0x45f9, null, null], "the sprite colors' table (lea)");
  const source = th * 0x10000 + tl;
  const out: (readonly number[] | null)[] = Array.from({ length: ENTRIES }, () => null);
  const entry = (at: number) => Array.from({ length: PENS }, (_, p) => rgb555Of(word(main, at + 2 * p)));
  for (let e = 0; e < bootEntries; e++) out[e] = entry(boot + 2 * PENS * e);
  const list = long(main, lists + 4 * stage);
  const count = word(main, list) + 1;
  for (let k = 0; k < count; k++) {
    const e = STAGE_FIRST + k;
    if (e >= ENTRIES) throw romDiffers(`Stage ${stage}'s sprite colors pass the palette`);
    out[e] = entry(source + sword(main, list + 2 + 2 * k));
  }
  return out;
}

/**
 * The own car's straight picture's width, units across (K, 2026-11-09: its scale across): its frame 0 (the frames' table
 * at M 0x122C4, a pointer a frame; a frame's size at +4 and first tile at +6) drawn at the zoom its distance gives (M
 * 0x12200: the table at 0x13B000, a word a position, its low byte the zoom), its colored columns' pixels at that zoom
 * over the road's pixels a unit at that distance, 600 ÷ (d + 600): the same at every distance.
 */
export function ownCarUnits(main: Uint8Array, pen: (tile: number, x: number, y: number) => number) {
  const [zh, zl] = instruction(main, 0x12200, [0x43f9, null, null], "the car's zoom (lea)");
  const [disp] = instruction(main, 0x122c4, [0x43fa, null], "the car's frames (lea pc)");
  const frame = long(main, 0x122c6 + ((disp << 16) >> 16));
  const size = word(main, frame + 4);
  const tile = word(main, frame + 6);
  const [across, down] = [(size & 15) + 1, ((size >> 4) & 15) + 1];
  let [from, to] = [Infinity, -Infinity];
  for (let ty = 0; ty < down; ty++)
    for (let tx = 0; tx < across; tx++)
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < 16; x++) {
          const p = pen(tile + ty * across + tx, x, y);
          if (p !== 15 && p !== 0) [from, to] = [Math.min(from, tx * 16 + x), Math.max(to, tx * 16 + x + 1)];
        }
  const zoom = main[zh * 0x10000 + zl + 2 * EYE + 1]!;
  return ((to - from) * zoom) / 128 / (EYE / (EYE + EYE));
}

/** Its eye's distance behind the plane a unit is a pixel at, positions, at which the zooms are taken. */
const EYE = 600;

/** What a state the car is put in on meeting an object does to it: stops it, slows it, or shakes it at its speed. */
export type HitEffect = 'stop' | 'slow' | 'shake';

/**
 * What meeting an object of a descriptor does (M 0x420A to 0x42BE), and the box it is met in (M 0x4776 to 0x493C).
 * - `states`: its six states (`$f0416`), the words at 0x60000 + its word in the table at 0x109900 (its descriptor ÷ 6,
 *   bytes): met at speed 200 or more (`$f3056`), then below, each by the car's right part only, by another, by its left
 *   part only; a 0 state leaves the car as it is. None where its word is 0. The descriptor 0xFA8 (0x29C) is not met while
 *   the car is on road 2 (`$f047e` 0).
 * - `across`: its box across, picture pixels at its own scale (each times its zoom across ÷ 128, M 0x48BA to 0x4910): its
 *   left edge's offset from its picture's (from its right edge's, mirrored) and its width; met where a part of the car's
 *   three (M 0x493E: screen columns 101, 117 and 141, each reaching 14, 26 and 14 to its left) lies within it.
 * - `down`: its box down, picture pixels (times its zoom down, M 0x4852 to 0x4898): its top's offset from its picture's
 *   and its height; met where the car's point, its picture's top row 12 screen pixels down, lies above its bottom and
 *   less than 0x24 screen pixels above its top.
 * Each object 0xA0 positions or fewer ahead is met (M 0x4824 to 0x483A), an object whose sprite's priority is 0x300 none
 * while the car is on road 2 (M 0x47DE to 0x47F4), the object met last none again (M 0x47F8 to 0x480A).
 */
export interface BigRunHit {
  readonly states: readonly number[];
  readonly across: readonly [number, number];
  readonly down: readonly [number, number];
}

/** The descriptor not met while the car is on road 2 (M 0x4252), bytes into the descriptors' table. */
export const NOT_MET_ON_ROAD_2 = 0x29c * 6;
/** The priority (its +E word's bits 8 to 11) of a sprite not met while the car is on road 2 (M 0x47E6). */
export const NOT_MET_PRIORITY_ON_ROAD_2 = 0x300;

/** Each descriptor's hit (`BigRunHit`), null where it has no states. */
export function bigRunHits(main: Uint8Array): (descriptor: number) => BigRunHit | null {
  instruction(main, 0x420a, [0x3039, 0x000f, 0x045e, 0x0800, 0x000b], 'none while $f045e bit 11 (btst #11)');
  instruction(main, 0x4252, [0x0c40, 0x029c, 0x660e, 0x4e71, 0x4a79, 0x000f, 0x047e], '0x29C on road 2: none');
  instruction(main, 0x4268, [0x41f9, 0x0010, 0x9900, 0x3030, 0x0000, 0x6604], "the descriptors' states (lea)");
  instruction(main, 0x4278, [0x3239, 0x000f, 0x3056, 0x4242, 0x0c41, 0x00c8], 'fast at 200 (cmpi.w #$c8)');
  instruction(main, 0x4288, [0x343c, 0x0006, 0x41f9, 0x0006, 0x0000], 'slow 6 bytes on, the states (lea $60000)');
  instruction(main, 0x429e, [0x0c41, 0x0001, 0x6608, 0x4e71, 0x5840], "the car's right part only: +4");
  instruction(main, 0x42ac, [0x0c41, 0x0004, 0x6704, 0x4e71, 0x5440], 'its left part only: +0, another +2');
  instruction(main, 0x42be, [0x33c0, 0x000f, 0x0416], 'its state (move.w d0, $f0416)');
  instruction(main, 0x47d6, [0x45f9, 0x0010, 0xdd00, 0x4282, 0x3428, 0x000e], "the descriptors' boxes (lea)");
  instruction(main, 0x47e2, [0x0242, 0x0f00, 0x0c42, 0x0300], 'priority 0x300 (andi.w #$f00, cmpi.w #$300)');
  instruction(main, 0x47ee, [0x3439, 0x000f, 0x047e, 0x6700], 'none on road 2 (beq)');
  instruction(main, 0x4820, [0xe54a, 0xd4c2], 'a box 4 words (lsl.w #2, adda.w)');
  instruction(main, 0x4824, [0x3239, 0x000f, 0x2a0a, 0x0641, 0x00a0], '0xA0 positions ahead');
  instruction(main, 0x483e, [0x3629, 0x0006, 0x3828, 0x0006, 0x0243, 0x01ff, 0x0643, 0x000c], "the car's point");
  instruction(main, 0x485a, [0x342a, 0x0004, 0xc4c7], 'its top (move.w 4(a2), mulu.w d7)');
  instruction(main, 0x4880, [0x0c43, 0x0024], '0x24 above its top (cmpi.w #$24)');
  instruction(main, 0x488c, [0x382a, 0x0006, 0xc8c7], 'its height (move.w 6(a2), mulu.w d7)');
  instruction(main, 0x48ba, [0x3628, 0x0000, 0x0243, 0x000f, 0x5243, 0xe94b, 0x9652, 0x966a, 0x0002], 'mirrored');
  instruction(main, 0x48d6, [0x3212, 0xc2c7, 0xee49], 'its left edge (move.w (a2), mulu.w d7)');
  instruction(main, 0x4908, [0x382a, 0x0002, 0xc8c7], 'its width (move.w 2(a2), mulu.w d7)');
  return (descriptor) => {
    const index = descriptor / 6;
    const at = word(main, 0x109900 + index);
    if (at === 0) return null;
    const box = 0x10dd00 + index * 4;
    return {
      states: Array.from({ length: 6 }, (_, k) => word(main, 0x60000 + at + 2 * k)),
      across: [word(main, box), word(main, box + 2)],
      down: [word(main, box + 4), word(main, box + 6)],
    };
  };
}

/**
 * Each state's effect, by its routine (the table at M 0x4CAC, a long a state from 1): a stop where it clears the car's
 * speed (`$f3056`), or hands it to one that does; a slow where it closes its throttle (`$f04d0` set, its target speed
 * then 0, M 0x26BC) and leaves it slowing; a shake where it does neither. Null where it has no routine.
 */
export function hitEffects(main: Uint8Array): (state: number) => HitEffect | null {
  instruction(main, 0x4ca0, [0x41fa, 0x000a, 0x4e71, 0x2070, 0x0000, 0x4ed0], "the states' routines (lea pc)");
  instruction(main, 0x26bc, [0x3039, 0x000f, 0x04d0, 0x660a], 'its throttle closed ($f04d0)');
  instruction(main, 0x26ce, [0x426e, 0x001a], 'no target speed (clr.w $1a(a6))');
  const SPEED = [0x000f, 0x3056];
  const CLEARS_L = [0x42b9, ...SPEED];
  const CLEARS_W = [0x4279, ...SPEED];
  const closes = (n: number) => [0x33fc, n, 0x000f, 0x04d0];
  // Each routine's effect, by the instruction that gives it: a state's own where the routine asks it.
  const routines = new Map<number, (state: number) => HitEffect>([
    [0x4d54, () => (instruction(main, 0x4d78, CLEARS_L, 'speed cleared'), 'stop')],
    [0x4f22, () => (instruction(main, 0x4f7a, CLEARS_L, 'speed cleared'), 'stop')],
    [0x4ffc, () => (instruction(main, 0x5058, CLEARS_W, 'speed cleared'), 'stop')],
    [
      0x51da,
      (state) => {
        instruction(main, 0x51f8, closes(1), 'throttle closed');
        instruction(main, 0x5230, [0x0c79, 0x0004, 0x000f, 0x0416], 'state 4: cleared');
        instruction(main, 0x523c, [0x0c79, 0x0005, 0x000f, 0x0416], 'state 5: cleared');
        instruction(main, 0x5268, CLEARS_W, 'speed cleared');
        return state === 4 || state === 5 ? 'stop' : 'slow';
      },
    ],
    // State 6, the car's crash: entered where its speed is cleared (M 0x535A to 0x5362), its speed then held.
    [0x538e, () => (instruction(main, 0x535a, [0x33fc, 0x0006, 0x000f, 0x0416, ...CLEARS_L], 'state 6'), 'stop')],
    [0x5444, () => (instruction(main, 0x548a, closes(2), 'throttle closed'), 'slow')],
    [0x55a2, () => (instruction(main, 0x5602, [0x33fc, 0x0003, 0x000f, 0x0416], 'state 3'), 'stop')],
    [0x57ce, () => (instruction(main, 0x57ec, closes(1), 'throttle closed'), 'slow')],
    [0x5968, () => (instruction(main, 0x5984, CLEARS_L, 'speed cleared'), 'stop')],
    [0x59ea, () => (instruction(main, 0x5a12, closes(1), 'throttle closed'), 'slow')],
    [0x5b90, () => (instruction(main, 0x5bcc, CLEARS_W, 'speed cleared'), 'stop')],
  ]);
  const SHAKES = new Set([0x5618, 0x56e4, 0x582a, 0x58c2, 0x5adc]);
  return (state) => {
    const routine = long(main, 0x4cac + 4 * (state - 1));
    if (routine === 0) return null;
    const effect = routines.get(routine);
    if (effect) return effect(state);
    if (SHAKES.has(routine)) return 'shake';
    throw romDiffers(`state ${state}'s routine 0x${routine.toString(16)} is not read`);
  };
}

/**
 * The own car's point (`BigRunHit.down`) over the road, units up, and the reach above a box's top it meets it within:
 * its frame 0's lowest colored row less 12 screen pixels, and 0x24 screen pixels, a screen pixel at its zoom (as
 * `ownCarUnits`).
 */
export function ownCarPoint(main: Uint8Array, pen: (tile: number, x: number, y: number) => number) {
  const [zh, zl] = instruction(main, 0x12200, [0x43f9, null, null], "the car's zoom (lea)");
  const [disp] = instruction(main, 0x122c4, [0x43fa, null], "the car's frames (lea pc)");
  const frame = long(main, 0x122c6 + ((disp << 16) >> 16));
  const size = word(main, frame + 4);
  const tile = word(main, frame + 6);
  const [across, down] = [(size & 15) + 1, ((size >> 4) & 15) + 1];
  let bottom = 0;
  for (let ty = 0; ty < down; ty++)
    for (let tx = 0; tx < across; tx++)
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < 16; x++) {
          const p = pen(tile + ty * across + tx, x, y);
          if (p !== 15 && p !== 0) bottom = Math.max(bottom, ty * 16 + y + 1);
        }
  const zoom = main[zh * 0x10000 + zl + 2 * EYE + 1]!;
  const unit = 1 / (EYE / (EYE + EYE));
  return { point: ((bottom * zoom) / 128 - 12) * unit, reach: 0x24 * unit };
}

/**
 * The pieces an object that breaks throws where the car meets it (M 0xAE3A to 0xAEE6): six (`moveq #5` over them), each
 * drawn by its own descriptor once it lies (M 0x11336 to 0x11362: piece k the table at 0x113B4's k-th word, bytes into
 * the descriptors at 0x129798), in its object's palette entry with its pen 0 a shadow (M 0x1136E to 0x1137C). Each
 * its descriptor's offset into the descriptors' table (`bigRunDescriptor`).
 */
export function bigRunPieces(main: Uint8Array): readonly number[] {
  const [count] = instruction(main, 0xaec8, [null], 'the pieces (moveq)');
  if ((count! & 0xff00) !== 0x7a00) throw romDiffers('the pieces (moveq #n, d5)');
  instruction(main, 0x11350, [0x41fa, 0x0062], "the pieces' pictures (lea $113b4(pc))");
  const [high, low] = instruction(main, 0x1135a, [0x41f9, null, null], "the pieces' descriptors (lea)");
  const [tableHigh, tableLow] = instruction(main, 0xb07a, [0x43f9, null, null], "the descriptors' table (lea)");
  const from = high! * 0x10000 + low! - (tableHigh! * 0x10000 + tableLow!);
  return Array.from({ length: (count! & 0xff) + 1 }, (_, k) => from + word(main, 0x113b4 + 2 * k));
}

/**
 * How an object the program moves (`moves`) sets off: from where the car comes `from` positions before it (its
 * distance, M 0xAFF2, 0xAD6E, 0xAE02), at `across` units from its record's lateral (its routine's table, indexed by its
 * lateral, M 0xAFE6, 0xAD5A, 0xADF0), moving across by `speed` units a tick, less across (its lateral's bits 0 to 4
 * plus its routine's base, `sub.w d2, (a2)`, M 0xB006, 0xAD82, 0xAE16). Its height's hop (0x5C's, M 0xAD8E to 0xADA2),
 * its pictures by the clock and its turn back once 0x600 across (0x3C to 0x4B's, M 0xB00A) are not taken.
 */
export function bigRunStarts(main: Uint8Array): (o: BigRunObject) => { from: number; across: number; speed: number } {
  const routine = (at: { distance: number; table: number; index: number; mask: number; base: number; sub: number }) => {
    const [from] = instruction(main, at.distance, [0x0c6e, null, 0x000a], 'its distance (cmpi.w #n, $a(a6))');
    const [disp] = instruction(main, at.table, [0x47fa, null], "its start's table (lea pc)");
    instruction(main, at.index, [0x3028, 0x0008], 'its lateral, an index (move.w 8(a0), d0)');
    instruction(main, at.mask, [0x0242, 0x001f], "its speed's bits (andi.w #$1f, d2)");
    const [base] = instruction(main, at.base, [0x0642, null], "its speed's base (addi.w #n, d2)");
    instruction(main, at.sub, [0x9552], 'across, less (sub.w d2, (a2))');
    return { from: from!, table: at.table + 2 + ((disp! << 16) >> 16), base: base! };
  };
  const dust = routine({ distance: 0xaff2, table: 0xafe6, index: 0xafec, mask: 0xaffe, base: 0xb002, sub: 0xb006 });
  const hop = routine({ distance: 0xad6e, table: 0xad5a, index: 0xad60, mask: 0xad7a, base: 0xad7e, sub: 0xad82 });
  const run = routine({ distance: 0xae02, table: 0xadf0, index: 0xadf4, mask: 0xae0e, base: 0xae12, sub: 0xae16 });
  return (o) => {
    const r = o.kind === 0x5c ? hop : o.kind === 0x60 ? run : dust;
    return { from: r.from, across: sword(main, r.table + o.lateral), speed: (o.lateral & 0x1f) + r.base };
  };
}
