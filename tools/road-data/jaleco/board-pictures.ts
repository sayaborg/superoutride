/**
 * Where a board course's roads' pictures are drawn along it, and where they and its Sections change ([Original road data](../../../docs/original-road-data.md#two-roads)).
 */
import { COURSE_DOCUMENT_LIMITS } from '../../../src/course/course-limits.js';
import { contractUnmet } from '../shared/conversion-errors.js';
import { SAMPLE, type BoardPlan } from './board-plan.js';
import { LIMIT_UNITS, type BoardHeights, type BoardStage } from './board-stage.js';
import type { BoardStreets } from './board-streets.js';
import { byPaint, STRIPE_PART } from './picture-strips.js';
import type { RoadNumber, RoadPlanRecord } from './road-tables.js';

/** The most strips a Section holds: the course format's, less room for its ground's and its limits'. */
const SECTION_STRIPS = COURSE_DOCUMENT_LIMITS.stripElements - 64;

/**
 * Stage `stage`'s pictures, its roads, heights and streets laid: whether each road is drawn at a position and shows its
 * picture there (`drawn`, `pictured`), its runs (`runsOf`), the course's limits (`limit`), the positions its Sections are
 * cut at (`sectionCuts`) and those its pictures' stretches are (`cutsAt`).
 */
