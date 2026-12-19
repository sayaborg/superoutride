import assert from 'node:assert/strict';
import test from 'node:test';
import { createCameraRig, updateCamera } from '../../src/view/camera.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { generateTerrainLines } from '../../src/view/terrain-line.js';
import { pseudoProject } from '../../src/view/projection.js';
import { drawScaledSprite } from '../../src/view/sprite.js';
import {
  GROUND_ROW_METERS_PER_TEXEL,
  groundShadowSpans,
  layOnGround,
  paintGroundPictures,
} from '../../src/view/ground-pictures.js';
import { BOARD_SHADOW_LIGHT, BOARD_SHADOW_SHIFT } from '../../src/image/board-shadow.js';
import { SoftwareSurface } from '../../src/view/software-surface.js';
import { pixelCentre } from '../../src/view/display-scale.js';
import { IndexedPattern } from '../../src/image/indexed-image.js';

// A level, straight road heading 0.6: station s along it, lateral l to its right.
const HEADING = 0.6;
const road = {
  coordinates: {
    toWorld(s, l, out) {
      out.x = s * Math.sin(HEADING) + l * Math.cos(HEADING);
      out.z = s * Math.cos(HEADING) - l * Math.sin(HEADING);
      out.s = s;
      out.l = l;
      out.heading = HEADING;
      return out;
    },
    forwardEnd: (start, end) => end,
  },
  height: { sample: (s, out = { y: 0, grade: 0 }) => Object.assign(out, { y: 0, grade: 0 }) },
};
road.renderHeight = {
  vertices: [
    { s: -1000, y: 0 },
    { s: 1000, y: 0 },
  ],
  sample: road.height.sample,
};
// The player's camera behind a body at rest at station `s`, lateral `l`, turned `theta` from the road.
const camera = (s, l, theta) =>
  updateCamera(
    createCameraRig(),
    road,
    {
      x: 0,
      z: 0,
      yaw: HEADING + theta,
      course: { s, l },
      renderY: 0,
      sprungPitch: 0,
      longitudinalSpeed: 0,
      lateralSpeed: 0,
    },
    CAMERA_DEFINITION,
    'FACING',
  );
const lines = (view) =>
  generateTerrainLines(road, view, {
    extent: { start: -1000, end: 1000 },
    screenHeight: 240,
    dMin: 1,
    dMax: 200,
    height: road.renderHeight,
  }).lines;

// A 32 × 60 texel picture anchored in its middle; texels `marked` opaque, the rest transparent.
const WIDTH = 32,
  HEIGHT = 60;
const frame = (marked, anchorY = HEIGHT / 2) => ({
  width: WIDTH,
  height: HEIGHT,
  anchorX: (WIDTH - 1) / 2,
  anchorY,
  pattern: new IndexedPattern(
    WIDTH,
    HEIGHT,
    Array.from({ length: WIDTH * HEIGHT }, (_, i) => (marked(i % WIDTH, Math.floor(i / WIDTH)) ? 1 : 0)),
  ),
});
// A block of 8 × 24 texels from (u, v).
const block = (u, v) => (x, y) => x >= u && x < u + 8 && y >= v && y < v + 24;
const picture = (marked, shadow, lies = false) => ({
  name: 'ground',
  ...(lies && { lies: true }),
  levels: [{ ...frame(marked), paletteRgb555: [0, 0x7c00], shadow }],
});

