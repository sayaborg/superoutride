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
import { mirrored, reverseRoad } from '../../src/view/reversed-view.js';
import { routeCamera } from '../../src/view/route-camera.js';
import { halveRgb555 } from '../../src/image/rgb555.js';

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
const lines = (view) => {
  const seen = view.reversed ? reverseRoad(road) : road;
  return generateTerrainLines(seen, view, {
    extent: { start: -1000, end: 1000 },
    screenHeight: 240,
    dMin: 1,
    dMax: 200,
    height: seen.height,
  }).lines;
};
// A camera standing 2 m over the road at station `s`, looking back along it.
const back = (s, l, aim) => routeCamera(road, { s, l, height: 2, aim, back: true }, CAMERA_DEFINITION);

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
  layOnGround(sprite, pictures, shadows, view, 1);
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
  layOnGround({ sRender: 100, l: 0, asset, shadow: null }, pictures, [], view, 1);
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

test('a camera looking back sees what lies on the road where a camera looking ahead does, its texels on the same road', () => {
  const S0 = 112,
    L0 = 0.8;
  const shadow = { ...frame(block(6, 20), HEIGHT - 0.5), cast: true };
  // The stations a texel row's block spans, by the picture camera and on the road's grid.
  const seenAt = (v) => S0 + 480 / (80 + v - HEIGHT / 2 - 0.5) - 6,
    gridAt = (v) => S0 + (HEIGHT - v) * GROUND_ROW_METERS_PER_TEXEL;
  for (const [asset, u, v, v0, cast, near, far] of [
    [picture(block(20, 33), null), 20, 33, HEIGHT / 2, false, seenAt(57), seenAt(33)],
    [picture(block(4, 2), null, true), 4, 2, HEIGHT / 2, false, seenAt(26), seenAt(2)],
    [picture(() => false, shadow), 6, 20, HEIGHT - 0.5, true, gridAt(44), gridAt(20)],
  ]) {
    const sprite = { sRender: S0, l: L0, asset, shadow: cast ? { s: S0, l: L0, raise: 0 } : null };
    for (const [s, l, aim] of [
      [near + 10, 0, 0],
      [near + 12, 2, -4],
      [near + 9, -2, 5],
    ]) {
      const { painted, darkened } = laid(sprite, back(s, l, aim));
      const points = cast ? darkened : painted;
      assert.ok(points.length > 0);
      for (const p of points) assert.ok(on(p, u, v, (WIDTH - 1) / 2, v0, S0, L0, cast), `${cast} ${s}: ${p.s} ${p.l}`);
      // All of it is seen, from its near end to its far one within a ground row or two.
      const stations = points.map((p) => p.s);
      assert.ok(Math.min(...stations) < near + 0.3 && Math.max(...stations) > far - 0.3, `${s}: ${near} to ${far}`);
    }
  }
});

// A vehicle's picture at one size and the shadow drawn with it (not cast): an outline below its base point, on the
// picture's texel grid, its anchor at the base point's ground.
const vehicle = () => {
  const shadow = frame((x, y) => x >= 4 && x < 28 && y >= 26 && y < 40, 29.5);
  return { name: 'vehicle', levels: [{ ...frame(block(12, 10)), paletteRgb555: [0, 1], shadow }] };
};
// The pixels of `surface` written over its clear color 0.
const written = (surface) => [...surface.pixels.keys()].filter((i) => surface.pixels[i] !== 0);

