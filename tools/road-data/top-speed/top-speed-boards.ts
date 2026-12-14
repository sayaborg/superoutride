/**
 * TOP SPEED's things' pictures as course images ([TOP SPEED road data](../../../docs/top-speed-road-data.md#its-things)):
 * each descriptor's pieces but those across the view at their full size (`top-speed-things`), the head over its
 * parts as the sprite list is drawn from its first entry, each in its palette's colors as the program sets them at its
 * start, pen 0 transparent; one picture, its colors as [Things of several
 * pieces](../../../docs/original-road-data.md#things-of-several-pieces)' (`joinedColors`), by chosen lines and the
 * sprites' rules, with no shadow, its base point the thing's point on the ground.
 */
import { courseImageFile } from '../../graphics/sprite-import.js';
import { SPRITE_SOURCE_TEXELS_PER_METER } from '../../../src/image/sprite.js';
import { contractUnmet } from '../shared/conversion-errors.js';
import { bandBoards } from '../shared/band-boards.js';
import { croppedPieces, joinedColors, layPieces } from '../shared/joined-pictures.js';
import { namedBoardMaster, paletteName, texelsAPixel } from '../shared/pixel-grid.js';
import { partsOnGrid } from '../shared/sprite-rules.js';
import { mouthWindow } from '../shared/tunnel-window.js';
import { BIG_SPRITE, topSpeedBigSprite, topSpeedSpriteMap } from './top-speed-sprites.js';
import { SCREEN_WIDE, thingPalettes, topSpeedThing, type TopSpeedPiece } from './top-speed-things.js';
import { COURSE_DOCUMENT_LIMITS } from '../../../src/course/course-limits.js';

/** Its screen's pixels are square (320 × 240 on a 4:3 screen), and a sprite's zoom one on both axes. */
const PIXEL_ASPECT = 1;

/** A descriptor's image name: `topspeed-<its index, three decimal digits>`. */
export const thingName = (index: number) => `topspeed-${String(index).padStart(3, '0')}`;

/**
 * The descriptors' pictures as boards, a pixel `pixel` metres across and down, from the main and the sub programs and
 * the sprites' tiles `gfx`: one a descriptor, standing on the ground at the thing's point, its pieces' sprites from the
 * sprite map as its load record leaves it (`topSpeedSpriteMap`). With its colored columns from its point (metres on its
 * image, right positive), its width, how many colors it drew and the share of its pixels whose color another took.
 */
