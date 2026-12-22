/**
 * The vertical curves' rule ([Original road data](../../../docs/original-road-data.md#vertical-curves)): an original's
 * road bends up and down no tighter than its least radii, a crest's `crest` metres and a dip's `dip`, so that its grade
 * falls no faster than 1/crest a metre and rises no faster than 1/dip, and its grade lies within ±its limit. Of the
 * roads that keep both, the one nearest the road's in its grades (the integral of the squared difference) is taken: one
 * answer, as the cost is strictly convex and both conditions convex. It is the road's grade held within the limit
 * (`bounded`) where that keeps the radii; elsewhere a chain of stretches, each a curve of one of the radii, meeting the
 * held grade at the chain's ends, each stretch keeping the road's own rise over it.
 */
import { contractUnmet } from './conversion-errors.js';
import { profileOf, type Bend, type Kink, type Profile } from './road-profile.js';

/** A road's least vertical radii, metres: a crest's and a dip's. */
export interface VerticalRadii {
  readonly crest: number;
  readonly dip: number;
}

/**
 * The shortest curve a profile holds, metres: its stations nearer than a micrometre are one (`profileOf`). A kink whose
 * curve at its radius would be shorter is of rounding's size: none, and it stays a kink.
 */
const SHORTEST = 1e-6;
/** Whether a kink of `change` is of rounding's size at `radii`. */
const negligible = (change: number, radii: VerticalRadii) =>
  Math.abs(change) * (change < 0 ? radii.crest : radii.dip) <= SHORTEST;
/**
 * How near a chain's equations are met, over a road `length` metres long: their stations are rounded to about 10⁻¹⁶
 * of their size, and their heights and grades with them.
 */
const met = (length: number) => 1e-15 * (1 + length);
/** A grade this near the limit, rounding's size, is at it: the conversion's grades are computed to about 10⁻¹⁶. */
const AT_LIMIT = 1e-9;
/** Heights this near are one, metres. */
const LEVEL = 1e-6;
/** How far apart the stations the stretches are found on lie at most, metres: no part of the answer. */
const STEP = 0.5;

/** A chain of stretches: their ends `ends` (one more than the stretches), each stretch's grade's rate `rates`. */
interface Chain {
  ends: number[];
  rates: number[];
  /** The grade at its start where it begins at the road's start, which the rule chooses there. */
  start?: number;
}

/** The grade's rate over a stretch of `kind`: falling at 1/crest, rising at 1/dip. */
const rateOf = (radii: VerticalRadii, kind: 'crest' | 'dip') => (kind === 'crest' ? -1 / radii.crest : 1 / radii.dip);

/**
 * `road` with its grade held within ±`limit`: level at the limit where it is steeper, its bends and kinks within it
 * kept (`road` itself where it is nowhere steeper over `[0, length]`).
 */
function bounded(road: Profile, length: number, limit: number): Profile {
  const clip = (g: number) => Math.min(limit, Math.max(-limit, g));
  const within = (s: number) => s >= 0 && s <= length;
  // A bend's grade is straight, so its steepest is at an end; a kink's either side of it.
  const steep = (g: number) => Math.abs(g) > limit + AT_LIMIT;
  const steeper =
    road.bends.some(
      (b) =>
        (within(b.from) || within(b.to) || (b.from < 0 && b.to > length)) &&
        [b.from, b.to].some((s) => steep(road.grade(Math.min(length, Math.max(0, s))))),
    ) ||
    road.kinks.some((k) => within(k.at) && (steep(road.grade(k.at)) || steep(road.grade(k.at) - k.change))) ||
    steep(road.grade(0));
  if (!steeper) return road;
  const bends: Bend[] = road.bends.flatMap((b) => {
    // The grade's ends of the bend, and where it passes the limits: the part within them kept.
    const g = road.grade(b.from);
    const at = (v: number) => b.from + (v - g) / b.curvature;
    const [enter, leave] = b.curvature > 0 ? [at(-limit), at(limit)] : [at(limit), at(-limit)];
    const [from, to] = [Math.max(b.from, enter), Math.min(b.to, leave)];
    return to > from ? [{ from, to, curvature: b.curvature }] : [];
  });
  const kinks: Kink[] = road.kinks
    .map((k) => ({ at: k.at, change: clip(road.grade(k.at)) - clip(road.grade(k.at) - k.change) }))
    .filter((k) => k.change !== 0);
  return profileOf(bends, [], kinks);
}

/** Whether `road` bends tighter than `radii` anywhere within `[0, length]`. */
function tighter(road: Profile, length: number, radii: VerticalRadii) {
  const [fall, rise] = [1 / radii.crest, 1 / radii.dip];
  return (
    road.bends.some((b) => (b.curvature < -fall || b.curvature > rise) && b.from < length && b.to > 0) ||
    road.kinks.some((k) => !negligible(k.change, radii) && k.at > 0 && k.at < length)
  );
}

/**
 * `road` over `[0, length]` kept within `radii`: unchanged where it already is. A stretch reaching the road's start
 * chooses the grade there (a kink at 0); the road's end keeps its height.
 */
