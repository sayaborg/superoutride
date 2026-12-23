import type { CourseGateDocument, CoursePosition, Lateral } from '../../../src/course/course-document.js';
import { GRID_BODIES, gridBodiesOverlap, RUN_RULE_LIMITS, type GridBody } from '../../../src/course/run-rules.js';
import { laneCentre, micrometre } from './section-writing.js';
import { GRID_FORMS } from './shared-constants.js';

/** The most rows of the general form a grid tries for clear places before the conversion fails. */
const GRID_ROWS_TRIED = 64;

/** A grid's kind: a car grid (`grid`) or a bike grid (`bikeGrid`). */
export type GridKind = 'car' | 'bike';

/** A grid slot as a conversion places it: its station in the entry Section, metres, and its lateral. */
export interface GridPlace {
  readonly s: number;
  readonly lateral: Lateral;
}

/** A place the original stands a vehicle in at GO: metres ahead of the grid's origin and right of it. */
export interface OriginalPlace {
  readonly ahead: number;
  readonly right: number;
}

/**
 * The original's places at GO of a grid's kind: laid by its program's rule, the k-th place in the order it lays them
 * (`rule`), or as it stands them (`places`), its own vehicle's first.
 */
export type OriginalGrid =
  { readonly rule: (k: number) => OriginalPlace } | { readonly places: readonly OriginalPlace[] };

/**
 * Where an original stands its vehicles at GO, which a start's grids' stations follow: `origin`, the place its places
 * are measured from (its own vehicle's, or a circuit's line on P); its places of each kind (`originals`); a circuit's
 * line (`line`, a station), absent on a course that is not a circuit; and the course limits, metres left and right of
 * the origin.
 */
export interface GridStand {
  readonly origin: GridPlace;
  readonly originals: Readonly<Partial<Record<GridKind, OriginalGrid>>>;
  readonly line?: number;
  readonly limits: readonly [left: number, right: number];
}

/**
 * What a start's grids are laid from: where the original stands, and the general form's two lanes, left and right, each
 * `laneWidth` wide, meeting `meet` metres right of the origin.
 */
export interface StartGrids extends GridStand {
  readonly lanes: readonly [left: string, right: string];
  readonly meet: number;
  readonly laneWidth: number;
}

/** A lateral moved `metres` right. */
const shifted = (lateral: Lateral, metres: number): Lateral =>
  typeof lateral === 'number'
    ? micrometre(lateral + metres)
    : { ...lateral, offset: micrometre(lateral.offset + metres) };

/** Whether bodies `body` at places `p` and `q` overlap. */
const overlap = (body: GridBody, p: OriginalPlace, q: OriginalPlace) =>
  gridBodiesOverlap(body, q.ahead - p.ahead, q.right - p.right);

/**
 * The original's places at GO, front to back, as many as a run's competitors: a rule's in the order it lays them; a
 * table's, of places as far along, its own vehicle's first and the rest from the left.
 */
function ordered(original: OriginalGrid): OriginalPlace[] {
  const places =
    'rule' in original
      ? Array.from({ length: RUN_RULE_LIMITS.competitors }, (_, k) => original.rule(k))
      : original.places
          .map((place, i) => ({ place, i }))
          .sort((a, b) => b.place.ahead - a.place.ahead || +(b.i === 0) - +(a.i === 0) || a.place.right - b.place.right)
          .map(({ place }) => place);
  return places.sort((a, b) => b.ahead - a.ahead).slice(0, RUN_RULE_LIMITS.competitors);
}

/**
 * The original's places of kind `kind` as a grid's (`ordered`), spread along the road from the front one by the least
 * factor that parts the kind's grid bodies (`GRID_BODIES`); none where two as far along would overlap or one leaves
 * the course limits (`limits`, metres left and right of the origin).
 */
