import assert from 'node:assert/strict';
import test from 'node:test';
import { compileTilePicture } from '../../src/image/tile-picture.js';

/** A picture of `tiles` over two patterns, the first of index 1 throughout and the second clear in its last pixel. */
const picture = (tiles) =>
  compileTilePicture({
    format: 'superoutride.tile-picture',
    version: 1,
    name: 'sky',
    columns: tiles.length,
    patterns: [{ indices: Array(64).fill(1) }, { indices: [...Array(63).fill(1), 0] }],
    palettes: [Array(16).fill(0x7fff)],
    tiles: tiles.map((pattern) => [pattern, 0]),
  });

test('a picture is opaque where every pixel it shows is colored, whatever patterns it shows nowhere', () => {
  assert.equal(picture([0, 0]).opaque, true);
  assert.equal(picture([0, 1]).opaque, false);
  // Placed whole over its own columns and rows it shows no clear tile; in a wider picture it does.
  assert.equal(picture([0, 0]).placed(2, 1, 0, 0).opaque, true);
  assert.equal(picture([0, 0]).placed(3, 1, 0, 0).opaque, false);
});
