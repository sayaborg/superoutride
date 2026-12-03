/**
 * CHASE H.Q.'s top speed, run on its code ([Rules of the originals](../../../docs/original-road-data.md#rules-of-the-originals)):
 * the player's speed routines run tick by tick on `cpu-68000` from a standing start, flat out on level road without
 * turbo; this module sets only the inputs.
 */
import { Cpu68000 } from '../cpu/cpu-68000.js';

/** The player's top speed flat out on level road, and the tick its speed last rises from a standing start. */
export const TOP_SPEED = 494;
export const TOP_SPEED_TICK = 1847;

/** The main CPU's work RAM and the RAM it shares with the sub CPU, where A5 points. */
const RAM = 0x100000;
const SHARED = 0x108000;
/** The player's car (A3) and the player's control block (A4). */
const PLAYER = 0x10a040;
const CONTROL = 0x100300;
/** The player's speed routines in a tick, in order: target, grade, revolutions, off the road, speed, store, advance. */
const SPEED = [0x84e8, 0x8592, 0x85d8, 0x85f4, 0x86b4, 0x8700, 0x8a76, 0x8ab8];
/** The routines the run skips, for hardware it does not need: the sound, the voice and the time's display. */
const SKIP = new Set([0xa786, 0x5430, 0x2116]);

/** The main program running with its RAMs, read and written by address. */
function machine(main: Uint8Array) {
  const [ram, shared] = [new Uint8Array(0x8000), new Uint8Array(0x4000)];
  const cpu = new Cpu68000(main, ram, RAM, [{ start: SHARED, bytes: shared }]);
  const at = (address: number): [Uint8Array, number] =>
    address >= SHARED ? [shared, address - SHARED] : [ram, address - RAM];
  const write = (address: number, size: number, value: number) => {
    const [bytes, o] = at(address);
    for (let i = 0; i < size; i++) bytes[o + i] = (value >>> (8 * (size - 1 - i))) & 0xff;
  };
  const read = (address: number, size: number) => {
    const [bytes, o] = at(address);
    let value = 0;
    for (let i = 0; i < size; i++) value = value * 256 + bytes[o + i]!;
    return value;
  };
  const call = (routine: number, a3?: number) => {
    if (a3 !== undefined) cpu.a[3] = a3;
    cpu.a[4] = CONTROL;
    cpu.call(routine, { a5: SHARED, skip: SKIP });
  };
  // The speed tables as the stage's start copies them (0x7B58), the pedal full in high gear, the steering centred, and
  // the last input word unlike it, with no gear change.
  main.subarray(0xaece, 0xaece + 0xf0).forEach((b, i) => write(0x100310 + i, 1, b));
  write(CONTROL, 4, 0x3e00);
  write(CONTROL + 6, 2, 0x2000);
  return { write, read, call };
}

/** The player's top speed on level road and the tick its speed last rises, its speed routines alone run. */
export function topSpeed(main: Uint8Array) {
  const m = machine(main);
  m.write(0x100200, 1, 0x60); // the time running
  m.write(PLAYER + 4, 2, 0x8000); // the car at the road's centre,
  m.write(PLAYER + 0x1c, 4, 0x74708b90); // on mask 0x7E's road, the record under it level (all 0)
  let [top, rise] = [-1, 0];
  for (let t = 1; t <= 2 * TOP_SPEED_TICK; t++) {
    for (const routine of SPEED) m.call(routine, PLAYER);
    const speed = m.read(PLAYER + 0x10, 2);
    if (speed > top) [top, rise] = [speed, t];
  }
  return { top, rise };
}