// Every pixel the picture's lying frames paint and its shadow darkens, with the road point at its centre.
function laid(sprite, view) {
  const pictures = [],
    shadows = [];
  layOnGround(sprite, pictures, shadows, [], 0);
  const surface = new SoftwareSurface(320, 240);
  surface.clear(0);
  const painted = [],
    darkened = [];
  for (const line of lines(view)) {
    const at = (x) => ({
      s: line.s,
      l: (2 * pixelCentre(x, 1) - (line.xGroundL + line.xGroundR)) / (line.xGroundR - line.xGroundL),
    });
    const spans = [];
    groundShadowSpans(line, shadows, 320, spans, 1);
    for (let i = 0; i < spans.length; i += 2) for (let x = spans[i]; x < spans[i + 1]; x++) darkened.push(at(x));
    const row = new Uint16Array(surface.pixels.subarray(line.y * 320, line.y * 320 + 320));
    paintGroundPictures(surface, line, pictures, [], 1);
    for (let x = 0; x < 320; x++) if (surface.pixels[line.y * 320 + x] !== row[x]) painted.push(at(x));
  }
  return { painted, darkened };
}
// Whether road point `p` lies on the texels from (u, v), 8 × 24 of them, of a frame whose base point (u₀ + 0.5,
// v₀ + 0.5), counted from its corner, is at station `s0` and lateral `l0`: a texel 1/40 m across and
// GROUND_ROW_METERS_PER_TEXEL down the road, rows farther up.
const on = (p, u, v, u0, v0, s0, l0) => {
  const across = l0 + (u - u0 - 0.5) / 40,
    far = s0 - (v - v0 - 0.5) * GROUND_ROW_METERS_PER_TEXEL;
  const e = 1e-9;
  return (
    p.l >= across - e && p.l < across + 8 / 40 + e && p.s <= far + e && p.s > far - 24 * GROUND_ROW_METERS_PER_TEXEL - e
  );
};

const CAMERAS = [];
for (const s of [100, 104, 108])
  for (const [l, theta] of [
    [0, 0],
    [0, (25 * Math.PI) / 180],
    [0, (-25 * Math.PI) / 180],
    [-4, 0],
    [3, 0.2],
  ])
    CAMERAS.push([s, l, theta]);

test("a picture's rows below its base point and an image that all lies stay where they lie on the road as the camera nears, moves across and turns", () => {
  const S0 = 112,
    L0 = 2.5;
  for (const [marked, lies, u, v] of [
    [block(20, 33), false, 20, 33],
    [block(4, 2), true, 4, 2],
  ]) {
    const sprite = { sRender: S0, l: L0, asset: picture(marked, null, lies), shadow: null };
    let seen = 0;
    for (const [s, l, theta] of CAMERAS) {
      const { painted } = laid(sprite, camera(s, l, theta));
      if (painted.length) seen++;
      for (const p of painted)
        assert.ok(on(p, u, v, (WIDTH - 1) / 2, HEIGHT / 2, S0, L0), `camera ${s} ${l} ${theta}: ${p.s} ${p.l}`);
    }
    assert.ok(seen >= CAMERAS.length - 3, `seen from ${seen} cameras`);
  }
});

test('a shadow stays where it lies on the road, moved by the light as far as its picture is raised', () => {
  const S0 = 112,
    L0 = -1.5;
  // The shadow frame's base point on its bottom edge.
  const shadow = frame(block(6, 20), HEIGHT - 0.5);
  for (const raise of [0, 1.5]) {
    // The light's shift from its two angles: across sin(a)·cot(e), along the road cos(a)·cot(e).
    const [a, e] = [BOARD_SHADOW_LIGHT.azimuth, BOARD_SHADOW_LIGHT.elevation].map((d) => (d * Math.PI) / 180);
    const across = (raise * Math.sin(a)) / Math.tan(e),
      along = (raise * Math.cos(a)) / Math.tan(e);
    const sprite = { sRender: S0, l: L0, asset: picture(() => false, shadow), shadow: { s: S0, l: L0, raise } };
    for (const [s, l, theta] of CAMERAS) {
      const { darkened } = laid(sprite, camera(s, l, theta));
      assert.ok(darkened.length > 0);
      for (const p of darkened)
        assert.ok(on(p, 6, 20, (WIDTH - 1) / 2, HEIGHT - 0.5, S0 + along, L0 + across), `${raise} ${s} ${theta}`);
    }
  }
});

