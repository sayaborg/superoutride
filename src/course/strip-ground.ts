import type { StripBudget } from './strip-budget.js';
import { COURSE_DOCUMENT_LIMITS } from './course-limits.js';
import { resolveStripSlabs, stripEdgeAt, type StripPiece, type StripSlab } from './strip-slabs.js';
import { UNSLICED, type WorkSlices } from '../core/work-slices.js';

export const STRIP_ACTIVE_LIMIT = COURSE_DOCUMENT_LIMITS.activeStrips;

/**
 * A Section's resolved color slabs, packed: slab `i` spans `[stations[i], stations[i + 1])` with `active[i]` active
 * Strips, and its spans, left to right, are `firstSpan[i]` up to `firstSpan[i + 1]`. Each span has its color (`-1`
 * transparent) and, after its slab's first span, its left edge's laterals at its slab's start and end (`edges`, two per
 * span), the right edge of the span before it; a slab's first span is open to the left and its last to the right.
 */
interface PackedSlabs {
  readonly count: number;
  readonly stations: Float64Array;
  readonly active: Uint8Array;
  readonly firstSpan: Uint32Array;
  readonly colors: Int32Array;
  readonly edges: Float64Array;
}

function packSlabs(slabs: readonly StripSlab[]): PackedSlabs {
  const spans = slabs.reduce((sum, slab) => sum + slab.spans.length, 0);
  const packed = {
    count: slabs.length,
    stations: new Float64Array(slabs.length + 1),
    active: new Uint8Array(slabs.length),
    firstSpan: new Uint32Array(slabs.length + 1),
    colors: new Int32Array(spans),
    edges: new Float64Array(2 * spans),
  };
  let span = 0;
  slabs.forEach((slab, i) => {
    packed.stations[i] = slab.start;
    packed.active[i] = slab.active;
    packed.firstSpan[i] = span;
    slab.spans.forEach((piece, k) => {
      packed.colors[span] = piece.value ?? -1;
      if (k > 0) {
        packed.edges[2 * span] = stripEdgeAt(piece, 'left', slab.start);
        packed.edges[2 * span + 1] = stripEdgeAt(piece, 'left', slab.end);
      }
      span++;
    });
  });
  packed.stations[slabs.length] = slabs.at(-1)?.end ?? 0;
  packed.firstSpan[slabs.length] = span;
  return packed;
}

/** The left edge of `span` in `slab` at station `s`: affine over the slab, exact at its ends. */
function edgeAt(packed: PackedSlabs, slab: number, span: number, s: number): number {
  const a = packed.stations[slab]!,
    b = packed.stations[slab + 1]!,
    from = packed.edges[2 * span]!,
    to = packed.edges[2 * span + 1]!;
  return s === a ? from : s === b ? to : from + (to - from) * ((s - a) / (b - a));
}

/** The slab owning `s`: half-open, the last also owning the Section's end. */
function slabAt(packed: PackedSlabs, s: number): number {
  let lo = 0,
    hi = packed.count;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (packed.stations[mid]! <= s) lo = mid + 1;
    else hi = mid;
  }
  return Math.max(0, lo - 1);
}

export interface StripGround {
  readonly length: number;
  /** The least and greatest laterals its colored spans reach over its length (Infinity and -Infinity for none). */
  readonly coverage: Readonly<{ left: number; right: number }>;
  readonly reader: StripSlabReader;
  readonly metrics: {
    readonly expandedStrips: number;
    readonly maxActiveStrips: number;
  };
}

/**
 * Caller-owned scratch for one resolved slab: its stations `[start, end)` and its spans left to right, each span's RGB555
 * color (`-1` transparent) in `colors`, and after the first span its left edge's laterals at `start` and at `end` in
 * `edges` (two per span after the first, the right edge of the span before it); the first span is open to the left and
 * the last to the right.
 */
export interface StripSlabTarget {
  start: number;
  end: number;
  colors: number[];
  edges: number[];
}
/**
 * Caller-owned scratch for the resolved Strips at one station: the active Strips of the slab owning it and its `count`
 * spans left to right, span `k`'s RGB555 color in `colors[k]` (`-1` transparent) and, after the first, its left edge's
 * lateral at the station in `edges[k]` (the right edge of the span before it); the first span is open to the left and the
 * last to the right.
 */
export interface StripStationTarget {
  count: number;
  active: number;
  colors: Int32Array;
  edges: Float64Array;
}
export interface StripSlabReader {
  /** The resolved slabs' count, the last also owning the ground's end. */
  readonly slabCount: number;
  /** Resolved slab `slab`, as compiled: copied into `target`, which it returns. */
  readSlab(slab: number, target: StripSlabTarget): StripSlabTarget;
  /**
   * The resolved Strips at station `s`, of the slab owning it, copied into `target`, its arrays grown when they are
   * short: the span containing a lateral l is the last whose left edge is at most l.
   */
  readStation(s: number, target: StripStationTarget): void;
}

/**
 * Compile a Section's resolved Strips, the resolution pausing when `slices` is due. Storage is private; each renderer
 * owns its reading scratch.
 */
export async function compileStripGround(
  length: number,
  pieces: readonly StripPiece[],
  path: string,
  budget: StripBudget,
  slices: WorkSlices = UNSLICED,
): Promise<StripGround> {
  const slabs = packSlabs(await resolveStripSlabs(length, pieces, null, path, budget, slices));
  const metrics = Object.freeze({
    expandedStrips: pieces.length,
    maxActiveStrips: slabs.active.reduce((max, active) => Math.max(max, active), 0),
  });
  let left = Infinity,
    right = -Infinity;
  for (let i = 0; i < slabs.count; i++)
    for (let span = slabs.firstSpan[i]!; span < slabs.firstSpan[i + 1]!; span++)
      if (slabs.colors[span]! >= 0)
        for (const s of [slabs.stations[i]!, slabs.stations[i + 1]!]) {
          left = Math.min(left, span === slabs.firstSpan[i] ? -Infinity : edgeAt(slabs, i, span, s));
          right = Math.max(right, span + 1 === slabs.firstSpan[i + 1] ? Infinity : edgeAt(slabs, i, span + 1, s));
        }
  const coverage = Object.freeze({ left, right });
  const reader: StripSlabReader = Object.freeze({
    slabCount: slabs.count,
    readSlab(slab: number, target: StripSlabTarget) {
      const first = slabs.firstSpan[slab]!,
        last = slabs.firstSpan[slab + 1]!;
      target.start = slabs.stations[slab]!;
      target.end = slabs.stations[slab + 1]!;
      target.colors.length = target.edges.length = 0;
      for (let span = first; span < last; span++) {
        target.colors.push(slabs.colors[span]!);
        if (span > first) target.edges.push(slabs.edges[2 * span]!, slabs.edges[2 * span + 1]!);
      }
      return target;
    },
    readStation(s: number, target: StripStationTarget) {
      const slab = slabAt(slabs, s),
        first = slabs.firstSpan[slab]!,
        count = slabs.firstSpan[slab + 1]! - first;
      target.active = slabs.active[slab]!;
      target.count = count;
      if (target.colors.length < count) {
        const size = 2 ** Math.ceil(Math.log2(count));
        target.colors = new Int32Array(size);
        target.edges = new Float64Array(size);
      }
      target.colors[0] = slabs.colors[first]!;
      target.edges[0] = -Infinity;
      for (let k = 1; k < count; k++) {
        target.colors[k] = slabs.colors[first + k]!;
        target.edges[k] = edgeAt(slabs, slab, first + k, s);
      }
    },
  });
  return Object.freeze({ length, coverage, metrics, reader });
}
