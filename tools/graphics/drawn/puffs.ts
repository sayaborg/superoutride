import { rgb555ToRgba, unpackRgba } from '../../../src/image/rgb555.js';
import { createRaster, plot, sequence, type Color, type Raster } from './raster.js';
import { TEXELS_PER_METRE } from './kit.js';

/**
 * The puffs' pictures ([Tire puffs](../../../docs/tire-puffs.md#pictures)): one puff is a cluster of particles released
 * at once, which neither multiply nor vanish and spread in a bell (a normal distribution). Each kind draws its
 * particles once, `particles` points of a unit two-dimensional normal distribution from its own seed, and its size of
 * diameter `d` places the same points `σ = d/4` from the centre: the same particles drift apart from size to size.
 * Each particle is a square dot `dotTexels` wide; overlapping dots are one, so a small size has a solid core and a large
 * one is sparse. No outline, shading or shadow. A picture is `d × 40` texels square, stands on the middle of its bottom
 * edge and has one color, slot 1 of its one palette, `dot`, which the game replaces with the color a puff takes.
 */

/** The ladder of sizes, in metres: 0.25 m and every step of `PUFF_SIZE_RATIO`, the fourth root of 2, above it. */
export const PUFF_SIZE_RATIO = Math.SQRT2 ** 0.5;
const LADDER_START = 0.25;
const ladderDiameter = (j: number) => LADDER_START * PUFF_SIZE_RATIO ** j;
/** The ladder step nearest a diameter by ratio. */
const ladderStep = (diameter: number) =>
  Math.max(0, Math.round(Math.log(diameter / LADDER_START) / Math.log(PUFF_SIZE_RATIO)));

/** The values of a kind its pictures are drawn from: its look, and the diameters its life passes through. */
export interface PuffPictureKind {
  readonly particles: number;
  readonly dotTexels: number;
  readonly startDiameterMeters: number;
  readonly growthMps: number;
  readonly lifeSeconds: number;
}

/** A drawn puff picture: its name, its raster and its one palette. */
export interface PuffPicture {
  readonly name: string;
  readonly raster: Raster;
  readonly palettes: Readonly<Record<string, readonly number[]>>;
}

/** The one palette: slot 1 white, a placeholder for the color a puff takes. */
const DOT = 0x7fff;
const PALETTES = Object.freeze({ dot: Object.freeze([0, DOT, ...Array<number>(14).fill(0)]) });
const drawnColor = (rgb555: number): Color => {
  const { r, g, b } = unpackRgba(rgb555ToRgba(rgb555));
  return (r << 16) | (g << 8) | b;
};

/** A seed of a name: its characters folded, so a kind's particles stay its own whatever the other kinds are. */
function seedOf(name: string): number {
  let seed = 2166136261;
  for (const character of name) seed = Math.imul(seed ^ character.codePointAt(0)!, 16777619);
  return seed >>> 0;
}

/** `count` points of a unit two-dimensional normal distribution from `seed` (Box-Muller). */
function normalPoints(count: number, seed: number): (readonly [number, number])[] {
  const next = sequence(seed);
  return Array.from({ length: count }, () => {
    const radius = Math.sqrt(-2 * Math.log(1 - next())),
      angle = 2 * Math.PI * next();
    return [radius * Math.cos(angle), radius * Math.sin(angle)] as const;
  });
}

/** The size of `diameter` metres: `points` `σ = diameter/4` from the centre, each a square `dot` texels wide. */
function drawDots(diameter: number, points: readonly (readonly [number, number])[], dot: number): Raster {
  const width = Math.max(1, Math.round(diameter * TEXELS_PER_METRE));
  const raster = createRaster(width, width);
  const sigma = (diameter * TEXELS_PER_METRE) / 4;
  const color = drawnColor(DOT);
  for (const [x, y] of points) {
    const left = Math.round(width / 2 + sigma * x - dot / 2),
      top = Math.round(width / 2 + sigma * y - dot / 2);
    for (let py = top; py < top + dot; py++)
      for (let px = left; px < left + dot; px++)
        if (px >= 0 && py >= 0 && px < width && py < width) plot(raster, px, py, color);
  }
  return raster;
}

/** The ladder steps a kind's life passes through, from its start diameter to its last. */
export function puffSizeSteps(kind: PuffPictureKind): number[] {
  const first = ladderStep(kind.startDiameterMeters),
    last = ladderStep(kind.startDiameterMeters + kind.growthMps * kind.lifeSeconds);
  return Array.from({ length: last - first + 1 }, (_, k) => first + k);
}

/** A kind's picture names by size, smallest first, two shapes each: `puff-<kind>-<step>-a` and `-b`. */
export function puffPictureNamesOf(name: string, kind: PuffPictureKind): string[][] {
  return puffSizeSteps(kind).map((step) => [`puff-${name}-${step}-a`, `puff-${name}-${step}-b`]);
}

/** Every picture of every kind, each size's two shapes from the kind's two seeds. */
export function drawPuffPictures(kinds: Readonly<Record<string, PuffPictureKind>>): PuffPicture[] {
  return Object.entries(kinds).flatMap(([name, kind]) => {
    const shapes = [0, 1].map((shape) => normalPoints(kind.particles, seedOf(`${name} ${shape}`)));
    return puffSizeSteps(kind).flatMap((step) =>
      shapes.map((points, shape) => ({
        name: `puff-${name}-${step}-${'ab'[shape]}`,
        raster: drawDots(ladderDiameter(step), points, kind.dotTexels),
        palettes: PALETTES,
      })),
    );
  });
}
