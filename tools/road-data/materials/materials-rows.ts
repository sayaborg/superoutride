/**
 * The materials research's rows (`research-materials`): a ground color's row (table A), an edge band's row (table B)
 * and a disagreement's (table C), each with what it is measured by, from colors the conversions read.
 */
import { groundMaterial } from '../shared/ground-material.js';

/** An RGB555 color's channels, each 0 to 31. */
export const channels = (c: number) => [(c >> 10) & 31, (c >> 5) & 31, c & 31] as const;

/** An RGB555 color as `R,G,B`. */
export const rgbText = (c: number) => channels(c).join(',');

/** An RGB555 color's hue (degrees), saturation and value, two decimals. */
export function hsv(c: number) {
  const [r, g, b] = channels(c).map((v) => v / 31) as [number, number, number];
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min;
  const hue = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const two = (v: number) => Math.round(v * 100) / 100;
  return { h: two(hue * 60), s: two(max === 0 ? 0 : d / max), v: two(max) };
}

/** Distinct values in order. */
export const distinct = <T>(values: readonly T[]) => [...new Set(values)];

/** A row's colors as written: each its R,G,B, its hue, saturation and value, and the rule's material today. */
const colorEntry = (c: number) => ({ rgb555: c, rgb: rgbText(c), ...hsv(c), rule: groundMaterial(c) });

/** Table A: a ground's colors at a stage (or a stretch of it), a side, a color set. */
export interface GroundRow {
  readonly original: string;
  readonly stage: string;
  /** The color set: a time of day, a palette, a stretch; '' where the stage has one. */
  readonly set: string;
  readonly side: 'both' | 'left' | 'right';
  readonly colors: readonly number[];
  /** Where the colors are read: a palette word's address or number. */
  readonly source: string;
  /** The material the course lays there today. */
  readonly material: string;
  /** Which set is the day's, where the sets change with time or weather: 'day', 'not day', 'unknown' or ''. */
  readonly day?: string;
  readonly note?: string;
}

export const groundRow = (row: GroundRow) => ({
  table: 'A',
  ...row,
  colors: row.colors.map(colorEntry),
  ruleAnswers: distinct(row.colors.map(groundMaterial)),
  ruleDiffers: row.colors.some((c) => groundMaterial(c) !== row.material),
});

/** Table B: an edge band of a stage's road (its color set), with its road's surface and lines. */
export interface BandRow {
  readonly original: string;
  readonly stage: string;
  readonly set: string;
  readonly band: string;
  /** Its inner and outer edges, metres from the road's centre (the right side's; the left mirrors it). */
  readonly inner: number;
  readonly outer: number;
  /** Every color it shows (both halves of its stripes). */
  readonly colors: readonly number[];
  /** Its stage's surface's colors and its lines' colors, every half. */
  readonly surface: readonly number[];
  readonly lines: readonly number[];
  /** Metres of it within the lanes, 0 where it lies wholly outside them. */
  readonly withinLanes: number;
  /** Where along the road it is drawn: 'whole' or the stretch. */
  readonly along: string;
  /** Its road's material today. */
  readonly material: string;
  /** Whether the course draws it today. */
  readonly drawn?: boolean;
  readonly source?: string;
  readonly note?: string;
}

/** Whether two colors are each channel within one step of the other (not the same). */
const near = (a: number, b: number) => a !== b && channels(a).every((v, k) => Math.abs(v - channels(b)[k]!) <= 1);

export function bandRow(row: BandRow) {
  const own = new Set([...row.surface, ...row.lines]);
  const other = distinct(row.colors).filter((c) => !own.has(c));
  const nearly = other.flatMap((c) => {
    const to = [...own].filter((o) => near(c, o));
    return to.length ? [{ color: rgbText(c), near: to.map(rgbText) }] : [];
  });
  const dirt = row.material === 'DIRT';
  return {
    table: 'B',
    ...row,
    width: Math.round((row.outer - row.inner) * 1000) / 1000,
    inner: Math.round(row.inner * 1000) / 1000,
    outer: Math.round(row.outer * 1000) / 1000,
    withinLanes: Math.round(row.withinLanes * 1000) / 1000,
    colors: distinct(row.colors).map(rgbText),
    surface: distinct(row.surface).map(rgbText),
    lines: distinct(row.lines).map(rgbText),
    otherColors: other.map(rgbText),
    answer: dirt ? 'dirt road' : other.length ? 'kerb' : 'paint',
    /** The colors not the surface's or the lines' that lie within a step of one: the answer turns if they are taken as one. */
    nearly,
    turns: !dirt && other.length > 0 && nearly.length === other.length,
  };
}

/** Table C: a disagreement between the documentation and the conversion. */
export const disagreementRow = (row: {
  original: string;
  subject: string;
  docs: string;
  code: string;
  answer: string;
}) => ({
  table: 'C',
  ...row,
});

/** An unread value: what, and why. */
export const unreadRow = (original: string, what: string, reason: string) => ({
  table: 'unread',
  original,
  what,
  reason,
});

/** The metres of band [inner, outer] within lanes reaching `lanes` metres from the centre. */
export const within = (inner: number, outer: number, lanes: number) => Math.max(0, Math.min(outer, lanes) - inner);
