/**
 * WEC LE MANS 24's race as its original runs it ([WEC LE MANS 24 road
 * data](../../../docs/originals/wec-le-mans-24/road-data.md#its-race)): its road from its place at GO over its laps to
 * the line's last crossing, end to end ([A road laid out](../../../docs/originals/README.md#a-road-laid-out)), its plan
 * its curve table's arcs and its heights its height table's grades, unchanged.
 */
import type { CourseLateralLine, EnvironmentDocument } from '../../../src/course/course-document.js';
import { CAMERA_DEFINITION } from '../../../src/view/camera-definition.js';
import { cameraDistance } from '../../../src/view/camera.js';
import { arcPlan, type ArcRecord } from '../shared/arc-plan.js';
import { stretchColor, type ColorStretch } from '../shared/color-stretches.js';
import { CoursePath } from '../shared/course-path.js';
import { romDiffers } from '../shared/conversion-errors.js';
import { gridReach, type StartGrids } from '../shared/grid-rule.js';
import type { Placement } from './wec-le-mans-24-boards.js';
import { bandMaterial, groundAt, type ProgramLimits } from '../shared/program-limits.js';
import { layRoad } from '../shared/road-layout.js';
import type { Bend, Kink } from '../shared/road-profile.js';
import { partedStrips, type CrossSection } from '../shared/road-surface.js';
import { micrometre, spriteElement, stripElement } from '../shared/section-writing.js';
import { SKY_HORIZON, sectionYawOrigin } from '../shared/sky-baking.js';
import type { VerticalRadii } from '../shared/vertical-curves.js';
import { gradeAngle, LAP, LINE, recordLengths, type RoadRecord } from './wec-le-mans-24-road.js';

/** An arc of its height table laid at this many points along it, its grade straight between them. */
const ARC_POINTS = 32;

/** The road's colours along it: its cross-section's and, beyond its picture's edges, its ground's. */
export interface RaceColors {
  readonly crossSection: CrossSection;
  readonly beyond: number;
}

/** What its race is laid from: its tables, its clock and places, its road across and its sky. */
export interface RaceInputs {
  readonly id: string;
  readonly name: string;
  readonly curve: readonly RoadRecord[];
  readonly height: readonly RoadRecord[];
  /** A road position's metres, its place at GO (a road position). */
  readonly metres: number;
  readonly go: number;
  /** Its gates' road positions in order, its finish's last (`raceCrossings`), and its road's end's (`raceEnd`). */
  readonly crossings: readonly number[];
  readonly end: number;
  /** Its grids and stations (`raceStations`). */
  readonly stations: ReturnType<typeof raceStations>;
  /** Its colours along its road, its stretches covering it, in order. */
  readonly colors: readonly ColorStretch<RaceColors>[];
  /** Its limits either side of P, metres, and its ground's material. */
  readonly limit: number;
  readonly ground: ProgramLimits['ground'];
  /** Its stripes' period, road positions, and each lane's width and the least radius its lanes keep, metres. */
  readonly period: number;
  readonly lane: number;
  readonly leastLaneRadius: number;
  readonly radii: VerticalRadii;
  readonly gradeLimit: number;
  /**
   * Its skies, each from its station `s` (the first at 0) over its transition, metres: its image and its yaw origin at
   * its original's heading 0, its line's.
   */
  readonly skies: readonly {
    readonly s: number;
    readonly image: string;
    readonly yawOrigin: number;
    readonly transition: number;
  }[];
  /** Its program's ticks a second, by which its objects' colours turn. */
  readonly ticksASecond: number;
  /** Its objects' placements, at its stations (`raceStations`). */
  readonly objects: readonly Placement[];
}

/**
 * Its grids, and its stations: its road positions from the camera's distance behind its place at GO (`first`), a
 * station from the course's entry, its grids' reach and the camera's behind GO.
 */
export function raceStations(inputs: Pick<RaceInputs, 'go' | 'metres' | 'limit' | 'lane'>) {
  const { go, metres, limit, lane } = inputs;
  // Its own car stands on P at GO (M 0x1B70: its lateral 0); its rivals start ahead of it as traffic, not on its grid.
  const stand = (s: number): StartGrids => ({
    origin: { s, lateral: micrometre(0) },
    originals: { car: { places: [{ ahead: 0, right: 0 }] } },
    limits: [limit, limit],
    lanes: ['a', 'b'],
    meet: 0,
    laneWidth: lane,
  });
  const first = go - cameraDistance(CAMERA_DEFINITION) / metres;
  const back = Math.ceil(gridReach(stand(0)));
  return { stand, first, back, station: (p: number) => back + (p - first) * metres };
}

