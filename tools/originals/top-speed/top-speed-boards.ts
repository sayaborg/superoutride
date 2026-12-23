/**
 * TOP SPEED's things' pictures as course images ([TOP SPEED road
 * data](../../../docs/originals/top-speed/road-data.md#its-things)): each descriptor's pieces but those across the view
 * at their full size (`top-speed-things`), the head over its parts as the sprite list is drawn from its first entry,
 * each in its palette's colors as the program sets them at its start, pen 0 transparent; one picture, its colors as
 * [Things of several pieces](../../../docs/originals/README.md#things-of-several-pieces)' (`joinedColors`), by chosen
 * lines and the sprites' rules, with no shadow, its base point the thing's point on the ground.
 */
import { courseImageFile } from '../../graphics/sprite-import.js';
import { SPRITE_SOURCE_TEXELS_PER_METER } from '../../../src/image/sprite.js';
import { contractUnmet } from '../shared/conversion-errors.js';
import { bandBoards } from '../shared/band-boards.js';
import { croppedPieces, joinedColors, layPieces } from '../shared/joined-pictures.js';
import { namedBoardMaster, paletteName, texelsAPixel } from '../shared/pixel-grid.js';
import { partsOnGrid } from '../shared/sprite-rules.js';
import { faceImage, facePieces } from '../shared/across-face.js';
import { BIG_SPRITE, topSpeedBigSprite, topSpeedSpriteMaps } from './top-speed-sprites.js';
import { FIXED_WIDTH, SCREEN_WIDE, thingPalettes, topSpeedThings, type TopSpeedPiece } from './top-speed-things.js';
import { COURSE_DOCUMENT_LIMITS } from '../../../src/course/course-limits.js';

/** Its screen's pixels are square (320 × 240 on a 4:3 screen), and a sprite's zoom one on both axes. */
const PIXEL_ASPECT = 1;

/** A descriptor's image name: `topspeed-<its index, three decimal digits>`. */
export const thingName = (index: number) => `topspeed-${String(index).padStart(3, '0')}`;

/** A thing's piece with its picture's pens, row by row, as its thing draws it. */
interface PicturedPiece extends TopSpeedPiece {
  readonly pens: Uint8Array;
}

/**
 * What the things' pictures are drawn from, read once: each descriptor's thing (`topSpeedThings`), its pieces with
 * their pens from the sprites' tiles `gfx` by the sprite map as its load record leaves it (`topSpeedSpriteMaps`), and
 * the palettes (`thingPalettes`).
 */
export function topSpeedArt(main: Uint8Array, sub: Uint8Array, gfx: Uint8Array) {
  const thing = topSpeedThings(sub);
  const mapOf = topSpeedSpriteMaps(main, sub);
  return {
    thing,
    palettes: thingPalettes(main),
    pieces(index: number): readonly PicturedPiece[] {
      const { pieces, load } = thing(index);
      const map = mapOf(load);
      return pieces.map((p) => ({ ...p, pens: topSpeedBigSprite(gfx, map, p.sprite) }));
    },
  };
}
export type TopSpeedArt = ReturnType<typeof topSpeedArt>;

/** Each piece's palettes, as `joinedColors` reads them: its own alone. */
const pieceColors = ({ palettes }: TopSpeedArt, pieces: readonly TopSpeedPiece[]) =>
  pieces.map((p) => [{ name: paletteName(p.palette), colors: palettes(p.palette) }]);

/**
 * The descriptors' pictures as boards, a pixel `pixel` metres across and down, from `art`: one a descriptor, standing
 * on the ground at the thing's point. With its colored columns from its point (metres on its image, right positive),
 * its width, how many colors it drew and the share of its pixels whose color another took.
 */