export function verticalCurves(
  road: Profile,
  length: number,
  radii: VerticalRadii,
  limit: number,
  step = STEP,
): Profile {
  const held = bounded(road, length, limit);
  if (!tighter(held, length, radii)) return held;
  const chains = solveChains(road, held, length, radii, limit, step);
  const laid = layChains(held, length, chains, radii);
  certify(road, held, laid, length, chains, radii, limit);
  return laid;
}

/**
 * The limit the stations' grades are solved within: none where the road is nowhere steeper, as there it binds nowhere
 * (a road within the radii held within the road's own grades still keeps them, and lies nearer it).
 */
const boxOf = (held: Profile, road: Profile, limit: number) => (held === road ? Infinity : limit);

/** The held road's bends' ends and kinks where it is not the road's own: where the limit holds it begins and ends. */
const breaksOf = (held: Profile, road: Profile) =>
  held === road ? [] : [...held.bends.flatMap((b) => [b.from, b.to]), ...held.kinks.map((k) => k.at)];

/**
 * `road`, a closed lap `lap` metres long (its height and grade at `lap` its start's), kept within `radii`: cut where the
 * rule leaves the road as it is (the middle of its longest such run, found on the lap laid thrice and its middle one
 * taken), laid as one road by `verticalCurves` and turned back, so that the lap still closes in height and grade.
 */
export function verticalCurvesLap(
  road: Profile,
  lap: number,
  radii: VerticalRadii,
  limit: number,
  step = STEP,
): Profile {
  const held = bounded(road, lap, limit);
  if (held === road && !tighter(road, lap, radii)) return road;
  const thrice = unrolled(road, lap, 3);
  const heldThrice = bounded(thrice, 3 * lap, limit);
  const nodes = stations(thrice, 3 * lap, step, radii, breaksOf(heldThrice, thrice));
  const grades = discrete(nodes, radii, boxOf(heldThrice, thrice, limit));
  // A station the rule leaves as it is: its edges free and the road there within the limit.
  const free = (i: number) =>
    edge(nodes, grades, i, radii) === 'free' &&
    edge(nodes, grades, i + 1, radii) === 'free' &&
    Math.abs(nodes[i]!.grade) <= limit;
  // The middle of the longest run of free stations in the middle lap: the station farthest from any curve.
  let [best, from, cut] = [0, -1, -1];
  for (let i = 1; i + 1 < nodes.length; i++) {
    const inside = nodes[i]!.s >= lap && nodes[i]!.s < 2 * lap && free(i);
    if (inside && from < 0) from = i;
    if ((!inside || nodes[i + 1]!.s >= 2 * lap) && from >= 0) {
      const last = inside ? i : i - 1;
      if (nodes[last]!.s - nodes[from]!.s > best) {
        best = nodes[last]!.s - nodes[from]!.s;
        cut = (nodes[from]!.s + nodes[last]!.s) / 2 - lap;
      }
      from = -1;
    }
  }
  if (cut < 0) throw contractUnmet("The vertical curves' rule bends a whole lap");
  const turned = turn(road, lap, cut);
  const laid = verticalCurves(turned, lap, radii, limit, step);
  if (laid === turned) return road;
  // Moved beyond rounding: the chains' heights and grades are solved to 10⁻⁹ and less. Where the limit holds the
  // road, the lap may no longer close in height.
  const moved = (s: number) =>
    Math.abs(laid.height(s) - turned.height(s)) > 1e-9 || Math.abs(laid.grade(s) - turned.grade(s)) > 1e-12;
  if (moved(0) || moved(lap))
    throw contractUnmet(
      held === road
        ? "The vertical curves' rule moved a lap where it is cut"
        : 'The grade limit leaves a lap that no longer closes in height',
    );
  return turn(laid, lap, lap - cut);
}

/** The road `road` of a lap `lap` long laid `times` times one after another. */
function unrolled(road: Profile, lap: number, times: number): Profile {
  const bends: Bend[] = [],
    kinks: Kink[] = [];
  for (let k = 0; k < times; k++) {
    bends.push(...road.bends.map((b) => ({ ...b, from: b.from + k * lap, to: b.to + k * lap })));
    kinks.push(...road.kinks.filter((x) => k === 0 || x.at > 0).map((x) => ({ ...x, at: x.at + k * lap })));
    // A lap's grade at its end is its start's: its start's kink joins the laps.
  }
  return profileOf(bends, [], kinks);
}

/**
 * The lap `road` begun at its station `at`: its bends and kinks moved back by `at` round the lap, a bend across `at`
 * broken there, its grade at `at` the start's (a kink at 0), its start's grade not a kink.
 */
function turn(road: Profile, lap: number, at: number): Profile {
  const moved = (s: number) => (((s - at) % lap) + lap) % lap;
  const bends: Bend[] = road.bends.flatMap((b) => {
    const [from, to] = [moved(b.from), moved(b.to) || lap];
    return from < to
      ? [{ from, to, curvature: b.curvature }]
      : [
          { from, to: lap, curvature: b.curvature },
          { from: 0, to, curvature: b.curvature },
        ].filter((p) => p.to > p.from);
  });
  const kinks: Kink[] = [
    ...road.kinks.filter((k) => k.at > 0 && k.at !== at).map((k) => ({ at: moved(k.at), change: k.change })),
    { at: 0, change: road.grade(at) },
  ].filter((k) => k.change !== 0);
  return profileOf(bends, [], kinks);
}

