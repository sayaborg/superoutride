/**
 * A face across the road ([Tunnels](../../../docs/original-road-data.md#tunnels)): a tunnel's mouth, its original's
 * pieces laid as one at their full size, its ceiling across all of it, cropped to its opening and its outermost piece
 * each side, continuing both ways by that piece; one image, its window its opening.
 */
import { courseImageFile } from '../../graphics/sprite-import.js';
import { faceOpening } from '../../../src/image/opening.js';
import { readCourseImage, SPRITE_SOURCE_TEXELS_PER_METER } from '../../../src/image/sprite.js';
import { COURSE_DOCUMENT_LIMITS } from '../../../src/course/course-limits.js';
import { contractUnmet } from './conversion-errors.js';
import { joinedColors, type Laid, type PieceColors } from './joined-pictures.js';
import { chosenGrid, namedBoardMaster } from './pixel-grid.js';
import { partsOnGrid } from './sprite-rules.js';

/** A piece's cell: its top left, pixels from the face's point on the ground, down positive. */
interface Cell {
  readonly x: number;
  readonly y: number;
}

/**
 * A face's pieces in its original's drawing order, cells `size` pixels square: its body's (its posts' and its arch's,
 * neither `filler` nor `ceiling`), its walls continued outward (`filler`), and its ceiling's rows laid across all of it
 * (each row its last drawn piece, which the original shows on top, repeated every `step` pixels from it, in the first
 * ceiling piece's place in the order). Its
 * columns, pixels from its point: its body's and a `step` beyond them each side, its outermost piece's.
 */
export function facePieces<P extends Cell>(
  pieces: readonly P[],
  kind: (piece: P) => 'body' | 'filler' | 'ceiling',
  size: number,
  step: number,
) {
  const body = pieces.filter((p) => kind(p) === 'body');
  if (!body.length) throw contractUnmet('A face has no body but its walls and ceiling');
  const columns = [Math.min(...body.map((p) => p.x)) - step, Math.max(...body.map((p) => p.x)) + size + step] as const;
  const ceiling = pieces.filter((p) => kind(p) === 'ceiling');
  const rows = [...new Map(ceiling.map((p) => [p.y, p])).values()];
  const across = rows.flatMap((last) => {
    const from = Math.floor((columns[0] - last.x) / step);
    const to = Math.ceil((columns[1] - last.x) / step);
    return Array.from({ length: to - from }, (_, k) => ({ ...last, x: last.x + (from + k) * step }));
  });
  const at = pieces.findIndex((p) => kind(p) === 'ceiling');
  const kept = pieces.filter((p) => kind(p) !== 'ceiling');
  return { pieces: at < 0 ? kept : [...kept.slice(0, at), ...across, ...kept.slice(at)], columns };
}

/**
 * A face as an image named `name` ([Tunnels](../../../docs/original-road-data.md#tunnels)): its pieces `laid` (their
 * colors `colors`), a pixel `pixel` metres across, cut to its `columns` (pixels from its point, `point` pixels right of
 * the laid grid's left edge), on one grid of `texels` a pixel by chosen lines, its base point its point on the ground,
 * continuing both ways (`extend`) by its outermost `step` pixels each side. Those must be wall from its top row to the
 * ground, and its opening at its point closed left, right and above, or the conversion stops (`contractUnmet`). With
 * its palette's name, its width (metres), how many colors it drew and the share of its pixels another took.
 */
export function faceImage(
  name: string,
  laid: Laid,
  colors: readonly PieceColors[],
  point: number,
  columns: readonly [number, number],
  step: number,
  pixel: number,
  texels: { readonly across: number; readonly down: number },
) {
  const [c0, c1] = columns.map((c) => Math.round(point + c)) as [number, number];
  if (c0 < 0 || c1 > laid.width) throw contractUnmet(`${name}'s columns lie beyond its pieces`);
  const width = c1 - c0;
  const slice = <T extends Uint8Array | Int16Array>(from: T, to: T) => {
    for (let y = 0; y < laid.height; y++) to.set(from.subarray(y * laid.width + c0, y * laid.width + c1), y * width);
    return to;
  };
  const cut = {
    ...laid,
    width,
    pens: slice(laid.pens, new Uint8Array(width * laid.height)),
    owner: slice(laid.owner, new Int16Array(width * laid.height)),
    left: laid.left + c0 * laid.fine,
  };
  const ground = Math.round(laid.top / (pixel * laid.aspect)) - 1;
  // Its outermost pieces are wall, from the top row each draws to the ground.
  for (const [a, b] of [
    [0, step],
    [width - step, width],
  ] as const)
    for (let x = a; x < b; x++) {
      const top = Array.from({ length: ground + 1 }, (_, y) => y).find((y) => cut.owner[y * width + x]! >= 0);
      for (let y = top ?? 0; y <= ground; y++)
        if (cut.owner[y * width + x]! < 0) throw contractUnmet(`${name}'s outermost piece is not wall to the ground`);
    }
  const joined = joinedColors(cut, colors);
  const source = joined.picture;
  const grid = partsOnGrid(source, source.pixels, texels.across, texels.down, ground);
  if (grid.width * grid.height > COURSE_DOCUMENT_LIMITS.imageMasterTexels)
    throw contractUnmet(`${name} is larger than imageMasterTexels`);
  const { columns: chosen } = chosenGrid(source.pixels, source.width, texels.across, texels.down);
  const before = (x: number) => chosen.filter((column) => column < x).length;
  const anchor = { x: ((point - c0) * grid.width) / source.width - 0.5, y: grid.anchorY };
  const extend = { left: before(step), right: grid.width - before(width - step) };
  const master = namedBoardMaster(name, grid, grid.indices, anchor, joined.palettes, { extend });
  if (!faceOpening(readCourseImage(master)))
    throw contractUnmet(`${name}'s opening at its point is not closed left, right and above`);
  return {
    name,
    palette: joined.palettes[0]!.name,
    width: grid.width / SPRITE_SOURCE_TEXELS_PER_METER,
    height: grid.height,
    distinct: joined.distinct,
    replaced: joined.replaced,
    image: courseImageFile(master),
  };
}
