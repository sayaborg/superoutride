import assert from 'node:assert/strict';
import test from 'node:test';

import { drawRivalMarker, markerWord, ordinal } from '../../src/view/rival-marker.js';

test('ordinals: st, nd and rd after 1, 2 and 3 but in 11 to 13 of each hundred, th otherwise', () => {
  assert.deepEqual(
    Array.from({ length: 30 }, (_, i) => ordinal(i + 1)),
    [
      ...['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'],
      ...['11th', '12th', '13th', '14th', '15th', '16th', '17th', '18th', '19th', '20th'],
      ...['21st', '22nd', '23rd', '24th', '25th', '26th', '27th', '28th', '29th', '30th'],
    ],
  );
  assert.deepEqual(
    Array.from({ length: 13 }, (_, i) => ordinal(i + 101)),
    [
      ...['101st', '102nd', '103rd', '104th', '105th', '106th', '107th', '108th', '109th', '110th'],
      ...['111th', '112th', '113th'],
    ],
  );
});

test("the marker reads RIVAL in a race of two and the opponent's ordinal in a race of more", () => {
  assert.equal(markerWord({ count: 2 }, 1), 'RIVAL');
  assert.equal(markerWord({ count: 2 }, 2), 'RIVAL');
  assert.equal(markerWord({ count: 3 }, 1), '1st');
  assert.equal(markerWord({ count: 16 }, 12), '12th');
});

test('the word stands centred over the arrow, the arrow centred over the picture, whatever its length', () => {
  const frame = { width: 320, height: 240 };
  for (const word of ['RIVAL', '1st', '12th']) {
    const stamps = [];
    drawRivalMarker(frame, { stamp: (_, x, y, line) => stamps.push({ x, y, line }) }, { x: 160, top: 100 }, word);
    const [over, arrow] = stamps;
    assert.equal(over.line, word);
    assert.equal(over.x + (word.length * 8) / 2, 160);
    assert.equal(arrow.x + 4, 160);
    assert.equal(arrow.y, over.y + 8);
  }
});
