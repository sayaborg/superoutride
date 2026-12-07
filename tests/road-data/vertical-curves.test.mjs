import assert from 'node:assert/strict';
import test from 'node:test';
import { verticalCurves, verticalCurvesLap } from '../../tools/road-data/shared/vertical-curves.ts';
import { profileOf } from '../../tools/road-data/shared/road-profile.ts';
import { GRADE_LIMIT, VERTICAL_RADII } from '../../tools/road-data/shared/shared-constants.ts';

const radii = VERTICAL_RADII.outrun;
const [fall, rise] = [1 / radii.crest, 1 / radii.dip];
/** A road of grade changes `[from, to, change]`, kinks `[at, change]`. */
const road = (bends, kinks = []) =>
  profileOf(
    bends.map(([from, to, change]) => ({ from, to, curvature: change / (to - from) })),
    [],
    kinks.map(([at, change]) => ({ at, change })),
  );
/** The most two profiles' heights differ over `[0, length]`, every 0.1 m. */
const most = (p, q, length) => {
  let d = 0;
  for (let s = 0; s <= length; s += 0.1) d = Math.max(d, Math.abs(p.height(s) - q.height(s)));
  return d;
};
/** The laid road's curves of either radius, `[from, to, kind]`. */
const curves = (q) =>
  q.bends
    .filter((b) => Math.abs(b.curvature + fall) < 1e-12 || Math.abs(b.curvature - rise) < 1e-12)
    .map((b) => [b.from, b.to, b.curvature < 0 ? 'crest' : 'dip']);

test('a road within the radii is kept as it is', () => {
  const p = road([
    [100, 200, 0.1],
    [300, 400, -0.1],
  ]);
  assert.equal(verticalCurves(p, 1000, radii, GRADE_LIMIT), p);
});

test('a sharp crest and a sharp dip become one curve of their radius each, touching the road at both ends', () => {
  const p = road(
    [
      [500, 510, -0.2],
      [700, 702, 0.1],
    ],
    [[100, 0.1]],
  );
  const q = verticalCurves(p, 1000, radii, GRADE_LIMIT);
  const laid = curves(q);
  // The kink up at 100 m, the crest about 500 m (20 % at 1/500, 100 m) and the dip about 700 m (10 % at 1/50, 5 m).
  assert.deepEqual(
    laid.map(([, , kind]) => kind),
    ['dip', 'crest', 'dip'],
  );
  const [, [a, b], [c, d]] = laid;
  assert.ok(Math.abs(b - a - 0.2 * radii.crest) < 1e-6 && a < 500 && b > 510);
  assert.ok(Math.abs(d - c - 0.1 * radii.dip) < 1e-6 && c < 700 && d > 702);
  for (const [from, to] of laid)
    for (const s of [from, to]) {
      assert.ok(Math.abs(q.height(s) - p.height(s)) < 1e-9);
      assert.ok(Math.abs(q.grade(s) - p.grade(s)) < 1e-9);
    }
  // Outside the curves nothing changes; the road's end keeps its height.
  for (const s of [50, 300, 600, 900, 1000]) assert.ok(Math.abs(q.height(s) - p.height(s)) < 1e-9);
});

test('the nearest road: along a crest it lies below the road, along a dip above it', () => {
  const p = road(
    [],
    [
      [200, 0.15],
      [300, -0.33],
      [374, 0.18],
    ],
  );
  const q = verticalCurves(p, 600, radii, GRADE_LIMIT);
  for (const [a, b, kind] of curves(q))
    for (let s = a; s <= b; s += 0.05) {
      const above = q.height(s) - p.height(s);
      assert.ok(kind === 'crest' ? above <= 1e-6 : above >= -1e-6, `${kind} at ${s}: ${above}`);
    }
  assert.ok(q.bends.every((b) => b.curvature >= -fall * (1 + 1e-9) && b.curvature <= rise * (1 + 1e-9)));
});

