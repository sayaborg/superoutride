import assert from 'node:assert/strict';
import test from 'node:test';
import { createLoadingScreen } from '../../src/shell/loading-screen.js';

test('LOADING draws its whole frame every frame, so a canvas that took another size while it stood shows it', () => {
  let shown = [];
  const frame = { clear: () => (shown = ['cleared']) };
  const text = { clear() {}, write: (_column, _row, line) => shown.push(line), draw() {} };
  const picture = { draw: () => shown.push('picture') };
  let canvas = null;
  const { screen } = createLoadingScreen(
    frame,
    text,
    () => (canvas = shown),
    picture,
    () => 0.5,
  );
  screen.render();
  const before = canvas;
  // The display takes another size, which clears its canvas; the progress stands still.
  canvas = null;
  screen.render();
  assert.deepEqual(canvas, before);
  assert.ok(before.includes('LOADING 50%'));
});
