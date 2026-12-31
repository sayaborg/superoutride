import { readArray, readDocument, readNumber, readRecord, readString, requireAdmission } from '../core/admission.js';
import { IndexedPattern, readIndexedPalette, readPatternSymbols } from './indexed-image.js';
import { COURSE_PICTURE_AREA, PictureArea } from './picture-area.js';
import { readRgb555 } from './rgb555.js';

/** A sky tile's side in pixels, 2^`TILE_SHIFT`. */
const TILE_SHIFT = 4;
export const SKY_TILE_SIZE = 1 << TILE_SHIFT;
const TILE_MASK = SKY_TILE_SIZE - 1;
/** A sky's tile rows, 640 pixels, and the most columns, 4096 pixels. */
const SKY_TILE_ROWS = 40;
const SKY_TILE_COLUMNS = 256;
/** The palettes one sky's tiles choose among, at most. */
export const SKY_PALETTES = 16;
export const SKY_HEIGHT = SKY_TILE_ROWS * SKY_TILE_SIZE;

export const SKY_PICTURE_FORMAT = 'superoutride.sky-picture';

/**
 * A sky as two planes that turn together: `back`, one RGB555 color a line, saved as `[line, color]` where it changes,
 * the first at line 0; and before it a map of 16×16 patterns of 4-bit indices, `columns` a row, each tile binding a
 * pattern and one of at most 16 palettes. Index 0 shows the back plane.
 */
export interface SkyPictureDocument {
  readonly format: typeof SKY_PICTURE_FORMAT;
  readonly version: 1;
  readonly name: string;
  readonly columns: number;
  readonly back: readonly (readonly [line: number, color: number])[];
  readonly patterns: readonly { readonly indices: readonly number[] }[];
  readonly palettes: readonly (readonly number[])[];
  readonly tiles: readonly (readonly [patternId: number, paletteId: number])[];
}

/** The back plane's color on each of the sky's lines, from its saved changes. */
export function readSkyBack(value: unknown, path: string): Uint16Array {
  const changes = readArray(
    value,
    path,
    (value, path) => {
      const [line, color] = readArray(value, path, (value) => value, { length: 2 });
      return [
        readNumber(line, `${path}/0`, { min: 0, max: SKY_HEIGHT - 1, integer: true }),
        readRgb555(color, `${path}/1`),
      ] as const;
    },
    { min: 1 },
  );
  requireAdmission(
    changes.every(([line], i) => (i === 0 ? line === 0 : line > changes[i - 1]![0])),
    'invalid_value',
    path,
    'The back plane begins at line 0 and its changes go down',
  );
  const lines = new Uint16Array(SKY_HEIGHT);
  for (const [line, color] of changes) lines.fill(color, line);
  return lines;
}

/** Admit a saved sky and build its immutable raster reader, its patterns' texels taken from `area`. */
export function compileSkyPicture(value: unknown, area = new PictureArea(COURSE_PICTURE_AREA)): SkyPicture {
  const document = readDocument(
    value,
    ['format', 'version', 'name', 'columns', 'back', 'patterns', 'palettes', 'tiles'],
    SKY_PICTURE_FORMAT,
    1,
  );
  const name = readString(document.name, '/name');
  const columns = readNumber(document.columns, '/columns', { min: 1, max: SKY_TILE_COLUMNS, integer: true });
  const back = readSkyBack(document.back, '/back');
  const patterns = readArray(
    document.patterns,
    '/patterns',
    (value, path) => {
      const size = SKY_TILE_SIZE * SKY_TILE_SIZE;
      const indices = readPatternSymbols(readRecord(value, path, ['indices']).indices, `${path}/indices`, size);
      area.take(SKY_TILE_SIZE, SKY_TILE_SIZE, path);
      return new IndexedPattern(SKY_TILE_SIZE, SKY_TILE_SIZE, indices);
    },
    { min: 1 },
  );
  const palettes = readArray(document.palettes, '/palettes', readIndexedPalette, { min: 1, max: SKY_PALETTES });
  const tiles = readArray(
    document.tiles,
    '/tiles',
    (value, path) => {
      const [pattern, palette] = readArray(value, path, (value) => value, { length: 2 });
      return [
        readNumber(pattern, `${path}/0`, { min: 0, max: patterns.length - 1, integer: true }),
        readNumber(palette, `${path}/1`, { min: 0, max: palettes.length - 1, integer: true }),
      ] as const;
    },
    { length: columns * SKY_TILE_ROWS },
  );
  return new SkyPicture(name, columns, back, patterns, palettes, tiles);
}

/** Private lines, packed patterns, palette table and tile bindings are borrowed read-only by the raster. */
export class SkyPicture {
  /** In pixels: its tile columns times the tile's side. */
  readonly width: number;
  readonly height = SKY_HEIGHT;
  readonly #columns: number;
  readonly #back: Uint16Array;
  readonly #patterns: readonly IndexedPattern[];
  readonly #palettes: Uint16Array;
  readonly #tiles: Uint32Array;

  /** Admitted parts alone (`compileSkyPicture`). */
  constructor(
    readonly name: string,
    columns: number,
    back: Uint16Array,
    patterns: readonly IndexedPattern[],
    palettes: readonly (readonly number[])[],
    tiles: readonly (readonly [patternId: number, paletteId: number])[],
  ) {
    this.#columns = columns;
    this.width = columns * SKY_TILE_SIZE;
    this.#back = back;
    this.#patterns = patterns;
    this.#palettes = new Uint16Array(palettes.length * 16);
    palettes.forEach((palette, id) => this.#palettes.set(palette, id << 4));
    this.#tiles = new Uint32Array(tiles.flat());
    Object.freeze(this);
  }

  /**
   * Writes every destination pixel of one row, the picture repeating horizontally: pixel `i` shows the picture's column
   * `floor(imageX + i × step)`, `step` at most 1. The back plane's line is filled at once, then the opaque runs of the
   * tiles' rows over it, each run of pixels showing one column filled at once.
   */
  paintRow(target: Uint16Array, destination: number, imageX: number, imageY: number, width: number, step = 1): void {
    target.fill(this.#back[imageY]!, destination, destination + width);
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
      for (let run = pattern.firstRun(row); run < pattern.firstRun(row + 1); run++) {
        const end = pattern.runEnd(run);
        let x = Math.max(pattern.runStart(run), first - left);
        if (x >= end) continue;
        let i = pixelAt(left + x);
        for (; x < end && i < width; x++) {
          const color = this.#palettes[palette + pattern.indexAt(texels + x)]!;
          if (step === 1) target[destination + i++] = color;
          else {
            const next = pixelAt(left + x + 1);
            target.fill(color, destination + i, destination + next);
            i = next;
          }
        }
      }
    }
  }
}
