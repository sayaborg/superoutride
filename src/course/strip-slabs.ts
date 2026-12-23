import type { StripBudget } from './strip-budget.js';
import { lastStarted } from '../core/math.js';
import { UNSLICED, type WorkSlices } from '../core/work-slices.js';

/** Original affine arithmetic retained when a material edge is split at unrelated stations. */
export interface StripEdgeLine {
  readonly start: number;
  readonly end: number;
  readonly from: number;
  readonly to: number;
  /** Retain the canonical line and its exact endpoint values when subdividing. */
  readonly anchored?: true;
}

/** One affine piece of an expanded Strip. Null left/right denotes the corresponding open side. */
export interface StripPiece<Value = number | null> {
  readonly start: number;
  readonly end: number;
  readonly left: StripEdgeLine | null;
  readonly right: StripEdgeLine | null;
  /** Opaque cell payload. */
  readonly value: Value;
}
export interface StripSlab<Value = number | null> {
  readonly start: number;
  readonly end: number;
  readonly active: number;
  readonly spans: readonly StripPiece<Value>[];
}

export function stripEdgeAt(piece: StripPiece<unknown>, side: 'left' | 'right', s: number): number {
  const line = piece[side];
  if (line === null) return side === 'left' ? -Infinity : Infinity;
  return line.anchored && s === line.start
    ? line.from
    : line.anchored && s === line.end
      ? line.to
      : line.from + (line.to - line.from) * ((s - line.start) / (line.end - line.start));
}

/** One side of a piece that is not open. */
interface StripEdge {
  readonly piece: StripPiece<unknown>;
  readonly side: 'left' | 'right';
  readonly line: StripEdgeLine;
}

/** The edges of `pieces`, in their order, each piece's left before its right. */
const edgesOf = (pieces: readonly StripPiece<unknown>[]): StripEdge[] =>
  pieces.flatMap((piece) =>
    (['left', 'right'] as const).flatMap((side) => {
      const line = piece[side];
      return line === null ? [] : [{ piece, side, line }];
    }),
  );

/** `stations` in order, each once. */
const inOrder = (stations: readonly number[]) => [...new Set(stations)].sort((a, b) => a - b);

/** The stretches from 0 to `length` over which the same `pieces` run, each with those, in declaration order. */
function* stretchesOf<Value>(length: number, pieces: readonly StripPiece<Value>[]) {
  const stations = inOrder([0, length, ...pieces.flatMap((piece) => [piece.start, piece.end])]);
  const starting = pieces.map((piece, order) => ({ piece, order })).sort((a, b) => a.piece.start - b.piece.start);
  let next = 0,
    running: typeof starting = [];
  for (let i = 0; i + 1 < stations.length; i++) {
    const [start, end] = [stations[i]!, stations[i + 1]!];
    running = running.filter(({ piece }) => piece.end > start);
    while (next < starting.length && starting[next]!.piece.start <= start) running.push(starting[next++]!);
    running.sort((a, b) => a.order - b.order);
    yield { start, end, running: running.map(({ piece }) => piece) };
  }
}

/** The stations strictly between `start` and `end` at which two of the `edges` cross. */
function crossings(edges: readonly StripEdge[], start: number, end: number): number[] {
  const stations: number[] = [];
  const ends = edges.map(
    ({ piece, side }) => [stripEdgeAt(piece, side, start), stripEdgeAt(piece, side, end)] as const,
  );
  ends.forEach(([a0, a1], a) => {
    for (let b = a + 1; b < ends.length; b++) {
      const d0 = a0 - ends[b]![0],
        d1 = a1 - ends[b]![1];
      if (!(Math.sign(d0) * Math.sign(d1) < 0)) continue;
      const s = start + ((end - start) * d0) / (d0 - d1);
      if (s > start && s < end) stations.push(s);
    }
  });
  return stations;
}

