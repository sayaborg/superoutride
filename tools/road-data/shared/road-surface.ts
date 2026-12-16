/**
 * A road's surface across and along it ([Original road data](../../../docs/original-road-data.md#a-road-laid-out)):
 * its bands across, each a base color with its material and its stripes along an interval, and its surface's Strips of
 * color alone repeated along it.
 */
import type { Lateral, StripColorPair } from '../../../src/course/course-document.js';
import type { GroundMaterial } from './ground-material.js';
import { stretchColor, type ColorStretch } from './color-stretches.js';
import { WRITTEN_SLACK } from './shared-constants.js';
import { micrometre, sectionStations, stripElement, stripeParts } from './section-writing.js';

/** A material across: a road's (`ASPHALT`, `PACKED_DIRT`, `KERB`) or the ground's (`GroundMaterial`). */
export type Material = 'PACKED_DIRT' | 'KERB' | GroundMaterial;

/**
 * A band of the road across: metres right of P, its colors (RGB555) along an interval, one a part of it in turn, and
 * its material.
 */
export interface Band {
  readonly left: number;
  readonly right: number;
  readonly colors: readonly number[];
  readonly material: Material;
}

/** The road across: its bands, and its picture's edges, metres either side of P, where its colors end. */
export interface CrossSection {
  readonly bands: readonly Band[];
  readonly edge: number;
}

/** A band's base color: the one most of its parts give, of as many the earliest. */
export function baseColor(band: Band): number {
  const count = (c: number) => band.colors.filter((d) => d === c).length;
  return band.colors.reduce((best, c) => (count(c) > count(best) ? c : best), band.colors[0]!);
}

/**
 * A band's Strips over a Section from lap station `from`, between laterals `left` and `right` (its own, or where the
 * road's edges move, by the edge it goes with): its base color, with its material (`material`, the band's unless
 * given), over the whole Section; then each color its palettes in turn give other than the base, a stripe repeated at
 * the band's own cycle (the fewest palettes that repeat, an eighth of the interval each), counted from the lap's start
 * line.
 */
export function bandStrips(
  band: Band,
  left: Lateral,
  right: Lateral,
  from: number,
  stations: ReturnType<typeof sectionStations>,
  interval: number,
  material: Material | null = band.material,
) {
  const base = baseColor(band);
  const whole = stripElement(
    stations.at(0),
    { joint: stations.joint, offset: stations.size },
    left,
    right,
    base,
    material,
  );
  const parts = band.colors.length;
  const cycle = [1, 2, 4, parts].find((n) => band.colors.every((c, k) => c === band.colors[k % n]))!;
  const period = (interval * cycle) / parts;
  return [
    whole,
    ...band.colors
      .slice(0, cycle)
      .flatMap((color, k) =>
        color === base
          ? []
          : stripeParts(k, cycle, period, -from, 0, stations.size, (a, b) =>
              stripElement(stations.at(a), stations.at(b), left, right, color, null),
            ),
      ),
  ];
}

/**
 * A Strip of a road's surface: from and to stations of the lap, its laterals (none beyond the road), its color, and a
 * kerb's material where it is one (`KERB`; color alone otherwise).
 */
export interface SurfacePart {
  readonly from: number;
  readonly to: number;
  readonly left: Lateral | null;
  readonly right: Lateral | null;
  readonly color: number;
  readonly material?: 'KERB';
}

/** Strips of a road's surface laid `count` times, each time `every` metres on from the last (one time where 1). */
export interface SurfaceStrip {
  readonly parts: readonly SurfacePart[];
  readonly every: number;
  readonly count: number;
}

/**
 * A surface's Strips over a Section from lap station `from` to `to`, each station's Position by `at`: the times a
 * pattern lies whole within the Section one repeat of its parts, a time across a border each part cut there.
 */