export function topSpeedBoards(
  main: Uint8Array,
  sub: Uint8Array,
  gfx: Uint8Array,
  indices: readonly number[],
  pixel: number,
) {
  const palettes = thingPalettes(main);
  const texels = texelsAPixel(pixel, PIXEL_ASPECT);
  return [...new Set(indices)]
    .sort((a, b) => a - b)
    .map((index) => {
      const name = thingName(index);
      const thing = topSpeedThing(sub, index);
      const pieces = thing.pieces.filter((p) => p.type !== SCREEN_WIDE);
      if (!pieces.length) throw contractUnmet(`${name} has no piece but across the view`);
      const map = topSpeedSpriteMap(main, sub, thing.load ? [thing.load] : []);
      const pensOf = (p: TopSpeedPiece) => {
        const pens = topSpeedBigSprite(gfx, map, p.sprite);
        return Uint8Array.from({ length: pens.length }, (_, at) => {
          const [x, y] = [at % BIG_SPRITE, Math.floor(at / BIG_SPRITE)];
          return pens[(p.flipY ? BIG_SPRITE - 1 - y : y) * BIG_SPRITE + (p.flipX ? BIG_SPRITE - 1 - x : x)]!;
        });
      };
      const laid = croppedPieces(
        layPieces(
          pieces.map((p, k) => ({
            unit: name,
            s: 0,
            pixels: { width: BIG_SPRITE, height: BIG_SPRITE, pixels: pensOf(p) },
            pixel,
            aspect: PIXEL_ASPECT,
            left: p.x * pixel,
            bottom: -(p.y + BIG_SPRITE) * pixel * PIXEL_ASPECT,
            floats: false,
            joins: true,
            order: pieces.length - 1 - k,
          })),
        ),
      );
      const joined = joinedColors(
        laid,
        pieces.map((p) => [{ name: paletteName(p.palette), colors: palettes(p.palette) }]),
      );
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
 * The ground patches' and water's pictures ([Its things](../../../docs/top-speed-road-data.md#its-things)), a pixel
 * `pixel` metres across and down (the flat things' full size): each descriptor's pieces, of a fixed width on the
 * screen, laid by their columns at their full size as one picture, its rows from its first holding a pixel to its
 * pieces' bottom edge, on which it stands; its columns its pieces' whole width, so that it repeats outward as a board
 * extending sideways (`extend`) the way its side `side` names (right of P 1, left −1), its base point its edge nearest
 * the road (`topspeed-<index>-right` or `-left`). Water's (`water`) is two: its shore, its pieces but the outermost,
 * drawn once (`-shore`), and its water, its outermost piece, repeating outward from the shore's outer edge (`-water`),
 * `apart` metres outward of the shore's inner edge.
 */
export function topSpeedFlatBoards(
  main: Uint8Array,
  sub: Uint8Array,
  gfx: Uint8Array,
  shown: readonly { readonly index: number; readonly side: number; readonly water?: boolean }[],
  pixel: number,
) {
  const palettes = thingPalettes(main);
  const texels = texelsAPixel(pixel, PIXEL_ASPECT);
  return [...new Map(shown.map((s) => [`${s.index} ${s.side}`, s])).values()]
    .sort((a, b) => a.index - b.index || a.side - b.side)
    .map(({ index, side, water }) => {
      const stem = `${thingName(index)}-${side > 0 ? 'right' : 'left'}`;
      const thing = topSpeedThing(sub, index);
      const map = topSpeedSpriteMap(main, sub, thing.load ? [thing.load] : []);
      // A picture `name` of `pieces`, repeating outward (`extend`) or drawn once.
      const picture = (name: string, pieces: readonly TopSpeedPiece[], extend: boolean) => {
        const laid = layPieces(
          pieces.map((p, k) => ({
            unit: name,
            s: 0,
            pixels: { width: BIG_SPRITE, height: BIG_SPRITE, pixels: piecePens(gfx, map, p) },
            pixel,
            aspect: PIXEL_ASPECT,
            left: p.x * pixel,
            bottom: -(p.y + BIG_SPRITE) * pixel * PIXEL_ASPECT,
            floats: false,
            joins: true,
            order: pieces.length - 1 - k,
          })),
        );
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
        const joined = joinedColors(
          rows,
          pieces.map((p) => [{ name: paletteName(p.palette), colors: palettes(p.palette) }]),
        );
        const source = joined.picture;
        const grid = partsOnGrid(source, source.pixels, texels.across, texels.down, source.height - 1);
        const anchor = { x: side > 0 ? -0.5 : grid.width - 0.5, y: grid.anchorY };
        const master = namedBoardMaster(
          name,
          grid,
          grid.indices,
          anchor,
          joined.palettes,
          extend ? { extend: side > 0 ? 'right' : 'left' } : {},
        );
        return { name, palette: joined.palettes[0]!.name, image: courseImageFile(master) };
      };
      if (!water) return { index, side, boards: [{ ...picture(stem, thing.pieces, true), apart: 0 }] };
      // Its outermost piece, the farthest from the road on its side, and the rest, its shore, nearer.
      const outward = (p: TopSpeedPiece) => side * p.x;
      const outer = thing.pieces.reduce((a, b) => (outward(b) > outward(a) ? b : a));
      const shore = thing.pieces.filter((p) => p !== outer);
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
const piecePens = (gfx: Uint8Array, map: ReturnType<typeof topSpeedSpriteMap>, p: TopSpeedPiece) => {
  const pens = topSpeedBigSprite(gfx, map, p.sprite);
  return Uint8Array.from({ length: pens.length }, (_, at) => {
    const [x, y] = [at % BIG_SPRITE, Math.floor(at / BIG_SPRITE)];
    return pens[(p.flipY ? BIG_SPRITE - 1 - y : y) * BIG_SPRITE + (p.flipX ? BIG_SPRITE - 1 - x : x)]!;
  });
};

/** A tunnel mouth's pair: its left and right descriptors as shown, and its right one's point `apart` pixels right of the left's. */
export interface MouthPair {
  readonly left: number;
  readonly right: number;
  readonly apart: number;
}

/** A mouth pair's window's name: `topspeed-<left>-<right>-<apart>-window`. */
export const mouthWindowName = (pair: MouthPair) =>
  `${thingName(pair.left)}-${String(pair.right).padStart(3, '0')}-${Math.round(pair.apart)}-window`;

/**
 * Each tunnel mouth's window ([Tunnels](../../../docs/content-and-gameplay.md#tunnels)), a pixel `pixel` metres across
 * and down: its left and right descriptors' pieces laid as one, the right one's point `apart` pixels right of the
 * left's, as they stand beside the road; its opening the clear pixels about the middle between their points on the
 * ground (`mouthWindow`); its colors not drawn, one palette of one color; its base point that middle on the ground.
 */
export function topSpeedMouthWindows(
  main: Uint8Array,
  sub: Uint8Array,
  gfx: Uint8Array,
  pairs: readonly MouthPair[],
  pixel: number,
) {
  const texels = texelsAPixel(pixel, PIXEL_ASPECT);
  const windowPalette = { name: 'window', colors: [0, ...Array<number>(15).fill(0x7fff)] };
  return pairs.map((pair) => {
    const name = mouthWindowName(pair);
    const pieces = [
      { index: pair.left, x: 0 },
      { index: pair.right, x: pair.apart },
    ].flatMap(({ index, x }) => {
      const thing = topSpeedThing(sub, index);
      const map = topSpeedSpriteMap(main, sub, thing.load ? [thing.load] : []);
      return thing.pieces
        .filter((p) => p.type !== SCREEN_WIDE)
        .map((p) => {
          const pens = topSpeedBigSprite(gfx, map, p.sprite);
          return {
            unit: name,
            s: 0,
            pixels: {
              width: BIG_SPRITE,
              height: BIG_SPRITE,
              pixels: Uint8Array.from({ length: pens.length }, (_, at) => {
                const [px, py] = [at % BIG_SPRITE, Math.floor(at / BIG_SPRITE)];
                return pens[(p.flipY ? BIG_SPRITE - 1 - py : py) * BIG_SPRITE + (p.flipX ? BIG_SPRITE - 1 - px : px)]!;
              }),
            },
            pixel,
            aspect: PIXEL_ASPECT,
            left: (p.x + x) * pixel,
            bottom: -(p.y + BIG_SPRITE) * pixel * PIXEL_ASPECT,
            floats: false,
            joins: true,
            order: 0,
          };
        });
    });
    const laid = croppedPieces(layPieces(pieces.map((p, k) => ({ ...p, order: pieces.length - 1 - k }))));
    const face = {
      width: laid.width,
      height: laid.height,
      pixels: laid.owner.map((k) => (k >= 0 ? 1 : 0)),
    };
    const ground = Math.round(laid.top / (pixel * PIXEL_ASPECT)) - 1;
    const middle = -laid.left / pixel + pair.apart / 2;
    const { picture: source, x } = mouthWindow(face, middle, laid.height - 1 - ground);
    const grid = partsOnGrid(source, source.pixels, texels.across, texels.down, source.height - 1);
    const anchor = { x: (x * grid.width) / source.width - 0.5, y: grid.anchorY };
    const master = namedBoardMaster(name, grid, grid.indices, anchor, [windowPalette]);
    return { ...pair, name, width: source.width, height: source.height, image: courseImageFile(master) };
  });
}

/**
 * The descriptors' pieces across the view (`across`: by default their type 5, at screen columns) as bands across the road
 * ([Strips](../../../docs/original-road-data.md#strips)), a pixel `pixel` metres across and down: each descriptor's such
 * pieces drawn once at their full size, laid by their screen columns, its middle the thing's lateral, and beyond its
 * edges its band, the columns of its last piece, a board extending right and its mirror left, all cut from one grid
 * (`bandBoards`), floating at its bottom edge's height (`groundOffset`, metres), the bands `rise` metres higher
 * where their last row lies above it; the names the picture's and `-band`, `-band-mirrored`. A band whose picture's
 * own edges are ragged (`clear`: a cloud bank's) keeps its clear texels.
 */
export function topSpeedBands(
  main: Uint8Array,
  sub: Uint8Array,
  gfx: Uint8Array,
  indices: readonly number[],
  pixel: number,
  across: (piece: TopSpeedPiece) => boolean = (p) => p.type === SCREEN_WIDE,
  clear = false,
) {
  const palettes = thingPalettes(main);
  const texels = texelsAPixel(pixel, PIXEL_ASPECT);
  return [...new Set(indices)]
    .sort((a, b) => a - b)
    .map((index) => {
      const name = `${thingName(index)}-across`;
      const thing = topSpeedThing(sub, index);
      const pieces = thing.pieces.filter(across);
      if (!pieces.length) throw contractUnmet(`${name} has no piece across the view`);
      const map = topSpeedSpriteMap(main, sub, thing.load ? [thing.load] : []);
      const pensOf = (p: TopSpeedPiece) => {
        const pens = topSpeedBigSprite(gfx, map, p.sprite);
        return Uint8Array.from({ length: pens.length }, (_, at) => {
          const [x, y] = [at % BIG_SPRITE, Math.floor(at / BIG_SPRITE)];
          return pens[(p.flipY ? BIG_SPRITE - 1 - y : y) * BIG_SPRITE + (p.flipX ? BIG_SPRITE - 1 - x : x)]!;
        });
      };
      // The pieces laid by their columns, and beyond the right edge its last piece's columns, their mirror left.
      const x0 = Math.min(...pieces.map((p) => p.x));
      const last = pieces.reduce((a, p) => (p.x > a.x ? p : a));
      const shifted = pieces.map((p) => ({ ...p, x: p.x - x0 + BIG_SPRITE }));
      const width = Math.max(...shifted.map((p) => p.x)) + 2 * BIG_SPRITE;
      const lastPiece = { ...last, x: width - BIG_SPRITE };
      const mirrored = { ...last, x: 0, flipX: !last.flipX };
      const all = [...shifted, lastPiece, mirrored];
      const laid = layPieces(
        all.map((p, k) => ({
          unit: name,
          s: 0,
          pixels: { width: BIG_SPRITE, height: BIG_SPRITE, pixels: pensOf(p) },
          pixel,
          aspect: PIXEL_ASPECT,
          left: p.x * pixel,
          bottom: -(p.y + BIG_SPRITE) * pixel * PIXEL_ASPECT,
          floats: true,
          joins: true,
          order: all.length - 1 - k,
        })),
      );
      const joined = joinedColors(
        laid,
        all.map((p) => [{ name: paletteName(p.palette), colors: palettes(p.palette) }]),
      );
      const h = laid.height;
      const ground = Math.round(laid.top / (pixel * PIXEL_ASPECT)) - 1;
      const edges = [BIG_SPRITE, width - BIG_SPRITE] as const;
      const { picture, bands, rise } = bandBoards(
        { picture: name, band: `${name}-band`, mirrored: `${name}-band-mirrored` },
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
        names: [picture.name, ...bands.map((b) => b.name)],
        palette: joined.palettes[0]!.name,
        groundOffset: (ground - h + 1) * pixel * PIXEL_ASPECT,
        rise,
        images: [picture, ...bands].map((master) => courseImageFile(master)),
      };
    });
}

/**
 * Water's colors, RGB555: each of its descriptor's pieces' most frequent color, its shore's (its first piece) and its
 * water's (its next), as their palettes and its load record leave them.
 */
export function waterColors(main: Uint8Array, sub: Uint8Array, gfx: Uint8Array, index: number): readonly number[] {
  const palettes = thingPalettes(main);
  const thing = topSpeedThing(sub, index);
  const map = topSpeedSpriteMap(main, sub, thing.load ? [thing.load] : []);
  return thing.pieces.map((p) => {
    const counts = new Map<number, number>();
    for (const pen of topSpeedBigSprite(gfx, map, p.sprite)) if (pen) counts.set(pen, (counts.get(pen) ?? 0) + 1);
    const pen = [...counts].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    return palettes(p.palette)[pen]!;
  });
}
