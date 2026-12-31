/**
 * An original's background laid into one sky ([Original road data](../../../docs/originals/README.md#sky-baking)): each
 * band a whole number of its pictures a turn, scaled alike across and down, laid in the original's order over the sky's
 * ramp, its back plane, the bands the plane before it.
 */
import { SKY_HEIGHT, type SkyPictureDocument } from '../../../src/image/sky-picture.js';
import { CLEAR, drawSkyPicture, linesPlane } from '../../graphics/sky-planes.js';
import { chosenGrid } from './pixel-grid.js';
import { CAMERA_DEFINITION } from '../../../src/view/camera-definition.js';
import { skyBelow, skyGrounds, type SkyGround, type SkyGroundCourse } from './sky-ground.js';

/** A layer's pixel that shows nothing. */
export const TRANSPARENT = -1;

/** The published sky: 94 × 40 tiles, its horizon between rows 319 and 320. */
export const SKY_WIDTH = 1504;
export const SKY_HORIZON = 320;
/** The sky's period at this game's focal length, degrees: a turn of its width, 1504 pixels at 240 a radian (359.04°). */
const SKY_PERIOD = ((SKY_WIDTH / CAMERA_DEFINITION.focalLength) * 180) / Math.PI;

/**
 * The copies of a band's picture `width` pixels wide that make a turn of the sky: the whole number whose scale, the sky's
 * width over the copies' pixels, lies nearest its own size (least |log scale|), the more copies where two lie as near.
 */
function bandCopies(width: number): number {
  if (!(width > 0)) throw new Error(`A band's picture is ${width} pixels wide`);
  const away = (n: number) => Math.abs(Math.log(SKY_WIDTH / (n * width)));
  let n = Math.max(1, Math.floor(SKY_WIDTH / width));
  while (away(n + 1) <= away(n)) n++;
  while (n > 1 && away(n - 1) < away(n)) n--;
  return n;
}

/** A band's pixels a turn: its copies' (`bandCopies`). */
export const bandTurn = (width: number) => bandCopies(width) * width;

/** A band's scale, across and down: the sky's width over its pixels a turn. */
export const bandScale = (width: number) => SKY_WIDTH / bandTurn(width);

/**
 * A Section's sky's yaw origin, degrees: its picture's, `origin`, where its original shows it, and the road's turn from
 * there to the Section's start, `turn` degrees, continued from Section to Section, so that the sky never jumps at a
 * border; taken by the sky's period only where it would leave the format's ±360°, which moves the picture by a whole
 * width.
 */
export function sectionYawOrigin(origin: number, turn: number): number {
  let yaw = origin + turn;
  while (yaw > 360) yaw -= SKY_PERIOD;
  while (yaw < -360) yaw += SKY_PERIOD;
  return yaw;
}

/**
 * Where each of a course's sky knots, in order along it, shows its facing band's picture (`picture`, its colors aside):
 * its own place, `s`, or, where the knot before shows the same facing picture and only its other bands or its colors
 * change, that knot's, so that a picture faces once, where its original shows it, and goes on facing so
 * (`sectionYawOrigin`).
 */
export function pictureShown<K extends { readonly s: number }>(
  knots: readonly K[],
  picture: (knot: K) => string,
): (K & { readonly shown: number })[] {
  let shown = 0;
  return knots.map((k, i) => {
    if (i === 0 || picture(k) !== picture(knots[i - 1]!)) shown = k.s;
    return { ...k, shown };
  });
}

/**
 * A published sky's yaw origin, degrees, where the road vanishes at the original's heading 0 at its facing band's column
 * `back` of its pixels a turn, `backWidth` (`bandTurn`): that column shown at this game's camera's centre.
 */
export const skyYawOrigin = (back: number, backWidth: number) =>
  ((SKY_WIDTH - ((back * SKY_WIDTH) / backWidth - CAMERA_DEFINITION.centerX)) / CAMERA_DEFINITION.focalLength) *
  (180 / Math.PI);

/**
 * A layer: RGB555 pixels row by row, `width` a row (`TRANSPARENT` where none), its bottom row `bottom` rows below the
 * horizon (0 the first row below it).
 */
export interface SkyLayer {
  readonly width: number;
  readonly pixels: Int32Array;
  readonly bottom: number;
}

/**
 * A band as the sky lays it: a layer and its column the original shows at the screen's middle at its heading 0
 * (`middle`), which places it against the others.
 */
export interface SkyBand extends SkyLayer {
  readonly middle: number;
}

