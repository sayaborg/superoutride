import assert from 'node:assert/strict';
import test from 'node:test';
import { drawCourseMap } from '../../src/view/course-map.js';
import { createLogicalFrame } from '../../src/view/display-scale.js';

const box = { x: 40, y: 30, width: 97, height: 65 };
const colors = { line: 1, core: 2, start: 3, checkpoint: 4, arrow: 5, outline: 6 };
const draw = (centreline, direction) => {
  const frame = createLogicalFrame();
  drawCourseMap(
    frame,
    { centreline, start: { point: centreline[0], direction }, checkpoints: [centreline.at(-1)] },
    box,
    colors,
  );
  return frame;
};

test('a map is drawn within its box, its arrowhead at any edge too', () => {
  let drawn = 0;
  // Straight routes and turns about a corner, their starts and arrowheads along every edge.
  for (let turn = 0; turn < 16; turn++) {
    const [east, north] = [Math.cos((turn * Math.PI) / 8), Math.sin((turn * Math.PI) / 8)];
    for (const bend of [0, 1, -1]) {
      const at = (along, aside) => ({ east: east * along - north * aside, north: north * along + east * aside });
      const frame = draw([at(0, 0), at(20, 0), at(20, 100 * bend)], { east, north });
      for (let y = 0; y < frame.height; y++)
        for (let x = 0; x < frame.width; x++) {
          if (frame.getPixel(x, y) === 0) continue;
          drawn++;
          assert.ok(x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height, `(${x}, ${y})`);
        }
    }
  }
  assert.ok(drawn > 0);
});

test('a map of the longest route a course may have is drawn', () => {
  const centreline = Array.from({ length: 300_000 }, (_, i) => ({ east: i * 4, north: Math.sin(i / 1000) * 900 }));
  assert.ok(draw(centreline, { east: 1, north: 0 }).pixels.includes(colors.core));
});
