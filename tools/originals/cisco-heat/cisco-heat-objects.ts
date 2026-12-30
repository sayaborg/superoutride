/**
 * CISCO HEAT's objects ([CISCO HEAT road data](../../../docs/originals/cisco-heat/road-data.md#its-objects)): each
 * stage's records beside its roads, each its picture's descriptor, its road, lateral and height; a descriptor's sprite
 * (its tiles and their number across and down); the scale a record's flags draw it at; each stage's sprite colors; and
 * each object's place as its program draws it, its sprite standing on its bottom edge. Each table found by the
 * instruction that reads it.
 */
import { instruction, long, signedWord, sword, word } from '../cpu/program-words.js';
import { instructionLength, routineInstructions, routineRuns } from '../cpu/routine-paths.js';
import { romDiffers } from '../shared/conversion-errors.js';
import { PENS, rgb555Of } from '../jaleco/palette.js';
import type { RoadNumber } from '../jaleco/road-tables.js';
import { SPRITE_TILE } from '../jaleco/zoom-sprites.js';
import { STAGES } from './cisco-heat-backgrounds.js';
import { stageGoal } from './cisco-heat-road.js';

/** A record of an object. */
export interface CiscoHeatObject {
  readonly position: number;
  /** Its picture's descriptor, bytes into the descriptors' table. */
  readonly descriptor: number;
  /** Its kind (+6's low byte): the routine that picks its frame and may move it (`objectMotion`). */
  readonly kind: number;
  /** Its road (its flags' bit 7: road 1), lateral from that road's centre (units) and height over it (units up). */
  readonly road: RoadNumber;
  readonly lateral: number;
  readonly height: number;
  /**
   * Its palette entry (its flags' bits 0 to 6), its scale (bits 12 to 14), whether it is mirrored (bit 8), whether its
   * sprite draws its pen 0 as a shadow (bit 9), whether it is a picture between the two roads (bit 11) and its flags.
   */
  readonly color: number;
  readonly scale: number;
  readonly mirrored: boolean;
  readonly shadows: boolean;
  readonly face: boolean;
  readonly flags: number;
}

const RECORD_BYTES = 16;
const ROAD_1 = 0x80;
const COLOR = 0x7f;
/** Its flags' bit that mirrors its picture (M 0xE2D4). */
const MIRRORED = 0x100;
/**
 * Its flags' bit that sets its sprite's attribute's bit 12, its pen 0 a shadow (M 0xE882: `btst #9`, then `ori.w
 * #$1000` to its color's word, M 0xE89C); a kind's routine rewrites its mirroring alone (M 0x28C0C: `andi.w #$feff`).
 */
const SHADOWS = 0x200;
/** Its flags' bit that lays its picture between the two roads' rows, its height their difference (M 0xE6FC). */
const FACE = 0x800;
/** Its flags' bit that runs its kind's routine each frame (M 0xE110). */
const ROUTINE = 0x8000;
/** Its flags' bit that draws its height below its road (M 0xE74A). */
const BELOW = 0x400;
/** Its flags' bits that pick its scale (M 0xE296). */
const SCALE_BITS = 0x7000;
const SCALE_SHIFT = 12;
/** The position past which a stage's list holds no record: its last record's. */
const LIST_END = 0x40000000;

/**
 * The scales a record's flags' bits 12 to 14 pick (M 0xE296 to 0xE2D2: the table at the `lea` at 0xE2A2, four words a
 * scale): the zoom at its distance times each word's set halves, 1, 1/2, 1/4 and 1/8, summed.
 */
function objectScales(main: Uint8Array): readonly number[] {
  instruction(main, 0xe296, [0x3606, 0x0283, 0x0000, SCALE_BITS], "an object's scale (andi.l #$7000)");
  const [disp] = instruction(main, 0xe2a2, [0x43fa, null], "the objects' scales (lea pc)");
  const table = 0xe2a4 + signedWord(disp);
  return Array.from({ length: 8 }, (_, m) =>
    [0, 1, 2, 3].reduce((sum, k) => sum + (word(main, table + 8 * m + 2 * k) ? 1 / 2 ** k : 0), 0),
  );
}

