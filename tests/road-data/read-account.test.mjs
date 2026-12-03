import assert from 'node:assert/strict';
import test from 'node:test';
import { accountRow, NOT_PLACED_REASONS, unreadTable } from '../../tools/road-data/shared/read-account.ts';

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
