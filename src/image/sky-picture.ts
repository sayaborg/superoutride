import {
  readArray,
  readDictionary,
  readDocument,
  readNumber,
  readRecord,
  readString,
  requireAdmission,
} from '../core/admission.js';
import { IndexedPattern, readIndexedPalette, readPatternSymbols } from './indexed-image.js';
import { COURSE_PICTURE_AREA, PictureArea } from './picture-area.js';

/** A sky tile's side in pixels, 2^`TILE_SHIFT`. */
const TILE_SHIFT = 4;
export const SKY_TILE_SIZE = 1 << TILE_SHIFT;
const TILE_MASK = SKY_TILE_SIZE - 1;
/** A plane's tile rows, 640 pixels, and the most columns, 4096 pixels. */
const SKY_TILE_ROWS = 40;
const SKY_TILE_COLUMNS = 256;
/** The palettes one plane's tiles choose among, at most. */
export const SKY_PALETTES = 16;
export const SKY_HEIGHT = SKY_TILE_ROWS * SKY_TILE_SIZE;

export const SKY_PICTURE_FORMAT = 'superoutride.sky-picture';

/**
 * One plane of a sky: a map of 16×16 patterns of 4-bit indices, `columns` a row, each tile binding a pattern and one of
 * at most 16 palettes of 16 RGB555 colors.
 */
export interface SkyPlaneDocument {
  readonly columns: number;
  readonly patterns: readonly { readonly indices: readonly number[] }[];
  readonly palettes: readonly (readonly number[])[];
  readonly tiles: readonly (readonly [patternId: number, paletteId: number])[];
}

/**
 * A sky as two planes that turn together: `back`, opaque, its index 0 a color as any other; and before it `front`, whose
 * index 0 shows the back. The front's width is the sky's; the back's goes into it a whole number of times.
 */
export interface SkyPictureDocument {
  readonly format: typeof SKY_PICTURE_FORMAT;
  readonly version: 2;
  readonly name: string;
  readonly back: SkyPlaneDocument;
  readonly front: SkyPlaneDocument;
  /** Optional: the picture's other colors by name, each plane's palettes again in their order; its tiles stay. */
  readonly palettes?: Readonly<Record<string, SkyPalettesDocument>>;
}

/** Each plane's palettes. */
export interface SkyPalettesDocument {
  readonly back: SkyPlaneDocument['palettes'];
  readonly front: SkyPlaneDocument['palettes'];
}

/** A sky's colors: each plane's palettes laid end to end, 16 entries a palette. */
export interface SkyColors {
  readonly back: Uint16Array;
  readonly front: Uint16Array;
}

/** Palettes laid end to end. */
const packed = (palettes: readonly (readonly number[])[]) => Uint16Array.from(palettes.flat());

/** One plane, and its own palettes. */
function readPlane(value: unknown, path: string, opaque: boolean, area: PictureArea) {
  const plane = readRecord(value, path, ['columns', 'patterns', 'palettes', 'tiles']);
  const columns = readNumber(plane.columns, `${path}/columns`, { min: 1, max: SKY_TILE_COLUMNS, integer: true });
  const patterns = readArray(
    plane.patterns,
    `${path}/patterns`,
    (value, path) => {
      const size = SKY_TILE_SIZE * SKY_TILE_SIZE;
      const indices = readPatternSymbols(readRecord(value, path, ['indices']).indices, `${path}/indices`, size);
      area.take(SKY_TILE_SIZE, SKY_TILE_SIZE, path);
      return new IndexedPattern(SKY_TILE_SIZE, SKY_TILE_SIZE, indices);
    },
    { min: 1 },
  );
  const palettes = readArray(plane.palettes, `${path}/palettes`, readIndexedPalette, { min: 1, max: SKY_PALETTES });
  const tiles = readArray(
    plane.tiles,
    `${path}/tiles`,
    (value, path) => {
      const [pattern, palette] = readArray(value, path, (value) => value, { length: 2 });
      return [
        readNumber(pattern, `${path}/0`, { min: 0, max: patterns.length - 1, integer: true }),
        readNumber(palette, `${path}/1`, { min: 0, max: palettes.length - 1, integer: true }),
      ] as const;
    },
    { length: columns * SKY_TILE_ROWS },
  );
  return { plane: new SkyPlane(opaque, columns, patterns, tiles), palettes };
}

/** Admit a saved sky and build its immutable raster reader, its patterns' texels taken from `area`. */
export function compileSkyPicture(value: unknown, area = new PictureArea(COURSE_PICTURE_AREA)): SkyPicture {
  const recolored = value !== null && typeof value === 'object' && 'palettes' in value;
  const document = readDocument(
    value,
    ['format', 'version', 'name', 'back', 'front', ...(recolored ? ['palettes'] : [])],
    SKY_PICTURE_FORMAT,
    2,
  );
  const name = readString(document.name, '/name');
  const back = readPlane(document.back, '/back', true, area),
    front = readPlane(document.front, '/front', false, area);
  requireAdmission(
    front.plane.width % back.plane.width === 0,
    'invalid_value',
    '/back/columns',
    "The back plane's columns go into the front's a whole number of times",
  );
  const palettes = recolored
    ? readDictionary(document.palettes, '/palettes', (value, path) => {
        const named = readRecord(value, path, ['back', 'front']);
        const read = (plane: 'back' | 'front', { length }: { readonly length: number }) =>
          packed(readArray(named[plane], `${path}/${plane}`, readIndexedPalette, { length }));
        return Object.freeze({ back: read('back', back.palettes), front: read('front', front.palettes) });
      })
    : {};
  const own = Object.freeze({ back: packed(back.palettes), front: packed(front.palettes) });
  return new SkyPicture(name, back.plane, front.plane, own, palettes);
}

