/**
 * The TAITO originals' materials rows (`research-materials`): CHASE H.Q.'s, TOP SPEED's and CONTINENTAL CIRCUS's road
 * pens' colors by bank and color set, as their conversions read them.
 */
import type { RomSet } from '../shared/rom-set.js';
import { rgbText } from './materials-rows.js';
import { bandRow, disagreementRow, distinct, groundRow, within } from './materials-rows.js';
import { assembleChaseHqMain, assembleChaseHqSub, CHASE_HQ_ROAD_ROM } from '../chase-hq/chase-hq-rom.js';
import {
  chaseHqScale,
  courseSections,
  readRoadPalette,
  readRoads,
  STAGES as CHASE_STAGES,
  type ChaseHqRecord,
} from '../chase-hq/chase-hq-road.js';
import { chaseHqRoadPicture, type RoadColor } from '../chase-hq/chase-hq-road-picture.js';
import { darkRecord, dirtRecord, roadMaterial } from '../chase-hq/chase-hq-road-across.js';
import { groundMaterial } from '../shared/ground-material.js';
import { LANE_METRES } from '../shared/shared-constants.js';
import { rgb555Of } from '../taito/palette.js';
import { assembleTopSpeedMain, assembleTopSpeedSub, assembleTopSpeedTiles } from '../top-speed/top-speed-rom.js';
import {
  courseSections as topSpeedCourseSections,
  readStages as readTopSpeedStages,
  TOP_SPEED_ROUTES,
} from '../top-speed/top-speed-road.js';
import {
  hills,
  PENS,
  RASTER,
  stripeWords,
  topSpeedRoadColors,
  topSpeedRoadPicture,
} from '../top-speed/top-speed-road-picture.js';
import { alternate, courseRecords as topSpeedCourseRecords, groundColor } from '../top-speed/top-speed-road-across.js';
import { colorSet } from '../top-speed/top-speed-backgrounds.js';
import {
  assembleContinentalCircusMain,
  assembleContinentalCircusSub,
  CONTINENTAL_CIRCUS_ROAD_ROM,
} from '../continental-circus/continental-circus-rom.js';
import { continentalCircusRoadPicture } from '../continental-circus/continental-circus-road-picture.js';
import {
  BANK_PERIOD,
  continentalCircusRoadColors,
  stripeBank,
} from '../continental-circus/continental-circus-road-colors.js';
import { zoneAttributes } from '../continental-circus/continental-circus-zones.js';
import { CONTINENTAL_CIRCUS_COURSES } from '../continental-circus/continental-circus-backgrounds.js';

const hex = (a: number) => `0x${a.toString(16).toUpperCase()}`;

/** CHASE H.Q.: each stage's road palette entries along both its branches, each a color set of eight banks. */
export function chaseHqRows(set: RomSet) {
  const main = assembleChaseHqMain(set),
    sub = assembleChaseHqSub(set);
  const roads = readRoads(main);
  const picture = chaseHqRoadPicture(main, sub, set.data(CHASE_HQ_ROAD_ROM));
  const scale = chaseHqScale(main, picture.programLane);
  const lanes = 3 * scale.lane;
  return Array.from({ length: CHASE_STAGES }, (_, stage) => {
    const records: ChaseHqRecord[] = (['left', 'right'] as const).flatMap((side) =>
      courseSections(roads, stage, side).flatMap(([road, section]) => roads[road]![section]!.records),
    );
    const color = (c: RoadColor, palette: number) => {
      if ('stage' in c) return picture.stageColors(stage)[c.stage]!;
      if ('fixed' in c) return c.fixed;
      const p = readRoadPalette(main, palette);
      return [...p.body, ...p.ground][c.road]!;
    };
    const name = `STAGE ${stage + 1}`;
    // Each place's color sets: lit and dark (a tunnel's), the road palette entries its records give it.
    const sets = [
      ...distinct(records.filter((r) => !darkRecord(r) && !dirtRecord(r)).map((r) => r.palette)).map((palette) => ({
        palette,
        banks: picture.banks,
        label: `road palette ${hex(palette)}`,
        material: 'ASPHALT',
      })),
      ...distinct(records.filter(darkRecord).map((r) => r.palette)).map((palette) => ({
        palette,
        banks: picture.dark,
        label: `tunnel, road palette ${hex(palette)}`,
        material: 'ASPHALT',
      })),
    ];
    const rows = sets.flatMap(({ palette, banks, label, material }) => {
      const of = (pick: (b: (typeof banks)[number]) => RoadColor) =>
        distinct(banks.map((b) => color(pick(b), palette)));
      const ground = of((b) => b.ground);
      const edge = of((b) => b.edge[0]!);
      const surface = of((b) => b.body);
      const lines = distinct(picture.lines.flatMap((l) => of((b) => b.pens[l.pen]!)));
      return [
        groundRow({
          original: 'chase-hq',
          stage: name,
          set: label,
          side: 'both',
          colors: ground,
          source: `pen 0 of the edges' line in its 8 banks (${label})`,
          material: distinct(ground.map(groundMaterial)).join('/'),
        }),
        bandRow({
          original: 'chase-hq',
          stage: name,
          set: label,
          band: 'edge band',
          inner: lanes,
          outer: lanes + picture.edgeMetres,
          colors: edge,
          surface,
          lines,
          withinLanes: 0,
          along: 'where its records give this palette',
          material,
          source: `the edges' pens in its 8 banks`,
          note: `its inner edge is the outermost lane's (the record's mask), here the six lanes' ${lanes.toFixed(2)} m; ${picture.edgeMetres.toFixed(3)} m wide`,
        }),
      ];
    });
    // The dirt road: one color across the whole view.
    const dirt = records.filter(dirtRecord);
    if (dirt.length) {
      const colors = distinct(dirt.map((r) => color(picture.dirt, r.palette)));
      rows.push(
        bandRow({
          original: 'chase-hq',
          stage: name,
          set: 'dirt road',
          band: 'dirt road (no band: its tile is one color across the whole view)',
          inner: lanes,
          outer: lanes + picture.edgeMetres,
          colors,
          surface: colors,
          lines: [],
          withinLanes: 0,
          along: `its ${dirt.length} dirt records`,
          material: roadMaterial(dirt[0]!),
          note: `color ${colors.map(rgbText).join(' ')}`,
        }),
      );
    }
    return rows;
  }).flat();
}

