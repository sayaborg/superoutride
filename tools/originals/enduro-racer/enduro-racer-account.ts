/**
 * ENDURO RACER's read account ([ENDURO RACER road
 * data](../../../docs/originals/enduro-racer/road-data.md#enduro-racers-read-account)): for each table its display
 * routines read, over its five stages, how many records the conversion placed.
 */
import { accountRow, readAccount, recordsRow, tally, wholeTable } from '../shared/read-account.js';
import type { EnduroRacerPrograms } from './enduro-racer-rom.js';
import { readLayer, readTilePalettes, SOURCED_PALETTES } from './enduro-racer-backgrounds.js';
import { readFords, readJumps, readStripes, type SceneryItem, type StartTemplate } from './enduro-racer-road.js';

/** The words a stage's road and ground colors load: palette 0x38–0x3F and background colors 0x7D0–0x7D7. */
const STAGE_COLORS = 8;
/** The road's colors the course draws: its surface's, A then B (`readRoadColors`). */
const ROAD_DRAWN = 2;
/** The road's edge bands' colors, narrow and middle, each A then B: read, not placed (K, 2026-12-12). */
const ROAD_EDGE_BANDS = 6;
/**
 * The ground's colors the course draws (`readGroundColors`): 0x7D1 right of the road's fold and 0x7D3 left of it, and
 * 0x7D0 and 0x7D2 where the stripes change.
 */
const GROUND_DRAWN = new Set([0, 1, 2, 3]);
/** A step of the stripes' pattern: 16 bytes (`readStripes`). */
const STRIPE_STEP_BYTES = 16;

/**
 * ENDURO RACER's account: the scenery table's items and the start's templates, `read`, each placed where an object laid
 * came from it (`objects`); the jumps, each placed where a ramp's slope is laid (`slopes`); the layers' columns, the tile palettes a layer's tile word names, the skies and
 * the back layers' offsets; the road's and ground's colors, the words the course draws; the fords where water is laid
 * (`water`, positions); and the stripes' pattern's steps.
 */
export function enduroRacerAccount(
  programs: EnduroRacerPrograms,
  stages: number,
  read: { readonly scenery: readonly SceneryItem[]; readonly templates: readonly StartTemplate[] },
  placed: {
    readonly objects: ReadonlySet<SceneryItem | StartTemplate>;
    readonly slopes: readonly { readonly mound: number }[];
    readonly water: readonly (readonly number[])[];
  },
) {
  const { main, sub } = programs;
  const sloped = new Set(placed.slopes.map((s) => s.mound));
  const stageList = Array.from({ length: stages }, (_, s) => s);
  const layers = (which: 'front' | 'back') =>
    tally(
      stageList.flatMap((s) => {
        const { a, b } = readLayer(main, s, which);
        // A column's A is drawn; its B names one of the layer's A columns, drawn as it is.
        return [...a.map(() => true), ...b.map((address) => a.includes(address))];
      }),
      (shown) => (shown ? 'placed' : 'unread'),
    );
  const named = new Set(
    stageList.flatMap((s) =>
      (['front', 'back'] as const).flatMap((which) =>
        readLayer(main, s, which)
          .columns.flat()
          .map((w) => (w >> 5) & 0x7f),
      ),
    ),
  );
  // The palettes below the sourced ones, which no layer's tile names, are the text's (`hud`); a sourced palette no
  // layer's tile names draws nothing in the race (`empty`).
  const palettes = tally(readTilePalettes(main).keys(), (p) =>
    named.has(p) ? 'placed' : p < SOURCED_PALETTES.from ? 'hud' : 'empty',
  );
  // The road's edge bands' words are read and not placed, the course drawing no edge band (`unread`); its last two
  // words are its pen 3's, beyond the edge bands, where the ground shows (`empty`).
  const road = tally(
    stageList.flatMap(() => Array.from({ length: STAGE_COLORS }, (_, k) => k)),
    (k) => (k < ROAD_DRAWN ? 'placed' : k < ROAD_EDGE_BANDS ? 'unread' : 'empty'),
  );
  // The ground's words 4 to 7 (0x7D4–0x7D7) are the next stage's own (its words 8 bytes on), which no ground row shows.
  const ground = tally(
    stageList.flatMap(() => Array.from({ length: STAGE_COLORS }, (_, k) => k)),
    (k) => (GROUND_DRAWN.has(k) ? 'placed' : 'empty'),
  );
  const fords = tally(readFords(main), (ford) =>
    placed.water.some(([from, to]) => from! < ford.to && to! > ford.from) ? 'placed' : 'unread',
  );
  const steps = readStripes(sub).length / STRIPE_STEP_BYTES;
  return readAccount([
    recordsRow({
      table: 'scenery table',
      read: 'M 0xCC22',
      records: read.scenery,
      placed: placed.objects,
    }),
    recordsRow({
      table: "start's templates",
      read: 'M 0xCB5C',
      records: read.templates,
      placed: placed.objects,
    }),
    accountRow({
      table: 'jumps',
      read: 'M 0xCE72',
      ...tally(readJumps(main).jumps.keys(), (k) => (sloped.has(k) ? 'placed' : 'unread')),
    }),
    accountRow({ table: 'front layers', read: 'M 0xD316', ...layers('front') }),
    accountRow({ table: 'back layers', read: 'M 0xD38A', ...layers('back') }),
    accountRow({ table: 'tile palettes', read: 'M 0x1C36', ...palettes }),
    wholeTable('skies', 'M 0xD878', stages),
    wholeTable("back layers' offsets", 'M 0xD05E', stages),
    accountRow({ table: 'road colors', read: 'M 0xD8B2', ...road }),
    accountRow({ table: 'ground colors', read: 'M 0xD8A4', ...ground }),
    accountRow({ table: 'fords', read: 'M 0xD7E8', ...fords }),
    wholeTable('stripes', 'S 0xC36', steps),
  ]);
}
