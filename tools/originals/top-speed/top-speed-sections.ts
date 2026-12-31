/**
 * A course of TOP SPEED's Sections: its lanes, its limits, its strips, its things and its skies in each, with where the
 * roads beside its own part from it and join it.
 */
import type { CoursePosition, LaneDocument } from '../../../src/course/course-document.js';
import { centreLaneFrom, laneWidthAt } from '../taito/centre-lane.js';
import { sectionEnvironments, type CourseSkies } from '../taito/section-environments.js';
import { contractUnmet } from '../shared/conversion-errors.js';
import { withLanePoints } from '../shared/lane-mask.js';
import type { RoadSpan, SectionParts } from '../shared/road-layout.js';
import { lateralLine, micrometre, spriteElement, widthLine } from '../shared/section-writing.js';
import { STEP_METRES } from './top-speed-heights.js';
import { partColors, type TopSpeedLooks } from './top-speed-looks.js';
import type { TopSpeedPlaced } from './top-speed-placed.js';
import { RECORD_METRES } from './top-speed-plan.js';
import type { TopSpeedReads } from './top-speed-reads.js';
import type { TopSpeedRoad } from './top-speed-road-laid.js';
import { LANES, spanLimits } from './top-speed-road-across.js';
import { laneSide, ROAD, topSpeedStrips } from './top-speed-strips.js';

/** The stations a road's heights step at over `[from, to]`, with its ends. */
function stepsOver(back: number, from: number, to: number) {
  const out = [from];
  for (let s = Math.ceil((from - back) / STEP_METRES + 1e-3) * STEP_METRES + back; s < to - 1e-3; s += STEP_METRES)
    out.push(s);
  return [...out, to];
}

/**
 * Where each road merging comes in: on its lane one out from P's nearest, from where that lane opens as the roads meet;
 * its parting where its fork's road leaving begins, if it has one.
 */
function joiningsOf({ run, back, lanes }: TopSpeedRoad) {
  return run.merging.map((m, j) => {
    const lane = m.beside === 'right' ? 'e' : 'b';
    const meet = back + m.to * RECORD_METRES;
    const knots = lanes[LANES.indexOf(lane)]!.pieces.flatMap((p) => p.knots);
    const opens = knots.find(
      ([at, w], i) => w === 0 && (knots[i + 1]?.[1] ?? 0) > 0 && Math.abs(at - meet) < STEP_METRES * 3,
    );
    if (!opens) throw contractUnmet(`${run.name}'s lane ${lane} does not open where its road ${j} merges`);
    return {
      s: opens[0],
      lane,
      parting: m.fork === null ? null : back + run.leaving[m.fork]!.from * RECORD_METRES,
      courses: m.courses,
    };
  });
}

/** A course's Sections by their spans, in order along it. */
export function topSpeedSections(
  reads: TopSpeedReads,
  road: TopSpeedRoad,
  placed: TopSpeedPlaced,
  looks: TopSpeedLooks,
  skies: CourseSkies,
) {
  const { run, back, length, cuts } = road;
  const { edge, innerOut } = reads.across;
  const joinings = joiningsOf(road);
  const centreFrom = (from: number) => centreLaneFrom(run.name, road.lanes, ['d', 'c'], cuts, length, from);

  return (span: RoadSpan, positionAt: (s: number) => CoursePosition, spans: readonly RoadSpan[]): SectionParts => {
    const steps = stepsOver(back, span.from, span.to);
    // Its lanes, at the heights' steps and at the lanes' points.
    const stations = withLanePoints(steps, road.lanes);
    const widthOf = (k: number, s: number) => laneWidthAt(road.lanes[k]!, s, s === span.to);
    const lanes = LANES.flatMap((id, k): Extract<LaneDocument, { kind: 'lane' }>[] => {
      const widths = stations.map((s): [number, number] => [s, micrometre(widthOf(k, s))]);
      return widths.some(([, w]) => w !== 0) ? [{ kind: 'lane', id, width: widthLine(widths, positionAt) }] : [];
    });
    const present = lanes.map((l) => l.id);
    // P lies between lanes c and d: the centre lane d's centre half its width right of it, or c's half left.
    const { lane: centerLane, side } = centreFrom(span.from);
    const centre = stations.map((s): [number, number] => [
      s,
      micrometre((side * widthOf(LANES.indexOf(centerLane), s)) / 2),
    ]);
    const limits = spanLimits(road.along, span.from, span.to, road.ground);
    const { strips, besides } = topSpeedStrips(
      reads,
      road,
      looks,
      { span, positionAt, present },
      steps,
      placed.own.flats,
      placed.beside.flats,
    );
    // The road leaving that parts from its own at its start, where cars drive both.
    const parts = besides.find(
      ({ n }) => 'from' in n && n.driven && Math.abs(back + n.from * RECORD_METRES - span.from) < 1e-6,
    );
    // Its lanes' farthest reach either side of P over it, where the ground beyond its edges begins.
    const reachOf = (side: readonly number[]) =>
      Math.max(...stations.map((s) => side.reduce((sum, k) => sum + widthOf(k, s), 0)));
    const [l, r] = [-reachOf([0, 1, 2]), reachOf([3, 4, 5])];
    const outerBand = (from: number, to: number) => ({
      left: from,
      right: to,
      colors: partColors(reads, 'outer')(looks.colorsAt(span.from)),
      material: ROAD,
    });
    const [first, last] = [present[0]!, present.at(-1)!];
    return {
      lanes,
      centerLane,
      centerLateral: lateralLine(centre, positionAt),
      linkLane: centreFrom(span.to).lane,
      strips,
      sprites: placed.things
        .filter((t) => t.s >= span.from && (t.s < span.to || (span.to >= length - 1e-6 && t.s <= span.to)))
        .flatMap((t) =>
          t.sprites.map((sprite) =>
            spriteElement({ ...sprite, at: positionAt(t.s), lateral: t.lateral + sprite.lateral }),
          ),
        ),
      boundaries: besides.flatMap((n) => n.boundaries),
      // Its parting: its Section begins where the road leaving does, its own taking the other side; none where no one
      // drives the other, the HUD then the original's (K, 2026-12-20).
      parting: parts
        ? { side: parts.n.beside === 'right' ? 'left' : 'right', roadNotTaken: parts.boundaries.map(({ id }) => id) }
        : null,
      // Where they join, each road merging's on its lane, whose roads come in, and the parting it mirrors.
      joinings: joinings
        .filter((g) => g.s >= span.from - 1e-6 && g.s < span.to - 1e-6)
        .sort((a, b) => a.s - b.s)
        .map((g) => ({
          kind: 'joining' as const,
          at: positionAt(g.s),
          lane: g.lane,
          parting: g.parting === null ? null : spans.find(({ from }) => Math.abs(from - g.parting!) < 1e-6)!.id,
          courses: g.courses,
        })),
      outermost: [
        {
          band: outerBand(l - edge, l - innerOut),
          left: laneSide(first, 'left', -edge),
          right: laneSide(first, 'left', -innerOut),
        },
        {
          band: outerBand(r + innerOut, r + edge),
          left: laneSide(last, 'right', innerOut),
          right: laneSide(last, 'right', edge),
        },
      ],
      limits,
      environments: sectionEnvironments(skies, span, positionAt),
    };
  };
}
