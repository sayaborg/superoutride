const TAU = Math.PI * 2;

export interface Vec2 {
  readonly x: number;
  readonly z: number;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** The least and the greatest of `values`, read once, however many: Infinity and -Infinity of none. */
export function extentOf(values: Iterable<number>): readonly [least: number, greatest: number] {
  let [least, greatest] = [Infinity, -Infinity];
  for (const value of values) {
    least = Math.min(least, value);
    greatest = Math.max(greatest, value);
  }
  return [least, greatest];
}

/**
 * The last of the whole numbers from `first` up to `end` whose start `startOf`, ascending with them, is at or before
 * `at`; `first` where none is.
 */
export function lastStarted(first: number, end: number, startOf: (index: number) => number, at: number): number {
  let low = first;
  let high = end;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (startOf(mid) <= at) low = mid + 1;
    else high = mid;
  }
  return Math.max(first, low - 1);
}

function wrapPositive(value: number, period: number): number {
  if (!(period > 0)) throw new RangeError('period must be > 0');
  const wrapped = value % period;
  return wrapped < 0 ? wrapped + period : wrapped;
}

// Normalize to (-period/2, +period/2].
function wrapSigned(delta: number, period: number): number {
  if (!(period > 0)) throw new RangeError('period must be > 0');
  const half = period * 0.5;
  let wrapped = wrapPositive(delta + half, period) - half;
  if (wrapped <= -half) wrapped = half;
  return wrapped;
}

export function wrapAngle(angle: number): number {
  return wrapSigned(angle, TAU);
}

export function tangentFromHeading(heading: number): Vec2 {
  return { x: Math.sin(heading), z: Math.cos(heading) };
}

export function normalFromHeading(heading: number): Vec2 {
  return { x: Math.cos(heading), z: -Math.sin(heading) };
}
