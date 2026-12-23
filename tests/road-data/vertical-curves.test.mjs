import assert from 'node:assert/strict';
import test from 'node:test';
import { verticalCurves, verticalCurvesLap } from '../../tools/road-data/shared/vertical-curves.ts';
import { moundGrades } from '../../tools/road-data/shared/jump-mound.ts';
import { profileOf } from '../../tools/road-data/shared/road-profile.ts';
import { VERTICAL_RULES } from '../../tools/road-data/shared/shared-constants.ts';

const { radii, limit } = VERTICAL_RULES.outrun;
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
  assert.equal(verticalCurves(p, 1000, radii, limit), p);
});

test('a sharp crest and a sharp dip become one curve of their radius each, touching the road at both ends', () => {
  const p = road(
    [
      [500, 510, -0.2],
      [700, 702, 0.1],
    ],
    [[100, 0.1]],
  );
  const q = verticalCurves(p, 1000, radii, limit);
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
  const q = verticalCurves(p, 600, radii, limit);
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
  const [coarse, fine] = [verticalCurves(p, 2000, radii, limit, 0.5), verticalCurves(p, 2000, radii, limit, 0.25)];
  assert.ok(most(coarse, fine, 2000) < 1e-6);
});

test('a stretch at the start chooses the grade there; the end keeps its height', () => {
  const p = road([[0, 5, -0.15]]);
  const q = verticalCurves(p, 1000, radii, limit);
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
  const q = verticalCurvesLap(p, lap, radii, limit);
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
  const q = verticalCurves(p, 1000, radii, limit);
  for (let s = 0; s <= 1000; s += 0.5)
    assert.ok(Math.abs(q.grade(s) - Math.min(limit, p.grade(s))) < 1e-12, `grade at ${s} m`);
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
  const q = verticalCurves(p, 2000, radii, limit);
  const laid = curves(q);
  assert.equal(laid.length, 1);
  const [[a, b, kind]] = laid;
  // From 30 % to −30 % at 1/500: 300 m, its middle on the kink by symmetry.
  assert.equal(kind, 'crest');
  assert.ok(Math.abs(b - a - 2 * limit * radii.crest) < 1e-6 && Math.abs((a + b) / 2 - 1000) < 1e-6);
  for (let s = 0; s <= 2000; s += 0.5) assert.ok(Math.abs(q.grade(s)) <= limit + 1e-12);
  // Moved either way along the road, the curve lies farther from the road's grades.
  const cost = (shift) => {
    let sum = 0;
    for (let s = 0; s <= 2000; s += 0.05) {
      const g = Math.max(-limit, Math.min(limit, limit - (s - a - shift) / radii.crest));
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
  assert.throws(() => verticalCurvesLap(p, lap, radii, limit), /no longer closes/);
});

/**
 * Whether `q` is the rule's answer for `p` over `[0, length]`, by the rule's own conditions: its grade within the limit
 * and its bends within the radii; outside its curves its grade the road's held within the limit; each curve keeping
 * the road's rise over it, a crest's laid road at or below the road along it and a dip's at or above it, from its start.
 */
const keepsTheRule = (p, q, length, radii, limit) => {
  const [fall, rise] = [1 / radii.crest, 1 / radii.dip];
  for (const b of q.bends) assert.ok(b.curvature >= -fall * (1 + 1e-9) && b.curvature <= rise * (1 + 1e-9));
  assert.deepEqual(q.kinks, []);
  // The curves, adjacent bends of one radius one.
  const laid = [];
  for (const b of q.bends
    .filter((b) => b.curvature === -fall || b.curvature === rise)
    .sort((x, y) => x.from - y.from)) {
    const last = laid.at(-1);
    if (last && last.to === b.from && last.curvature === b.curvature) last.to = b.to;
    else laid.push({ ...b });
  }
  const clip = (g) => Math.max(-limit, Math.min(limit, g));
  for (let s = 0; s <= length; s += 0.05) {
    assert.ok(Math.abs(q.grade(s)) <= limit + 1e-9);
    if (!laid.some((c) => s >= c.from && s <= c.to))
      assert.ok(Math.abs(q.grade(s) - clip(p.grade(s))) < 1e-8, `at ${s}`);
  }
  for (const c of laid) {
    const above = (s) => q.height(s) - q.height(c.from) - (p.height(s) - p.height(c.from));
    assert.ok(Math.abs(above(c.to)) < 1e-6, `rise over ${c.from} to ${c.to}`);
    for (let s = c.from; s <= c.to; s += Math.min(0.05, (c.to - c.from) / 8))
      assert.ok(c.curvature < 0 ? above(s) <= 1e-6 : above(s) >= -1e-6, `side about ${s}`);
  }
  return laid;
};

test('a grade wave whose curves need stretches shorter than the stations is solved: SPAIN about 2,056.6 m', () => {
  // A grade wave of 9 % and 36 m, as CONTINENTAL CIRCUS SPAIN's about 2,056.6 m: bends 0.83 m long with one 0.07 m long
  // and 1.3 times as tight between, twice; at a crest's 600 m and a dip's 60 m its crests are long and its dips just
  // tighter, and its stations meet nearer than a micrometre where its second wave begins.
  const [start, period, amplitude] = [100.5, 36, 0.09];
  const bends = [];
  for (let s = start, k = 0; s < start + 2 * period - 1e-9; k++) {
    const to = Math.min(start + 2 * period, s + (k % 2 ? 0.07 : 0.83));
    const slope = ((2 * Math.PI * amplitude) / period) * Math.cos((2 * Math.PI * ((s + to) / 2 - start)) / period);
    bends.push({ from: s, to, curvature: slope * (k % 2 ? 1.3 : 1) });
    s = to;
  }
  const p = profileOf(bends, [], []);
  const wide = { crest: 600, dip: 60 };
  const q = verticalCurves(p, 400, wide, limit);
  const laid = keepsTheRule(p, q, 400, wide, limit);
  assert.ok(laid.some((c) => c.to - c.from < 0.5));
});

test('a saw of ten teeth, each a kink up to 55 % and back to level over 250 m, within a 60 % limit', () => {
  // Stage CR's shape: a crest's 100 m and a dip's 10 m.
  const steep = { crest: 100, dip: 10 };
  const teeth = Array.from({ length: 10 }, (_, k) => 100 + 250 * k);
  const p = road(
    teeth.map((at) => [at, at + 250, -0.55]),
    teeth.map((at) => [at, 0.55]),
  );
  const length = 100 + 250 * 10 + 100;
  const q = verticalCurves(p, length, steep, 0.6);
  const laid = keepsTheRule(p, q, length, steep, 0.6);
  // Each tooth's kink a dip's curve about it; the road's end at its height, no grade held.
  assert.equal(laid.filter((c) => c.curvature > 0).length, 10);
  assert.ok(Math.abs(q.height(length) - p.height(length)) < 1e-6);
});

test('a small kink just past the end of a chain joins that chain or takes its own curve', () => {
  // Stage CR's shape about CISCO HEAT STAGE 2's 9,834 m: a kink from −39 % to +61 % and a crest down to −31 %, 90 m
  // for 50 m and 200 m after; its chain, a dip and a crest, ends about 9,834 m, and a kink of −0.023 % lies just past.
  const steep = { crest: 100, dip: 10 };
  const [at, length] = [9779, 10000];
  const bends = [
    [at, at + 50, -50 / 90],
    [at + 50, at + 50 + (0.61 - 50 / 90 + 0.31) * 200, -(0.61 - 50 / 90 + 0.31)],
  ];
  const kinks = [
    [9000, -0.39],
    [at, 1],
  ];
  // Where the chain's crest at the radius ends.
  const crest = verticalCurves(road(bends, kinks), length, steep, 0.6).bends.filter(
    (b) => Math.abs(b.curvature + 1 / steep.crest) < 1e-12,
  );
  const end = Math.max(...crest.map((b) => b.to));
  for (const past of [0.02, 0.03]) {
    const p = road(bends, [...kinks, [end + past, -0.00023]]);
    const q = verticalCurves(p, length, steep, 0.6);
    keepsTheRule(p, q, length, steep, 0.6);
  }
});

test('jumps that overlap come back to the road, and one that overlaps a dip is refused', () => {
  const jump = (top) => ({ face: 2, root: 0.1, crest: 0.1, top });
  const { kinks, runs } = moundGrades([jump(10), jump(11)]);
  assert.equal(runs, 1);
  assert.ok(Math.abs(kinks.reduce((sum, { change }) => sum + change, 0)) < 1e-12);
  // The road's height past them, each kink's change carried on to there.
  assert.ok(Math.abs(kinks.reduce((sum, { at, change }) => sum + change * (20 - at), 0)) < 1e-12);
  assert.throws(() => moundGrades([jump(10), { face: 2, root: -0.1, crest: -0.1, top: 11 }]), /overlaps a dip/);
});
