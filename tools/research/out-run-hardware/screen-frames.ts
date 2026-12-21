/**
 * The grades' rule's pieces' frames on the Out Run hardware ([Original road data](../../../docs/original-road-data.md#profile-from-the-originals-screen),
 * Pieces): OUTRUN's and TURBO OUTRUN's height table run alone on the level road, its screen frame by frame, its cells and
 * its stretch.
 */
import { positionMetres, type ProgramClock } from '../../road-data/out-run-hardware/clock.js';
import { driveTable, levelWords } from '../../road-data/out-run-hardware/height-procedure.js';
import { rowsOf } from '../../road-data/out-run-hardware/hills.js';
import type { HeightTable } from '../../road-data/out-run-hardware/road-tables.js';
import { cellPositionsOf, cellsBefore, type PieceFrames } from '../../road-data/shared/screen-frames.js';
import { GAME_CAMERA } from '../../road-data/shared/screen-measure.js';
import { SCREEN_ROWS } from '../../road-data/sega-16/display.js';

/**
 * A table run alone on the level road from its point, `cellsBefore` cells after the frames' first: its frames each
 * whole position, the road's rows the procedure's (`driveTable`), its lines at `distances` (`readLineDistances`), its
 * stretch to the first cell border at or past its end.
 */
export function outrunFrames(
  tables: (n: number) => HeightTable,
  number: number,
  kmh: number,
  clock: ProgramClock,
  distances: Float64Array,
): PieceFrames {
  const metres = positionMetres(clock);
  const cellPositions = cellPositionsOf(metres);
  const cell = cellPositions * metres;
  const start = cellsBefore(cell) * cellPositions;
  const { level: base } = clock.heights;
  const { end } = driveTable(number, tables, clock, () => kmh, base);
  const a = start / cellPositions,
    b = Math.ceil((start + end) / cellPositions - 1e-9);
  const positions = Array.from({ length: b * cellPositions + 1 }, (_, p) => p);
  const { windows } = driveTable(
    number,
    tables,
    clock,
    () => kmh,
    base,
    positions.filter((p) => p >= start).map((p) => p - start),
  );
  const lines = clock.lines - 1;
  const level = rowsOf(levelWords(base), clock.heights).subarray(0, lines);
  const rows = [
    ...positions.filter((p) => p < start).map(() => level),
    ...windows.map((w) => rowsOf(w, clock.heights).subarray(0, lines)),
  ];
  const ahead = distances.map((d) => d * metres + GAME_CAMERA.behind);
  return {
    frames: {
      cameras: Float64Array.from(positions, (p) => p * metres),
      rows,
      lineDistances: rows.map(() => ahead),
      levelRows: rows.map(() => level),
      screenRows: SCREEN_ROWS,
    },
    camera: GAME_CAMERA,
    cell,
    cellPositions,
    a,
    b,
  };
}
