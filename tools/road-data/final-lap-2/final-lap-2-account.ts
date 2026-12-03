/**
 * FINAL LAP 2's read account ([FINAL LAP 2 road data](../../../docs/final-lap-2-road-data.md#final-lap-2s-read-account)): for
 * each table its display routines read, over the four courses, how many records the conversion placed.
 */
import { instruction, word } from '../cpu/program-words.js';
import { accountRow, readAccount, tally, unreadTable } from '../shared/read-account.js';
import { paletteAddress } from '../namco-system-2/display.js';
import { layerColors } from '../namco-system-2/tiles.js';
import { frontLists } from './final-lap-2-backgrounds.js';
import { COURSE_IDS } from './final-lap-2-constants.js';
import type { FinalLap2 } from './final-lap-2-rom.js';
import { inData, long } from './final-lap-2-road.js';
import { objectLayout, underpassLayout, type Scenery } from './final-lap-2-scenery.js';

/** A course's road pictures' groups: its table's bytes, a group of 32 steps each (the slave's 0x1400, 4,096 a lap). */
const ROAD_GROUPS = 128;

/** What the conversion placed, by the records it read. */
export interface AccountCourses {
  /** Each course's class 3 objects (the master's 0xD778) and whether each kind's picture shows (it is placed). */
  readonly scenery: readonly (readonly Scenery[])[];
  readonly shows: (kind: number) => boolean;
  /** Each course's class 5 objects, the underpass, all placed where its picture is made. */
  readonly underpasses: readonly (readonly Scenery[])[];
  readonly underpassPlaced: boolean;
}

/**
 * The palette loads in the master's list at `list` (its 0x374A: a data address and a destination each, 0 ending it),
 * each its destination, in the list's order.
 */
function paletteLoads(p: FinalLap2, list: number): number[] {
  const loads: number[] = [];
  for (let at = list; long(p.master, at) !== 0; at += 8) loads.push(long(p.master, at + 4));
  return loads;
}

/** Of `loads`, each one the first to `entries`' places (`readPaletteLoad` takes the first) placed, the rest unread. */
const loadsTaken = (loads: readonly number[], entries: readonly number[]) => {
  const taken = new Set(entries.map((entry) => loads.indexOf(paletteAddress(entry))));
  return tally(loads.keys(), (k) => (taken.has(k) ? 'placed' : 'unread'));
};

/**
 * The front band's sections along course c's lap, as the master's 0x64E0 changes them: from its table at 0x157D2, a
 * word each, the position over 4 where the next section begins, 0 ending it.
 */
function sectionChanges(p: FinalLap2, c: number): number {
  const [high, low] = instruction(
    p.master,
    0x64e0,
    [0x2239, 0x0040, 0x9014, 0xe489, 0x49f9, null, null, 0x3039, 0x0040, 0xd000, 0xe548, 0x2874, 0x0000],
    "the front's sections",
  );
  instruction(p.master, 0x64fa, [0x3039, 0x0040, 0x9060, 0xd040, 0x3034, 0x0000, 0x6712], "a section's change");
  let n = 0;
  for (let at = long(p.master, ((high! << 16) | low!) + 4 * c); word(p.master, at) !== 0; at += 2) n++;
  return n;
}

/**
 * FINAL LAP 2's account over its four courses: the objects (class 3) and the underpass (class 5), the back layer's
 * first tiles, the front band's lists and its sections' changes, the race's palette lists, and the road's pictures.
 */