/**
 * How far ahead of the car its objects are drawn, positions (M 0xDE0A: `addi.l #$4e20, d1`, the car's position plus
 * it, before which M 0xDDFE draws each record not behind the car).
 */
export function drawnAhead(main: Uint8Array): number {
  const [high, low] = instruction(main, 0xde0a, [0x0681, null, null], "the objects' distance ahead (addi.l)");
  return high * 0x10000 + low;
}

/**
 * A stage's end: its goal, and on past it as far as its objects are drawn ahead of the car (`drawnAhead`), so that
 * what the original shows past the goal from before it is laid (K, 2026-12-18).
 */
export function stageEnd(main: Uint8Array, stage: number): number {
  return stageGoal(main, stage) + drawnAhead(main);
}

/**
 * Stage `stage`'s objects (M 0xDAF2: its table of a pointer a stage; M 0xDDFE walks it, drawing those `drawnAhead`),
 * 16 bytes each in the order of their positions to one at 0xFFFFFFFF, past 0x40000000 or before the one before:
 * position (+0), descriptor (+4), kind (+6's low byte), lateral (+8), height (+A), flags (+C), each on road
 * 1 where its flags' bit 7 is set (M 0xE5B4), on road 2 else; its height below its road where bit 10 is (M 0xE74A); its
 * palette entry its flags' bits 0 to 6 (M 0xE88E), its scale its bits 12 to 14, its pen 0 a shadow where bit 9 is.
 */
export function ciscoHeatObjects(main: Uint8Array, stage: number): readonly CiscoHeatObject[] {
  if (!(Number.isInteger(stage) && stage >= 0 && stage < STAGES))
    throw new RangeError(`CISCO HEAT has no stage ${stage}`);
  const [disp] = instruction(main, 0xdaf2, [0x41fa, null], "the stages' objects (lea pc)");
  const table = 0xdaf4 + signedWord(disp);
  instruction(main, 0xddfe, [0x206e, 0x000c], "the stage's objects (movea.l $c(a6))");
  instruction(main, 0xe0f0, [0x3c28, 0x000c], "an object's flags (move.w $c(a0))");
  instruction(main, 0xe2ee, [0x3028, 0x0006, 0x0240, 0x00ff], "an object's kind (andi.w #$ff)");
  instruction(main, 0xe5b4, [0x4a06, 0x6b00], "an object's road (tst.b, bmi)");
  instruction(main, 0xe616, [0x3a28, 0x0008], "an object's lateral (move.w 8(a0))");
  instruction(main, 0xe746, [0x3a28, 0x000a, 0x0806, 0x000a], "an object's height (move.w $a(a0), btst #10)");
  instruction(main, 0xe2d4, [0x0806, 0x0008], "an object's mirroring (btst #8)");
  instruction(main, 0xe6fc, [0x0806, 0x000b, 0x6700], "an object between the two roads' rows (btst #11, beq)");
  instruction(main, 0xe882, [0x0806, 0x0009, 0x6700, 0x0006, 0x0045, 0x1000, 0x0246, 0x007f], "an object's shadow");
  instruction(main, 0xe89c, [0x3b45, 0x000e], "an object's sprite's color word (move.w d5, $e(a5))");
  instruction(main, 0x28c08, [0x3c28, 0x000c, 0x0246, 0xfeff, 0x8c43], "a kind's mirroring (andi.w #$feff)");
  const scales = objectScales(main);
  const out: CiscoHeatObject[] = [];
  for (let at = long(main, table + 4 * stage); ; at += RECORD_BYTES) {
    const position = long(main, at);
    if (position === 0xffffffff || position >= LIST_END || (out.length && position < out.at(-1)!.position)) break;
    const flags = word(main, at + 0xc);
    const height = sword(main, at + 0xa);
    out.push({
      position,
      descriptor: word(main, at + 4),
      kind: word(main, at + 6) & 0xff,
      road: flags & ROAD_1 ? 1 : 2,
      lateral: sword(main, at + 8),
      height: flags & BELOW ? -height : height,
      color: flags & COLOR,
      scale: scales[(flags & SCALE_BITS) >> SCALE_SHIFT]!,
      mirrored: (flags & MIRRORED) !== 0,
      shadows: (flags & SHADOWS) !== 0,
      face: (flags & FACE) !== 0,
      flags,
    });
  }
  return out;
}

