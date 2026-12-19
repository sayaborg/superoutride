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
import { bodyShadow } from '../../src/image/body-shadow.js';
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
  height: {
    knots: [
      { s: -1000, y: 0, curveLength: 0 },
      { s: 1000, y: 0, curveLength: 0 },
    ],
    sample: () => 0,
    sampleDifferential: (s, out = { y: 0, dYdS: 0 }) => Object.assign(out, { y: 0, dYdS: 0 }),
  },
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
    height: road.height,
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
// v₀ + 0.5), counted from its corner, is at station `s0` and lateral `l0`: as the picture camera, 6 m behind and 2 m
// above the base point at 240 px, saw them, or for a shadow the game casts (`cast`) on the road's grid, a texel 1/40 m
// across and GROUND_ROW_METERS_PER_TEXEL along the road.
const on = (p, u, v, u0, v0, s0, l0, cast = false) => {
  const z = cast ? 6 : p.s - s0 + 6;
  const row = cast ? v0 + 0.5 + (s0 - p.s) / GROUND_ROW_METERS_PER_TEXEL : v0 + 0.5 + 480 / z - 80,
    column = u0 + 0.5 + ((p.l - l0) * 240) / z;
  const e = 1e-6;
  return z > 0 && column >= u - e && column <= u + 8 + e && row >= v - e && row <= v + 24 + e;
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

test("a shadow the game casts stays where it lies on the road's grid, moved by the light as far as its picture is raised", () => {
  const S0 = 112,
    L0 = -1.5;
  // The shadow frame's base point on its bottom edge.
  const shadow = { ...frame(block(6, 20), HEIGHT - 0.5), cast: true };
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
        assert.ok(on(p, 6, 20, (WIDTH - 1) / 2, HEIGHT - 0.5, S0 + along, L0 + across, true), `${raise} ${s} ${theta}`);
    }
  }
});