test("at the player's depth, turned 0 on a level straight road, a lying part's rows are where its picture draws them", () => {
  // Each row its own color, every texel opaque.
  const asset = {
    name: 'rows',
    levels: [
      {
        ...frame(() => true),
        pattern: new IndexedPattern(
          WIDTH,
          HEIGHT,
          Array.from({ length: WIDTH * HEIGHT }, (_, i) => 1 + (Math.floor(i / WIDTH) % 15)),
        ),
        paletteRgb555: Array.from({ length: 16 }, (_, i) => i),
        shadow: null,
      },
    ],
  };
  const view = camera(100, 0, 0);
  const base = road.coordinates.toWorld(100, 0, {});
  const anchor = pseudoProject({ x: base.x, y: 0, z: base.z, s: 100 }, view);
  const board = new SoftwareSurface(320, 240),
    ground = new SoftwareSurface(320, 240);
  board.clear(0);
  ground.clear(0);
  drawScaledSprite(board, asset, anchor.x, anchor.y, anchor.scale);
  const pictures = [];
  layOnGround({ sRender: 100, l: 0, asset, shadow: null }, pictures, [], [], 0);
  for (const line of lines(view)) paintGroundPictures(ground, line, pictures, [], 1);
  // The first rows below the anchor's, as the picture draws them and as they lie on the road, at its middle column;
  // farther down the road's rows lengthen the nearer ground, 6/d times.
  const column = Math.round(anchor.x);
  for (let y = Math.floor(anchor.y) + 1; y < Math.floor(anchor.y) + 5; y++) {
    const a = board.pixels[y * 320 + column],
      b = ground.pixels[y * 320 + column];
    // One row's color, or its neighbour's where the two rows' edges round apart.
    assert.ok(a === b || Math.abs(a - b) === 1 || Math.abs(a - b) === 14, `row ${y}: ${a} ${b}`);
  }
});

test('the light, 45° high and 45° across, moves a point 1 m high 0.71 m right and 0.71 m along the road', () => {
  const c = Math.SQRT1_2;
  assert.ok(Math.abs(BOARD_SHADOW_SHIFT.across - c) < 1e-12);
  assert.ok(Math.abs(BOARD_SHADOW_SHIFT.along - c) < 1e-12);
  assert.ok(Math.abs(BOARD_SHADOW_SHIFT.up - c / 3) < 1e-12);
});

test("a vehicle's shadow lies on the road at its size's own depth: at 6, 12 and 24 m its base row and edges are where its picture puts them", () => {
  // A 1.6 m by 4 m shadow drawn by the picture camera at each size k: 40 / 2^k texels a metre across, its length seen
  // from 6·2^k m behind and 2 m above.
  const levels = [0, 1, 2].map((k) => {
    const width = 64 / 2 ** k,
      height = Math.max(1, Math.round(4 * (2 / (6 * 2 ** k)) * (40 / 2 ** k)));
    const shadow = {
      width,
      height,
      anchorX: (width - 1) / 2,
      anchorY: height - 0.5,
      pattern: new IndexedPattern(width, height, new Array(width * height).fill(1)),
    };
    return { ...frame(() => false), paletteRgb555: [0, 0x7c00], shadow };
  });
  const asset = { name: 'vehicle', levels };
  for (const k of [0, 1, 2]) {
    const view = camera(100, 0, 0);
    const d = 6 * 2 ** k,
      s0 = view.s + d;
    const shadows = [];
    layOnGround({ sRender: s0, asset, shadow: { s: s0, l: 0 } }, [], shadows, [], 0, k);
    // Where the shadow placed on screen at the picture's size drew its bottom row: its anchor at the road's point.
    const anchorY = 120 + (240 * 2) / d,
      bottom = Math.ceil(anchorY - 0.5) - 1;
    const rows = new Map();
    for (const line of lines(view)) {
      const spans = groundShadowSpans(line, shadows, 320, [], 1);
      if (spans.length) rows.set(line.y, spans);
    }
    assert.equal(Math.max(...rows.keys()), bottom, `size ${k}`);
    const [left, right] = rows.get(bottom);
    const width = levels[k].shadow.width;
    assert.ok(Math.abs(left - (160 - width / 2)) <= 1 && Math.abs(right - (160 + width / 2)) <= 1, `size ${k}`);
  }
});
