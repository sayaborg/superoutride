// CR-2d trial (not for main): the rules of least total change (|Δg|, smoothed by ε) and least squared change, on one
// piece, L* and the current rule's answers taken from its first run's JSON (`prev`).
import { readFileSync, writeFileSync } from 'node:fs';
import type { PieceFrames } from './shared/screen-frames.js';
import { screenMeasure } from './shared/screen-measure.js';
import { GRADE_LIMIT } from './shared/shared-constants.js';
import { changesInSteps, changesLM, compare, piece, shape, squares, trial, type Rule } from './cr2d-lib.js';

const [id, prevPath, out, which] = process.argv.slice(2) as [string, string, string, string];
const prev = JSON.parse(readFileSync(prevPath, 'utf8'));
const { base, moved, positions } = await piece(id);
const inputs: Record<string, PieceFrames> = { base, ...moved };
const rules: Record<string, Rule> = {};
for (const r of which.split(',')) {
  if (r.startsWith('changes')) rules[r] = changesInSteps(Number(r.split('@')[1]));
  if (r.startsWith('lm')) rules[r] = changesLM(Number(r.split('@')[1]));
  if (r === 'squares') rules[r] = squares;
}
const grades: Record<string, number[]> = {};
const summary: Record<string, unknown> = { id, limit: GRADE_LIMIT };
const t0 = performance.now();
for (const [ruleName, rule] of Object.entries(rules)) {
  // ε's check: the second ε on the base from flat alone.
  const second = ruleName !== Object.keys(rules)[0] && (ruleName.startsWith('changes') || ruleName.startsWith('lm'));
  for (const [k, f] of Object.entries(inputs)) {
    if (second && k !== 'base') continue;
    const m = screenMeasure(f.frames, f.camera, f.cell);
    const Lstar = prev.summary[k].current.Lstar as number;
    const starts: Record<string, Float64Array> = { flat: new Float64Array(m.edges + 1) };
    if (k === 'base' && !second) {
      starts.current = Float64Array.from(prev.grades['base current']);
      let seed = 12345;
      const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
      starts.random = Float64Array.from({ length: m.edges + 1 }, (_, j) =>
        j > f.a && j < f.b ? 0.5 * GRADE_LIMIT * rand() : 0,
      );
      // The flattest rule's answer from its random start (table 9's sawtooth), as a start.
      if (prev.grades['base trial random']) starts.flattest = Float64Array.from(prev.grades['base trial random']);
    }
    for (const [s, start] of Object.entries(starts)) {
      const t1 = performance.now();
      const r = trial(f, m, Lstar, start, rule);
      const key = `${k} ${ruleName} ${s}`;
      const row = r.ok
        ? {
            seconds: (performance.now() - t1) / 1000,
            lambda: r.lambda,
            solves: r.steps.length,
            evaluations: r.evaluations,
            ...shape(f, r.g!, m),
          }
        : { failed: r.reason };
      summary[key] = row;
      if (r.ok) grades[key] = Array.from(r.g!);
      console.error(key, JSON.stringify(row), ((performance.now() - t0) / 1000).toFixed(0));
    }
  }
}
// Starts and sensitivity against each rule's base-from-flat answer.
const g = (k: string) => (grades[k] ? Float64Array.from(grades[k]!) : null);
const pairs: Record<string, unknown> = {};
for (const ruleName of Object.keys(rules)) {
  const ref = g(`base ${ruleName} flat`);
  if (!ref) continue;
  for (const k of Object.keys(grades).filter((x) => x.includes(` ${ruleName} `) && x !== `base ${ruleName} flat`))
    pairs[`${k} vs base flat`] = compare(base, g(k)!, ref);
}
summary.pairs = pairs;
const m = screenMeasure(base.frames, base.camera, base.cell);
const screens = Array.from({ length: base.frames.cameras.length }, (_, p) => {
  const row: Record<string, unknown> = { p, hill: m.hill[p] };
  for (const ruleName of Object.keys(rules)) {
    const gr = g(`base ${ruleName} flat`);
    if (gr) row[ruleName] = m.screen(gr, p).read;
  }
  return row;
});
writeFileSync(out, JSON.stringify({ summary, grades, positions, screens }));
console.error(id, 'all done', ((performance.now() - t0) / 1000).toFixed(0));