export function topSpeedBoards(art: TopSpeedArt, indices: readonly number[], pixel: number) {
  const texels = texelsAPixel(pixel, PIXEL_ASPECT);
  return [...new Set(indices)]
    .sort((a, b) => a - b)
    .map((index) => {
      const name = thingName(index);
      const pieces = art.pieces(index).filter((p) => p.type !== SCREEN_WIDE);
      if (!pieces.length) throw contractUnmet(`${name} has no piece but across the view`);
      const laid = croppedPieces(laidPieces(name, pieces, pixel));
      const joined = joinedColors(laid, pieceColors(art, pieces));
      const source = joined.picture;
      const ground = Math.round(laid.top / (pixel * PIXEL_ASPECT)) - 1;
      const grid = partsOnGrid(source, source.pixels, texels.across, texels.down, ground);
      if (grid.width * grid.height > COURSE_DOCUMENT_LIMITS.imageMasterTexels)
        throw contractUnmet(`${name} is larger than imageMasterTexels`);
      const point = -laid.left / pixel;
      const anchor = { x: (point * grid.width) / source.width - 0.5, y: grid.anchorY };
      const master = namedBoardMaster(name, grid, grid.indices, anchor, joined.palettes);
      let [from, to] = [Infinity, -Infinity];
      source.pixels.forEach((v, at) => {
        if (v) [from, to] = [Math.min(from, at % source.width), Math.max(to, (at % source.width) + 1)];
      });
      const across = grid.width / source.width / SPRITE_SOURCE_TEXELS_PER_METER;
      return {
        index,
        name,
        palette: joined.palettes[0]!.name,
        colored: [(from - point) * across, (to - point) * across] as const,
        width: grid.width / SPRITE_SOURCE_TEXELS_PER_METER,
        distinct: joined.distinct,
        replaced: joined.replaced,
        image: courseImageFile(master),
      };
    });
}

/**
 * The ground patches' and water's pictures ([Its things](../../../docs/originals/top-speed/road-data.md#its-things)), a
 * pixel `pixel` metres across and down (the flat things' full size): each descriptor's pieces, of a fixed width on the
 * screen, laid by their columns at their full size as one picture, its rows from its first holding a pixel to its
 * pieces' bottom edge, on which it stands; its columns its pieces' whole width, so that it repeats outward as a board
 * extending sideways (`extend`) the way its side `side` names (right of P 1, left −1), its base point its edge nearest
 * the road (`topspeed-<index>-right` or `-left`). Water's (`water`) is two: its shore, its pieces but the outermost,
 * drawn once (`-shore`), and its water, its outermost piece, repeating outward from the shore's outer edge (`-water`),
 * `apart` metres outward of the shore's inner edge.
 */
export function topSpeedFlatBoards(
  art: TopSpeedArt,
  shown: readonly { readonly index: number; readonly side: number; readonly water?: boolean }[],
  pixel: number,
) {
  const texels = texelsAPixel(pixel, PIXEL_ASPECT);
  return [...new Map(shown.map((s) => [`${s.index} ${s.side}`, s])).values()]
    .sort((a, b) => a.index - b.index || a.side - b.side)
    .map(({ index, side, water }) => {
      const stem = `${thingName(index)}-${side > 0 ? 'right' : 'left'}`;
      const all = art.pieces(index);
      // A picture `name` of `pieces`, repeating outward (`extend`) or drawn once.
      const picture = (name: string, pieces: readonly PicturedPiece[], extend: boolean) => {
        const laid = laidPieces(name, pieces, pixel);
        const y0 = Math.floor(laid.owner.findIndex((k) => k >= 0) / laid.width);
        if (y0 < 0) throw contractUnmet(`${name} draws no pixel`);
        const rows = {
          ...laid,
          height: laid.height - y0,
          pens: laid.pens.subarray(y0 * laid.width),
          owner: laid.owner.subarray(y0 * laid.width),
          places: laid.places.map((p) => ({ ...p, y: p.y - y0 })),
          top: laid.top - y0 * laid.fine * laid.aspect,
        };
        const joined = joinedColors(rows, pieceColors(art, pieces));
        const source = joined.picture;
        const grid = partsOnGrid(source, source.pixels, texels.across, texels.down, source.height - 1);
        const anchor = { x: side > 0 ? -0.5 : grid.width - 0.5, y: grid.anchorY };
        const master = namedBoardMaster(
          name,
          grid,
          grid.indices,
          anchor,
          joined.palettes,
          extend ? { extend: side > 0 ? { right: grid.width } : { left: grid.width } } : {},
        );
        return { name, palette: joined.palettes[0]!.name, image: courseImageFile(master) };
      };
      if (!water) return { index, side, boards: [{ ...picture(stem, all, true), apart: 0 }] };
      // Its outermost piece, the farthest from the road on its side, and the rest, its shore, nearer.
      const outward = (p: TopSpeedPiece) => side * p.x;
      const outer = all.reduce((a, b) => (outward(b) > outward(a) ? b : a));
      const shore = all.filter((p) => p !== outer);
      if (!shore.length) return { index, side, boards: [{ ...picture(`${stem}-water`, [outer], true), apart: 0 }] };
      // The water's inner edge outward of the shore's, pixels.
      const inner = (pieces: readonly TopSpeedPiece[]) =>
        side > 0 ? Math.min(...pieces.map((p) => p.x)) : -(Math.max(...pieces.map((p) => p.x)) + BIG_SPRITE);
      return {
        index,
        side,
        boards: [
          { ...picture(`${stem}-shore`, shore, false), apart: 0 },
          { ...picture(`${stem}-water`, [outer], true), apart: (inner([outer]) - inner(shore)) * pixel },
        ],
      };
    });
}