/**
 * A picture's descriptor: its sprite's tiles from `tile`, `across` × `down`; and the columns from its left edge, at its
 * own size, between which the program meets the car with it, or null where it meets none.
 */
export interface CiscoHeatDescriptor {
  readonly tile: number;
  readonly across: number;
  readonly down: number;
  readonly meets: readonly [number, number] | null;
}

/**
 * The descriptor at `offset` bytes into the descriptors' table (M 0xE398: the table at 0x40000, the record's +4 its
 * offset), 10 bytes: the columns it meets the car between (+0 and +2, either first), its size (+4: tiles across less 1 in bits 0 to 3,
 * down in bits 4 to 7), its first tile (+6) and whether it meets the car at all (+8): the program meets none where +8
 * is 0 or +0 is +2 (M 0xE8D8 to 0xE8FC).
 */
export function ciscoHeatDescriptor(main: Uint8Array, offset: number): CiscoHeatDescriptor {
  const [high, low] = instruction(main, 0xe398, [0x43f9, null, null, 0xd2e8, 0x0004], 'the descriptors (lea, adda)');
  instruction(main, 0xe3a2, [0x2d51, 0x00a0], "a descriptor's columns (move.l (a1), $a0(a6))");
  instruction(main, 0xe3a6, [0x3d69, 0x0004, 0x0010, 0x3b69, 0x0006, 0x000c], "a descriptor's size and tile");
  instruction(main, 0xe3b2, [0x3d69, 0x0008, 0x00a4], "a descriptor's meeting (move.w 8(a1), $a4(a6))");
  instruction(main, 0xe8d8, [0x4a6e, 0x00a4], "an object's meeting (tst.w $a4(a6))");
  instruction(main, 0xe8f4, [0x302e, 0x00a0, 0xb06e, 0x00a2], "an object's columns (cmp.w $a2(a6))");
  const at = high * 0x10000 + low + offset;
  const size = word(main, at + 4);
  const [from, to] = [word(main, at), word(main, at + 2)];
  return {
    tile: word(main, at + 6),
    across: (size & 15) + 1,
    down: ((size >> 4) & 15) + 1,
    meets: word(main, at + 8) !== 0 && from !== to ? [Math.min(from, to), Math.max(from, to)] : null,
  };
}

/**
 * A sprite's pixel at its own size, units across: at distance d its zoom (M 0xE288: the table at 0x122272, a word a
 * position, its low byte the zoom, 128 a tile's own size) over the road's pixels a unit there (M 0xE27E: the table at
 * 0x109C68, a word a position, 32,768 a pixel a unit), at the nearest distance, 0.
 */
export function spritePixelUnits(main: Uint8Array): number {
  const [zh, zl] = instruction(main, 0xe288, [0x43f9, null, null], "the objects' zoom (lea)");
  const [sh, sl] = instruction(main, 0xe27e, [0x43f9, null, null], "the road's scale (lea)");
  const d = 0;
  const zoom = word(main, zh * 0x10000 + zl + d) & 0xff;
  const scale = word(main, sh * 0x10000 + sl + d);
  return zoom / 128 / (scale / 0x8000);
}

/** An object's place as its program draws it, units: its picture's left edge across its road, its bottom edge up. */
export interface CiscoHeatPlace {
  readonly road: RoadNumber;
  readonly position: number;
  readonly left: number;
  readonly bottom: number;
  /** Its picture's drawn width and height, units. */
  readonly width: number;
  readonly drawnHeight: number;
  /** Where the program meets the car with it, units from its left edge, or null where it meets none. */
  readonly meets: { readonly from: number; readonly to: number } | null;
}

/**
 * Object `o`'s place (M 0xE5E6 to 0xE7B2): its sprite's x its road's centre plus its lateral at the road's scale there,
 * its left edge; its sprite's y the road's row less its height at that scale (0xE8 less their sum), which the board
 * draws its sprite up from, its bottom edge; its picture's size its tiles at its zoom times its scale, `pixel` units a
 * sprite's pixel at its own size (`spritePixelUnits`); where it meets the car, its descriptor's columns at that size,
 * mirrored with it, on a record at height 0 alone (M 0xE900 to 0xE960).
 */
