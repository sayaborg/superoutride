import assert from 'node:assert/strict';
import test from 'node:test';
import { piecePlates, plateStep, PLATE_STEPS } from '../../src/image/piece-plates.js';
import { readCourseImage } from '../../src/image/sprite.js';

// A 3-by-4 piece: rows of slots 1, 2, 3, 4 (slot k's colour is k * 3, so slot 1 is the darkest), its top-left texel
// clear.
const piece = readCourseImage({
  format: 'superoutride.course-image',
  version: 10,
  name: 'fixture',
  width: 3,
  height: 4,
  anchorX: 1,
  defaultPalette: 'p',
  palettes: {
    p: { colors: Array.from({ length: 16 }, (_, i) => i * 3) },
    // Other colours, of which the darkest is the same slot's; and the first of two equally dark ones counts.
    dimmed: { colors: Array.from({ length: 16 }, (_, i) => (i === 2 ? 1 : i)) },
    // The same slots the other way about: slot 4 is the darkest.
    turned: { colors: Array.from({ length: 16 }, (_, i) => (i ? 31 - i : 0)) },
  },
  indices: Array.from({ length: 12 }, (_, i) => (i === 0 ? 0 : Math.floor(i / 3) + 1)),
});
const rowsOf = (image) => {
  const { width, height, pattern } = image.levels[0];
  return Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x) => pattern.indexAt(y * width + x)),
  );
};

test('a plate is seen at its steps: its face, shrinking over its edge, then its back', () => {
  const steps = piecePlates(piece, 'p');
  assert.equal(steps.length, PLATE_STEPS);
  assert.equal(piecePlates(piece, 'p'), steps, 'baked once');
  // Face on: the piece itself.
  assert.deepEqual(rowsOf(steps[0]), rowsOf(piece));
  // Nearest edge on: a row of its face over its edge, a texel high, in the darkest colour it uses, under every column
  // it covers.
  const middle = steps.map((s) => s.height).indexOf(Math.min(...steps.map((s) => s.height)));
  assert.deepEqual(rowsOf(steps[middle]), [
    [3, 3, 3],
    [1, 1, 1],
  ]);
  // Back on: the face upside down.
  assert.deepEqual(rowsOf(steps[PLATE_STEPS - 1]), rowsOf(piece).reverse());
  for (const [k, step] of steps.entries()) {
    assert.equal(step.width, piece.width);
    assert.equal(step.anchorX, piece.anchorX);
    assert.equal(step.anchorY, step.height - 0.5, `step ${k} stands on its bottom edge`);
    const theta = (k / (PLATE_STEPS - 1)) * Math.PI;
    const edge = Math.abs(Math.sin(theta)) >= 0.5 ? 1 : 0;
    assert.ok(
      Math.abs(step.height - edge - piece.height * Math.abs(Math.cos(theta))) <= 0.5 + (edge ? 0 : 1),
      `step ${k}`,
    );
  }
});

test("a plate's edge is the darkest colour it uses in its own palette, not in its picture's default one", () => {
  const edge = (palette) => rowsOf(piecePlates(piece, palette).find((step) => step.height < piece.height)).at(-1);
  assert.deepEqual(edge('p'), [1, 1, 1]);
  assert.deepEqual(edge('turned'), [4, 4, 4]);
});

test('palettes share what they do not change: every shadow, every step without its edge, and all where their darkest is one slot', () => {
  const [first, turned] = ['p', 'turned'].map((palette) => piecePlates(piece, palette));
  assert.equal(piecePlates(piece, 'dimmed'), first);
  assert.notEqual(turned, first);
  let edged = 0;
  for (const [k, step] of turned.entries()) {
    assert.equal(step.levels[0].shadow, first[k].levels[0].shadow, `step ${k}`);
    if (step === first[k]) continue;
    edged++;
    assert.notDeepEqual(rowsOf(step).at(-1), rowsOf(first[k]).at(-1), `step ${k}`);
  }
  assert.ok(edged > 0 && edged < PLATE_STEPS);
});

test('the step nearest an angle reads a turn either way, and whole turns', () => {
  assert.equal(plateStep(0), 0);
  assert.equal(plateStep(Math.PI), PLATE_STEPS - 1);
  assert.equal(plateStep(-Math.PI), PLATE_STEPS - 1);
  assert.equal(plateStep(Math.PI / 2), Math.round((PLATE_STEPS - 1) / 2));
  assert.equal(plateStep(0.3), plateStep(-0.3));
  assert.equal(plateStep(0.3 + 2 * Math.PI), plateStep(0.3));
});
