/**
 * The Namco originals' materials rows (`research-materials`): POLE POSITION II's road palettes by step, and FINAL LAP
 * 2's road picture's rows along each lap, as their conversions read them.
 */
import type { RomSet } from '../shared/rom-set.js';
import { roadPalette } from '../pole-position-hardware/colors.js';
import { assemblePolePositionII } from '../pole-position-ii/pole-position-ii-rom.js';
import { readNames as ppNames, readRoadPalettes } from '../pole-position-ii/pole-position-ii-road.js';
import { CENTRE_STEP, LANE, STEP_METRES } from '../pole-position-ii/pole-position-ii-constants.js';
import { assembleFinalLap2 } from '../final-lap-2/final-lap-2-rom.js';
import { LAP_UNITS, readNames as flNames, readRoadPalette, readRoadTiles } from '../final-lap-2/final-lap-2-road.js';
import { pictureRows, scaleAcross } from '../final-lap-2/final-lap-2-cross-section.js';
import { bandRow, distinct, groundRow, within } from './materials-rows.js';

/** POLE POSITION II's steps by their role (its chapter's road across): each side's steps outward. */
const KERB = [59, 60, 61, 62];
const SHOULDER = [57, 58];
const EDGE_LINE = 56;
const ROAD = Array.from({ length: 55 - 8 + 1 }, (_, k) => 8 + k);
const GROUND_STEP = 0;

export function polePositionIIRows(set: RomSet) {
  const p = assemblePolePositionII(set);
  const names = ppNames(p);
  const palettes = readRoadPalettes(p);
  const lateral = (step: number) => (step - CENTRE_STEP) * STEP_METRES;
  return palettes.flatMap((list, c) => {
    const colors = list.map((k) => roadPalette(p.road, p.colors, k));
    const at = (steps: readonly number[]) => distinct(colors.flatMap((palette) => steps.map((s) => palette[s]!)));
    const stage = names[c]!;
    const source = `road palettes ${distinct(list).join(', ')} in turn along an interval`;
    return [
      groundRow({
        original: 'pole-position-ii',
        stage,
        set: '',
        side: 'both',
        colors: at([GROUND_STEP]),
        source: `step 0 of ${source} (the course gives its first palette's to its skies)`,
        material: 'GRASS',
      }),
      bandRow({
        original: 'pole-position-ii',
        stage,
        set: '',
        band: 'kerb (steps 59 to 62; 1 to 4 mirror it)',
        inner: lateral(KERB[0]!),
        outer: lateral(KERB.at(-1)! + 1),
        colors: at(KERB),
        surface: at([...ROAD.filter((s) => s !== CENTRE_STEP), ...SHOULDER]),
        lines: at([EDGE_LINE, CENTRE_STEP]),
        withinLanes: within(lateral(KERB[0]!), lateral(KERB.at(-1)! + 1), LANE),
        along: 'whole',
        material: 'ASPHALT',
        source,
        note: 'surface includes the shoulders (steps 57, 58); lines the edge line (56) and the centre line (32)',
      }),
    ];
  });
}

/** A row's runs of one color, left to right, columns. */
function runsOf(colors: readonly number[]) {
  const runs: { from: number; to: number; color: number }[] = [];
  colors.forEach((color, x) => {
    const last = runs.at(-1);
    if (last && last.color === color) last.to = x + 1;
    else runs.push({ from: x, to: x + 1, color });
  });
  return runs;
}
const lightness = (c: number) => ((c >> 10) & 31) + ((c >> 5) & 31) + (c & 31);

/**
 * FINAL LAP 2: each course's rows along its lap (`pictureRows`, a row each unit), each row's runs read as its
 * conversion reads its cross-section: its ground its first column's color, its edge lines the first two runs of its
 * lightest color, its surface and lines between them, and outside each edge line, before the ground, its bands. A band
 * row each side and each set of colors it shows, with the units of the lap it is drawn over.
 */
