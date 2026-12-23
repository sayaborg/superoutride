import assert from 'node:assert/strict';
import test from 'node:test';
import { Profile } from '../../src/course/geometry/profile.js';
import { generateTerrainLines } from '../../src/view/terrain-line.js';
import { reverseRoad } from '../../src/view/reversed-view.js';

// A straight road along +z under the profile `height`.
const straight = (height) => ({
  coordinates: {
    toWorld: (s, l, out = {}) => Object.assign(out, { x: l, z: s, s, l, heading: 0, segmentIndex: 0 }),
    forwardEnd: (start, end) => end,
  },
  height,
});
const EYE = 2,
  LENGTH = 400;
/** The ground rows of a level camera `EYE` above height 0 at the road's station `s`, `back` looking back, in a frame `height` rows high, to depth `dMax`. */
function rows(profile, s, back, height, dMax = 200) {
  const road = straight(profile),
    seen = back ? reverseRoad(road) : road;
  const camera = {
    ...{ x: 0, y: EYE, z: s, yaw: back ? Math.PI : 0, pitch: 0, s: back ? -s : s },
    ...{ focalLength: 240, centerX: 160, centerY: 120, ...(back && { reversed: true }) },
  };
  return generateTerrainLines(
    // The reversed plan's end of view is not what is tested here.
    { coordinates: { toWorld: seen.coordinates.toWorld, forwardEnd: (start, end) => end } },
    camera,
    {
      extent: back ? { start: -LENGTH, end: 0 } : { start: 0, end: LENGTH },
      screenHeight: 240,
      dMin: 2.5,
      dMax,
      height: seen.height,
    },
    height,
  ).lines.map((line) => ({ y: line.y, d: line.d }));
}

test('a grade seam drawn on a row’s centre gives that row once, either way, at every grade and fineness', () => {
  for (const back of [false, true])
    for (const k of [1, 2, 3, 4.5])
      for (const row of [126, 127, 131, 140])
        for (const grade of [0.01, -0.01, 0.12, 0, -0.004]) {
          // The seam of a level road and one of `grade` beyond it, at the depth whose row is `row`'s centre.
          const y = Math.floor(row * k),
            d = (240 * EYE) / ((y + 0.5) / k - 120),
            s = back ? 300 : 0;
          const seam = back ? s - d : s + d,
            rise = grade * (LENGTH - seam),
            fall = grade * seam;
          const knots = back
            ? [
                { s: 0, y: fall, curveLength: 0 },
                { s: seam, y: 0, curveLength: 0 },
                { s: LENGTH, y: 0, curveLength: 0 },
              ]
            : [
                { s: 0, y: 0, curveLength: 0 },
                { s: seam, y: 0, curveLength: 0 },
                { s: LENGTH, y: rise, curveLength: 0 },
              ];
          const lines = rows(new Profile(LENGTH, knots), s, back, 240 * k);
          const what = `back ${back}, k ${k}, row ${y}, grade ${grade}`;
          const at = lines.filter((line) => Math.abs(line.d - d) < 1e-6);
          assert.deepEqual(
            at.map((line) => line.y),
            [y],
            what,
          );
          // Every row from the seam's down to the frame's foot is the level road's, once.
          const near = lines.filter((line) => line.d < d + 1e-6).map((line) => line.y);
          assert.deepEqual(
            near,
            Array.from({ length: 240 * k - y }, (_, i) => y + i),
            what,
          );
        }
});

test('a level road reaches the frame’s last row at every scene frame’s size', () => {
  const level = new Profile(LENGTH, [
    { s: 0, y: 0, curveLength: 0 },
    { s: LENGTH, y: 0, curveLength: 0 },
  ]);
  for (let m = 80; m <= 320; m++) {
    const drawn = rows(level, 0, false, 3 * m).map((line) => line.y);
    assert.equal(drawn.at(-1), 3 * m - 1, `m ${m}`);
    assert.deepEqual(
      drawn,
      Array.from(drawn, (_, i) => drawn[0] + i),
      `m ${m}`,
    );
  }
});

test('a road over crests and dips is met by each row’s centre as often as its drawn height passes it', () => {
  const profile = new Profile(LENGTH, [
    { s: 0, y: 0, curveLength: 0 },
    { s: 40, y: 1.5, curveLength: 40 },
    { s: 90, y: -1, curveLength: 30 },
    { s: 150, y: 4, curveLength: 0 },
    { s: LENGTH, y: -12, curveLength: 0 },
  ]);
  for (const back of [false, true])
    for (const k of [1, 3]) {
      const s = back ? 170 : 5;
      const counts = new Array(240 * k).fill(0);
      for (const line of rows(profile, s, back, 240 * k)) counts[line.y]++;
      const drawn = (d) => 120 - (240 * (profile.sample(back ? s - d : s + d) - EYE)) / d;
      const passes = new Array(240 * k).fill(0);
      const near = 2.5,
        far = back ? s : 200,
        steps = 400_000;
      let before = drawn(near) * k - 0.5;
      for (let i = 1; i <= steps; i++) {
        const now = drawn(near + ((far - near) * i) / steps) * k - 0.5;
        for (let y = Math.max(0, Math.ceil(Math.min(before, now))); y < Math.max(before, now) && y < 240 * k; y++)
          passes[y]++;
        before = now;
      }
      assert.deepEqual(counts, passes, `back ${back}, k ${k}`);
    }
});

test('a visible end drawn on a row’s centre gives that row once, whether a seam lies before it or not', () => {
  // A level road's depth d is drawn 240 × EYE / d below row 120: these on the centre of a row at fineness k.
  for (const [k, d, row] of [
    [1, 192, 122],
    [1, 64, 127],
    [2, 128, 247],
  ])
    for (const seam of [null, d / 2, d])
      for (const back of [false, true]) {
        const s = back ? 300 : 0;
        const knots = [0, ...(seam === null ? [] : [back ? s - seam : seam]), LENGTH];
        const level = {
          knots: knots.map((at) => ({ s: at, y: 0, curveLength: 0 })),
          sampleDifferential: (at, out = {}) => Object.assign(out, { y: 0, dYdS: 0 }),
        };
        const lines = rows(level, s, back, 240 * k, d);
        const expected = Array.from({ length: 240 * k - row }, (_, i) => row + i);
        assert.deepEqual(
          lines.map((line) => line.y),
          expected,
          `depth ${d}, seam ${seam}, back ${back}`,
        );
        assert.equal(lines[0].d, d);
      }
});
