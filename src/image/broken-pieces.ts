import { IndexedPattern } from './indexed-image.js';
import { castBoardShadow } from './board-shadow.js';
import { SPRITE_SOURCE_TEXELS_PER_METER, type CourseImage } from './sprite.js';

/**
 * The pieces a picture breaks into ([Roadside objects](../../docs/content-and-gameplay.md#roadside-objects), Stage
 * MO-5): its opaque texels cut into `pieceCount` pieces of about equal size, the same pieces every time. Seeds are
 * chosen farthest first (the first opaque texel in reading order, then each the texel farthest from those chosen, the
 * first of equals); from them the pieces grow over the picture's whole grid, clear texels too, one texel at a time, the
 * smallest growing piece by its opaque texels (the first of equals) until it is larger than the next smallest, each
 * from its oldest texel to its four neighbours: so each piece is one region, and a part of the picture apart from the
 * rest joins the piece that reaches it first.
 */

/** Texels per piece's side: a picture of `t` opaque texels breaks into `t^½ / PIECE_SIDE_TEXELS` pieces, 1 to 8. */
export const PIECE_SIDE_TEXELS = 12;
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
 * One piece: the body it moves as and the picture it is drawn as (its own texels in its bounding box, in the picture's
 * palettes, standing on its bottom edge at the middle of its columns, casting its shadow as a board does).
 */
export interface BrokenPiece {
  readonly body: PieceBody;
  readonly picture: CourseImage;
}

const cut = new WeakMap<CourseImage, readonly BrokenPiece[]>();

const centres = new WeakMap<CourseImage, number>();

/** How high the centre of `image` (its opaque texels' mean) lies over its base point, metres. */
export function centreHeight(image: CourseImage): number {
  let up = centres.get(image);
  if (up === undefined) {
    const { pattern } = image.levels[0]!;
    let [sum, count] = [0, 0];
    for (let y = 0; y < image.height; y++)
      for (let i = pattern.firstRun(y); i < pattern.firstRun(y + 1); i++) {
        const n = pattern.runEnd(i) - pattern.runStart(i);
        [sum, count] = [sum + n * y, count + n];
      }
    centres.set(image, (up = count ? (image.anchorY - sum / count) / SPRITE_SOURCE_TEXELS_PER_METER : 0));
  }
  return up;
}

/** The pieces `image` breaks into, cut once for each image. */
export function brokenPieces(image: CourseImage): readonly BrokenPiece[] {
  let pieces = cut.get(image);
  if (!pieces) cut.set(image, (pieces = cutPieces(image)));
  return pieces;
}

