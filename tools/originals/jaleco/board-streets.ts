/**
 * The streets of a board course that cross at its right angles ([Original road data](../../../docs/original-road-data.md#two-roads), K,
 * 2026-11-27): each crossing's two straight streets, the halves of them the course does not take, and the lines their
 * pictures are drawn along.
 */
import { COURSE_DOCUMENT_LIMITS } from '../../../src/course/course-limits.js';
import { RENDER_FAR_DEPTH_METERS } from '../../../src/view/camera.js';
import { contractUnmet } from '../shared/conversion-errors.js';
import { readingLines } from '../shared/slanted-lines.js';
import { INSIDE_SAMPLES, SAMPLE, type BoardPlan } from './board-plan.js';
import type { BoardStage, BoardStreet } from './board-stage.js';
import { byPaint, plainPicture } from './picture-strips.js';
import type { RoadPlanRecord } from './road-tables.js';

/** How far a crossing's lines may lie from straight, and its edges from their true places, metres. */
export const LINE_TOLERANCE = 0.02;
/** The most Boundaries a Section's crossing reads its pictures from: the format's, less its limits' and road 1's. */
const READING_LINES = COURSE_DOCUMENT_LIMITS.boundaries - 3;
/** How far each half of a street the course does not take runs on from its corner's middle, metres (CHF-13). */
const STREET_REACH = 1000;

