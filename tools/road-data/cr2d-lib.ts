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

const none = new Map<string, string>();

/** The piece's frames: its base rows and, by name, its rows moved. */
export async function piece(id: string): Promise<{ base: PieceFrames; moved: Record<string, PieceFrames>; positions?: number[] }> {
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

export const counted = (m: Measure) => {
  const n = { cost: 0, look: 0, gaussNewton: 0 };
  return {
    n,
    m: {
      ...m,
      cost: (g: Float64Array) => (n.cost++, m.cost(g)),
      look: (g: Float64Array) => (n.look++, m.look(g)),
      gaussNewton: (g: Float64Array) => (n.gaussNewton++, m.gaussNewton(g)),
    } as Measure,
  };
};

/** ∫ g² along the road, the grade linear in each cell, and its gradient. */
function flatnessOf(g: Float64Array, cell: number) {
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

export const flatnessRule: Rule = (g, cell) => flatnessOf(g, cell);
export const flatness = flatnessOf;
export const BOX = { iterations: 3000, evaluations: 6000, costTolerance: 1e-13, gradientTolerance: 1e-9, memory: 30 };

/** The trial rule: L* the first solve's look; the least ∫ g² within L* + PVI_ROWS, by its penalty bisected. */
/** A rule's measure of a road: its value and gradient by every border's grade. */
export type Rule = (g: Float64Array, cell: number) => { q: number; grad: Float64Array };
/** The least total of grade changes, |Δg| smoothed by ε. */
export const changes =
  (eps: number): Rule =>
  (g) => {
    let q = 0;
    const grad = new Float64Array(g.length);
    for (let j = 0; j + 1 < g.length; j++) {
      const d = g[j + 1]! - g[j]!;
      const r = Math.sqrt(d * d + eps * eps);
      q += r - eps;
      grad[j]! -= d / r;
      grad[j + 1]! += d / r;
    }
    return { q, grad };
  };
/** The least total of grade changes, smoothed by ε in steps down from 0.01 to `eps`. */
export const changesInSteps = (eps: number): Rule => {
  const steps: Rule[] = [];
  for (let e = 0.01; e > eps * 1.0001; e /= 10) steps.push(changes(e));
  steps.push(changes(eps));
  return Object.assign(changes(eps), { schedule: steps });
};
/** The least total of grade changes, solved by damped Gauss–Newton steps, |Δg| smoothed to `eps` in each. */
export const changesLM = (eps: number): Rule => Object.assign(changes(0), { lm: eps });
/** The least sum of squared grade changes. */
export const squares: Rule = (g) => {
  let q = 0;
  const grad = new Float64Array(g.length);
  for (let j = 0; j + 1 < g.length; j++) {
    const d = g[j + 1]! - g[j]!;
    q += d * d;
    grad[j]! -= 2 * d;
    grad[j + 1]! += 2 * d;
  }
  return { q, grad };
};
export function trial(f: PieceFrames, measure: Measure, Lstar: number, start: Float64Array, flatness: Rule = flatnessRule) {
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
  // A rule smoothed in steps (`schedule`, coarse to fine) is solved through them in turn, each from the last.
  const schedule = (flatness as Rule & { schedule?: Rule[] }).schedule ?? [flatness];
  const lmEps = (flatness as Rule & { lm?: number }).lm;
  const solve = (lambda: number, x0: Float64Array) =>
    lmEps !== undefined ? solveLM(lambda, x0, lmEps) : schedule.reduce((x, rule) => solveWith(rule, lambda, x), x0);
  // The unknowns' borders: each its own, an open piece's last every border from its end on.
  const bordersOf = (i: number) => (f.open && i === n - 1 ? Array.from({ length: E - b + 1 }, (_, k) => b + k) : [a + 1 + i]);
  const toX = (v: Float64Array) => Float64Array.from({ length: n }, (_, i) => bordersOf(i).reduce((t, j) => t + v[j]!, 0));
  const tv = (g: Float64Array, eps: number) => changes(eps)(g, cell);
  /**
   * Least total change by damped Gauss–Newton steps: each step the screen's cost by its gradient and JᵀJ, damped by μ,
   * plus λ Σ |Δg| (smoothed by ε, down to `epsFinal`) solved in the box on that model; kept where the true cost with
   * the exact total falls, μ cut, else μ raised.
   */
  const solveLM = (lambda: number, x0: Float64Array, epsFinal: number) => {
    let x = Float64Array.from(x0, (v) => Math.min(GRADE_LIMIT, Math.max(-GRADE_LIMIT, v)));
    const F = (y: Float64Array) => {
      const g = toG(y);
      return hillOnly.m.cost(g).cost + lambda * tv(g, 0).q;
    };
    let Fx = F(x);
    let mu = -1;
    for (let outer = 0; outer < 80; outer++) {
      const g = toG(x);
      const { gradient } = hillOnly.m.cost(g);
      const c = toX(gradient);
      const Hg = hillOnly.m.gaussNewton(g);
      const H = Array.from({ length: n }, (_, i) =>
        Float64Array.from({ length: n }, (_, k) => {
          let t = 0;
          for (const j of bordersOf(i)) for (const l of bordersOf(k)) t += Hg[j]![l]!;
          return t;
        }),
      );
      const meanDiag = H.reduce((t, row, i) => t + row[i]!, 0) / n || 1;
      if (mu < 0) mu = 1e-3 * meanDiag;
      let accepted = false;
      for (let tries = 0; tries < 30 && !accepted; tries++) {
        const model = (y: Float64Array) => {
          const sv = Float64Array.from(y, (v, i) => v - x[i]!);
          const Hs = H.map((row) => row.reduce((t, h, k) => t + h * sv[k]!, 0));
          let q = 0;
          const gr = new Float64Array(n);
          for (let i = 0; i < n; i++) {
            q += c[i]! * sv[i]! + sv[i]! * Hs[i]! + mu * sv[i]! * sv[i]!;
            gr[i] = c[i]! + 2 * Hs[i]! + 2 * mu * sv[i]!;
          }
          return { q, gr };
        };
        let y = x;
        for (let e = 0.01; ; e /= 10) {
          const eps = Math.max(e, epsFinal);
          y = minimiseInBox(
            (yy) => {
              const { q, gr } = model(yy);
              const r = tv(toG(yy), eps);
              const rx = toX(r.grad);
              return { cost: q + lambda * r.q, gradient: Float64Array.from(gr, (v, i) => v + lambda * rx[i]!) };
            },
            y,
            { lower: -GRADE_LIMIT, upper: GRADE_LIMIT, iterations: 20000, evaluations: 40000, costTolerance: 1e-15, gradientTolerance: 1e-12, memory: 30 },
          );
          if (eps === epsFinal) break;
        }
        const Fy = F(y);
        if (Fy < Fx) {
          const fell = Fx - Fy;
          [x, Fx] = [y, Fy];
          mu = Math.max(mu / 3, 1e-9 * meanDiag);
          accepted = true;
          if (fell <= 1e-10 * Math.max(Fx, 1)) return x;
        } else mu *= 4;
      }
      if (!accepted) return x;
    }
    return x;
  };
  const solveWith = (flatness: Rule, lambda: number, x0: Float64Array) =>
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
export function shape(f: PieceFrames, g: Float64Array, measure: Measure) {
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
    changes: 100 * changes(0)(g, cell).q,
    squares: 1e4 * squares(g, cell).q,
    steepest: 100 * Math.max(...Array.from(s, Math.abs)),
    atLimit: (100 * Array.from(s).filter((v) => Math.abs(v) >= GRADE_LIMIT - 1e-6).length) / s.length,
    range: Math.max(...hs) - Math.min(...hs),
    end: h[b]! - h[a]!,
    curves: { exact: counts(1e-12), near: counts(1e-6) },
  };
}

export const compare = (f: PieceFrames, g1: Float64Array, g2: Float64Array) => {
  const { a, b, cell } = f;
  const [h1, h2] = [heightsOf(g1, cell), heightsOf(g2, cell)];
  const r = (h: Float64Array) => Math.max(...h.subarray(a, b + 1)) - Math.min(...h.subarray(a, b + 1));
  let grade = 0;
  for (let j = a; j <= Math.min(g1.length - 1, f.open ? g1.length - 1 : b); j++)
    grade = Math.max(grade, Math.abs(g1[j]! - g2[j]!));
  return { grade: 100 * grade, end: h1[b]! - h1[a]! - (h2[b]! - h2[a]!), range: r(h1) - r(h2) };
};

