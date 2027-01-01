/**
 * A Section's strips of a course of TOP SPEED's ([TOP SPEED road
 * data](../../../docs/originals/top-speed/road-data.md)), as the original's road picture draws them
 * (`topSpeedRoadPicture`): its bands and lines, its forks' pictures, its water and the roads beside its own, each part
 * striped by its place's colors (`partColors`).
 */
import type { CoursePosition, Lateral } from '../../../src/course/course-document.js';
import type { RoadSpan } from '../shared/road-layout.js';
import { partedStrips, type Material } from '../shared/road-surface.js';
import { micrometre, simplified, stripElement } from '../shared/section-writing.js';
import { LANE_METRES } from '../shared/shared-constants.js';
import { partColors, type RoadPart, type TopSpeedLooks } from './top-speed-looks.js';
import { flatPieceMetres, type FlatRun } from './top-speed-placed.js';
import type { TopSpeedReads } from './top-speed-reads.js';
import { besideOffset, type RoadBeside, type TopSpeedRoad } from './top-speed-road-laid.js';
import { LANES } from './top-speed-road-across.js';
import { POSITION_METRES } from './top-speed-road.js';

/** The road's material. */
export const ROAD: Material = 'ASPHALT';

/** A Section as its strips are laid in it: its span, its stations' Positions, its lanes there, left to right, and where each is open. */
export interface StripSpan {
  readonly span: RoadSpan;
  readonly positionAt: (s: number) => CoursePosition;
  readonly present: readonly string[];
  readonly openAt: (lane: string, s: number) => boolean;
}

/** Lane `lane`'s side `side`, `offset` metres right of it. */
export const laneSide = (lane: string, side: 'left' | 'right', offset: number): Lateral => ({ lane, side, offset });

/** The stretch of `[from, to]` within a span; null where there is none. */
const withinSpan = (span: RoadSpan, { from, to }: { readonly from: number; readonly to: number }) => {
  const [a, b] = [Math.max(span.from, from), Math.min(span.to, to)];
  return b - a > 1e-6 ? ([a, b] as const) : null;
};

/**
 * The strips of a part of the road's picture from lateral `left` to `right` over `[a, b]` of a Section, the whole of it
 * unless given, each place's four colors along its stripe (`partedStrips`): a line, or an inner band over the body,
 * only where it is not its body's color.
 */
function partStrips(
  reads: TopSpeedReads,
  { back }: TopSpeedRoad,
  { colorRuns }: TopSpeedLooks,
  { span, positionAt }: StripSpan,
) {
  const runs = colorRuns.map((t) => ({ ...t, from: t.from - span.from, to: t.to - span.from }));
  return (
    left: Lateral | null,
    right: Lateral | null,
    part: RoadPart,
    material: Material | null,
    [a, b]: readonly [number, number] = [span.from, span.to],
  ) =>
    partedStrips(
      runs,
      partColors(reads, part),
      part === 'line' || (part === 'inner' && material === null) ? partColors(reads, 'body') : null,
      reads.words.positions * POSITION_METRES,
      back - span.from,
      a - span.from,
      b - span.from,
      material,
      (x, y, c, m) =>
        stripElement(
          positionAt(span.from + x),
          positionAt(y >= span.to - span.from - 1e-9 ? span.to : span.from + y),
          left,
          right,
          c,
          m,
        ),
    );
}
type PartStrips = ReturnType<typeof partStrips>;

/**
 * The course's own bands: its body over its lanes, each edge's inner band from within the lanes and its outer band
 * beyond it, and the ground beyond them.
 */
function roadBands(
  { across: { edge, innerIn, innerOut } }: TopSpeedReads,
  parted: PartStrips,
  present: readonly string[],
) {
  const [first, last] = [present[0]!, present.at(-1)!];
  const left = (offset: number) => laneSide(first, 'left', offset);
  const right = (offset: number) => laneSide(last, 'right', offset);
  return [
    ...parted(null, left(-edge), 'ground', null),
    ...parted(right(edge), null, 'ground', null),
    ...parted(left(-edge), left(-innerOut), 'outer', ROAD),
    ...parted(left(-innerOut), left(0), 'inner', ROAD),
    ...parted(left(0), right(0), 'body', ROAD),
    ...parted(right(0), right(innerOut), 'inner', ROAD),
    ...parted(right(innerOut), right(edge), 'outer', ROAD),
    ...parted(left(0), left(innerIn), 'inner', null),
    ...parted(right(-innerIn), right(0), 'inner', null),
  ];
}

