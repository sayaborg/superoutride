/**
 * What a 68000 instruction is, by its first word: its length, and whether it only tests or branches. The CPU that runs
 * a routine (`cpu-68000.ts`) and the static reading of one (`routine-paths.ts`) take both from here.
 */

/** `movep`, a data register's bytes to or from every other address: it shares the bit operations' encoding. */
export const movesPeripheral = (op: number) => (op & 0xf138) === 0x0108;

/** The extension words of an effective address (mode, register) whose operand is `size` bytes; no address register holds a byte. */
function extension(mode: number, reg: number, size: 1 | 2 | 4) {
  if (mode === 1 && size === 1) return Infinity;
  if (mode < 5) return 0;
  if (mode < 7) return 2;
  return [2, 4, 2, 2, size === 4 ? 4 : 2][reg] ?? Infinity;
}
/** The operand size of bits 6–7 (byte, word, long). */
const sized = (bits: number) => ([1, 2, 4] as const)[bits];

/** The bytes the instruction whose first word is `op` takes, or null where `op` is no instruction. */
export function encodedLength(op: number): number | null {
  const mode = (op >> 3) & 7,
    reg = op & 7;
  const ea = (size: 1 | 2 | 4) => extension(mode, reg, size);
  const size = sized((op >> 6) & 3);
  let length = Infinity;
  switch (op >> 12) {
    case 0x0:
      if (op & 0x0100) length = movesPeripheral(op) ? 4 : 2 + ea(1);
      else if ((op & 0x0f00) === 0x0800) length = 4 + ea(1);
      else if (size !== undefined) length = (op & 0x3f) === 0x3c ? 4 : 2 + (size === 4 ? 4 : 2) + ea(size);
      break;
    case 0x1:
    case 0x2:
    case 0x3: {
      const moved = ([0, 1, 4, 2] as const)[op >> 12] as 1 | 2 | 4;
      length = 2 + ea(moved) + extension((op >> 6) & 7, (op >> 9) & 7, moved);
      break;
    }
    case 0x4:
      if ([0x4e75, 0x4e73, 0x4e71, 0x4e77, 0x4e76].includes(op) || (op & 0xfff0) === 0x4e40) length = 2;
      else if ((op & 0xfff8) === 0x4e50) length = 4;
      else if ((op & 0xfff8) === 0x4e58 || (op & 0xfff0) === 0x4e60 || (op & 0xfff8) === 0x4840) length = 2;
      else if ((op & 0xfeb8) === 0x4880) length = 2;
      else if ((op & 0xfb80) === 0x4880) length = 4 + ea(2);
      else if ((op & 0xff80) === 0x4e80 || (op & 0xf1c0) === 0x41c0 || (op & 0xffc0) === 0x4840) length = 2 + ea(4);
      else if ((op & 0xf9c0) === 0x40c0 || (op & 0xf1c0) === 0x4180) length = 2 + ea(2);
      else if (size !== undefined) length = 2 + ea(size);
      else if ((op & 0xffc0) === 0x4ac0) length = 2 + ea(1);
      break;
    case 0x5:
      length = (op & 0xf0f8) === 0x50c8 ? 4 : 2 + ea(size ?? 1);
      break;
    case 0x6:
      length = (op & 0xff) === 0 ? 4 : 2;
      break;
    case 0x7:
      length = 2;
      break;
    case 0x8:
    case 0x9:
    case 0xb:
    case 0xc:
    case 0xd: {
      const opmode = (op >> 6) & 7;
      // Divides and multiplies take a word; the address operations a word or a long.
      if (opmode === 3 || opmode === 7) length = 2 + ea(op >> 12 === 0x8 || op >> 12 === 0xc || opmode === 3 ? 2 : 4);
      else if ((op & 0x0130) === 0x0100) length = 2;
      else length = 2 + ea(sized(opmode & 3)!);
      break;
    }
    case 0xe:
      length = size === undefined ? 2 + ea(2) : 2;
      break;
  }
  return Number.isFinite(length) ? length : null;
}

/** Whether an instruction only tests or branches: a compare, a test of a value or bit, or a branch, stepping no register. */
export function onlyTests(op: number) {
  if (op >> 12 === 6) return ((op >> 8) & 15) !== 1;
  const mode = (op >> 3) & 7;
  if (mode === 3 || mode === 4 || movesPeripheral(op)) return false;
  return (
    (op & 0xff00) === 0x0c00 ||
    ((op & 0xff00) === 0x4a00 && (op & 0xc0) !== 0xc0) ||
    (op & 0xffc0) === 0x0800 ||
    (op & 0xf1c0) === 0x0100 ||
    (op >> 12 === 0xb && [0, 1, 2, 3, 7].includes((op >> 6) & 7))
  );
}
