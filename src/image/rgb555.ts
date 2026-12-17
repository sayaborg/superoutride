import { readNumber } from '../core/admission.js';

const endianProbe = new Uint32Array([0x0a0b0c0d]);

const LITTLE_ENDIAN = new Uint8Array(endianProbe.buffer)[0] === 0x0d;

export function rgba(r: number, g: number, b: number, a = 255): number {
  const rr = clampByte(r);
  const gg = clampByte(g);
  const bb = clampByte(b);
  const aa = clampByte(a);
  return LITTLE_ENDIAN
    ? ((aa << 24) | (bb << 16) | (gg << 8) | rr) >>> 0
    : ((rr << 24) | (gg << 16) | (bb << 8) | aa) >>> 0;
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

export function unpackRgba(color: number): { r: number; g: number; b: number; a: number } {
  if (LITTLE_ENDIAN) {
    return {
      r: color & 0xff,
      g: (color >>> 8) & 0xff,
      b: (color >>> 16) & 0xff,
      a: (color >>> 24) & 0xff,
    };
  }
  return {
    r: (color >>> 24) & 0xff,
    g: (color >>> 16) & 0xff,
    b: (color >>> 8) & 0xff,
    a: color & 0xff,
  };
}

/** Admit an RGB555 color integer. */
export function readRgb555(value: unknown, path: string): number {
  return readNumber(value, path, { min: 0, max: 0x7fff, integer: true });
}

/** Pack the framebuffer's RGBA value into opaque RGB555 storage. */
export function rgbaToRgb555(color: number): number {
  const { r, g, b } = unpackRgba(color);
  const r5 = Math.round((r * 31) / 255);
  const g5 = Math.round((g * 31) / 255);
  const b5 = Math.round((b * 31) / 255);
  return ((r5 << 10) | (g5 << 5) | b5) & 0x7fff;
}

/** Expand RGB555 through the deterministic nearest 8-bit channel representation. */
export function rgb555ToRgba(value: number): number {
  const r5 = (value >>> 10) & 0x1f;
  const g5 = (value >>> 5) & 0x1f;
  const b5 = value & 0x1f;
  return rgba(Math.round((r5 * 255) / 31), Math.round((g5 * 255) / 31), Math.round((b5 * 255) / 31));
}

// Each brightness's table, made when first wanted.
const rgbaTables: (Uint32Array | undefined)[] = [];

/** The RGBA of every RGB555 value at `eighths`/8 brightness (`scaleRgb555`), a 32,768-entry table of `rgb555ToRgba`. */
export function rgb555RgbaTable(eighths = 8): Uint32Array {
  let table = rgbaTables[eighths];
  if (!table) {
    if (!Number.isInteger(eighths) || eighths < 0 || eighths > 8) throw new RangeError('Expected eighths in 0..8');
    table = rgbaTables[eighths] = new Uint32Array(0x8000);
    for (let value = 0; value < 0x8000; value++) table[value] = rgb555ToRgba(scaleRgb555(value, eighths));
  }
  return table;
}

/** Expand an RGB555 raster into RGBA pixels at `eighths`/8 brightness through one table (`rgb555RgbaTable`). */
export function expandRgb555Pixels(source: Uint16Array, target: Uint32Array, eighths = 8): void {
  if (target.length !== source.length) throw new RangeError('RGBA target must match the RGB555 source length');
  const table = rgb555RgbaTable(eighths);
  for (let i = 0; i < source.length; i++) target[i] = table[source[i]! & 0x7fff]!;
}

/** Each channel's high four bits once halved: shifting a whole RGB555 value right keeps only these. */
const HALF_CHANNEL_MASK = 0x3def;

/** Halve every channel of an RGB555 value, flooring: the one half-brightness operation. */
export function halveRgb555(value: number): number {
  return (value >> 1) & HALF_CHANNEL_MASK;
}

/** Halve every pixel of an RGB555 raster in place. */
export function halveRgb555Pixels(pixels: Uint16Array): void {
  for (let i = 0; i < pixels.length; i++) pixels[i] = halveRgb555(pixels[i]!);
}

/** Scale every channel of an RGB555 value by `eighths`/8, flooring: 8 keeps it and 0 is black. */
export function scaleRgb555(value: number, eighths: number): number {
  return (
    (((((value >> 10) & 31) * eighths) >> 3) << 10) |
    (((((value >> 5) & 31) * eighths) >> 3) << 5) |
    (((value & 31) * eighths) >> 3)
  );
}
