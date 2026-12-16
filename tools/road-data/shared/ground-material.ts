/**
 * The ground's material by its color, and the edge bands that are kerbs by their stripes ([The ground beside the
 * road](../../../docs/original-road-data.md#the-ground-beside-the-road), [Kerbs](../../../docs/original-road-data.md#kerbs)):
 * one rule for every original, K's table (`ground-table.json`) correcting it where it misreads a stage's side.
 */
import { readFileSync } from 'node:fs';
import { requireInput } from '../../authoring/authoring-error.js';

/** A ground's material. */
export type GroundMaterial = 'ASPHALT' | 'GRASS' | 'DIRT' | 'SAND' | 'WATER' | 'SNOW';

/**
 * The ground rule's bounds (K, 2026-12-16): a color of saturation `grey` or less is grey, snow from value `snow` up and
 * pavement below it; of hue (degrees) within `grass`, grass; within `water`, water; any other, sand from value `sand` up
 * and dirt below it.
 */
export const GROUND_RULE = Object.freeze({
  grey: 0.15,
  snow: 0.9,
  grass: [65, 170] as const,
  water: [170, 260] as const,
  sand: 0.7,
});

/** An RGB555 color's channels, each 0 to 31. */
export const channels = (rgb555: number) => [(rgb555 >> 10) & 31, (rgb555 >> 5) & 31, rgb555 & 31] as const;

/** Channels (0 to 31) as hue in degrees, saturation and value, each 0 to 1 but the hue. */
export function hsvOf([r, g, b]: readonly number[]) {
  const [R, G, B] = [r! / 31, g! / 31, b! / 31];
  const max = Math.max(R, G, B),
    d = max - Math.min(R, G, B);
  const hue = d === 0 ? 0 : max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return { h: hue * 60, s: max === 0 ? 0 : d / max, v: max };
}

/**
 * The ground's material by its colors in the ROM (RGB555): a ground striped in two read as their channels' mean
 * (`GROUND_RULE`).
 */
export function groundMaterial(color: number | readonly number[]): GroundMaterial {
  const colors = typeof color === 'number' ? [color] : color;
  if (colors.length === 0) throw new RangeError('A ground has a color');
  const mean = [0, 1, 2].map((k) => colors.reduce((sum, c) => sum + channels(c)[k]!, 0) / colors.length);
  const { h, s, v } = hsvOf(mean);
  const { grey, snow, grass, water, sand } = GROUND_RULE;
  if (s <= grey) return v >= snow ? 'SNOW' : 'ASPHALT';
  if (h >= grass[0] && h < grass[1]) return 'GRASS';
  if (h >= water[0] && h < water[1]) return 'WATER';
  return v >= sand ? 'SAND' : 'DIRT';
}

const GROUND_MATERIALS: readonly GroundMaterial[] = ['ASPHALT', 'GRASS', 'DIRT', 'SAND', 'WATER', 'SNOW'];

/** K's correction of a stage's ground on a side, or both, with its reason. */
interface GroundEntry {
  readonly material: GroundMaterial;
  readonly side?: 'left' | 'right';
  readonly reason: string;
}

let table: ReadonlyMap<string, readonly GroundEntry[]> | undefined;

/** K's ground table (`ground-table.json`), admitted once: each original's stages, by name, their corrections. */
function groundTable(): ReadonlyMap<string, readonly GroundEntry[]> {
  if (table) return table;
  const file = '/tools/road-data/shared/ground-table.json';
  const document: unknown = JSON.parse(readFileSync(new URL('./ground-table.json', import.meta.url), 'utf8'));
  requireInput(isRecord(document) && isRecord(document.originals), file, 'Its shape');
  const entries = new Map<string, readonly GroundEntry[]>();
  for (const [original, stages] of Object.entries(document.originals)) {
    requireInput(isRecord(stages), `${file}/originals/${original}`, 'Its stages');
    for (const [stage, list] of Object.entries(stages)) {
      const path = `${file}/originals/${original}/${stage}`;
      requireInput(Array.isArray(list) && list.length > 0, path, 'Its corrections');
      for (const entry of list as unknown[]) {
        requireInput(
          isRecord(entry) &&
            GROUND_MATERIALS.includes(entry.material as GroundMaterial) &&
            (entry.side === undefined || entry.side === 'left' || entry.side === 'right') &&
            typeof entry.reason === 'string' &&
            entry.reason !== '' &&
            Object.keys(entry).every((k) => k === 'material' || k === 'side' || k === 'reason'),
          path,
          'A ground material, its side if one, and its reason alone',
        );
      }
      entries.set(`${original} ${stage}`, Object.freeze([...(list as GroundEntry[])]));
    }
  }
  return (table = entries);
}

/**
 * A stage's ground on side `side` by its colors: K's correction where his table gives one (`ground-table.json`), the
 * rule's material (`groundMaterial`) otherwise.
 */
export function stageGround(
  original: string,
  stage: string,
  side: 'left' | 'right',
  colors: number | readonly number[],
): GroundMaterial {
  const corrected = groundTable()
    .get(`${original} ${stage}`)
    ?.find((e) => e.side === undefined || e.side === side);
  return corrected?.material ?? groundMaterial(colors);
}

/** Every correction K's table holds, `original stage` its key: those a conversion never asks for are stale. */
export const groundCorrections = () => [...groundTable().keys()];

/** Two RGB555 colors are the same where each channel is within a step of the other's. */
export const sameColor = (a: number, b: number) => channels(a).every((v, k) => Math.abs(v - channels(b)[k]!) <= 1);

/**
 * Whether an edge band of a paved road, outside its lanes, is a kerb (K, 2026-12-16): its stripe's colors `stripe`
 * (each part along it) are not all the same color, and none is any of its road's surface's colors `surface` (every
 * part). A band of one color, or one within the lanes (`withinLanes`), is not.
 */
export const isKerb = (stripe: readonly number[], surface: readonly number[], withinLanes = false) =>
  !withinLanes &&
  stripe.some((c) => !sameColor(c, stripe[0]!)) &&
  stripe.every((c) => !surface.some((s) => sameColor(c, s)));

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
