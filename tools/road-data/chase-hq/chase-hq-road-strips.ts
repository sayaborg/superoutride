/**
 * CHASE H.Q.'s road as a Section's Strips ([CHASE H.Q. road data](../../../docs/chase-hq-road-data.md)): a band's part in
 * its banks' colors along the road, the lines and edge bands one road's or two roads' pictures show, and the road not
 * taken beside the course's own over its fork.
 */
import type { CoursePosition, Lateral } from '../../../src/course/course-document.js';
import type { ColorStretch } from '../shared/color-stretches.js';
import { withLanePoints } from '../shared/lane-mask.js';
import { straightThrough } from '../shared/piecewise-linear.js';
import { partedStrips, type Material } from '../shared/road-surface.js';
import { micrometre, simplified, stripElement } from '../shared/section-writing.js';
import {
  arrangements,
  compositeOf,
  drawnIntervals,
  narrowGround,
  type FeatureEdge,
  type RoadPicture,
} from '../shared/two-roads.js';
import { laneWidthAt, type LaneAlong } from '../taito/centre-lane.js';
import type { SkyChange } from './chase-hq-backgrounds.js';
import { STEP_METRES } from './chase-hq-heights.js';
import { RECORD_METRES } from './chase-hq-plan.js';
import { beside, roadMaterial, type roadNotTaken } from './chase-hq-road-across.js';
import type { chaseHqRoadLevels, chaseHqRoadPicture, RoadColor } from './chase-hq-road-picture.js';
import type { ChaseHqRecord } from './chase-hq-road.js';

/**
 * A road's place as its records give it: lit, dark (a tunnel's records, at once at their ends, and the course's road
 * under its gates) or the dirt road's (the course's road alone, the sub program drawing the dirt road on road A).
 */
export type Place = 'lit' | 'dark' | 'dirt';

/** A road's places along it, and where they may change beside its records' ends. */
export interface RoadPlaces {
  readonly at: (s: number) => Place;
  readonly ends: readonly number[];
}

/** What a course's road is drawn from. */
export interface RoadDrawing {
  readonly picture: ReturnType<typeof chaseHqRoadPicture>;
  readonly levels: ReturnType<typeof chaseHqRoadLevels>;
  /** A lane's width, metres. */
  readonly lane: number;
  /** Where the course's records begin, metres. */
  readonly back: number;
  readonly lanes: readonly LaneAlong[];
  /** Its colors' stretches, and a color of the road's in a road palette entry. */
  readonly stretches: readonly ColorStretch<SkyChange>[];
  readonly colorOf: (color: RoadColor, palette: number) => number;
  /** The course's road's places and the road not taken's. */
  readonly places: readonly [RoadPlaces, RoadPlaces];
}

/** A Section as its Strips are written: its stations, its size as written and its stations' Positions. */
export interface SectionFrame {
  readonly from: number;
  readonly to: number;
  readonly size: number;
  readonly positionAt: (s: number) => CoursePosition;
  /** Its lanes, left to right. */
  readonly present: readonly string[];
}

/** A band's part: its edges, its body, the ground beyond, or a body line's pen. */
type Part = 'edge' | 'body' | 'ground' | number;

/** A road as its picture is laid: its body's sides at `s` (metres right of P), its centre, and how each is written. */
interface LaidRoad {
  readonly sides: (s: number) => readonly [number, number];
  readonly centre: (s: number) => number;
  readonly written: readonly [Lateral, Lateral];
  readonly line: (x: number) => Lateral;
}

/** Sides as a Section writes them: their values at `knots` to the micrometre, straight between. */
function writtenSides(knots: readonly number[], f: (s: number) => readonly [number, number]) {
  const [left, right] = ([0, 1] as const).map((k) =>
    straightThrough(knots.map((s) => [s, micrometre(f(s)[k])] as const)),
  );
  return (s: number): readonly [number, number] => [left!.at(s), right!.at(s)];
}