/** A station the stretches are found on: where, the road's grade there and the length about it. */
interface Node {
  readonly s: number;
  readonly grade: number;
  readonly weight: number;
}

/**
 * The stations over `[0, length]`: at most `step` apart, at every bend's end, on both sides of every kink (two nodes at
 * one station, the grade before its jump and after it), and about each kink and each bend tighter than the radii within
 * the curve its change makes, each weighed by the length about it.
 */
function stations(
  road: Profile,
  length: number,
  step: number,
  radii: VerticalRadii,
  extra: readonly number[] = [],
): Node[] {
  const n = Math.max(2, Math.ceil(length / step));
  const at = [
    ...new Set([
      ...Array.from({ length: n + 1 }, (_, i) => (length * i) / n),
      ...road.bends.flatMap((b) => [b.from, b.to]),
      ...road.kinks.map((k) => k.at),
      ...extra,
      // About each bend tighter than the radii, stations within the curve its change makes at its radius.
      ...road.bends
        .filter((b) => b.curvature < -1 / radii.crest || b.curvature > 1 / radii.dip)
        .flatMap((b) => {
          const curve = Math.abs(b.curvature * (b.to - b.from)) * (b.curvature < 0 ? radii.crest : radii.dip);
          return [1 / 8, 1 / 4, 1 / 2, 1, 2].flatMap((f) => [b.from - f * curve, b.to + f * curve]);
        }),
      // About each kink, stations within the curve its change makes at the radius, so that the curve is found.
      ...road.kinks
        .filter((k) => !negligible(k.change, radii))
        .flatMap((k) => {
          const curve = Math.abs(k.change) * (k.change < 0 ? radii.crest : radii.dip);
          return [1 / 8, 1 / 4, 3 / 8, 1 / 2, 3 / 4, 1, 3 / 2, 2].flatMap((f) => [k.at - f * curve, k.at + f * curve]);
        }),
    ]),
  ]
    .filter((s) => s >= 0 && s <= length)
    .sort((x, y) => x - y);
  const jump = (s: number) => road.kinks.filter((k) => k.at === s).reduce((sum, k) => sum + k.change, 0);
  const points = at.flatMap((s) => {
    // A jump of rounding's size is none.
    const j = s > 0 && !negligible(jump(s), radii) ? jump(s) : 0;
    return j === 0
      ? [{ s, grade: road.grade(s) }]
      : [
          { s, grade: road.grade(s) - j },
          { s, grade: road.grade(s) },
        ];
  });
  return points.map((p, i) => ({
    ...p,
    weight: Math.max(1e-9, (points[Math.min(i + 1, points.length - 1)]!.s - points[Math.max(i - 1, 0)]!.s) / 2),
  }));
}

/**
 * The grades at `nodes` within ±`limit` nearest theirs (the weighted sum of squared differences least) whose rise from
 * one node to the next lies within the radii's over their distance: exact for the nodes, by dynamic programming on the
 * cost's derivative, a nondecreasing piecewise-linear function of the last node's grade, kept as its breaks either side
 * of a cursor, each its station less its side's shift, the change of slope across it rightward and the step of the
 * derivative there (the limit's walls leave steps).
 */
