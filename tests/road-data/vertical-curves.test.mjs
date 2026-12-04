import assert from 'node:assert/strict';
import test from 'node:test';
import { verticalCurves, verticalCurvesLap } from '../../tools/road-data/shared/vertical-curves.ts';
import { profileOf } from '../../tools/road-data/shared/road-profile.ts';
import { VERTICAL_RADII } from '../../tools/road-data/shared/shared-constants.ts';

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
  assert.equal(verticalCurves(p, 1000, radii), p);
});

test('a sharp crest and a sharp dip become one curve of their radius each, touching the road at both ends', () => {
  const p = road(
    [
      [500, 510, -0.2],
      [700, 702, 0.1],
    ],
    [[100, 0.1]],
  );
  const q = verticalCurves(p, 1000, radii);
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
  const q = verticalCurves(p, 600, radii);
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
  const [coarse, fine] = [verticalCurves(p, 2000, radii, 0.5), verticalCurves(p, 2000, radii, 0.25)];
  assert.ok(most(coarse, fine, 2000) < 1e-6);
});

test('a stretch at the start chooses the grade there; the end keeps its height', () => {
  const p = road([[0, 5, -0.15]]);
  const q = verticalCurves(p, 1000, radii);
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
  const q = verticalCurvesLap(p, lap, radii);
  assert.notEqual(q, p);
  assert.ok(Math.abs(q.height(lap)) < 1e-9);
  assert.ok(Math.abs(q.grade(lap - 1e-9) - q.grade(0)) < 1e-9);
});
