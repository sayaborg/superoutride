import assert from 'node:assert/strict';
import test from 'node:test';
import { collectVisibleCourseSprites } from '../../src/view/course-sprite.js';
import { drawScaledSprite, scaledSpriteBounds } from '../../src/view/sprite.js';
import { SoftwareSurface } from '../../src/view/software-surface.js';
import { IndexedPattern } from '../../src/image/indexed-image.js';

// A 16 × 24 texel board with its base point at its bottom middle, in two colors by column, and its shadow.
const WIDTH = 16,
  HEIGHT = 24;
const pattern = new IndexedPattern(
  WIDTH,
  HEIGHT,
  Array.from({ length: WIDTH * HEIGHT }, (_, i) => 1 + ((i % WIDTH) >> 3)),
);
const frame = { width: WIDTH, height: HEIGHT, anchorX: (WIDTH - 1) / 2, anchorY: HEIGHT - 1, pattern };
const asset = Object.freeze({
  name: 'board',
  levels: [{ ...frame, paletteRgb555: [0, 0x001f, 0x7c00], shadow: frame }],
});
const camera = {
  x: 0,
  y: 1.5,
  z: 0,
  yaw: 0.3,
  pitch: 0,
  s: 0,
  focalLength: 160,
  centerX: 160,
  centerY: 100,
  groundShear: 0,
};
// A board 12 m ahead along the camera's yaw, 2 m to its right, standing in the road's section at `heading`.
const place = (heading, lies) => ({
  name: 'board',
  x: 12 * Math.sin(camera.yaw) + 2 * Math.cos(camera.yaw),
  y: 0,
  z: 12 * Math.cos(camera.yaw) - 2 * Math.sin(camera.yaw),
  sRender: 12,
  shadow: { y: 0 },
  asset: lies ? { ...asset, lies: true } : asset,
  ...(heading !== undefined && { heading }),
});
// The road the camera stands on, along its yaw, level.
const road = {
  coordinates: {
    toWorld: (s, l, out) =>
      Object.assign(out, {
        x: s * Math.sin(camera.yaw) + l * Math.cos(camera.yaw),
        z: s * Math.cos(camera.yaw) - l * Math.sin(camera.yaw),
        s,
        l,
        heading: camera.yaw,
      }),
  },
  height: { sample: (s, out = { y: 0, grade: 0 }) => Object.assign(out, { y: 0, grade: 0 }) },
};
const visible = (sprite, drawing = 'BOARD') => collectVisibleCourseSprites([sprite], camera, 1, 100, drawing, road)[0];
const draw = (sprite) => {
  const surface = new SoftwareSurface(320, 240);
  surface.clear(0);
  const { x, y, scale } = sprite.projection;
  drawScaledSprite(surface, sprite.asset, x, y, scale, 0, surface.height, sprite.widthRatio);
  return surface.pixels;
};

test('a board in a section facing the camera (θ = 0) is drawn as a picture without a road heading', () => {
  const board = visible(place(camera.yaw)),
    former = visible(place(undefined));
  assert.equal(board.widthRatio, 1);
  assert.equal(former.widthRatio, 1);
  assert.deepEqual(board.projection, former.projection);
  assert.deepEqual(draw(board), draw(former));
});

test('a board in a section turned by θ keeps its base point and height and shrinks across by cos θ', () => {
  const theta = Math.PI / 3;
  const board = visible(place(camera.yaw + theta)),
    former = visible(place(undefined));
  assert.ok(Math.abs(board.widthRatio - Math.cos(theta)) < 1e-12);
  assert.deepEqual(board.projection, former.projection);
  const turned = scaledSpriteBounds(board.asset, board.projection.scale, board.widthRatio),
    facing = scaledSpriteBounds(former.asset, former.projection.scale);
  assert.equal(turned.top, facing.top);
  assert.equal(turned.bottom, facing.bottom);
  assert.ok(Math.abs(turned.left - facing.left * Math.cos(theta)) < 1e-9);
  assert.ok(Math.abs(turned.right - facing.right * Math.cos(theta)) < 1e-9);
  // Drawn: every row the facing board writes it writes too, across half as many columns.
  const columns = (pixels) => {
    const rows = new Map();
    for (let i = 0; i < pixels.length; i++)
      if (pixels[i]) rows.set(Math.floor(i / 320), (rows.get(Math.floor(i / 320)) ?? 0) + 1);
    return rows;
  };
  const turnedRows = columns(draw(board)),
    facingRows = columns(draw(former));
  assert.deepEqual([...turnedRows.keys()], [...facingRows.keys()]);
  for (const [row, count] of facingRows) assert.ok(Math.abs(turnedRows.get(row) - count / 2) <= 1, `row ${row}`);
});

test('a picture that all lies is a board alike: as before at θ = 0, narrower across alone by cos θ', () => {
  const theta = Math.PI / 4;
  const facing = visible(place(camera.yaw, true)),
    turned = visible(place(camera.yaw + theta, true)),
    former = visible(place(undefined, true));
  assert.equal(facing.widthRatio, 1);
  assert.deepEqual(draw(facing), draw(former));
  assert.ok(Math.abs(turned.widthRatio - Math.cos(theta)) < 1e-12);
  const bounds = scaledSpriteBounds(turned.asset, turned.projection.scale, turned.widthRatio),
    full = scaledSpriteBounds(former.asset, former.projection.scale);
  assert.equal(bounds.top, full.top);
  assert.equal(bounds.bottom, full.bottom);
  assert.ok(Math.abs(bounds.left - full.left * Math.cos(theta)) < 1e-9);
});

test('a board seen edge on or from behind is not drawn', () => {
  assert.equal(visible(place(camera.yaw + Math.PI / 2 + 0.01)), undefined);
  assert.equal(visible(place(camera.yaw + Math.PI)), undefined);
  assert.equal(visible(place(camera.yaw + Math.PI, true)), undefined);
});

test('NORMAL draws every picture at its full width, as pictures were drawn before boards', () => {
  for (const lies of [false, true])
    for (const heading of [camera.yaw + Math.PI / 3, camera.yaw + Math.PI]) {
      const normal = visible(place(heading, lies), 'NORMAL'),
        former = visible(place(undefined, lies), 'NORMAL');
      assert.equal(normal.widthRatio, 1);
      assert.deepEqual(draw(normal), draw(former));
    }
});
