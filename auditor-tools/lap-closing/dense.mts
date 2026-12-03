import { writeFileSync, readFileSync } from 'node:fs';
const R = `${process.env.REPO ?? process.cwd()}/tools/road-data`;
const { readSource } = await import(`${R}/road-data-commands.ts`);
const pp = await import(`${R}/pole-position-ii/pole-position-ii-rom.ts`);
const ppc = await import(`${R}/pole-position-ii/pole-position-ii-course.ts`);
const fl = await import(`${R}/final-lap-2/final-lap-2-rom.ts`);
const flc = await import(`${R}/final-lap-2/final-lap-2-course.ts`);
const cc = await import(`${R}/continental-circus/continental-circus-rom.ts`);
const ccc = await import(`${R}/continental-circus/continental-circus-course.ts`);
const { ModelLap } = await import('./model-lap-x.mts');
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
  const { intervals, scale } = lap.intervals(a);
  const X = [], Y = [], MX = [], MY = [];
  intervals.forEach(({ value, length }, i) => {
    const steps = Math.max(1, Math.ceil(length / 5));
    for (let k = 0; k < steps; k++) {
      const u = (k * length) / steps; const half = (value * scale * u) / 2;
      const chord = Math.abs(half) < 1e-9 ? u : (u * Math.sin(half)) / half;
      X.push(l.x[i] + chord * Math.cos(l.h[i] + half)); Y.push(l.y[i] + chord * Math.sin(l.h[i] + half));
      const m = lap.model(a.start + l.s[i] + u); MX.push(m.x); MY.push(m.y);
    }
  });
  const m0 = lap.model(0);
  out[course] = { x: X, y: Y, mx: MX, my: MY, model: inputs.model.id, length: inputs.model.length, modelStart: [m0.x, m0.y] };
}
writeFileSync('dense.json', JSON.stringify(out));