/** A piece's pens as it is drawn, flipped as its flags say. */
const drawnPens = ({ pens, flipX, flipY }: PicturedPiece) =>
  Uint8Array.from({ length: pens.length }, (_, at) => {
    const [x, y] = [at % BIG_SPRITE, Math.floor(at / BIG_SPRITE)];
    return pens[(flipY ? BIG_SPRITE - 1 - y : y) * BIG_SPRITE + (flipX ? BIG_SPRITE - 1 - x : x)]!;
  });

/** `pieces` laid as one picture `name`, the first over the rest. */
const laidPieces = (name: string, pieces: readonly PicturedPiece[], pixel: number) =>
  layPieces(
    pieces.map((p, k) => ({
      unit: name,
      s: 0,
      pixels: { width: BIG_SPRITE, height: BIG_SPRITE, pixels: drawnPens(p) },
      pixel,
      aspect: PIXEL_ASPECT,
      left: p.x * pixel,
      bottom: -(p.y + BIG_SPRITE) * pixel * PIXEL_ASPECT,
      floats: false,
      joins: true,
      order: pieces.length - 1 - k,
    })),
  );

/** A tunnel mouth's pair: its left and right descriptors as shown, and its right one's point `apart` pixels right of the left's. */
export interface MouthPair {
  readonly left: number;
  readonly right: number;
  readonly apart: number;
}

/** A mouth pair's face's name: `topspeed-<left>-<right>-<apart>`. */
export const mouthFaceName = (pair: MouthPair) =>
  `${thingName(pair.left)}-${String(pair.right).padStart(3, '0')}-${Math.round(pair.apart)}`;

/**
 * Each tunnel mouth's face ([Tunnels](../../../docs/originals/README.md#tunnels)), a pixel `pixel` metres across and
 * down: its left and right descriptors' pieces laid as one, the right one's point `apart` pixels right of the left's,
 * as they stand beside the road, their pieces of a fixed width its walls continued outward and its pieces across the
 * view its ceiling across all of it (`facePieces`), cut to its body and a piece of a fixed width each side, continuing
 * both ways by that piece (`faceImage`); its base point the middle between their points on the ground, its window its
 * opening there.
 */
