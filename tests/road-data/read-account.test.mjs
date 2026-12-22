import assert from 'node:assert/strict';
import test from 'node:test';
import {
  accountRow,
  NOT_PLACED_REASONS,
  recordsRow,
  unreadTable,
  wholeTable,
} from '../../tools/road-data/shared/read-account.ts';
import { readPanoramaShapes } from '../../tools/road-data/pole-position-ii/pole-position-ii-backgrounds.ts';
import { writer } from './program-writer.mjs';

const row = { table: 'objects', read: 'M 0x1000', records: 10, placed: 6 };

test("an account's row balances: its records are those placed and those not placed together", () => {
  const made = accountRow({ ...row, notPlaced: { unread: 3, 'off-course': 1, empty: 0 } });
  // Its reasons in their one order, a reason with none left out.
  assert.deepEqual(made.notPlaced, { 'off-course': 1, unread: 3 });
  assert.ok(Object.isFrozen(made) && Object.isFrozen(made.notPlaced));
  assert.deepEqual(unreadTable('palettes', 'M 0x2000', 7).notPlaced, { unread: 7 });
  // A row that does not balance, or counts no whole number of records, cannot be made.
  assert.throws(() => accountRow({ ...row, notPlaced: { unread: 3 } }), Error);
  assert.throws(() => accountRow({ ...row, notPlaced: { unread: 5 } }), Error);
  assert.throws(() => accountRow({ ...row, records: 4.5, placed: 4.5 }), Error);
  assert.throws(() => accountRow({ ...row, placed: 12, notPlaced: { empty: -2 } }), Error);
});

test("an account's reasons are the six every original shares", () => {
  assert.deepEqual(NOT_PLACED_REASONS, ['off-course', 'moving', 'effect', 'hud', 'empty', 'unread']);
  for (const reason of NOT_PLACED_REASONS) accountRow({ ...row, notPlaced: { [reason]: 4 } });
  assert.throws(() => accountRow({ ...row, notPlaced: { hidden: 4 } }), Error);
});

test('a record placed is one an output came from: one left out shows, one in two outputs counts once', () => {
  const table = { table: 'boards', read: 'S 0x0854' };
  // Three alike boards: the first in two outputs, the second in none, the third a picture that draws nothing.
  const records = [{ kind: 1 }, { kind: 1 }, { kind: 1 }];
  const placed = new Set([records[0], records[0], { kind: 1 }]);
  const row = recordsRow({ ...table, records, placed, rest: (r) => (r === records[2] ? 'empty' : 'unread') });
  assert.deepEqual([row.records, row.placed, row.notPlaced], [3, 1, { empty: 1, unread: 1 }]);
  assert.equal(row.whole, undefined);
  assert.equal(wholeTable('stripes', 'S 0xC36', 8).whole, true);
});

/** POLE POSITION II's second program with `bytes` its panorama's shapes, at its end. */
const secondProgram = (bytes) => {
  const second = new Uint8Array(0x400 + bytes.length);
  const { put } = writer(second);
  put(0x02ee, [0x210b, 0x0400]);
  put(0x0330, [0x20b0, 0xa9b0, 0x20b8, 0xa9b0, 0xa687, 0xe603, 0x2f50, 0xa951]);
  put(0x034a, [0x060e, 0x1f1f, 0x8166, 0x8165]);
  second.set(bytes, 0x400);
  return { second };
};

test('a panorama shape on the hidden rows alone shows nothing, and shapes that do not end are refused', () => {
  // Column 1's top row alone; column 2 from its row 2 (two rows skipped).
  const shapes = [1, 0x12, 0x81, 0, 2, 0x12, 0x02, 0x82, 0];
  const read = readPanoramaShapes(secondProgram([...shapes, 0]));
  assert.deepEqual(read, [
    { tiles: [{ place: 16, word: 0x1281 }], shows: false },
    { tiles: [{ place: 34, word: 0x1282 }], shows: true },
  ]);
  assert.throws(() => readPanoramaShapes(secondProgram(shapes)), /do not end/);
});