export function ciscoHeatPlace(main: Uint8Array, o: CiscoHeatObject, pixel: number): CiscoHeatPlace {
  instruction(main, 0xe766, [0x4442, 0x0642, 0x00e8], "the sprite's y (neg, addi.w #$e8)");
  instruction(main, 0xe900, [0x4a68, 0x000a], "an object's height where it meets the car (tst.w $a(a0))");
  const d = ciscoHeatDescriptor(main, o.descriptor);
  const unit = pixel * o.scale;
  const width = d.across * SPRITE_TILE * unit;
  const meets =
    d.meets && o.height === 0
      ? o.mirrored
        ? { from: width - d.meets[1] * unit, to: width - d.meets[0] * unit }
        : { from: d.meets[0] * unit, to: d.meets[1] * unit }
      : null;
  return {
    road: o.road,
    position: o.position,
    left: o.lateral,
    bottom: o.height,
    width,
    drawnHeight: d.down * SPRITE_TILE * unit,
    meets,
  };
}

/** The sprites' palette's entries, each 16 pens (0xBD000 to 0xBDFFF). */
const SPRITE_ENTRIES = 128;
/** The entry a stage's list loads from (M 0xED68: 0xBD600). */
const STAGE_FIRST = 48;

/**
 * The sprites' palette in stage `stage`, RGB555, as far as its stage loads it (M 0xED4A to 0xED8E): its list (the table at
 * the `lea` at M 0xED5E, a pointer a stage) holds a count less 1, then for each entry from 48 on its 16 words' offset into
 * the table at M 0x1AB3C. The entries below 48, which the program loads for the cars and its screen, are not read (null).
 */
export function ciscoHeatSpritePalette(main: Uint8Array, stage: number): readonly (readonly number[] | null)[] {
  if (!(Number.isInteger(stage) && stage >= 0 && stage < STAGES))
    throw new RangeError(`CISCO HEAT has no stage ${stage}`);
  const [disp] = instruction(
    main,
    0xed5e,
    [0x41fa, null, 0x2070, 0x2000, 0x3018],
    "the stages' sprite colors (lea pc)",
  );
  instruction(main, 0xed68, [0x43f9, 0x000b, 0xd600, 0x45f9, 0x0001, 0xab3c, 0x3218], "a stage's sprite colors");
  const lists = 0xed60 + signedWord(disp);
  const out: (readonly number[] | null)[] = Array.from({ length: SPRITE_ENTRIES }, () => null);
  const list = long(main, lists + 4 * stage);
  const count = word(main, list) + 1;
  for (let k = 0; k < count; k++) {
    const e = STAGE_FIRST + k;
    if (e >= SPRITE_ENTRIES) throw romDiffers(`CISCO HEAT's stage ${stage + 1}'s sprite colors pass the palette`);
    const at = 0x1ab3c + word(main, list + 2 + 2 * k);
    out[e] = Array.from({ length: PENS }, (_, p) => rgb555Of(word(main, at + 2 * p)));
  }
  return out;
}

/**
 * A car's straight picture's width, units across (its vehicles' scale), `frames` its frames' table: the
 * sedan's (the player's +0x40 where it chooses it, M 0x5CDC) or the other car's (M 0x5D4C). Its rear frame is the first
 * the cars take by their angle (the table at the `lea` at M 0xCE52, a frame a word, the frames' table's long at twice
 * it), a descriptor whose colored columns (pens other than 0 and 15) it spans; a car's zoom at a distance is its
 * objects' table's word w there as (w / 2 & 127) + (w / 8 & 31) (M 0xCDB4 to 0xCDD8), 128 its own size, and the road's
 * pixels a unit there the table at M 0x109C68's word over 32,768: its width is its columns over the road's pixels a
 * unit at the distances it is drawn at its own size, their mean.
 */
