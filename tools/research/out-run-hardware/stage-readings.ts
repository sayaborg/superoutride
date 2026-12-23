/**
 * What the research tools read of a stage beside the conversion ([Hills](../../../docs/original-road-data.md#hills)): how
 * far its path runs ahead of its curves, and the road's rows and top along it.
 */
import { driveTable, levelWords } from '../../road-data/out-run-hardware/height-procedure.js';
import { rowsOf, tableOf, tableRuns } from '../../road-data/out-run-hardware/hills.js';
import type { ProgramClock } from '../../road-data/out-run-hardware/clock.js';
import type { CurvePoint, HeightTable, Path, WidthHeightPoint } from '../../road-data/out-run-hardware/road-tables.js';

/**
 * The positions by which a stage's path runs ahead of its curves: of shifts within `reach`, the one under which the
 * path's heading rate (each step's turn) best matches the rate the curves give, ±1/R a position on a curve (left
 * positive), 0 on a straight, over the positions both cover; null where none matches best (two alike: a stage of no
 * curve, or one too short to compare). 0 for every stage but 0x38, whose path runs 48 ahead.
 */
export function pathOffset(curves: readonly CurvePoint[], path: Path, length: number, reach = 120): number | null {
  const rate = new Float64Array(length);
  curves.forEach((c, i) => {
    const end = Math.min(curves[i + 1]?.position ?? length, length);
    for (let p = c.position; p < end; p++) rate[p] = c.kind === 1 ? 0 : (c.kind === 3 ? 1 : -1) / c.radius;
  });
  const turn = (i: number) => {
    const a = Math.atan2(path.y[i]!, path.x[i]!),
      b = Math.atan2(path.y[i + 1]!, path.x[i + 1]!);
    return Math.atan2(Math.sin(b - a), Math.cos(b - a));
  };
  let best: number | null = null,
    least = Infinity;
  for (let ahead = -reach; ahead <= reach; ahead++) {
    let squares = 0;
    for (let p = reach; p < length - reach; p++) squares += (rate[p]! - turn(p - ahead)) ** 2;
    if (squares < least) [best, least] = [ahead, squares];
    else if (squares === least) best = null;
  }
  return best;
}

/**
 * The road's rows along a stage at each of `positions` (ascending): its tables run by `tableRuns`, each window the
 * procedure's (`driveTable`), the base a kind 4 table leaves kept; before the first, the level road.
 */
export function rowsAlong(
  points: readonly WidthHeightPoint[],
  tables: ReadonlyMap<number, HeightTable>,
  positions: readonly number[],
  kmh: (position: number) => number,
  clock: ProgramClock,
): Float64Array[] {
  const read = tableOf(tables);
  const runs = tableRuns(points, tables, kmh, clock);
  const { level: levelBase } = clock.heights;
  let base = levelBase,
    next = 0;
  const out: Float64Array[] = [];
  const level = (b: number) => rowsOf(levelWords(b), clock.heights);
  while (next < positions.length && (!runs.length || positions[next]! < runs[0]!.start)) {
    out.push(level(base));
    next++;
  }
  runs.forEach((run, k) => {
    const until = runs[k + 1]?.start ?? Infinity;
    const asked: number[] = [];
    while (next + asked.length < positions.length && positions[next + asked.length]! < until)
      asked.push(positions[next + asked.length]! - run.start);
    const driven = driveTable(run.number, read, clock, (x) => kmh(run.start + x), base, asked);
    driven.windows.forEach((w) => out.push(rowsOf(w, clock.heights)));
    next += asked.length;
    base = driven.base;
  });
  return out;
}

/** The road's top along a stage at each of `positions` (ascending): the least of its rows (`rowsAlong`). */
export function hillsAlong(
  points: readonly WidthHeightPoint[],
  tables: ReadonlyMap<number, HeightTable>,
  positions: readonly number[],
  kmh: (position: number) => number,
  clock: ProgramClock,
): Float64Array {
  return Float64Array.from(rowsAlong(points, tables, positions, kmh, clock), (rows) => Math.min(...rows));
}