test("a vehicle's shadow is its picture's size's own, drawn at its picture's scale beneath its base point, on the ground", () => {
  const asset = vehicle(),
    shadow = asset.levels[0].shadow;
  const S0 = 112,
    L0 = 1.5;
  for (const raise of [0, 1.5])
    for (const [s, l, theta] of CAMERAS) {
      const view = camera(s, l, theta);
      const base = road.coordinates.toWorld(S0, L0, {});
      const sprite = { sRender: S0, x: base.x, y: raise, z: base.z, asset, shadow: { s: S0, l: L0, raise } };
      const shadows = [];
      layOnGround(sprite, [], shadows, view, 1);
      const darkened = new SoftwareSurface(320, 240);
      darkened.clear(0);
      for (const line of lines(view)) {
        const spans = groundShadowSpans(line, shadows, 320, [], 1);
        for (let i = 0; i < spans.length; i += 2)
          darkened.pixels.fill(1, line.y * 320 + spans[i], line.y * 320 + spans[i + 1]);
      }
      // The shadow frame drawn as a picture where the ground beneath the base point is seen, at its scale.
      const drawn = new SoftwareSurface(320, 240);
      drawn.clear(0);
      const ground = pseudoProject({ x: base.x, y: 0, z: base.z, s: S0 }, view);
      drawScaledSprite(
        drawn,
        { name: 'shadow', levels: [{ ...shadow, paletteRgb555: [0, 1] }] },
        ground.x,
        ground.y,
        ground.scale,
      );
      const expected = written(drawn);
      assert.ok(expected.length > 0, `camera ${s} ${l} ${theta}`);
      assert.deepEqual(written(darkened), expected, `raised ${raise}, camera ${s} ${l} ${theta}`);
    }
});

test('a flipped picture lies on the ground as its mirror drawn unflipped, each pixel shaded where the shade falls', () => {
  // Two blocks apart on every lying row, so a row holds two runs, drawn flipped and drawn from its mirrored texels.
  const marked = (x, y) => (x < 6 || (x >= 12 && x < 30)) && y >= 4;
  const asset = picture(marked, null, true),
    mirror = picture((x, y) => marked(WIDTH - 1 - x, y), null, true);
  const view = camera(100, -0.3, 0.05);
  // The frame painted with the shade over the left of every row, which the flipped picture's left run meets.
  const painted = (drawn) => {
    const pictures = [];
    layOnGround({ x: 0, y: 0, z: 0, sRender: 108, l: 0, asset: drawn, shadow: null }, pictures, [], view, 1);
    const surface = new SoftwareSurface(320, 240);
    surface.clear(0x1234);
    for (const line of lines(view)) paintGroundPictures(surface, line, pictures, [0, 150], 1);
    return surface;
  };
  const flipped = painted(mirrored(asset)),
    expected = painted(mirror);
  assert.ok(
    flipped.pixels.some((pixel) => pixel === halveRgb555(0x7c00)) && flipped.pixels.some((pixel) => pixel === 0x7c00),
  );
  assert.deepEqual(flipped.pixels, expected.pixels);
});

test("a pixel at a texel's edge meets the greater texel on a camera looking ahead and back, as a tire does", () => {
  // Two texels, each opaque alone, the edge between them at pixel 100's centre.
  const seen = (opaque, turned) => {
    const shadow = {
      kind: 'cast',
      frame: { width: 2, height: 1, anchorX: 0, anchorY: 0, pattern: new IndexedPattern(2, 1, opaque) },
      extend: null,
      pictureWidth: 2,
      dNear: 0,
      dFar: 1,
      texelsPerMeter: 1,
      along: 1,
      sTop: 1,
      lLeft: -1,
      rowTo: 1,
    };
    // Laterals −1 to 1 over 8 pixels, a texel 4 of them, about x = 100.5.
    const [xGroundL, xGroundR] = turned ? [104.5, 96.5] : [96.5, 104.5];
    return groundShadowSpans({ s: 0.5, y: 0, xGroundL, xGroundR }, [shadow], 200, [], 1);
  };
  assert.deepEqual(seen([1, 0], false), [96, 100]);
  assert.deepEqual(seen([0, 1], false), [100, 104]);
  assert.deepEqual(seen([1, 0], true), [101, 105]);
  assert.deepEqual(seen([0, 1], true), [97, 101]);
});