function discrete(nodes: readonly Node[], radii: VerticalRadii, limit: number): Float64Array {
  const [fall, rise] = [1 / radii.crest, 1 / radii.dip];
  const [lo, hi] = [-limit, limit];
  type Break = { at: number; change: number; jump: number };
  // The breaks left of the cursor (crossed) and right of it (not), the nearest last.
  let left: Break[] = [],
    right: Break[] = [];
  let [shiftLeft, shiftRight] = [0, 0];
  // The cursor: where it is, the derivative there and its slope on the cursor's piece; whether its least lies at a wall.
  let [c, value, slope] = [0, 0, 0];
  let [atLow, atHigh] = [false, false];
  const least = new Float64Array(nodes.length);
  nodes.forEach((node, i) => {
    if (i > 0) {
      // The least of the cost over the grades the last node's allows: its derivative's left part moved left by the most
      // fall and its right part right by the most rise, 0 between; a wall's side gone, never within the limit again.
      const d = node.s - nodes[i - 1]!.s;
      shiftLeft -= fall * d;
      shiftRight += rise * d;
      const m = least[i - 1]!;
      if (atLow) left = [];
      else left.push({ at: m - fall * d - shiftLeft, change: -slope, jump: -value });
      if (atHigh) right = [];
      else right.push({ at: m + rise * d - shiftRight, change: slope, jump: value });
      [c, value, slope] = [Math.max(lo, m - fall * d), 0, 0];
    }
    // The node's own square, its derivative 2w(v − grade).
    value += 2 * node.weight * (c - node.grade);
    slope += 2 * node.weight;
    [atLow, atHigh] = [false, false];
    // Where the derivative passes 0 within the limit, or the wall it presses on.
    for (;;) {
      if (value < 0) {
        const top = right.at(-1);
        const at = top ? top.at + shiftRight : Infinity;
        const reach = value + slope * (Math.min(at, hi) - c);
        if (reach > 0 && slope > 0) {
          c -= value / slope;
          value = 0;
        } else if (hi <= at) [c, value, atHigh] = [hi, reach, true];
        else {
          [c, value, slope] = [at, reach + top!.jump, slope + top!.change];
          right.pop();
          left.push({ at: at - shiftLeft, change: top!.change, jump: top!.jump });
          if (value < 0) continue;
        }
      } else if (value > 0) {
        const top = left.at(-1);
        const at = top ? top.at + shiftLeft : -Infinity;
        const reach = value - slope * (c - Math.max(at, lo));
        if (reach < 0 && slope > 0) {
          c -= value / slope;
          value = 0;
        } else if (lo >= at) [c, value, atLow] = [lo, reach, true];
        else {
          // Its step passes 0: the least is here.
          c = at;
          if (reach - top!.jump < 0) value = reach;
          else {
            [value, slope] = [reach - top!.jump, slope - top!.change];
            left.pop();
            right.push({ at: at - shiftRight, change: top!.change, jump: top!.jump });
            continue;
          }
        }
      }
      break;
    }
    least[i] = c;
  });
  // Back from the last node: each node's grade its own least within what the next one's allows.
  const grades = new Float64Array(nodes.length);
  grades[nodes.length - 1] = least[nodes.length - 1]!;
  for (let i = nodes.length - 1; i > 0; i--) {
    const d = nodes[i]!.s - nodes[i - 1]!.s;
    grades[i - 1] = Math.min(grades[i]! + fall * d, Math.max(grades[i]! - rise * d, least[i - 1]!));
  }
  return grades;
}

/** The edge into node `i`: its grade's change at the most fall (`crest`), at the most rise (`dip`), or `free`. */
function edge(nodes: readonly Node[], grades: Float64Array, i: number, radii: VerticalRadii) {
  const d = nodes[i]!.s - nodes[i - 1]!.s;
  const change = grades[i]! - grades[i - 1]!;
  const tolerance = 1e-12 * (1 + d);
  if (d > 0 && change <= -d / radii.crest + tolerance) return 'crest';
  if (d > 0 && change >= d / radii.dip - tolerance) return 'dip';
  return d > 0 ? 'free' : 'within';
}

/** Whether an edge has length: its nodes no nearer than a profile's shortest curve, else one station, as a kink's. */
const long = (a: Node, b: Node) => b.s - a.s > SHORTEST;

/**
 * The chains the nodes' grades show: runs of edges at a radius, a kink's edge of no length within the run about it;
 * runs of either kind one free edge apart one chain, their join within that edge (the nodes' grades cannot join two
 * curves within an edge); each chain its stretches' ends and rates, their stations a first guess.
 */
function found(nodes: readonly Node[], grades: Float64Array, radii: VerticalRadii): Chain[] {
  const runs: { kind: 'crest' | 'dip'; from: number; to: number; first: number; last: number }[] = [];
  for (let i = 1; i < nodes.length; i++) {
    // An edge of no length is within the run about it, as a kink's.
    const e = long(nodes[i - 1]!, nodes[i]!) ? edge(nodes, grades, i, radii) : 'within';
    if (e === 'within' || e === 'free') continue;
    const run = runs.at(-1);
    // A kink's edges of no length between the run's last edge and this one leave it one run.
    const joined = run && run.kind === e && nodes.slice(run.last, i).every((n, k, a) => k === 0 || !long(a[k - 1]!, n));
    if (run && joined) [run.to, run.last] = [nodes[i]!.s, i];
    else runs.push({ kind: e, from: nodes[i - 1]!.s, to: nodes[i]!.s, first: i - 1, last: i });
  }
  const chains: Chain[] = [];
  runs.forEach((run, k) => {
    const before = runs[k - 1];
    const chain = chains.at(-1);
    // One edge of length between them: the edge from the last run's last node to this run's first.
    const apart = before
      ? nodes.slice(before.last, run.first + 1).filter((n, i, a) => i > 0 && long(a[i - 1]!, n)).length
      : 0;
    if (chain && before && before.kind !== run.kind && apart <= 1) {
      chain.ends[chain.ends.length - 1] = (before.to + run.from) / 2;
      chain.ends.push(run.to);
      chain.rates.push(rateOf(radii, run.kind));
    } else
      chains.push({
        ends: [run.from, run.to],
        rates: [rateOf(radii, run.kind)],
        ...(run.first === 0 ? { start: grades[0]! } : {}),
      });
  });
  return chains;
}

/**
 * How much finer the stations are made about a place in doubt, each time it is found: no part of the answer, which the
 * stations only find.
 */
const FINER = 8;
/** The finest stations, metres: a place in doubt on stations finer than this is not solved. */
const FINEST = 1e-4;

/** A part of the road `[from, to]` whose stations lie at most `step` apart. */
interface Finer {
  readonly from: number;
  readonly to: number;
  readonly step: number;
}

