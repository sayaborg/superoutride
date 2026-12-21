import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { readVehicleSpriteSetDocument } from '../../src/vehicle/vehicle-sprite-library.js';

// A picture's rows are read digit by digit into its pattern: `0`–`9` and `a`–`f` are its symbols, and a row with any
// other character, or of another length, is refused at its own path.
const delivered = JSON.parse(
  readFileSync(new URL('../../dist/delivery/sprites/morris-850-1960.json', import.meta.url)),
);
const size = (document) => document.pictures[0].sizes[0];

test("a picture's rows become its pattern's symbols, digit by digit", () => {
  const { rows, width } = size(delivered);
  const y = rows.findIndex((row) => /[1-9a-f]/.test(row));
  const { pattern } = readVehicleSpriteSetDocument(delivered, 'morris-850-1960').set.pictures[0][0].sizes[0];
  for (let x = 0; x < width; x++) assert.equal(pattern.indexAt(y * width + x), parseInt(rows[y][x], 16));
});

test('a row of another character or length is refused at its path', () => {
  for (const change of [(row) => 'A' + row.slice(1), (row) => 'g' + row.slice(1), (row) => row.slice(1)]) {
    const document = structuredClone(delivered);
    size(document).rows[3] = change(size(document).rows[3]);
    assert.throws(() => readVehicleSpriteSetDocument(document, 'morris-850-1960'), {
      code: 'invalid_value',
      path: '/pictures/0/sizes/0/rows/3',
    });
  }
});