test('shadows apart, touching and over one another darken each pixel of their union once, in whatever order they come', () => {
  // A cast shadow one texel high, a texel a pixel, its left edge at pixel `x`.
  const shadow = (x, texels) => ({
    kind: 'cast',
    frame: {
      width: texels.length,
      height: 1,
      anchorX: 0,
      anchorY: 0.5,
      pattern: new IndexedPattern(texels.length, 1, texels),
    },
    ...{ extend: null, pictureWidth: texels.length, dNear: 0, dFar: 1 },
    ...{ texelsPerMeter: 1, along: 1, sTop: 1, lLeft: x, rowTo: 1 },
  });
  const comb = Array.from({ length: 60 }, (_, i) => (i % 4 === 0 ? 1 : 0));
  const shadows = [
    shadow(70, [1, 1]),
    ...Array.from({ length: 50 }, () => shadow(5, comb)),
    shadow(6, [1, 1]),
    shadow(8, [1, 1, 1, 1, 1, 1]),
    shadow(-3, [1, 1, 1, 1]),
    shadow(97, [1, 1, 1, 1, 1]),
  ];
  const expected = Array.from({ length: 100 }, (_, x) =>
    shadows.some(
      ({ lLeft, frame: { width, pattern } }) => x >= lLeft && x < lLeft + width && pattern.indexAt(x - lLeft),
    ),
  );
  // Laterals −1 at pixel −1 and 1 at pixel 1: lateral `x` is drawn at `x`.
  const line = { s: 0.5, y: 0, xGroundL: -1, xGroundR: 1 };
  for (const order of [shadows, shadows.toReversed()]) {
    const spans = groundShadowSpans(line, order, 100, [], 1);
    const darkened = Array(100).fill(false);
    for (let i = 0; i < spans.length; i += 2) {
      assert.ok(spans[i] < spans[i + 1] && (i === 0 || spans[i - 1] < spans[i]));
      darkened.fill(true, spans[i], spans[i + 1]);
    }
    assert.deepEqual(darkened, expected);
  }
});

test('a continuing shadow darkens where any repetition of its outermost columns falls, on either side, either way seen', () => {
  // A picture 6 texels wide whose shadow is 8, the 2 beyond reaching the next repetition.
  const texels = [1, 0, 0, 1, 0, 0, 0, 1],
    pictureWidth = 6,
    reach = texels.length - pictureWidth;
  for (const extend of [{ left: 1 }, { right: 1 }, { left: 4, right: 5 }, { left: 6 }, { right: 3 }])
    for (const texel of [3, 0.4, -0.4, -3]) {
      const shadow = {
        kind: 'cast',
        frame: { width: 8, height: 1, anchorX: 0, anchorY: 0, pattern: new IndexedPattern(8, 1, texels) },
        extend,
        pictureWidth,
        dNear: 0,
        dFar: 1,
        texelsPerMeter: 1,
        along: 1,
        sTop: 1,
        lLeft: 0,
        rowTo: 1,
      };
      const opaque = new Set();
      const mark = (from, to, step) => {
        for (let i = 0; i <= 400; i++) for (let u = from; u < to; u++) if (texels[u]) opaque.add(u + i * step);
      };
      mark(0, 8, 0);
      if (extend.left) mark(0, extend.left + reach, -extend.left);
      if (extend.right) mark(pictureWidth - extend.right, 8, extend.right);
      const spans = groundShadowSpans(
        { s: 0.5, y: 0, xGroundL: 50 - texel, xGroundR: 50 + texel },
        [shadow],
        100,
        [],
        1,
      );
      const darkened = Array.from({ length: 100 }, (_, x) => spans.filter((edge) => edge <= x).length % 2 === 1);
      const expected = Array.from({ length: 100 }, (_, x) => opaque.has(Math.floor((x + 0.5 - 50) / texel)));
      assert.deepEqual(darkened, expected, `${JSON.stringify(extend)} at ${texel}`);
    }
});
