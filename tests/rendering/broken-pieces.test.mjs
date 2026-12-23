import assert from 'node:assert/strict';
import test from 'node:test';
import { brokenPieces, pieceCount, MOST_PIECES } from '../../src/image/broken-pieces.js';
import { piecePlates } from '../../src/image/piece-plates.js';
import { readCourseImage, SPRITE_SOURCE_TEXELS_PER_METER } from '../../src/image/sprite.js';

/** A picture `width` by `height` whose opaque texels `opaque(x, y)` names, in slot `slot(x, y)`. */
const picture = (width, height, opaque, slot = () => 1, extend) =>
  readCourseImage({
    format: 'superoutride.course-image',
    version: 10,
    name: 'fixture',
    width,
    height,
    anchorX: (width - 1) / 2,
    ...(extend && { extend }),
    defaultPalette: 'p',
    palettes: { p: { colors: Array.from({ length: 16 }, (_, i) => i) } },
    indices: Array.from({ length: width * height }, (_, i) => {
      const [x, y] = [i % width, Math.floor(i / width)];
      return opaque(x, y) ? slot(x, y) : 0;
    }),
  });

/** Each piece's texels where they lie in its picture: `x,y` keys, and their slots. */
const texelsOf = (image, { pictures, bodies }, k) => {
  const { width, height, pattern } = pictures[k].levels[0];
  const metre = SPRITE_SOURCE_TEXELS_PER_METER;
  const left = image.anchorX + bodies[k].across * metre - (width - 1) / 2;
  const top = image.anchorY - bodies[k].up * metre - height + 0.5;
  const texels = new Map();
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const slot = pattern.indexAt(y * width + x);
      if (slot) texels.set(`${Math.round(left + x)},${Math.round(top + y)}`, slot);
    }
  return texels;
};

test('a picture breaks into its count of pieces that hold each of its texels once, in place', () => {
  // A ring with a hole and a separate dot: every texel in one piece, each piece's texels where they were.
  const image = picture(
    60,
    50,
    (x, y) => (Math.hypot(x - 25, y - 25) < 22 && Math.hypot(x - 25, y - 25) > 8) || (x > 54 && y < 4),
    (x, y) => 1 + ((x + y) % 15),
  );
  const pieces = brokenPieces(image);
  const all = new Map();
  for (const k of pieces.pictures.keys())
    for (const [key, slot] of texelsOf(image, pieces, k)) {
      assert.ok(!all.has(key), `${key} in two pieces`);
      all.set(key, slot);
    }
  const { width, height, pattern } = image.levels[0];
  let opaque = 0;
  for (let i = 0; i < width * height; i++)
    if (pattern.indexAt(i)) {
      opaque++;
      assert.equal(all.get(`${i % width},${Math.floor(i / width)}`), pattern.indexAt(i));
    }
  assert.equal(all.size, opaque);
  assert.deepEqual([pieces.pictures.length, pieces.bodies.length], Array(2).fill(pieceCount(opaque)));
  assert.ok(pieces.bodies.length > 1 && pieces.bodies.length <= MOST_PIECES);
  // The same picture breaks the same way.
  assert.deepEqual(brokenPieces(picture(60, 50, (x, y) => all.has(`${x},${y}`))).bodies, pieces.bodies);
});

test("the pieces' shares sum to the whole and their centres, weighed by them, to its centre", () => {
  const image = picture(41, 70, (x, y) => (x * 7 + y * 3) % 11 !== 0 && y > x / 3);
  const pieces = brokenPieces(image).bodies;
  assert.ok(pieces.length > 2);
  const sum = (f) => pieces.reduce((total, piece) => total + f(piece), 0);
  assert.ok(Math.abs(sum((p) => p.share) - 1) < 1e-12);
  // So pieces moving apart by their centres' places keep the object's momentum.
  assert.ok(Math.abs(sum((p) => p.share * p.centreAcross)) < 1e-12);
  assert.ok(Math.abs(sum((p) => p.share * p.centreUp)) < 1e-12);
});

test('a piece and its plates end at their own columns, though their picture continues sideways', () => {
  // Its left columns repeat outward; a repeated column of the piece cut from it would read another row's texels.
  const image = picture(
    30,
    20,
    (x) => x >= 10 && x < 20,
    (x, y) => 1 + ((x + y) % 15),
    { left: 30, right: 10 },
  );
  for (const piece of brokenPieces(image).pictures)
    for (const drawn of [piece, ...piecePlates(piece, 'p')]) assert.equal(drawn.extend, undefined);
});

test('a small picture breaks into fewer pieces, the smallest one whole', () => {
  assert.equal(pieceCount(1), 1);
  assert.equal(pieceCount(100), 1);
  assert.equal(pieceCount(12 ** 2 * 64), MOST_PIECES);
  assert.equal(brokenPieces(picture(3, 3, () => true)).bodies.length, 1);
});
