/**
 * A course of JALECO's driving board ([Original road data](../../../docs/originals/README.md#two-roads), [CISCO HEAT
 * road data](../../../docs/originals/cisco-heat/road-data.md#its-conversion)): a stage from its start, laid on back for
 * its grid, to its end, in stages, each from the ones before it: its plan (`board-plan`), its lanes and grid
 * (`board-lanes`), its crossings' streets (`board-streets`), its heights, where its pictures are drawn
 * (`board-pictures`), and its Sections of their strips (`board-strips`) and edges (`board-edges`), laid by
 * `road-layout`.
 */
import type { CoursePosition, EnvironmentDocument, LaneDocument } from '../../../src/course/course-document.js';
import { CAMERA_DEFINITION } from '../../../src/view/camera-definition.js';
import { cameraDistance } from '../../../src/view/camera.js';
import { CoursePath } from '../shared/course-path.js';
import { gridReach } from '../shared/grid-rule.js';
import { layRoad, type RoadSpan, type SectionParts } from '../shared/road-layout.js';
import {
  lateralLine,
  micrometre,
  simplified,
  spriteElement,
  stripElement,
  widthLine,
} from '../shared/section-writing.js';
import { SKY_HORIZON } from '../shared/sky-baking.js';
import { limitStops, limitsTo, openEdgesOf, outermostBands } from './board-edges.js';
import { boardLanes, LANE_NAMES } from './board-lanes.js';
import { boardPictures } from './board-pictures.js';
import { layBoardPlan, type BoardPlan } from './board-plan.js';
import type { BoardCourseContext, BoardSkyKnot, BoardStage } from './board-stage.js';
import { boardStreets } from './board-streets.js';
import { sectionStrips, streetReadings, type LaidBoard } from './board-strips.js';

/** No Section is cut this near the grid's front, positions. */
const GRID_CLEAR = 1000;
/** A position this far before a Section's start lies in the Section before it. */
const SAME_POSITION = 1e-6;

/** A plan's pieces after `back` metres straight: an arc after an arc of its own radius and side one, as the format holds them. */
function planPieces({ plan }: BoardPlan, back: number, unit: number) {
  const pieces: { length: number; turn: number }[] = [{ length: back, turn: 0 }];
  for (const e of plan.p.elements) {
    const piece = { length: (e.to - e.from) * unit, turn: e.turn };
    const last = pieces.at(-1)!;
    const same =
      last.turn !== 0 && piece.turn !== 0 && Math.abs(last.turn / last.length - piece.turn / piece.length) < 1e-12;
    if (same) pieces[pieces.length - 1] = { length: last.length + piece.length, turn: last.turn + piece.turn };
    else pieces.push(piece);
  }
  return pieces;
}

/** The lanes of the Section over `span`, those wide somewhere in it, along the street the course is on where two cross. */
function sectionLanes(
  { stage: { unit }, streets: { bend, slant }, positionOf }: LaidBoard,
  { laneAt, courseLane, laneCentre }: ReturnType<typeof boardLanes>,
  span: RoadSpan,
  steps: readonly number[],
  positionAt: (s: number) => CoursePosition,
) {
  // Within the span, a position: its end's inside it, so that a crossing's line is the one it holds.
  const inside = (s: number) => Math.min(Math.max(0, positionOf(s)), positionOf(span.to) - 1e-9);
  const lanes = LANE_NAMES.flatMap((id): Extract<LaneDocument, { kind: 'lane' }>[] => {
    const widths = steps.map((s): [number, number] => [
      s,
      micrometre(laneAt(id, Math.max(0, positionOf(s))) * slant(inside(s))),
    ]);
    return widths.some(([, w]) => w > 0) ? [{ kind: 'lane', id, width: widthLine(widths, positionAt) }] : [];
  });
  // Its centre lane, the lane its Link before it leaves by.
  const centerLane = span.from > 0 ? courseLane(positionOf(span.from) - SAME_POSITION) : 'b';
  const centre = steps.map((s): [number, number] => [
    s,
    micrometre(bend(inside(s), laneCentre(centerLane, Math.max(0, positionOf(s)))) * unit),
  ]);
  return {
    lanes,
    centerLane,
    centerLateral: lateralLine(centre, positionAt),
    linkLane: courseLane((Math.max(0, positionOf(span.from)) + positionOf(span.to)) / 2),
  };
}

/**
 * Stage `stage`'s course: its Sections cut where a picture changes, the roads part and meet and a hold changes; each
 * road drawn at the course's height (K, 2026-11-13), but the road it does not take beside it not where the two part in
 * height (K, 2026-12-11).
 */
