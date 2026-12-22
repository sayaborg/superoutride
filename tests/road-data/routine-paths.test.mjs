import assert from 'node:assert/strict';
import test from 'node:test';
import { Cpu68000 } from '../../tools/road-data/cpu/cpu-68000.ts';
import { instructionLength, routineSetsBefore } from '../../tools/road-data/cpu/routine-paths.ts';

test('what a routine sets before an instruction is set on every path to it', () => {
  // bne over moveq #1,d0: the rts is reached with nothing set where it branches.
  const around = Uint8Array.of(0x66, 0x02, 0x70, 0x01, 0x4e, 0x75);
  assert.throws(() => routineSetsBefore(around, 0, 4), { message: /from no one instruction/ });
  // moveq #1,d0; bne over tst.w d0; rts: both paths come from the moveq.
  const before = Uint8Array.of(0x70, 0x01, 0x66, 0x02, 0x4a, 0x40, 0x4e, 0x75);
  assert.equal(routineSetsBefore(before, 0, 6), 0);
});

test("an instruction that writes a register is no test, though it shares a bit test's or a compare's encoding", () => {
  // moveq #1,d0, then movep.w 0(a0),d0, tst.w (a0)+ and cmpm.w (a0)+,(a1)+, each before an rts it is the last to set.
  for (const op of [
    [0x01, 0x08, 0, 0],
    [0x4a, 0x58],
    [0xb3, 0x48],
  ])
    assert.equal(routineSetsBefore(Uint8Array.of(0x70, 0x01, ...op, 0x4e, 0x75), 0, 2 + op.length), 2);
});

test('a byte moved to or from an address register is no instruction, read or run', () => {
  // movea.b d0,a0 and move.b a0,d0
  for (const op of [
    [0x10, 0x40],
    [0x10, 0x08],
  ]) {
    const program = Uint8Array.of(...op, 0x4e, 0x75);
    assert.throws(() => instructionLength(program, 0), { message: /is no instruction read/ });
    assert.throws(() => new Cpu68000(program, new Uint8Array(16), 0x10000).call(0), { message: /does not run/ });
  }
});
