/**
 * A road's picture as strips ([Original road data](../../../docs/original-road-data.md#two-roads)): its runs across, neighbours of one paint as
 * one or the whole plain, and each run's stripe of colors along the road, its most common color laid whole and each other
 * color over it.
 */
import type { CoursePosition, Lateral, StripDocument } from '../../../src/course/course-document.js';
import type { Material } from '../shared/road-surface.js';
import { micrometre, stripElement } from '../shared/section-writing.js';
import type { ColoredRun } from './board-stage.js';
import type { PaintedRun } from './road-lines.js';

/** A stripe's part: the stripes' runs are whole multiples of it, positions. */
export const STRIPE_PART = 15;

/** A stripe's colors, a position each over its period. */
type Stripe = readonly (number | null)[];
/** A stripe's run of one color, positions. */
interface StripePart {
  readonly from: number;
  readonly to: number;
  readonly color: number;
}

/** Strips over a period laid as runs, `runs` positions from the period's start, repeated from `zero` over `[a, b]`. */
function periodic<T>(
  run: { readonly from: number; readonly to: number },
  period: number,
  zero: number,
  a: number,
  b: number,
  strip: (from: number, to: number) => T,
) {
  const out: (T | { kind: 'repeat'; every: number; count: number; elements: T[] })[] = [];
  // The m-th run's ends, each from its own end of the run, so that one part's end is the next part's start exactly.
  const from = (m: number) => zero + run.from + m * period;
  const to = (m: number) => zero + run.to + m * period;
  const m0 = Math.ceil((a - from(0)) / period - 1e-9);
  // A run begun before `a`.
  if (to(m0 - 1) > a + 1e-6) out.push(strip(a, Math.min(b, to(m0 - 1))));
  const every = micrometre(period);
  let count = 0;
  while (to(m0 + count) <= b + 1e-9) count++;
  if (count > 0 && micrometre(to(m0)) + (count - 1) * every > b) count--;
  if (count > 0) {
    const element = strip(from(m0), to(m0));
    out.push(count === 1 ? element : { kind: 'repeat', every, count, elements: [element] });
  }
  // What is left to `b`, on from the repeats at their period as written, as every part's is.
  const left = from(m0) + count * every;
  if (left < b - 1e-6) out.push(strip(left, Math.min(b, to(m0) + count * every)));
  return out;
}

/**
 * A picture drawn along a crossing's line, its neighbouring runs of one paint one, their colors and material its widest
 * run's: so that the lines it is read from keep within the format's Boundaries.
 */
export function byPaint(runs: readonly ColoredRun[]): ColoredRun[] {
  const out: { c: ColoredRun; widest: ColoredRun }[] = [];
  for (const c of runs) {
    const last = out.at(-1);
    if (last && last.c.run.paint === c.run.paint && (last.c.run.pen === null) === (c.run.pen === null)) {
      const wider = c.run.to - c.run.from > last.widest.run.to - last.widest.run.from;
      out[out.length - 1] = { c: { ...last.c, run: { ...last.c.run, to: c.run.to } }, widest: wider ? c : last.widest };
    } else out.push({ c, widest: c });
  }
  return out.map(({ c, widest }) => ({ run: c.run, colors: widest.colors, material: widest.material }));
}

/** Which of a street's drawn runs are its sides: those outside its carriageway, its edges and its edge lines. */
export function sidesOf(runs: readonly ColoredRun[]) {
  const lines = runs.flatMap(({ run }, k) => (run.paint === 'line' ? [k] : []));
  return runs.map(({ run: { paint } }, k) => {
    if (paint === 'outside' || paint === 'edge') return true;
    return paint === 'line' && lines.length > 1 && (k === lines[0] || k === lines.at(-1));
  });
}

/**
 * A street's plain picture, drawn where it is never on the screen: its sides on each hand and its carriageway between
 * them, each one band of its widest run's most common color, with no paint.
 */
export function plainPicture(runs: readonly ColoredRun[]): ColoredRun[] {
  const drawn = runs.filter(({ run, colors }) => run.pen !== null && colors[0] !== null);
  const sides = sidesOf(drawn);
  const first = sides.indexOf(false);
  const last = sides.lastIndexOf(false);
  const band = (from: number, to: number, paint: PaintedRun['paint']): ColoredRun[] => {
    if (from > to) return [];
    const part = drawn.slice(from, to + 1);
    const widest = part.reduce((w, c) => (c.run.to - c.run.from > w.run.to - w.run.from ? c : w));
    const count = new Map<number | null, number>();
    for (const c of widest.colors) count.set(c, (count.get(c) ?? 0) + 1);
    const color = [...count].sort((x, y) => y[1] - x[1])[0]![0];
    return [
      {
        run: { ...widest.run, from: part[0]!.run.from, to: part.at(-1)!.run.to, paint },
        colors: [color],
        material: widest.material,
      },
    ];
  };
  if (first < 0) return band(0, drawn.length - 1, 'outside');
  return [
    ...band(0, first - 1, 'outside'),
    ...band(first, last, 'surface'),
    ...band(last + 1, drawn.length - 1, 'outside'),
  ];
}