/**
 * The chains, each solved exactly on the road's heights (`newton`) from where the stations' grades (`discrete`) show
 * it (`found`). Where one cannot be solved, two meet, one leaves the road on the wrong side (`wrongSide`) or a bend or
 * kink tighter than the radii lies outside them all (`uncovered`), the stations there are not fine enough to show the
 * chains: about that place they are made `FINER` and all are found and solved again, until none is in doubt; a place
 * still in doubt on stations finer than `FINEST` stops the conversion.
 */
function solveChains(
  road: Profile,
  held: Profile,
  length: number,
  radii: VerticalRadii,
  limit: number,
  step: number,
): Chain[] {
  const [box, breaks] = [boxOf(held, road, limit), breaksOf(held, road)];
  const finer: Finer[] = [];
  for (;;) {
    const extra = finer.flatMap((f) => {
      const n = Math.ceil((f.to - f.from) / f.step);
      return Array.from({ length: n + 1 }, (_, i) => f.from + ((f.to - f.from) * i) / n);
    });
    const nodes = stations(road, length, step, radii, [...breaks, ...extra]);
    const guesses = found(nodes, discrete(nodes, radii, box), radii);
    const chains = guesses.map((guess) => newton(road, held, length, guess, radii, limit));
    const doubts = doubtful(road, held, length, radii, guesses, chains);
    if (!doubts.length) return chains as Chain[];
    for (const [from, to] of doubts) {
      // Its stations' step there now: the finest of the parts made finer about it, else the step.
      const now = Math.min(step, ...finer.filter((f) => f.from < to && f.to > from).map((f) => f.step)) / FINER;
      if (now < FINEST)
        throw contractUnmet(`The vertical curves' rule finds no stretches about ${Math.round((from + to) / 2)} m`);
      const margin = (to - from) / 4 + 2 * FINER * now;
      finer.push({ from: Math.max(0, from - margin), to: Math.min(length, to + margin), step: now });
    }
  }
}

/**
 * The places where the chains solved (`chains`, none where a guess could not be solved) are in doubt, each its first
 * and last station: a guess not solved; two chains that meet; a chain on the wrong side of the road; a bend or kink
 * tighter than the radii outside every chain, with each guess that reaches it and that guess's chain.
 */
function doubtful(
  road: Profile,
  held: Profile,
  length: number,
  radii: VerticalRadii,
  guesses: readonly Chain[],
  chains: readonly (Chain | null)[],
): [number, number][] {
  const span = (c: Chain): [number, number] => [c.ends[0]!, c.ends.at(-1)!];
  const doubts: [number, number][] = [];
  chains.forEach((chain, k) => {
    if (!chain) return void doubts.push(span(guesses[k]!));
    const next = chains[k + 1];
    if (next && chain.ends.at(-1)! >= next.ends[0]!) doubts.push([chain.ends[0]!, next.ends.at(-1)!]);
    if (wrongSide(road, held, chain)) doubts.push(span(chain));
  });
  if (doubts.length) return doubts;
  // A place a guess reaches but its chain does not: the chain's ends lie nearer it than its stations show them, so the
  // doubt is the whole of both, whose stations all place those ends.
  return uncovered(held, length, radii, chains as Chain[]).map(([from, to]) =>
    guesses.reduce<[number, number]>(
      (place, guess, k) => {
        const [a, b] = span(guess);
        if (b < from || a > to) return place;
        const [c, d] = span(chains[k]!);
        return [Math.min(place[0], a, c), Math.max(place[1], b, d)];
      },
      [from, to],
    ),
  );
}

/**
 * How far over `[a, b]`, a stretch the laid road bends all along at one rate, it lies at most on the wrong side of the
 * road, the two level at `a`: above it on a crest (`falls`), below it in a dip. Their difference is quadratic between
 * the road's own nodes, so its most lies at a node or where their grades meet between two.
 */
function strays(road: Profile, laid: Pick<Profile, 'height' | 'grade'>, a: number, b: number, falls: boolean): number {
  const nodes = [a, ...road.bends.flatMap((r) => [r.from, r.to]), ...road.kinks.map((k) => k.at), b]
    .filter((s) => s >= a && s <= b)
    .sort((x, y) => x - y);
  const steeper = (s: number) => laid.grade(s) - road.grade(s);
  const meets = nodes.slice(1).flatMap((q, i) => {
    const p = nodes[i]!;
    const [x, y] = [p + (q - p) / 4, q - (q - p) / 4];
    const at = x + ((y - x) * steeper(x)) / (steeper(x) - steeper(y));
    return at > p && at < q ? [at] : [];
  });
  const above = (s: number) => laid.height(s) - laid.height(a) - (road.height(s) - road.height(a));
  return Math.max(...[...nodes, ...meets].map((s) => (falls ? above(s) : -above(s))));
}

/** Whether a chain lies on the road's wrong side somewhere (`strays`), so that it is no nearest road. */
function wrongSide(road: Profile, held: Profile, chain: Chain): boolean {
  let v = chain.start ?? held.grade(chain.ends[0]!);
  return chain.rates.some((rate, j) => {
    const [a, b, start] = [chain.ends[j]!, chain.ends[j + 1]!, v];
    v += rate * (b - a);
    const laid = {
      height: (s: number) => start * (s - a) + (rate * (s - a) ** 2) / 2,
      grade: (s: number) => start + rate * (s - a),
    };
    return strays(road, laid, a, b, rate < 0) > LEVEL;
  });
}

