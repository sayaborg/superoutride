import assert from 'node:assert/strict';
import test from 'node:test';
import { routineSetsBefore } from '../../tools/road-data/cpu/routine-paths.ts';

test('what a routine sets before an instruction is set on every path to it', () => {
  // bne over moveq #1,d0: the rts is reached with nothing set where it branches.
  const around = Uint8Array.of(0x66, 0x02, 0x70, 0x01, 0x4e, 0x75);
  assert.throws(() => routineSetsBefore(around, 0, 4), { message: /from no one instruction/ });
  // moveq #1,d0; bne over tst.w d0; rts: both paths come from the moveq.
  const before = Uint8Array.of(0x70, 0x01, 0x66, 0x02, 0x4a, 0x40, 0x4e, 0x75);
  assert.equal(routineSetsBefore(before, 0, 6), 0);
});