export function carUnits(main: Uint8Array, frames: number, pen: (tile: number, x: number, y: number) => number) {
  const [disp] = instruction(main, 0xce52, [0x41fa, null], "the cars' frames by their angle (lea pc)");
  const rear = word(main, 0xce54 + signedWord(disp));
  const [high, low] = instruction(main, 0xe398, [0x43f9, null, null], 'the descriptors (lea)');
  const d = ciscoHeatDescriptor(main, long(main, frames + 2 * rear) - (high * 0x10000 + low));
  let [from, to] = [Infinity, -Infinity];
  for (let ty = 0; ty < d.down; ty++)
    for (let tx = 0; tx < d.across; tx++)
      for (let y = 0; y < SPRITE_TILE; y++)
        for (let x = 0; x < SPRITE_TILE; x++) {
          const p = pen(d.tile + ty * d.across + tx, x, y);
          if (p !== 15 && p !== 0) [from, to] = [Math.min(from, tx * 16 + x), Math.max(to, tx * 16 + x + 1)];
        }
  const [zh, zl] = instruction(main, 0xcdb4, [0x43f9, null, null, 0x3031, 0x2000, 0xe240, 0x3200], "a car's zoom");
  instruction(main, 0xcdc2, [0x0241, 0x007f, 0x3d41, 0x007e, 0xe440, 0x0240, 0x001f, 0xd041], "a car's zoom's sum");
  const [sh, sl] = instruction(main, 0xe27e, [0x43f9, null, null], "the road's scale (lea)");
  const widths: number[] = [];
  for (let at = 0; at < 0x1000; at += 2) {
    const w = word(main, zh * 0x10000 + zl + at);
    if (((w >> 1) & 0x7f) + ((w >> 3) & 0x1f) === 128)
      widths.push((to - from) / (word(main, sh * 0x10000 + sl + at) / 0x8000));
  }
  if (!widths.length || from === Infinity) throw romDiffers("A car's picture is never drawn at its own size");
  return widths.reduce((a, b) => a + b, 0) / widths.length;
}

/** The sedan's frames' table, the player's +0x40 where it chooses the sedan (M 0x5CDC). */
export function sedanFrames(main: Uint8Array): number {
  const [high, low] = instruction(main, 0x5cdc, [0x2d7c, null, null, 0x0040], "the sedan's frames (move.l #, $40(a6))");
  return high * 0x10000 + low;
}

/** Its kinds' routines' table, a long a kind (M 0x28B36: `lea table(pc)`, indexed by the kind times 4). */
const KINDS = 0x73;
/** The offsets a kind's routine moves its object by over the ground, across and along (M 0x28BEA hands them to the draw). */
const OVER_THE_GROUND = Object.freeze([0x6024, 0x6028]);
/** The position of the record the car last met (M 0xE9BE: `move.l (a0), $f0612.l`). */
const MET = 0x0612;

/**
 * Whether an object of each kind stays where its record puts it or moves over the ground. An object whose flags' bit 15
 * is set runs its kind's routine each frame (M 0xE110 calls M 0x28A84; its table at M 0x28C2C, a long a kind), which
 * picks its frame (the record's descriptor and those 12 bytes on, M 0x28BB6) and may move it by the offsets it writes
 * across, up and along ($f6024, $f6026, $f6028), which the draw adds to its place (M 0xE130, 0xE5FA, 0xE754, 0xE216).
 * Read along the paths its routine can run (`routineInstructions`), its object moves (`moving`) where it writes its
 * offset across or along from other than a table by its frame (`move.w (d8,An,Xn)`, which keeps each frame's picture
 * in place), unless it waits for the car to meet it (reads `MET`): an object only rising or sinking, or one that
 * stands until the car meets it, stays. An object whose bit 15 is clear runs none and stands.
 */
export function objectMotion(main: Uint8Array): (o: CiscoHeatObject) => 'standing' | 'moving' {
  instruction(main, 0xe110, [0x4a46, 0x6a00], "an object's routine where its flags' bit 15 is set (tst.w, bpl)");
  instruction(main, 0x28b3c, [0x2039, 0x000f, 0x6020, 0x0240, 0x00ff, 0xe548, 0x2271, 0x0000], "a kind's routine");
  instruction(main, 0xe9be, [0x23d0, 0x000f, MET], 'the record the car meets (move.l (a0), abs.l)');
  const [disp] = instruction(main, 0x28b36, [0x43fa, null], "the kinds' routines (lea pc)");
  const table = 0x28b38 + signedWord(disp);
  const moves = Array.from({ length: KINDS }, (_, k) => {
    const routine = long(main, table + 4 * k);
    if (routineRuns(main, routine, [null, 0x000f, MET])) return false;
    return [...routineInstructions(main, routine)].some((at) => {
      const op = word(main, at);
      const to = at + instructionLength(main, at) - 4;
      // `move.w <ea>, abs.l` (its source not `(d8,An,Xn)`) to an offset over the ground.
      return (
        (op & 0xffc0) === 0x33c0 &&
        ((op >> 3) & 7) !== 6 &&
        word(main, to) === 0x000f &&
        OVER_THE_GROUND.includes(word(main, to + 2))
      );
    });
  });
  return (o) => (o.flags & ROUTINE && moves[o.kind] ? 'moving' : 'standing');
}

