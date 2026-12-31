import { rgb555LinearChannel } from '../../src/image/image-filter.js';
import {
  SKY_HEIGHT,
  SKY_PALETTES,
  SKY_PICTURE_FORMAT,
  SKY_TILE_SIZE,
  type SkyPictureDocument,
  type SkyPlaneDocument,
} from '../../src/image/sky-picture.js';

/** The entries of one palette. */
const ENTRIES = 16;
/** The starts the palettes are sought from where the colors do not all fit. */
const STARTS = 6;
/** The rounds one start takes at most to settle. */
const ROUNDS = 40;

/** Each color's place where equal distances look alike: OKLab, its two hues' axes doubled. */
function seen(color: number): readonly [number, number, number] {
  const [r, g, b] = [10, 5, 0].map((shift) => rgb555LinearChannel((color >> shift) & 31)) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    2 * (1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s),
    2 * (0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s),
  ];
}

/**
 * One tile's colors, by their numbers among the sky's, and the pixels of each. A color of a sky with other palettes is
 * one in each: its own, then each other's.
 */
interface TileColors {
  readonly colors: readonly number[];
  readonly pixels: readonly number[];
}

/** The palettes that hold every tile's colors whole, the most colored tiles first, each where most is held; or null. */
function wholePalettes(tiles: readonly TileColors[], inks: number): number[][] | null {
  const palettes: Set<number>[] = [];
  for (const { colors } of [...tiles].sort((a, b) => b.colors.length - a.colors.length)) {
    if (colors.length > inks) return null;
    let best: Set<number> | null = null,
      held = -1;
    for (const palette of palettes) {
      const shared = colors.filter((c) => palette.has(c)).length;
      if (palette.size + colors.length - shared <= inks && shared > held) [best, held] = [palette, shared];
    }
    if (!best) palettes.push((best = new Set()));
    for (const c of colors) best.add(c);
  }
  return palettes.length <= SKY_PALETTES ? palettes.map((p) => [...p]) : null;
}

/**
 * The palettes, `SKY_PALETTES` at most of `inks` of the plane's colors at most, whose tiles, each in the one that suits it
 * best, lie nearest their own colors: the least sum over pixels of the squared distance (`far`) to the nearest color in
 * the tile's palette. Where not every color fits, palettes are added at the tiles worst served and tiles and palettes
 * settled in turn, from several starts, the best kept.
 */
function choosePalettes(
  tiles: readonly TileColors[],
  far: readonly Float64Array[],
  inks: number,
): readonly (readonly number[])[] {
  const whole = wholePalettes(tiles, inks);
  if (whole) return whole;
  const count = far.length;
  /** The `inks` colors nearest `members`' together: added one by one, then exchanged while that brings them nearer. */
  const choose = (members: readonly TileColors[]): number[] => {
    const weight = new Float64Array(count);
    for (const { colors, pixels } of members) colors.forEach((c, i) => (weight[c]! += pixels[i]!));
    const used = [...weight.keys()].filter((c) => weight[c]!);
    if (used.length <= inks) return used;
    /** The color that serves best beside those already `near`, and the distance left. */
    const add = (near: Float64Array) => {
      let best = 0,
        least = Infinity;
      for (const k of used) {
        let left = 0;
        for (const c of used) left += weight[c]! * Math.min(near[c]!, far[c]![k]!);
        if (left < least) [best, least] = [k, left];
      }
      return [best, least] as const;
    };
    const kept: number[] = [];
    const nearest = (but: number) => {
      const near = new Float64Array(count).fill(1e9);
      kept.forEach((k, i) => {
        if (i !== but) for (const c of used) near[c] = Math.min(near[c]!, far[c]![k]!);
      });
      return near;
    };
    let cost = Infinity;
    while (kept.length < inks) {
      const [k, left] = add(nearest(-1));
      kept.push(k);
      cost = left;
    }
    for (let better = true; better;) {
      better = false;
      for (let i = 0; i < inks; i++) {
        const [k, left] = add(nearest(i));
        if (left < cost - 1e-12) [kept[i], cost, better] = [k, left, true];
      }
    }
    return kept;
  };
  const costOf = ({ colors, pixels }: TileColors, palette: readonly number[]) => {
    let cost = 0;
    for (let i = 0; i < colors.length; i++) {
      const row = far[colors[i]!]!;
      let least = Infinity;
      for (const k of palette) if (row[k]! < least) least = row[k]!;
      cost += pixels[i]! * least;
    }
    return cost;
  };
  const serve = (palettes: readonly (readonly number[])[]) =>
    tiles.map((tile) => {
      let of = 0,
        cost = Infinity;
      palettes.forEach((palette, i) => {
        const c = costOf(tile, palette);
        if (c < cost) [of, cost] = [i, c];
      });
      return { of, cost };
    });
  const sum = (served: readonly { readonly cost: number }[]) => served.reduce((total, { cost }) => total + cost, 0);
  let best: number[][] = [],
    least = Infinity;
  for (let start = 0; start < STARTS; start++) {
    const palettes = [choose(tiles)];
    let served = serve(palettes);
    while (palettes.length < SKY_PALETTES) {
      // The worst served tile, and on later starts one further down the order.
      const worst = [...served.keys()].sort((a, b) => served[b]!.cost - served[a]!.cost || a - b);
      if (!served[worst[0]!]!.cost) break;
      const added = worst[(start * 7 * palettes.length) % Math.max(1, tiles.length >> 2)]!;
      palettes.push(choose([tiles[served[added]!.cost ? added : worst[0]!]!]));
      served = serve(palettes);
    }
    for (let round = 0, before = Infinity; round < ROUNDS && sum(served) < before - 1e-12; round++) {
      before = sum(served);
      const settled = palettes.map((_, i) => {
        const members = tiles.filter((_, t) => served[t]!.of === i);
        if (members.length) return choose(members);
        const worst = served.reduce((a, { cost }, t) => (cost > served[a]!.cost ? t : a), 0);
        return choose([tiles[worst]!]);
      });
      const next = serve(settled);
      if (sum(next) >= before) break;
      palettes.splice(0, palettes.length, ...settled);
      served = next;
    }
    if (sum(served) < least - 1e-12) [best, least] = [palettes, sum(served)];
    if (!least) break;
  }
  return best;
}

