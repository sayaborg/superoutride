import assert from 'node:assert/strict';
import test from 'node:test';
import { boardWidthRatio, pseudoProject } from '../../src/view/projection.js';
import { createCameraRig, updateCamera } from '../../src/view/camera.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { drawScaledSprite } from '../../src/view/sprite.js';
import { createPlacedShadow, placeShadow, shadowRowSpans } from '../../src/view/sprite-shadow.js';
import { SoftwareSurface } from '../../src/view/software-surface.js';

// A level, straight road heading `heading`: station s along it, lateral l to its right.
const straight = (heading) => ({
  coordinates: {
    toWorld(s, l, out) {
      out.x = s * Math.sin(heading) + l * Math.cos(heading);
      out.z = s * Math.cos(heading) - l * Math.sin(heading);
      out.s = s;
      out.l = l;
      out.heading = heading;
      return out;
    },
  },
});
const at = (heading, s, l, y = 0) => ({ ...straight(heading).coordinates.toWorld(s, l, {}), y });
// The player's camera behind a body at rest at station 100, lateral `l`, turned `theta` from the road.
const camera = (heading, theta, l) =>
  updateCamera(
    createCameraRig(),
    straight(heading),
    {
      x: 0,
      z: 0,
      yaw: heading + theta,
      course: { s: 100, l },
      renderY: 0,
      sprungPitch: 0,
      longitudinalSpeed: 0,
      lateralSpeed: 0,
    },
    CAMERA_DEFINITION,
    'FACING',
  );

test("a lying point goes where the ground's point beneath it goes as the camera turns: cos θ across and the camera's shear", () => {
  for (const heading of [0, 0.7])
    for (const l of [0, 1.5])
      for (const theta of [-Math.PI / 4, -Math.PI / 6, Math.PI / 12, Math.PI / 6, Math.PI / 4]) {
        const facing = camera(heading, 0, l),
          turned = camera(heading, theta, l);
        assert.equal(facing.groundShear, 0);
        // A board's base point on the road ahead, and the ground about it a picture drawn there covers.
        for (const [bs, bl] of [
          [106, l],
          [120, -3],
          [140, 5],
        ]) {
          const base0 = pseudoProject(at(heading, bs, bl), facing),
            base = pseudoProject(at(heading, bs, bl), turned);
          for (const [ds, dl] of [
            [-1.5, 0.5],
            [-0.5, -2],
            [2, 1],
          ]) {
            const p0 = pseudoProject(at(heading, bs + ds, bl + dl), facing),
              p = pseudoProject(at(heading, bs + ds, bl + dl), turned);
            const expected =
              base.x + boardWidthRatio(heading, turned) * (p0.x - base0.x) + turned.groundShear * (p0.y - base0.y);
            assert.ok(Math.abs(p.y - p0.y) < 1e-9);
            assert.ok(Math.abs(p.x - expected) < 1e-9, `θ ${theta}: ${p.x} ≠ ${expected}`);
          }
        }
      }
});

// A 16 × 24 texel picture anchored in its middle row, its shadow the same frame.
const WIDTH = 16,
  HEIGHT = 24;
const frame = {
  width: WIDTH,
  height: HEIGHT,
  anchorX: (WIDTH - 1) / 2,
  anchorY: HEIGHT / 2,
  pattern: { indexAt: (i) => 1 + ((i % WIDTH) >> 3) },
};
const asset = Object.freeze({
  name: 'lying',
  lies: true,
  levels: [{ ...frame, paletteRgb555: [0, 1, 2], shadow: frame }],
});
// Ground rows down the screen, farther above.
const terrain = Array.from({ length: 240 }, (_, y) => ({ y, d: 300 - y, away: false }));

test('a picture lying on the ground and its shadow take one shear about the same row', () => {
  const x = 160.3,
    y = 150.6,
    ppm = 120,
    shear = 0.4;
  const rows = (s) => {
    const surface = new SoftwareSurface(320, 240);
    surface.clear(0);
    drawScaledSprite(surface, asset, x, y, ppm, 0, 240, 0.8, s);
    const shadow = createPlacedShadow();
    assert.ok(placeShadow(asset, x, y, ppm, 300 - Math.floor(y), terrain, shadow, 0.8, 0, s));
    const out = new Map();
    for (const row of terrain) {
      const drawn = [];
      for (let column = 0; column < 320; column++) if (surface.pixels[row.y * 320 + column]) drawn.push(column);
      const spans = shadowRowSpans(row, [shadow], 320, []);
      if (drawn.length || spans.length) out.set(row.y, { first: drawn[0], spans });
    }
    return out;
  };
  const sheared = rows(shear),
    level = rows(0);
  assert.deepEqual([...sheared.keys()], [...level.keys()]);
  for (const [row, { first, spans }] of sheared) {
    // The shadow, the same frame, lies on the picture's own pixels, row by row.
    assert.deepEqual(spans.slice(0, 1), [first]);
    // Each row moves by the shear per row its centre lies from the anchor's.
    assert.ok(Math.abs(first - level.get(row).first - shear * (row + 0.5 - y)) <= 1, `row ${row}`);
  }
});
