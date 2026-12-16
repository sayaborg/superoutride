/**
 * The Sega originals' materials rows (`research-materials`): OUTRUN, TURBO OUTRUN, SUPER HANG-ON and ENDURO RACER, each
 * stage's ground pair and its road's pens' colors as its conversion reads them.
 */
import { long } from '../cpu/program-words.js';
import type { RomSet } from '../shared/rom-set.js';
import { lanesOverTwoRoads, segaLevels, shownPieces, type RoadPicture } from '../shared/two-roads.js';
import { ROAD_HALF } from '../out-run-hardware/constants.js';
import { assemblePrograms } from '../outrun/outrun-rom.js';
import { readStage, readStages } from '../outrun/outrun-road.js';
import {
  GROUND_MATERIAL as OUTRUN_GROUND,
  OUTRUN_NAMES,
  OUTRUN_ROAD,
  ROAD_MATERIAL as OUTRUN_ROAD_MATERIAL,
} from '../outrun/outrun-constants.js';
import { UNIT_METRES as OUTRUN_UNIT } from '../outrun/outrun-cross-section.js';
import { assembleTurboOutrunPrograms } from '../turbo-outrun/turbo-outrun-rom.js';
import { readTurboOutrunStages } from '../turbo-outrun/turbo-outrun-road.js';
import { TURBO_OUTRUN_ROAD, UNIT_METRES as TURBO_UNIT } from '../turbo-outrun/turbo-outrun-cross-section.js';
import {
  GROUND_MATERIAL as TURBO_GROUND,
  ROAD_MATERIAL as TURBO_ROAD_MATERIAL,
} from '../turbo-outrun/turbo-outrun-constants.js';
import { assembleSuperHangOnPrograms, superHangOnRoadRom } from '../super-hang-on/super-hang-on-rom.js';
import { readCourses, readSection, sectionPositions } from '../super-hang-on/super-hang-on-road.js';
import { roadCrossSection as shoCross } from '../super-hang-on/super-hang-on-cross-section.js';
import { drawScales } from '../super-hang-on/super-hang-on-sprites.js';
import {
  GROUND_MATERIAL as SHO_GROUND,
  ROAD_MATERIAL as SHO_ROAD_MATERIAL,
} from '../super-hang-on/super-hang-on-constants.js';
import { assembleEnduroRacerPrograms, enduroRacerRoadRom } from '../enduro-racer/enduro-racer-rom.js';
import { readGroundColors, readRoadColors, readStages as enduroStages } from '../enduro-racer/enduro-racer-road.js';
import { roadCrossSection as enduroCross } from '../enduro-racer/enduro-racer-cross-section.js';
import { objectZoom } from '../enduro-racer/enduro-racer-scenery.js';
import { ROAD_MATERIAL as ENDURO_ROAD_MATERIAL } from '../enduro-racer/enduro-racer-constants.js';
import { groundMaterial } from '../shared/ground-material.js';
import { LANE_METRES, TRACK_LANES } from '../shared/shared-constants.js';
import { bandRow, groundRow, within } from './materials-rows.js';

const hex = (a: number) => `0x${a.toString(16).toUpperCase()}`;

/** A picture's runs of `paint` right of its centre, units: [from, to]. */
function runsRight(picture: RoadPicture, paint: string) {
  const out: [number, number][] = [];
  picture.forEach((e, k) => {
    const to = picture[k + 1]?.at;
    if (e.right === paint && to !== undefined && e.at >= 0) out.push([e.at, to]);
  });
  return out;
}

/**
 * Where two roads drawn together (`OUTRUN`'s and TURBO OUTRUN's) show an edge band's piece within their lanes, at each
 * road width `w` of `widths` (units, the roads' centres ±w): the pieces of `edge` paint lying where the lanes over two
 * roads reach (between the roads' outer lanes' outer edges, no median), each its width in units.
 */
function bandsBetween(picture: RoadPicture, widths: readonly number[]) {
  const { inside, line } = lanesOverTwoRoads(picture);
  return widths.flatMap((w) => {
    if (w < line || w > ROAD_HALF) return [];
    const edges = [picture.map((e) => e.at - w), picture.map((e) => e.at + w)];
    const shown = shownPieces(edges, [picture, picture], segaLevels(2));
    const reach = w + inside - 0; // each road's outer lane's outer edge, units from the roads' middle
    const pieces = shown
      .filter((p) => p.paint === 'edge')
      .map((p) => {
        const left = edges[p.left.road]![picture.findIndex((e) => e.at === p.left.at)]!;
        const right = edges[p.right.road]![picture.findIndex((e) => e.at === p.right.at)]!;
        return [left, right] as const;
      })
      .filter(([l, r]) => r > -reach + 1e-9 && l < reach - 1e-9 && l > -w && r < w);
    return pieces.length ? [{ w, pieces }] : [];
  });
}

