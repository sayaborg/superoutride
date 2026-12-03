// usage: run.ts <variant> <outfile> [courseFilter]
import { writeFileSync, existsSync, readFileSync } from 'node:fs';
const R = `${process.env.REPO ?? process.cwd()}/tools/road-data`;
const { readSource } = await import(`${R}/road-data-commands.ts`);
const pp = await import(`${R}/pole-position-ii/pole-position-ii-rom.ts`);
const ppc = await import(`${R}/pole-position-ii/pole-position-ii-course.ts`);
const fl = await import(`${R}/final-lap-2/final-lap-2-rom.ts`);
const flc = await import(`${R}/final-lap-2/final-lap-2-course.ts`);
const cc = await import(`${R}/continental-circus/continental-circus-rom.ts`);
const ccc = await import(`${R}/continental-circus/continental-circus-course.ts`);
const { solveLap, ModelLap, TRACE } = await import('./model-lap-x.mts');
const [variant, out, filter] = process.argv.slice(2);
const o = new Map();
const laps = [
  ...ppc.polePositionIIModelLaps((await readSource(pp.POLE_POSITION_II_ROMS, o)).set),
  ...flc.finalLap2ModelLaps((await readSource(fl.FINAL_LAP_2_ROMS, o)).set),
  ...ccc.continentalCircusModelLaps((await readSource(cc.CONTINENTAL_CIRCUS_ROMS, o)).set),
];
let seed = 12345;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
const done = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};
for (const { course, inputs } of laps) {
  if (filter && !course.includes(filter)) continue;
  if (done[course]) continue;
  let inp = inputs; let jitter;
  if (variant.startsWith('w')) inp = { ...inputs, roadWidth: inputs.roadWidth * Number(variant.slice(1)) };
  if (variant.startsWith('j')) { const a = Number(variant.slice(1)); const lap = new ModelLap(inputs); jitter = Float64Array.from(lap.runs, () => a * rnd()); }
  const t = performance.now();
  TRACE.length = 0;
  const best = solveLap(inp, jitter);
  const lap = new ModelLap(inp);
  let pts = null;
  if (best) { const l = lap.lay([...best.answer.factors, best.answer.start], best.answer.turnScale); pts = { x: Array.from(l.x), y: Array.from(l.y), s: Array.from(l.s) }; }
  done[course] = { roadWidth: inp.roadWidth, leastLaneRadius: inp.leastLaneRadius, n: lap.n, runs: lap.runs.length, length: inp.model.length, seconds: Math.round((performance.now() - t) / 1000), answer: best?.answer ?? null, trace: [...TRACE], measure: best?.measure ?? null, pts };
  writeFileSync(out, JSON.stringify(done));
  console.log(variant, course, done[course].seconds, best?.answer.turnScale, best?.answer.start, best?.measure.sum);
}
