/**
 * TURBO OUTRUN's weather ([TURBO OUTRUN road data](../../../docs/originals/turbo-outrun/road-data.md#weather)): the
 * items of what falls made into stretches of a leg's course, each with what falls, the wind and its particle's
 * pictures.
 */
import { contractUnmet } from '../shared/conversion-errors.js';
import { long } from '../cpu/program-words.js';
import { kindTable } from '../shared/sprite-rules.js';
import type { WeatherFalling, WeatherWind } from '../../../src/course/course-document.js';
import type { PictureUse } from './turbo-outrun-boards.js';
import type { WeatherItem } from './turbo-outrun-objects.js';
import { readKind } from './turbo-outrun-sprites.js';
import {
  RAIN,
  RAIN_FRAME_COUNT,
  RAIN_FRAMES,
  STANDING_ANCHOR,
  WEATHER_GAP,
  WEATHER_ROUTINES,
} from './turbo-outrun-constants.js';

/**
 * A stretch of weather over course positions `[from, to]`: what falls, the wind, its particle's pictures (the first as
 * it falls, the rest in turn as it lands), its kind and how many items made it.
 */
export interface WeatherStretch {
  readonly from: number;
  readonly to: number;
  readonly falling: WeatherFalling;
  readonly wind: WeatherWind;
  readonly uses: readonly PictureUse[];
  readonly kind: number;
  readonly items: number;
}

/**
 * The stretches `items` make, a position `metres` metres: each kind's items from the first to the last, two stretches
 * where they lie further apart than `WEATHER_GAP`; where stretches overlap, the shorter one holds its positions and the
 * longer is cut about it, so that none overlap; and where two lie closer than `WEATHER_GAP`, the longer reaches to the
 * shorter, so that no clear sky lies between. In order of position.
 */
export function weatherStretches(main: Uint8Array, items: readonly WeatherItem[], metres: number): WeatherStretch[] {
  const byKind = new Map<number, number[]>();
  for (const { g, kind } of items) byKind.set(kind, [...(byKind.get(kind) ?? []), g]);
  const stretches: WeatherStretch[] = [];
  for (const [n, positions] of byKind) {
    const kind = readKind(main, n);
    const routine = WEATHER_ROUTINES.get(kind.routine)!;
    const falling = routine.falling ?? kindTable().get(`toutrun-${n}`)?.falling;
    if (!falling) throw contractUnmet(`K's table does not say what kind ${n}, driven by the wind, is`);
    const use = (sizes: number): PictureUse => ({
      sizes,
      units: kind.flags & 1 ? 1 : 2,
      mirrored: false,
      palette: kind.palette,
      shades: (kind.flags & 4) !== 0,
      anchor: STANDING_ANCHOR,
      aside: 0,
    });
    // Rain's drops land as its splash's frames.
    const landing =
      kind.routine === RAIN ? Array.from({ length: RAIN_FRAME_COUNT }, (_, k) => long(main, RAIN_FRAMES + 4 * k)) : [];
    const uses = [kind.sizes, ...landing].map(use);
    positions.sort((a, b) => a - b);
    let first = 0;
    for (let k = 1; k <= positions.length; k++)
      if (k === positions.length || (positions[k]! - positions[k - 1]!) * metres > WEATHER_GAP) {
        const [from, to] = [positions[first]!, positions[k - 1]!];
        stretches.push({ from, to, falling, wind: routine.wind, uses, kind: n, items: k - first });
        first = k;
      }
  }
  // The shorter holds its positions; each longer one keeps what is left of it.
  const held: WeatherStretch[] = [];
  for (const stretch of [...stretches].sort((a, b) => a.to - a.from - (b.to - b.from))) {
    let parts = [{ from: stretch.from, to: stretch.to }];
    for (const h of held)
      parts = parts.flatMap((p) =>
        p.to <= h.from || p.from >= h.to
          ? [p]
          : [
              ...(p.from < h.from ? [{ from: p.from, to: h.from }] : []),
              ...(p.to > h.to ? [{ from: h.to, to: p.to }] : []),
            ],
      );
    held.push(...parts.map((p) => ({ ...stretch, ...p })));
  }
  held.sort((a, b) => a.from - b.from);
  // Two stretches closer than the gap meet: the longer reaches to the shorter's end.
  for (let k = 1; k < held.length; k++) {
    const [a, b] = [held[k - 1]!, held[k]!];
    if (b.from <= a.to || (b.from - a.to) * metres > WEATHER_GAP) continue;
    if (a.to - a.from >= b.to - b.from) held[k - 1] = { ...a, to: b.from };
    else held[k] = { ...b, from: a.to };
  }
  return held;
}