export function sectionSurface(
  surface: readonly SurfaceStrip[],
  from: number,
  to: number,
  at: (s: number) => ReturnType<ReturnType<typeof sectionStations>['at']>,
) {
  const kerbSpans: { key: string; left: Lateral | null; right: Lateral | null; from: number; to: number }[] = [];
  const strips = surface.flatMap(({ parts, every: given, count }) => {
    const every = micrometre(given);
    const [first, last] = [Math.min(...parts.map((p) => p.from)), Math.max(...parts.map((p) => p.to))];
    const placed = (p: SurfacePart, shift: number, a = from, b = to) => {
      const [start, end] = [Math.max(a, p.from + shift), Math.min(b, p.to + shift)];
      return end - start > 1e-6 ? [stripElement(at(start), at(end), p.left, p.right, p.color, p.material ?? null)] : [];
    };
    const whole = (k: number) => first + k * every >= from - 1e-9 && last + k * every <= to + 1e-9;
    const out = [];
    for (let k = 0; k < count;) {
      if (first + k * every >= to || last + k * every <= from) {
        k++;
        continue;
      }
      if (!whole(k)) {
        out.push(...parts.flatMap((p) => placed(p, k * every)));
        k++;
        continue;
      }
      let n = 1;
      while (k + n < count && whole(k + n)) n++;
      if (n === 1) {
        out.push(...parts.flatMap((p) => placed(p, k * every, -Infinity, Infinity)));
        k++;
        continue;
      }
      // A repeat is of color alone: each kerb's columns take their material once, from its first time to its last.
      const elements = parts.flatMap((p) => placed({ ...p, material: undefined }, k * every, -Infinity, Infinity));
      const kerbs = new Map<string, SurfacePart[]>();
      for (const p of parts)
        if (p.material) {
          const key = JSON.stringify([p.left, p.right]);
          kerbs.set(key, [...(kerbs.get(key) ?? []), p]);
        }
      out.push({ kind: 'repeat' as const, every, count: n, elements });
      for (const [key, same] of kerbs)
        kerbSpans.push({
          key,
          left: same[0]!.left,
          right: same[0]!.right,
          from: Math.min(...same.map((p) => p.from)) + k * every,
          to: Math.max(...same.map((p) => p.to)) + (k + n - 1) * every,
        });
      k += n;
    }
    return out;
  });
  // Each kerb's columns' spans, joined where they meet or overlap, so that its material lies once beneath its times.
  kerbSpans.sort((x, y) => x.key.localeCompare(y.key) || x.from - y.from);
  const joined: typeof kerbSpans = [];
  for (const span of kerbSpans) {
    const last = joined.at(-1);
    if (last && last.key === span.key && span.from <= last.to + 1e-6)
      joined[joined.length - 1] = { ...last, to: Math.max(last.to, span.to) };
    else joined.push(span);
  }
  return [
    ...joined.flatMap((j) => {
      const [start, end] = [Math.max(from, j.from), Math.min(to, j.to)];
      return end - start > 1e-6 ? [stripElement(at(start), at(end), j.left, j.right, null, 'KERB')] : [];
    }),
    ...strips,
  ];
}

/**
 * A band's Strips over stations `[a, b]` whose colors step through the parts of each `period` counted from station
 * `zero` (`pick` of a set of colors: a color a part) and change with its colors' stretches (`stretches`,
 * [Sky baking](../../../docs/original-road-data.md#sky-baking)): in each stretch over `[a, b]`, its base color (the one
 * most of its parts give, of as many the earliest) over the whole, with `material`, then each other part's color over
 * its part of each period, its parts repeated at the fewest that repeat in both its sets (`stripeParts`); within a change
 * each a pair from the set before. A part whose colors are `under`'s in both sets is not drawn, the band beneath showing
 * there: a band with such a part lays no color over the whole, and no material, each other part its color over its own
 * part of each period. A place's color is its part's in its stretch alone, however `[a, b]` is cut.
 */
export function partedStrips<T, S>(
  stretches: readonly ColorStretch<T>[],
  pick: (set: T) => readonly number[],
  under: ((set: T) => readonly number[]) | null,
  period: number,
  zero: number,
  a: number,
  b: number,
  material: Material | null,
  strip: (from: number, to: number, color: number | StripColorPair, material: Material | null) => S,
) {
  const out: (S | { kind: 'repeat'; every: number; count: number; elements: S[] })[] = [];
  for (const t of stretches) {
    const [from, to] = [Math.max(a, t.from), Math.min(b, t.to)];
    if (!(to - from > 1e-6)) continue;
    const [now, before] = [pick(t.colors), t.before === null ? null : pick(t.before)];
    const parts = now.length;
    const hidden = (k: number) =>
      under !== null && [t.colors, t.before ?? t.colors].every((set) => pick(set)[k] === under(set)[k]);
    const key = (k: number) => `${now[k]} ${before?.[k] ?? now[k]} ${hidden(k)}`;
    const cycle = [1, 2, 4, 8, parts].find((n) => parts % n === 0 && now.every((_, k) => key(k) === key(k % n)))!;
    const count = (k: number) => now.filter((_, j) => key(j) === key(k)).length;
    const base = now.reduce((best, _, k) => (count(k) > count(best) ? k : best), 0);
    const color = (k: number) => stretchColor(t, (set) => pick(set)[k]!);
    // Where a part is hidden no color lies over the whole, which would cover it: each part drawn lies over its own.
    const whole = !now.some((_, k) => hidden(k));
    if (whole) out.push(strip(from, to, color(base), material));
    for (let k = 0; k < cycle; k++)
      if (!(whole && key(k) === key(base)) && !hidden(k))
        out.push(
          // Its repeats end short of the stretch's end by more than the written slack, as a Section resolves a repeat
          // from its joint, the last part drawn to the end itself.
          ...stripeParts(k, cycle, (period * cycle) / parts, zero, from, to - 2 * WRITTEN_SLACK, (x, y) =>
            strip(x, y >= to - 2 * WRITTEN_SLACK ? to : y, color(k), null),
          ),
        );
  }
  return out;
}