/** OUTRUN and TURBO OUTRUN: each stage's ground pair, its edges' and its lines' and surface's halves. */
function outrunFamily(
  original: string,
  stages: readonly {
    name: string;
    edges: readonly number[];
    lines: readonly number[];
    surface: readonly number[];
    edgesAt: number;
    ground: readonly [number, number];
    groundAt: string;
    widths: readonly number[];
  }[],
  picture: RoadPicture,
  unit: number,
  materials: { road: string; ground: string },
  middle: (stage: (typeof stages)[number]) => readonly number[],
) {
  const { inside } = lanesOverTwoRoads(picture);
  const bands = runsRight(picture, 'edge');
  const [inner, outer] = [bands[0]![0], bands.at(-1)![1]];
  return stages.flatMap((s) => {
    const between = bandsBetween(picture, s.widths);
    return [
      groundRow({
        original,
        stage: s.name,
        set: '',
        side: 'both',
        colors: s.ground,
        source: s.groundAt,
        material: materials.ground,
      }),
      bandRow({
        original,
        stage: s.name,
        set: '',
        band: 'edge band',
        inner: inner * unit,
        outer: outer * unit,
        colors: [...s.edges, ...middle(s)],
        surface: s.surface,
        lines: s.lines,
        withinLanes: within(inner, outer, inside) * unit,
        along: 'whole',
        material: materials.road,
        source: `edges' words ${hex(s.edgesAt)}`,
        note:
          bands.length > 1
            ? `units ${bands.map(([a, b]) => `${a}-${b}`).join(', ')} in the edges' pen, between them the lines' pen`
            : `units ${inner}-${outer}`,
      }),
      ...between.map(({ w, pieces }) =>
        bandRow({
          original,
          stage: s.name,
          set: '',
          band: `edge band between the two roads at road width ${w}`,
          inner: Math.min(...pieces.map(([l]) => l)) * unit,
          outer: Math.max(...pieces.map(([, r]) => r)) * unit,
          colors: s.edges,
          surface: s.surface,
          lines: s.lines,
          withinLanes: pieces.reduce((sum, [l, r]) => sum + (r - l), 0) * unit,
          along: `where the road width is ${w} units (its widths' table)`,
          material: materials.road,
          note: `pieces ${pieces.map(([l, r]) => `${l}..${r}`).join(', ')} units from the roads' middle`,
        }),
      ),
    ];
  });
}

/** The width targets a stage's widths and heights table sets (kind not 0), its first included. */
const widthTargets = (points: readonly { kind: number; value: number }[]) =>
  [...new Set(points.filter((p) => p.kind !== 0).map((p) => p.value))].sort((a, b) => a - b);

export function outrunRows(set: RomSet) {
  const programs = assemblePrograms(set);
  const numbers = [...new Set(readStages(programs.main).flat())];
  const stages = numbers.map((n) => {
    const s = readStage(programs, n);
    return {
      name: OUTRUN_NAMES.get(n) ?? hex(n),
      edges: s.colors.edges.rgb555.slice(0, 2),
      lines: s.colors.laneLines.rgb555.slice(0, 2),
      surface: s.colors.surface.rgb555.slice(0, 2),
      edgesAt: s.colors.edges.address,
      ground: s.groundStripes,
      groundAt: `ground ${s.ground}'s words 15 and 16 at ${hex(long(programs.main, 0x17350 + 4 * s.ground) + 28)}`,
      widths: widthTargets(s.widthsHeights),
    };
  });
  return outrunFamily(
    'outrun',
    stages,
    OUTRUN_ROAD,
    OUTRUN_UNIT,
    { road: OUTRUN_ROAD_MATERIAL, ground: OUTRUN_GROUND },
    () => [],
  );
}

