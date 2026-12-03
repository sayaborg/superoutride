// CR-2d trial (not for main): one piece solved by the current rule (fewest curves within half a row of the best look)
// and by the trial rule (flattest, ∫ g² least, within half a row of the first solve's look), from several starts and
// from its rows moved. Writes a JSON of results and the grades for pictures.
import { writeFile } from 'node:fs/promises';
import { readSource } from './road-data-commands.js';
import { assemblePrograms, OUTRUN_ROMS } from './outrun/outrun-rom.js';
import { lineDistances, readClock, readTopKmh, OUTRUN_HEIGHT_TABLES } from './outrun/outrun-road.js';
import { readHeightTable } from './out-run-hardware/road-tables.js';
import { outrunFrames } from './out-run-hardware/screen-frames.js';
import { heldKind } from './out-run-hardware/table-grades.js';
import { assembleTurboOutrunPrograms, TURBO_OUTRUN_ROMS } from './turbo-outrun/turbo-outrun-rom.js';
import {
  readConstants,
  lineDistances as turboLineDistances,
  readClock as readTurboClock,
  TURBO_OUTRUN_HEIGHT_TABLES,
} from './turbo-outrun/turbo-outrun-road.js';
import { assembleEnduroRacerPrograms, ENDURO_RACER_ROMS } from './enduro-racer/enduro-racer-rom.js';
import { positionMetres as erMetres, readStages } from './enduro-racer/enduro-racer-road.js';
import { readEnduroRacerScreen } from './enduro-racer/enduro-racer-screen.js';
import { enduroRacerHillFrames } from './enduro-racer/enduro-racer-screen-frames.js';
import { assembleCiscoHeatMain, assembleCiscoHeatRoadCpu, CISCO_HEAT_ROMS } from './cisco-heat/cisco-heat-rom.js';
import { positionMetres as chMetres } from './cisco-heat/cisco-heat-road.js';
import { ciscoHeatRoadFrames, ciscoHeatStageRoads, readCiscoHeatScreen } from './cisco-heat/cisco-heat-screen-frames.js';
import { depthPinhole, SCREEN_ROWS } from './cisco-heat/cisco-heat-camera.js';
import type { PieceFrames } from './shared/screen-frames.js';
import { heightsOf, screenMeasure, type Measure } from './shared/screen-measure.js';
import { choosePiece, solvePiece } from './shared/screen-solve.js';
import { minimiseInBox } from './shared/box-minimiser.js';
import { GRADE_LIMIT, PVI_ROWS } from './shared/shared-constants.js';

const [id, out] = process.argv.slice(2) as [string, string];
const none = new Map<string, string>();

