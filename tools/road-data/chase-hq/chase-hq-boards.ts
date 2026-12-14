/**
 * CHASE H.Q.'s things' pictures as course images ([CHASE H.Q. road data](../../../docs/chase-hq-road-data.md#chase-hqs-objects)):
 * each kind's pieces at their full size (`chase-hq-things`), the first over those after it as the sprite list is drawn
 * from its last entry, each in its palette line's colors as the program fades them in (M 0x1484), pen 0 transparent;
 * one picture, its colors as [Things of several pieces](../../../docs/original-road-data.md#things-of-several-pieces)'
 * (`joinedColors`), by chosen lines and the sprites' rules, with no shadow, its base point the thing's point on the
 * ground; a gate's middle that picture and its band across the road ([Strips](../../../docs/original-road-data.md#strips)),
 * and a tunnel's mouth, larger than a picture may be, its pieces each a picture of its own.
 */
import { courseImageFile } from '../../graphics/sprite-import.js';
import { SPRITE_SOURCE_TEXELS_PER_METER } from '../../../src/image/sprite.js';
import { instruction, word } from '../cpu/program-words.js';
import { contractUnmet, romDiffers } from '../shared/conversion-errors.js';
import { mouthWindow } from '../shared/tunnel-window.js';
import { bandBoards } from '../shared/band-boards.js';
import { croppedPieces, joinedColors, layPieces, type Laid } from '../shared/joined-pictures.js';
import { boardColors, namedBoardMaster, paletteName, texelsAPixel, TRANSPARENT_PENS } from '../shared/pixel-grid.js';
import { partsOnGrid } from '../shared/sprite-rules.js';
import { rgb555Of } from '../taito/palette.js';
import { BIG_SPRITE, zBigSprite } from '../taito/z-sprites.js';
import { PIXEL_ASPECT } from '../taito/z-system-display.js';
import { CHASE_HQ_CHUNK_ROWS } from './chase-hq-rom.js';
import { chaseHqThings, type ChaseHqPiece } from './chase-hq-things.js';
import { COURSE_DOCUMENT_LIMITS } from '../../../src/course/course-limits.js';

/** A palette line's pens. */
const PENS = 16;

const hex3 = (n: number) => n.toString(16).padStart(3, '0');
/** A kind's image name: `chasehq-<its kind, three hex digits>`. */
export const thingName = (kind: number) => `chasehq-${hex3(kind)}`;
/** A kept piece's image name: `chasehq-sprite-<its sprite, three hex digits>`, then as it is drawn. */
const pieceName = (p: ChaseHqPiece) =>
  `chasehq-sprite-${hex3(p.sprite)}${p.flipX ? '-mirrored' : ''}${p.flipY ? '-flipped' : ''}`;

/** The palette's colors as the main program fades them in (M 0x1484: entry e at its table's 2e), by line and pen. */
function startColors(main: Uint8Array) {
  const [high, low] = instruction(
    main,
    0x1484,
    [0x207c, null, null, 0x3200, 0xd241, 0xd0c1],
    "the palette's colors (movea.l, move.w, add.w, adda.w)",
  );
  const table = high * 0x10000 + low;
  return Object.assign(
    (line: number) => Array.from({ length: PENS }, (_, pen) => rgb555Of(word(main, table + 2 * (line * PENS + pen)))),
    { table },
  );
}

/**
 * A tunnel's inside color ([Tunnels](../../../docs/original-road-data.md#tunnels)): the color of its far mouths'
 * pieces' palette line as the main program fades it in, the one line all of them are drawn in and its 15 pens one
 * color; with the line, where it is read (its pen 0's word) and its pens' words.
 */
export function chaseHqInsideColor(main: Uint8Array, farMouths: readonly number[]) {
  const things = chaseHqThings(main);
  const lines = new Set(farMouths.flatMap((kind) => things(kind).map((p) => p.line)));
  if (lines.size !== 1) throw romDiffers(`The far mouths' pieces are drawn in ${lines.size} palette lines`);
  const [line] = lines as Set<number>;
  const colors = startColors(main);
  const pens = colors(line!).slice(1);
  if (pens.some((c) => c !== pens[0])) throw romDiffers(`The far mouths' palette line ${line} is not one color`);
  return { color: pens[0]!, line: line!, address: colors.table + 2 * line! * PENS, words: pens.length };
}

