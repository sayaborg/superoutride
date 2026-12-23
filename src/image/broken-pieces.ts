import { IndexedPattern } from './indexed-image.js';
import { oncePer } from '../core/once-per.js';
import { castBoardShadow } from './board-shadow.js';
import { SPRITE_SOURCE_TEXELS_PER_METER, type CourseImage, type SpriteLevel } from './sprite.js';

/**
 * The pieces a picture breaks into ([Roadside
 * objects](../../docs/specifications/content-and-gameplay.md#roadside-objects), Stage MO-5): its opaque texels cut into
 * `pieceCount` pieces of about equal size, the same pieces every time. Seeds are chosen farthest first (the first
 * opaque texel in reading order, then each the texel farthest from those chosen, the first of equals); from them the
 * pieces grow over the picture's whole grid, clear texels too, one texel at a time, the smallest growing piece by its
 * opaque texels (the first of equals) until it is larger than the next smallest, each from its oldest texel to its four
 * neighbours: so each piece is one region, and a part of the picture apart from the rest joins the piece that reaches
 * it first.
 */

/** Texels per piece's side: a picture of `t` opaque texels breaks into `t^½ / PIECE_SIDE_TEXELS` pieces, 1 to 8. */
export const PIECE_SIDE_TEXELS = 12;
/** Metres a texel. */
const METRES = 1 / SPRITE_SOURCE_TEXELS_PER_METER;
/** The most pieces a picture breaks into. */
export const MOST_PIECES = 8;

/** How many pieces a picture of `texels` opaque texels breaks into: by its side, 1 to `MOST_PIECES`, at most `texels`. */
export const pieceCount = (texels: number) =>
  Math.min(texels, MOST_PIECES, Math.max(1, Math.round(Math.sqrt(texels) / PIECE_SIDE_TEXELS)));

/**
 * What a piece moves as: its share of the picture's opaque texels, where its base point lies from the picture's
 * (`across` right and `up`, metres) and where its centre (its texels' mean) lies from the picture's centre
 * (`centreAcross`, `centreUp`, metres).
 */
export interface PieceBody {
  readonly share: number;
  readonly across: number;
  readonly up: number;
  readonly centreAcross: number;
  readonly centreUp: number;
}

/**
 * A picture's pieces, in one order: the body each moves as, and the picture it is drawn as (its own texels in its
 * bounding box, in the picture's palettes, standing on its bottom edge at the middle of its columns, casting its shadow
 * as a board does; it does not continue as its picture may).
 */
export interface BrokenPieces {
  readonly bodies: readonly PieceBody[];
  readonly pictures: readonly CourseImage[];
}

/** The opaque texels of a pattern `width` texels wide and `height` high, in reading order, by their offsets in it. */
function opaqueTexels({ width, height, pattern }: Pick<SpriteLevel, 'width' | 'height' | 'pattern'>): number[] {
  const texels: number[] = [];
  for (let y = 0; y < height; y++)
    for (let i = pattern.firstRun(y); i < pattern.firstRun(y + 1); i++)
      for (let x = pattern.runStart(i); x < pattern.runEnd(i); x++) texels.push(y * width + x);
  return texels;
}

/** The mean column and row of `texels` in a picture `width` texels wide. */
function centreOf(texels: readonly number[], width: number): { readonly x: number; readonly y: number } {
  let [x, y] = [0, 0];
  for (const t of texels) {
    x += t % width;
    y += Math.floor(t / width);
  }
  return { x: x / texels.length, y: y / texels.length };
}

/** How high the centre of `image` (its opaque texels' mean) lies over its base point, metres. */
export const centreHeight = oncePer((image: CourseImage): number => {
  const texels = opaqueTexels(image.levels[0]!);
  return texels.length ? (image.anchorY - centreOf(texels, image.width).y) / SPRITE_SOURCE_TEXELS_PER_METER : 0;
});

/** `count` of `texels`, the first and then each the farthest from those chosen, the first of equals. */
function farthestTexels(texels: readonly number[], width: number, count: number): number[] {
  const xs = Int32Array.from(texels, (t) => t % width),
    ys = Int32Array.from(texels, (t) => Math.floor(t / width));
  // Each texel's squared distance to the nearest chosen.
  const nearest = new Float64Array(texels.length).fill(Infinity);
  const chosen = [0];
  while (chosen.length < count) {
    const last = chosen.at(-1)!;
    let farthest = 0;
    for (let i = 0; i < nearest.length; i++) {
      nearest[i] = Math.min(nearest[i]!, (xs[i]! - xs[last]!) ** 2 + (ys[i]! - ys[last]!) ** 2);
      if (nearest[i]! > nearest[farthest]!) farthest = i;
    }
    chosen.push(farthest);
  }
  return chosen.map((i) => texels[i]!);
}

