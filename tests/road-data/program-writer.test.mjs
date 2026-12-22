import assert from 'node:assert/strict';
import test from 'node:test';
import { writer } from './program-writer.mjs';

test("a word is written high byte first, a negative one in two's complement, and none past the end", () => {
  const bytes = new Uint8Array(6);
  const { put, long } = writer(bytes);
  put(0, [0x1234, -2]);
  assert.deepEqual([...bytes], [0x12, 0x34, 0xff, 0xfe, 0, 0]);
  long(2, 0x89abcdef);
  assert.deepEqual([...bytes], [0x12, 0x34, 0x89, 0xab, 0xcd, 0xef]);
  // One byte of each lies past it.
  assert.throws(() => put(5, [0]), RangeError);
  assert.throws(() => long(3, 0), RangeError);
});
