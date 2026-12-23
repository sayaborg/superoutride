/**
 * The grades' rule ([Original road data](../../../docs/original-road-data.md#profile-from-the-originals-screen)): a 3D
 * road's factor, and the pieces of a screen read back, read once from `screen-pieces.json`, which K's researcher
 * solved: each piece its grades on its cells' borders over its stretch, the grade 0 at both ends (a lap's its own at its
 * start, and the same at its end) and within its original's grade limit (`VERTICAL_RULES`) with the climbs it lies on, read as the changes of grade over
 * its cells.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { CAMERA_DEFINITION } from '../../../src/view/camera-definition.js';
import { inputError, requireInput } from '../../authoring/authoring-error.js';
import { contractUnmet } from './conversion-errors.js';
import { VERTICAL_RULES } from './shared-constants.js';
import type { Change, Profile } from './road-profile.js';

/**
 * A piece: its stretch, metres, its grade at its start and end (a lap's; 0 otherwise), and the changes of grade over it,
 * stations from the stretch's start: each cell's, its grade linear along it. Where it lies on a long climb (OUTRUN's
 * kind 4), the climb's grade at each of its borders, at each place it runs (`beneath`).
 */
export interface Piece {
  readonly stretch: number;
  readonly grade: number;
  readonly changes: readonly Change[];
  readonly beneath?: readonly (readonly number[])[];
}

/** Whether a piece was solved on the climb `climb` beneath it, its grade at each of its borders: none, level. */
export function solvedOn(piece: Piece, climb: readonly number[]): boolean {
  const same = (place: readonly number[]) => place.every((g, i) => Math.abs(g - climb[i]!) <= SAME_IN_FILE);
  return piece.beneath ? piece.beneath.some(same) : climb.every((g) => Math.abs(g) <= SAME_IN_FILE);
}

/**
 * This game's camera's values the pieces are solved for ([Rules of the
 * originals](../../../docs/original-road-data.md#rules-of-the-originals), the canon's inputs): its focal length, horizon
 * row and height. The pieces' file records those it was solved for.
 */
export const piecesCamera = () => ({
  focalLength: CAMERA_DEFINITION.focalLength,
  horizonRow: CAMERA_DEFINITION.horizonRow,
  height: CAMERA_DEFINITION.height,
});

/** The SHA-256 of what a piece is solved from, as the pieces' file records it. */
export const piecesDigest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/**
 * An original's pieces, each by its name (a height table's `table <n>`, held at a speed `table <n> at <kmh> km/h`;
 * ENDURO RACER's `cycle` and `hill <k>`; FINAL LAP 2's its course's), with what it was solved from (`inputs`) and, where its stretch is whole
 * cycles, how many.
 */
export interface OriginalPieces {
  piece(name: string): (Piece & { readonly inputs: string; readonly cycles?: number }) | undefined;
}

/** `x` rounded to `places` decimals, half to even on the exact value. */
export function round(x: number, places: number): number {
  const exact = Math.abs(x).toFixed(100);
  const point = exact.indexOf('.');
  const kept = exact.slice(0, point + 1 + places),
    rest = exact.slice(point + 1 + places);
  const digits = BigInt(kept.replace('.', ''));
  const half = rest[0]! > '5' || (rest[0] === '5' && /[1-9]/.test(rest.slice(1)));
  const tie = rest[0] === '5' && !/[1-9]/.test(rest.slice(1));
  const up = half || (tie && digits % 2n === 1n);
  const n = digits + (up ? 1n : 0n);
  const text = n.toString().padStart(places + 1, '0');
  const value = Number(`${text.slice(0, text.length - places)}.${text.slice(text.length - places)}`);
  return x < 0 ? -value : value;
}

/** The file's places: stations to the micrometre, grades to 1e-9. */
export const STATION_PLACES = 6;
export const GRADE_PLACES = 9;
/** Grades nearer than this are one: the file writes grades to 1e-9. */
const SAME_IN_FILE = 1e-8;
/** A stretch written to the micrometre lies within this of its cells. */
const STATION_SLACK = 1e-6;

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/**
 * A piece's grades on its cells' borders at `path`, admitted: `cell` metres apart over its `stretch`; with each climb
 * `beneath` it (none: level) within
 * `limit`; 0 at its start and, within `SAME_IN_FILE`, at its end, but on a lap (`closed`), whose start's is free
 * and its end's its start's. Its changes: each run of cells whose grade changes alike (within `SAME_IN_FILE`), linear
 * along it, its stations as the file writes them.
 */