/** The opaque texels of each piece grown from `seeds` over the grid of `level`, the smallest growing piece first. */
function growPieces({ width, height, pattern }: SpriteLevel, seeds: readonly number[]): number[][] {
  const taken = new Uint8Array(width * height);
  for (const t of seeds) taken[t] = 1;
  // A texel's first neighbour not taken; -1 for none.
  const freeNeighbour = (t: number) => {
    const x = t % width;
    if (t >= width && !taken[t - width]) return t - width;
    if (x > 0 && !taken[t - 1]) return t - 1;
    if (x < width - 1 && !taken[t + 1]) return t + 1;
    if (t + width < taken.length && !taken[t + width]) return t + width;
    return -1;
  };
  // A piece's texels, in the order it took them, the oldest that may have a free neighbour, and how many are opaque.
  const pieces = seeds.map((t) => ({ texels: [t], oldest: 0, size: 1 }));
  for (let growing = pieces; growing.length;) {
    // The smallest, the first of equals, and the size of the next smallest.
    let piece = growing[0]!,
      next = Infinity;
    for (const other of growing)
      if (other.size < piece.size) [piece, next] = [other, piece.size];
      else if (other !== piece) next = Math.min(next, other.size);
    while (piece.size <= next && piece.oldest < piece.texels.length) {
      const t = freeNeighbour(piece.texels[piece.oldest]!);
      if (t < 0) piece.oldest++;
      else {
        taken[t] = 1;
        piece.texels.push(t);
        if (pattern.indexAt(t)) piece.size++;
      }
    }
    if (piece.oldest === piece.texels.length) growing = growing.filter((other) => other !== piece);
  }
  return pieces.map(({ texels }) => texels.filter((t) => pattern.indexAt(t)));
}

/** The picture `name` of the `texels` of `image` alone, in their bounding box, and the box's first column and row. */
function cutOut(image: CourseImage, texels: readonly number[], name: string) {
  const { width: across, pattern, paletteRgb555 } = image.levels[0]!;
  let [left, top, right, bottom] = [Infinity, Infinity, 0, 0];
  for (const t of texels) {
    const [x, y] = [t % across, Math.floor(t / across)];
    [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
  }
  const [width, height] = [right - left + 1, bottom - top + 1];
  const indices = new Uint8Array(width * height);
  for (const t of texels) indices[(Math.floor(t / across) - top) * width + (t % across) - left] = pattern.indexAt(t);
  const size = { width, height, anchorX: (width - 1) / 2, anchorY: height - 0.5 };
  const frame = Object.freeze({ ...size, pattern: new IndexedPattern(width, height, indices) });
  const picture: CourseImage = Object.freeze({
    name,
    ...size,
    worldWidthMeters: width * METRES,
    defaultPalette: image.defaultPalette,
    palettes: image.palettes,
    levels: Object.freeze([Object.freeze({ ...frame, paletteRgb555, shadow: castBoardShadow(frame) })]),
  });
  return { picture, left, top };
}

/** The pieces `image` breaks into, cut once for each image. */
export const brokenPieces = oncePer((image: CourseImage): BrokenPieces => {
  const level = image.levels[0]!,
    { width } = level;
  const texels = opaqueTexels(level);
  if (!texels.length) throw new RangeError(`${image.name} has no opaque texel to break`);
  const centre = centreOf(texels, width);
  const pieces = growPieces(level, farthestTexels(texels, width, pieceCount(texels.length))).map((mine, k) => {
    const { picture, left, top } = cutOut(image, mine, `${image.name}-piece${k + 1}`);
    const own = centreOf(mine, width);
    const body = Object.freeze({
      share: mine.length / texels.length,
      across: (left + picture.anchorX - level.anchorX) * METRES,
      up: (level.anchorY - (top + picture.anchorY)) * METRES,
      centreAcross: (own.x - centre.x) * METRES,
      centreUp: (centre.y - own.y) * METRES,
    });
    return { body, picture };
  });
  return Object.freeze({
    bodies: Object.freeze(pieces.map(({ body }) => body)),
    pictures: Object.freeze(pieces.map(({ picture }) => picture)),
  });
});
