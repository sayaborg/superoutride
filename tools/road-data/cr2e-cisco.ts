// CR-2e: CISCO HEAT's distinct pieces (as screen-pieces solves them), their cells and frames, for the time estimate.
import { readSource } from './road-data-commands.js';
import { assembleCiscoHeatMain, assembleCiscoHeatRoadCpu, CISCO_HEAT_ROMS } from './cisco-heat/cisco-heat-rom.js';
import { positionMetres } from './cisco-heat/cisco-heat-road.js';
import { ciscoHeatInputs, ciscoHeatRoadFrames, ciscoHeatStageRoads, readCiscoHeatScreen } from './cisco-heat/cisco-heat-screen-frames.js';
import { screenMeasure } from './shared/screen-measure.js';
const { set } = await readSource(CISCO_HEAT_ROMS, new Map());
const main = assembleCiscoHeatMain(set);
const cpus = [assembleCiscoHeatRoadCpu(set, 0), assembleCiscoHeatRoadCpu(set, 1)] as const;
const m = positionMetres(main);
const screen = readCiscoHeatScreen(cpus[0]);
const seen = new Set<string>();
for (const r of ciscoHeatStageRoads(main, cpus, m)) {
  const key = ciscoHeatInputs(screen, r.arcs, r.from, r.to, m, r.open);
  if (seen.has(key)) continue;
  seen.add(key);
  const f = ciscoHeatRoadFrames(screen, r.arcs, r.from, r.to, m, r.open);
  if (f.b <= f.a) { console.log(JSON.stringify({ piece: r.piece, empty: true })); continue; }
  const ms = screenMeasure(f.frames, f.camera, f.cell);
  console.log(JSON.stringify({ piece: r.piece, cells: f.b - f.a, frames: f.frames.cameras.length, hill: ms.hill.filter(Boolean).length, metres: (f.b - f.a) * f.cell }));
}