/** The Strips of a course's road drawn by `drawing`. */
export function chaseHqRoadStrips({ picture, levels, lane, back, lanes, stretches, colorOf, places }: RoadDrawing) {
  const edge = picture.edgeMetres;
  // A part's colors by bank in a set, at a place: the dirt road its one color across the whole view.
  const partBanks =
    (part: Part, place: Place) =>
    (set: SkyChange): readonly number[] =>
      place === 'dirt'
        ? picture.banks.map(() => colorOf(picture.dirt, set.palette))
        : (place === 'dark' ? picture.dark : picture.banks).map((b) =>
            colorOf(
              part === 'edge' ? b.edge[0]! : part === 'body' ? b.body : part === 'ground' ? b.ground : b.pens[part]!,
              set.palette,
            ),
          );

  // A band's part's Strips over stations `[a, b]` of a Section on road `road`, cut where its places change, each in
  // its place's colors (a line only where its colors are not its body's), in Section metres as the Section writes
  // them, so that a repeat's last stripe ends within it as the Section resolves it.
  const parted = (
    a: number,
    b: number,
    left: Lateral | null,
    right: Lateral | null,
    part: Part,
    material: Material | null,
    frame: SectionFrame,
    road: 0 | 1 = 0,
  ) => {
    const { at: placeAt, ends: placeEnds } = places[road];
    const ends = [...placeEnds];
    for (let k = Math.floor((a - back) / RECORD_METRES) + 1; back + k * RECORD_METRES < b - 1e-9; k++)
      ends.push(back + k * RECORD_METRES);
    const cuts = [
      a,
      ...[...new Set(ends)]
        .filter((s) => s > a + 1e-9 && s < b - 1e-9 && placeAt(s) !== placeAt(s - 1e-6))
        .sort((x, y) => x - y),
      b,
    ];
    const local = (s: number) => Math.min(frame.size, micrometre(s - frame.from));
    const at = (x: number) => frame.positionAt(x >= frame.size - 1e-9 ? frame.to : frame.from + x);
    return cuts.slice(0, -1).flatMap((from, j) => {
      const place = placeAt((from + cuts[j + 1]!) / 2);
      return partedStrips(
        stretches.map((t) => ({ ...t, from: t.from - frame.from, to: t.to - frame.from })),
        partBanks(part, place),
        typeof part === 'number' ? partBanks('body', place) : null,
        RECORD_METRES,
        back - frame.from,
        local(from),
        local(cuts[j + 1]!),
        material,
        (x, y, c, m) => stripElement(at(x), at(y), left, right, c, m),
      );
    });
  };

  // A road's picture as the TC0150ROD draws it at its nearest row, metres from its centre: an edge band, its body
  // over six lanes with the lines its body line draws (those beyond six lanes lie under its edges), an edge band. A
  // road laid where it passes (`compositeOf`) draws its lines only within its body's sides, each clipped to them.
  const half = 3 * lane;
  const lines = picture.lines.filter((l) => l.left >= -half && l.right <= half);
  const road: RoadPicture = [
    { at: -half - edge, right: 'edge' },
    { at: -half, right: 'surface' },
    ...lines.flatMap((l) => [
      { at: l.left, right: 'line' as const },
      { at: l.right, right: 'surface' as const },
    ]),
    { at: half, right: 'edge' },
    { at: half + edge, right: 'outside' },
  ];
  const lineAt = lines.flatMap((l) => [l.left, l.right]);
  const feature = (e: FeatureEdge) => road.findIndex((f) => f.at === e.at);

  // A laid road's picture's edges at `s`, its lines clipped to its body's sides, and which side each line's edge is
  // clipped to (-1, 1, or 0 where it lies within).
  const placed = (r: LaidRoad, s: number) => {
    const [l, rr] = r.sides(s);
    const c = r.centre(s);
    // A line's edge within a micrometre of a side lies on it, as the Section writes laterals.
    const clips = lineAt.map((x) => (c + x < l + 1e-6 ? -1 : c + x > rr - 1e-6 ? 1 : 0));
    return {
      edges: [l - edge, l, ...lineAt.map((x, k) => (clips[k]! < 0 ? l : clips[k]! > 0 ? rr : c + x)), rr, rr + edge],
      clips,
    };
  };
  // The Strips of laid roads' pictures over `[a, b]`, the roads straight between `knots`: each line, and with
  // `edges` each edge band, the pictures show in the TC0150ROD's order, between its two features' edges, cut where
  // the arrangement changes (`arrangements`, a line clipped where a body's side crosses it) and drawn in where it
  // narrows to nothing (`drawnIntervals`), striped by its banks, a line only where its color is not the body's.
  const pictureStrips = (
    a: number,
    b: number,
    roads: readonly LaidRoad[],
    knots: readonly number[],
    edges: boolean,
    frame: SectionFrame,
  ) => {
    const breaks = [...knots];
    for (let i = 0; i + 1 < knots.length; i++) {
      const [s0, s1] = [knots[i]!, knots[i + 1]!];
      for (const r of roads)
        for (const x of lineAt)
          for (const k of [0, 1]) {
            const d = (s: number) => r.centre(s) + x - r.sides(s)[k]!;
            const [d0, d1] = [d(s0), d(s1)];
            if (d0 * d1 < 0) breaks.push(s0 + ((s1 - s0) * d0) / (d0 - d1));
          }
    }
    const edgesAt = (s: number) => roads.map((r) => placed(r, s).edges);
    const regimes = arrangements(
      a,
      b,
      breaks,
      (s) => edgesAt(s).flat(),
      (s) => {
        const clips = roads.map((r) => placed(r, s).clips);
        const list = compositeOf(
          edgesAt(s),
          roads.map(() => road),
          levels,
        ).map((i) => ({ ...i, clips }));
        return { key: JSON.stringify(list), intervals: list };
      },
    );
    const writtenAt = (e: FeatureEdge, clips: readonly (readonly number[])[]) => {
      const r = roads[e.road]!;
      const k = feature(e);
      if (k === 0) return beside(r.written[0], -edge);
      if (k === road.length - 1) return beside(r.written[1], edge);
      if (k === 1) return r.written[0];
      if (k === road.length - 2) return r.written[1];
      const clip = clips[e.road]![k - 2]!;
      return clip < 0 ? r.written[0] : clip > 0 ? r.written[1] : r.line(lineAt[k - 2]!);
    };
    const across = (i: { left: FeatureEdge; right: FeatureEdge }) => (s: number) =>
      edgesAt(s)[i.right.road]![feature(i.right)]! - edgesAt(s)[i.left.road]![feature(i.left)]!;
    return [...drawnIntervals(regimes, across)].flatMap(({ interval, from, to }) => {
      if (interval.paint === 'edge' && !edges) return [];
      const [left, right] = [writtenAt(interval.left, interval.clips), writtenAt(interval.right, interval.clips)];
      if (interval.paint === 'edge')
        return parted(from, to, left, right, 'edge', null, frame, interval.left.road as 0 | 1);
      const k = [feature(interval.left), feature(interval.right)].find((j) => j >= 2 && j < road.length - 2)!;
      const pen = lines[Math.floor((k - 2) / 2)]!.pen;
      return parted(from, to, left, right, pen, null, frame, interval.left.road as 0 | 1);
    });
  };

  // The course's lanes' sides at `s` as a Section writes its lanes, each lane's width to the micrometre, at its
  // Section's end `end` the width before the cut.
  const writtenLaneSides =
    (end: number) =>
    (s: number): readonly [number, number] => [
      -[0, 1, 2].reduce((sum, k) => sum + micrometre(laneWidthAt(lanes[k]!, s, s === end)), 0),
      [3, 4, 5].reduce((sum, k) => sum + micrometre(laneWidthAt(lanes[k]!, s, s === end)), 0),
    ];

  // The course's road laid over a Section straight between `knots`: its lanes' sides, or `across` (metres right of P)
  // where its picture is not its lanes'; its centre P.
  const courseRoad = (
    { present, to }: SectionFrame,
    knots: readonly number[],
    across?: readonly [number, number],
  ): LaidRoad => ({
    sides: across ? () => across : writtenSides(knots, writtenLaneSides(to)),
    centre: () => 0,
    written: across ?? [
      { lane: present[0]!, side: 'left', offset: 0 },
      { lane: present.at(-1)!, side: 'right', offset: 0 },
    ],
    line: (x) => micrometre(x),
  });

  return {
    /** A band's part's Strips over stations `[a, b]` of a Section, from lateral `left` to `right`. */
    parted,
    /**
     * The course's road's lines alone over `[a, b]` of a Section, straight between the stations `steps` it writes its
     * lanes at.
     */
    lines: (a: number, b: number, steps: readonly number[], frame: SectionFrame, across?: readonly [number, number]) =>
      pictureStrips(a, b, [courseRoad(frame, steps, across)], steps, false, frame),
    /** The course's road and `other` over `[a, b]` of a Section, two roads: the lines and edge bands their pictures show. */
    twoRoads: (
      a: number,
      b: number,
      steps: readonly number[],
      other: LaidRoad,
      knots: readonly number[],
      frame: SectionFrame,
    ) => pictureStrips(a, b, [courseRoad(frame, steps), other], knots, true, frame),
    /** The course's lanes' sides as a Section writes them. */
    sides: (frame: SectionFrame) => courseRoad(frame, [frame.from, frame.to]).written,
  };
}
type ChaseHqRoadStrips = ReturnType<typeof chaseHqRoadStrips>;