export function finalLap2Account(p: FinalLap2, courses: AccountCourses) {
  const c4 = COURSE_IDS.map((_, c) => c);
  // The palette lists the race's set loads (the master's 0x52A8: set course + 4): the first, every set's, and the
  // course's.
  const [set] = instruction(
    p.master,
    0x52a8,
    [0x3039, 0x0040, 0xd000, 0x0240, 0x0003, 0x0640, null, 0x6100, 0xe492],
    "the race's palette set",
  );
  instruction(p.master, 0x3750, [0x4bf9, 0x0000, 0x37d4], "the palette sets' lists");
  const [back] = instruction(p.master, 0x2e80, [0x33fc, null, 0x0042, 0x0030], "face 0's colors");
  const [front] = instruction(p.master, 0x2e90, [0x33fc, null, 0x0042, 0x0032], "face 1's colors");
  const [bank] = instruction(p.master, 0x2ea0, [0x33fc, null, 0x0042, 0x0034], "face 2's colors");
  // The sprite colors the placed objects' pictures take, and the road's entries.
  const layouts = [...new Set(courses.scenery.flat().flatMap((o) => (courses.shows(o.kind) ? [o.kind] : [])))].map(
    (kind) => objectLayout(p, kind),
  );
  if (courses.underpassPlaced) layouts.push(underpassLayout(p));
  const spriteColors = new Set(
    layouts.flatMap((layout) =>
      layout.tiles.flatMap((row, r) =>
        row.flatMap((tile, k) => (tile ? [layout.colors?.[r]![k] ?? layout.color] : [])),
      ),
    ),
  );
  const common = loadsTaken(paletteLoads(p, long(p.master, 0x37d4)), [0xf00, ...[...spriteColors].map((c) => 256 * c)]);
  const courseLoads = c4.map((c) =>
    loadsTaken(paletteLoads(p, long(p.master, 0x37d4 + 8 * (c + set!) + 4)), [
      layerColors(back!),
      layerColors(front!),
      ...(courses.underpasses[c]!.length && courses.underpassPlaced ? [layerColors(bank!)] : []),
    ]),
  );
  const sum = (rows: readonly ReturnType<typeof tally>[]) => ({
    records: rows.reduce((n, r) => n + r.records, 0),
    placed: rows.reduce((n, r) => n + r.placed, 0),
    notPlaced: { unread: rows.reduce((n, r) => n + (r.notPlaced.unread ?? 0), 0) },
  });
  const fronts = c4.map((c) => frontLists(p, c));
  const frontWords = fronts.reduce((n, f) => n + f.words, 0);
  const frontTaken = fronts.reduce((n, f) => n + f.taken, 0);
  // The road pictures' groups: each course's table the slave's 0x1400 reads (its table at 0x31C4), every group's steps
  // read into the course's surface.
  const [pictures] = instruction(p.slave, 0x141c, [0x41f9, 0x0000, null], 'the road pictures');
  for (const c of c4) inData(p, long(p.slave, pictures! + 4 * c) + ROAD_GROUPS - 1);
  const groups = c4.length * ROAD_GROUPS;
  return readAccount([
    accountRow({
      table: 'objects (class 3)',
      read: 'M 0xD778',
      ...tally(courses.scenery.flat(), (o) => (courses.shows(o.kind) ? 'placed' : 'empty')),
    }),
    accountRow({
      table: 'the underpass (class 5)',
      read: 'M 0xD778',
      ...tally(courses.underpasses.flat(), () => (courses.underpassPlaced ? 'placed' : 'unread')),
    }),
    accountRow({ table: "face 0's first tiles", read: 'M 0x2EE0', records: c4.length, placed: c4.length }),
    accountRow({
      table: "the front's lists",
      read: 'S 0x2030',
      records: frontWords,
      placed: frontTaken,
      notPlaced: { unread: frontWords - frontTaken },
    }),
    unreadTable(
      "the front's sections",
      'M 0x64E0',
      c4.reduce((n, c) => n + sectionChanges(p, c), 0),
    ),
    accountRow({ table: "the palette list, every set's", read: 'M 0x374A', ...common }),
    accountRow({ table: "the palette lists, the race's", read: 'M 0x374A', ...sum(courseLoads) }),
    accountRow({ table: "the road's pictures", read: 'S 0x1400', records: groups, placed: groups }),
  ]);
}