/** Private packed patterns and tile bindings are borrowed read-only by the raster. */
class SkyPlane {
  readonly width: number;
  readonly #opaque: boolean;
  readonly #columns: number;
  readonly #patterns: readonly IndexedPattern[];
  readonly #tiles: Uint32Array;

  /** Admitted parts alone (`readPlane`). */
  constructor(
    opaque: boolean,
    columns: number,
    patterns: readonly IndexedPattern[],
    tiles: readonly (readonly [patternId: number, paletteId: number])[],
  ) {
    this.#opaque = opaque;
    this.#columns = columns;
    this.width = columns * SKY_TILE_SIZE;
    this.#patterns = patterns;
    this.#tiles = new Uint32Array(tiles.flat());
    Object.freeze(this);
  }

  /**
   * Writes the plane's opaque pixels of one row (`SkyPicture.paintRow`) in `colors`, its palettes laid end to end, each
   * run of pixels of one color filled at once.
   */
  paintRow(
    target: Uint16Array,
    destination: number,
    imageX: number,
    imageY: number,
    width: number,
    step: number,
    colors: Uint16Array,
  ) {
    const tileRow = (imageY >>> TILE_SHIFT) * this.#columns,
      row = imageY & TILE_MASK,
      texels = row << TILE_SHIFT;
    // The first pixel at or past the picture's unwrapped column `c`, settled by the pixels' own expression.
    const pixelAt = (c: number) => {
      let i = Math.max(0, Math.min(width, Math.ceil((c - imageX) / step)));
      while (i > 0 && Math.floor(imageX + (i - 1) * step) >= c) i--;
      while (i < width && Math.floor(imageX + i * step) < c) i++;
      return i;
    };
    const first = Math.floor(imageX),
      last = Math.floor(imageX + (width - 1) * step);
    for (let left = Math.floor(first / SKY_TILE_SIZE) * SKY_TILE_SIZE; left <= last; left += SKY_TILE_SIZE) {
      const column = left / SKY_TILE_SIZE,
        tile = (tileRow + (((column % this.#columns) + this.#columns) % this.#columns)) * 2,
        pattern = this.#patterns[this.#tiles[tile]!]!,
        palette = this.#tiles[tile + 1]! << 4;
      let i = -1;
      for (let x = Math.max(0, first - left); x < SKY_TILE_SIZE && left + x <= last;) {
        const index = pattern.indexAt(texels + x);
        let end = x + 1;
        while (end < SKY_TILE_SIZE && pattern.indexAt(texels + end) === index) end++;
        if (index || this.#opaque) {
          if (i < 0) i = pixelAt(left + x);
          const next = step === 1 ? Math.min(width, i + end - x) : pixelAt(left + end),
            color = colors[palette + index]!;
          while (i < next) target[destination + i++] = color;
        } else i = -1;
        x = end;
      }
    }
  }
}

/** A sky's two planes as one raster. */
export class SkyPicture {
  /** In pixels: its front plane's. */
  readonly width: number;
  readonly height = SKY_HEIGHT;
  readonly #back: SkyPlane;
  readonly #front: SkyPlane;
  readonly #palettes: Readonly<Record<string, SkyColors>>;

  /** Admitted planes alone (`compileSkyPicture`). */
  constructor(
    readonly name: string,
    back: SkyPlane,
    front: SkyPlane,
    /** The colors it is drawn in unless a palette is named. */
    readonly colors: SkyColors,
    palettes: Readonly<Record<string, SkyColors>>,
  ) {
    this.width = front.width;
    this.#back = back;
    this.#front = front;
    this.#palettes = palettes;
    Object.freeze(this);
  }

  /** Its colors in its palette `name`, its own where none is named; null where it has none of that name. */
  colorsOf(name: string | null): SkyColors | null {
    return name === null ? this.colors : Object.hasOwn(this.#palettes, name) ? this.#palettes[name]! : null;
  }

  /**
   * Writes every destination pixel of one row in `colors`, the picture repeating horizontally: pixel `i` shows the picture's column
   * `floor(imageX + i × step)`, `step` at most 1: the back plane's row, then the front's opaque pixels over it.
   */
  paintRow(
    target: Uint16Array,
    destination: number,
    imageX: number,
    imageY: number,
    width: number,
    step = 1,
    colors = this.colors,
  ): void {
    this.#back.paintRow(target, destination, imageX, imageY, width, step, colors.back);
    this.#front.paintRow(target, destination, imageX, imageY, width, step, colors.front);
  }
}