function originalPlaces(kind: GridKind, original: OriginalGrid | undefined, limits: GridStand['limits']) {
  if (!original) return [];
  const body = GRID_BODIES[kind];
  const places = ordered(original);
  const pairs = places.flatMap((p, i) =>
    places
      .slice(i + 1)
      .filter((q) => overlap(body, p, q))
      .map((q) => [p, q] as const),
  );
  const fits =
    places.every((p) => p.right - body.width / 2 >= -limits[0] && p.right + body.width / 2 <= limits[1]) &&
    pairs.every(([p, q]) => q.ahead !== p.ahead);
  if (!fits) return [];
  const factor = Math.max(1, ...pairs.map(([p, q]) => body.length / (p.ahead - q.ahead)));
  const front = places[0]!.ahead;
  return places.map((p) => ({ ahead: front + (p.ahead - front) * factor, right: p.right }));
}

/**
 * The stations of a start's grid of kind `kind` from the start line back, as many as a run's competitors: the
 * original's places of the kind (`originalPlaces`), at their laterals, on a circuit moved back, whole, to half the
 * kind's grid body before its line where nearer; then the general form's, behind them a row's spacing behind the
 * last, or from the start line where the original stands none of the kind (on a circuit half its grid body before
 * it). The start line of a course that is not a circuit is the front of the original's places of either kind.
 */
function gridStations(kind: GridKind, stand: GridStand) {
  const { origin } = stand;
  const fronts = Object.values(stand.originals).map((original) => ordered(original)[0]!.ahead);
  const line = stand.line ?? origin.s + Math.max(0, ...fronts);
  const front = stand.line === undefined ? line : line - GRID_BODIES[kind].length / 2;
  const places = originalPlaces(kind, stand.originals[kind], stand.limits);
  const back = places.length > 0 ? Math.min(0, front - (origin.s + places[0]!.ahead)) : 0;
  const originals = places.map((p) => ({ s: origin.s + p.ahead + back, lateral: shifted(origin.lateral, p.right) }));
  const { row, spacing } = GRID_FORMS[kind];
  const first = originals.length > 0 ? originals.at(-1)!.s - spacing : front;
  const general = Array.from(
    { length: RUN_RULE_LIMITS.competitors - originals.length },
    (_, j) => first - Math.floor(j / row) * spacing,
  );
  return { originals, originalRights: places.map((p) => p.right), last: places.at(-1), first, general };
}

/**
 * Whether a vehicle of a grid's kind may stand at a place ([Original road data](../../../docs/original-road-data.md#the-grid)):
 * its grid body on the road there and its column clear of fixed objects ahead (`gridPlaces`). The courses' grids
 * are laid without it first, then again with it once their roads and objects are written (`clearGrids`).
 */
export type GridClear = (kind: GridKind, place: GridPlace) => boolean;

/**
 * The nearest offset, by centimetres, at which `clear` holds, the negative first on a tie; null when none does within
 * `reach` metres either side. A place that is not clear moves by it to the nearest that is.
 */
function nearestClear(reach: number, clear: (offset: number) => boolean): number | null {
  for (let cm = 0; cm <= reach * 100; cm++) for (const d of cm ? [-cm, cm] : [0]) if (clear(d / 100)) return d / 100;
  return null;
}

/**
 * A start's grid of kind `kind` by the rule ([Original road data](../../../docs/original-road-data.md#the-grid)), front
 * to back (`gridStations`): the original's places, each at the nearest clear lateral; then the general form's rows,
 * each a row's spacing behind the last, as many as hold the rest. A car row stands one car by turns in the two lanes, the first in the left
 * lane or, behind the original's places, in the lane the last of them is not in, or in the other lane where its turn's
 * is not clear; a bike row stands four bikes, two in each lane a quarter of its width either side of its centre, left
 * to right, each where clear.
 */
