import assert from 'node:assert/strict';
import test from 'node:test';
import { STRIP_ACTIVE_LIMIT, compileStripGround } from '../../src/course/strip-ground.js';
import { createStripBudget } from '../../src/course/strip-budget.js';
import { COURSE_DOCUMENT_LIMITS } from '../../src/course/course-limits.js';
import { createStripGroundSampler, createStripRenderMetrics } from '../../src/view/strip-ground-sampler.js';

// Bit 15 is never set in an RGB555 pixel, so it marks pixels the ground leaves unchanged.
const BG = 0x8000,
  WHITE = 32767,
  RED = 31 << 10,
  BLUE = 31;
const piece = (start, end, left, right, color, leftEnd = left, rightEnd = right) => ({
  start,
  end,
  left: left === null ? null : { start, end, from: left, to: leftEnd },
  right: right === null ? null : { start, end, from: right, to: rightEnd },
  value: color,
});
const whole = (ground) => [{ ground, start: 0, end: ground.length, lateralOrigin: 0 }];
function row(intervals, { s = 4, l = -4, stepL = 0.25, count = 32 } = {}) {
  const pixels = new Uint16Array(count).fill(BG);
  // Pixel i at lateral l + i × stepL.
  const laterals = { first: 0, k: 1, times: stepL, minus: stepL / 2 - l, over: 1 };
  createStripGroundSampler(intervals).sampleSpan(pixels, 0, count, s, laterals, 0, createStripRenderMetrics());
  return pixels;
}

test('ordered Strips preserve transparency, black, half-open edges, open sides and immutable publication', async () => {
  const pieces = [
    piece(0, 16, null, null, RED),
    piece(8, 12, -4, 4, WHITE),
    piece(0, 16, -2, 2, BLUE),
    piece(7, 13, 0, 1, null),
    piece(0, 16, 1, 2, 0),
  ];
  const ground = await compileStripGround(16, pieces, '', createStripBudget());
  const options = { s: 9, l: -3, stepL: 1, count: 8 };
  const expected = [WHITE, BLUE, BLUE, null, 0, WHITE, WHITE, RED].map((c) => (c === null ? BG : c));
  assert.deepEqual(Array.from(row(whole(ground), options)), expected);
  pieces[0].value = BLUE;
  assert.deepEqual(Array.from(row(whole(ground), options)), expected);
  assert.throws(() => {
    ground.metrics.maxActiveStrips = 0;
  }, TypeError);
  assert.deepEqual(Array.from(row(whole(ground), { ...options, l: -1e6, stepL: 2e6, count: 2 })), [RED, RED]);
  const active = Array.from({ length: STRIP_ACTIVE_LIMIT }, () => piece(0, 2, null, null, RED));
  assert.equal(
    (await compileStripGround(2, active, '', createStripBudget())).metrics.maxActiveStrips,
    STRIP_ACTIVE_LIMIT,
  );
});

test('every pixel reads the Strip containing its point, a point on a boundary the side of the greater coordinate', async () => {
  // One metre of each color in turn, nothing averaged at any station.
  const colors = [RED, BLUE, WHITE];
  const ground = await compileStripGround(
    16,
    Array.from({ length: 16 }, (_, i) => piece(i, i + 1, null, null, colors[i % 3])),
    '',
    createStripBudget(),
  );
  for (const s of [0, 0.2, 1, 4.6, 12.25, 15, 16])
    assert.ok(
      row(whole(ground), { s }).every((p) => p === colors[Math.min(15, Math.floor(s)) % 3]),
      `s ${s}`,
    );
  // An edge moving from l = 0 to 6 over [0.5, 6.5), at 3 by s = 3.5: a point on it reads the Strip to its right, and the
  // Strip begins at its first station.
  const moving = await compileStripGround(
    6.5,
    [piece(0, 6.5, null, null, RED), piece(0.5, 6.5, 0, null, BLUE, 6, null)],
    '',
    createStripBudget(),
  );
  assert.deepEqual(Array.from(row(whole(moving), { s: 0.5, l: -1, stepL: 0.5, count: 4 })), [RED, RED, BLUE, BLUE]);
  assert.deepEqual(Array.from(row(whole(moving), { s: 3.5, l: 2, stepL: 1, count: 3 })), [RED, BLUE, BLUE]);
  assert.deepEqual(Array.from(row(whole(moving), { s: 0.25, l: 2, stepL: 1, count: 1 })), [RED]);
  // A seam belongs to the occurrence after it.
  const red = await compileStripGround(8, [piece(0, 8, null, null, RED)], '', createStripBudget());
  const blue = await compileStripGround(8, [piece(0, 8, null, null, BLUE)], '', createStripBudget());
  const intervals = [
    { ground: red, start: 0, end: 8, lateralOrigin: 100 },
    { ground: blue, start: 8, end: 16, lateralOrigin: -20 },
  ];
  assert.ok(row(intervals, { s: 8 }).every((p) => p === BLUE));
  assert.ok(row(intervals, { s: 7.999 }).every((p) => p === RED));
});

test('lateral rebasing reads the same points in either scan direction', async () => {
  const ground = await compileStripGround(
    16,
    [piece(0, 16, null, null, RED), piece(0, 16, -2, 2, null), piece(0, 16, 3, 6, BLUE, -5, -2)],
    '',
    createStripBudget(),
  );
  for (const stepL of [0.5, -0.5]) {
    const l = stepL > 0 ? -12 : 12;
    const args = { s: 7.37, l, stepL, count: 48 };
    const batch = row(whole(ground), args);
    assert.deepEqual(
      batch,
      Uint16Array.from({ length: 48 }, (_, i) => row(whole(ground), { ...args, l: l + i * stepL, count: 1 })[0]),
    );
    assert.deepEqual(
      batch,
      row([{ ...whole(ground)[0], lateralOrigin: 11.75, start: 100, end: 100 + ground.length }], {
        ...args,
        s: 107.37,
        l: l - 11.75,
      }),
    );
  }
});

test('a table spends each span it holds, a transparent one too, and none is made past the ceiling', async () => {
  // Stripes along the road with clear ground between them, cut across by clear pieces that show nothing.
  const [stripes, cuts] = [20, 50];
  const pieces = [
    ...Array.from({ length: stripes }, (_, i) => piece(0, 100, 2 * i, 2 * i + 1, RED)),
    ...Array.from({ length: cuts }, (_, i) => piece(2 * i, 2 * i + 1, -10, -9, null)),
  ];
  const spans = 2 * cuts * (2 * stripes + 1);
  const spent = async (before) => {
    const budget = createStripBudget();
    budget.spend('stripSpans', before, '', '');
    return compileStripGround(100, pieces, '/strips', budget);
  };
  const { reader } = await spent(COURSE_DOCUMENT_LIMITS.stripSpans - spans);
  const slab = { start: 0, end: 0, colors: [], edges: [] };
  let held = 0;
  for (let i = 0; i < reader.slabCount; i++) held += reader.readSlab(i, slab).colors.length;
  assert.equal(held, spans);
  await assert.rejects(spent(COURSE_DOCUMENT_LIMITS.stripSpans - spans + 1), {
    code: 'resource_limit',
    path: '/strips',
  });
});
