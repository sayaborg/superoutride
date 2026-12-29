/**
 * The road ROMs' lines of JALECO's driving board ([CISCO HEAT road
 * data](../../../docs/originals/cisco-heat/road-data.md#its-road-across)): a line across, its pens' runs, and their
 * paints as a road picture across.
 */
import { romDiffers } from '../shared/conversion-errors.js';
import { groundMaterial } from '../shared/ground-material.js';
import type { Material } from '../shared/road-surface.js';
import { LANE_METRES } from '../shared/shared-constants.js';
import { lanesOverTwoRoads, paintAt, type Paint, type RoadPicture } from '../shared/two-roads.js';
import { CLEAR_PEN } from './ms1-tiles.js';

/** A road ROM line: 1,024 pixels at 4 bits, the left pixel of a byte its high nibble, its centre at pixel edge 512. */
export const LINE_PIXELS = 1024;
const LINE_BYTES = LINE_PIXELS / 2;
const CENTRE = LINE_PIXELS / 2;
/** The road ROMs' lines. */
export const LINES = 2048;

/** A run of one pen across a line: units right of the line's centre, a pixel a unit at its nearest row. */
export interface PenRun {
  readonly from: number;
  readonly to: number;
  /** Its pen, or null where it is clear (pen 15). */
  readonly pen: number | null;
}

/** Road ROM line `line` across: its pens' runs, left to right. */
export function lineRuns(rom: Uint8Array, line: number): PenRun[] {
  const pen = (x: number) => {
    const byte = rom[line * LINE_BYTES + (x >> 1)];
    if (byte === undefined) throw romDiffers(`The road ROMs hold no line ${line}`);
    return x & 1 ? byte & 15 : byte >> 4;
  };
  const runs: PenRun[] = [];
  for (let x = 0; x < LINE_PIXELS; x++) {
    const p = pen(x);
    const last = runs.at(-1);
    const value = p === CLEAR_PEN ? null : p;
    if (last && last.pen === value) runs[runs.length - 1] = { ...last, to: x + 1 - CENTRE };
    else runs.push({ from: x - CENTRE, to: x + 1 - CENTRE, pen: value });
  }
  return runs;
}

export type RunPaint = Paint | 'clear';

/** A run of a row's picture with its paint. */
export interface PaintedRun extends PenRun {
  readonly paint: RunPaint;
}

/** The pen of the run at a line's centre. */
const centreSurface = (runs: readonly PenRun[]): number | null => runs.find((r) => r.from <= 0 && r.to > 0)!.pen;

/**
 * A line's surface's pen: the pen its runs cover most of the line with between its two end runs, the run at its centre
 * a lane line; the centre's, a line of one or two runs.
 */
function widestSurface(runs: readonly PenRun[]): number | null {
  const width = new Map<number, number>();
  for (const r of runs.slice(1, -1)) if (r.pen !== null) width.set(r.pen, (width.get(r.pen) ?? 0) + r.to - r.from);
  let [pen, most] = [centreSurface(runs), 0];
  for (const [p, w] of width) if (w > most) [pen, most] = [p, w];
  return pen;
}

/**
 * A line's runs with their paints: its surface's pen (`widestSurface`) is its surface's runs; the runs between the outermost of them are lines; from those out to the runs that reach the line's ends,
 * edges; those two runs the ground, or clear. A line of one run is all surface.
 */
export function paintedRuns(runs: readonly PenRun[]): PaintedRun[] {
  const surface = widestSurface(runs);
  const first = runs.findIndex((r) => r.pen === surface);
  const last = runs.length - 1 - [...runs].reverse().findIndex((r) => r.pen === surface);
  return runs.map((r, k) => ({
    ...r,
    paint:
      r.pen === null
        ? 'clear'
        : runs.length > 1 && (k === 0 || k === runs.length - 1)
          ? 'outside'
          : k >= first && k <= last
            ? r.pen === surface
              ? 'surface'
              : 'line'
            : 'edge',
  }));
}

/**
 * The material of a line of one run, all surface, by its colors (`groundMaterial`): a paved one is the road itself, which
 * no edge parts from its ground, `ASPHALT`.
 */
export function wholeLineMaterial(colors: readonly number[]): Material {
  const material = groundMaterial(colors);
  return material === 'CONCRETE' ? 'ASPHALT' : material;
}

/** A line's road picture across from its centre (`RoadPicture`): its painted runs' edges, the ground's and clear's outside. */
export const roadPictureOf = (runs: readonly PaintedRun[]): RoadPicture =>
  runs.slice(1).map((r) => ({ at: r.from, right: r.paint === 'clear' ? 'outside' : r.paint }));

/**
 * A unit across of a public road of picture `picture`, metres ([4. Length and
 * time](../../../docs/originals/raising-an-original.md#4-length-and-time)): of the lanes between its lines' middles,
 * the one nearest its middle is `LANE_METRES`. Where its middle lies on a line (CISCO HEAT), the lane beside it, from
 * that line's middle to the next's (`lanesOverTwoRoads`' `line`); where it lies within a lane (BIG RUN), that lane,
 * between the lines either side of it. Fails where the picture has no line on the lane's other side.
 */
export function metresAcross(picture: RoadPicture): number {
  const { line } = lanesOverTwoRoads(picture);
  if (paintAt(picture, 0) === 'line') return LANE_METRES / line;
  if (paintAt(picture, -line) !== 'line') throw romDiffers('A road picture has no line left of its middle lane');
  return LANE_METRES / (2 * line);
}
