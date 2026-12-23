/**
 * Reading a 16-bit big-endian program (a 68000's, a Z8002's) as its CPU addresses it: its halves interleaved from the
 * ROMs of their even and odd bytes, a program from its pairs of such ROMs, bytes, big-endian words and longs, and tables
 * of entries up to their end mark.
 */
import { romDiffers } from '../shared/conversion-errors.js';
import type { Rom, RomSet } from '../shared/rom-set.js';

/** No table runs longer than this without its end mark: past it, the address is not a table's. */
const MOST_ENTRIES = 4096;

/** The `n` bytes from address `a`, refused where they run past the program. */
export function bytes(p: Uint8Array, a: number, n: number) {
  if (!(a >= 0 && a + n <= p.length)) throw romDiffers(`Address 0x${a.toString(16)} lies outside the program`);
  return p.subarray(a, a + n);
}
export const u8 = (p: Uint8Array, a: number) => bytes(p, a, 1)[0]!;
export const s8 = (p: Uint8Array, a: number) => (u8(p, a) << 24) >> 24;
export const word = (p: Uint8Array, a: number) => {
  const [hi, lo] = bytes(p, a, 2);
  return (hi! << 8) | lo!;
};
/** A word's value, signed. */
export const signedWord = (v: number) => (v << 16) >> 16;
export const sword = (p: Uint8Array, a: number) => signedWord(word(p, a));
export const long = (p: Uint8Array, a: number) => word(p, a) * 0x10000 + word(p, a + 2);

/** Entries of `size` bytes from `address` until `end` says one is the end mark. */
export function entries<T>(address: number, size: number, end: (a: number) => boolean, read: (a: number) => T): T[] {
  const out: T[] = [];
  for (let a = address; !end(a); a += size) {
    if (out.length >= MOST_ENTRIES) throw romDiffers(`The table at 0x${address.toString(16)} has no end mark`);
    out.push(read(a));
  }
  return out;
}

/**
 * The operands an instruction's expected words give: a word for each null in turn, as a tuple where they are written
 * out, so that reading past them does not compile; any number of words where they are not.
 */
export type Operands<E extends readonly (number | null)[], A extends number[] = []> = number extends E['length']
  ? number[]
  : E extends readonly [infer H, ...infer T extends readonly (number | null)[]]
    ? Operands<T, H extends null ? [...A, number] : A>
    : A;

/**
 * The operand words, in order, of the instructions `expected` at `address`: `expected` lists their words, null where
 * one is an operand read; null where the program holds others.
 */
export function matched<const E extends readonly (number | null)[]>(
  p: Uint8Array,
  address: number,
  expected: E,
): Operands<E> | null {
  const operands: number[] = [];
  for (const [i, w] of expected.entries()) {
    const actual = word(p, address + 2 * i);
    if (w === null) operands.push(actual);
    else if (actual !== w) return null;
  }
  return operands as Operands<E>;
}

/** As `matched`, the program's own: others there mean it is not the one this reading knows. */
export function instruction<const E extends readonly (number | null)[]>(
  p: Uint8Array,
  address: number,
  expected: E,
  what: string,
): Operands<E> {
  const operands = matched(p, address, expected);
  if (!operands) throw romDiffers(`The program at 0x${address.toString(16)} is not ${what}`);
  return operands;
}

/**
 * The count of a 68000 shift of a data register by an immediate, `op` checked against `base` (0xE040 `asr.w`,
 * 0xE048 `lsr.w`, 0xE140 `asl.w`, 0xE148 `lsl.w`, 0xE080 `asr.l`, 0xE180 `asl.l`, any register): its bits 9–11, 0
 * meaning 8.
 */
export function shiftCount(op: number, base: number, what: string) {
  if ((op & 0xf1f8) !== base) throw romDiffers(`The program's ${what} is not the shift read`);
  return (op >> 9) & 7 || 8;
}

/** One program's half from the ROM of its even bytes and the ROM of its odd bytes. */
export function interleave(even: Uint8Array, odd: Uint8Array): Uint8Array {
  if (even.length !== odd.length) throw romDiffers('Paired ROMs differ in size');
  const out = new Uint8Array(2 * even.length);
  for (let i = 0; i < even.length; i++) {
    out[2 * i] = even[i]!;
    out[2 * i + 1] = odd[i]!;
  }
  return out;
}

/** A pair of ROMs holding a program's even and odd bytes. */
export interface ProgramPair {
  readonly even: Rom;
  readonly odd: Rom;
}

/** A program as its CPU addresses it: each pair's bytes interleaved, the pairs one after another from address 0. */
export function programImage(set: RomSet, pairs: readonly ProgramPair[]): Uint8Array {
  const out = new Uint8Array(pairs.reduce((n, { even }) => n + 2 * even.size, 0));
  let at = 0;
  for (const { even, odd } of pairs) {
    out.set(interleave(set.data(even), set.data(odd)), at);
    at += 2 * even.size;
  }
  return out;
}