/**
 * TOP SPEED: each course's color sets (its records' color set and field), on the flat road and on a hill, each part's
 * colors by its place's raster words as its conversion draws them (`partColors`): the surface and the ground in their
 * other shade, the lines and the inner band, or the outer band, drawn as the surface.
 */
export function topSpeedRows(set: RomSet) {
  const main = assembleTopSpeedMain(set),
    sub = assembleTopSpeedSub(set),
    tiles = assembleTopSpeedTiles(set);
  const stages = readTopSpeedStages(sub);
  const picture = topSpeedRoadPicture(main, tiles);
  const roadColors = topSpeedRoadColors(main);
  const words = stripeWords(main);
  const shade = alternate(main);
  const ground = groundColor(main);
  const lanes = 3 * LANE_METRES;
  type Part = 'body' | 'ground' | 'line' | 'inner' | 'outer';
  const partColors = (part: Part, c: { hill: boolean; set: number; scene: number }) =>
    distinct(
      (c.hill ? words.hill : words.flat).map((w) => {
        const pen = (p: number) => roadColors.pen(c.hill, p);
        const surface = roadColors.surface(c.set, c.scene);
        const groundWord = ground(c.set, c.scene);
        const body = w & RASTER.surface ? shade(surface) : surface;
        const color =
          part === 'body'
            ? body
            : part === 'ground'
              ? w & RASTER.ground
                ? shade(groundWord)
                : groundWord
              : part === 'outer'
                ? w & RASTER.outer
                  ? body
                  : pen(PENS.outer)
                : w & RASTER.lines
                  ? body
                  : pen(part === 'line' ? PENS.line : PENS.inner);
        return rgb555Of(part === 'line' && c.hill ? body : color);
      }),
    );
  // Every course's records, each stage's sets as its sections on either branch give them.
  const sets = new Map<string, { hill: boolean; set: number; scene: number; stage: number }>();
  for (const route of TOP_SPEED_ROUTES) {
    const records = topSpeedCourseRecords(topSpeedCourseSections(stages, route.forks));
    const onHills = hills(
      main,
      records.map((r) => r.record),
    );
    records.forEach((r, i) => {
      const c = { hill: onHills[i]!, set: colorSet(main, r.stage, r.section), scene: r.record.scene, stage: r.stage };
      sets.set(`${c.stage} ${c.set} ${c.scene & 7} ${c.hill}`, c);
    });
  }
  const water = disagreementRow({
    original: 'top-speed',
    subject: "water's material",
    docs: "docs/top-speed-road-data.md (its roadside things): beneath water's pictures the ground's Strips keep its colors and its material WATER from that point outward",
    code: "top-speed-course.ts flatStrips: water's Strips carry its pieces' colors with material null (the ground's); its courses hold no WATER",
    answer: 'the code is the conversion as it stands; the documentation names a material its Strips do not carry',
  });
  return [
    water,
    ...[...sets.values()].flatMap((c) => {
      const label = `color set ${c.set}, field ${c.scene & 7}${c.hill ? ', on a hill' : ''}`;
      const stage = `STAGE ${c.stage + 1}`;
      const groundColors = partColors('ground', c);
      // The lines' colors the set draws on the flat road: on a hill its lines take the surface's.
      const lineColors = distinct([...partColors('line', { ...c, hill: false }), ...partColors('line', c)]);
      const rows = [
        bandRow({
          original: 'top-speed',
          stage,
          set: label,
          band: 'inner band (pen 2)',
          inner: picture.inner.left,
          outer: picture.inner.right,
          colors: partColors('inner', c),
          surface: partColors('body', c),
          lines: lineColors,
          withinLanes: within(picture.inner.left, picture.inner.right, lanes),
          along: 'where its records give this set',
          material: 'ASPHALT',
        }),
        bandRow({
          original: 'top-speed',
          stage,
          set: label,
          band: 'outer band (pen 3)',
          inner: picture.outer.left,
          outer: picture.outer.right,
          colors: partColors('outer', c),
          surface: partColors('body', c),
          lines: lineColors,
          withinLanes: within(picture.outer.left, picture.outer.right, lanes),
          along: 'where its records give this set',
          material: 'ASPHALT',
        }),
      ];
      return c.hill
        ? rows
        : [
            groundRow({
              original: 'top-speed',
              stage,
              set: label,
              side: 'both',
              colors: groundColors,
              source: `the ground's table at M 0xBA6C0, set ${c.set}, field ${c.scene & 3}, and its other shade`,
              material: distinct(groundColors.map(groundMaterial)).join('/'),
            }),
            ...rows,
          ];
    }),
  ];
}