function admitPiece(
  value: unknown,
  path: string,
  stretch: number,
  cell: number,
  closed: boolean,
  limit: number,
  beneath: readonly (readonly number[])[] = [[]],
): Change[] {
  requireInput(Array.isArray(value) && value.every(isNumber), path, "A piece's grades are numbers");
  const grades = value as number[];
  if (stretch === 0) {
    requireInput(grades.length === 0, path, 'A level piece has no grades');
    return [];
  }
  requireInput(grades.length >= 2, path, 'A piece has a grade at each end');
  grades.forEach((g, i) =>
    beneath.forEach((climb) =>
      requireInput(
        Math.abs(g + (climb[i] ?? 0)) <= limit + SAME_IN_FILE,
        `${path}/${i}`,
        `A piece's grade with the climb beneath it passes ±${limit}`,
      ),
    ),
  );
  const [first, last] = [grades[0]!, grades.at(-1)!];
  requireInput(closed || first === 0, path, "A piece's grade starts at 0 but on a lap");
  requireInput(
    Math.abs(last - (closed ? first : 0)) <= SAME_IN_FILE,
    path,
    "A piece's grade ends at 0, a lap's as it starts (within `SAME_IN_FILE`)",
  );
  requireInput(
    Math.abs((grades.length - 1) * cell - stretch) <= STATION_SLACK,
    path,
    "A piece's stretch is its cells'",
  );
  const changes: Change[] = [];
  for (let j = 0, k: number; j + 1 < grades.length; j = k) {
    const change = grades[j + 1]! - grades[j]!;
    for (k = j + 1; k + 1 < grades.length && Math.abs(grades[k + 1]! - grades[k]! - change) <= SAME_IN_FILE; k++);
    if (change !== 0)
      changes.push(
        Object.freeze({
          from: round(j * cell, STATION_PLACES),
          to: round(k * cell, STATION_PLACES),
          change: round(grades[k]! - grades[j]!, GRADE_PLACES),
        }),
      );
  }
  return changes;
}

/** The climbs beneath a piece at `path`: none, or one or more, each a grade at each of its `borders`. */
function admitBeneath(value: unknown, path: string, borders: number) {
  if (value === undefined) return undefined;
  requireInput(
    Array.isArray(value) &&
      value.length > 0 &&
      value.every((c) => Array.isArray(c) && c.length === borders && c.every(isNumber)),
    path,
    "A piece's climbs beneath it are each a grade at each of its borders",
  );
  return Object.freeze((value as number[][]).map((c) => Object.freeze([...c])));
}

