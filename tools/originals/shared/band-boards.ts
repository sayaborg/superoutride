/**
 * A picture and the band it lies in ([Strips](../../../docs/originals/README.md#strips)): one picture of the extract
 * on the texel grid by chosen lines, continuing sideways by the band's columns beyond its edges, on one grid so that
 * their rows agree and the band's columns meet the picture's edges.
 */
import type { CourseImageDocument } from '../../../src/image/sprite.js';
import { chosenGrid, namedBoardMaster, turned } from './pixel-grid.js';
import { partsOnGrid, type ExtractPicture } from './sprite-rules.js';

/**
 * An overpass's deck's pieces ([Overpasses](../../../docs/originals/README.md#overpasses)): those on its first piece's
 * row, the one height its near face and its far one share.
 */
export const deckRow = <T extends { readonly y: number }>(pieces: readonly T[]): readonly T[] =>
  pieces.filter((p) => p.y === pieces[0]!.y);

/**
 * `source` (its body and base row, `parts`) on one grid of `texels` a pixel, cut at its columns `edges`: one image, the
 * picture between them, its base point the column edge `point` (source pixels from its left), with its band on each of
 * its `sides`, continuing that way (`extend`) by the band's columns: on `both`, the band beyond its right edge beyond
 * it, and that band mirrored beyond its left edge; on `right` that band alone; on `left` the band beyond its left edge,
 * its own columns so cut. All in `palettes`, each its name and colors, the first the default. A band with a transparent
 * texel within its rows holding a pixel is refused, as a band fills its plane, unless it is `clear`, a band whose
 * picture's own edges are ragged, which keeps its clear texels; and it continues `up` beyond its top by its whole height
 * where asked. With the picture's own columns' width, texels.
 */
export function bandBoards(
  name: string,
  source: ExtractPicture,
  parts: { readonly body: Uint8Array; readonly base: number },
  edges: readonly [number, number],
  point: number,
  texels: { readonly across: number; readonly down: number },
  palettes: readonly { readonly name: string; readonly colors: readonly number[] }[],
  sides: 'both' | 'left' | 'right' = 'both',
  clear = false,
  up = false,
): { readonly image: CourseImageDocument; readonly pictureWidth: number } {
  const grid = partsOnGrid(source, parts.body, texels.across, texels.down, parts.base);
  // The grid's columns, as `partsOnGrid` chose them: a source column each.
  const { columns } = chosenGrid(source.pixels, source.width, texels.across, texels.down);
  const before = (x: number) => columns.filter((column) => column < x).length;
  const [left, right] = edges.map(before) as [number, number];
  const at = before(point);
  // Columns `[from, to)` of the grid's rows.
  const slice = (from: number, to: number) =>
    Array.from({ length: grid.height * (to - from) }, (_, k) => {
      const [y, x] = [Math.floor(k / (to - from)), from + (k % (to - from))];
      return grid.indices[y * grid.width + x]!;
    });
  // The band: its columns beyond the edge; on both sides the left one the right one's mirror.
  const [from, to] = sides === 'left' ? [0, left] : [right, grid.width];
  const across = to - from;
  const band = slice(from, to);
  const filled = (y: number) => band.slice(y * across, (y + 1) * across).some((v) => v);
  const rows = Array.from({ length: grid.height }, (_, y) => y).filter(filled);
  if (!clear && rows.some((y) => band.slice(y * across, (y + 1) * across).some((v) => !v)))
    throw new Error(`${name}'s band has a hole`);
  const picture = slice(left, right);
  const w = right - left;
  const [leftBand, rightBand] =
    sides === 'both' ? [turned(band, across, true), band] : sides === 'left' ? [band, null] : [null, band];
  const width = (leftBand ? across : 0) + w + (rightBand ? across : 0);
  const indices = Array.from({ length: grid.height }, (_, y) => [
    ...(leftBand ? leftBand.slice(y * across, (y + 1) * across) : []),
    ...picture.slice(y * w, (y + 1) * w),
    ...(rightBand ? rightBand.slice(y * across, (y + 1) * across) : []),
  ]).flat();
  const image = namedBoardMaster(
    name,
    { width, height: grid.height },
    indices,
    { x: (leftBand ? across : 0) + at - left - 0.5, y: grid.anchorY },
    palettes,
    {
      extend: {
        ...(leftBand && { left: across }),
        ...(rightBand && { right: across }),
        ...(up && { up: grid.height }),
      },
    },
  );
  return { image, pictureWidth: w };
}