/** The bytes from a picture's descriptor to its next frame's (M 0x28BCC: `move.w #$c, d1`, `muls.w`). */
const FRAME_BYTES = 12;

/**
 * The pictures an object shows in turn while it stands, its own first, each for `ticks`, or null for one that keeps its
 * own: each its descriptor, one after another (M 0x28BC8), and how far right of its record's lateral its routine puts
 * it, units. A kind's routine that takes them, read along the paths it can run, counts its slot's +6 up to its ticks
 * (`cmpi.w #n, $6(a4)`, or `andi.w #n - 1`) and then takes its frame, +8, on: the other of two (`eori.w #1`), or the
 * next of as many as it compares it to (`cmpi.w #n, $8(a4)`); its offset, where it has one, is its table's by its frame
 * and its mirroring, 4 bytes each (M 0x28E1A to 0x28E44). One that waits for the car to meet it (reads `MET`) keeps its
 * own.
 */
export function ciscoHeatTurn(main: Uint8Array): (o: CiscoHeatObject) => {
  readonly ticks: number;
  readonly frames: readonly { readonly descriptor: number; readonly right: number }[];
} | null {
  const [disp] = instruction(main, 0x28b36, [0x43fa, null], "the kinds' routines (lea pc)");
  const table = 0x28b38 + signedWord(disp!);
  instruction(main, 0x28bc8, [0x302c, 0x0008, 0x323c, FRAME_BYTES, 0xc1c1], "an object's frame (muls.w #$c)");
  const turns = Array.from({ length: KINDS }, (_, k) => {
    const routine = long(main, table + 4 * k);
    if (routineRuns(main, routine, [null, 0x000f, MET])) return null;
    const run = [...routineInstructions(main, routine)];
    const at = (words: readonly (number | null)[]) =>
      run.find((a) => words.every((w, i) => w === null || w === word(main, a + 2 * i)));
    const [counted, masked, other, next] = [
      at([0x0c6c, null, 0x0006]),
      at([0x026c, null, 0x0006]),
      at([0x0a6c, 0x0001, 0x0008]),
      at([0x0c6c, null, 0x0008]),
    ];
    const ticks = counted ? word(main, counted + 2) : masked ? word(main, masked + 2) + 1 : 0;
    const count = other ? 2 : next ? word(main, next + 2) : 1;
    if (!ticks || count === 1) return null;
    const lea = at([0x41fa, null, 0x4e71, 0x302c, 0x0008, 0xe748]);
    const offsets = lea === undefined ? null : lea + 2 + signedWord(word(main, lea + 2));
    return { ticks, count, offsets };
  });
  return (o) => {
    const turn = o.flags & ROUTINE ? turns[o.kind] : null;
    if (!turn) return null;
    return {
      ticks: turn.ticks,
      frames: Array.from({ length: turn.count }, (_, f) => ({
        descriptor: o.descriptor + FRAME_BYTES * f,
        right: turn.offsets === null ? 0 : sword(main, turn.offsets + 8 * f + (o.mirrored ? 4 : 0)),
      })),
    };
  };
}

/** The zoom at which a picture is drawn its own size (`ciscoHeatPlace`): a tile's 128. */
const OWN_ZOOM = 128;