/** The piece's frames: its base rows and, by name, its rows moved. */
async function piece(): Promise<{ base: PieceFrames; moved: Record<string, PieceFrames>; positions?: number[] }> {
  const [original, rest] = id.split(':') as [string, string];
  const rounded = (f: PieceFrames, by: number) => ({
    ...f,
    frames: { ...f.frames, rows: f.frames.rows.map((r) => r.map((x) => Math.round(x / by) * by)) },
  });
  const both = (base: PieceFrames) => ({ base, moved: { whole: rounded(base, 1), half: rounded(base, 0.5) } });
  if (original === 'outrun' || original === 'turbo') {
    const [table, kmh] = rest.split('@').map(Number) as [number, number | undefined];
    if (original === 'outrun') {
      const p = assemblePrograms((await readSource(OUTRUN_ROMS, none)).set);
      const clock = readClock(p);
      const tables = (n: number) => readHeightTable(p.sub, n, OUTRUN_HEIGHT_TABLES);
      const top = kmh ?? readTopKmh(p);
      if (kmh === undefined && heldKind(tables(table).kind)) throw new Error('held table needs a speed');
      return both(outrunFrames(tables, table, top, clock, lineDistances(p, clock)));
    }
    const p = assembleTurboOutrunPrograms((await readSource(TURBO_OUTRUN_ROMS, none)).set);
    const clock = readTurboClock(p);
    const tables = (n: number) => readHeightTable(p.sub, n, TURBO_OUTRUN_HEIGHT_TABLES);
    const top = kmh ?? readConstants(p.main).topSpeed;
    return both(outrunFrames(tables, table, top, clock, turboLineDistances(p, clock)));
  }
  if (original === 'enduro') {
    const er = assembleEnduroRacerPrograms((await readSource(ENDURO_RACER_ROMS, none)).set);
    const screen = readEnduroRacerScreen(er);
    return both(enduroRacerHillFrames(screen, Number(rest), erMetres(er), readStages(er).positions));
  }
  // cisco:<piece name>
  const set = (await readSource(CISCO_HEAT_ROMS, none)).set;
  const main = assembleCiscoHeatMain(set);
  const cpus = [assembleCiscoHeatRoadCpu(set, 0), assembleCiscoHeatRoadCpu(set, 1)] as const;
  const metres = chMetres(main);
  const r = ciscoHeatStageRoads(main, cpus, metres).find((x) => x.piece === rest)!;
  const screen = readCiscoHeatScreen(cpus[0]);
  const base = ciscoHeatRoadFrames(screen, r.arcs, r.from, r.to, metres, r.open);
  const positions = Array.from({ length: base.frames.cameras.length }, (_, k) => r.from + 64 * k);
  const moved: Record<string, PieceFrames> = {};
  if (process.env.CODE_ROWS) {
    // Its rows as its second road CPU's code places them (CR-2c's), each frame at the car's position.
    const { roadCpu } = await import(process.env.CODE_ROWS);
    const c = roadCpu(1);
    const s16 = (v: number) => (v << 16) >> 16;
    const NEAREST = SCREEN_ROWS - 1;
    let started = false;
    const codeRows = (p: number) => {
      let rises = new Map<number, number>();
      const step = (q: number) => {
        rises = new Map();
        c.frame(
          { stage: r.stage, pos: q, lateral: 71 },
          new Map([[0x2178, (x: { d: number[] }) => void rises.set(x.d[6]! >>> 16, s16(x.d[2]!))]]),
        );
      };
      if (!started) for (let q = Math.max(0, p - 32 * 64); q < p; q += 64) step(q);
      started = true;
      step(p);
      return Float64Array.from(screen.depths, (_, k) => NEAREST - (k + 1) - (rises.get(k + 1) ?? 1e9));
    };
    const { depths } = screen;
    const level = depths.map((_, k) => NEAREST - (k + 1));
    const { behind } = depthPinhole(screen.road1);
    const distanceOf = new Map(depths.map((z, k) => [k, (z + behind) * metres] as const));
    const shown = positions.map((p) => {
      const rows = codeRows(p);
      const lines = [...rows.keys()].filter((k) => rows[k]! >= 0 && rows[k]! < SCREEN_ROWS && distanceOf.has(k));
      return { rows: Float64Array.from(lines, (k) => rows[k]!), lines };
    });
    moved.code = {
      ...base,
      frames: {
        ...base.frames,
        rows: shown.map((f) => f.rows),
        lineDistances: shown.map((f) => Float64Array.from(f.lines, (k) => distanceOf.get(k)!)),
        levelRows: shown.map((f) => Float64Array.from(f.lines, (k) => level[k]!)),
      },
    };
  }
  return { base, moved, positions };
}

const counted = (m: Measure) => {
  const n = { cost: 0, look: 0 };
  return {
    n,
    m: {
      ...m,
      cost: (g: Float64Array) => (n.cost++, m.cost(g)),
      look: (g: Float64Array) => (n.look++, m.look(g)),
    } as Measure,
  };
};

/** ∫ g² along the road, the grade linear in each cell, and its gradient. */
function flatness(g: Float64Array, cell: number) {
  let q = 0;
  const grad = new Float64Array(g.length);
  for (let j = 0; j + 1 < g.length; j++) {
    const [u, v] = [g[j]!, g[j + 1]!];
    q += (cell / 3) * (u * u + u * v + v * v);
    grad[j]! += (cell / 3) * (2 * u + v);
    grad[j + 1]! += (cell / 3) * (u + 2 * v);
  }
  return { q, grad };
}

const BOX = { iterations: 3000, evaluations: 6000, costTolerance: 1e-13, gradientTolerance: 1e-9, memory: 30 };