/** The sprites (OBJ A and the spritemap, `assembleChaseHqSprites`). */
type Sprites = { readonly gfx: Uint8Array; readonly map: Uint8Array };

/**
 * What every picture of a kind is drawn from, a pixel `pixel` metres across and `PIXEL_ASPECT` times that down: its
 * pieces, a piece's pens as drawn, its pieces laid on one grid at their full size, and their colors.
 */
function drawing(main: Uint8Array, sprites: Sprites, pixel: number) {
  const things = chaseHqThings(main);
  const colors = startColors(main);
  const drawn = new Map<number, Uint8Array>();
  const pensOf = (p: ChaseHqPiece) => {
    if (!drawn.has(p.sprite)) drawn.set(p.sprite, zBigSprite(sprites.gfx, sprites.map, p.sprite, CHASE_HQ_CHUNK_ROWS));
    const pens = drawn.get(p.sprite)!;
    return Uint8Array.from({ length: pens.length }, (_, at) => {
      const [x, y] = [at % BIG_SPRITE, Math.floor(at / BIG_SPRITE)];
      return pens[(p.flipY ? BIG_SPRITE - 1 - y : y) * BIG_SPRITE + (p.flipX ? BIG_SPRITE - 1 - x : x)]!;
    });
  };
  const laidOf = (name: string, pieces: readonly ChaseHqPiece[]) =>
    croppedPieces(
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
  const colorsOf = (laid: Laid | Omit<Laid, 'places'>, pieces: readonly ChaseHqPiece[]) =>
    joinedColors(
      laid,
      pieces.map((p) => [{ name: paletteName(p.line), colors: colors(p.line) }]),
    );
  /** The row whose bottom edge is the ground, rows from the laid grid's top. */
  const groundRow = (laid: Laid) => Math.round(laid.top / (pixel * PIXEL_ASPECT)) - 1;
  return { things, colors, pensOf, laidOf, colorsOf, groundRow, texels: texelsAPixel(pixel, PIXEL_ASPECT) };
}

/**
 * The kinds' pictures as boards, a pixel `pixel` metres across and `PIXEL_ASPECT` times that down, by `sprites`: one a
 * kind, standing on the ground at the thing's point where a piece reaches it, else floating at its bottom edge's
 * height (`groundOffset`, metres). A kind of the roadside's bands, a piece drawn at a zoom fixed across and none at a
 * zoom fixed down (the grass, flowering grass, dunes and sand ripples, 0x640 to 0x664), repeats outward from its
 * point, a board extending sideways (`extend`) away from the road, to the right where its point lies in its left half
 * and to the left else: the original draws it no narrower on the screen as it goes far. With its colored columns from
 * its point (metres on its image, right positive), its width, how many colors it drew and the share of its pixels
 * whose color another took.
 */
export function chaseHqBoards(main: Uint8Array, sprites: Sprites, kinds: readonly number[], pixel: number) {
  const d = drawing(main, sprites, pixel);
  return [...new Set(kinds)]
    .sort((a, b) => a - b)
    .map((kind) => {
      const name = thingName(kind);
      const pieces = d.things(kind);
      const laid = d.laidOf(name, pieces);
      const joined = d.colorsOf(laid, pieces);
      const source = joined.picture;
      const ground = d.groundRow(laid);
      const stands = ground < source.height;
      const grid = partsOnGrid(
        source,
        source.pixels,
        d.texels.across,
        d.texels.down,
        stands ? ground : source.height - 1,
      );
      if (grid.width * grid.height > COURSE_DOCUMENT_LIMITS.imageMasterTexels)
        throw contractUnmet(`${name} is larger than imageMasterTexels`);
      const point = -laid.left / pixel;
      const anchor = { x: (point * grid.width) / source.width - 0.5, y: grid.anchorY };
      const band = pieces.some((p) => p.fixedAcross) && !pieces.some((p) => p.fixedDown);
      const extend = point < source.width / 2 ? ('right' as const) : ('left' as const);
      const master = namedBoardMaster(name, grid, grid.indices, anchor, joined.palettes, band ? { extend } : {});
      let [from, to] = [Infinity, -Infinity];
      source.pixels.forEach((v, at) => {
        if (v) [from, to] = [Math.min(from, at % source.width), Math.max(to, (at % source.width) + 1)];
      });
      // A source column's metres on the image's grid.
      const across = grid.width / source.width / SPRITE_SOURCE_TEXELS_PER_METER;
      return {
        kind,
        name,
        palette: joined.palettes[0]!.name,
        colored: [(from - point) * across, (to - point) * across] as const,
        groundOffset: stands ? 0 : (ground - source.height + 1) * pixel * PIXEL_ASPECT,
        width: grid.width / SPRITE_SOURCE_TEXELS_PER_METER,
        distinct: joined.distinct,
        replaced: joined.replaced,
        image: courseImageFile(master),
      };
    });
}

/**
 * Gates' middles as bands across the road ([Strips](../../../docs/original-road-data.md#strips)), by `sprites`, a pixel
 * `pixel` metres across: each kind its picture drawn once, its point the thing's, and beyond its edges its band, the
 * columns of its outermost piece (the last 128 of the picture's), a board extending right and its mirror left, all cut
 * from one grid (`bandBoards`), floating at its bottom edge's height (`groundOffset`, metres), the bands `rise`
 * metres higher where their last row lies above it; the band's names the picture's and `-band`, `-band-mirrored`. A
 * bank of cloud (`clear`) is one too, its bands keeping its ragged edges' clear pixels.
 */
export function chaseHqBands(
  main: Uint8Array,
  sprites: Sprites,
  kinds: readonly number[],
  pixel: number,
  clear = false,
) {
  const d = drawing(main, sprites, pixel);
  return [...new Set(kinds)]
    .sort((a, b) => a - b)
    .map((kind) => {
      const name = thingName(kind);
      const pieces = d.things(kind);
      const laid = d.laidOf(name, pieces);
      // The laid grid with its last columns beyond its right edge and their mirror beyond its left.
      const [w, h] = [laid.width, laid.height];
      const width = w + 2 * BIG_SPRITE;
      const pens = new Uint8Array(width * h);
      const owner = new Int16Array(width * h).fill(-1);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < width; x++) {
          const u = x < BIG_SPRITE ? w - 1 - x : x < BIG_SPRITE + w ? x - BIG_SPRITE : x - BIG_SPRITE - BIG_SPRITE;
          [pens[y * width + x], owner[y * width + x]] = [laid.pens[y * w + u]!, laid.owner[y * w + u]!];
        }
      const joined = d.colorsOf({ ...laid, width, pens, owner }, pieces);
      const ground = d.groundRow(laid);
      if (ground < h) throw contractUnmet(`${name}, a band across the road, reaches the ground`);
      const { picture, bands, rise } = bandBoards(
        { picture: name, band: `${name}-band`, mirrored: `${name}-band-mirrored` },
        joined.picture,
        { body: joined.picture.pixels, base: h - 1 },
        [BIG_SPRITE, BIG_SPRITE + w],
        BIG_SPRITE - laid.left / pixel,
        d.texels,
        joined.palettes,
        'both',
        clear,
      );
      return {
        kind,
        names: [picture.name, ...bands.map((b) => b.name)],
        palette: joined.palettes[0]!.name,
        groundOffset: (ground - h + 1) * pixel * PIXEL_ASPECT,
        rise,
        images: [picture, ...bands].map((master) => courseImageFile(master)),
      };
    });
}

