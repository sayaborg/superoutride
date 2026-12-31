import { unpackRgba } from './rgb555.js';

/** One coverage rule for direct-master box filters; exact equality is opaque. */
export const IMAGE_OPAQUE_COVERAGE = 0.5;
const linearBytes = Object.freeze(
  Array.from({ length: 256 }, (_, byte) => {
    const c = byte / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }),
);
const linear555 = Object.freeze(Array.from({ length: 32 }, (_, code) => linearBytes[Math.round((code * 255) / 31)]!));

/** RGB555 channel decoding is a 32-entry lookup, including at runtime ground interpolation. */
export function rgb555LinearChannel(code: number): number {
  return linear555[code]!;
}

/** A linear-light channel as its sRGB byte, clamped to [0, 1] first. */
export function encodedByte(value: number): number {
  const c = Math.max(0, Math.min(1, value));
  return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055));
}

function linearToChannel5(value: number): number {
  return Math.round((encodedByte(value) * 31) / 255);
}

export function linearToRgb555(red: number, green: number, blue: number): number {
  return (linearToChannel5(red) << 10) | (linearToChannel5(green) << 5) | linearToChannel5(blue);
}

/**
 * RGB555 color `from` mixed toward `to` by the share `p`, 0 to 1, each channel in a straight line between its two codes,
 * as the originals' boards mix a palette: a change of sky's one mix.
 */
export function mixRgb555(from: number, to: number, p: number): number {
  if (from === to) return to;
  const channel = (shift: number) => {
    const old = (from >>> shift) & 31;
    return Math.round(old + p * (((to >>> shift) & 31) - old)) << shift;
  };
  return channel(10) | channel(5) | channel(0);
}

/** The light that shows every color as it is. */
export const WHITE_RGB555 = 0x7fff;

/**
 * RGB555 color `color` seen in light `light`, the color white has in it: each code times the light's share of 31, as a
 * white balance is set. In a light of 15 a channel it is a shadow's half (`halveRgb555`).
 */
export function lightRgb555(color: number, light: number): number {
  if (light === WHITE_RGB555) return color;
  const channel = (shift: number) => Math.round((((color >>> shift) & 31) * ((light >>> shift) & 31)) / 31) << shift;
  return channel(10) | channel(5) | channel(0);
}

/** The linear-light mean of RGB555 colors. */
export function meanColor(colors: readonly number[]): number {
  const sum = [0, 0, 0];
  for (const c of colors)
    [(c >> 10) & 31, (c >> 5) & 31, c & 31].forEach((v, i) => (sum[i]! += rgb555LinearChannel(v)));
  return linearToRgb555(sum[0]! / colors.length, sum[1]! / colors.length, sum[2]! / colors.length);
}

/** Offline straight-alpha source integral. Coordinates may use integer rational-overlap units. */
export function integrateImageBox(
  pixels: Uint32Array,
  width: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  area: number,
  unit: number,
) {
  let coverage = 0,
    red = 0,
    green = 0,
    blue = 0;
  for (let y = Math.floor(y0 / unit); y < Math.ceil(y1 / unit); y++)
    for (let x = Math.floor(x0 / unit); x < Math.ceil(x1 / unit); x++) {
      const { r, g, b, a } = unpackRgba(pixels[y * width + x]!);
      const weight =
        ((Math.min((x + 1) * unit, x1) - Math.max(x * unit, x0)) *
          (Math.min((y + 1) * unit, y1) - Math.max(y * unit, y0)) *
          a) /
        255;
      coverage += weight;
      red += weight * linearBytes[r]!;
      green += weight * linearBytes[g]!;
      blue += weight * linearBytes[b]!;
    }
  return {
    coverage: coverage / area,
    red: coverage ? red / coverage : 0,
    green: coverage ? green / coverage : 0,
    blue: coverage ? blue / coverage : 0,
  };
}