export function topSpeedMouthFaces(art: TopSpeedArt, pairs: readonly MouthPair[], pixel: number) {
  const texels = texelsAPixel(pixel, PIXEL_ASPECT);
  return pairs.map((pair) => {
    const name = mouthFaceName(pair);
    const own = [
      { index: pair.left, x: 0 },
      { index: pair.right, x: pair.apart },
    ].flatMap(({ index, x }) => {
      return art.pieces(index).map((p) => ({ ...p, x: p.x + x }));
    });
    const { pieces, columns } = facePieces(
      own,
      (p) => (p.type === SCREEN_WIDE ? 'ceiling' : p.type === FIXED_WIDTH ? 'filler' : 'body'),
      BIG_SPRITE,
      BIG_SPRITE,
    );
    const laid = laidPieces(name, pieces, pixel);
    const colors = pieceColors(art, pieces);
    const middle = -laid.left / pixel + pair.apart / 2;
    const face = faceImage(
      name,
      laid,
      colors,
      middle,
      [columns[0] - pair.apart / 2, columns[1] - pair.apart / 2],
      BIG_SPRITE,
      pixel,
      texels,
    );
    return { ...pair, ...face };
  });
}

/**
 * The descriptors' pieces across the view (`across`: by default their type 5, at screen columns) as bands across the road
 * ([Strips](../../../docs/originals/README.md#strips)), a pixel `pixel` metres across and down: each descriptor's such
 * pieces drawn once at their full size, laid by their screen columns, its middle the thing's lateral, and beyond its
 * edges its last column (every piece there), right and mirrored left, one image cut from one grid continuing outward by them
 * (`bandBoards`), floating at its bottom edge's height (`groundOffset`, metres). A band whose picture's
 * own edges are ragged (`clear`: a cloud bank's) keeps its clear texels.
 */
export function topSpeedBands(
  art: TopSpeedArt,
  indices: readonly number[],
  pixel: number,
  across: (piece: TopSpeedPiece) => boolean = (p) => p.type === SCREEN_WIDE,
  clear = false,
) {
  const texels = texelsAPixel(pixel, PIXEL_ASPECT);
  return [...new Set(indices)]
    .sort((a, b) => a - b)
    .map((index) => {
      const name = `${thingName(index)}-across`;
      const pieces = art.pieces(index).filter(across);
      if (!pieces.length) throw contractUnmet(`${name} has no piece across the view`);
      // The pieces laid by their columns, and beyond the right edge its last column (every piece there, so every row),
      // their mirror left.
      const x0 = Math.min(...pieces.map((p) => p.x));
      const x1 = Math.max(...pieces.map((p) => p.x));
      const last = pieces.filter((p) => p.x === x1);
      const shifted = pieces.map((p) => ({ ...p, x: p.x - x0 + BIG_SPRITE }));
      const width = x1 - x0 + 3 * BIG_SPRITE;
      const lastColumn = last.map((p) => ({ ...p, x: width - BIG_SPRITE }));
      const mirrored = last.map((p) => ({ ...p, x: 0, flipX: !p.flipX }));
      const all = [...shifted, ...lastColumn, ...mirrored];
      const laid = laidPieces(name, all, pixel);
      const joined = joinedColors(laid, pieceColors(art, all));
      const h = laid.height;
      const ground = Math.round(laid.top / (pixel * PIXEL_ASPECT)) - 1;
      const edges = [BIG_SPRITE, width - BIG_SPRITE] as const;
      const { image } = bandBoards(
        name,
        joined.picture,
        { body: joined.picture.pixels, base: h - 1 },
        edges,
        (edges[0] + edges[1]) / 2,
        texels,
        joined.palettes,
        'both',
        clear,
      );
      return {
        index,
        name,
        palette: joined.palettes[0]!.name,
        groundOffset: (ground - h + 1) * pixel * PIXEL_ASPECT,
        image: courseImageFile(image),
      };
    });
}

/**
 * Water's colors, RGB555: each of its descriptor's pieces' most frequent color, its shore's (its first piece) and its
 * water's (its next), as their palettes and its load record leave them.
 */
export function waterColors(art: TopSpeedArt, index: number): readonly number[] {
  return art.pieces(index).map((p) => {
    const palette = art.palettes(p.palette),
      counts = new Map<number, number>();
    for (const pen of p.pens) if (pen) counts.set(palette[pen]!, (counts.get(palette[pen]!) ?? 0) + 1);
    return [...counts].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  });
}
