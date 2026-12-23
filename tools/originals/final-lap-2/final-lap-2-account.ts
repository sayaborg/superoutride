/**
 * FINAL LAP 2's read account ([FINAL LAP 2 road
 * data](../../../docs/originals/final-lap-2/road-data.md#final-lap-2s-read-account)): for each table its display
 * routines read, over the four courses, how many records the conversion placed.
 */
import { instruction, long } from '../cpu/program-words.js';
import {
  accountRow,
  readAccount,
  recordsRow,
  tally,
  wholeTable,
  type NotPlacedReason,
} from '../shared/read-account.js';
import { paletteAddress } from '../namco-system-2/display.js';
import { layerColors } from '../namco-system-2/tiles.js';
import { COURSE_IDS } from './final-lap-2-constants.js';
import type { FinalLap2 } from './final-lap-2-rom.js';
import { inData } from './final-lap-2-road.js';
import { objectLayout, underpassLayout, type Scenery } from './final-lap-2-scenery.js';

/** A course's road pictures' groups: its table's bytes, a group of 32 steps each (the slave's 0x1400, 4,096 a lap). */
const ROAD_GROUPS = 128;

/** What the conversion placed, by the records it read. */
export interface AccountCourses {
  /** The objects' records the courses' sprites came from, of either class. */
  readonly placed: ReadonlySet<Scenery>;
  /** Each course's class 3 objects (the master's 0xD778) and whether each kind's picture shows. */
  readonly scenery: readonly (readonly Scenery[])[];
  readonly shows: (kind: number) => boolean;
  /** Each course's class 5 objects, the underpass, and whether its picture is made. */
  readonly underpasses: readonly (readonly Scenery[])[];
  readonly underpassPlaced: boolean;
  /**
   * Each course's front (`finalLap2Front`): its lists' words as its sections' skies take them (`frontWords`), and its
   * sections' changes, each laid where its section begins.
   */
  readonly fronts: readonly {
    readonly words: ReturnType<typeof tally>;
    readonly changes: number;
  }[];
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

/**
 * Of `loads`, each one the first to `entries`' places (`readPaletteLoad` takes the first) placed, the rest for the
 * reason `rest` gives their destination.
 */
const loadsTaken = (
  loads: readonly number[],
  entries: readonly number[],
  rest: (address: number) => NotPlacedReason,
) => {
  const taken = new Set(entries.map((entry) => loads.indexOf(paletteAddress(entry))));
  return tally(loads.keys(), (k) => (taken.has(k) ? 'placed' : rest(loads[k]!)));
};

/** The text faces' (4 and 5) color registers, 0x420038 and 0x42003A. */
const TEXT_FACE_COLORS = [0x38, 0x3a];

/**
 * The colors the master ever sets the text faces to: each `move.w #n` to their registers, and 0 for each `clr.w`.
 */
function textFaceColors(p: FinalLap2) {
  const colors = new Set<number>();
  const w = (a: number) => (p.master[a]! << 8) | p.master[a + 1]!;
  for (let a = 0; a + 8 <= p.master.length; a += 2) {
    if (w(a) === 0x33fc && w(a + 4) === 0x0042 && TEXT_FACE_COLORS.includes(w(a + 6))) colors.add(w(a + 2));
    if (w(a) === 0x4279 && w(a + 2) === 0x0042 && TEXT_FACE_COLORS.includes(w(a + 4))) colors.add(0);
  }
  return colors;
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
  // The sprite colors no object takes are the cars' (the slave's 0x2C6C and 0x2416 color a car by its record's $14).
  const common = loadsTaken(
    paletteLoads(p, long(p.master, 0x37d4)),
    [0xf00, ...[...spriteColors].map((c) => 256 * c)],
    () => 'moving',
  );
  // A face's colors no course's face takes: the text faces', if the master ever sets them to it; else no face's.
  const text = new Set([...textFaceColors(p)].map((c) => paletteAddress(layerColors(c))));
  const courseLoads = c4.map((c) =>
    loadsTaken(
      paletteLoads(p, long(p.master, 0x37d4 + 8 * (c + set!) + 4)),
      [
        layerColors(back!),
        layerColors(front!),
        ...(courses.underpasses[c]!.length && courses.underpassPlaced ? [layerColors(bank!)] : []),
      ],
      (address) => (text.has(address) ? 'hud' : 'empty'),
    ),
  );
  const sum = (rows: readonly ReturnType<typeof tally>[]) => {
    const notPlaced: Partial<Record<NotPlacedReason, number>> = {};
    for (const row of rows)
      for (const [reason, n] of Object.entries(row.notPlaced) as [NotPlacedReason, number][])
        notPlaced[reason] = (notPlaced[reason] ?? 0) + n;
    return {
      records: rows.reduce((n, r) => n + r.records, 0),
      placed: rows.reduce((n, r) => n + r.placed, 0),
      notPlaced,
    };
  };
  const sectionChanges = courses.fronts.reduce((n, f) => n + f.changes, 0);
  // The road pictures' groups: each course's table the slave's 0x1400 reads (its table at 0x31C4), every group's steps
  // read into the course's surface.
  const [pictures] = instruction(p.slave, 0x141c, [0x41f9, 0x0000, null], 'the road pictures');
  for (const c of c4) inData(p, long(p.slave, pictures! + 4 * c) + ROAD_GROUPS - 1);
  return readAccount([
    recordsRow({
      table: 'objects (class 3)',
      read: 'M 0xD778',
      records: courses.scenery.flat(),
      placed: courses.placed,
      rest: (o) => (courses.shows(o.kind) ? 'unread' : 'empty'),
    }),
    recordsRow({
      table: 'the underpass (class 5)',
      read: 'M 0xD778',
      records: courses.underpasses.flat(),
      placed: courses.placed,
    }),
    wholeTable("face 0's first tiles", 'M 0x2EE0', c4.length),
    accountRow({
      table: "the front's lists",
      read: 'S 0x2030',
      ...sum(courses.fronts.map((f) => f.words)),
    }),
    wholeTable("the front's sections", 'M 0x64E0', sectionChanges),
    accountRow({ table: "the palette list, every set's", read: 'M 0x374A', ...common }),
    accountRow({ table: "the palette lists, the race's", read: 'M 0x374A', ...sum(courseLoads) }),
    wholeTable("the road's pictures", 'S 0x1400', c4.length * ROAD_GROUPS),
  ]);
}