function cutPieces(image: CourseImage): readonly BrokenPiece[] {
  const { width, height, pattern } = image.levels[0]!;
  const found: number[] = [];
  for (let y = 0; y < height; y++)
    for (let i = pattern.firstRun(y); i < pattern.firstRun(y + 1); i++)
      for (let x = pattern.runStart(i); x < pattern.runEnd(i); x++) found.push(y * width + x);
  if (!found.length) throw new RangeError(`${image.name} has no opaque texel to break`);
  const opaque = Int32Array.from(found);
  const xs = opaque.map((t) => t % width),
    ys = opaque.map((t) => Math.floor(t / width));
  const count = pieceCount(opaque.length);
  // The seeds, farthest first, by their indices among the opaque texels.
  const chosen = [0];
  const nearest = new Float64Array(opaque.length).fill(Infinity);
  for (;;) {
    const [sx, sy] = [xs[chosen.at(-1)!]!, ys[chosen.at(-1)!]!];
    let far = 0;
    for (let i = 0; i < opaque.length; i++) {
      nearest[i] = Math.min(nearest[i]!, (xs[i]! - sx) ** 2 + (ys[i]! - sy) ** 2);
      if (nearest[i]! > nearest[far]!) far = i;
    }
    if (chosen.length === count) break;
    chosen.push(far);
  }
  const seeds = chosen.map((i) => opaque[i]!);
  // The pieces grown from them, the smallest first.
  const owner = new Int16Array(width * height).fill(-1);
  const isOpaque = new Uint8Array(width * height);
  for (const t of opaque) isOpaque[t] = 1;
  const queues = seeds.map((t) => [t]);
  const heads = seeds.map(() => 0);
  const sizes = seeds.map(() => 1);
  seeds.forEach((t, k) => (owner[t] = k));
  const open = (n: number) => owner[n] === -1;
  const free = (t: number) => {
    const x = t % width;
    if (t >= width && open(t - width)) return t - width;
    if (x > 0 && open(t - 1)) return t - 1;
    if (x < width - 1 && open(t + 1)) return t + 1;
    if (t + width < width * height && open(t + width)) return t + width;
    return -1;
  };
  for (;;) {
    // The smallest growing piece grows until it is larger than the next smallest.
    let k = -1;
    for (let j = 0; j < seeds.length; j++) if (heads[j]! < queues[j]!.length && (k < 0 || sizes[j]! < sizes[k]!)) k = j;
    if (k < 0) break;
    let next = Infinity;
    for (let j = 0; j < seeds.length; j++)
      if (j !== k && heads[j]! < queues[j]!.length) next = Math.min(next, sizes[j]!);
    while (sizes[k]! <= next && heads[k]! < queues[k]!.length) {
      const n = free(queues[k]![heads[k]!]!);
      if (n < 0) heads[k]!++;
      else {
        owner[n] = k;
        sizes[k]! += isOpaque[n]!;
        queues[k]!.push(n);
      }
    }
  }
  // Each piece's picture and places, metres, from the picture's base point and centre.
  const metre = 1 / SPRITE_SOURCE_TEXELS_PER_METER;
  const meanX = xs.reduce((sum, x) => sum + x, 0) / opaque.length;
  const meanY = ys.reduce((sum, y) => sum + y, 0) / opaque.length;
  const base = image.levels[0]!;
  const owned: number[][] = seeds.map(() => []);
  for (const t of opaque) owned[owner[t]!]!.push(t);
  return Object.freeze(
    owned.map((mine, k) => {
      let [left, top, right, bottom, sumX, sumY] = [width, height, 0, 0, 0, 0];
      for (const t of mine) {
        const [x, y] = [t % width, Math.floor(t / width)];
        [left, right, top, bottom] = [Math.min(left, x), Math.max(right, x), Math.min(top, y), Math.max(bottom, y)];
        [sumX, sumY] = [sumX + x, sumY + y];
      }
      const [w, h] = [right - left + 1, bottom - top + 1];
      const indices = new Uint8Array(w * h);
      for (const t of mine) indices[(Math.floor(t / width) - top) * w + (t % width) - left] = pattern.indexAt(t);
      const frame = Object.freeze({
        width: w,
        height: h,
        anchorX: (w - 1) / 2,
        anchorY: h - 0.5,
        pattern: new IndexedPattern(w, h, indices),
      });
      const picture: CourseImage = Object.freeze({
        ...image,
        name: `${image.name}-piece${k + 1}`,
        width: w,
        height: h,
        anchorX: frame.anchorX,
        anchorY: frame.anchorY,
        worldWidthMeters: w * metre,
        levels: Object.freeze([
          Object.freeze({ ...frame, paletteRgb555: base.paletteRgb555, shadow: castBoardShadow(frame) }),
        ]),
      });
      const body = Object.freeze({
        share: mine.length / opaque.length,
        across: (left + (w - 1) / 2 - base.anchorX) * metre,
        up: (base.anchorY - (top + h - 0.5)) * metre,
        centreAcross: (sumX / mine.length - meanX) * metre,
        centreUp: (meanY - sumY / mine.length) * metre,
      });
      return Object.freeze({ body, picture });
    }),
  );
}
