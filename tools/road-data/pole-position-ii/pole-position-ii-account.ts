/**
 * POLE POSITION II's read account ([POLE POSITION II road data](../../../docs/pole-position-ii-road-data.md#pole-position-iis-read-account)):
 * for each table its display routines read, over the four courses, how many records the conversion placed.
 */
import { accountRow, readAccount, tally } from '../shared/read-account.js';
import { PANORAMA_COLUMNS, panoramaShapes } from './pole-position-ii-backgrounds.js';
import type { PolePositionII } from './pole-position-ii-rom.js';
import { readStartLine } from './pole-position-ii-road.js';
import type { ObjectPlace, SceneryPlace } from './pole-position-ii-scenery.js';

/** What the conversion placed, by the records it read: each course's boards, objects and road palettes. */
export interface AccountCourses {
  /** Each course's boards (0x5A7E's records) and whether each is placed. */
  readonly boards: readonly (readonly SceneryPlace[])[];
  readonly boardPlaced: (place: SceneryPlace) => boolean;
  /** Each course's special objects (0x5C08's records) and whether each is placed. */
  readonly specials: readonly (readonly ObjectPlace[])[];
  readonly objectPlaced: (place: ObjectPlace) => boolean;
  /** Each course's road palettes (0x5BE0's records), every one a band's colors in its cross section. */
  readonly roadPalettes: readonly (readonly number[])[];
}

/**
 * POLE POSITION II's account over its four courses: the boards and the special objects, the panorama's columns and its
 * shapes, the road palettes and the start line's palettes.
 */
export function polePositionIIAccount(p: PolePositionII, courses: AccountCourses) {
  const startLine = readStartLine(p);
  // The start line's palettes the courses' rows take, by turns a row as the conversion lays them.
  const rows = startLine.width / startLine.row;
  const startPalettes = startLine.palettes.flatMap((two) =>
    two.map((_, k) =>
      Array.from(
        { length: rows },
        (_, r) => Math.floor((startLine.from + r * startLine.row) / startLine.row) % two.length,
      ).includes(k),
    ),
  );
  const columns = courses.roadPalettes.length * PANORAMA_COLUMNS;
  const roadPalettes = courses.roadPalettes.flat().length;
  return readAccount([
    accountRow({
      table: 'boards',
      read: 'S 0x0854',
      ...tally(courses.boards.flat(), (b) => (courses.boardPlaced(b) ? 'placed' : 'unread')),
    }),
    accountRow({
      table: 'special objects',
      read: 'S 0x0800',
      ...tally(courses.specials.flat(), (o) => (courses.objectPlaced(o) ? 'placed' : 'unread')),
    }),
    accountRow({ table: "the panorama's columns", read: 'S 0x023A', records: columns, placed: columns }),
    accountRow({
      table: "the panorama's shapes",
      read: 'S 0x02EE',
      ...tally(panoramaShapes(p), (shown) => (shown ? 'placed' : 'empty')),
    }),
    accountRow({ table: 'road palettes', read: 'S 0x0398', records: roadPalettes, placed: roadPalettes }),
    accountRow({
      table: "the start line's palettes",
      read: 'S 0x03A6',
      ...tally(startPalettes, (taken) => (taken ? 'placed' : 'unread')),
    }),
  ]);
}
