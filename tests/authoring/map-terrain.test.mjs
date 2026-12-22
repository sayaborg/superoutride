import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseMapGrid, rasterizeRibbons, ribbonSides } from '../../tools/course-viewer/map-grid.ts';
import { solveTerrain } from '../../tools/course-viewer/map-terrain.ts';

/** A straight ribbon 5 m either side of its line from (x0, z0) to (x1, z1), at `height(s)` `s` metres along. */
function ribbon(x0, z0, x1, z1, height) {
  const length = Math.hypot(x1 - x0, z1 - z0);
  const [ax, az] = [(z1 - z0) / length, -(x1 - x0) / length];
  const out = [];
  for (let i = 0; i <= 40; i++) {
    const s = (length * i) / 40;
    const [x, z] = [x0 + ((x1 - x0) * i) / 40, z0 + ((z1 - z0) * i) / 40];
    out.push(x - 5 * ax, z - 5 * az, x + 5 * ax, z + 5 * az, height(s), s);
  }
  return Float64Array.from(out);
}

const COURSES = {
  'a bridge over a road': [
    ribbon(-80, 0, 80, 0, () => 0),
    ribbon(0, -80, 0, 80, (s) => 7 * Math.min(1, Math.max(0, 1 - (Math.abs(s - 80) - 30) / 50))),
  ],
  'two levels side by side': [ribbon(-80, -6, 80, -6, () => 0), ribbon(-80, 6, 80, 6, () => 6)],
};

test('the terrain settles at every spacing and lies at or below its ribbons, under any of its parameters', () => {
  for (const [name, ribbons] of Object.entries(COURSES))
    for (const parameters of [
      { tension: 0.3, lambda: 1, wall: 1 },
      { tension: 1, lambda: 0.1, wall: 4 },
    ]) {
      const grid = chooseMapGrid(ribbons, 2, 30);
      const { low, count } = rasterizeRibbons(grid, ribbons);
      const terrain = solveTerrain({ ...grid, low, count, sides: ribbonSides(grid, ribbons) }, parameters);
      const label = `${name}, ${JSON.stringify(parameters)}`;
      assert.deepEqual(terrain.unsettled, [], label);
      for (let k = 0; k < count.length; k++)
        if (count[k]) assert.ok(terrain.heights[k] <= low[k] + 1e-5, `${label}: node ${k} above its ribbon`);
    }
});

test('a grid with no node on the road gives no terrain, and a finer one the road its height', () => {
  const ribbons = [Float64Array.of(-5, 0, 5, 0, 8, 0, -5, 500, 5, 500, 8, 500)];
  const solve = (spacing) => {
    const grid = chooseMapGrid(ribbons, spacing, 100);
    const { low, count } = rasterizeRibbons(grid, ribbons);
    const parameters = { tension: 0.3, lambda: 1, wall: 1 };
    return solveTerrain({ ...grid, low, count, sides: ribbonSides(grid, ribbons) }, parameters);
  };
  assert.throws(() => solve(50), RangeError);
  assert.ok(solve(4).heights.every((height) => Math.abs(height - 8) < 0.01));
});
