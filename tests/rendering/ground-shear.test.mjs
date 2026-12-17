import assert from 'node:assert/strict';
import test from 'node:test';
import { boardWidthRatio, pseudoProject } from '../../src/view/projection.js';
import { createCameraRig, updateCamera } from '../../src/view/camera.js';
import { groundLineShear, LYING_SHEAR_EXACT, LYING_SHEAR_LIMIT } from '../../src/view/course-sprite.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { drawScaledSprite } from '../../src/view/sprite.js';
import { createPlacedShadow, placeShadow, shadowRowSpans } from '../../src/view/sprite-shadow.js';
import { SoftwareSurface } from '../../src/view/software-surface.js';
import { IndexedPattern } from '../../src/image/indexed-image.js';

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
  height: { sample: (s, out = { y: 0, grade: 0 }) => Object.assign(out, { y: 0, grade: 0 }) },
});
// A road turning right on a circle of radius `radius` from station 0, its height `y(s)`.
const circle = (radius, y = () => 0) => ({
  coordinates: {
    toWorld(s, l, out) {
      const heading = s / radius;
      out.x = radius * (1 - Math.cos(heading)) + l * Math.cos(heading);
      out.z = radius * Math.sin(heading) - l * Math.sin(heading);
      out.s = s;
      out.l = l;
      out.heading = heading;
      return out;
    },
  },
  height: { sample: (s, out = { y: 0, grade: 0 }) => Object.assign(out, { y: y(s), grade: 0 }) },
});
const at = (road, s, l) => ({ ...road.coordinates.toWorld(s, l, {}), y: road.height.sample(s).y });
// The player's camera behind a body at rest on `road` at station 100, lateral `l`, turned `theta` from the road.
const camera = (road, theta, l) =>
  updateCamera(
    createCameraRig(),
    road,
    {
      x: 0,
      z: 0,
      yaw: road.coordinates.toWorld(100, l, {}).heading + theta,
      course: { s: 100, l },
      renderY: road.height.sample(100).y,
      sprungPitch: 0,
      longitudinalSpeed: 0,
      lateralSpeed: 0,
    },
    CAMERA_DEFINITION,
    'FACING',
  );
const D = CAMERA_DEFINITION.focalLength / 40,
  H = CAMERA_DEFINITION.height;

test("on a level, straight road a lying point goes where the ground's point beneath it goes as the camera turns", () => {
  for (const heading of [0, 0.7])
    for (const l of [0, 1.5])
      for (const theta of [-Math.PI / 4, -Math.PI / 6, 0, Math.PI / 12, Math.PI / 6, Math.PI / 4]) {
        const road = straight(heading);
        const facing = camera(road, 0, l),
          turned = camera(road, theta, l);
        // A board's base point on the road ahead, and the ground about it a picture drawn there covers.
        for (const [bs, bl] of [
          [106, l],
          [120, -3],
          [140, 5],
        ]) {
          const shear = groundLineShear(road, turned, bs);
          // The camera's line leans alike at every depth: (D_cam / H)·sin θ, 0 turned 0.
          assert.ok(Math.abs(shear - (D / H) * Math.sin(theta)) < 1e-9, `θ ${theta}: ${shear}`);
          assert.ok(Math.abs(groundLineShear(road, facing, bs)) < 1e-12);
          const base0 = pseudoProject(at(road, bs, bl), facing),
            base = pseudoProject(at(road, bs, bl), turned);
          for (const [ds, dl] of [
            [-1.5, 0.5],
            [-0.5, -2],
            [2, 1],
          ]) {
            const p0 = pseudoProject(at(road, bs + ds, bl + dl), facing),
              p = pseudoProject(at(road, bs + ds, bl + dl), turned);
            const expected = base.x + boardWidthRatio(heading, turned) * (p0.x - base0.x) + shear * (p0.y - base0.y);
            assert.ok(Math.abs(p.y - p0.y) < 1e-9);
            assert.ok(Math.abs(p.x - expected) < 1e-9, `θ ${theta}: ${p.x} ≠ ${expected}`);
          }
        }
      }
});

test('a camera standing on the route has a line that does not lean on a straight road, looking either way', () => {
  const road = straight(0.4);
  const route = { ...camera(road, 0, 0), ...road.coordinates.toWorld(50, 0, {}), yaw: 0.4 + 0.5, lineLateral: 0, y: 2 };
  for (const s of [60, 80, 120]) assert.ok(Math.abs(groundLineShear(road, route, s)) < 1e-12);
});

test("on a curve each picture's lying parts lean as the camera's line does where the picture stands", () => {
  const road = circle(150);
  for (const theta of [0, Math.PI / 6, -Math.PI / 6]) {
    const turned = camera(road, theta, 1.5);
    const leans = [];
    for (const s of [110, 130, 160, 190]) {
      const shear = groundLineShear(road, turned, s);
      // The line's own lean there, by a far finer step.
      const near = pseudoProject(at(road, s - 1e-3, 1.5), turned),
        far = pseudoProject(at(road, s + 1e-3, 1.5), turned);
      const lean = (near.x - far.x) / (near.y - far.y);
      if (Math.abs(lean) < LYING_SHEAR_EXACT - 0.1)
        assert.ok(
          Math.abs(shear - lean) < 1e-3 * Math.max(1, Math.abs(lean)),
          `θ ${theta}, s ${s}: ${shear} ≠ ${lean}`,
        );
      else assert.ok(Math.sign(shear) === Math.sign(lean) && Math.abs(shear) < Math.abs(lean), `θ ${theta}, s ${s}`);
      leans.push(shear);
    }
    // The road turns right beyond the car: its line leans ever further right as it goes, row by row upward.
    for (let i = 1; i < leans.length; i++) assert.ok(leans[i] < leans[i - 1], `θ ${theta}: ${leans}`);
  }
});

test('over a crest the lean is held within its limit and changes with no step', () => {
  // A road over a crest at station 150 while it turns right.
  const road = circle(120, (s) => -((s - 150) ** 2) / 300);
  const turned = camera(road, Math.PI / 6, 0);
  let previous = null;
  for (let s = 104; s <= 199; s += 0.01) {
    const shear = groundLineShear(road, turned, s);
    assert.ok(Number.isFinite(shear) && Math.abs(shear) <= LYING_SHEAR_LIMIT + 1e-12, `s ${s}: ${shear}`);
    if (previous !== null) assert.ok(Math.abs(shear - previous) < 0.2, `s ${s}: ${previous} → ${shear}`);
    previous = shear;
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
  pattern: new IndexedPattern(
    WIDTH,
    HEIGHT,
    Array.from({ length: WIDTH * HEIGHT }, (_, i) => 1 + ((i % WIDTH) >> 3)),
  ),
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
