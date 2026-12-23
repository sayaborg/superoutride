import assert from 'node:assert/strict';
import test from 'node:test';
import { bandBoards } from '../../tools/originals/shared/band-boards.ts';

const palettes = [{ name: 'p000', colors: Array.from({ length: 16 }, (_, k) => k) }];
/** A picture 12 columns wide: its band's 4 either side of its own 4, the band's first row clear. */
const source = (band) => {
  const rows = [
    [0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0],
    [...band, 1, 2, 2, 1, ...band],
    [...band, 1, 2, 2, 1, ...band],
  ];
  return { width: 12, height: 3, pixels: Uint8Array.from(rows.flat()) };
};
const board = (picture, sides = 'both', clear = false) =>
  bandBoards(
    'thing',
    picture,
    { body: picture.pixels, base: picture.height - 1 },
    [4, 8],
    6,
    { across: 1, down: 1 },
    palettes,
    sides,
    clear,
  );

test('a picture continues by its band beyond it each way, the left one mirrored, its base point its own', () => {
  const { image, pictureWidth } = board(source([5, 6, 7, 8]));
  assert.deepEqual(
    [image.width, image.height, image.anchorX, image.extend, pictureWidth],
    [12, 3, 5.5, { left: 4, right: 4 }, 4],
  );
  assert.deepEqual(image.indices, [
    ...[0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0],
    ...[8, 7, 6, 5, 1, 2, 2, 1, 5, 6, 7, 8],
    ...[8, 7, 6, 5, 1, 2, 2, 1, 5, 6, 7, 8],
  ]);
});

test('a band of one side continues that side alone, its own columns', () => {
  const right = board(source([5, 6, 7, 8]), 'right').image;
  assert.deepEqual([right.width, right.anchorX, right.extend], [8, 1.5, { right: 4 }]);
  const left = board(source([5, 6, 7, 8]), 'left').image;
  assert.deepEqual([left.width, left.anchorX, left.extend], [8, 5.5, { left: 4 }]);
  assert.deepEqual(left.indices.slice(8, 16), [5, 6, 7, 8, 1, 2, 2, 1]);
});

test('a band with a clear pixel is refused, as a band fills its plane', () => {
  assert.throws(() => board(source([5, 0, 7, 8])), /thing's band has a hole/);
});

test('a clear band keeps its clear pixels', () => {
  const { image } = board(source([5, 0, 7, 8]), 'both', true);
  assert.deepEqual(image.indices.slice(12, 24), [8, 7, 0, 5, 1, 2, 2, 1, 5, 0, 7, 8]);
});
