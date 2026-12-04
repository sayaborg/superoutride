/**
 * ENDURO RACER's read account ([ENDURO RACER road data](../../../docs/enduro-racer-road-data.md#enduro-racers-read-account)):
 * for each table its display routines read, over its five stages, how many records the conversion placed.
 */
import { accountRow, readAccount, tally } from '../shared/read-account.js';
import type { EnduroRacerPrograms } from './enduro-racer-rom.js';
import { readLayer, readTilePalettes, SOURCED_PALETTES } from './enduro-racer-backgrounds.js';
import { readFords, readJumps, readScenery, readStartTemplates, readStripes } from './enduro-racer-road.js';

/** The words a stage's road and ground colors load: palette 0x38–0x3F and background colors 0x7D0–0x7D7. */
const STAGE_COLORS = 8;
/** The road's colors the course draws: surface, narrow bands and middle band, each A then B (`readRoadColors`). */
const ROAD_DRAWN = 6;
/** The ground's colors the course draws: 0x7D1 right of the road's fold and 0x7D3 left of it (`readGroundColors`). */
const GROUND_DRAWN = new Set([1, 3]);
/** The ground's colors on the row where the stripes change, 0x7D0 and 0x7D2, which the course does not draw. */
const GROUND_CHANGE_ROW = new Set([0, 2]);
/** A step of the stripes' pattern: 16 bytes (`readStripes`). */
const STRIPE_STEP_BYTES = 16;

/**
 * ENDURO RACER's account: the scenery table's items and the start's templates, placed unless left out on another
 * passage's road (`leftOut`, the objects' places among `pieces`, the scenery's items then the start's templates); the
 * jumps, each placed where a ramp's slope is laid (`slopes`); the layers' columns, the tile palettes a layer's tile
 * word names, the skies and the back layers' offsets; the road's and ground's colors, the words the course draws; the
 * fords where water is laid (`water`, positions); and the stripes' pattern's steps.
 */
export function enduroRacerAccount(
  programs: EnduroRacerPrograms,
  stages: number,
  placed: {
    readonly leftOut: ReadonlySet<number>;
    readonly slopes: readonly { readonly mound: number }[];
    readonly water: readonly (readonly number[])[];
  },
) {
  const { main, sub } = programs;
  const items = readScenery(main).length;
  const templates = readStartTemplates(main).length;
  const object = (k: number) => (placed.leftOut.has(k) ? 'off-course' : 'placed');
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
  // The road's last two words are its pen 3's, beyond the edge bands, where the ground shows (`empty`).
  const road = tally(
    stageList.flatMap(() => Array.from({ length: STAGE_COLORS }, (_, k) => k < ROAD_DRAWN)),
    (drawn) => (drawn ? 'placed' : 'empty'),
  );
  // The ground's words 4 to 7 (0x7D4–0x7D7) are the next stage's own (its words 8 bytes on), which no ground row shows.
  const ground = tally(
    stageList.flatMap(() => Array.from({ length: STAGE_COLORS }, (_, k) => k)),
    (k) => (GROUND_DRAWN.has(k) ? 'placed' : GROUND_CHANGE_ROW.has(k) ? 'unread' : 'empty'),
  );
  const fords = tally(readFords(main), (ford) =>
    placed.water.some(([from, to]) => from! < ford.to && to! > ford.from) ? 'placed' : 'unread',
  );
  const steps = readStripes(sub).length / STRIPE_STEP_BYTES;
  return readAccount([
    accountRow({
      table: 'scenery table',
      read: 'M 0xCC22',
      ...tally(
        Array.from({ length: items }, (_, k) => k),
        object,
      ),
    }),
    accountRow({
      table: "start's templates",
      read: 'M 0xCB5C',
      ...tally(
        Array.from({ length: templates }, (_, k) => items + k),
        object,
      ),
    }),
    accountRow({
      table: 'jumps',
      read: 'M 0xCE72',
      ...tally(readJumps(main).jumps.keys(), (k) => (sloped.has(k) ? 'placed' : 'unread')),
    }),
    accountRow({ table: 'front layers', read: 'M 0xD316', ...layers('front') }),
    accountRow({ table: 'back layers', read: 'M 0xD38A', ...layers('back') }),
    accountRow({ table: 'tile palettes', read: 'M 0x1C36', ...palettes }),
    accountRow({ table: 'skies', read: 'M 0xD878', records: stages, placed: stages }),
    accountRow({ table: "back layers' offsets", read: 'M 0xD05E', records: stages, placed: stages }),
    accountRow({ table: 'road colors', read: 'M 0xD8B2', ...road }),
    accountRow({ table: 'ground colors', read: 'M 0xD8A4', ...ground }),
    accountRow({ table: 'fords', read: 'M 0xD7E8', ...fords }),
    accountRow({ table: 'stripes', read: 'S 0xC36', records: steps, placed: steps }),
  ]);
}
