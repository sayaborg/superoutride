/**
 * WEC LE MANS 24's materials rows (`research-materials`): its road's nearest line's pens and their colours at each of
 * its main program's five times of day, as its conversion reads them (`wecLeMans24RoadPicture`).
 */
import type { RomSet } from '../shared/rom-set.js';
import { groundMaterial } from '../shared/ground-material.js';
import { LANE_METRES, TRACK_LANES } from '../shared/shared-constants.js';
import { LINE_PIXELS, lineRuns, ROAD_LINES, ROAD_PEN_ENTRIES } from '../konami/gx602-road.js';
import { assembleWecLeMans24Main, assembleWecLeMans24Road } from '../wec-le-mans-24/wec-le-mans-24-rom.js';
import { raceColours } from '../wec-le-mans-24/wec-le-mans-24-road-picture.js';
import { bandRow, distinct, groundRow, within } from './materials-rows.js';

/** Its pens by role: the kerbs' (its conversion's), the ground's (pen 7), the surface's; the rest of the track lines. */
const KERB_PENS = [3, 4, 6];
const GROUND_PEN = 7;
const SURFACE_PEN = 0;
/** Its main program's times of day, 0 the day its conversion reads its limit and ground at. */
const TIMES = 5;
const DAY = 0;
const HALF = (TRACK_LANES['wec-le-mans-24'] * LANE_METRES) / 2;

export function wecLeMans24Rows(set: RomSet) {
  const main = assembleWecLeMans24Main(set);
  const runs = lineRuns(assembleWecLeMans24Road(set), ROAD_LINES - 1);
  const middle = LINE_PIXELS / 2;
  const kerbs = runs.filter((r) => KERB_PENS.includes(r.pen));
  const left = kerbs.filter((r) => r.to < middle).at(-1)!;
  const right = kerbs.find((r) => r.from >= middle)!;
  const pixel = (2 * HALF) / (right.from - left.to - 1);
  const at = (x: number) => (x - middle) * pixel;
  const track = runs.filter((r) => r.from > left.to && r.to < right.from);
  const lines = distinct(track.map((r) => r.pen).filter((p) => p !== SURFACE_PEN));
  return Array.from({ length: TIMES }, (_, time) => {
    const colour = raceColours(main, time);
    const colorsOf = (pen: number) => ROAD_PEN_ENTRIES[pen]!.map(colour);
    const common = {
      original: 'wec-le-mans-24',
      stage: 'LE MANS',
      set: `time ${time}`,
      day: time === DAY ? 'day' : 'not day',
    };
    const ground = colorsOf(GROUND_PEN);
    return [
      groundRow({
        ...common,
        side: 'both',
        colors: distinct(ground),
        source: `pen ${GROUND_PEN}, entries ${ROAD_PEN_ENTRIES[GROUND_PEN]!.map((e) => `0x${e.toString(16)}`).join(', ')}`,
        material: groundMaterial(
          colorsOf(GROUND_PEN).length ? ROAD_PEN_ENTRIES[GROUND_PEN]!.map(raceColours(main, DAY))[0]! : 0,
        ),
      }),
      ...runs
        .filter((r) => KERB_PENS.includes(r.pen) && r.from >= middle)
        .map((r) =>
          bandRow({
            ...common,
            band: `kerb pen ${r.pen}`,
            inner: at(r.from),
            outer: at(r.to + 1),
            colors: colorsOf(r.pen),
            surface: colorsOf(SURFACE_PEN),
            lines: lines.flatMap(colorsOf),
            withinLanes: within(at(r.from), at(r.to + 1), HALF),
            along: 'whole',
            material: 'ASPHALT',
            source: `road ROM line ${ROAD_LINES - 1}, pen ${r.pen}`,
            note: `track lines: pens ${lines.join(', ')}`,
          }),
        ),
    ];
  }).flat();
}