/** Its records in order over the race from road position `from`, each at its position from lap 0's start. */
function* raceRecords<T extends { readonly position: number }>(records: readonly T[], from: number) {
  let lap = Math.floor(from / LAP);
  let k = 0;
  while (k + 1 < records.length && records[k + 1]!.position <= from - lap * LAP) k++;
  for (;;) {
    yield { record: records[k]!, k, start: lap * LAP + records[k]!.position };
    k = (k + 1) % records.length;
    if (k === 0) lap++;
  }
}

/** Its gates' road positions in order: each crossing of its line and of each checkpoint, its finish's last. */
export const raceCrossings = (checkpoints: readonly number[], laps: number) => [
  ...Array.from({ length: laps }, (_, k) => [LINE + k * LAP, ...checkpoints.map((c) => c + (k + 1) * LAP)]).flat(),
  LINE + laps * LAP,
];

/**
 * Its end, a road position: the end of the straight its finish (`finish`) lies on, its records straight on from the
 * finish's; its curve table is refused where a lap of it holds no arc.
 */
export function raceEnd(curve: readonly RoadRecord[], finish: number) {
  const lengths = recordLengths(curve);
  let end = finish;
  for (const { record, k, start } of raceRecords(curve, finish)) {
    if (record.radius !== 0) return end;
    if (start >= finish + LAP) break;
    end = start + lengths[k]!;
  }
  throw romDiffers("The curve table has no arc to end its finish's straight");
}

/**
 * Its race laid end to end ([The road's plan](../../../docs/originals/README.md#the-roads-plan)): the curve table's
 * records from 6 m behind its place at GO over its laps, each an arc or a straight by [Plan from a table's
 * arcs](../../../docs/originals/README.md#plan-from-a-tables-arcs) at its own metres a position, to the end of the
 * straight its finish lies on; behind them a straight in their heading, level, as far as its grids and the camera
 * reach. Its gates: each crossing of its line and of each checkpoint, the line's first, just after GO, among them (each
 * adds time, M 0x27A4), its finish the crossing that ends the race (M 0x27C6); its Sections begin at each. Its heights:
 * its height table's grades at factor 1, at each record's position and at `ARC_POINTS` along an arc, straight between
 * them, none taken off (K, 2026-12-13); level behind, its grade where its table starts a kink there.
 */