test('the answer does not depend on the step that finds the curves', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bends = Array.from({ length: 200 }, (_, k) => [10 * k, 10 * k + 10, (random() - 0.5) * 0.04]);
  const kinks = Array.from({ length: 20 }, (_, k) => [37 + 97 * k, (random() - 0.5) * 0.06]);
  const p = road(bends, kinks);
  const [coarse, fine] = [
    verticalCurves(p, 2000, radii, GRADE_LIMIT, 0.5),
    verticalCurves(p, 2000, radii, GRADE_LIMIT, 0.25),
  ];
  assert.ok(most(coarse, fine, 2000) < 1e-6);
});

test('a stretch at the start chooses the grade there; the end keeps its height', () => {
  const p = road([[0, 5, -0.15]]);
  const q = verticalCurves(p, 1000, radii, GRADE_LIMIT);
  assert.equal(q.height(0), 0);
  assert.ok(Math.abs(q.height(1000) - p.height(1000)) < 1e-9);
  assert.ok(q.kinks.some((k) => k.at === 0));
});

test('a lap closes in height and grade', () => {
  const lap = 2000;
  const p = road([
    [0, 5, -0.05],
    [490, 510, 0.1],
    [990, 1010, -0.1],
    [1490, 1510, 0.1],
    [1995, 2000, -0.05],
  ]);
  assert.ok(Math.abs(p.height(lap)) < 1e-9 && Math.abs(p.grade(lap) - p.grade(0)) < 1e-12);
  const q = verticalCurvesLap(p, lap, radii, GRADE_LIMIT);
  assert.notEqual(q, p);
  assert.ok(Math.abs(q.height(lap)) < 1e-9);
  assert.ok(Math.abs(q.grade(lap - 1e-9) - q.grade(0)) < 1e-9);
});

test('a road steeper than the limit is held at it there, and kept as it is elsewhere', () => {
  // Up to 40 % and back within the radii: held level at 30 % between where it passes 30 %.
  const p = road([
    [100, 300, 0.4],
    [500, 700, -0.4],
  ]);
  const q = verticalCurves(p, 1000, radii, GRADE_LIMIT);
  for (let s = 0; s <= 1000; s += 0.5)
    assert.ok(Math.abs(q.grade(s) - Math.min(GRADE_LIMIT, p.grade(s))) < 1e-12, `grade at ${s} m`);
  // The height past it is lower by what the limit held back; heights are not asked.
  assert.ok(q.height(1000) < p.height(1000));
});

test('the nearest road within the limit and the radii: a crest from 40 % to −40 % turns about its middle', () => {
  const p = road(
    [],
    [
      [0, 0.4],
      [1000, -0.8],
    ],
  );
  const q = verticalCurves(p, 2000, radii, GRADE_LIMIT);
  const laid = curves(q);
  assert.equal(laid.length, 1);
  const [[a, b, kind]] = laid;
  // From 30 % to −30 % at 1/500: 300 m, its middle on the kink by symmetry.
  assert.equal(kind, 'crest');
  assert.ok(Math.abs(b - a - 2 * GRADE_LIMIT * radii.crest) < 1e-6 && Math.abs((a + b) / 2 - 1000) < 1e-6);
  for (let s = 0; s <= 2000; s += 0.5) assert.ok(Math.abs(q.grade(s)) <= GRADE_LIMIT + 1e-12);
  // Moved either way along the road, the curve lies farther from the road's grades.
  const cost = (shift) => {
    let sum = 0;
    for (let s = 0; s <= 2000; s += 0.05) {
      const g = Math.max(-GRADE_LIMIT, Math.min(GRADE_LIMIT, GRADE_LIMIT - (s - a - shift) / radii.crest));
      sum += (g - p.grade(s)) ** 2;
    }
    return sum;
  };
  assert.ok(cost(0) < cost(1) && cost(0) < cost(-1));
});

test('a lap the limit holds so that it no longer closes in height stops the conversion', () => {
  const lap = 1000;
  // Up at 40 % for 100 m, then down at 10 % for 400 m: closed, but held at 30 % it no longer is.
  const p = road(
    [],
    [
      [200, 0.4],
      [300, -0.5],
      [700, 0.1],
    ],
  );
  assert.ok(Math.abs(p.height(lap)) < 1e-9);
  assert.throws(() => verticalCurvesLap(p, lap, radii, GRADE_LIMIT), /no longer closes/);
});