/** The trial rule: L* the first solve's look; the least ∫ g² within L* + PVI_ROWS, by its penalty bisected. */
function trial(f: PieceFrames, measure: Measure, Lstar: number, start: Float64Array) {
  const { a, b, cell } = f;
  const E = measure.edges;
  if (f.repeats || f.closed) throw new Error('trial takes plain pieces');
  // Its unknowns: the grades on the borders within the stretch, and an open piece's at its end, held past it.
  const n = b - a - 1 + (f.open ? 1 : 0);
  const toG = (x: Float64Array) => {
    const g = new Float64Array(E + 1);
    for (let j = a + 1; j < b; j++) g[j] = x[j - a - 1]!;
    if (f.open) for (let j = b; j <= E; j++) g[j] = x[n - 1]!;
    return g;
  };
  const fromG = (g: Float64Array) => Float64Array.from({ length: n }, (_, i) => g[a + 1 + i]!);
  const hillOnly = counted(
    screenMeasure({ ...f.frames, weights: Float64Array.from(measure.hill) }, f.camera, f.cell),
  );
  const target = Lstar + PVI_ROWS;
  const solve = (lambda: number, x0: Float64Array) =>
    minimiseInBox(
      (x) => {
        const g = toG(x);
        const { cost, gradient } = hillOnly.m.cost(g);
        const { q, grad } = flatness(g, cell);
        const gx = new Float64Array(n);
        for (let i = 0; i < n; i++) {
          const j = a + 1 + i;
          gx[i] = gradient[j]! + lambda * grad[j]!;
        }
        if (f.open) for (let j = b + 1; j <= E; j++) gx[n - 1]! += gradient[j]! + lambda * grad[j]!;
        return { cost: cost + lambda * q, gradient: gx };
      },
      x0,
      { lower: -GRADE_LIMIT, upper: GRADE_LIMIT, ...BOX },
    );
  const at = (lambda: number, x0: Float64Array) => {
    const x = solve(lambda, x0);
    const g = toG(x);
    return { lambda, x, look: measure.look(g), q: flatness(g, cell).q };
  };
  const x0 = fromG(start);
  const g0 = toG(x0);
  const scale = Math.max(hillOnly.m.cost(g0).cost, 1) / Math.max(flatness(g0, cell).q, 1e-3);
  const steps: { lambda: number; look: number; q: number }[] = [];
  const note = (s: ReturnType<typeof at>) => (steps.push({ lambda: s.lambda, look: s.look, q: s.q }), s);
  let lo = note(at(0, x0));
  if (lo.look > target) return { ok: false, reason: `λ = 0 looks ${lo.look} > ${target}`, steps };
  let hi: ReturnType<typeof at> | null = null;
  let lambda = scale * 1e-4;
  while (!hi && lambda < scale * 1e8) {
    const s = note(at(lambda, lo.x));
    if (s.look <= target) lo = s;
    else hi = s;
    lambda *= 10;
  }
  if (!hi) return { ok: true, g: toG(lo.x), look: lo.look, lambda: lo.lambda, steps, unbounded: true };
  while (hi.lambda / Math.max(lo.lambda, 1e-300) > 1.01 && steps.length < 60) {
    const mid = lo.lambda > 0 ? Math.sqrt(lo.lambda * hi.lambda) : hi.lambda / 10;
    const s = note(at(mid, lo.x));
    if (s.look <= target) lo = s;
    else hi = s;
  }
  return { ok: true, g: toG(lo.x), look: lo.look, lambda: lo.lambda, steps, evaluations: hillOnly.n };
}

/** A road's shape over its stretch. */
function shape(f: PieceFrames, g: Float64Array, measure: Measure) {
  const { a, b, cell } = f;
  const s = g.subarray(a, f.open ? g.length : b + 1);
  const h = heightsOf(g, cell);
  const hs = h.subarray(a, b + 1);
  // Curves: runs of cells whose grade changes alike, counted where they change.
  const counts = (tol: number) => {
    let curves = 0;
    let last: number | null = null;
    for (let j = a; j < b; j++) {
      const d = g[j + 1]! - g[j]!;
      if (Math.abs(d) <= tol) last = null;
      else if (last === null || Math.abs(d - last) > tol) {
        curves++;
        last = d;
      }
    }
    return curves;
  };
  return {
    look: measure.look(g),
    flatness: flatness(g, cell).q,
    steepest: 100 * Math.max(...Array.from(s, Math.abs)),
    atLimit: (100 * Array.from(s).filter((v) => Math.abs(v) >= GRADE_LIMIT - 1e-6).length) / s.length,
    range: Math.max(...hs) - Math.min(...hs),
    end: h[b]! - h[a]!,
    curves: { exact: counts(1e-12), near: counts(1e-6) },
  };
}

const compare = (f: PieceFrames, g1: Float64Array, g2: Float64Array) => {
  const { a, b, cell } = f;
  const [h1, h2] = [heightsOf(g1, cell), heightsOf(g2, cell)];
  const r = (h: Float64Array) => Math.max(...h.subarray(a, b + 1)) - Math.min(...h.subarray(a, b + 1));
  let grade = 0;
  for (let j = a; j <= Math.min(g1.length - 1, f.open ? g1.length - 1 : b); j++)
    grade = Math.max(grade, Math.abs(g1[j]! - g2[j]!));
  return { grade: 100 * grade, end: h1[b]! - h1[a]! - (h2[b]! - h2[a]!), range: r(h1) - r(h2) };
};

