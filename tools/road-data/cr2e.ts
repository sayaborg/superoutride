// CR-2e trial (not for main): the flattest road (∫ g² least) within L* + PVI_ROWS, the box, both ends level and the
// bends' bounds (the grade falls no faster than 1/500 and rises no faster than 1/50 a metre), L* solved within the same
// bounds; and the current flow (the current rule's road, then the crests rule at R = 500 m) beside it.
import { readFileSync, writeFileSync } from 'node:fs';
import type { PieceFrames } from './shared/screen-frames.js';
import { heightsOf, screenMeasure } from './shared/screen-measure.js';
import { round } from './shared/screen-solve.js';
import { crestBound } from './shared/crest-bound.js';
import { profileOf } from './shared/road-profile.js';
import { GRADE_LIMIT, LOOK_PLACES } from './shared/shared-constants.js';
import { violations, compare, firstSolve, piece, shape, trialAL, type Bends } from './cr2d-lib.js';

const [id, prevPath, out] = process.argv.slice(2) as [string, string, string];
const R = 500;
const bends: Bends = { fall: 1 / R, rise: 1 / 50 };
const prev = JSON.parse(readFileSync(prevPath, 'utf8'));
const { base, moved, positions } = await piece(id);
const inputs: Record<string, PieceFrames> = { base, whole: moved.whole!, half: moved.half! };
const grades: Record<string, number[]> = {};
const summary: Record<string, any> = { id, limit: GRADE_LIMIT, a: base.a, b: base.b, cell: base.cell, bends };
const t0 = performance.now();
const log = (k: string, v: unknown) => console.error(k, JSON.stringify(v), ((performance.now() - t0) / 1000).toFixed(0));

/** The sharpest crest and dip, as radii in metres (Infinity where none). */
function radii(f: PieceFrames, g: Float64Array) {
  let crest = Infinity,
    dip = Infinity;
  for (let j = f.a; j < f.b; j++) {
    const k = (g[j + 1]! - g[j]!) / f.cell;
    if (k < 0) crest = Math.min(crest, -1 / k);
    if (k > 0) dip = Math.min(dip, 1 / k);
  }
  return { crest, dip };
}

/** The current flow: the road's grades as bends, the crests rule at R, its grades again at the cells' borders. */
function currentFlow(f: PieceFrames, g: Float64Array) {
  const { cell } = f;
  const E = g.length - 1;
  const road = profileOf(
    Array.from({ length: E }, (_, j) => ({ from: j * cell, to: (j + 1) * cell, curvature: (g[j + 1]! - g[j]!) / cell })),
  );
  const bounded = crestBound(road, E * cell, R);
  const sampled = Float64Array.from({ length: E + 1 }, (_, j) => bounded.grade(j * cell));
  const h = heightsOf(sampled, cell);
  let off = 0;
  for (let j = 0; j <= E; j++) off = Math.max(off, Math.abs(h[j]! - bounded.height(j * cell)));
  return { g: sampled, heightsOff: off };
}