/** A stripe's runs of one color, in parts of `STRIPE_PART` positions; over `beneath`, those that differ from it alone. */
function stripeParts(colors: Stripe, beneath?: Stripe): readonly StripePart[] {
  const parts: { from: number; to: number; color: number }[] = [];
  for (let k = 0; k < colors.length; k += STRIPE_PART) {
    const color = colors[k]!;
    if (beneath && beneath[k] === color) continue;
    const last = parts.at(-1);
    if (last && last.to === k && last.color === color) last.to = k + STRIPE_PART;
    else parts.push({ from: k, to: k + STRIPE_PART, color });
  }
  return parts;
}

/** A stripe as its most common color laid whole (`base`) and its parts of any other over it (`over`). */
function stripeLayers(colors: Stripe): { base: number; over: readonly StripePart[] } {
  const parts = stripeParts(colors);
  const count = new Map<number, number>();
  for (const q of parts) count.set(q.color, (count.get(q.color) ?? 0) + q.to - q.from);
  const base = [...count].sort((x, y) => y[1] - x[1])[0]![0];
  return { base, over: parts.filter((q) => q.color !== base) };
}

/** What a run lies on: a stripe laid beneath it, and its ground. */
export interface Beneath {
  readonly colors: Stripe;
  readonly ground: Material | null;
}

/** The stripe and ground most of the width of `runs` takes, the first where alike; null where there is none. */
export function mostCommon(runs: readonly (Beneath & { readonly width: number })[]): Beneath | null {
  const widths = new Map<string, Beneath & { width: number }>();
  for (const { colors, ground, width } of runs) {
    const key = JSON.stringify([colors, ground]);
    const seen = widths.get(key);
    if (seen) seen.width += width;
    else widths.set(key, { colors, ground, width });
  }
  return [...widths.values()].sort((x, y) => y.width - x.width)[0] ?? null;
}

/** Whether a run lays its own whole band over the stripe beneath it: its parts that differ are as many as its own. */
export function laysOwnBand(colors: Stripe, beneath: Stripe): boolean {
  const differing = stripeParts(colors, beneath).length;
  return differing > 0 && 1 + stripeLayers(colors).over.length <= differing;
}

/**
 * The strips of runs over a stretch `[a, b]` of a course, stations, its stripes `stripe.period` metres from station
 * `stripe.zero` on, a position `stripe.unit` metres, each station at its Position by `positionAt`.
 */
export function stretchStrips(
  { a, b, positionAt }: { a: number; b: number; positionAt: (s: number) => CoursePosition },
  { period, zero, unit }: { period: number; zero: number; unit: number },
) {
  /** The stretch whole, a color, a material or both. */
  const whole = (left: Lateral | null, right: Lateral | null, color: number | null, material: Material | null) =>
    stripElement(positionAt(a), positionAt(b), left, right, color, material) as StripDocument;
  // The parts, each its color alone, repeated along the stripe; none whose ends are one as written (a part cut to less
  // than a micrometre at either end of the stretch).
  const partsOf = (parts: readonly StripePart[], left: Lateral | null, right: Lateral | null) =>
    parts
      .flatMap((q) =>
        periodic({ from: q.from * unit, to: q.to * unit }, period, zero, a, b, (x, y) =>
          positionAt(y).offset > positionAt(x).offset
            ? stripElement(positionAt(x), positionAt(y), left, right, q.color, null)
            : null,
        ),
      )
      .filter((strip) => strip !== null) as StripDocument[];
  /** A run's band: its stripe, its material on its most common color; clear where its stripe is. */
  const band = (
    colors: Stripe,
    material: Material | null,
    left: Lateral | null,
    right: Lateral | null,
  ): StripDocument[] => {
    if (colors[0] === null)
      return [stripElement(positionAt(a), positionAt(b), left, right, 'transparent', null) as StripDocument];
    const { base, over } = stripeLayers(colors);
    return [whole(left, right, base, material), ...partsOf(over, left, right)];
  };
  /** A run where it differs from the stripe `beneath` it, its own band with `material` where it lays one. */
  const over = (
    colors: Stripe,
    beneath: Stripe,
    material: Material | null,
    left: Lateral | null,
    right: Lateral | null,
  ) =>
    laysOwnBand(colors, beneath)
      ? band(colors, material, left, right)
      : partsOf(stripeParts(colors, beneath), left, right);
  return { whole, band, over };
}