/**
 * What an original gives for one sky: its bands in the order it draws them, the first drawn first (none where it shows
 * only its ramp); the band that faces the sky (`facing`), whose `middle` the sky's yaw origin shows (`skyYawOrigin`); and
 * its ramp.
 */
export interface SkyBands {
  readonly layers: readonly SkyBand[];
  readonly facing: number;
  /** The ramp: RGB555 of each row up from the horizon (0 the row just above it), the last for every row above. */
  readonly ramp: { readonly rows: readonly number[] };
}

/**
 * The original's row each of the sky's rows shows at `down` of its rows a row, by chosen lines each way from the horizon
 * over the original's rows `row` gives (each `width` pixels): as many of them as the nearest whole number gives 320 of,
 * one more where they give fewer, the 320 nearest the horizon kept; the original's rows counted down from the first
 * below the horizon (−1 the first above it).
 */
function skyRows(down: number, width: number, row: (r: number) => ArrayLike<number>): Int32Array {
  const lines = (top: number, count: number) => {
    const pixels = new Int32Array(width * count);
    for (let j = 0; j < count; j++) pixels.set(row(top + j), j * width);
    return chosenGrid(pixels, width, 1, down).rows;
  };
  const nearest = Math.round(SKY_HORIZON / down);
  const count = lines(0, nearest).length >= SKY_HORIZON ? nearest : nearest + 1;
  const [above, below] = [lines(-count, count), lines(0, count)];
  if (above.length < SKY_HORIZON || below.length < SKY_HORIZON) throw new Error(`A sky's half is ${SKY_HORIZON} rows`);
  const rows = new Int32Array(SKY_HEIGHT);
  above.slice(above.length - SKY_HORIZON).forEach((r, y) => (rows[y] = r - count));
  below.slice(0, SKY_HORIZON).forEach((r, y) => (rows[SKY_HORIZON + y] = r));
  return rows;
}

