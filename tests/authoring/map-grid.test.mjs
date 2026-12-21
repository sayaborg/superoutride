import assert from 'node:assert/strict';
import test from 'node:test';
import { chooseMapGrid, ribbonSides } from '../../tools/course-viewer/map-grid.ts';

/** A straight ribbon `w` either side of its line, 50 m long, along z or (turned) along x, moved by `dx`, `dz`. */
function ribbon(w, turned = false, dx = 0, dz = 0) {
  const point = (across, along) => (turned ? [along + dx, across + dz] : [across + dx, along + dz]);
  return Float64Array.of(...point(-w, 0), ...point(w, 0), 10, 0, ...point(-w, 50), ...point(w, 50), 10, 50);
}

test("a ribbon's two sides are found alike, on grid nodes or between them", () => {
  for (const w of [5.9, 6, 6.1])
    for (const turned of [false, true])
      for (const [dx, dz] of [
        [0, 0],
        [1, 0],
        [0.5, 0.5],
      ]) {
        const ribbons = [ribbon(w, turned, dx, dz)];
        const sides = ribbonSides(chooseMapGrid(ribbons, 2, 10), ribbons);
        assert.equal(sides.codes.length, 50, `w ${w}, turned ${turned}, moved ${dx}, ${dz}`);
      }
});