/** A stretch at `path`: metres, positive. */
function admitStretch(value: unknown, path: string): number {
  requireInput(isNumber(value) && value > 0, path, 'A stretch is a positive length');
  return value;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

let read: ReadonlyMap<string, OriginalPieces> | undefined;

/**
 * Original `original`'s pieces from the pieces' file, which is admitted once: its shape, the camera it was solved for,
 * one entry an original and one piece a name, and each piece's changes by `admitPiece`.
 */
export function screenPieces(original: string): OriginalPieces {
  read ??= readPieces();
  const pieces = read.get(original);
  if (!pieces) throw inputError(PIECES_FILE, `The pieces' file holds no pieces of ${original}`);
  return pieces;
}

const PIECES_FILE = '/tools/originals/shared/screen-pieces.json';

function readPieces(): ReadonlyMap<string, OriginalPieces> {
  const file = PIECES_FILE;
  const document: unknown = JSON.parse(readFileSync(new URL('./screen-pieces.json', import.meta.url), 'utf8'));
  requireInput(isRecord(document) && Array.isArray(document.originals), file, 'Its shape');
  // The pieces hold for the camera they were solved for alone.
  const camera = JSON.stringify(piecesCamera());
  requireInput(
    JSON.stringify(document.camera) === camera,
    `${file}/camera`,
    `The pieces were solved for the camera ${JSON.stringify(document.camera)}, not this game's ${camera}: solve them again (screen-pieces)`,
  );
  const originals = new Map<string, OriginalPieces>();
  document.originals.forEach((o: unknown, k) => {
    const at = `${file}/originals/${k}`;
    requireInput(isRecord(o) && typeof o.original === 'string' && Array.isArray(o.pieces), at, 'Its shape');
    requireInput(!originals.has(o.original), `${at}/original`, 'One entry an original');
    requireInput(Object.hasOwn(VERTICAL_RULES, o.original), `${at}/original`, 'An original with a vertical rule');
    const { limit } = VERTICAL_RULES[o.original as keyof typeof VERTICAL_RULES];
    requireInput(isNumber(o.positionMetres) && o.positionMetres > 0, `${at}/positionMetres`, 'Metres a position');
    requireInput(
      Number.isInteger(o.cellPositions) && (o.cellPositions as number) > 0,
      `${at}/cellPositions`,
      'Whole positions a cell',
    );
    const cell = (o.cellPositions as number) * o.positionMetres;
    const named = new Map<string, Piece & { readonly inputs: string; readonly cycles?: number }>();
    o.pieces.forEach((p: unknown, i) => {
      const path = `${at}/pieces/${i}`;
      requireInput(isRecord(p) && typeof p.piece === 'string', path, 'A piece is named');
      requireInput(!named.has(p.piece), `${path}/piece`, 'One piece a name');
      requireInput(typeof p.inputs === 'string', `${path}/inputs`, 'A piece records what it was solved from');
      requireInput(
        p.cycles === undefined || (Number.isInteger(p.cycles) && (p.cycles as number) > 0),
        `${path}/cycles`,
        'Whole cycles',
      );
      // A piece whose screen shows no hill is level: no stretch, no changes.
      const stretch = p.stretch === null ? 0 : admitStretch(p.stretch, `${path}/stretch`);
      requireInput(p.closed === undefined || p.closed === true, `${path}/closed`, 'A lap is marked true');
      const beneath = admitBeneath(p.beneath, `${path}/beneath`, Array.isArray(p.grades) ? p.grades.length : 0);
      const changes = admitPiece(p.grades, `${path}/grades`, stretch, cell, p.closed === true, limit, beneath);
      // Its grade at its start: 0 but on a lap (`admitPiece`).
      const grade = (p.grades as number[])[0] ?? 0;
      named.set(
        p.piece,
        Object.freeze({
          stretch,
          grade,
          changes: Object.freeze(changes),
          inputs: p.inputs,
          ...(beneath ? { beneath } : {}),
          ...(p.cycles === undefined ? {} : { cycles: p.cycles as number }),
        }),
      );
    });
    originals.set(o.original, Object.freeze({ piece: (name: string) => named.get(name) }));
  });
  return originals;
}

/**
 * A 3D road's factor by the grades' rule (K, 2026-12-06): its original's lens ratio, its focal length over this game's
 * in screen heights (`focalRows` of the original's `screenRows`).
 */
export function lensRatio(focalRows: number, screenRows: number): number {
  return focalRows / screenRows / (CAMERA_DEFINITION.focalLength / (2 * CAMERA_DEFINITION.horizonRow));
}

/**
 * A profile's steepest grade: its grade is linear within a bend and constant between, so it is at a bend's end or
 * either side of a kink.
 */
export function steepestGrade(profile: Profile): number {
  const at = [
    ...profile.bends.flatMap((b) => [b.from, b.to]),
    ...profile.kinks.flatMap((k) => [k.at - 1e-9, k.at + 1e-9]),
  ];
  return Math.max(0, ...at.map((s) => Math.abs(profile.grade(s))));
}

/** Where a piece's stretch lies on a road, stations. */
export interface Stretch {
  readonly from: number;
  readonly to: number;
}

/**
 * `piece`'s changes, its stretch from station `start`, cut where the road `[0, end]` ends, their curvatures kept. The
 * road begins level, so a change before its start cannot be placed.
 */
export function placedChanges(piece: Piece, start: number, end: number): Change[] {
  if (piece.changes.some((c) => c.from + start < 0))
    throw contractUnmet(`A piece's grade changes before the road's start, its stretch from ${start} m`);
  return piece.changes.flatMap((c) => {
    const [from, to] = [c.from + start, Math.min(end, c.to + start)];
    return to > from ? [{ from, to, change: (c.change * (to - from)) / (c.to - c.from) }] : [];
  });
}

/** How many of `stretches` begin within one before them, and the metres they overlap. */
export function overlaps(stretches: readonly Stretch[]): { count: number; metres: number } {
  let count = 0,
    metres = 0,
    reach = -Infinity;
  for (const s of [...stretches].sort((a, b) => a.from - b.from)) {
    if (s.from < reach) {
      count++;
      metres += Math.min(reach, s.to) - s.from;
    }
    reach = Math.max(reach, s.to);
  }
  return { count, metres };
}