/**
 * CONTINENTAL CIRCUS: each course's road A at its own car's line (`continentalCircusRoadPicture`), its edges' bands and
 * its body's lines, each pen's colors over the banks its stripes step through in a period, its open road's groups
 * (`zoneAttributes`) and the zones' other groups.
 */
export function continentalCircusRows(set: RomSet) {
  const main = assembleContinentalCircusMain(set),
    sub = assembleContinentalCircusSub(set);
  const picture = continentalCircusRoadPicture(main, set.data(CONTINENTAL_CIRCUS_ROAD_ROM));
  const bankAt = stripeBank(main);
  const banks = distinct(Array.from({ length: BANK_PERIOD / 4 }, (_, k) => bankAt(4 * k)));
  const { open } = zoneAttributes(main, sub);
  const kinds = distinct(
    Array.from({ length: 64 }, (_, k) => {
      try {
        const w = zoneAttributes(main, sub).of(k);
        return `${w.left.group} ${w.body.group} ${w.right.group}`;
      } catch {
        return null;
      }
    }).filter((k): k is string => k !== null),
  ).map((k) => k.split(' ').map(Number) as [number, number, number]);
  return CONTINENTAL_CIRCUS_COURSES.flatMap((name, c) => {
    const roadColors = continentalCircusRoadColors(main, c);
    const over = (group: number, pen: number) => distinct(banks.map((b) => roadColors(b, group, pen)));
    const groupSets = distinct([
      [open.left.group, open.body.group, open.right.group].join(' '),
      ...kinds.map((k) => k.join(' ')),
    ]).map((k) => k.split(' ').map(Number) as [number, number, number]);
    return groupSets.flatMap(([edgeGroup, bodyGroup, rightGroup], k) => {
      const label = k === 0 ? 'open road' : `a zone's groups ${edgeGroup}, ${bodyGroup}, ${rightGroup}`;
      const ground = over(edgeGroup, 0);
      const surface = over(bodyGroup, picture.bodyPen);
      const lines = distinct(picture.lines.flatMap((l) => over(bodyGroup, l.pen)));
      const materials = distinct(ground.map(groundMaterial));
      return [
        groundRow({
          original: 'continental-circus',
          stage: name,
          set: label,
          side: 'both',
          colors: ground,
          source: `group ${edgeGroup}'s pen 0 over banks ${banks.join(', ')}`,
          material: materials.length === 1 && materials[0] === 'WATER' ? 'SAND' : materials.join('/'),
        }),
        ...picture.right.map((band) =>
          bandRow({
            original: 'continental-circus',
            stage: name,
            set: label,
            band: `edge band, pen ${band.pen}`,
            inner: band.from,
            outer: band.to,
            colors: over(rightGroup, band.pen),
            surface,
            lines,
            withinLanes: within(band.from, band.to, picture.halfMetres),
            along: 'whole lap (road A)',
            material: 'ASPHALT',
            source: `group ${rightGroup}'s pen ${band.pen} over banks ${banks.join(', ')}`,
          }),
        ),
      ];
    });
  });
}
