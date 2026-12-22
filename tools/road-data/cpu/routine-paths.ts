/**
 * The instructions a 68000 routine can run, read statically from its program: each instruction's length, and the
 * paths from the routine's entry through its branches.
 */
import { romDiffers } from '../shared/conversion-errors.js';
import { encodedLength, onlyTests } from './instructions-68000.js';
import { word } from './program-words.js';

/** No routine reaches more instructions than this: past it, the address is not a routine's. */
const MOST_INSTRUCTIONS = 4096;

/** The bytes the instruction at `address` takes. */
export function instructionLength(p: Uint8Array, address: number): number {
  const length = encodedLength(word(p, address));
  if (length === null) throw romDiffers(`The program at 0x${address.toString(16)} is no instruction read`);
  return length;
}

/** The instructions that can run after the one at `a`: its target where it branches, and the next unless it leaves. */
function nextInstructions(p: Uint8Array, a: number): number[] {
  const op = word(p, a);
  if (op === 0x4e75 || (op & 0xffc0) === 0x4ec0) return [];
  const following = a + instructionLength(p, a);
  if (op >> 12 === 6 && ((op >> 8) & 15) !== 1) {
    const target = a + 2 + (op & 0xff ? (op << 24) >> 24 : (word(p, a + 2) << 16) >> 16);
    return ((op >> 8) & 15) === 0 ? [target] : [target, following];
  }
  if ((op & 0xf0f8) === 0x50c8) return [a + 2 + ((word(p, a + 2) << 16) >> 16), following];
  return [following];
}

/**
 * The instructions routine `entry` can run, by address: from its entry through every branch either way, a `bra` to
 * its target alone, to each `rts` or `jmp`; a call (`bsr`, `jsr`) returns to the next.
 */
export function routineInstructions(p: Uint8Array, entry: number): ReadonlySet<number> {
  const known = walked.get(p) ?? walked.set(p, new Map()).get(p)!;
  const done = known.get(entry);
  if (done) return done;
  const reached = new Set<number>();
  const next = [entry];
  for (let a = next.pop(); a !== undefined; a = next.pop()) {
    if (reached.has(a)) continue;
    if (reached.size >= MOST_INSTRUCTIONS) throw romDiffers(`The routine at 0x${entry.toString(16)} does not end`);
    reached.add(a);
    next.push(...nextInstructions(p, a));
  }
  known.set(entry, reached);
  return reached;
}

/**
 * The instruction routine `entry` runs last before the one at `at` that does more than test or branch, back along
 * every path to it: one and the same on each, none coming from the entry with nothing set.
 */
export function routineSetsBefore(p: Uint8Array, entry: number, at: number): number {
  const before = routinePredecessors(p, entry);
  const found = new Set<number>();
  const seen = new Set<number>();
  const back = [at];
  let unset = false;
  for (let a = back.pop(); a !== undefined; a = back.pop()) {
    unset ||= a === entry;
    for (const b of before.get(a) ?? [])
      if (!seen.has(b)) {
        seen.add(b);
        if (onlyTests(word(p, b))) back.push(b);
        else found.add(b);
      }
  }
  if (unset || found.size !== 1)
    throw romDiffers(`The routine at 0x${entry.toString(16)} reaches 0x${at.toString(16)} from no one instruction`);
  return [...found][0]!;
}

/** The instructions of routine `entry` that can run just before each of its instructions, by address. */
function routinePredecessors(p: Uint8Array, entry: number): ReadonlyMap<number, readonly number[]> {
  const known = preceded.get(p) ?? preceded.set(p, new Map()).get(p)!;
  const done = known.get(entry);
  if (done) return done;
  const before = new Map<number, number[]>();
  for (const a of routineInstructions(p, entry))
    for (const n of nextInstructions(p, a)) before.set(n, [...(before.get(n) ?? []), a]);
  known.set(entry, before);
  return before;
}
/** Each program's routines' predecessors, by entry. */
const preceded = new WeakMap<Uint8Array, Map<number, ReadonlyMap<number, readonly number[]>>>();
/** Each program's routines walked, by entry: a program is read-only, so its routines' instructions stay. */
const walked = new WeakMap<Uint8Array, Map<number, ReadonlySet<number>>>();

/** Whether routine `entry` can run an instruction whose words are `words` (null any word). */
export function routineRuns(p: Uint8Array, entry: number, words: readonly (number | null)[]) {
  return [...routineInstructions(p, entry)].some((a) => words.every((w, i) => w === null || word(p, a + 2 * i) === w));
}
