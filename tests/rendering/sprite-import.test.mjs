import assert from 'node:assert/strict';
import test from 'node:test';
import { importSprite, readSpriteRecipe } from '../../tools/graphics/sprite-import.ts';
import { rgb555ToRgba } from '../../src/image/rgb555.js';

const grey = (level) => (level << 10) | (level << 5) | level;
/** A palette of `colors` in slots 1 on, the last repeated. */
const slots = (...colors) => [0, ...Array.from({ length: 15 }, (_, i) => colors[Math.min(i, colors.length - 1)])];

/** A 4 × 3 source 2 texels a pixel across, so its crop of 4 × 3 pixels makes a master of 8 × 6. */
const image = (codes) => ({ width: 4, height: 3, pixels: Uint32Array.from(codes, rgb555ToRgba) });
const recipe = (palettes, more = {}) =>
  readSpriteRecipe({
    format: 'superoutride.sprite-recipe',
    version: 7,
    crop: { x: 0, y: 0, width: 4, height: 3 },
    widthMeters: 8 / 40,
    anchor: { x: 1.5 },
    mask: [],
    palettes,
    ...more,
  });
const source = image([31, 20, 12, 4, 31, 20, 12, 4, 31, 20, 12, 4].map(grey));
/** The colors a master shows, texel by texel, in its default palette. */
const shown = ({ indices, palettes, defaultPalette }) => indices.map((slot) => palettes[defaultPalette].colors[slot]);

test("a recipe's default palette is the one it names, whatever order its palettes are written or read in (T30)", () => {
  const day = slots(...[31, 20, 12, 4].map(grey)),
    night = slots(...[15, 10, 6, 2].map(grey));
  // A name that is a number is read before every other, wherever it is written.
  const one = importSprite(source, recipe({ default: 'day', colors: { day, 2: night } }), 'one'),
    other = importSprite(source, recipe({ default: 'day', colors: { 2: night, day } }), 'one');
  assert.deepEqual(one, other);
  assert.equal(one.defaultPalette, 'day');
  assert.deepEqual(shown(one).slice(0, 8), [31, 31, 20, 20, 12, 12, 4, 4].map(grey));
  assert.throws(() => recipe({ default: 'dusk', colors: { day } }), /names one of the palettes/);
});

test('slots of one color in the default palette are one color in every other, or one of them is never drawn', () => {
  const [red, blue, green] = [31 << 10, 31, 31 << 5];
  const palettes = (other) => ({ default: 'day', colors: { day: slots(red, red, blue), night: other } });
  assert.throws(
    () => recipe(palettes(slots(blue, green, red))),
    (error) => error.path === '/palettes/colors/night/2',
  );
  assert.ok(recipe(palettes(slots(green, green, red))));
});

test('every dither chooses one color where a texel is equally near two, whatever the order of the slots (T31)', () => {
  // Two colors apart by one channel alone are equally near a texel of neither when they differ from it alike.
  const red = 31 << 10,
    blue = 31;
  const black = image(Array(12).fill(0));
  for (const dither of ['none', 'ordered', 'diffusion']) {
    const [a, b] = [slots(red, blue), slots(blue, red)].map((palette) =>
      shown(importSprite(black, recipe({ default: 'p', colors: { p: palette } }, { dither }), 'tie')),
    );
    assert.deepEqual(a, b, dither);
    assert.equal(a[0], blue, dither);
  }
});

test('a last row the crop fills in part is padded with nothing, and the anchor keeps its point of the picture', () => {
  const master = importSprite(
    source,
    recipe(null, { crop: { x: 1, y: 0, width: 3, height: 2 }, widthMeters: 4 / 40, anchor: { x: 2, y: 1 } }),
    'padded',
  );
  // 3 × 2 pixels at 4 across are 2 2/3 rows: three, the last two thirds covered.
  assert.deepEqual([master.width, master.height], [4, 3]);
  assert.ok(Math.abs(master.anchorX - 1.5) < 1e-12);
  assert.ok(Math.abs(master.anchorY - 1.5) < 1e-12);
  const half = importSprite(
    source,
    recipe(null, { crop: { x: 0, y: 0, width: 4, height: 1 }, widthMeters: 1 / 40 }),
    'q',
  );
  assert.deepEqual([half.width, half.height, half.indices], [1, 1, [0]]);
});