/** The road not taken as a course lies beside it: its table's road. */
export interface RoadNotTakenLaid {
  readonly road: ReturnType<typeof roadNotTaken>;
  /** The station `k` of its table's steps after its start. */
  readonly stationAt: (k: number) => number;
  /** Its P at station `s`, metres right of the course's, straight between its table's steps. */
  readonly offsetAt: (s: number) => number;
  /** Its records from the course's start. */
  readonly records: readonly ChaseHqRecord[];
}

/**
 * The road not taken over a Section's stretch `[a, b]` of the fork's 197 m, drawn with the course's road as two roads
 * in the TC0150ROD's order (`chaseHqRoadLevels`), the course's road 0 (its road A) and the road not taken road 1 (its
 * road B): its sides and its centre three Boundaries straight between its table's steps; its body over its lanes, striped
 * as the course's, and each edge band and line the pictures show (`strips`); its material within the limits `limits`,
 * and the ground between the two roads where it is no wider than `OPEN` asphalt (`narrowGround`, each road's facing half
 * its edge band beyond its lanes) (`over`).
 */
export function roadNotTakenStrips(
  { picture, lanes, back }: RoadDrawing,
  strips: ChaseHqRoadStrips,
  { road, stationAt, offsetAt, records }: RoadNotTakenLaid,
  [a, b]: readonly [number, number],
  [limitLeft, limitRight]: readonly [number, number],
  frame: SectionFrame,
) {
  const { positionAt } = frame;
  const edge = picture.edgeMetres;
  // Every edge is straight between the table's steps, on which the lanes' steps lie, and the lanes' points.
  const knots = withLanePoints(
    [
      a,
      ...Array.from({ length: road.steps + 1 }, (_, k) => stationAt(k)).filter((s) => s > a + 1e-6 && s < b - 1e-6),
      b,
    ],
    lanes,
  );
  // The knots on the heights' steps and the lanes' points, where the Section writes its lanes, straight between.
  const onSteps = withLanePoints(
    knots.filter(
      (s, i) =>
        i === 0 ||
        i === knots.length - 1 ||
        Math.abs((s - back) / STEP_METRES - Math.round((s - back) / STEP_METRES)) < 1e-6,
    ),
    lanes,
  );
  const sideOf = (s: number) => {
    const [l, r] = road.edges(s - back);
    return [offsetAt(s) + l, offsetAt(s) + r] as const;
  };
  const boundaryOf = (id: string, f: (s: number) => number) => ({
    id,
    knots: simplified(knots.map((s) => [s, micrometre(f(s))] as [number, number])).map(([s, lateral]) => ({
      at: positionAt(s),
      lateral,
    })),
  });
  const boundaries = [
    boundaryOf('not-taken-left', (s) => sideOf(s)[0]),
    boundaryOf('not-taken-right', (s) => sideOf(s)[1]),
    boundaryOf('not-taken-centre', offsetAt),
  ];
  const left = { boundary: 'not-taken-left', offset: 0 },
    right = { boundary: 'not-taken-right', offset: 0 };
  const notTakenRoad: LaidRoad = {
    sides: writtenSides(knots, sideOf),
    centre: offsetAt,
    written: [left, right],
    line: (x) => ({ boundary: 'not-taken-centre', offset: micrometre(x) }),
  };
  // Its colors and stripes the course's (`chaseHqRoadLevels`: its banks are the course's row by row).
  const drawn = [
    ...strips.parted(a, b, left, right, 'body', null, frame, 1),
    ...strips.twoRoads(a, b, onSteps, notTakenRoad, knots, frame),
  ];
  // Its material where its inner edge band lies within the limit on its side (a tunnel's wall may leave it all
  // out), and the ground between the roads where it is no wider than OPEN, both measured outward from the course:
  // that from the course's edge band to the road not taken's lanes, sides that never cross where the ground
  // narrows to nothing.
  const material = roadMaterial(records[Math.floor((a - back) / RECORD_METRES + 1e-9)]!);
  const onRight = road.beside === 'right';
  // The course's lanes' sides, metres right of P.
  const laneSides = (s: number): readonly [number, number] => [
    -[0, 1, 2].reduce((sum, k) => sum + laneWidthAt(lanes[k]!, s), 0),
    [3, 4, 5].reduce((sum, k) => sum + laneWidthAt(lanes[k]!, s), 0),
  ];
  const outward = (f: (s: number) => number) =>
    straightThrough(knots.map((s) => [s, (onRight ? 1 : -1) * f(s)] as const));
  const inner = outward((s) => (onRight ? sideOf(s)[0] - edge : sideOf(s)[1] + edge));
  const apart = outward((s) => (onRight ? sideOf(s)[0] - laneSides(s)[1] : sideOf(s)[1] - laneSides(s)[0]) / 2);
  const course = strips.sides(frame);
  const over = [
    ...inner
      .atMost(onRight ? limitRight : -limitLeft)
      .map((q) =>
        onRight
          ? stripElement(
              positionAt(q.from),
              positionAt(q.to),
              beside(left, -edge),
              { boundary: 'outer-right', offset: 0 },
              null,
              material,
            )
          : stripElement(
              positionAt(q.from),
              positionAt(q.to),
              { boundary: 'outer-left', offset: 0 },
              beside(right, edge),
              null,
              material,
            ),
      ),
    ...narrowGround(apart, [edge, edge], 1).map((q) =>
      onRight
        ? stripElement(positionAt(q.from), positionAt(q.to), beside(course[1], edge), left, null, material)
        : stripElement(positionAt(q.from), positionAt(q.to), right, beside(course[0], -edge), null, material),
    ),
  ];
  return { strips: drawn, over, boundaries };
}