for (const [k, f] of Object.entries(inputs)) {
  const m = screenMeasure(f.frames, f.camera, f.cell);
  const flat = new Float64Array(m.edges + 1);
  const row: Record<string, any> = {};
  summary[k] = row;
  // L*: unbounded (the check against CR-2d's), and within the bends from flat and, on the base, from the current road.
  const firstStarts: Record<string, Float64Array> = { flat };
  if (k === 'base') firstStarts.current = Float64Array.from(prev.grades['base current']);
  if (k === 'base') {
    const t1 = performance.now();
    const r = firstSolve(f, m, flat);
    row.firstUnbounded = { look: r.look, prevLstar: prev.summary[k].current.Lstar, seconds: (performance.now() - t1) / 1000 };
    log(`${k} first unbounded`, row.firstUnbounded);
  }
  row.first = {};
  let best: { look: number; g: Float64Array } | null = null;
  for (const [s, start] of Object.entries(firstStarts)) {
    const t1 = performance.now();
    const r = firstSolve(f, m, start, bends);
    row.first[s] = { look: r.look, violation: r.detail, outer: r.outer, seconds: (performance.now() - t1) / 1000 };
    log(`${k} first ${s}`, row.first[s]);
    grades[`${k} first ${s}`] = Array.from(r.g);
    if (!best || r.look < best.look) best = r;
  }
  const Lstar = round(best!.look, LOOK_PLACES);
  row.Lstar = Lstar;
  row.LstarUnbounded = prev.summary[k].current.Lstar;
  // The trial from each start.
  const starts: Record<string, Float64Array> = { flat };
  if (k === 'base') {
    starts.current = Float64Array.from(prev.grades['base current']);
    let seed = 12345;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
    starts.random = Float64Array.from({ length: m.edges + 1 }, (_, j) => (j > f.a && j < f.b ? 0.5 * GRADE_LIMIT * rand() : 0));
    starts.zigzag = Float64Array.from(prev.grades['base trial random']);
  }
  row.trial = {};
  // The flattest within the bends, and (the base) without them, the look's bound held by the Lagrangian.
  const runs: [string, Float64Array, Bends | undefined, number][] = Object.entries(starts).map(([s, st]) => [`bends ${s}`, st, bends, Lstar]);
  if (k === 'base') for (const s of ['flat', 'zigzag']) runs.push([`nobends ${s}`, starts[s]!, undefined, row.LstarUnbounded]);
  for (const [name, start, b, L] of runs) {
    const t1 = performance.now();
    const r = trialAL(f, m, L, start, b);
    const key = `${k} ${name}`;
    row.trial[name] = {
      seconds: (performance.now() - t1) / 1000,
      rounds: r.rounds.length,
      unfinished: !!r.unfinished,
      violation: r.detail,
      evaluations: r.evaluations,
      ...shape(f, r.g, m),
      radii: radii(f, r.g),
    };
    grades[key] = Array.from(r.g);
    log(key, row.trial[name]);
  }
  // The current rule's road, its flattest (CR-2d), and the current flow.
  const cur = Float64Array.from(prev.grades[`${k} current`]);
  const flow = currentFlow(f, cur);
  grades[`${k} flow`] = Array.from(flow.g);
  row.current = { ...shape(f, cur, m), radii: radii(f, cur), violation: violations(f, cur, bends) };
  row.flow = { ...shape(f, flow.g, m), radii: radii(f, flow.g), heightsOff: flow.heightsOff, violation: violations(f, flow.g, bends) };
  const fl = prev.grades[`${k} trial flat`];
  if (fl) row.flattest = { ...shape(f, Float64Array.from(fl), m), radii: radii(f, Float64Array.from(fl)) };
  log(`${k} current/flow`, { current: row.current.look, flow: row.flow.look, flowOff: flow.heightsOff });
}
// Starts and rounding against the base from flat; the current flow against the bends' road.
const g = (k: string) => (grades[k] ? Float64Array.from(grades[k]!) : null);
const pairs: Record<string, unknown> = {};
const ref = g('base bends flat');
if (ref) {
  for (const k of Object.keys(grades).filter((x) => / (no)?bends /.test(x) && x !== 'base bends flat'))
    pairs[`${k} vs base bends flat`] = compare(base, g(k)!, ref);
  const nb = g('base nobends flat');
  if (nb) pairs['base nobends zigzag vs base nobends flat'] = compare(base, g('base nobends zigzag')!, nb);
  pairs['base flow vs base bends flat'] = compare(base, g('base flow')!, ref);
}
for (const k of ['whole', 'half']) {
  const c = Float64Array.from(prev.grades[`${k} current`]);
  pairs[`${k} current vs base current`] = compare(base, c, Float64Array.from(prev.grades['base current']));
  pairs[`${k} flow vs base flow`] = compare(base, g(`${k} flow`)!, g('base flow')!);
}
summary.pairs = pairs;
const m = screenMeasure(base.frames, base.camera, base.cell);
const screens = Array.from({ length: base.frames.cameras.length }, (_, p) => {
  const row: Record<string, unknown> = { p, hill: m.hill[p] };
  for (const key of ['base bends flat', 'base flow', 'base nobends flat']) {
    const gr = g(key);
    if (gr) row[key.split(' ')[1]!] = m.screen(gr, p).read;
  }
  return row;
});
writeFileSync(out, JSON.stringify({ summary, grades, positions, screens }));
console.error(id, 'all done', ((performance.now() - t0) / 1000).toFixed(0));