/** Both rules on one input. */
function both(f: PieceFrames, starts: boolean) {
  const base = counted(screenMeasure(f.frames, f.camera, f.cell));
  const t0 = performance.now();
  const way = solvePiece(base.m, f.a, f.b, f.repeats, f.closed, f.open);
  const { piece, best } = choosePiece(way);
  const current = {
    seconds: (performance.now() - t0) / 1000,
    evaluations: { ...base.n },
    Lstar: way[0]!.look,
    best,
    curves: piece.curves,
    g: piece.grades,
    ...shape(f, piece.grades, base.m),
  };
  const first = way[0]!.grades;
  const runs: Record<string, unknown> = {};
  const fromStarts: Record<string, Float64Array> = { flat: new Float64Array(first.length) };
  if (starts) {
    fromStarts.current = piece.grades;
    let seed = 12345;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
    fromStarts.random = Float64Array.from(first, (_, j) => (j > f.a && j < f.b ? 0.5 * GRADE_LIMIT * rand() : 0));
  }
  for (const [name, start] of Object.entries(fromStarts)) {
    const t1 = performance.now();
    const r = trial(f, base.m, current.Lstar, start);
    runs[name] = r.ok
      ? {
          seconds: (performance.now() - t1) / 1000,
          lambda: r.lambda,
          steps: r.steps,
          evaluations: r.evaluations,
          unbounded: r.unbounded ?? false,
          g: r.g,
          ...shape(f, r.g!, base.m),
        }
      : { failed: r.reason, steps: r.steps };
    console.error(id, name, JSON.stringify({ ...(runs[name] as object), g: undefined, steps: undefined }));
  }
  return { current, trial: runs, f };
}

const t = performance.now();
const { base, moved, positions } = await piece();
const results: Record<string, ReturnType<typeof both>> = {};
results.base = both(base, true);
console.error(id, 'base done', (performance.now() - t) / 1000);
for (const [name, f] of Object.entries(moved)) {
  results[name] = both(f, false);
  console.error(id, name, 'done', (performance.now() - t) / 1000);
}
const ok = (r: ReturnType<typeof both>) => r.trial.flat as { g?: Float64Array };
const summary: Record<string, unknown> = { id, limit: GRADE_LIMIT, a: base.a, b: base.b, cell: base.cell };
const strip = (r: ReturnType<typeof both>) => ({
  current: { ...r.current, g: undefined },
  trial: Object.fromEntries(Object.entries(r.trial).map(([k, v]) => [k, { ...(v as object), g: undefined }])),
});
for (const [k, r] of Object.entries(results)) summary[k] = strip(r);
// Starts: the trial's answers' most grade difference.
const tb = results.base!.trial as Record<string, { g?: Float64Array }>;
const names = Object.keys(tb).filter((k) => tb[k]!.g);
summary.starts = names.flatMap((x, i) => names.slice(i + 1).map((y) => [x, y, compare(base, tb[x]!.g!, tb[y]!.g!)]));
// Sensitivity: each moved input against the base, both rules.
summary.sensitivity = Object.fromEntries(
  Object.keys(moved).map((k) => [
    k,
    {
      current: compare(base, results[k]!.current.g, results.base!.current.g),
      trial: ok(results[k]!).g && ok(results.base!).g ? compare(base, ok(results[k]!).g!, ok(results.base!).g!) : null,
    },
  ]),
);
// Pictures' data: the base's screens at its frames, every frame's original and the two rules' rows.
const m = screenMeasure(base.frames, base.camera, base.cell);
const gc = results.base!.current.g,
  gt = ok(results.base!).g;
const frames = Array.from({ length: base.frames.cameras.length }, (_, p) => p);
const screens = frames.map((p) => {
  const c = m.screen(gc, p);
  const t2 = gt ? m.screen(gt, p) : null;
  return { p, hill: m.hill[p], D: c.D, original: c.original, level: c.level, current: c.read, trial: t2?.read ?? null };
});
const grades = Object.fromEntries(
  Object.entries(results).flatMap(([k, r]) => [
    [`${k} current`, Array.from(r.current.g)],
    ...Object.entries(r.trial as Record<string, { g?: Float64Array }>)
      .filter(([, v]) => v.g)
      .map(([n, v]) => [`${k} trial ${n}`, Array.from(v.g!)]),
  ]),
);
await writeFile(
  out,
  JSON.stringify({
    summary,
    grades,
    cameras: Array.from(base.frames.cameras),
    positions,
    screenRows: base.frames.screenRows,
    screens,
  }),
);
console.error(id, 'all done', (performance.now() - t) / 1000);