/**
 * The course's own lines: about each side between its lanes but P's; at P the right half's line, its right half where
 * three lanes lie right of P and both halves where one or two do, none where a side has none (its edge there), by each
 * record's mask, at once where it changes, nor where a fork's pictures are drawn, each half's band at P in its place.
 * REJOINED draws both halves everywhere, so that all its lanes are alike (K, 2027-01-02).
 */
function laneLines(
  { across: { lineHalf } }: TopSpeedReads,
  { run, records, back, recordOf }: TopSpeedRoad,
  parted: PartStrips,
  { span, present, openAt }: StripSpan,
  steps: readonly number[],
) {
  /** The stretches of the span along which both lanes of a pair are open: a lane closed has an edge, not a line. */
  const openOver = (x: string, y: string) =>
    steps.slice(1).reduce<[number, number][]>((over, b, j) => {
      const a = steps[j]!;
      if (![x, y].every((lane) => openAt(lane, a) || openAt(lane, b))) return over;
      if (over.at(-1)?.[1] === a) over.at(-1)![1] = b;
      else over.push([a, b]);
      return over;
    }, []);
  const between = present
    .slice(0, -1)
    .flatMap((x, j) =>
      LANES.indexOf(x) === 2
        ? []
        : openOver(x, present[j + 1]!).flatMap((over) =>
            parted(laneSide(x, 'right', -lineHalf), laneSide(x, 'right', lineHalf), 'line', null, over),
          ),
    );
  if (!(present.includes('c') && present.includes('d'))) return between;
  /** How many lanes lie right of P where P's line is drawn at `s`; none where it is not. */
  const rightOf = (s: number) => {
    const { mask } = records[recordOf(s)]!.record;
    const [left, right] = [(mask >> 4) & 7, (mask >> 1) & 7].map((n) => n.toString(2).replace(/0/g, '').length);
    const at = s - back;
    return left === 0 || run.forks.some((f) => at >= f.from - 1e-6 && at < f.to - 1e-6) ? 0 : right;
  };
  const cuts = [span.from, ...steps.slice(1, -1).filter((s, j) => rightOf(s) !== rightOf(steps[j]!)), span.to];
  const centre = cuts.slice(0, -1).flatMap((a, j) => {
    const n = rightOf(a);
    if (n === 0) return [];
    const halved = n === 3 && !run.merging.length;
    const [left, right] = [laneSide('d', 'left', halved ? 0 : -lineHalf), laneSide('d', 'left', lineHalf)];
    return parted(left, right, 'line', null, [a, cuts[j + 1]!]);
  });
  return [...between, ...centre];
}

/**
 * The course's forks' pictures: each half's band at P, the outer band's pen, striped as it, and the ground's color in the
 * gap between the halves; of no material (the sub program treats a car there as on the road).
 */
function forkStrips(
  { fork: { band } }: TopSpeedReads,
  { run, back }: TopSpeedRoad,
  parted: PartStrips,
  { span, present }: StripSpan,
) {
  const fromP = (x: number): Lateral =>
    present.includes('d') ? laneSide('d', 'left', x) : laneSide(present.at(-1)!, 'right', x);
  return run.forks.flatMap((f) => {
    const over = withinSpan(span, { from: back + f.from, to: back + f.to });
    if (!over) return [];
    return [
      ...(f.left + f.right > 0 ? parted(fromP(-f.left), fromP(f.right), 'ground', null, over) : []),
      ...(f.halves.left ? parted(fromP(-f.left - band), fromP(-f.left), 'outer', null, over) : []),
      ...(f.halves.right ? parted(fromP(f.right), fromP(f.right + band), 'outer', null, over) : []),
    ];
  });
}

/**
 * Water's Strips within a Section, a fixed width on the screen a replacement: a color each of its pieces outward from its
 * inner edge, a lateral by `beside`, its last reaching on outward. A patch has none: its picture shows it.
 */
function waterStrips(
  reads: TopSpeedReads,
  { span, positionAt }: StripSpan,
  flats: readonly FlatRun[],
  beside: (x: number) => Lateral,
) {
  const width = flatPieceMetres(reads);
  return flats.flatMap((w) => {
    const over = w.kind === 'water' && withinSpan(span, w);
    if (!over) return [];
    const [start, end] = [positionAt(over[0]), positionAt(over[1])];
    return w.colors.map((color, k) => {
      const inner = beside(w.lateral + w.side * k * width);
      const outer = k === w.colors.length - 1 ? null : beside(w.lateral + w.side * (k + 1) * width);
      return w.side > 0
        ? stripElement(start, end, inner, outer, color, null)
        : stripElement(start, end, outer, inner, color, null);
    });
  });
}

