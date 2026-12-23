/**
 * Where a road passes over itself ([Original road data](../../../docs/original-road-data.md#profile)): where a plan's
 * line crosses itself.
 */
import { CoursePath, type PathPiece } from './course-path.js';
import { PASSAGES_APART } from './shared-constants.js';

/** The side of the squares a line's cells are found by, metres. */
const SQUARE = 50;

type Point = readonly [number, number];

/** Which side of the line through `a` and `b` the point `p` lies on: its sign, 0 on it. */
const side = (a: Point, b: Point, p: Point) => Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));

/**
 * Whether the cell from `p` to `q` meets the line through `a` and `b`, as a cell holds its stations: its start, not its
 * end, which is the next cell's start. A point's side of a line is the same number for both cells it ends and starts,
 * so a meeting at it is the one cell's.
 */
const meets = (p: Point, q: Point, a: Point, b: Point) => {
  const [sp, sq] = [side(a, b, p), side(a, b, q)];
  return sp === 0 || sp * sq < 0;
};

/** Where two passages of a course cross: their stations, metres along it, the first the nearer its start. */
export type Crossing = readonly [number, number];

/**
 * Where the plan `pieces` crosses itself up to `to` metres. Its line is cut into cells `step` metres long, the last
 * shorter, each holding its stations from its start to the next's: the line holds its stations from 0 up to `to`, not
 * `to` itself, where a lap begins again. Each pair of cells at least `PASSAGES_APART` apart along it that meet gives one
 * crossing, their meeting point's stations; cells along one line give none.
 */
export function crossings(pieces: readonly PathPiece[], to: number, step: number): Crossing[] {
  const path = new CoursePath(pieces);
  const n = Math.max(1, Math.ceil(to / step - 1e-9));
  const at = (i: number) => Math.min(to, i * step);
  const points = Array.from({ length: n + 1 }, (_, i): Point => {
    const p = path.aside(at(i), 0);
    return [p.x, p.y];
  });
  // Each cell in every square its bounds touch, so that two cells that meet share one.
  const squares = (i: number) => {
    const [[x0, y0], [x1, y1]] = [points[i]!, points[i + 1]!];
    const keys: string[] = [];
    for (let x = Math.floor(Math.min(x0, x1) / SQUARE); x <= Math.floor(Math.max(x0, x1) / SQUARE); x++)
      for (let y = Math.floor(Math.min(y0, y1) / SQUARE); y <= Math.floor(Math.max(y0, y1) / SQUARE); y++)
        keys.push(`${x},${y}`);
    return keys;
  };
  const grid = new Map<string, number[]>();
  for (let i = 0; i < n; i++) for (const key of squares(i)) grid.set(key, [...(grid.get(key) ?? []), i]);
  const tried = new Set<number>();
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++)
    for (const key of squares(i))
      for (const j of grid.get(key)!) {
        if (at(j) - at(i) < PASSAGES_APART || tried.has(i * n + j)) continue;
        tried.add(i * n + j);
        const [p, q, a, b] = [points[i]!, points[i + 1]!, points[j]!, points[j + 1]!];
        const [dx, dy, ex, ey] = [q[0] - p[0], q[1] - p[1], b[0] - a[0], b[1] - a[1]];
        const den = dx * ey - dy * ex;
        if (den === 0 || !meets(p, q, a, b) || !meets(a, b, p, q)) continue;
        const [fx, fy] = [a[0] - p[0], a[1] - p[1]];
        // Where along each cell they meet, within it: the sides above decide which cells, these only how far.
        const within = (u: number) => Math.min(Math.max(u, 0), 1);
        const t = within((fx * ey - fy * ex) / den),
          v = within((fx * dy - fy * dx) / den);
        out.push([at(i) + t * (at(i + 1) - at(i)), at(j) + v * (at(j + 1) - at(j))]);
      }
  return out.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
}