/**
 * The bends and kinks within `[0, length]` tighter than the radii outside every chain, each with the curve its change
 * makes at its radius about it.
 */
function uncovered(road: Profile, length: number, radii: VerticalRadii, chains: readonly Chain[]): [number, number][] {
  const [fall, rise] = [1 / radii.crest, 1 / radii.dip];
  const held = (a: number, b: number) => chains.some((c) => a >= c.ends[0]! && b <= c.ends.at(-1)!);
  const about = (from: number, to: number, change: number): [number, number] => {
    const curve = Math.abs(change) * (change < 0 ? radii.crest : radii.dip);
    return [Math.max(0, from - curve), Math.min(length, to + curve)];
  };
  return [
    ...road.bends
      .filter((b) => (b.curvature < -fall || b.curvature > rise) && b.to > 0 && b.from < length)
      .filter((b) => !held(Math.max(0, b.from), Math.min(length, b.to)))
      .map((b) => about(Math.max(0, b.from), Math.min(length, b.to), b.curvature * (b.to - b.from))),
    ...road.kinks
      .filter((k) => !negligible(k.change, radii) && k.at > 0 && k.at < length && !held(k.at, k.at))
      .map((k) => about(k.at, k.at, k.change)),
  ];
}

/**
 * A chain's equations at its unknowns `x` (its start's station, or its grade there where it starts at the road's
 * start; its stretches' joins; its end's station, unless it reaches the road's end): each stretch's rise the road's,
 * and its grade meeting the held road's at its end. With its stations and its grade at its start.
 */
function residuals(road: Profile, held: Profile, length: number, chain: Chain, x: readonly number[]) {
  const k = chain.rates.length;
  const fromStart = chain.start !== undefined;
  const toEnd = x.length === k;
  const ends = [fromStart ? 0 : x[0]!, ...x.slice(1, k), toEnd ? length : x[k]!];
  const start = fromStart ? x[0]! : held.grade(ends[0]!);
  const out: number[] = [];
  let v = start;
  for (let j = 0; j < k; j++) {
    const [p, q] = [ends[j]!, ends[j + 1]!];
    const w = v + chain.rates[j]! * (q - p);
    out.push(((v + w) / 2) * (q - p) - (road.height(q) - road.height(p)));
    v = w;
  }
  if (!toEnd) out.push(v - held.grade(ends[k]!));
  return { out, ends, start };
}

/**
 * A chain solved from the guess `chain`: its unknowns (its start's station, or its grade there at the road's start; its
 * stretches' joins; its end's station, but at the road's end) by Newton's method, its Jacobian by differences, each step
 * halved until the residuals fall; the answer meeting the equations to rounding (`met`), each stretch longer than a
 * profile's shortest curve, no end within a bend tighter than the radii and its grade within the limit, else none.
 */
function newton(
  road: Profile,
  held: Profile,
  length: number,
  chain: Chain,
  radii: VerticalRadii,
  limit: number,
): Chain | null {
  const k = chain.rates.length;
  const fixedStart = chain.start !== undefined;
  const reachesEnd = chain.ends.at(-1)! >= length;
  // A chain's start's grade at the road's start is first guessed as the road's there.
  let x = [
    ...(fixedStart ? [chain.start!] : [chain.ends[0]!]),
    ...chain.ends.slice(1, k),
    ...(reachesEnd ? [] : [chain.ends[k]!]),
  ];
  const norm = (r: readonly number[]) => Math.max(...r.map(Math.abs));
  const clampX = (y: number[]) => {
    const lo = fixedStart ? 1 : 0;
    for (let i = lo; i < y.length; i++) y[i] = Math.min(length, Math.max(0, y[i]!));
    return y;
  };
  let r = residuals(road, held, length, chain, x).out;
  for (let iteration = 0; iteration < 200 && norm(r) > met(length) / 16; iteration++) {
    const n = x.length;
    const jacobian = Array.from({ length: n }, () => new Array<number>(n).fill(0));
    for (let i = 0; i < n; i++) {
      const h = 1e-9 * (1 + Math.abs(x[i]!));
      const up = residuals(
        road,
        held,
        length,
        chain,
        x.map((v, j) => (j === i ? v + h : v)),
      ).out;
      const down = residuals(
        road,
        held,
        length,
        chain,
        x.map((v, j) => (j === i ? v - h : v)),
      ).out;
      for (let e = 0; e < n; e++) jacobian[e]![i] = (up[e]! - down[e]!) / (2 * h);
    }
    const step = linearSolve(
      jacobian,
      r.map((v) => -v),
    );
    if (!step) break;
    let t = 1;
    for (; t > 1e-12; t /= 2) {
      const y = clampX(x.map((v, i) => v + t * step[i]!));
      const trial = residuals(road, held, length, chain, y);
      const ry = trial.out;
      // A step that collapses a stretch (whose equations a stretch of no length meets trivially) or reorders the ends
      // is halved too.
      const ordered = trial.ends.every((e, i) => i === 0 || e - trial.ends[i - 1]! > SHORTEST);
      if (ordered && norm(ry) < norm(r)) {
        [x, r] = [y, ry];
        break;
      }
    }
    if (t <= 1e-12) break;
  }
  const { ends, start } = residuals(road, held, length, chain, x);
  // A stretch of no length meets the equations trivially: none such is an answer.
  // No end may lie within a bend tighter than the radii, as the road past it would be free and tighter.
  const within = (e: number) =>
    held.bends.some(
      (b) =>
        e > b.from + SHORTEST && e < b.to - SHORTEST && (b.curvature < -1 / radii.crest || b.curvature > 1 / radii.dip),
    );
  // Its grade, straight over each stretch, within the limit at their ends.
  const grades = chain.rates.reduce((g, rate, j) => [...g, g[j]! + rate * (ends[j + 1]! - ends[j]!)], [start]);
  if (
    norm(r) > met(length) ||
    ends.some((e, i) => i > 0 && !(e - ends[i - 1]! > SHORTEST)) ||
    [ends[0]!, ends.at(-1)!].some(within) ||
    grades.some((g) => Math.abs(g) > limit + AT_LIMIT)
  )
    return null;
  return { ends, rates: [...chain.rates], ...(fixedStart ? { start } : {}) };
}