export function finalLap2Rows(set: RomSet) {
  const p = assembleFinalLap2(set);
  const names = flNames(p);
  const tiles = readRoadTiles(p);
  const palette = readRoadPalette(p);
  const metres = scaleAcross(p, tiles, palette).road;
  return names.flatMap((stage, c) => {
    const { rows, ids } = pictureRows(p, c, tiles, palette);
    const grounds = new Set<number>();
    const surface = new Set<number>(),
      lines = new Set<number>();
    const rowBands = rows.map((colors) => {
      const runs = runsOf(colors);
      const ground = colors[0]!;
      grounds.add(ground);
      const lightest = Math.max(...runs.map((r) => lightness(r.color)));
      const edge = runs.flatMap((r, k) => (lightness(r.color) === lightest ? [k] : [])).slice(0, 2);
      if (edge.length !== 2) return null;
      const [l, r] = [runs[edge[0]!]!, runs[edge[1]!]!];
      const centre = ((l.from + l.to) / 2 + (r.from + r.to) / 2) / 2;
      const half = ((r.from + r.to) / 2 - (l.from + l.to) / 2) / 2;
      for (const run of runs.slice(edge[0]!, edge[1]! + 1))
        (lightness(run.color) === lightest ? lines : surface).add(run.color);
      const outside = (from: number, to: number) => runs.slice(from, to).filter((x) => x.color !== ground);
      return [outside(0, edge[0]!), outside(edge[1]! + 1, runs.length)].map((band) => ({
        colors: distinct(band.map((x) => x.color)),
        // Metres from the road's centre, outward.
        extent: band.length
          ? [
              Math.min(...band.map((x) => Math.abs((x.from + x.to) / 2 - centre) - (x.to - x.from) / 2)),
              Math.max(...band.map((x) => Math.abs((x.from + x.to) / 2 - centre) + (x.to - x.from) / 2)),
            ].map((v) => v * metres)
          : null,
        half: half * metres,
      }));
    });
    // Each side's colors outside its edge line, by the units of the lap each shows on; and the ground's by its units.
    const shown = [new Map<number, number>(), new Map<number, number>()];
    const extent = [
      [Infinity, -Infinity],
      [Infinity, -Infinity],
    ];
    const groundUnits = new Map<number, number>();
    let [half, read] = [Infinity, 0];
    ids.forEach((id) => {
      const bands = rowBands[id];
      groundUnits.set(rows[id]![0]!, (groundUnits.get(rows[id]![0]!) ?? 0) + 1);
      if (!bands) return;
      read++;
      bands.forEach((b, side) => {
        half = Math.min(half, b.half);
        if (!b.extent) return;
        for (const c of b.colors) shown[side]!.set(c, (shown[side]!.get(c) ?? 0) + 1);
        extent[side]![0] = Math.min(extent[side]![0]!, b.extent[0]!);
        extent[side]![1] = Math.max(extent[side]![1]!, b.extent[1]!);
      });
    });
    const share = (units: number) => `${((100 * units) / LAP_UNITS).toFixed(1)}%`;
    const own = new Set([...surface, ...lines]);
    return [
      groundRow({
        original: 'final-lap-2',
        stage,
        set: '',
        side: 'both',
        colors: [...groundUnits.keys()],
        source: "the road picture's first column, the road palette from 0xF00",
        material: 'SAND',
        note: `units of the lap each first column shows: ${[...groundUnits].map(([c, n]) => `${(c >> 10) & 31},${(c >> 5) & 31},${c & 31} ${share(n)}`).join('; ')}${read < LAP_UNITS ? `; ${share(LAP_UNITS - read)} of rows show no two edge lines` : ''}`,
      }),
      ...shown.map((colors, side) => {
        const others = [...colors].filter(([c]) => !own.has(c));
        const most = Math.max(0, ...others.map(([, n]) => n));
        return bandRow({
          original: 'final-lap-2',
          stage,
          set: '',
          band: `${side ? 'right' : 'left'}, outside its edge line to the ground`,
          inner: extent[side]![0]!,
          outer: extent[side]![1]!,
          colors: [...colors.keys()],
          surface: [...surface],
          lines: [...lines],
          withinLanes: within(extent[side]![0]!, extent[side]![1]!, half),
          along: others.length ? `colors not the surface's or lines' on at most ${share(most)} of the lap` : 'whole',
          material: 'ASPHALT',
          note: `units of the lap each color shows: ${[...colors].map(([c, n]) => `${(c >> 10) & 31},${(c >> 5) & 31},${c & 31} ${share(n)}`).join('; ')}; lanes reach the edge lines' middles`,
        });
      }),
    ];
  });
}
