/**
 * TOP SPEED's heights ([TOP SPEED road data](../../../docs/originals/top-speed/road-data.md#its-heights)): the height
 * its sub program gives a car, its records' grades added each record and risen through each record a step at a time,
 * found by the instructions that read it, laid as it adds them, and its height unit's length and its eye's focal
 * length.
 */
import { instruction } from '../cpu/program-words.js';
import type { Kink } from '../shared/road-profile.js';
import { RECORD_UNITS } from '../taito/course-records.js';
import { POSITION_METRES } from './top-speed-road.js';

/** The road positions a step, at which the sub program's height rises (S 0x594E to 0x5954: the position's bits 8 to 12). */
export const STEP_POSITIONS = 0x100;
export const STEP_METRES = STEP_POSITIONS * POSITION_METRES;
/**
 * A height unit, metres: the main program's pitch (M 0x75C8) read back through its eye, whose focal length is 266
 * pixels, as the study found it (K, 2026-11-05: up is across).
 */
export const HEIGHT_METRES = 2.884e-3;

/**
 * The height units a step a unit of grade: the sub program's height is its record's base, the grades before it each a
 * record's worth, and its grade × 8 a step of the record (S 0x5942 to 0x595E: `asl.w #3`, the step, `muls.w`).
 */
function unitsAGrade(sub: Uint8Array) {
  instruction(sub, 0x5942, [0x302b, 0x0026, 0x1030, 0x0001, 0x4880, 0xe740], "a record's grade by 8 (asl.w #3)");
  instruction(sub, 0x594e, [0x222b, 0x0000, 0xe041, 0x0241, 0x001f, 0xc1c1], "a record's step (asr.w #8, andi.w)");
  return 8;
}

/** Its eye's focal length, rows of its 240 (the study's), with which its pitch is read back (`HEIGHT_METRES`). */
export const FOCAL_ROWS = 266;

/** A unit of a record's grade as a grade: its height units a step over a step. */
const gradeUnit = (sub: Uint8Array) => (unitsAGrade(sub) * HEIGHT_METRES) / STEP_METRES;

/**
 * A road's heights as the sub program adds them (K, 2026-12-02): each record's grade (`grades`, their byte 1, signed,
 * the road level before the first) held straight over its record, as each step of it rises alike, so that its grade
 * changes where a record starts (`start(k)`, the k-th's station), a kink of no length.
 */
export function recordKinks(sub: Uint8Array, grades: readonly number[], start: (k: number) => number): Kink[] {
  const unit = gradeUnit(sub);
  return grades.flatMap((g, k) => {
    const change = (g - (grades[k - 1] ?? 0)) * unit;
    return change === 0 ? [] : [{ at: start(k), change }];
  });
}

/**
 * The grades of a road whose records' grades are `grades` (their byte 1, signed), a grade a step through the steps of
 * every record: each step's rise its record's grade's, as the program sums them.
 */
export function stepGrades(sub: Uint8Array, grades: readonly number[]): number[] {
  const unit = gradeUnit(sub);
  const steps = RECORD_UNITS / STEP_POSITIONS;
  return grades.flatMap((g) => Array.from({ length: steps }, () => g * unit));
}
