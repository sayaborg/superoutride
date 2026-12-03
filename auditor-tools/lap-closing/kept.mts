import { writeFileSync, readFileSync } from 'node:fs';
const R = `${process.env.REPO ?? process.cwd()}/tools/road-data`;
const { readSource } = await import(`${R}/road-data-commands.ts`);
const pp = await import(`${R}/pole-position-ii/pole-position-ii-rom.ts`);
const ppc = await import(`${R}/pole-position-ii/pole-position-ii-course.ts`);
const fl = await import(`${R}/final-lap-2/final-lap-2-rom.ts`);
const flc = await import(`${R}/final-lap-2/final-lap-2-course.ts`);
const cc = await import(`${R}/continental-circus/continental-circus-rom.ts`);
const ccc = await import(`${R}/continental-circus/continental-circus-course.ts`);
const { ModelLap, measureLap } = await import('./model-lap-x.mts');
const o = new Map();
const laps = [
  ...ppc.polePositionIIModelLaps((await readSource(pp.POLE_POSITION_II_ROMS, o)).set),
  ...flc.finalLap2ModelLaps((await readSource(fl.FINAL_LAP_2_ROMS, o)).set),
  ...ccc.continentalCircusModelLaps((await readSource(cc.CONTINENTAL_CIRCUS_ROMS, o)).set),
];
const kept = new Map(JSON.parse(readFileSync(`${R}/shared/model-laps.json`, 'utf8')).laps.map((l) => [l.course, l]));
const out = {};
for (const { course, inputs } of laps) {
  const a = kept.get(course); const lap = new ModelLap(inputs);
  const l = lap.lay([...a.factors, a.start], a.turnScale);
  const m = Array.from(l.s, (s) => lap.model(a.start + s));
  out[course] = { roadWidth: inputs.roadWidth, leastLaneRadius: inputs.leastLaneRadius, n: lap.n, runs: lap.runs.length, length: inputs.model.length, values: inputs.values, lengths: inputs.lengths ?? null,
    runsInfo: lap.runs, answer: { turnScale: a.turnScale, start: a.start, factors: a.factors }, measure: measureLap(lap, a),
    pts: { x: Array.from(l.x), y: Array.from(l.y), s: Array.from(l.s) }, model: { x: m.map((p) => p.x), y: m.map((p) => p.y) }, unit: lap.unit, mean: lap.mean };
}
writeFileSync('kept.json', JSON.stringify(out));
