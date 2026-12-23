import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseMapGrid, rasterizeRibbons, ribbonSides } from '../../tools/course-viewer/map-grid.ts';
import { solveStripes } from '../../tools/course-viewer/map-stripes.ts';
import { finerWalls, solveTerrain } from '../../tools/course-viewer/map-terrain.ts';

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

test('a narrow map settles, and turned a quarter turn is the same map turned', () => {
  // A quarter turn takes (x, z) to (z, -x): a node's place along x becomes its place along z, counted back.
  const turned = (one) => one.map((_, i, all) => (i % 6 > 3 ? all[i] : i % 2 ? -all[i - 1] : all[i + 1]));
  const roads = [ribbon(-12, -90, -12, 90, (s) => 8 * Math.sin(s / 40)), ribbon(12, -90, 12, 90, () => 9)];
  // At 17 m the roads' 34 m are three nodes across, the middle one between them.
  for (const spacing of [1, 3, 17]) {
    const solve = (ribbons) => {
      const grid = chooseMapGrid(ribbons, spacing, 0);
      const { low, count } = rasterizeRibbons(grid, ribbons);
      const parameters = { tension: 0.3, lambda: 1, wall: 1 };
      return { grid, ...solveTerrain({ ...grid, low, count, sides: ribbonSides(grid, ribbons) }, parameters) };
    };
    const map = solve(roads),
      other = solve(roads.map(turned));
    const { nx, nz } = map.grid;
    assert.deepEqual([other.grid.nx, other.grid.nz], [nz, nx]);
    assert.deepEqual([map.unsettled, other.unsettled], [[], []], `${spacing} m`);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const [h, k] = [map.heights[j * nx + i], other.heights[(nx - 1 - i) * nz + j]];
        assert.ok(Math.abs(h - k) < 0.01, `${spacing} m, node ${i}, ${j}: ${h} and ${k}`);
      }
  }
});

test('the held road stays at its height beside a wall, on a grid of any size', () => {
  // Every node on the road, half of them 2 m up: the least E parts the halves by a wall of 1.5 m and moves no node.
  for (const n of [4, 8, 33, 34, 40]) {
    const half = n >> 1;
    const low = Float32Array.from({ length: n * n }, (_, k) => (k % n < half ? 0 : 2));
    const sides = {
      codes: Int32Array.from({ length: n }, (_, j) => 2 * (j * n + half - 1)),
      fraction: new Float32Array(n).fill(0.5),
      length: new Float32Array(n).fill(8),
    };
    const problem = { nx: n, nz: n, spacing: 8, low, count: new Uint8Array(n * n).fill(1), sides };
    const terrain = solveTerrain(problem, { tension: 1, lambda: 1, wall: 1 / 8 });
    assert.deepEqual(terrain.unsettled, [], `${n}`);
    assert.deepEqual(terrain.heights, low, `${n}`);
    assert.ok(
      terrain.walls.every((wall) => Math.abs(wall - 1.5) < 1e-3),
      `${n}: ${terrain.walls[0]}`,
    );
  }
});

test('a road narrower than the coarse grid gives its stripes to the land about it, wherever it lies', () => {
  const grid = { x0: 0, z0: 0, spacing: 2, nx: 65, nz: 65 };
  // Bands 8 m long along each side, one pair of colors.
  const bands = [0, 1].flatMap((side) =>
    Array.from({ length: 16 }, (_, i) => [side, 8 * i, 8 * i + 8, i % 2 ? Math.PI / 2 : -Math.PI / 2, 16, 0]).flat(),
  );
  for (let z = 4; z < 20; z += 2) {
    const road = Float64Array.of(0, z + 8, 0, z, 0, 0, 128, z + 8, 128, z, 0, 128);
    const { omega, pairs } = solveStripes(grid, [road], [Float64Array.from(bands)]);
    for (let k = 0; k < grid.nx * grid.nz; k++) {
      const wave = Math.hypot(omega[2 * k], omega[2 * k + 1]);
      assert.ok(Math.abs(wave - (2 * Math.PI) / 16) < 1e-3, `road at ${z} m, node ${k}: ${wave}`);
      assert.ok(Math.abs(pairs[4 * k + 2] - 1) < 1e-3, `road at ${z} m, node ${k}: ${pairs[4 * k + 2]}`);
    }
  }
});

test("the pairs of colors are numbered as far as they lie on the grid, whatever their number among the bands'", () => {
  const grid = { x0: 0, z0: 0, spacing: 2, nx: 65, nz: 65 };
  const road = Float64Array.of(0, 72, 0, 56, 0, 0, 128, 72, 128, 56, 0, 128);
  // Two pairs a half of the road each, past any 16-bit number, and one on a band between two rows of nodes.
  const band = (start, end, pair) => [0, 1].map((side) => [side, start, end, Math.PI / 2, 16, pair]);
  const bands = [band(0, 60.5, 40000), band(60.5, 61.5, 7), band(61.5, 128, 50000)];
  const { pairs, kept } = solveStripes(
    grid,
    [road],
    [Float64Array.from([0, 1].flatMap((side) => bands.flatMap((b) => b[side])))],
  );
  assert.deepEqual(kept, [40000, 50000]);
  const near = (i, j) => [...pairs.subarray(4 * (j * grid.nx + i), 4 * (j * grid.nx + i) + 1)];
  assert.deepEqual([near(4, 32), near(60, 32), near(4, 2), near(60, 2)], [[0], [1], [0], [1]]);
});

test("a finer wall starts from the walls beside it, never from the far side of the grid's next row", () => {
  // A 9 by 9 grid and its 5 by 5 coarser one: a side near the finer's right edge, and the coarser's at a left edge.
  const side = (nx, i, j, axis, fraction) => ({ codes: Int32Array.of(2 * (j * nx + i) + axis), fraction: [fraction] });
  for (const [far, fine] of [
    [side(5, 0, 1, 0, 0), side(9, 7, 0, 0, 1)],
    [side(5, 0, 1, 1, 0), side(9, 8, 0, 1, 0)],
  ])
    assert.deepEqual([...finerWalls(far, Float64Array.of(3), 5, fine, 9)], [0]);
  assert.deepEqual([...finerWalls(side(5, 3, 0, 0, 1), Float64Array.of(3), 5, side(9, 7, 0, 0, 1), 9)], [3]);
});