/** `a x = b` by Gaussian elimination with partial pivoting; null where `a` is singular. */
function linearSolve(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[pivot]![col]!)) pivot = r;
    if (Math.abs(m[pivot]![col]!) < 1e-300) return null;
    [m[col], m[pivot]] = [m[pivot]!, m[col]!];
    for (let r = col + 1; r < n; r++) {
      const f = m[r]![col]! / m[col]![col]!;
      for (let c = col; c <= n; c++) m[r]![c]! -= f * m[col]![c]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = m[r]![n]!;
    for (let c = r + 1; c < n; c++) sum -= m[r]![c]! * x[c]!;
    x[r] = sum / m[r]![r]!;
  }
  return x;
}

/** The road with its chains laid: outside them its own bends and kinks, within them each stretch's curve. */
function layChains(road: Profile, length: number, chains: readonly Chain[], radii: VerticalRadii): Profile {
  const inside = (s: number) => chains.some((c) => s > c.ends[0]! && s < c.ends.at(-1)!);
  const bends: Bend[] = [];
  for (const bend of road.bends) {
    let parts = [{ from: bend.from, to: bend.to }];
    for (const c of chains) {
      const [a, b] = [c.ends[0]!, c.ends.at(-1)!];
      parts = parts.flatMap((p) =>
        p.to <= a || p.from >= b
          ? [p]
          : [...(p.from < a ? [{ from: p.from, to: a }] : []), ...(p.to > b ? [{ from: b, to: p.to }] : [])],
      );
    }
    bends.push(...parts.map((p) => ({ ...p, curvature: bend.curvature })));
  }
  const kinks: Kink[] = road.kinks.filter((k) => !inside(k.at));
  for (const c of chains) {
    c.rates.forEach((rate, j) => bends.push({ from: c.ends[j]!, to: c.ends[j + 1]!, curvature: rate }));
    // At the road's start the chain chooses its grade: a kink at 0 to it from the level before the road.
    if (c.start !== undefined) {
      kinks.splice(0, kinks.length, ...kinks.filter((k) => k.at !== 0));
      if (c.start !== 0) kinks.push({ at: 0, change: c.start });
    }
  }
  // Where a chain ends within the road, its grade meets the road's to rounding's size: a kink closes it where it is
  // more (none of rounding's size is laid, `negligible`), so that the road past it is its own.
  const laid = profileOf(bends, [], kinks);
  const closing = chains
    .map((c) => c.ends.at(-1)!)
    .filter((b) => b < length)
    .map((b) => ({ at: b, change: road.grade(b) - laid.grade(b) }))
    .filter((k) => !negligible(k.change, radii));
  return closing.length ? profileOf(bends, [], [...kinks, ...closing]) : laid;
}

/**
 * The rule's guarantees, the conversion stopped where one fails: no bend or kink tighter than the radii is left, nor a
 * grade beyond the limit; each stretch keeps the road's own rise over it to a µm, and outside the chains the road is the
 * held road (`bounded`), so that its end keeps the held road's height but for the chains' rises; and the answer is the
 * nearest, as its conditions show: along a crest's stretch the laid road lies at or below the road, along a dip's at or
 * above it, from the stretch's start.
 */
