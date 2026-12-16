/**
 * FINAL LAP 2's own constants and fixed rules, each with its reason
 * ([FINAL LAP 2 road data](../../../docs/final-lap-2-road-data.md#final-lap-2s-constants)).
 */

/** The conversion's course ids, by the programs' course numbers. */
export const COURSE_IDS = ['final-lap-2-japan', 'final-lap-2-monaco', 'final-lap-2-italy', 'final-lap-2-usa'];
/**
 * Each course's rings, by the programs' course numbers: a lap of each turns once round each ring, JAPAN's two, a figure
 * eight's, the rest's one (K, 2026-12-16). Its table cannot tell a figure eight.
 */
export const RINGS: readonly (1 | 2)[] = [2, 1, 1, 1];
/**
 * The courses held back, by the programs' course numbers (Stage OL-6, for now): JAPAN, whose lap by its rings lays its
 * first Section with more Strips than a Section admits. K decides how it is raised.
 */
export const HELD_BACK: ReadonlySet<number> = new Set([0]);
/** USA's course number: its road picture's first row sets the scale across (K, 2026-12-08). */
export const USA = 3;
/**
 * The back layer's tile rows as the master's 0x2E1E lays face 0: its picture's 18 rows from row 60 (60 to 63, then 0 to
 * 13), above the horizon, then the ground's 14 (14 to 27), one tile each, below it (K, 2026-11-04).
 */
export const BACK_ROWS = Object.freeze({ first: 60, picture: 18, ground: 14 });
/**
 * The back layer's picture, 512 pixels across, three times a turn (1536 pixels): the whole number of times nearest the
 * original's own turn of it (3.48 on USA), least scaled; its clouds face nothing (K, 2026-11-04).
 */
export const BACK_REPEATS = 3;
/** The front band's tile rows, face 1's 8 to 15, as the slave's 0x2030 writes a column of them. */
export const FRONT_ROWS = Object.freeze({ first: 8, count: 8 });