test("at the picture camera's place, 6 m behind and 2 m above on a level straight road, a lying part's rows are where its picture draws them", () => {
  // Each row its own color, every texel opaque; its base point off a texel's edge, where the two ways of reckoning a
  // pixel's texel could round apart.
  const asset = {
    name: 'rows',
    levels: [
      {
        ...frame(() => true, HEIGHT / 2 - 0.3),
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
  // Every row below the anchor's, as the picture draws them and as they lie on the road: the picture camera's.
  let rows = 0;
  for (let y = Math.floor(anchor.y) + 1; y < 240; y++) {
    assert.deepEqual(
      ground.pixels.subarray(y * 320, y * 320 + 320),
      board.pixels.subarray(y * 320, y * 320 + 320),
      `row ${y}`,
    );
    if (board.pixels.subarray(y * 320, y * 320 + 320).some((p) => p !== 0)) rows++;
  }
  assert.ok(rows >= 25, `${rows} rows`);
});

test('the light, 45° high and 45° across, moves a point 1 m high 0.71 m right and 0.71 m along the road', () => {
  const c = Math.SQRT1_2;
  assert.ok(Math.abs(BOARD_SHADOW_SHIFT.across - c) < 1e-12);
  assert.ok(Math.abs(BOARD_SHADOW_SHIFT.along - c) < 1e-12);
  assert.ok(Math.abs(BOARD_SHADOW_SHIFT.up - c / 3) < 1e-12);
});

// A body 4.4 m long and 1.8 m wide, its base point 1.9 m behind its front: its outline cast straight down, as the
// picture camera of size 0 (6 m behind, 2 m above, 240 px) drew it from straight behind, each texel opaque whose
// centre's ground lies within it.
const LENGTH = 4.4,
  BREADTH = 1.8,
  AHEAD = 1.9;
const drawnShadow = () => {
  const width = 140,
    height = 100,
    anchorX = 69.5,
    anchorY = 30.5;
  return {
    width,
    height,
    anchorX,
    anchorY,
    pattern: new IndexedPattern(
      width,
      height,
      Array.from({ length: width * height }, (_, i) => {
        const r = Math.floor(i / width) + 0.5 - (anchorY + 0.5),
          z = 480 / (80 + r),
          a = z - 6,
          b = ((i % width) + 0.5 - (anchorX + 0.5)) * (z / 240);
        return 80 + r > 0 && a <= AHEAD && a >= AHEAD - LENGTH && Math.abs(b) <= BREADTH / 2 ? 1 : 0;
      }),
    ),
  };
};

test('a body shadow is the outline the picture camera drew, laid on the ground on a grid 1/40 m square', () => {
  const grid = bodyShadow(drawnShadow());
  // The outline's length and breadth, each within the touched cells' texel either side and the camera's texel there.
  assert.ok(Math.abs(grid.height / 40 - LENGTH) < 0.25, `length ${grid.height / 40}`);
  assert.ok(Math.abs(grid.width / 40 - BREADTH) < 0.1, `breadth ${grid.width / 40}`);
  assert.ok(Math.abs((grid.anchorY + 0.5) / 40 - AHEAD) < 0.1, `front ${(grid.anchorY + 0.5) / 40}`);
  assert.ok(Math.abs((grid.anchorX + 0.5) / 40 - BREADTH / 2) < 0.05);
});

// A ground row at station `s` on `road`, its laterals ±1 at screen x 140 and 180.
const groundRow = (s) => {
  const left = road.coordinates.toWorld(s, -1, {}),
    right = road.coordinates.toWorld(s, 1, {});
  return {
    s,
    y: 0,
    xGroundL: 140,
    xGroundR: 180,
    worldX: (left.x + right.x) / 2,
    worldZ: (left.z + right.z) / 2,
    acrossX: (right.x - left.x) / 2,
    acrossZ: (right.z - left.z) / 2,
  };
};
// The plan points of the road where the body's shadow lies, its base point at station `s0`, lateral `l0`, its body
// turned `turn` from the road: every ground row from 6 m behind to 6 m ahead, 1 cm apart.
function bodyShadowGround(s0, l0, turn) {
  const set = drawnShadow();
  const asset = {
    name: 'body',
    levels: [{ ...set, paletteRgb555: [0, 1], shadow: null }],
    bodyShadow: bodyShadow(set),
  };
  const base = road.coordinates.toWorld(s0, l0, {});
  const shadows = [];
  layOnGround(
    { sRender: s0, x: base.x, z: base.z, asset, shadow: { s: s0, l: l0, yaw: HEADING + turn } },
    [],
    shadows,
    [],
    0,
  );
  const points = [];
  for (let s = s0 - 6; s <= s0 + 6; s += 0.01) {
    const line = groundRow(s);
    const spans = groundShadowSpans(line, shadows, 320, [], 1);
    for (let i = 0; i < spans.length; i += 2)
      for (let x = spans[i]; x < spans[i + 1]; x++) {
        const l = (2 * pixelCentre(x, 1) - 320) / 40;
        // Forward and right of the base point, in the body's frame.
        const along = s - s0,
          across = l - l0;
        points.push({
          s,
          a: along * Math.cos(turn) + across * Math.sin(turn),
          b: -along * Math.sin(turn) + across * Math.cos(turn),
        });
      }
  }
  return points;
}

test("a body's shadow lies beneath it on the ground in its body's frame, its own length and breadth whatever its station, lateral or turn", () => {
  // A pixel is 1/20 m across, the rows 1 cm apart: the shadow's edges within its grid's texel and a pixel.
  const reach = 1 / 40 + 1 / 20 + 0.01;
  const grid = bodyShadow(drawnShadow());
  const front = (grid.anchorY + 0.5) / 40,
    rear = front - grid.height / 40,
    half = grid.width / 80;
  for (const [s0, l0, turn] of [
    [48, 0, 0],
    [96, 0, 0],
    [48, 3, 0.4],
    [96, -2, -0.9],
    [200, 1, Math.PI / 2],
  ]) {
    const points = bodyShadowGround(s0, l0, turn);
    assert.ok(points.length > 0);
    const extent = (key) => [Math.min(...points.map((p) => p[key])), Math.max(...points.map((p) => p[key]))];
    const [aMin, aMax] = extent('a'),
      [bMin, bMax] = extent('b');
    const where = `at ${s0}, ${l0}, turned ${turn}`;
    assert.ok(Math.abs(aMax - front) < reach && Math.abs(aMin - rear) < reach, `${where}: along ${aMin}..${aMax}`);
    assert.ok(Math.abs(bMax - half) < reach && Math.abs(bMin + half) < reach, `${where}: across ${bMin}..${bMax}`);
    // Along the road, its stations span its length, the turn's share of its length and breadth.
    if (turn === 0) {
      const [sMin, sMax] = extent('s');
      assert.ok(Math.abs(sMax - sMin - (front - rear)) < 2 * reach, `${where}: ${sMax - sMin} m of road`);
    }
  }
});

test("up a slope, over a crest and through a valley, a far body's shadow on the drawn ground rows stays within its body", () => {
  const grid = bodyShadow(drawnShadow());
  const front = (grid.anchorY + 0.5) / 40,
    rear = front - grid.height / 40,
    half = grid.width / 80;
  const set = drawnShadow();
  const asset = { name: 'body', levels: [{ ...set, paletteRgb555: [0, 1], shadow: null }], bodyShadow: grid };
  // Level to 20 m, then a grade `g` to 70 m, then `h`, each corner rounded over 20 m.
  for (const [g, h] of [
    [0.3, 0.3],
    [0.2, -0.2],
    [-0.2, 0.2],
  ]) {
    const knots = [
      { s: -1000, y: 0, curveLength: 0 },
      { s: 20, y: 0, curveLength: 20 },
      { s: 70, y: 50 * g, curveLength: 20 },
      { s: 1000, y: 50 * g + 930 * h, curveLength: 0 },
    ];
    const height = (s) => {
      // The tangents' polyline, its corners rounded by parabolas, as the profile's PVIs define it.
      const at = (x) => (x <= 20 ? 0 : x <= 70 ? (x - 20) * g : 50 * g + (x - 70) * h);
      for (const k of knots.slice(1, 3)) {
        const half = k.curveLength / 2;
        if (Math.abs(s - k.s) < half) {
          const i = knots.indexOf(k),
            g0 = (k.y - knots[i - 1].y) / (k.s - knots[i - 1].s),
            g1 = (knots[i + 1].y - k.y) / (knots[i + 1].s - k.s),
            x = s - (k.s - half);
          return {
            y: k.y - g0 * half + g0 * x + ((g1 - g0) * x * x) / (2 * k.curveLength),
            dYdS: g0 + ((g1 - g0) * x) / k.curveLength,
          };
        }
      }
      return { y: at(s), dYdS: s <= 20 ? 0 : s <= 70 ? g : h };
    };
    const profile = {
      knots,
      sample: (s) => height(s).y,
      sampleDifferential: (s, out = { y: 0, dYdS: 0 }) => Object.assign(out, height(s)),
    };
    const hill = { coordinates: road.coordinates, height: profile };
    const view = { ...camera(0, 0, 0), y: 2 };
    for (const s0 of [48, 96]) {
      const base = road.coordinates.toWorld(s0, 0, {});
      const shadows = [];
      layOnGround(
        { sRender: s0, x: base.x, z: base.z, asset, shadow: { s: s0, l: 0, yaw: HEADING } },
        [],
        shadows,
        [],
        0,
      );
      let hits = 0;
      const rows = generateTerrainLines(hill, view, {
        extent: { start: -1000, end: 1000 },
        screenHeight: 240,
        dMin: 1,
        dMax: 200,
        height: profile,
      }).lines;
      for (const line of rows) {
        const spans = groundShadowSpans(line, shadows, 320, [], 1);
        for (let i = 0; i < spans.length; i += 2)
          for (let x = spans[i]; x < spans[i + 1]; x++) {
            const l = (2 * pixelCentre(x, 1) - (line.xGroundL + line.xGroundR)) / (line.xGroundR - line.xGroundL);
            const pixel = 2 / (line.xGroundR - line.xGroundL);
            hits++;
            assert.ok(line.s - s0 <= front + 1 / 40 && line.s - s0 >= rear - 1 / 40, `${g}, ${h} at ${s0}: ${line.s}`);
            assert.ok(Math.abs(l) <= half + 1 / 40 + pixel, `${g}, ${h} at ${s0}: lateral ${l}`);
          }
      }
      assert.ok(hits > 0, `${g}, ${h} at ${s0}: shown`);
    }
  }
});

test("a body's shadow lies on its own road alone: the road crossing beneath it, 200 m along, takes none", () => {
  // The road's stations 200 m apart lie at one point of the plan: the lower road passes beneath the upper one there.
  const toWorld = (s, l, out) => road.coordinates.toWorld(((s % 200) + 200) % 200, l, out);
  const row = (s) => {
    const left = toWorld(s, -1, {}),
      right = toWorld(s, 1, {});
    return {
      s,
      y: 0,
      xGroundL: 140,
      xGroundR: 180,
      worldX: (left.x + right.x) / 2,
      worldZ: (left.z + right.z) / 2,
      acrossX: (right.x - left.x) / 2,
      acrossZ: (right.z - left.z) / 2,
    };
  };
  const set = drawnShadow();
  const asset = {
    name: 'body',
    levels: [{ ...set, paletteRgb555: [0, 1], shadow: null }],
    bodyShadow: bodyShadow(set),
  };
  const s0 = 50,
    base = toWorld(s0, 0, {});
  const shadows = [];
  layOnGround({ sRender: s0, x: base.x, z: base.z, asset, shadow: { s: s0, l: 0, yaw: HEADING } }, [], shadows, [], 0);
  const [shadow] = shadows;
  const shaded = (s) =>
    s >= shadow.sNear && s <= shadow.sFar && groundShadowSpans(row(s), shadows, 320, [], 1).length > 0;
  let upper = 0,
    lower = 0;
  for (let d = -6; d <= 6; d += 0.05) {
    if (shaded(s0 + d)) upper++;
    if (shaded(s0 + 200 + d)) lower++;
  }
  assert.ok(upper > 0);
  assert.equal(lower, 0);
});