/** One plane's pixels, `width` a line, RGB555 or `CLEAR`. */
export interface PlanePixels {
  readonly width: number;
  readonly pixels: ArrayLike<number>;
}
/** A sky's two planes' pixels, the front's `CLEAR` where the back shows. */
export interface SkyPixels {
  readonly back: PlanePixels;
  readonly front: PlanePixels;
}

/** A front plane's pixel that shows the back. */
export const CLEAR = -1;

/**
 * Draw one plane: at most 16 palettes of its own colors (`choosePalettes`), 16 a palette, or 15 after slot 0 where some
 * pixel is `CLEAR` or `clear` says one may be; each pixel its color or the nearest its tile's palette holds. No color is
 * mixed or made; identical patterns are saved once. `others` are the same plane's pixels in the sky's other palettes,
 * clear where it is: a pixel is one color in all of them at once, so they share its tiles, and `palettes` are each
 * other's. `changed` counts the pixels whose color changed.
 */
function drawPlane(
  { width, pixels }: PlanePixels,
  others: readonly PlanePixels[],
  clear: boolean,
): { plane: SkyPlaneDocument; palettes: SkyPlaneDocument['palettes'][]; changed: number } {
  const looks = [pixels, ...others.map((other) => other.pixels)];
  if (others.some((other) => other.width !== width || other.pixels.length !== pixels.length))
    throw new RangeError("A sky's palettes color one picture: its planes are one size in all");
  const columns = width / SKY_TILE_SIZE;
  if (!Number.isInteger(columns) || pixels.length !== width * SKY_HEIGHT)
    throw new RangeError(`A sky's plane is whole tiles wide and ${SKY_HEIGHT} lines high`);
  if (!clear && Array.prototype.includes.call(pixels, CLEAR)) throw new RangeError("A sky's back plane is opaque");
  const slot0 = clear ? 1 : 0;
  // Each pixel's color, its number among the plane's in their order, or `CLEAR`.
  const keys = Array.from({ length: pixels.length }, (_, i) => looks.map((look) => look[i]!).join());
  const colors = [...new Set(keys)]
    .map((key) => key.split(',').map(Number))
    .filter((inks) => {
      if (inks.some((c) => c === CLEAR) && inks.some((c) => c !== CLEAR))
        throw new RangeError("A sky's front plane is clear at the same pixels in all its palettes");
      return inks[0] !== CLEAR;
    })
    .sort((a, b) => a.reduce((order, c, k) => order || c - b[k]!, 0));
  const number = new Map(colors.map((inks, i) => [inks.join(), i]));
  const numbers = keys.map((key) => number.get(key) ?? CLEAR);
  const texels = Array.from({ length: pixels.length / SKY_TILE_SIZE ** 2 }, (_, t) => {
    const top = Math.floor(t / columns) * SKY_TILE_SIZE,
      left = (t % columns) * SKY_TILE_SIZE;
    return Array.from(
      { length: SKY_TILE_SIZE ** 2 },
      (_, i) => numbers[(top + Math.floor(i / SKY_TILE_SIZE)) * width + left + (i % SKY_TILE_SIZE)]!,
    );
  });
  const places = colors.map((inks) => inks.map(seen));
  const far = places.map((a) =>
    Float64Array.from(places, (b) =>
      a.reduce((sum, [l, m, n], k) => sum + (l - b[k]![0]) ** 2 + (m - b[k]![1]) ** 2 + (n - b[k]![2]) ** 2, 0),
    ),
  );
  const tiles = texels.map((tile): TileColors => {
    const uses = new Map<number, number>();
    for (const color of tile) if (color >= 0) uses.set(color, (uses.get(color) ?? 0) + 1);
    return { colors: [...uses.keys()], pixels: [...uses.values()] };
  });
  const palettes = choosePalettes(
    tiles.filter((tile) => tile.colors.length),
    far,
    ENTRIES - slot0,
  ).map((palette) => [...palette].sort((a, b) => a - b));
  const patterns = new Map<string, number>(),
    saved: { indices: number[] }[] = [];
  let changed = 0;
  const bound = texels.map((tile, t): [number, number] => {
    // The palette nearest the tile's colors, and each color's slot in it.
    let best = 0,
      least = Infinity,
      slots = new Map<number, number>();
    if (tiles[t]!.colors.length)
      palettes.forEach((palette, id) => {
        let cost = 0;
        const at = new Map<number, number>();
        tiles[t]!.colors.forEach((c, i) => {
          const slot = palette.reduce((a, k, s) => (far[c]![k]! < far[c]![palette[a]!]! ? s : a), 0);
          at.set(c, slot);
          cost += tiles[t]!.pixels[i]! * far[c]![palette[slot]!]!;
        });
        if (cost < least) [best, least, slots] = [id, cost, at];
      });
    tiles[t]!.colors.forEach((c, i) => {
      if (palettes[best]![slots.get(c)!] !== c) changed += tiles[t]!.pixels[i]!;
    });
    const indices = tile.map((color) => (color < 0 ? 0 : slot0 + slots.get(color)!));
    const key = indices.join();
    if (!patterns.has(key)) {
      patterns.set(key, saved.length);
      saved.push({ indices });
    }
    return [patterns.get(key)!, best];
  });
  /** The palettes as look `k` colors them. */
  const palettesOf = (k: number) =>
    (palettes.length ? palettes : [[]]).map((palette) => {
      const entries = Array<number>(ENTRIES).fill(0);
      palette.forEach((color, i) => (entries[slot0 + i] = colors[color]![k]!));
      return entries;
    });
  const plane: SkyPlaneDocument = {
    columns,
    patterns: saved,
    palettes: palettesOf(0),
    tiles: bound,
  };
  return { plane, palettes: others.map((_, k) => palettesOf(k + 1)), changed };
}