/**
 * A road beside the course's own within a Section, leaving or merging, named `id`: its P (a merging road's inner side)
 * and its outer side two Boundaries straight between its steps, its water `flats`, its body over its lanes, its lines and
 * its edge's bands as the course's, at P the half's band alone or, of a road `driven`, its edge there too, striped as the course's and drawn over it, of no material (the original slows a car
 * by its lateral alone); null where none of it lies there.
 */
function besideStrips(
  reads: TopSpeedReads,
  parted: PartStrips,
  within: StripSpan,
  { n, from, to }: RoadBeside,
  id: string,
  flats: readonly FlatRun[],
) {
  const { across, fork } = reads;
  const { lineHalf, innerIn, innerOut, edge } = across;
  const over = withinSpan(within.span, { from, to });
  if (!over) return null;
  const [a, b] = over;
  const sign = n.beside === 'right' ? 1 : -1;
  const stations = [
    a,
    ...Array.from({ length: n.steps + 1 }, (_, k) => from + k * n.step).filter((s) => s > a + 1e-6 && s < b - 1e-6),
    b,
  ];
  const [centreId, outerId] = [`${id}-centre`, `${id}-outer`];
  const boundary = (id: string, out: number) => ({
    id,
    knots: simplified(
      stations.map((s): [number, number] => [s, micrometre(besideOffset(n, s - from) + sign * out)]),
    ).map(([s, lateral]) => ({ at: within.positionAt(s), lateral })),
  });
  // A lateral `x` metres out from its P, or from its outer side.
  const fromCentre = (x: number): Lateral => ({ boundary: centreId, offset: micrometre(sign * x) });
  const fromOuter = (x: number): Lateral => ({ boundary: outerId, offset: micrometre(sign * x) });
  const band = (inner: Lateral, outer: Lateral, part: RoadPart) =>
    sign > 0 ? parted(inner, outer, part, null, over) : parted(outer, inner, part, null, over);
  return {
    n,
    boundaries: [boundary(centreId, 0), boundary(outerId, n.lanes * LANE_METRES)],
    strips: [
      ...waterStrips(reads, within, flats, (x) => ({ boundary: centreId, offset: micrometre(x) })),
      ...band(fromCentre(0), fromOuter(0), 'body'),
      ...(n.driven
        ? [
            ...band(fromCentre(-edge), fromCentre(-innerOut), 'outer'),
            ...band(fromCentre(-innerOut), fromCentre(innerIn), 'inner'),
          ]
        : band(fromCentre(0), fromCentre(fork.band), 'outer')),
      ...Array.from({ length: Math.max(0, n.lanes - 1) }, (_, k) =>
        band(fromCentre((k + 1) * LANE_METRES - lineHalf), fromCentre((k + 1) * LANE_METRES + lineHalf), 'line'),
      ).flat(),
      ...band(fromOuter(-innerIn), fromOuter(innerOut), 'inner'),
      ...band(fromOuter(innerOut), fromOuter(edge), 'outer'),
    ],
  };
}

/**
 * All the strips of the Section `within`, written at `steps`, with its water `own` and its
 * roads leaving's `beside`; and the roads beside its own that lie in it.
 */
export function topSpeedStrips(
  reads: TopSpeedReads,
  road: TopSpeedRoad,
  looks: TopSpeedLooks,
  within: StripSpan,
  steps: readonly number[],
  own: readonly FlatRun[],
  beside: readonly (readonly FlatRun[])[],
) {
  const parted = partStrips(reads, road, looks, within);
  const leaving = road.run.leaving.length;
  const besides = road.besides.flatMap((r, j) => {
    const id = j < leaving ? `leaving-${j}` : `joining-${j - leaving}`;
    return besideStrips(reads, parted, within, r, id, beside[j] ?? []) ?? [];
  });
  return {
    strips: [
      ...roadBands(reads, parted, within.present),
      ...waterStrips(reads, within, own, micrometre),
      ...laneLines(reads, road, parted, within, steps),
      ...forkStrips(reads, road, parted, within),
      ...besides.flatMap((r) => r.strips),
    ],
    besides,
  };
}