/** Stage `stage`'s streets, its two roads laid as `road`. */
export function boardStreets(stage: BoardStage, road: BoardPlan) {
  const { name, end, unit: UNIT } = stage;
  const {
    plan,
    records: [, road2],
    roads: { original },
  } = road;
  // Each right angle with its turn on P, a Section on each side of its middle.
  const corners = stage.rightAngles.flatMap((r) => {
    const turn = plan.p.turns.find((t) => t.from <= r.at && r.at <= t.to);
    return turn ? [{ ...r, turn }] : [];
  });
  // A right angle is where two straight streets cross (K, 2026-11-27): P rounds it on their inside
  // over its turn, the course's road on the street it leaves to the corner and on the one it takes from it, each in its
  // own picture there, its tables' pictures across a right angle (`acrossKinds`) not drawn.
  const ownPicture = (from: number, way: 1 | -1) => {
    const p = road2;
    let i = p.length - 1;
    while (i > 0 && p[i]!.start > from) i--;
    while (i >= 0 && i < p.length && stage.acrossKinds.has(p[i]!.kind)) i += way;
    return p[Math.max(0, Math.min(p.length - 1, i))]!;
  };
  const crossings = corners.map((c, k) => ({
    k,
    corner: c,
    from: c.turn.from,
    to: c.turn.to,
    lines: plan.streets(c.turn),
    leaving: ownPicture(c.turn.from, -1),
    taking: ownPicture(c.turn.to, 1),
  }));
  const crossingAt = (p: number) => crossings.find((x) => x.from <= p && p <= x.to);
  /** The line the course's road lies on at `p` within a crossing: the street it leaves to its corner, then the other. */
  const lineAt = (x: (typeof crossings)[number], p: number) => (p < x.corner.at ? x.lines.leaves : x.lines.takes);
  // Where a line `x` units right of the course's road's centre lies at `p`, units across P, and how many units across P
  // a unit across the road spans there.
  const bend = (p: number, x: number) => {
    const c = crossingAt(p);
    return c ? lineAt(c, p).lateral(p, x) : x;
  };
  const slant = (p: number) => {
    const c = crossingAt(p);
    return c ? lineAt(c, p).slant(p) : 1;
  };
  // The halves of its streets the course does not take, a road not taken's picture each with no material: the street
  // it leaves on ahead of the corner in its picture before it, none at a T, and the one it takes back from the corner
  // in its picture after it. Each runs straight on from the corner's middle STREET_REACH metres along itself, or as far
  // as it heads within 60° of P, so that from above it is a whole street through its crossing (K, 2026-12-19); in its
  // picture as far as the screen draws or halfway to the next corner, so that no two corners' pictures are drawn at one
  // station, and plain beyond, where the screen never shows it.
  const marks = stage.rightAngles.map((a) => a.at);
  const farthest = RENDER_FAR_DEPTH_METERS / UNIT;
  const streetReach = STREET_REACH / UNIT;
  const streets = crossings.flatMap(
    (x): (BoardStreet & { id: string; line: typeof x.lines.leaves; picture: RoadPlanRecord })[] => {
      const c = x.corner;
      const street = (side: 'ahead' | 'back') => {
        const way = side === 'ahead' ? 1 : -1;
        const line = side === 'ahead' ? x.lines.leaves : x.lines.takes;
        const bound = way > 0 ? end : 0;
        const pictured =
          way > 0
            ? Math.min(end, c.at + farthest, ...marks.filter((m) => m > c.at).map((m) => (c.at + m) / 2))
            : Math.max(0, c.at - farthest, ...marks.filter((m) => m < c.at).map((m) => (c.at + m) / 2));
        // Whether it is drawn abreast of `p`: within the course's tables, taken across P there, within its reach.
        const taken = (p: number) => p > 0 && p < end && line.taken(p) && line.reach(p) <= streetReach;
        let reached = c.at;
        let refused: number | null = null;
        for (let p = c.at; ; p = way > 0 ? Math.min(bound, p + SAMPLE) : Math.max(bound, p - SAMPLE)) {
          if (!taken(p)) {
            refused = p;
            break;
          }
          reached = p;
          if (p === bound) break;
        }
        while (refused !== null && Math.abs(refused - reached) > 1) {
          const m = (reached + refused) / 2;
          if (taken(m)) reached = m;
          else refused = m;
        }
        if (reached === c.at) return [];
        const shown = way > 0 ? Math.min(reached, pictured) : Math.max(reached, pictured);
        return [
          {
            id: `street-${x.k}-${side}`,
            corner: c,
            side,
            from: Math.min(c.at, shown),
            to: Math.max(c.at, shown),
            plain: shown === reached ? null : { from: Math.min(shown, reached), to: Math.max(shown, reached) },
            line,
            picture: side === 'ahead' ? x.leaving : x.taking,
            lateral: (p: number, u: number) => line.lateral(p, u),
          },
        ];
      };
      // A T draws no street ahead of it.
      return [...(c.ahead ? street('ahead') : []), ...street('back')];
    },
  );
  // What a crossing draws along lines across P: its streets' halves, and the course's road within its turn.
  const lined = [
    ...streets.flatMap((t) => [
      { id: t.id, line: t.line, from: t.from, to: t.to, picture: t.picture, plain: false, course: false, ends: false },
      ...(t.plain
        ? [
            {
              ...t.plain,
              id: `${t.id}-plain`,
              line: t.line,
              picture: t.picture,
              plain: true,
              course: false,
              ends: false,
            },
          ]
        : []),
    ]),
    ...crossings.flatMap((x) => [
      {
        id: `crossing-${x.k}-in`,
        line: x.lines.leaves,
        from: x.from,
        to: x.corner.at,
        picture: x.leaving,
        plain: false,
        course: true,
        // At a T the street the course comes on ends at the corner.
        ends: !x.corner.ahead,
      },
      {
        id: `crossing-${x.k}-out`,
        line: x.lines.takes,
        from: x.corner.at,
        to: x.to,
        picture: x.taking,
        plain: false,
        course: true,
        ends: false,
      },
    ]),
  ];
  // The lines a picture drawn along a crossing's line over positions `[a, b]` is read from, and where its turn is cut so
  // that each of its Sections reads from no more than the format holds.
  /** The runs a line `d` draws at `p`: its picture's by paint, or its plain picture. */
  const pictureOf = (d: (typeof lined)[number], p: number) => {
    const runs = byPaint(stage.runsOf(original(2, p), d.picture, p));
    return d.plain ? plainPicture(runs) : runs;
  };
  const edgesOf = (d: (typeof lined)[number]) =>
    pictureOf(d, d.from).flatMap(({ run }) => [run.from * UNIT, run.to * UNIT]);
  const readingOver = (d: (typeof lined)[number], a: number, b: number) => {
    const within = (p: number) => Math.min(Math.max(p, a), b - 1e-9);
    const spans = Array.from({ length: INSIDE_SAMPLES + 1 }, (_, k) =>
      d.line.slant(within(a + ((b - a) * k) / INSIDE_SAMPLES)),
    );
    return readingLines(edgesOf(d), Math.min(...spans), Math.max(...spans), LINE_TOLERANCE);
  };
  const linesOver = (a: number, b: number) =>
    lined
      .filter((d) => d.from < b - 1e-6 && d.to > a + 1e-6)
      .reduce((n, d) => n + readingOver(d, Math.max(d.from, a), Math.min(d.to, b)).lines.length, 0);
  const crossingCuts = crossings.flatMap((x) =>
    (
      [
        [x.from, x.corner.at],
        [x.corner.at, x.to],
      ] as const
    ).flatMap(([a, b]) => {
      // The fewest even parts each reading from no more lines than the format holds.
      for (let n = 1; n <= 64; n++) {
        const at = (i: number) => a + ((b - a) * i) / n;
        if (Array.from({ length: n }, (_, i) => linesOver(at(i), at(i + 1))).every((m) => m <= READING_LINES))
          return Array.from({ length: n - 1 }, (_, i) => at(i + 1));
      }
      throw contractUnmet(`${name}'s crossing at ${x.corner.at} reads from more lines than its Sections hold`);
    }),
  );
  return { crossings, crossingAt, bend, slant, streets, lined, pictureOf, readingOver, crossingCuts };
}
/** A board course's streets as laid. */
export type BoardStreets = ReturnType<typeof boardStreets>;