/** Draw sky `name` from its two planes' pixels (`drawPlane`), and from theirs in each of its other `palettes`. */
export function drawSkyPicture(
  name: string,
  { back, front }: SkyPixels,
  palettes: ReadonlyMap<string, SkyPixels> = new Map(),
): { readonly document: SkyPictureDocument; readonly changed: number } {
  const others = [...palettes.values()];
  const behind = drawPlane(
      back,
      others.map((other) => other.back),
      false,
    ),
    before = drawPlane(
      front,
      others.map((other) => other.front),
      true,
    );
  return {
    document: {
      format: SKY_PICTURE_FORMAT,
      version: 2,
      name,
      back: behind.plane,
      front: before.plane,
      ...(palettes.size && {
        palettes: Object.fromEntries(
          [...palettes.keys()].map((palette, k) => [
            palette,
            { back: behind.palettes[k]!, front: before.palettes[k]! },
          ]),
        ),
      }),
    },
    changed: behind.changed + before.changed,
  };
}

/** A back plane of one color a line, one tile wide. */
export const linesPlane = (lines: ArrayLike<number>): PlanePixels => ({
  width: SKY_TILE_SIZE,
  pixels: Array.from(lines).flatMap((color) => Array<number>(SKY_TILE_SIZE).fill(color)),
});
