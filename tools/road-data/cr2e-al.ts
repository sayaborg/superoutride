// CR-2e probe: trialAL on a piece from given starts, L* from the CR-2e JSON.
import { readFileSync, writeFileSync } from 'node:fs';
import { screenMeasure } from './shared/screen-measure.js';
import { GRADE_LIMIT } from './shared/shared-constants.js';
import { compare, firstSolve, piece, shape, trialAL } from './cr2d-lib.js';
const [id, ePath, prevPath, out, which] = process.argv.slice(2) as [string, string, string, string, string];
const e = JSON.parse(readFileSync(ePath, 'utf8'));
const prev = JSON.parse(readFileSync(prevPath, 'utf8'));
const { base, moved } = await piece(id);
const inputs = { base, whole: moved.whole!, half: moved.half! } as const;
const bends = process.env.NO_BENDS ? undefined : { fall: 1 / 500, rise: 1 / 50 };
const res: Record<string, any> = {};
const grades: Record<string, number[]> = {};
for (const spec of which.split(',')) {
  const [k, s] = spec.split(':') as [keyof typeof inputs, string];
  const f = inputs[k];
  const m = screenMeasure(f.frames, f.camera, f.cell);
  const Lstar = bends ? e.summary[k].Lstar : prev.summary[k].current.Lstar;
  let start = new Float64Array(m.edges + 1);
  if (s === 'current') start = Float64Array.from(prev.grades[`${k} current`]);
  let firstSeconds = 0;
  if (s === 'first') {
    // The first solve's road (the solve L* comes from), as the second start.
    const t0 = performance.now();
    start = firstSolve(f, m, new Float64Array(m.edges + 1)).g;
    firstSeconds = (performance.now() - t0) / 1000;
  }
  if (s === 'zigzag') start = Float64Array.from(prev.grades['base trial random']);
  if (s === 'random') {
    let seed = 12345;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
    start = Float64Array.from({ length: m.edges + 1 }, (_, j) => (j > f.a && j < f.b ? 0.5 * GRADE_LIMIT * rand() : 0));
  }
  const t = performance.now();
  void 0;
  const r = trialAL(f, m, Lstar, start, bends);
  const key = `${k} al ${s}`;
  res[key] = { seconds: (performance.now() - t) / 1000, firstSeconds, Lstar, rounds: r.rounds.length, unfinished: !!r.unfinished, violation: r.detail, evaluations: r.evaluations, ...shape(f, r.g, m) };
  grades[key] = Array.from(r.g);
  console.error(key, JSON.stringify(res[key]));
}
const ref = grades['base al flat'] ? Float64Array.from(grades['base al flat']) : null;
const pairs: Record<string, unknown> = {};
if (ref) for (const k of Object.keys(grades)) if (k !== 'base al flat') pairs[`${k} vs base al flat`] = compare(base, Float64Array.from(grades[k]!), ref);
const m = screenMeasure(base.frames, base.camera, base.cell);
const screens = ref ? Array.from({ length: base.frames.cameras.length }, (_, p) => ({ p, al: m.screen(ref, p).read })) : [];
writeFileSync(out, JSON.stringify({ res, pairs, grades, screens }));
console.error('pairs', JSON.stringify(pairs));
