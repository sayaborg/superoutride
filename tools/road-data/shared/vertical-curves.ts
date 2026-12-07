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
  const nodes = stations(road, length, step, radii, breaksOf(held, road));
  const grades = discrete(nodes, radii, boxOf(held, road, limit));
  const chains = solveChains(road, held, length, radii, limit, found(nodes, grades, radii));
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

/**
 * The chains the nodes' grades show: runs of edges at a radius, a kink's edge of no length within the run about it;
 * runs of either kind one free edge apart one chain, their join within that edge (the nodes' grades cannot join two
 * curves within an edge); each chain its stretches' ends and rates, their stations a first guess.
 */
function found(nodes: readonly Node[], grades: Float64Array, radii: VerticalRadii): Chain[] {
  const runs: { kind: 'crest' | 'dip'; from: number; to: number; first: number; last: number }[] = [];
  for (let i = 1; i < nodes.length; i++) {
    const e = edge(nodes, grades, i, radii);
    if (e === 'within' || e === 'free') continue;
    const run = runs.at(-1);
    // A kink's edges of no length between the run's last edge and this one leave it one run.
    const joined = run && run.kind === e && nodes.slice(run.last, i).every((n, k, a) => k === 0 || n.s === a[k - 1]!.s);
    if (run && joined) [run.to, run.last] = [nodes[i]!.s, i];
    else runs.push({ kind: e, from: nodes[i - 1]!.s, to: nodes[i]!.s, first: i - 1, last: i });
  }
  const chains: Chain[] = [];
  runs.forEach((run, k) => {
    const before = runs[k - 1];
    const chain = chains.at(-1);
    // One edge of length between them: the edge from the last run's last node to this run's first.
    const apart = before
      ? nodes.slice(before.last, run.first + 1).filter((n, i, a) => i > 0 && n.s > a[i - 1]!.s).length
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
 * Chains `a` and `b`, `a` the first, as one: a stretch of each of one kind one, else joined midway between them, kept
 * between the stretches either side.
 */
function join(a: Chain, b: Chain): Chain {
  const same = a.rates.at(-1)! === b.rates[0]!;
  const [low, high] = [a.ends.at(-2)!, b.ends[1]!];
  const middle = Math.min(Math.max((a.ends.at(-1)! + b.ends[0]!) / 2, low + SHORTEST), high - SHORTEST);
  const ends = [...a.ends.slice(0, -1), ...(same ? [] : [middle]), ...b.ends.slice(1)];
  return {
    ends,
    rates: [...a.rates, ...(same ? b.rates.slice(1) : b.rates)],
    ...(a.start === undefined ? {} : { start: a.start }),
  };
}

/**
 * Each chain solved exactly on the road's heights, from the guesses: a chain that cannot be solved alone joined with
 * its nearer neighbour, chains that meet or overlap joined, and a bend or kink tighter than the radii that no chain
 * holds given a stretch of its own about it, each solved again, until all are solved apart and hold every one. A
 * chain's grade starts at the held road's where it starts (or at its own at the road's start), runs at each stretch's
 * rate to its end, and each stretch keeps the road's own rise over it: ∫(laid − road grade) = 0 over it; it ends where
 * its grade meets the held road's (or at the road's end).
 */
function solveChains(
  road: Profile,
  held: Profile,
  length: number,
  radii: VerticalRadii,
  limit: number,
  guesses: readonly Chain[],
): Chain[] {
  let pending = [...guesses];
  // The chains parted already: joined again where they cannot be solved apart.
  const split = new Set<Chain>();
  for (let round = 0; round < 10000; round++) {
    pending.sort((a, b) => a.ends[0]! - b.ends[0]!);
    const solved = pending.map((c) => solveChain(road, held, length, c, radii, limit));
    const failed = solved.findIndex((c) => c === null);
    if (failed >= 0) {
      // A chain of several stretches that cannot be solved: apart at its joins first, as the road may run between them.
      const parts = pending[failed]!;
      if (parts.rates.length > 1 && !split.has(parts)) {
        const pieces: Chain[] = parts.rates.map((rate, j) => {
          const [a, b] = [parts.ends[j]!, parts.ends[j + 1]!];
          const pad = (b - a) / 8;
          return {
            ends: [j === 0 ? a : a + pad, j === parts.rates.length - 1 ? b : b - pad],
            rates: [rate],
            ...(j === 0 && parts.start !== undefined ? { start: parts.start } : {}),
          };
        });
        pieces.forEach((piece) => split.add(piece));
        pending.splice(failed, 1, ...pieces);
        continue;
      }
      if (pending.length === 1) break;
      const gap = (k: number) =>
        k < 0 || k + 1 >= pending.length ? Infinity : pending[k + 1]!.ends[0]! - pending[k]!.ends.at(-1)!;
      const k = gap(failed - 1) < gap(failed) ? failed - 1 : failed;
      pending.splice(k, 2, join(pending[k]!, pending[k + 1]!));
      continue;
    }
    const chains = solved as Chain[];
    const meet = chains.findIndex((c, k) => k + 1 < chains.length && c.ends.at(-1)! >= chains[k + 1]!.ends[0]!);
    if (meet >= 0) {
      pending = [...chains];
      pending.splice(meet, 2, join(chains[meet]!, chains[meet + 1]!));
      continue;
    }
    // A chain whose stretch leaves the road on the wrong side is no nearest road: two chains, parted at its join there.
    const wrong = chains.findIndex((c) => wrongSide(road, held, c) > 0);
    if (wrong >= 0) {
      const c = chains[wrong]!;
      const j = wrongSide(road, held, c);
      const gap = Math.min(c.ends[j]! - c.ends[j - 1]!, c.ends[j + 1]! - c.ends[j]!) / 4;
      pending = [...chains];
      pending.splice(
        wrong,
        1,
        { ...c, ends: [...c.ends.slice(0, j), c.ends[j]! - gap], rates: c.rates.slice(0, j) },
        { ends: [c.ends[j]! + gap, ...c.ends.slice(j + 1)], rates: c.rates.slice(j) },
      );
      continue;
    }
    const outside = uncovered(held, length, radii, chains);
    if (outside.length) {
      pending = [...chains, ...outside].sort((a, b) => a.ends[0]! - b.ends[0]!);
      continue;
    }
    return chains;
  }
  throw contractUnmet("The vertical curves' rule finds no stretches");
}

/**
 * Where a chain of more than one stretch leaves the road on the wrong side (a crest's laid road above it, a dip's below,
 * by more than a micrometre): the join nearest it, the first stretch's own (0) where it keeps to its side.
 */
function wrongSide(road: Profile, held: Profile, chain: Chain): number {
  if (chain.rates.length < 2) return 0;
  let v = chain.start ?? held.grade(chain.ends[0]!);
  let above = 0;
  for (let j = 0; j < chain.rates.length; j++) {
    const [a, b, rate] = [chain.ends[j]!, chain.ends[j + 1]!, chain.rates[j]!];
    const n = Math.max(2, Math.ceil((b - a) / (STEP / 4)));
    for (let i = 1; i < n; i++) {
      const x = a + ((b - a) * i) / n;
      const d = above + v * (x - a) + (rate * (x - a) ** 2) / 2 - (road.height(x) - road.height(a));
      if (rate < 0 ? d > 1e-6 : d < -1e-6) return x - a < b - x && j > 0 ? j : Math.min(j + 1, chain.rates.length - 1);
    }
    above += v * (b - a) + (rate * (b - a) ** 2) / 2 - (road.height(b) - road.height(a));
    v += rate * (b - a);
  }
  return 0;
}

/**
 * The bends and kinks within `[0, length]` tighter than the radii that lie outside every chain, each a stretch's first
 * guess about it: its curve as long as the radius makes its change of grade.
 */
function uncovered(road: Profile, length: number, radii: VerticalRadii, chains: readonly Chain[]): Chain[] {
  const [fall, rise] = [1 / radii.crest, 1 / radii.dip];
  const held = (a: number, b: number) => chains.some((c) => a >= c.ends[0]! && b <= c.ends.at(-1)!);
  const guess = (from: number, to: number, change: number): Chain => {
    const kind = change < 0 ? 'crest' : 'dip';
    const half = (Math.abs(change) * (kind === 'crest' ? radii.crest : radii.dip)) / 2 + (to - from) / 2;
    const middle = (from + to) / 2;
    const [a, b] = [Math.max(0, middle - half), Math.min(length, middle + half)];
    return { ends: [a, b], rates: [rateOf(radii, kind)], ...(a === 0 ? { start: road.grade(0) } : {}) };
  };
  return [
    ...road.bends
      .filter((b) => (b.curvature < -fall || b.curvature > rise) && b.to > 0 && b.from < length)
      .filter((b) => !held(Math.max(0, b.from), Math.min(length, b.to)))
      .map((b) => guess(Math.max(0, b.from), Math.min(length, b.to), b.curvature * (b.to - b.from))),
    ...road.kinks
      .filter((k) => !negligible(k.change, radii) && k.at > 0 && k.at < length && !held(k.at, k.at))
      .map((k) => guess(k.at, k.at, k.change)),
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
 * A chain solved: its unknowns (its start's station, or its grade there at the road's start; its stretches' joins; its
 * end's station, but at the road's end) by Newton's method from the guess, its Jacobian by differences, each step
 * halved until the residuals fall; the answer meeting the equations to rounding (`met`), each stretch longer than a profile's
 * shortest curve, no end within a bend tighter than the radii, else none. A guess that fails is tried again with its
 * ends moved out, then with an end on a kink moved either side of it, then with a stretch of a kink's own kind at an
 * end that stalls on it.
 */
function solveChain(
  road: Profile,
  held: Profile,
  length: number,
  chain: Chain,
  radii: VerticalRadii,
  limit: number,
): Chain | null {
  const tried = newton(road, held, length, chain, radii, limit);
  if (tried.solved) return tried.solved;
  // A guess too tight about where the road bends tighter: its ends moved out, keeping its joins.
  const span = chain.ends.at(-1)! - chain.ends[0]!;
  for (const f of [0.5, 1, 2]) {
    const ends = chain.ends.map((e, j) =>
      j === 0 && chain.start === undefined
        ? Math.max(0, e - f * span)
        : j === chain.ends.length - 1
          ? Math.min(length, e + f * span)
          : e,
    );
    const wide = newton(road, held, length, { ...chain, ends }, radii, limit).solved;
    if (wide) return wide;
  }
  // An end guessed on a kink, where its equations jump: guesses either side of it.
  const onKink = (s: number) => held.kinks.some((q) => Math.abs(q.at - s) <= SHORTEST);
  const last = chain.rates.length;
  for (const d of [0.01, -0.01, 0.5, -0.5])
    for (const i of [0, last]) {
      if (i === 0 ? chain.start !== undefined : chain.ends[i]! >= length) continue;
      if (!onKink(chain.ends[i]!) && !onKink(tried.ends[i]!)) continue;
      const ends = chain.ends.map((e, j) => (j === i ? e + d : e));
      if (ends.some((e, j) => j > 0 && e <= ends[j - 1]!)) continue;
      const either = newton(road, held, length, { ...chain, ends }, radii, limit).solved;
      if (either) return either;
    }
  // Stalled with an end on a kink, where its equations jump: the kink takes a stretch of its own kind there, its curve
  // shorter than the stations could find.
  const kinkAt = (s: number) => held.kinks.find((q) => Math.abs(q.at - s) <= SHORTEST && !negligible(q.change, radii));
  const [a, b] = [tried.ends[0]!, tried.ends.at(-1)!];
  const [before, after] = [chain.start === undefined ? kinkAt(a) : undefined, b < length ? kinkAt(b) : undefined];
  if (!before && !after) return null;
  const curve = (q: Kink) => Math.abs(q.change) * (q.change < 0 ? radii.crest : radii.dip);
  const kind = (q: Kink) => rateOf(radii, q.change < 0 ? 'crest' : 'dip');
  let ends = [...tried.ends],
    rates = [...chain.rates];
  if (before && kind(before) !== rates[0]) {
    ends = [before.at - curve(before) / 2, before.at + curve(before) / 2, ...ends.slice(1)];
    rates = [kind(before), ...rates];
  }
  if (after && kind(after) !== rates.at(-1)) {
    ends = [...ends.slice(0, -1), after.at - curve(after) / 2, after.at + curve(after) / 2];
    rates = [...rates, kind(after)];
  }
  if (rates.length === chain.rates.length || ends.some((e, i) => i > 0 && e <= ends[i - 1]!)) return null;
  return newton(
    road,
    held,
    length,
    { ends, rates, ...(chain.start === undefined ? {} : { start: chain.start }) },
    radii,
    limit,
  ).solved;
}

/** `solveChain`'s Newton's method from the guess `chain`. */
function newton(
  road: Profile,
  held: Profile,
  length: number,
  chain: Chain,
  radii: VerticalRadii,
  limit: number,
): { solved: Chain | null; ends: number[] } {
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
    return { solved: null, ends };
  return { solved: { ends, rates: [...chain.rates], ...(fixedStart ? { start } : {}) }, ends };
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
  // The laid road above the held one: what the chains so far have added.
  let offset = 0;
  const moved = (s: number) => Math.abs(laid.height(s) - held.height(s) - offset) > 1e-6;
  for (const c of chains) {
    if (moved(c.ends[0]!)) throw contractUnmet(`The vertical curves' rule moved the road's height at ${c.ends[0]} m`);
    c.rates.forEach((rate, j) => {
      const [a, b] = [c.ends[j]!, c.ends[j + 1]!];
      const above = (s: number) => laid.height(s) - laid.height(a) - (road.height(s) - road.height(a));
      if (Math.abs(above(b)) > 1e-6) throw contractUnmet(`The vertical curves' rule moved the road's height at ${b} m`);
      const n = Math.max(2, Math.ceil((b - a) / (STEP / 4)));
      for (let i = 1; i < n; i++) {
        const s = a + ((b - a) * i) / n;
        if (rate < 0 ? above(s) > 1e-6 : above(s) < -1e-6)
          throw contractUnmet(`The vertical curves' rule is not the nearest about ${Math.round(s)} m`);
      }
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
 * after the rule, its Sections' cuts, its length, whether it closes on itself (a lap), and its least radii, or none
 * where its original's road takes no rule, and its grade limit.
 */
export interface RoadHeights {
  readonly road: { readonly bends: readonly Bend[]; readonly kinks: readonly Kink[] };
  readonly mounds: { readonly bends: readonly Bend[]; readonly kinks: readonly Kink[] };
  readonly cuts: readonly number[];
  readonly length: number;
  readonly lap: boolean;
  readonly radii: VerticalRadii | null;
  readonly limit: number;
}

/** `road`, the original road's profile, within `heights`' radii and limit (itself where it has none or keeps them). */
export function curved(road: Profile, heights: RoadHeights): Profile {
  if (!heights.radii) return road;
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