export function ruleGrid(kind: GridKind, options: StartGrids, clear: GridClear = () => true): GridPlace[] {
  const { lanes, meet, laneWidth } = options;
  const { originals, originalRights, last, first } = gridStations(kind, options);
  const { row, spacing } = GRID_FORMS[kind];
  const across =
    row === 1
      ? [laneCentre(lanes[0]), laneCentre(lanes[1])]
      : lanes.flatMap((lane) => [-1, 1].map((side) => shifted(laneCentre(lane), (side * laneWidth) / 4)));
  const turn = last && last.right < meet ? 1 : 0;
  // An original's place that is not clear stands at the nearest lateral, by centimetres, that is and that keeps a body's
  // width from the places laid beside it, the left on a tie; none within the course limits leaves it out.
  const body = GRID_BODIES[kind];
  const reach = Math.max(...options.limits);
  const laidOriginals: { readonly place: GridPlace; readonly right: number }[] = [];
  const beside = (s: number, right: number) =>
    laidOriginals.every((p) => !gridBodiesOverlap(body, p.place.s - s, p.right - right));
  originals.forEach((place, k) => {
    const moved = (d: number) => ({ s: place.s, lateral: shifted(place.lateral, d) });
    const d = nearestClear(reach, (d) => beside(place.s, originalRights[k]! + d) && clear(kind, moved(d)));
    if (d !== null) laidOriginals.push({ place: moved(d), right: originalRights[k]! + d });
  });
  const places = laidOriginals.map(({ place }) => place);
  for (let j = 0; places.length < RUN_RULE_LIMITS.competitors; j++) {
    if (j >= GRID_ROWS_TRIED) throw new Error(`A ${kind} grid finds no clear places for its competitors`);
    const s = first - j * spacing;
    const tried =
      row === 1
        ? [across[(turn + j) % 2]!, across[(turn + j + 1) % 2]!].map((lateral) => ({ s, lateral }))
        : across.map((lateral) => ({ s, lateral }));
    const clearOnes = tried.filter((place) => clear(kind, place)).slice(0, row);
    places.push(...clearOnes.slice(0, RUN_RULE_LIMITS.competitors - places.length));
  }
  return places;
}

/** How far behind the origin a start's grids reach: their rearmost slot's distance behind it, metres, at least 0. */
export function gridReach(stand: GridStand): number {
  const stations = (['car', 'bike'] as const).flatMap((kind) => {
    const { originals, general } = gridStations(kind, stand);
    return [...originals.map((o) => o.s), ...general];
  });
  return Math.max(0, ...stations.map((s) => stand.origin.s - s));
}

type StartGateDocument = Extract<CourseGateDocument, { readonly kind: 'start' }>;

/**
 * A start gate by the rule as its conversion holds it until its course is written: the gate and what it was laid from
 * (`rule`: its stations' Positions and its grids' options), to lay it again where its places are clear once the course
 * is written (`clearGrids`). The course is written with the gate alone (`writtenGate`).
 */
export type RuleStartGate = StartGateDocument & {
  readonly rule: { readonly at: (s: number) => CoursePosition; readonly options: StartGrids };
};

/** A start's grids by the rule (`ruleGrid`), the cars' and the bikes'. */
export const ruleGrids = (options: StartGrids, clear?: GridClear): Record<GridKind, GridPlace[]> => ({
  car: ruleGrid('car', options, clear),
  bike: ruleGrid('bike', options, clear),
});

/** A start gate of its `grids` by the rule, each slot at its station as written (`at`). */
export function startGate(
  at: (s: number) => CoursePosition,
  options: StartGrids,
  grids = ruleGrids(options),
): RuleStartGate {
  const [grid, bikeGrid] = [grids.car, grids.bike].map((places) =>
    places.map((slot) => ({ at: at(slot.s), lateral: slot.lateral })),
  );
  return { kind: 'start', grid: grid!, bikeGrid: bikeGrid!, rule: { at, options } };
}

/** Whether a gate is a start gate by the rule (`startGate`), which carries what it was laid from. */
export const byRule = (gate: CourseGateDocument): gate is RuleStartGate => 'rule' in gate;

/** A gate as its course is written: a start gate by the rule without what it was laid from. */
export function writtenGate(gate: CourseGateDocument): CourseGateDocument {
  if (!byRule(gate)) return gate;
  const { rule, ...written } = gate;
  return written;
}