/**
 * How an object of a kind whose routine moves it by itself sets off, or null for one whose does not: from where the car
 * comes `from` positions before it, at `along` positions a tick (less: towards the car) and `across` units a tick.
 * - The balloons' routine (0x38, 0x6A, 0x6B; M 0x2978A) takes its along offset down each tick by its zoom's low byte
 *   over 4 (`lsr.w #2`, `sub.w d0, $a(a4)`), from where it is drawn, 20,000 positions ahead (M 0xDE0A): taken at the zoom
 *   that draws it its own size, 128.
 * - The runners' (0x1C, 0x1D; M 0x296F4) wait for the car to meet their record, then add 2 across a tick, away from the
 *   road's centre (M 0x29748: `move.w #2, d0`, negated where its lateral is negative); its frames are not taken.
 */
export function ciscoHeatStarts(
  main: Uint8Array,
): (o: CiscoHeatObject) => { readonly from: number; readonly along: number; readonly across: number } | null {
  const [drawn] = instruction(main, 0xde0a, [0x0681, 0x0000, null], 'the objects drawn ahead (addi.l #n, d1)');
  const [disp] = instruction(main, 0x28b36, [0x43fa, null], "the kinds' routines (lea pc)");
  const table = 0x28b38 + signedWord(disp!);
  const balloons = 0x2978a,
    runners = 0x296f4;
  instruction(main, balloons + 0xc, [0x302d, 0x0002, 0x0240, 0x00ff, 0xe448, 0x916c, 0x000a], "a balloon's offset");
  const [step] = instruction(
    main,
    runners + 0x54,
    [0x303c, null, 0x2079, 0x000f, 0x6018, 0x4a68, 0x0008, 0x6a02, 0x4440, 0xd16c, 0x000a],
    "a runner's offset",
  );
  instruction(
    main,
    runners + 0x18,
    [0x2039, 0x000f, MET, 0xb094],
    'a runner waits for the car (move.l $f0612, cmp.l (a4))',
  );
  return (o) => {
    if (!(o.flags & ROUTINE)) return null;
    const routine = long(main, table + 4 * o.kind);
    if (routine === balloons) return { from: drawn!, along: -(OWN_ZOOM >> 2), across: 0 };
    if (routine === runners) return { from: 0, along: 0, across: o.lateral < 0 ? -step! : step! };
    return null;
  };
}

/**
 * How a taxi crosses the road, or null for an object that is no taxi: from where the car comes `from` positions
 * before it, `across` units a tick, `span` units in all. The taxi's routine (kinds 0x5A and 0x5B, its front and back
 * halves; M 0x295BA) waits until the car's position (`$f3190`) passes its record's less 0x2000 (`subi.l`, `cmp.l`,
 * `bcc`), then adds 6 to its offset a tick, kept within 0x3FF (`andi.w`), drawn across towards the road's centre: less
 * where its record's lateral is not negative (`tst.w $8(a0)`, `bmi`, `neg.w`). Its offset wraps at 0x400, back to where
 * it set off; a crossing car crosses once.
 */
export function ciscoHeatTaxi(
  main: Uint8Array,
): (o: CiscoHeatObject) => { readonly from: number; readonly across: number; readonly span: number } | null {
  const [disp] = instruction(main, 0x28b36, [0x43fa, null], "the kinds' routines (lea pc)");
  const table = 0x28b38 + signedWord(disp!);
  const taxi = 0x295ba;
  const [from] = instruction(main, taxi + 0x12, [0x0480, 0x0000, null], 'where it starts (subi.l #n, d0)');
  instruction(main, taxi + 0x18, [0xb0b9, 0x000f, 0x3190, 0x6400], "against the car's position (cmp.l $f3190, bcc)");
  const [step] = instruction(main, taxi + 0x32, [null, 0xd16c, 0x000a], 'its offset a tick (moveq #n, add.w d0)');
  const [wrap] = instruction(main, taxi + 0x38, [0x026c, null, 0x000a], 'kept within (andi.w #n)');
  instruction(main, taxi + 0x48, [0x4a68, 0x0008, 0x6b02, 0x4440], 'towards the centre (tst.w, bmi, neg.w)');
  if ((step! & 0xff00) !== 0x7000) throw new Error("The taxi's step is no moveq");
  return (o) => {
    if (!(o.flags & ROUTINE) || long(main, table + 4 * o.kind) !== taxi) return null;
    const across = step! & 0xff;
    return { from: from!, across: o.lateral < 0 ? across : -across, span: wrap! };
  };
}
