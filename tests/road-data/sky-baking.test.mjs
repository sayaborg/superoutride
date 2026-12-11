import assert from 'node:assert/strict';
import test from 'node:test';
import { compileTilePicture } from '../../src/image/tile-picture.ts';
import {
  bakeSky,
  bandCopies,
  bandScale,
  SKY_HEIGHT,
  SKY_WIDTH,
  SkyBandsReport,
  TRANSPARENT,
} from '../../tools/road-data/shared/sky-baking.ts';

/** A band `rows` rows tall, `width` pixels, each pixel `color(x, y)`, its bottom row the first above the horizon. */
const band = (width, color, extra = {}, rows = 2) => ({
  width,
  pixels: Int32Array.from({ length: rows * width }, (_, i) => color(i % width, Math.floor(i / width))),
  bottom: -1,
  middle: 0,
  ...extra,
});
const RED = 31 << 10,
  BLUE = 31,
  GREEN = 31 << 5;
const ramp = { rows: [GREEN] };
/** Sky row `y` of `sky`, painted as the game paints it. */
function skyRow(sky, y) {
  const row = new Uint16Array(SKY_WIDTH);
  compileTilePicture(sky).paintRow(row, 0, 0, y, SKY_WIDTH);
  return row;
}

test("a band's copies a turn are the whole number whose scale lies nearest its own size", () => {
  // The widths the originals' bands show, their copies a turn and their scales to the thousandth.
  const expected = [
    [256, 6, 0.979],
    [512, 3, 0.979],
    [704, 2, 1.068],
    [768, 2, 0.979],
    [912, 2, 0.825],
    [1024, 2, 0.734],
    [1280, 1, 1.175],
    [1408, 1, 1.068],
    [1536, 1, 0.979],
    [2048, 1, 0.734],
  ];
  for (const [width, copies, scale] of expected) {
    assert.equal(bandCopies(width), copies, `${width} pixels`);
    assert.equal(Math.round(bandScale(width) * 1000) / 1000, scale, `${width} pixels`);
  }
  // Against every whole number of copies, none lies nearer; a band wider than the sky is one copy.
  for (let width = 1; width <= 4096; width++) {
    const away = (n) => Math.abs(Math.log(SKY_WIDTH / (n * width)));
    const n = bandCopies(width);
    for (let m = 1; m <= Math.ceil(SKY_WIDTH / width) + 1; m++) assert.ok(away(n) <= away(m), `${width}: ${n}, ${m}`);
  }
  assert.throws(() => bandCopies(0), Error);
});

test("a band repeats its copies round the sky, its middle over the facing band's", () => {
  // The facing band, 1504 pixels (one copy, scale 1), blue, its middle at 300. Over it a band of 752 pixels (two copies,
  // scale 1), red only at its pixel 100, its middle there: it shows at the sky's column 300 and a half turn on.
  const facing = band(1504, () => BLUE, { middle: 300 });
  const near = band(752, (x) => (x === 100 ? RED : TRANSPARENT), { middle: 100 });
  const row = skyRow(bakeSky('test', { layers: [facing, near], facing: 0, ramp }, 1, 0), 319);
  assert.deepEqual([row[299], row[300], row[301]], [BLUE, RED, BLUE]);
  assert.equal(row[300 + 752], RED);
});

test("a band is as tall as its scale times its pixels' aspect, the ramp above it", () => {
  // A band 2048 pixels (scale 0.734), 20 rows of red, aspect 1: its 20 rows fill about 15 above the horizon.
  const tall = band(2048, () => RED, {}, 20);
  const sky = bakeSky('test', { layers: [tall], facing: 0, ramp }, 1, 0);
  assert.equal(skyRow(sky, 319)[0], RED);
  assert.equal(skyRow(sky, 320 - 14)[0], RED);
  assert.equal(skyRow(sky, 320 - 17)[0], GREEN, 'the ramp above the shrunken band');
  // At aspect 2 the same band fills about 29 rows.
  const stretched = bakeSky('test', { layers: [tall], facing: 0, ramp }, 2, 0);
  assert.equal(skyRow(stretched, 320 - 28)[0], RED);
  assert.equal(skyRow(stretched, 320 - 31)[0], GREEN);
});

test("a band's place below the horizon scales as its rows do", () => {
  // A band 2048 pixels (scale 0.734), its 4 rows blue, its bottom row 20 rows above the horizon: it lies about 15 above.
  const high = band(2048, () => BLUE, { bottom: -21 }, 4);
  const sky = bakeSky('test', { layers: [high], facing: 0, ramp }, 1, 0);
  assert.equal(skyRow(sky, 319)[0], GREEN);
  assert.equal(skyRow(sky, 320 - 17)[0], BLUE);
  assert.equal(skyRow(sky, 320 - 12)[0], GREEN);
});

