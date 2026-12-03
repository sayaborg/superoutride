import { readSource } from './road-data-commands.js';
import { ciscoHeatStageRoads } from './cisco-heat/cisco-heat-screen-frames.js';
import { positionMetres } from './cisco-heat/cisco-heat-road.js';
import { assembleCiscoHeatMain, assembleCiscoHeatRoadCpu, CISCO_HEAT_ROMS } from './cisco-heat/cisco-heat-rom.js';
const { set } = await readSource(CISCO_HEAT_ROMS, new Map());
const main = assembleCiscoHeatMain(set);
const cpus = [assembleCiscoHeatRoadCpu(set, 0), assembleCiscoHeatRoadCpu(set, 1)] as const;
const m = positionMetres(main);
for (const r of ciscoHeatStageRoads(main, cpus, m)) {
  if (r.road !== 2) continue;
  let n = 0, marked = 0;
  for (let p = r.from; p <= r.to; p += 64) { n++; if (r.arcs.levelCamera(p)) marked++; }
  console.log(r.piece, r.from, r.to, ((r.to - r.from) * m).toFixed(0), 'm', (100 * marked / n).toFixed(0) + '% marked', r.open ? 'open' : '');
}