export function layBoardCourse(stage: BoardStage) {
  const { id, name, goal, unit, grid } = stage;
  const road = layBoardPlan(stage);
  const { plan, shown1, shownIn, leavesAt, notTaken, notTakenEnd, heldOn, roads } = road;
  const lanes = boardLanes(stage, road);
  const streets = boardStreets(stage, road);
  const heights = stage.heights(roads);
  const pictures = boardPictures(stage, road, heights, streets);
  // Laid on back for its grid and the camera behind its rearmost slot.
  const back = Math.ceil(gridReach(lanes.stand(0)) + cameraDistance(CAMERA_DEFINITION));
  const station = (p: number) => back + p * unit;
  // A cut's position is the original's whole one, where a road may jump back: a station's quotient can fall beside it.
  const cutAt = new Map(pictures.sectionCuts.map((p) => [station(p), p]));
  const positionOf = (s: number) => cutAt.get(s) ?? (s - back) / unit;
  const board: LaidBoard = { stage, road, streets, pictures, back, station, positionOf };
  const pieces = planPieces(road, back, unit);
  const path = new CoursePath(pieces);
  const context: BoardCourseContext = {
    station,
    positionOf,
    back,
    path,
    shown1,
    leavesAt,
    notTakenEnd,
    drawn: pictures.drawn,
    roads,
    heights,
    streets: streets.streets,
    limit: pictures.limit,
    bend: streets.bend,
    street: (at, street) => {
      const crossing = streets.crossings.find((c) => c.corner.at === at);
      if (!crossing) throw new Error(`${name} crosses no streets at ${at}`);
      return crossing.lines[street];
    },
  };
  const placed = stage.sprites(context);
  const crossingCars = stage.crossings?.(context) ?? [];
  const skies = stage.skies(context);
  const stops = limitStops(unit, road, streets);

  const section = (span: RoadSpan, positionAt: (s: number) => CoursePosition): SectionParts => {
    const within = (s: number) => s > span.from + 1e-6 && s < span.to - 1e-6;
    const holds = ({ s }: { readonly s: number }) =>
      s >= span.from && (s < span.to || (span.to >= path.length - 1e-6 && s <= span.to));
    const steps = [span.from, ...stops.map(station).filter(within), span.to];
    const laned = sectionLanes(board, lanes, span, steps, positionAt);
    const readings = streetReadings(board, span, positionAt);
    // Road 1's centre as a Boundary, its pictures' runs lying from it.
    const road1Knots = simplified(
      [...new Set([...steps, ...notTaken.filter((_, k) => k % 2 === 0).map(station)])]
        .filter((s) => s >= span.from && s <= span.to)
        .sort((a, b) => a - b)
        .map((s): [number, number] => [s, micrometre(shownIn(Math.max(0, positionOf(s)), positionOf(span.to)) * unit)]),
    );
    const environment = (k: BoardSkyKnot, s: number): EnvironmentDocument => ({
      at: positionAt(s),
      name,
      background: { image: k.image, horizonY: SKY_HORIZON, yawOrigin: k.yawIn(span.from) },
      window: null,
      transition: k.s < span.from - 1e-6 ? 0 : micrometre(k.transition),
    });
    const inForce = [...skies].reverse().find((k) => k.s <= span.from + 1e-6)!;
    const mid = (Math.max(positionOf(span.from), 0) + positionOf(span.to)) / 2;
    return {
      ...laned,
      strips: [
        // The ground beneath all, from limit to limit, between the roads' pictures where they lie apart.
        stripElement(
          positionAt(span.from),
          positionAt(span.to),
          { boundary: 'outer-left', offset: 0 },
          { boundary: 'outer-right', offset: 0 },
          null,
          stage.clearGround,
        ),
        // Its lanes driven on its held road's surface's material wherever its pictures give them none (a clear run).
        stripElement(
          positionAt(span.from),
          positionAt(span.to),
          { lane: laned.lanes[0]!.id, side: 'left', offset: 0 },
          { lane: laned.lanes.at(-1)!.id, side: 'right', offset: 0 },
          null,
          pictures.runsOf(heldOn(mid), mid).find((r) => r.run.paint === 'surface')?.material ?? stage.laneGround,
        ),
        ...sectionStrips(board, span, positionAt, readings, road1Knots),
      ],
      outermost: outermostBands(board, span, readings),
      limits: limitsTo(board, stops, positionOf(span.to)),
      boundaries: [
        { id: 'road-1-centre', knots: road1Knots.map(([s, lateral]) => ({ at: positionAt(s), lateral })) },
        // The lines a crossing's pictures are read from.
        ...readings.flatMap((d) => d.boundaries),
      ],
      sprites: placed
        .filter(holds)
        .sort((a, b) => a.s - b.s || a.lateral - b.lateral)
        .map(({ s, ...sprite }) => spriteElement({ ...sprite, at: positionAt(s) })),
      crossings: crossingCars.filter(holds).map(({ s, ...car }) => ({ ...car, at: positionAt(s) })),
      environments: [
        environment(inForce, span.from),
        ...skies.filter((k) => within(k.s)).map((k) => environment(k, k.s)),
      ],
    };
  };

  // Its Sections' cuts, none within its grid, whose stretch its first Section holds, nor from its goal on.
  const front = Math.max(...grid.map((g) => g.position)) + GRID_CLEAR;
  const laid = layRoad({
    id,
    name,
    pieces,
    cuts: pictures.sectionCuts.filter((p) => p > front && p < goal).map(station),
    reach: road.reach,
    // Level where it is laid back, which its original's tables do not hold (K, 2026-12-08), its grade at its start a
    // kink there.
    road: {
      bends: heights.bends.map((b) => ({ ...b, from: station(b.from), to: station(b.to) })),
      kinks: heights.kinks.map((k) => ({ ...k, at: station(k.at) })),
    },
    radii: stage.radii,
    limit: stage.limit,
    grids: lanes.stand(station(grid[0]!.position)),
    checkpoints: stage.checkpoint === null ? [] : [{ id: `${id}-CP1`, s: station(stage.checkpoint) }],
    finish: { id: `${id}-GOAL`, s: station(goal) },
    section,
  });
  return {
    laid,
    plan,
    path,
    station,
    placed,
    skyKnots: skies,
    roads,
    leavesAt,
    notTakenEnd,
    heights,
    streets: streets.streets,
    openEdges: openEdgesOf(stage, streets, pictures),
  };
}