export function wecLeMans24Race(inputs: RaceInputs) {
  const { id, name, curve, height, metres, go, crossings, end, colors } = inputs;
  const half = inputs.lane;
  const { stand, first, back, station } = inputs.stations;
  const finish = crossings.at(-1)!;
  const gates = crossings.slice(0, -1).map((p, k) => ({ id: `${id}-CP${k + 1}`, p }));
  const records: ArcRecord[] = [];
  for (const { record, start } of raceRecords(curve, first)) {
    if (start >= end) break;
    records.push({ start: Math.max(start, first), radius: record.radius, side: record.right ? 'right' : 'left' });
  }
  const plan = arcPlan(records, end, metres, () => inputs.leastLaneRadius, { heading: 0, position: 0 });
  // Its plan's pieces, metres: an arc after an arc of its own radius and side one arc, as the format holds them.
  const pieces = [{ length: back, turn: 0 }];
  for (const e of plan.elements) {
    const piece = { length: (e.to - e.from) * metres, turn: e.turn };
    const last = pieces.at(-1)!;
    const same =
      last.turn !== 0 && piece.turn !== 0 && Math.abs(last.turn / last.length - piece.turn / piece.length) < 1e-12;
    if (same) pieces[pieces.length - 1] = { length: last.length + piece.length, turn: last.turn + piece.turn };
    else pieces.push(piece);
  }
  const path = new CoursePath(pieces);
  // Its grades at each height record's position and along its arcs, straight between them.
  const along = new Set<number>([first, end]);
  for (const { k, start } of raceRecords(height, first)) {
    if (start >= end) break;
    const stop = start + (height[k + 1]?.position ?? LAP) - height[k]!.position;
    const points = height[k]!.radius ? ARC_POINTS : 1;
    for (let j = 0; j < points; j++) {
      const p = start + ((stop - start) * j) / points;
      if (p > first && p < end) along.add(p);
    }
  }
  const grade = (p: number) => Math.tan(gradeAngle(height, p - Math.floor(p / LAP) * LAP));
  const points = [...along].sort((a, b) => a - b).map((p) => [station(p), grade(p)] as [number, number]);
  const bends: Bend[] = [];
  for (let k = 1; k < points.length; k++) {
    const [[a, g], [b, h]] = [points[k - 1]!, points[k]!];
    if (b > a && h !== g) bends.push({ from: a, to: b, curvature: (h - g) / (b - a) });
  }
  const kinks: Kink[] = points[0]![1] ? [{ at: points[0]![0], change: points[0]![1] }] : [];
  const { crossSection } = colors[0]!.colors;
  const limits: ProgramLimits = {
    left: [
      [0, -inputs.limit],
      [path.length, -inputs.limit],
    ],
    right: [
      [0, inputs.limit],
      [path.length, inputs.limit],
    ],
    ground: inputs.ground,
  };
  const bandParts = crossSection.bands.map((band) => ({
    band,
    left: micrometre(band.left),
    right: micrometre(band.right),
  }));
  // Its laps' stations, from each one's position 0: the original's road position, which its stripes go by, begins again.
  const laps = Array.from({ length: Math.floor(end / LAP) + 1 }, (_, k) => ({
    from: station(k * LAP),
    to: station((k + 1) * LAP),
  }));
  // Its sky turns with its road from its line's heading, its original's 0.
  const lineHeading = path.pose(station(LINE)).heading;
  const laid = layRoad({
    id,
    name,
    pieces,
    cuts: gates.map((g) => station(g.p)),
    reach: inputs.leastLaneRadius,
    road: { bends, kinks },
    radii: inputs.radii,
    limit: inputs.gradeLimit,
    grids: stand(station(go)),
    checkpoints: gates.map((g) => ({ id: g.id, s: station(g.p) })),
    finish: { id: `${id}-GOAL`, s: station(finish) },
    section: ({ from, to }, positionAt) => {
      const within = colors.filter((t) => Math.min(to, t.to) - Math.max(from, t.from) > 1e-6);
      // Its sky at its start, then each that comes in within it.
      const environments = [
        { knot: [...inputs.skies].reverse().find((k) => k.s <= from)!, s: from },
        ...inputs.skies.filter((k) => k.s > from && k.s < to).map((knot) => ({ knot, s: knot.s })),
      ].map(({ knot, s }): EnvironmentDocument => ({
        at: positionAt(s),
        name,
        background: {
          image: knot.image,
          horizonY: SKY_HORIZON,
          yawOrigin: micrometre(
            sectionYawOrigin(knot.yawOrigin, ((path.pose(from).heading - lineHeading) * 180) / Math.PI),
          ),
        },
        window: null,
        transition: s === knot.s ? micrometre(knot.transition) : 0,
      }));
      return {
        lanes: ['a', 'b'].map((lane) => ({ kind: 'lane' as const, id: lane, width: micrometre(half) })),
        centerLane: 'a',
        centerLateral: micrometre(-half / 2) as CourseLateralLine,
        linkLane: 'a',
        strips: [
          // Beyond its picture's edges, its ground's colour; then its bands, striped from each lap's start.
          ...within.flatMap((t) =>
            [-1, 1].map((side) =>
              stripElement(
                positionAt(Math.max(from, t.from)),
                positionAt(Math.min(to, t.to)),
                side < 0 ? null : micrometre(crossSection.edge),
                side < 0 ? micrometre(-crossSection.edge) : null,
                stretchColor(t, (set) => set.beyond),
                null,
              ),
            ),
          ),
          ...bandParts.flatMap(({ band, left, right }, k) =>
            laps.flatMap((lap) =>
              partedStrips(
                colors,
                (set) => set.crossSection.bands[k]!.colors,
                null,
                inputs.period * metres,
                lap.from,
                Math.max(from, lap.from),
                Math.min(to, lap.to),
                bandMaterial(band, k, bandParts.length, groundAt(limits, k === 0 ? -1 : 1, from)),
                (a, b, color, m) => stripElement(positionAt(a), positionAt(b), left, right, color, m),
              ),
            ),
          ),
        ],
        outermost: [bandParts[0]!, bandParts.at(-1)!],
        limits,
        environments,
        sprites: inputs.objects
          .filter((o) => o.s >= from && (o.s < to || (to === path.length && o.s <= to)))
          .map((o) =>
            spriteElement({
              image: o.image,
              palette: o.palette,
              at: positionAt(o.s),
              lateral: o.lateral,
              groundOffset: o.height,
              body: o.body,
              ...(o.cycle && { cycle: { seconds: o.cycle.ticks / inputs.ticksASecond, palettes: o.cycle.palettes } }),
            }),
          ),
      };
    },
  });
  return {
    ...laid,
    path,
    station,
    gates: gates.length,
    finish: station(finish),
    go: station(go),
    end: station(end),
    plan,
  };
}
