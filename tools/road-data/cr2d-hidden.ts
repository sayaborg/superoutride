import { readFileSync } from 'node:fs';
import { readSource } from './road-data-commands.js';
import { assemblePrograms, OUTRUN_ROMS } from './outrun/outrun-rom.js';
import { lineDistances, readClock, OUTRUN_HEIGHT_TABLES } from './outrun/outrun-road.js';
import { readHeightTable } from './out-run-hardware/road-tables.js';
import { outrunFrames } from './out-run-hardware/screen-frames.js';
import { screenMeasure } from './shared/screen-measure.js';
const d = JSON.parse(readFileSync(process.argv[2]!, 'utf8'));
const p = assemblePrograms((await readSource(OUTRUN_ROMS, new Map())).set);
const clock = readClock(p);
const f = outrunFrames((n: number) => readHeightTable(p.sub, n, OUTRUN_HEIGHT_TABLES), 9, 293, clock, lineDistances(p, clock));
const m = screenMeasure(f.frames, f.camera, f.cell);
const { a, b, cell } = d.summary;
const extra = process.argv[3] ? JSON.parse(readFileSync(process.argv[3], 'utf8')).grades : {};
Object.assign(d.grades, extra);
for (const key of ['base trial flat', 'base trial random', ...Object.keys(extra).filter((k) => k.startsWith('base '))]) {
  const g = Float64Array.from(d.grades[key]);
  // Each 10 m of road: in how many frames a line lies there, and in how many of those it is hidden.
  const seen = new Map<number, [number, number]>();
  for (let q = 0; q < f.frames.cameras.length; q++) {
    const s = m.screen(g, q);
    s.at.forEach((x, i) => {
      const c = Math.floor(x / cell);
      const e = seen.get(c) ?? [0, 0];
      e[0]++;
      if (s.hidden[i]) e[1]++;
      seen.set(c, e);
    });
  }
  console.log(key, 'look', m.look(g).toFixed(3));
  const row = [];
  for (let c = a; c < b; c += 2) {
    const [n, h] = seen.get(c) ?? [0, 0];
    row.push(`${((c - a) * cell).toFixed(0)}m:${(100 * g[c]!).toFixed(0)}%/${n ? Math.round((100 * h) / n) : '-'}`);
  }
  console.log(row.join(' '));
}
