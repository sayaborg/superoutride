import assert from 'node:assert/strict';
import test from 'node:test';
import { drawCeilingRows } from '../../src/view/course-ceiling.js';
import { horizonY } from '../../src/view/projection.js';

// Screen y grows downward. A ceiling is seen from below alone, so its rows are drawn only above the horizon on screen
// (y < horizonY): one at the horizon's row or below it is not drawn.
const target = { width: 4, height: 240, pixels: new Uint16Array(4 * 240) };

/**
 * The display rows painted, and the y returned, for a terrain row centred at 110 whose ceiling lies at 100.5 (9.5 above
 * it), after a farther row's ceiling at 110, under a horizon at `horizon`.
 */
function paint(horizon) {
  const camera = { centerY: horizon, focalLength: 95, pitch: 0 };
  assert.equal(horizonY(camera), horizon);
  const rows = [];
  const ceiling = { height: 1, color: { sampleSpan: (_pixels, offset) => rows.push(offset / target.width) } };
  const returned = drawCeilingRows(target, ceiling, { d: 10, s: 0, y: 109.5 }, camera, 110, null, null);
  return { rows, returned };
}

test('a ceiling is drawn above the horizon on screen and not at it or below it', () => {
  const drawn = paint(120);
  assert.deepEqual(drawn.rows, [100, 101, 102, 103, 104, 105, 106, 107, 108, 109]);
  assert.equal(drawn.returned, 100.5);
  for (const horizon of [100.5, 90]) {
    const { rows, returned } = paint(horizon);
    assert.deepEqual(rows, [], `horizon ${horizon}`);
    assert.ok(Number.isNaN(returned), `horizon ${horizon}`);
  }
});