export function turboOutrunRows(set: RomSet) {
  const programs = assembleTurboOutrunPrograms(set);
  const { stages } = readTurboOutrunStages(programs);
  const rows = stages.map((s) => ({
    name: s.name,
    edges: s.colors.edges.rgb555.slice(0, 2),
    lines: s.colors.laneLines.rgb555.slice(0, 2),
    surface: s.colors.surface.rgb555.slice(0, 2),
    edgesAt: s.colors.edges.address,
    ground: [s.ground.words.rgb555[14]!, s.ground.words.rgb555[15]!] as const,
    groundAt: `ground ${s.ground.number}'s words 15 and 16 at ${hex(s.ground.words.address + 28)}`,
    widths: widthTargets(s.widthsHeights),
  }));
  // Its edge band's middle is drawn in the lines' pen: the band shows the lines' colors there.
  return outrunFamily(
    'turbo-outrun',
    rows,
    TURBO_OUTRUN_ROAD,
    TURBO_UNIT,
    { road: TURBO_ROAD_MATERIAL, ground: TURBO_GROUND },
    (s) => s.lines,
  );
}

export function superHangOnRows(set: RomSet) {
  const programs = assembleSuperHangOnPrograms(set);
  const { main } = programs;
  const positions = sectionPositions(main);
  const cross = shoCross(superHangOnRoadRom(set), drawScales(main).rowUnits);
  const unit = (TRACK_LANES['super-hang-on'] * LANE_METRES) / (2 * cross.edgesIn);
  return readCourses(main).flatMap((course) =>
    course.sections.flatMap((n, k) => {
      const s = readSection(programs, n, positions.length);
      const stage = `${course.name} section ${k + 1}`;
      return [
        groundRow({
          original: 'super-hang-on',
          stage,
          set: '',
          side: 'both',
          colors: s.colors.ground.rgb555,
          source: `section ${hex(n)}'s ground pair`,
          material: SHO_GROUND,
        }),
        bandRow({
          original: 'super-hang-on',
          stage,
          set: '',
          band: 'edge band',
          inner: cross.edgesIn * unit,
          outer: cross.edgesOut * unit,
          colors: s.colors.edges.rgb555,
          surface: s.colors.surface.rgb555,
          lines: [...s.colors.lines.rgb555, ...s.colors.centreLine.rgb555],
          withinLanes: within(cross.edgesIn, cross.edgesOut, cross.linesIn) * unit,
          along: 'whole',
          material: SHO_ROAD_MATERIAL,
          source: `section ${hex(n)}'s edges' pair`,
          note: `the shoulder ${cross.linesOut.toFixed(2)}-${cross.edgesIn.toFixed(2)} units is the surface's; lanes to the lines' inner edges ${cross.linesIn.toFixed(2)}`,
        }),
      ];
    }),
  );
}

export function enduroRacerRows(set: RomSet) {
  const programs = assembleEnduroRacerPrograms(set);
  const zoom = objectZoom(programs);
  const cross = enduroCross(enduroRacerRoadRom(set), zoom.unitsALine);
  const unit = (TRACK_LANES['enduro-racer'] * LANE_METRES) / (2 * cross.surface);
  const run = enduroStages(programs);
  return Array.from({ length: run.count }, (_, s) => {
    const road = readRoadColors(programs, s).rgb555;
    const groundWords = readGroundColors(programs.main, s);
    const g = groundWords.rgb555;
    const stage = `STAGE ${s + 1}`;
    const ground = (side: 'left' | 'right', color: number, change: number, word: string) =>
      groundRow({
        original: 'enduro-racer',
        stage,
        set: '',
        side,
        colors: [color],
        source: `${word} at ${hex(groundWords.address)} (the stripes' change row: ${side === 'left' ? '0x7D2' : '0x7D0'})`,
        material: groundMaterial(color),
        note: `change row's color ${[(change >> 10) & 31, (change >> 5) & 31, change & 31].join(',')}`,
      });
    return [
      ground('left', g[3]!, g[2]!, 'background 0x7D3'),
      ground('right', g[1]!, g[0]!, 'background 0x7D1'),
      bandRow({
        original: 'enduro-racer',
        stage,
        set: '',
        band: 'edge band (its narrow and middle bands)',
        inner: cross.surface * unit,
        outer: cross.edges * unit,
        colors: road.slice(2, 6),
        surface: road.slice(0, 2),
        lines: [],
        withinLanes: within(cross.surface, cross.edges, cross.surface) * unit,
        along: 'whole',
        material: ENDURO_ROAD_MATERIAL,
        drawn: false,
        source: `road words 2-5 at ${hex(readRoadColors(programs, s).address)}`,
        note: 'the original draws it over the surface; the course does not draw it (K, 2026-12-12): its surface runs to the outer edge',
      }),
    ];
  }).flat();
}