function certify(
  road: Profile,
  held: Profile,
  laid: Profile,
  length: number,
  chains: readonly Chain[],
  radii: VerticalRadii,
  limit: number,
) {
  const [fall, rise] = [1 / radii.crest, 1 / radii.dip];
  if (
    laid.bends.some((b) => b.curvature < -fall * (1 + 1e-9) || b.curvature > rise * (1 + 1e-9)) ||
    laid.kinks.some((k) => !negligible(k.change, radii) && k.at > 0 && k.at < length)
  )
    throw contractUnmet("The vertical curves' rule left a bend tighter than its radii");
  const ends = [0, length, ...laid.bends.flatMap((b) => [b.from, b.to]), ...laid.kinks.map((k) => k.at)];
  if (ends.some((s) => s >= 0 && s <= length && Math.abs(laid.grade(s)) > limit + AT_LIMIT))
    throw contractUnmet("The vertical curves' rule left a grade beyond its limit");
  // Within each stretch the laid road bends at the stretch's radius all along it; outside every chain its grade is the
  // held road's, but for what each chain's end may leave, of rounding's size (a kink shorter than a profile's curve).
  const leeway = SHORTEST / Math.min(radii.crest, radii.dip);
  const stretches = chains.flatMap((c) => c.rates.map((rate, j) => ({ a: c.ends[j]!, b: c.ends[j + 1]!, rate })));
  for (const b of laid.bends) {
    const t = stretches.find((t) => b.from >= t.a && b.to <= t.b);
    if (t ? b.curvature !== t.rate : stretches.some((t) => b.to > t.a && b.from < t.b))
      throw contractUnmet(`The vertical curves' rule does not bend at its radius about ${Math.round(b.from)} m`);
  }
  if (stretches.some((t) => Math.abs(laid.grade(t.b) - laid.grade(t.a) - t.rate * (t.b - t.a)) > leeway))
    throw contractUnmet("The vertical curves' rule does not bend at its radius all along a stretch");
  const breaks = [
    ...new Set([0, length, ...ends, ...held.bends.flatMap((b) => [b.from, b.to]), ...held.kinks.map((k) => k.at)]),
  ]
    .filter((s) => s >= 0 && s <= length)
    .sort((x, y) => x - y);
  for (const s of breaks.flatMap((s, i) => (i ? [(breaks[i - 1]! + s) / 2, s] : [s]))) {
    // A chain from the road's start chooses the grade there.
    if (chains.some((c) => (s > c.ends[0]! || c.start !== undefined) && s >= c.ends[0]! && s < c.ends.at(-1)!))
      continue;
    const before = chains.filter((c) => c.ends.at(-1)! <= s).length;
    if (Math.abs(laid.grade(s) - held.grade(s)) > leeway * (before + 1))
      throw contractUnmet(`The vertical curves' rule is not the held road at ${Math.round(s)} m`);
  }
  // The laid road above the held one: what the chains so far have added.
  let offset = 0;
  const moved = (s: number) => Math.abs(laid.height(s) - held.height(s) - offset) > LEVEL;
  for (const c of chains) {
    if (moved(c.ends[0]!)) throw contractUnmet(`The vertical curves' rule moved the road's height at ${c.ends[0]} m`);
    c.rates.forEach((rate, j) => {
      const [a, b] = [c.ends[j]!, c.ends[j + 1]!];
      if (Math.abs(laid.height(b) - laid.height(a) - (road.height(b) - road.height(a))) > LEVEL)
        throw contractUnmet(`The vertical curves' rule moved the road's height at ${b} m`);
      if (strays(road, laid, a, b, rate < 0) > LEVEL)
        throw contractUnmet(`The vertical curves' rule is not the nearest from ${Math.round(a)} to ${Math.round(b)} m`);
    });
    const [a, b] = [c.ends[0]!, c.ends.at(-1)!];
    offset += road.height(b) - road.height(a) - (held.height(b) - held.height(a));
  }
  if (moved(length))
    throw contractUnmet(
      `The vertical curves' rule moved the road's end by ${laid.height(length) - held.height(length) - offset} m`,
    );
}

/**
 * A road's heights before the vertical curves' rule ([Original road data](../../../docs/original-road-data.md#profile)):
 * the original road's grades (`road`, its bends and kinks, a change running past either end left out), the mounds added
 * after the rule, its Sections' cuts, its length, whether it closes on itself (a lap), and its least radii and its
 * grade limit.
 */
export interface RoadHeights {
  readonly road: { readonly bends: readonly Bend[]; readonly kinks: readonly Kink[] };
  readonly mounds: { readonly bends: readonly Bend[]; readonly kinks: readonly Kink[] };
  readonly cuts: readonly number[];
  readonly length: number;
  readonly lap: boolean;
  readonly radii: VerticalRadii;
  readonly limit: number;
}

/** `road`, the original road's profile, within `heights`' radii and limit (itself where it keeps them). */
export function curved(road: Profile, heights: RoadHeights): Profile {
  return heights.lap
    ? verticalCurvesLap(road, heights.length, heights.radii, heights.limit)
    : verticalCurves(road, heights.length, heights.radii, heights.limit);
}

/**
 * A road's profile, in the order the profile is laid: the original road within its radii, its mounds, broken at its
 * Sections' cuts. A road the rule leaves as it is keeps its own bends as given.
 */
export function laidProfile(heights: RoadHeights): Profile {
  const { road, mounds, cuts } = heights;
  const original = profileOf(road.bends, [], road.kinks);
  const within = curved(original, heights);
  const laid = within === original ? road : within;
  return profileOf([...laid.bends, ...mounds.bends], cuts, [...laid.kinks, ...mounds.kinks]);
}
