import { rgb555LinearChannel } from '../../src/image/image-filter.js';
import {
  SKY_HEIGHT,
  SKY_PALETTES,
  SKY_PICTURE_FORMAT,
  SKY_TILE_SIZE,
  type SkyPictureDocument,
} from '../../src/image/sky-picture.js';

/** The opaque colors of one palette: its 16 entries less the transparent slot 0. */
const INKS = 15;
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

/** One tile's colors, by their numbers among the sky's, and the pixels of each. */
interface TileColors {
  readonly colors: readonly number[];
  readonly pixels: readonly number[];
}

/** The palettes that hold every tile's colors whole, the most colored tiles first, each where most is held; or null. */
function wholePalettes(tiles: readonly TileColors[]): number[][] | null {
  const palettes: Set<number>[] = [];
  for (const { colors } of [...tiles].sort((a, b) => b.colors.length - a.colors.length)) {
    if (colors.length > INKS) return null;
    let best: Set<number> | null = null,
      held = -1;
    for (const palette of palettes) {
      const shared = colors.filter((c) => palette.has(c)).length;
      if (palette.size + colors.length - shared <= INKS && shared > held) [best, held] = [palette, shared];
    }
    if (!best) palettes.push((best = new Set()));
    for (const c of colors) best.add(c);
  }
  return palettes.length <= SKY_PALETTES ? palettes.map((p) => [...p]) : null;
}

/**
 * The palettes, `SKY_PALETTES` at most of `INKS` of the sky's colors at most, whose tiles, each in the one that suits it
 * best, lie nearest their own colors: the least sum over pixels of the squared distance (`far`) to the nearest color in
 * the tile's palette. Where not every color fits, palettes are added at the tiles worst served and tiles and palettes
 * settled in turn, from several starts, the best kept.
 */
function choosePalettes(tiles: readonly TileColors[], far: readonly Float64Array[]): readonly (readonly number[])[] {
  const whole = wholePalettes(tiles);
  if (whole) return whole;
  const count = far.length;
  /** The `INKS` colors nearest `members`' together: added one by one, then exchanged while that brings them nearer. */
  const choose = (members: readonly TileColors[]): number[] => {
    const weight = new Float64Array(count);
    for (const { colors, pixels } of members) colors.forEach((c, i) => (weight[c]! += pixels[i]!));
    const used = [...weight.keys()].filter((c) => weight[c]!);
    if (used.length <= INKS) return used;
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
    while (kept.length < INKS) {
      const [k, left] = add(nearest(-1));
      kept.push(k);
      cost = left;
    }
    for (let better = true; better;) {
      better = false;
      for (let i = 0; i < INKS; i++) {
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

/**
 * Draw sky `name` from its RGB555 pixels, `width` a line: a pixel of its line's `back` color is the back plane's, every
 * other the tiles', in at most 16 palettes of its own colors (`choosePalettes`), each pixel its color or the nearest its
 * tile's palette holds. No color is mixed or made; identical patterns are saved once. `changed` counts the pixels whose
 * color changed.
 */
export function drawSkyPicture(
  name: string,
  pixels: ArrayLike<number>,
  width: number,
  back: ArrayLike<number>,
): { readonly document: SkyPictureDocument; readonly changed: number } {
  const columns = width / SKY_TILE_SIZE;
  if (!Number.isInteger(columns) || pixels.length !== width * SKY_HEIGHT || back.length !== SKY_HEIGHT)
    throw new RangeError(`A sky is whole tiles wide and ${SKY_HEIGHT} lines high`);
  const texels = Array.from({ length: (pixels.length / SKY_TILE_SIZE ** 2) | 0 }, (_, t) => {
    const top = Math.floor(t / columns) * SKY_TILE_SIZE,
      left = (t % columns) * SKY_TILE_SIZE;
    return Array.from({ length: SKY_TILE_SIZE ** 2 }, (_, i) => {
      const y = top + Math.floor(i / SKY_TILE_SIZE),
        color = pixels[y * width + left + (i % SKY_TILE_SIZE)]!;
      return color === back[y] ? -1 : color;
    });
  });
  const colors = [...new Set(texels.flat())].filter((c) => c >= 0).sort((a, b) => a - b);
  const number = new Map(colors.map((color, i) => [color, i]));
  const places = colors.map(seen);
  const far = places.map((a) =>
    Float64Array.from(places, (b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2),
  );
  const tiles = texels.map((tile): TileColors => {
    const uses = new Map<number, number>();
    for (const color of tile) if (color >= 0) uses.set(number.get(color)!, (uses.get(number.get(color)!) ?? 0) + 1);
    return { colors: [...uses.keys()], pixels: [...uses.values()] };
  });
  const palettes = choosePalettes(
    tiles.filter((tile) => tile.colors.length),
    far,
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
    const indices = tile.map((color) => (color < 0 ? 0 : 1 + slots.get(number.get(color)!)!));
    const key = indices.join();
    if (!patterns.has(key)) {
      patterns.set(key, saved.length);
      saved.push({ indices });
    }
    return [patterns.get(key)!, best];
  });
  const lines = Array.from(back);
  const document: SkyPictureDocument = {
    format: SKY_PICTURE_FORMAT,
    version: 1,
    name,
    columns,
    back: lines.flatMap((color, line): [number, number][] => (color === lines[line - 1] ? [] : [[line, color]])),
    patterns: saved,
    palettes: (palettes.length ? palettes : [[]]).map((palette) => [
      0,
      ...palette.map((k) => colors[k]!),
      ...Array<number>(INKS - palette.length).fill(0),
    ]),
    tiles: bound,
  };
  return { document, changed };
}
