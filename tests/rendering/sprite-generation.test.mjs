import assert from 'node:assert/strict';
import test from 'node:test';
import { generationInput } from '../../tools/graphics/sprite-generation.ts';

test("a guide shows its ground line whole wherever the base point stands, on the picture's edge too (T34)", () => {
  const [width, height] = [512, 256];
  const rows = (anchorY) => {
    const frame = { width, height, anchorX: 20, anchorY, indices: Array(width * height).fill(0) };
    const { guide, input } = generationInput(frame, [0], []);
    assert.ok(input.pixels.every((pixel) => pixel === 0));
    // Far from the base point's own mark, the ground line alone.
    return Array.from({ length: guide.height }, (_, y) => y).filter((y) => guide.pixels[(y + 1) * guide.width - 1]);
  };
  assert.deepEqual([-0.5, 99.5, 255.5].map(rows), [[0], [200], [511]]);
});