export function boardPictures(stage: BoardStage, road: BoardPlan, heights: BoardHeights, crossing: BoardStreets) {
  const { name, end } = stage;
  const { plan, records, lateral1, leavesAt, notTakenEnd, heldOn, roads } = road;
  const { original, switchAt } = roads;
  const [road1, road2] = records;
  const { crossings, crossingAt, bend, streets, lined, pictureOf, crossingCuts } = crossing;
  // Where each road's picture changes, and where they part and meet: the Sections' cuts.
  const pictureAt = (road: RoadNumber, p: number) => {
    const records = road === 1 ? road1 : road2;
    return [...records].reverse().find((r) => r.start <= p) ?? records[0]!;
  };
  const changes = (records: readonly RoadPlanRecord[]) =>
    records
      .filter((r, i) => i > 0 && (r.kind !== records[i - 1]!.kind || r.variant !== records[i - 1]!.variant))
      .map((r) => r.start);
  const pictureChanges = [
    ...changes(road1),
    ...changes(road2),
    ...heights.parted.flatMap((g) => [g.from, g.to]),
    ...streets.flatMap((t) => [t.from, t.to, ...(t.plain ? [t.plain.from, t.plain.to] : [])]),
    ...stage.colorChanges,
  ];
  const sectionCuts = [
    ...plan.beside.partings.flatMap((g) => [g.from, g.to]),
    ...stage.held.flatMap((h) => [h.from, h.to]),
    switchAt,
    ...stage.cuts,
    // A right angle: the road on either side of it comes near itself; its turn a Section either side of its middle.
    ...stage.rightAngles.map((a) => a.at),
    ...crossings.flatMap((x) => [x.from, x.to]),
    ...crossingCuts,
    ...(leavesAt < end ? [notTakenEnd] : []),
  ].filter((p) => p > 0 && p < end);
  // Where a Section's pictures' stretches are cut: its own cuts and every picture change, each once and in order, so
  // that the stretches follow one another.
  const cutsAt = [...new Set([...sectionCuts, ...pictureChanges.filter((p) => p > 0 && p < end)])].sort(
    (a, b) => a - b,
  );
  // Whether road `road` is drawn at `p`, at the course's height however far apart the original holds the two (K,
  // 2026-11-13): the road not taken as far as its picture goes, every other road everywhere; but where two streets
  // cross, road 1 not within the crossing's turn, nor where a street is drawn and it lies with P, beneath road 2's
  // picture, so that the streets keep within the format's active strips.
  const drawn = (road: RoadNumber, p: number) =>
    (road === 2 || p < leavesAt || road === heldOn(p) || p < notTakenEnd) &&
    !(
      road === 1 &&
      (crossingAt(p) || (streets.some((t) => t.from <= p && p <= t.to) && Math.abs(lateral1.at(p)) < 1e-9))
    );
  // Whether road `road` is pictured at `p`: where it is drawn, but not where it is not the road the course takes and
  // the original's two roads part in height there.
  const pictured = (road: RoadNumber, p: number) =>
    drawn(road, p) && !(original(road, p) !== roads.course(p) && heights.parted.some((g) => g.from <= p && p < g.to));
  // The course's limit on a side, LIMIT_UNITS beyond the outermost road's centre there, along its street where two
  // cross.
  const limit = (p: number, side: -1 | 1) => {
    const c = [0, ...(p < leavesAt ? [lateral1.at(p)] : [])];
    return bend(p, side < 0 ? Math.min(...c) - LIMIT_UNITS : Math.max(...c) + LIMIT_UNITS);
  };
  // No street, once clear of the course's limits beyond its corner, comes back within them: none meets the course's
  // road within its reach (none would end there in a T).
  for (const t of streets) {
    const runs = byPaint(stage.runsOf(original(2, t.corner.at), t.picture, t.corner.at));
    const [inner, outer] = [runs[0]!.run.from, runs.at(-1)!.run.to];
    const far = t.side === 'ahead' ? (t.plain?.to ?? t.to) : (t.plain?.from ?? t.from);
    const n = Math.ceil(Math.abs(far - t.corner.at) / SAMPLE);
    let cleared = false;
    for (let k = 0; k <= n; k++) {
      const p = t.corner.at + ((far - t.corner.at) * k) / n;
      if (crossingAt(p)) continue;
      const [l, r] = [t.line.lateral(p, inner), t.line.lateral(p, outer)].sort((x, y) => x - y) as [number, number];
      if (!(l < limit(p, 1) && r > limit(p, -1))) cleared = true;
      else if (cleared) throw contractUnmet(`${name}'s ${t.id} meets the course's road at ${p}`);
    }
  }
  const runsOf = (road: RoadNumber, p: number) => stage.runsOf(original(road, p), pictureAt(road, p), p);
  // Where its pictures change within a Section, the Sections cut at as few of them as keep each one's strips within
  // the format's: a picture's stretch counts at most a strip a run and three more a color its stripe changes to.
  const changesAt = [...new Set(pictureChanges.filter((p) => p > 0 && p < end))].sort((a, b) => a - b);
  const bounds = [...new Set([0, ...sectionCuts, ...changesAt, end])].sort((a, b) => a - b);
  const stripsOver = (a: number, b: number) => {
    const at = (a + b) / 2;
    return [
      ...([1, 2] as const).filter((road) => pictured(road, at)).map((road) => runsOf(road, at)),
      ...lined.filter((d) => d.from <= at && at <= d.to).map((d) => pictureOf(d, at)),
    ].reduce(
      (sum, runs) =>
        sum +
        runs.reduce((n, { colors }) => {
          let parts = 0;
          for (let k = STRIPE_PART; k < colors.length; k += STRIPE_PART)
            if (colors[k] !== colors[k - STRIPE_PART]) parts++;
          return n + 1 + 3 * parts;
        }, 2),
      4,
    );
  };
  let filled = 0;
  for (let i = 0; i + 1 < bounds.length; i++) {
    const [a, b] = [bounds[i]!, bounds[i + 1]!];
    if (sectionCuts.includes(a)) filled = 0;
    const strips = stripsOver(a, b);
    if (filled + strips > SECTION_STRIPS && filled > 0 && changesAt.includes(a)) {
      sectionCuts.push(a);
      filled = 0;
    }
    filled += strips;
  }
  return { drawn, pictured, limit, runsOf, sectionCuts, cutsAt };
}
/** Where a board course's pictures are drawn. */
export type BoardPictures = ReturnType<typeof boardPictures>;