/**
 * Tunnels' mouths, larger than a picture may be, as their pieces ([Things of several
 * pieces](../../../docs/original-road-data.md#things-of-several-pieces)), by `sprites`, a pixel `pixel` metres across:
 * each kind's pieces in the order they are drawn, each its sprite's picture as drawn (`chasehq-sprite-<sprite>`, its
 * pens its line's colors, a palette a line), its middle `across` metres right of the thing's point and its base row's
 * bottom `groundOffset` metres up, with its colored columns from its middle; each kind's face, its pieces laid at their
 * full size (its pixels 1 where colored), its point `x` pixels from its left and `base` above its bottom edge; each
 * kind's window, its face's opening (`mouthWindow`) as an image (`chasehq-<kind>-window`); and each sprite's image
 * once.
 */
export function chaseHqKeptPieces(main: Uint8Array, sprites: Sprites, kinds: readonly number[], pixel: number) {
  const d = drawing(main, sprites, pixel);
  const lines = new Map<string, { piece: ChaseHqPiece; lines: Set<number> }>();
  const placed = new Map(
    [...new Set(kinds)].map((kind) => {
      const pieces = d.things(kind);
      for (const p of pieces) {
        const entry = lines.get(pieceName(p)) ?? { piece: p, lines: new Set<number>() };
        lines.set(pieceName(p), entry.lines.add(p.line) && entry);
      }
      return [kind, [...pieces].reverse()] as const;
    }),
  );
  const images = new Map(
    [...lines].map(([name, { piece, lines: used }]) => {
      const source = { width: BIG_SPRITE, height: BIG_SPRITE, pixels: d.pensOf(piece) };
      const grid = partsOnGrid(source, source.pixels, d.texels.across, d.texels.down, BIG_SPRITE - 1);
      const palettes = [...used]
        .sort((a, b) => a - b)
        .map((line) => ({
          name: paletteName(line),
          colors: boardColors(d.colors(line).slice(1), TRANSPARENT_PENS.taito),
        }));
      const master = namedBoardMaster(name, grid, grid.indices, { x: grid.width / 2 - 0.5, y: grid.anchorY }, palettes);
      let [from, to] = [Infinity, -Infinity];
      source.pixels.forEach((v, at) => {
        if (v) [from, to] = [Math.min(from, at % BIG_SPRITE), Math.max(to, (at % BIG_SPRITE) + 1)];
      });
      const across = grid.width / BIG_SPRITE / SPRITE_SOURCE_TEXELS_PER_METER;
      const half = BIG_SPRITE / 2;
      return [
        name,
        {
          base: BIG_SPRITE - 1,
          colored: [(from - half) * across, (to - half) * across] as const,
          image: courseImageFile(master),
        },
      ] as const;
    }),
  );
  const faces = new Map(
    [...placed.keys()].map((kind) => {
      const laid = d.laidOf(thingName(kind), d.things(kind));
      const picture = { width: laid.width, height: laid.height, pixels: laid.owner.map((k) => (k >= 0 ? 1 : 0)) };
      return [kind, { picture, x: -laid.left / pixel, base: laid.height - 1 - d.groundRow(laid) }] as const;
    }),
  );
  // A window's colors are not drawn: one palette of one color.
  const windowPalette = { name: 'window', colors: [0, ...Array<number>(PENS - 1).fill(0x7fff)] };
  const windows = new Map(
    [...faces].map(([kind, face]) => {
      const name = `${thingName(kind)}-window`;
      const { picture: source, x } = mouthWindow(face.picture, face.x, face.base);
      const grid = partsOnGrid(source, source.pixels, d.texels.across, d.texels.down, source.height - 1);
      const anchor = { x: (x * grid.width) / source.width - 0.5, y: grid.anchorY };
      const master = namedBoardMaster(name, grid, grid.indices, anchor, [windowPalette]);
      return [
        kind,
        {
          name,
          width: source.width,
          height: source.height,
          image: courseImageFile(master),
        },
      ] as const;
    }),
  );
  return {
    faces,
    windows,
    images: [...images.values(), ...windows.values()].map((i) => i.image),
    kinds: new Map(
      [...placed].map(([kind, pieces]) => [
        kind,
        pieces.map((p) => {
          const image = images.get(pieceName(p))!;
          return {
            name: pieceName(p),
            palette: paletteName(p.line),
            across: (p.x + BIG_SPRITE / 2) * pixel,
            groundOffset: -(p.y + image.base + 1) * pixel * PIXEL_ASPECT,
            colored: image.colored,
          };
        }),
      ]),
    ),
  };
}