/** The color a line uses most; of colors used alike, the first along it. */
function mostUsed(line: Int32Array): number {
  const uses = new Map<number, number>();
  for (const color of line) uses.set(color, (uses.get(color) ?? 0) + 1);
  return [...uses].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

/** A sky row a band does not show: beyond every band's rows. */
const NO_ROW = 2 ** 30;

/**
 * A band's original rows, counted down from the first below the horizon: its first (`top`) and its last (`bottom`).
 */
const bandRows = (layer: SkyLayer) => ({
  top: layer.bottom - layer.pixels.length / layer.width + 1,
  bottom: layer.bottom,
});

/**
 * The order the sky places its bands in and where each is based ([Sky
 * baking](../../../docs/originals/README.md#sky-baking)): nearest the horizon first; a band that touches a band placed
 * before it in the original's rows (the one's last row the row before the other's first) based on that band's edge as
 * placed, any other on the horizon. Each entry the band's index and the band it touches, or null.
 */
function bandBases(layers: readonly SkyLayer[]) {
  const rows = layers.map(bandRows);
  const distance = ({ top, bottom }: { top: number; bottom: number }) =>
    bottom < -1 ? -1 - bottom : top > 0 ? top : 0;
  const order = layers.map((_, k) => k).sort((a, b) => distance(rows[a]!) - distance(rows[b]!) || a - b);
  const placed: number[] = [];
  return order.map((k) => {
    const { top, bottom } = rows[k]!;
    const astride = top <= 0 && bottom >= -1;
    const on = astride
      ? null
      : (placed.find((j) => rows[j]!.top === bottom + 1 || rows[j]!.bottom + 1 === top) ?? null);
    placed.push(k);
    return { band: k, on };
  });
}

/**
 * Sky `name` laid from `bands` by chosen lines ([Sky baking](../../../docs/originals/README.md#sky-baking)): each
 * band its copies a turn (`bandCopies`) chosen to the sky's 1504 columns and its rows each way from the horizon at its
 * scale (`bandScale`) times its pixels' `aspect`, from the horizon or from the edge of the band it touches as placed
 * (`bandBases`), its `middle` over the facing band's; the ramp's rows at `aspect` alone,
 * `below` every row below the horizon, or where it is null its far view going on below the horizon, each row no band
 * covers its column's row above it; the ramp, then each band over it in its order; drawn in two planes
 * (`drawSkyPicture`), each line's back color the ramp's where it shows, else the line's most used. Returns the sky and
 * how many of its pixels its palettes changed.
 */
function bakeSky(name: string, bands: SkyBands, aspect: number, below: number | null) {
  const { layers, ramp } = bands;
  const wrap = (x: number) => ((x % SKY_WIDTH) + SKY_WIDTH) % SKY_WIDTH;
  const facing = layers[bands.facing];
  const facingMiddle = facing ? facing.middle * bandScale(facing.width) : 0;
  // Each band's picture column at each of the sky's columns, and its row at each of the sky's rows, in the order of
  // their bases.
  const based = new Map<number, { readonly rows: Int32Array }>();
  const laidBands = bandBases(layers).map(({ band, on }) => {
    const layer = layers[band]!;
    const copies = bandCopies(layer.width);
    const height = layer.pixels.length / layer.width;
    const turn = copies * layer.width;
    const tiled = new Int32Array(turn * height);
    for (let y = 0; y < height; y++)
      for (let c = 0; c < copies; c++)
        tiled.set(layer.pixels.subarray(y * layer.width, (y + 1) * layer.width), y * turn + c * layer.width);
    const scale = SKY_WIDTH / turn;
    const columns = chosenGrid(tiled, turn, scale, 1).columns;
    if (columns.length !== SKY_WIDTH) throw new Error(`A band's ${turn} pixels choose ${columns.length} columns`);
    const shift = Math.round(facingMiddle - layer.middle * scale);
    // The original's row r of the band: its row by its bottom, none beyond it.
    const empty = new Int32Array(turn).fill(TRANSPARENT);
    const bandRow = (r: number) => {
      const row = height - 1 - (layer.bottom - r);
      return row >= 0 && row < height ? tiled.subarray(row * turn, (row + 1) * turn) : empty;
    };
    // Based on the horizon, its rows about it; on a band it touches, about the sky's row where that band's edge is.
    const { top, bottom } = bandRows(layer);
    const base = (() => {
      if (on === null) return { y: SKY_HORIZON, r: 0 };
      const other = bandRows(layers[on]!);
      const shown = based.get(on)!.rows;
      if (other.top === bottom + 1) {
        const y = shown.findIndex((r) => r >= other.top && r <= other.bottom);
        return y < 0 ? { y: SKY_HORIZON, r: 0 } : { y, r: other.top };
      }
      let y = SKY_HEIGHT - 1;
      while (y >= 0 && !(shown[y]! >= other.top && shown[y]! <= other.bottom)) y--;
      return y < 0 ? { y: SKY_HORIZON, r: 0 } : { y: y + 1, r: top };
    })();
    const about = skyRows(scale * aspect, turn, (r) => bandRow(base.r + r));
    const rows = new Int32Array(SKY_HEIGHT).fill(NO_ROW);
    for (let y = 0; y < SKY_HEIGHT; y++) {
      const k = y - base.y + SKY_HORIZON;
      if (k >= 0 && k < SKY_HEIGHT) rows[y] = base.r + about[k]!;
    }
    based.set(band, { rows });
    return { band, layer, height, column: (x: number) => columns[wrap(x - shift)]! % layer.width, rows };
  });
  // Laid in the original's order.
  const laid = laidBands.sort((a, b) => a.band - b.band);
  const rampColor = (r: number) => (r < 0 ? ramp.rows[Math.min(ramp.rows.length - 1, -r - 1)]! : (below ?? 0));
  const rampRows = skyRows(aspect, 1, (r) => [rampColor(r)]);
  const colors = new Int32Array(SKY_WIDTH * SKY_HEIGHT),
    front = new Int32Array(SKY_WIDTH * SKY_HEIGHT),
    back = new Uint16Array(SKY_HEIGHT);
  for (let y = 0; y < SKY_HEIGHT; y++) {
    const sky = rampColor(rampRows[y]!);
    for (let x = 0; x < SKY_WIDTH; x++) {
      let color = below === null && y >= SKY_HORIZON ? TRANSPARENT : sky;
      for (const { layer, height, column, rows } of laid) {
        const row = height - 1 - (layer.bottom - rows[y]!);
        if (row < 0 || row >= height) continue;
        const p = layer.pixels[row * layer.width + column(x)]!;
        if (p !== TRANSPARENT) color = p;
      }
      colors[y * SKY_WIDTH + x] = color === TRANSPARENT ? colors[(y - 1) * SKY_WIDTH + x]! : color;
    }
    const line = colors.subarray(y * SKY_WIDTH, (y + 1) * SKY_WIDTH);
    const behind = line.includes(sky) ? sky : mostUsed(line);
    back[y] = behind;
    for (let x = 0; x < SKY_WIDTH; x++) front[y * SKY_WIDTH + x] = line[x] === behind ? CLEAR : line[x]!;
  }
  return drawSkyPicture(name, { back: linesPlane(back), front: { width: SKY_WIDTH, pixels: front } });
}

/**
 * What a conversion's report says of its skies: each band picture's width, its copies a turn and its scale; and of the
 * colors below their horizons ([The color below a sky's
 * horizon](../../../docs/originals/README.md#the-color-below-a-skys-horizon)), the skies whose first showing's sides
 * differ, those over no ground there, and those shown again over another ground.
 */
export class SkyBandsReport {
  /**
   * Whether its skies show their far view below the horizon (`bakeSky`'s `below` null), where the original's planes
   * show through its road's clear pens (K, 2026-12-11), not the farthest ground's color.
   */
  constructor(readonly farView = false) {}

  readonly #widths = new Set<number>();
  readonly #stacked = new Map<string, number>();
  readonly #recolored: { readonly sky: string; readonly pixels: number }[] = [];
  readonly #laid = new Map<string, { readonly bands: SkyBands; readonly aspect: number }>();
  #below: { sidesDiffer: SkyGround[]; noGround: number; reshown: number } | null = null;

  /** Sky `name` laid from `bands` once `write` knows where it shows; a name laid again is the same sky. */
  lay(name: string, bands: () => SkyBands, aspect: number) {
    if (!this.#laid.has(name)) this.#laid.set(name, { bands: bands(), aspect });
  }

  /**
   * Each laid sky baked (`bakeSky`) into `outputs` as `images/<name>.json`, its color below the horizon its farthest ground's
   * where it first shows over `outputs`' courses (`skyGrounds`, `skyBelow`); a sky laid that no course shows is an error.
   */
  write(outputs: { readonly courses: readonly SkyGroundCourse[]; file(place: string, bytes: string): void }) {
    const { first, reshown } = skyGrounds(outputs.courses);
    const below = { sidesDiffer: [] as SkyGround[], noGround: 0, reshown: reshown.size };
    for (const [name, { bands, aspect }] of this.#laid) {
      const ground = first.get(name);
      if (!ground) throw new Error(`No course shows sky ${name}`);
      if (ground.left !== null && ground.right !== null && ground.left !== ground.right) below.sidesDiffer.push(ground);
      if (ground.left === null && ground.right === null) below.noGround++;
      for (const layer of bands.layers) this.#widths.add(layer.width);
      for (const { band, on } of bandBases(bands.layers))
        if (on !== null) {
          const [a, b] = [bandRows(bands.layers[band]!), bandRows(bands.layers[on]!)];
          const key = `${a.top}..${a.bottom} on ${b.top}..${b.bottom}`;
          this.#stacked.set(key, (this.#stacked.get(key) ?? 0) + 1);
        }
      const sky = bakeSky(name, bands, aspect, this.farView ? null : skyBelow(ground, bands.ramp.rows[0]!));
      if (sky.changed) this.#recolored.push({ sky: name, pixels: sky.changed });
      outputs.file(`images/${name}.json`, JSON.stringify(sky.document satisfies SkyPictureDocument));
    }
    this.#below = this.farView ? null : below;
  }

  /** Each width a band was laid at, in order, with its copies a turn and its scale to the thousandth. */
  get bands() {
    return [...this.#widths]
      .sort((a, b) => a - b)
      .map((width) => ({
        width,
        copies: bandCopies(width),
        scale: Math.round(bandScale(width) * 1000) / 1000,
      }));
  }

  /**
   * The pairs of bands laid one on the other (`bandBases`), by their original rows from the horizon, each with the
   * skies that lay it.
   */
  get stacked() {
    return [...this.#stacked].map(([pair, skies]) => ({ pair, skies }));
  }

  /** The skies whose colors one sky's palettes do not all hold, each with how many of its pixels took a near one. */
  get recolored(): readonly { readonly sky: string; readonly pixels: number }[] {
    return this.#recolored;
  }

  /** What `write` found of the colors below the skies' horizons; null before it. */
  get below() {
    const b = this.#below;
    return (
      b && {
        sidesDiffer: b.sidesDiffer.map((g) => ({ course: g.course, section: g.section, s: Math.round(g.s * 10) / 10 })),
        noGround: b.noGround,
        reshown: b.reshown,
      }
    );
  }
}
