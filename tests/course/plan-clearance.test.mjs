import assert from 'node:assert/strict';
import test from 'node:test';
import { compilePlanPath } from '../../src/course/geometry/plan-path.js';
import { createPlanClearance, sampleClearance } from '../../src/course/plan-clearance.js';

/** Metres: how far a sampled clearance may lie over the plan's (`CLEARANCE_TOLERANCE_METERS`), and its micrometre. */
const TOLERANCE = 0.01 + 1e-6;

/** The most the sampled clearance of a plan, up to `asked` metres, lies over the plan's own at any station and side. */
function most(stretches, asked, splits = []) {
  const path = compilePlanPath({ x: 0, z: 0, heading: 0 }, stretches);
  const clearance = createPlanClearance(path);
  const base = [...new Set([0, path.length, ...splits, ...path.segments.map((segment) => segment.sEnd)])];
  base.sort((a, b) => a - b);
  let over = -Infinity;
  for (const side of [1, -1]) {
    const samples = sampleClearance(path, side, () => asked, base, clearance);
    for (let k = 1; k < samples.length; k++) {
      const [a, b] = [samples[k - 1], samples[k]];
      const steps = Math.ceil((b.s - a.s) / 0.1);
      for (let i = 0; i <= steps; i++)
        over = Math.max(
          over,
          a.c + ((b.c - a.c) * i) / steps - clearance(a.s + ((b.s - a.s) * i) / steps, side, asked),
        );
    }
  }
  return over;
}

const straight = (length) => ({ length, curvature: 0 });
const arc = (radius, turn) => ({ length: radius * Math.abs(turn), curvature: Math.sign(turn) / radius });

test('a road coming back near itself between two samples is met wherever the samples fall', () => {
  // The last arc's circle is 10 m from the first straight at its station 2.5, between samples that all clear 10.07 m.
  const turn = Math.atan(0.4);
  for (const side of [1, -1]) {
    const plan = [
      straight(100),
      arc(28.035024704532272, side * (Math.PI + turn)),
      straight(89.79670385730992),
      arc(10, -side * 2 * turn),
    ];
    const path = compilePlanPath({ x: 0, z: 0, heading: 0 }, plan);
    assert.ok(Math.abs(createPlanClearance(path)(2.5, side, 20) - 10) < 1e-9);
    for (const splits of [[], [1], [2, 3], [0.5, 4, 7.5, 60]]) assert.ok(most(plan, 10.07, splits) <= TOLERANCE);
  }
});

test('a road cut at any number of stations is sampled at each', () => {
  const path = compilePlanPath({ x: 0, z: 0, heading: 0 }, [straight(1000)]);
  const base = Array.from({ length: 200_001 }, (_, i) => i / 200);
  assert.equal(sampleClearance(path, 1, () => 0, base).length, base.length);
});

test('the sampled clearance keeps within the plan’s on roads that near, touch and cross themselves', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 24; i++) {
    const plan = Array.from({ length: 3 + Math.floor(random() * 5) }, () =>
      random() < 0.3 ? straight(5 + random() * 120) : arc(8 + random() * 60, (random() - 0.5) * 11),
    );
    const over = most(plan, 8 + random() * 20);
    assert.ok(over <= TOLERANCE, `road ${i}: ${over} m over its clearance`);
  }
});
