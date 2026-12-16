import { sequence } from '../core/sequence.js';
import { IndexedPattern } from './indexed-image.js';
import { SPRITE_SOURCE_TEXELS_PER_METER, type CourseImage } from './sprite.js';

/**
 * The puffs' pictures ([Tire puffs](../../docs/tire-puffs.md#pictures)), baked when the game loads from a kind's values
 * and drawn as any course image is. One puff is a cluster of particles released at once, which neither multiply nor
 * vanish and spread in a bell (a normal distribution). Each kind draws its particles once, `particles` points of a unit
 * two-dimensional normal distribution from its own seed, and its size of diameter `d` places the same points `σ = d/4`
 * from the centre: the same particles drift apart from size to size. Each particle is a square dot `dotTexels` wide;
 * overlapping dots are one, so a small size has a solid core and a large one is sparse. No outline, shading or shadow:
 * a puff casts none. A picture is `d × 40` texels square, stands on the middle of its bottom edge and has one color,
 * slot 1 of its one palette, `dot`, which the game replaces with the color a puff takes.
 */

/** The ladder of sizes, in metres: 0.25 m and every step of `PUFF_SIZE_RATIO`, the fourth root of 2, above it. */
export const PUFF_SIZE_RATIO = Math.SQRT2 ** 0.5;
const LADDER_START = 0.25;
const ladderDiameter = (j: number) => LADDER_START * PUFF_SIZE_RATIO ** j;
/** The ladder step nearest a diameter by ratio. */
const ladderStep = (diameter: number) =>
  Math.max(0, Math.round(Math.log(diameter / LADDER_START) / Math.log(PUFF_SIZE_RATIO)));

/** The values of a kind its pictures are baked from: its look, and the diameters its life passes through. */
export interface PuffPictureKind {
  readonly particles: number;
  readonly dotTexels: number;
  readonly startDiameterMeters: number;
  readonly growthMps: number;
  readonly lifeSeconds: number;
}

/** One size of a kind's pictures: the diameter it shows (its pictures' width / 40) and its two shapes. */
export interface PuffPictureSize {
  readonly diameterMeters: number;
  readonly shapes: readonly CourseImage[];
}

/** The one palette: slot 1 white, a placeholder for the color a puff takes. */
const PALETTES = Object.freeze({
  dot: Object.freeze({ colors: Object.freeze([0, 0x7fff, ...Array<number>(14).fill(0)]) }),
});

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

/** The picture `name` of `diameter` metres: `points` `σ = diameter/4` from the centre, each a square `dot` texels wide. */
function bakeDots(name: string, diameter: number, points: readonly (readonly [number, number])[], dot: number) {
  const width = Math.max(1, Math.round(diameter * SPRITE_SOURCE_TEXELS_PER_METER));
  const indices = new Uint8Array(width * width);
  const sigma = (diameter * SPRITE_SOURCE_TEXELS_PER_METER) / 4;
  for (const [x, y] of points) {
    const left = Math.round(width / 2 + sigma * x - dot / 2),
      top = Math.round(width / 2 + sigma * y - dot / 2);
    for (let py = Math.max(0, top); py < Math.min(width, top + dot); py++)
      for (let px = Math.max(0, left); px < Math.min(width, left + dot); px++) indices[py * width + px] = 1;
  }
  const picture = Object.freeze({
    width,
    height: width,
    anchorX: (width - 1) / 2,
    anchorY: width - 0.5,
    pattern: new IndexedPattern(width, width, indices),
  });
  const full = Object.freeze({ ...picture, paletteRgb555: PALETTES.dot.colors, shadow: null });
  return Object.freeze({
    name,
    width,
    height: width,
    anchorX: picture.anchorX,
    anchorY: picture.anchorY,
    worldWidthMeters: width / SPRITE_SOURCE_TEXELS_PER_METER,
    levels: Object.freeze([full]),
    defaultPalette: 'dot',
    palettes: PALETTES,
  }) satisfies CourseImage;
}

/** The ladder steps a kind's life passes through, from its start diameter to its last. */
export function puffSizeSteps(kind: PuffPictureKind): number[] {
  const first = ladderStep(kind.startDiameterMeters),
    last = ladderStep(kind.startDiameterMeters + kind.growthMps * kind.lifeSeconds);
  return Array.from({ length: last - first + 1 }, (_, k) => first + k);
}

/**
 * Bake the kind `name`'s pictures by size, smallest first, each size's two shapes `puff-<name>-<step>-a` and `-b` from
 * the kind's two seeds.
 */
export function bakePuffPictures(name: string, kind: PuffPictureKind): readonly PuffPictureSize[] {
  const shapes = [0, 1].map((shape) => normalPoints(kind.particles, seedOf(`${name} ${shape}`)));
  return Object.freeze(
    puffSizeSteps(kind).map((step) => {
      const images = shapes.map((points, shape) =>
        bakeDots(`puff-${name}-${step}-${'ab'[shape]}`, ladderDiameter(step), points, kind.dotTexels),
      );
      return Object.freeze({ diameterMeters: images[0]!.worldWidthMeters, shapes: Object.freeze(images) });
    }),
  );
}

// A kind's baked pictures, kept with the record they were baked from: a changed record is a new one, baked anew.
const baked = new WeakMap<PuffPictureKind, { readonly name: string; readonly sizes: readonly PuffPictureSize[] }>();

/** The kind `name`'s pictures by size, baked once per kind record. */
export function puffPictures(name: string, kind: PuffPictureKind): readonly PuffPictureSize[] {
  const known = baked.get(kind);
  if (known?.name === name) return known.sizes;
  const sizes = bakePuffPictures(name, kind);
  baked.set(kind, { name, sizes });
  return sizes;
}
