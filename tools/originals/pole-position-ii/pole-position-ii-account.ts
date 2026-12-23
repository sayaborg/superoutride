/**
 * POLE POSITION II's read account ([POLE POSITION II road
 * data](../../../docs/originals/pole-position-ii/road-data.md#pole-position-iis-read-account)): for each table its
 * display routines read, over the four courses, how many records the conversion placed.
 */
import { accountRow, readAccount, recordsRow, tally, wholeTable } from '../shared/read-account.js';
import { PANORAMA_COLUMNS, type PanoramaShape } from './pole-position-ii-backgrounds.js';
import type { readStartLine } from './pole-position-ii-road.js';
import type { ObjectPlace, SceneryPlace } from './pole-position-ii-scenery.js';

/** What the conversion read of the four courses, and which records its sprites came from. */
export interface AccountCourses {
  /** The boards (0x5A7E's records). */
  readonly boards: readonly SceneryPlace[];
  /** The special objects (0x5C08's records). */
  readonly specials: readonly ObjectPlace[];
  /** The records of either the courses' sprites came from. */
  readonly placed: ReadonlySet<SceneryPlace | ObjectPlace>;
  /** Each course's road palettes (0x5BE0's records), every one a band's colors in its cross section. */
  readonly roadPalettes: readonly (readonly number[])[];
  readonly startLine: ReturnType<typeof readStartLine>;
  /** The shapes over the panorama. */
  readonly shapes: readonly PanoramaShape[];
}

/**
 * POLE POSITION II's account over its four courses: the boards and the special objects, the panorama's columns and its
 * shapes, the road palettes and the start line's palettes.
 */
export function polePositionIIAccount(courses: AccountCourses) {
  const { startLine, placed } = courses;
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
  return readAccount([
    recordsRow({
      table: 'boards',
      read: 'S 0x0854',
      records: courses.boards,
      placed,
    }),
    recordsRow({
      table: 'special objects',
      read: 'S 0x0800',
      records: courses.specials,
      placed,
    }),
    wholeTable("the panorama's columns", 'S 0x023A', courses.roadPalettes.length * PANORAMA_COLUMNS),
    accountRow({
      table: "the panorama's shapes",
      read: 'S 0x02EE',
      ...tally(courses.shapes, (shape) => (shape.shows ? 'placed' : 'empty')),
    }),
    wholeTable('road palettes', 'S 0x0398', courses.roadPalettes.flat().length),
    accountRow({
      table: "the start line's palettes",
      read: 'S 0x03A6',
      ...tally(startPalettes, (taken) => (taken ? 'placed' : 'unread')),
    }),
  ]);
}
