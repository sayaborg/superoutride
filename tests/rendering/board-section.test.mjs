import assert from 'node:assert/strict';
import test from 'node:test';
import { collectVisibleCourseSprites } from '../../src/view/course-sprite.js';
import { drawScaledSprite, scaledSpriteBounds } from '../../src/view/sprite.js';
import { SoftwareSurface } from '../../src/view/software-surface.js';
import { IndexedPattern } from '../../src/image/indexed-image.js';
import { extendedColumn, extendedRow } from '../../src/image/sprite.js';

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
  shadow: { s: 12, l: 2 },
  asset: lies ? { ...asset, lies: true } : asset,
  ...(heading !== undefined && { heading }),
});
const visible = (sprite, drawing = 'BOARD') => collectVisibleCourseSprites([sprite], camera, 1, 100, drawing)[0];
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
  for (const turn of [Math.PI / 2, -Math.PI / 2, (5 * Math.PI) / 2]) {
    const level = { ...camera, yaw: 0 };
    assert.equal(collectVisibleCourseSprites([place(turn)], level, 1, 100, 'BOARD').length, 0, `turned ${turn}`);
  }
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

// Columns a board all but edge on puts a pixel at.
const FAR = Array.from({ length: 16 }, (_, i) => Math.floor(7.7e18 + i * Math.PI * 1e15));

test('a continuing picture reads a texel of its own however far beyond it a pixel lies', () => {
  const extend = { left: 3, right: 2, up: 3 };
  for (const far of [1, 2, 3, 4, 7, 1e9 + 1, ...FAR]) {
    const left = extendedColumn(-far, WIDTH, extend),
      right = extendedColumn(WIDTH - 1 + far, WIDTH, extend),
      up = extendedRow(-far, HEIGHT, extend.up);
    assert.ok(Number.isInteger(left) && left >= 0 && left < extend.left, `column -${far} reads ${left}`);
    assert.ok(
      Number.isInteger(right) && right >= WIDTH - extend.right && right < WIDTH,
      `column ${far} reads ${right}`,
    );
    for (const count of [2, 3, 5])
      assert.equal(
        extendedColumn(-far, WIDTH, { left: count }),
        Number(((BigInt(-far) % BigInt(count)) + BigInt(count)) % BigInt(count)),
      );
    assert.ok(Number.isInteger(up) && up >= 0 && up < extend.up, `row -${far} reads ${up}`);
  }
  // Its outermost columns and rows repeat outward from its edge.
  assert.deepEqual(
    [-1, -2, -3, -4].map((column) => extendedColumn(column, WIDTH, extend)),
    [2, 1, 0, 2],
  );
  assert.deepEqual(
    [0, 1, 2].map((beyond) => extendedColumn(WIDTH + beyond, WIDTH, extend)),
    [14, 15, 14],
  );
  assert.deepEqual(
    [-1, -2, -3, -4].map((row) => extendedRow(row, HEIGHT, extend.up)),
    [2, 1, 0, 2],
  );
});

test('a picture continuing sideways draws at each pixel the texel its centre meets, however wide its texels', () => {
  // Three colors by column, its fourth column of every eight clear.
  const symbols = Array.from({ length: WIDTH * HEIGHT }, (_, i) => (i % 8 === 3 ? 0 : 1 + ((i % WIDTH) % 3)));
  const level = { ...frame, pattern: new IndexedPattern(WIDTH, HEIGHT, symbols) },
    palette = [0, 0x001f, 0x7c00, 0x03e0],
    top = 5.17;
  for (const extend of [{ left: 1 }, { right: 1 }, { left: 1, right: 1 }, { left: 5, right: 6 }, { up: 2 }])
    for (const texel of [0.3, 1, 2.7, 9])
      // About the frame's middle, near its right edge, and wholly off either side.
      for (const [x, k] of [21.3, 61.3, -200.3, 300.3].flatMap((at) => [1, 1.5].map((k) => [at, k]))) {
        const surface = new SoftwareSurface(64 * k, 48 * k);
        surface.clear(0x1234);
        const picture = { name: 'board', extend, levels: [{ ...level, paletteRgb555: palette, shadow: null }] };
        const drawn = drawScaledSprite(
          surface,
          picture,
          x,
          top + texel * (HEIGHT - 0.5),
          40 * texel,
          0,
          surface.height,
          1,
          1,
          k,
        );
        const left = x - texel * (level.anchorX + 0.5);
        const met = { outputSamples: 0, writtenPixels: 0 };
        for (let row = 0; row < surface.height; row++)
          for (let i = 0; i < surface.width; i++) {
            const v = extendedRow(Math.floor(((row + 0.5) / k - top) / texel), HEIGHT, extend.up ?? 0),
              u = extendedColumn(Math.floor(((i + 0.5) / k - left) / texel), WIDTH, extend),
              symbol = u < 0 || v < 0 ? 0 : symbols[v * WIDTH + u];
            if (u >= 0 && v >= 0) met.outputSamples++;
            if (symbol) met.writtenPixels++;
            const expected = symbol ? palette[symbol] : 0x1234;
            if (surface.pixels[row * surface.width + i] !== expected)
              assert.fail(`${JSON.stringify(extend)} at ${texel}, k ${k}: pixel (${i}, ${row}), x ${x}`);
          }
        assert.deepEqual(drawn, met);
      }
});