test('a band that touches another in the original lies on it as laid, whatever their scales', () => {
  // Red, 2048 pixels (scale 0.734), 20 rows down to the horizon; blue, 1504 pixels (scale 1), 10 rows on it. Each at its
  // own scale from the horizon would leave the ramp between them; blue lies on red as red is laid, 10 rows tall.
  const low = band(2048, () => RED, {}, 20);
  const high = band(1504, () => BLUE, { bottom: -21 }, 10);
  for (const layers of [
    [low, high],
    [high, low],
  ]) {
    const sky = bakeSky('test', { layers, facing: 0, ramp }, 1, 0);
    const column = Array.from({ length: 320 }, (_, y) => skyRow(sky, y)[0]);
    const red = column.indexOf(RED);
    assert.equal(column[red - 1], BLUE, 'no ramp between them');
    assert.equal(column.filter((c) => c === BLUE).length, 10);
    assert.equal(column[red - 11], GREEN);
  }
});

test('a sky of no band is its ramp', () => {
  const sky = bakeSky('test', { layers: [], facing: 0, ramp }, 1, 0);
  assert.equal(skyRow(sky, 0)[700], GREEN);
  assert.equal(skyRow(sky, 320)[700], 0);
});

test('a sky that shows its far view below the horizon goes on with its bands, each column as its row above', () => {
  // Blue, its 2 rows reaching the horizon, over red below it in its left half alone: below them, each column's color.
  const near = band(1504, () => BLUE);
  const low = band(1504, (x) => (x < 752 ? RED : TRANSPARENT), { bottom: 3 }, 4);
  const sky = bakeSky('test', { layers: [near, low], facing: 0, ramp }, 1, null);
  assert.deepEqual([skyRow(sky, 600)[0], skyRow(sky, 600)[1000]], [RED, BLUE]);
  assert.equal(skyRow(sky, 0)[1000], GREEN);
});

test("below its horizon a sky is the farthest ground's color where it first shows", () => {
  const at = (offset) => ({ joint: 'a', offset });
  const strip = (left, right, color, from = 0, to = 100) => ({
    kind: 'strip',
    start: at(from),
    end: at(to),
    left,
    right,
    color,
    material: null,
  });
  const sky = (image, s) => ({
    at: at(s),
    name: 'X',
    background: { image, horizonY: 320, yawOrigin: 0 },
    transition: 0,
  });
  const section = (strips, environments) => ({ id: 's', plan: [{ id: 'a', length: 100 }], strips, environments });
  const courses = [
    {
      name: 'one',
      document: {
        sections: [
          section(
            [
              strip(null, -5, RED, 0, 50),
              strip(null, -5, { near: GREEN, far: [{ beyond: 100, color: { from: GREEN, to: BLUE } }] }, 50, 100),
              strip(5, null, GREEN),
              strip(-5, 5, 0x1234),
            ],
            [sky('first', 0), sky('far', 60), sky('first', 80)],
          ),
        ],
      },
    },
    // Transparent ground on the left, none open on the right: the course's own; then no ground either side.
    { name: 'two', document: { sections: [section([strip(null, 0, 'transparent')], [sky('right', 0)])] }, ground: RED },
    { name: 'three', document: { sections: [section([strip(null, null, 'transparent')], [sky('none', 0)])] } },
  ];
  const report = new SkyBandsReport();
  for (const name of ['first', 'far', 'right', 'none']) report.lay(name, () => ({ layers: [], facing: 0, ramp }), 1);
  const files = new Map();
  report.write({ courses, file: (place, text) => files.set(place, JSON.parse(text)) });
  const below = (name) => skyRow(files.get(`images/${name}.json`), SKY_HEIGHT - 1)[0];
  // The left's where both sides have one; the farthest of colors by distance, the one a change goes to.
  assert.deepEqual(['first', 'far', 'right', 'none'].map(below), [RED, BLUE, RED, GREEN]);
  assert.deepEqual(report.below, {
    sidesDiffer: [
      { course: 'one', section: 's', s: 0 },
      { course: 'one', section: 's', s: 60 },
    ],
    noGround: 1,
    reshown: 1,
  });
  // A sky laid that no course shows.
  const unseen = new SkyBandsReport();
  unseen.lay('unseen', () => ({ layers: [], facing: 0, ramp }), 1);
  assert.throws(() => unseen.write({ courses, file() {} }), /No course shows sky unseen/);
});
