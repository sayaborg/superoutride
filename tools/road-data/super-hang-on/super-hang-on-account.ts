/**
 * SUPER HANG-ON's read account ([SUPER HANG-ON road data](../../../docs/super-hang-on-road-data.md#super-hang-ons-read-account)):
 * for each table its display routines read, over the four courses' sections, how many records the conversion placed.
 */
import { accountRow, readAccount, recordsRow, tally, wholeTable } from '../shared/read-account.js';
import type { SceneryPoint } from '../out-run-hardware/road-tables.js';
import {
  backgroundMap,
  backgroundNumber,
  backgroundPalettes,
  backgroundParts,
  MAP_COLUMNS,
  readBands,
} from './super-hang-on-backgrounds.js';
import { readSceneryType, stripeCopy, type Section } from './super-hang-on-road.js';
import { SHADOW_PALETTE } from './super-hang-on-constants.js';
import type { PointRun } from './super-hang-on-scenery.js';
import type { GatePart, readGateBringOuts } from './super-hang-on-sprites.js';

/** A section's road and ground colors: its block's four road pairs and its ground's pair. */
const COLOR_PAIRS = 5;

/** A course as the account counts it: its sections, their scenery points' runs, those an object laid came from and the
 * goal's scenery points. */
export interface AccountCourse {
  readonly sections: readonly Section[];
  readonly runs: readonly PointRun[];
  readonly placed: ReadonlySet<PointRun>;
  readonly goal: readonly SceneryPoint[];
}

/**
 * SUPER HANG-ON's account over `courses`, each in the order the course table lists it: the sections' scenery points,
 * the goal's, the gates' parts, the sections' skies, backgrounds' palettes and tile maps, the background numbers, the
 * road's and ground's color pairs and the stripes.
 */
export function superHangOnAccount(
  main: Uint8Array,
  courses: readonly AccountCourse[],
  gates: readonly GatePart[],
  bringOuts: ReturnType<typeof readGateBringOuts>,
) {
  const sections = courses.flatMap(({ sections }, c) => sections.map((section, order) => ({ c, order, section })));
  const goal = tally(
    courses.flatMap(({ goal }) => goal),
    (point) =>
      readSceneryType(main, point.type).items.some((item) => item.palette !== SHADOW_PALETTE) ? 'placed' : 'empty',
  );
  const shown = new Set([bringOuts.start, bringOuts.check, bringOuts.goal].flatMap((b) => b.parts));
  const parts = tally(gates.keys(), (k) => (shown.has(k) ? 'placed' : 'unread'));
  // A background's records as the sky bakes its bands: a part drawn in a band, a palette a band's tile word names.
  const bands = readBands(main);
  const cells = (band: ReturnType<typeof readBands>['front']) =>
    Array.from({ length: band.rows * band.columns }, (_, i) => [
      band.row + Math.floor(i / band.columns),
      band.column + (i % band.columns),
    ]);
  const bandCells = [...cells(bands.front), ...cells(bands.back)];
  const inBand = (row: number, column: number) =>
    [bands.front, bands.back].some(
      (b) => row >= b.row && row < b.row + b.rows && column >= b.column && column < b.column + b.columns,
    );
  const drawn = tally(
    sections.flatMap(({ c, order }) => backgroundParts(main, c, order)),
    ({ column, row, width, height }) =>
      Array.from({ length: width * height }).some((_, i) =>
        inBand(row + Math.floor(i / width), (column + (i % width)) % MAP_COLUMNS),
      )
        ? 'placed'
        : 'empty',
  );
  const palettes = tally(
    sections.flatMap(({ c, order }) => {
      const map = backgroundMap(main, c, order);
      const named = new Set(bandCells.map(([row, column]) => (map[row! * MAP_COLUMNS + column!]! >> 5) & 0x7f));
      const { loads } = backgroundPalettes(main, backgroundNumber(main, c, order));
      return loads.map((p, k) => named.has(p) && !loads.includes(p, k + 1));
    }),
    // A palette its background's list loads but none of its tiles names (another background's), or loads again, draws
    // nothing.
    (shown) => (shown ? 'placed' : 'empty'),
  );
  return readAccount([
    recordsRow({
      table: 'scenery points',
      read: 'M 0x6AF0',
      records: courses.flatMap(({ runs }) => runs),
      placed: new Set(courses.flatMap(({ placed }) => [...placed])),
      // A point object 11 never takes lies past its section's last position (M 0x676E); one taken whose items the
      // original dropped with no object free, or draws as shadow alone, shows nothing.
      rest: (run) => (!run.taken ? 'off-course' : run.dropped > 0 || run.stood > 0 ? 'empty' : 'unread'),
    }),
    accountRow({ table: "the goal's scenery points", read: 'M 0x6816', ...goal }),
    accountRow({ table: "gates' parts", read: 'M 0x6E48', ...parts }),
    wholeTable('skies', 'M 0x6900', sections.length),
    accountRow({ table: "backgrounds' palettes", read: 'M 0x1DCC', ...palettes }),
    accountRow({ table: "backgrounds' tile maps", read: 'M 0x9CFA', ...drawn }),
    wholeTable('background numbers', 'M 0x671E', sections.length),
    wholeTable('road and ground colors', 'M 0x6900', COLOR_PAIRS * sections.length),
    wholeTable('stripes', 'M 0x16EA', stripeCopy(main).phases),
  ]);
}
