import assert from 'node:assert/strict';
import test from 'node:test';
import { TACHOMETER, TACHOMETER_PATTERNS, TACHOMETER_TILES, tachometerTiles } from '../../src/image/tachometer.js';

test('the tachometer’s shared tables cannot be written by a reader', () => {
  const frozen = (value) =>
    typeof value !== 'object' || value === null || (Object.isFrozen(value) && Object.values(value).every(frozen));
  for (const table of [TACHOMETER, TACHOMETER_PATTERNS, TACHOMETER_TILES]) assert.ok(frozen(table));
  for (const fuelCut of [false, true])
    for (let lit = 0; lit <= TACHOMETER.bars; lit++) assert.ok(frozen(tachometerTiles(lit, fuelCut)), `${lit} lit`);
});