/** The line of an edge from `start` to `end`: an anchored one whole, another cut to them. */
const lineOver = ({ piece, side, line }: StripEdge, start: number, end: number): StripEdgeLine =>
  Object.freeze(
    line.anchored
      ? { ...line }
      : { start, end, from: stripEdgeAt(piece, side, start), to: stripEdgeAt(piece, side, end) },
  );

/**
 * The spans from `start` to `end`, where no edges cross, of `pieces` that all run through: between neighbouring edges
 * the value of the last piece declared that covers them, else `outside`; neighbours of one value are one span.
 */
function resolveSpans<Value>(
  pieces: readonly StripPiece<Value>[],
  outside: Value,
  start: number,
  end: number,
): StripPiece<Value>[] {
  const middle = start + (end - start) / 2;
  const edges = edgesOf(pieces)
    .map((edge) => ({ edge, x: stripEdgeAt(edge.piece, edge.side, middle) }))
    .sort((a, b) => a.x - b.x)
    .filter(({ x }, k, sorted) => k === 0 || x !== sorted[k - 1]!.x);
  const xs = [-Infinity, ...edges.map(({ x }) => x), Infinity];
  // A span's right edge and the next one's left are one line.
  const lines = [null, ...edges.map(({ edge }) => lineOver(edge, start, end)), null];
  const lastFirst = pieces
    .map((piece) => ({
      left: stripEdgeAt(piece, 'left', middle),
      right: stripEdgeAt(piece, 'right', middle),
      value: piece.value,
    }))
    .reverse();
  const spans: StripPiece<Value>[] = [];
  for (let k = 0; k + 1 < xs.length; k++) {
    // Every edge already bounds a cell; interval containment avoids an unrepresentable interior witness.
    const { value } = lastFirst.find(({ left, right }) => left <= xs[k]! && xs[k + 1]! <= right) ?? { value: outside };
    const merged = spans.length > 0 && spans.at(-1)!.value === value;
    const left = merged ? spans.pop()!.left : lines[k]!;
    spans.push({ start, end, left, right: lines[k + 1]!, value });
  }
  return spans;
}

/**
 * Split first where a piece starts or ends, then where two edges cross: between those stations a slab's spans hold
 * throughout. Declaration order remains authoritative. The work pauses between slabs when `slices` is due.
 */
export async function resolveStripSlabs<Value>(
  length: number,
  pieces: readonly StripPiece<Value>[],
  outside: Value,
  path: string,
  budget: StripBudget,
  slices: WorkSlices = UNSLICED,
): Promise<readonly StripSlab<Value>[]> {
  const slabs: StripSlab<Value>[] = [];
  for (const { start: from, end: to, running } of stretchesOf(length, pieces)) {
    const cuts = inOrder([from, ...crossings(edgesOf(running), from, to), to]);
    for (let j = 0; j + 1 < cuts.length; j++) {
      if (slices.due()) await slices.pause();
      const [start, end] = [cuts[j]!, cuts[j + 1]!];
      const spans = resolveSpans(running, outside, start, end);
      budget.spend('stripSpans', spans.length, path, "The Section's resolved Strip spans");
      slabs.push(
        Object.freeze({
          start,
          end,
          active: running.length,
          spans: Object.freeze(spans.map((span) => Object.freeze(span))),
        }),
      );
    }
  }
  return Object.freeze(slabs);
}

/** Half-open station ownership, with the final slab also owning the Section terminal. */
export function stripSlabAt(slabs: readonly StripSlab<unknown>[], s: number): number {
  return lastStarted(0, slabs.length, (i) => slabs[i]!.start, s);
}

/** Point ownership compares shifted edges directly, without adding an origin back to l. */
export function stripSpanAt<Value>(slab: StripSlab<Value>, s: number, l: number, lateralOrigin = 0): StripPiece<Value> {
  return slab.spans[
    lastStarted(0, slab.spans.length, (i) => stripEdgeAt(slab.spans[i]!, 'left', s) - lateralOrigin, l)
  ]!;
}
