/**
 * How every original's Sections are written by the course format's types (the map's writing, [Original road
 * data](../../../docs/original-road-data.md#original-road-data); [Sections'
 * cuts](../../../docs/original-road-data.md#sections-cuts)): knots simplified, a sprite element, a Strip, a lane's
 * lateral, a width and a lateral line along a Section, sprites repeated, a stripe's parts repeated at its period,
 * pictures raised, the plan as written, a Section's domain and its cuts where its road comes near itself, its stations
 * as written and the checkpoints and the finish it holds.
 */
import { contractUnmet } from './conversion-errors.js';
import type { CoursePath } from './course-path.js';
import { normalFromHeading } from '../../../src/core/math.js';
import {
  compilePlanPath,
  projectPlanSegmentInterval,
  samplePlanPath,
  type PlanPathProjection,
  type PlanPathSample,
  type PlanSegmentGeometry,
} from '../../../src/course/geometry/plan-path.js';
import { createPlanClearance } from '../../../src/course/plan-clearance.js';
import { FORMAT_STEP_METERS } from '../../../src/course/course-coordinate-domain.js';
import { stretchColor, type ColorStretch } from './color-stretches.js';
import { GATE_ROOM, PASSAGE_STEP, WRITTEN_SLACK, END_SNAP, THROWN } from './shared-constants.js';
import type {
  CourseLandmarkDocument,
  CourseLateralLine,
  CoursePosition,
  CourseWidth,
  Lateral,
  PlanElement,
  SpriteDocument,
  StripDocument,
} from '../../../src/course/course-document.js';

/** A written station, length or lateral: to the micrometre (`FORMAT_STEP_METERS`), as the course format holds them. */
export const micrometre = (value: number) =>
  Number((Math.round(value / FORMAT_STEP_METERS) * FORMAT_STEP_METERS).toFixed(6));

/**
 * A sprite element as the originals write one: picture `image` in `palette` at `at`, `lateral` metres right and
 * `groundOffset` up, to the micrometre, its body one part `body` metres across on its lateral, its parts (each its
 * middle `across` metres right of its lateral and its width) or none (null), shown on every route. A thing its
 * original throws or breaks when hit (`knocked`, its pieces' pictures) has a movable body, one part on its lateral, of
 * the originals' mass (or `mass`, kilograms) and elevation (`THROWN`); one its original sets off as a vehicle comes near (`near`: from how
 * far, metres, and at what speeds along, across to the right and up, m/s, and where it walks across, `between` the
 * two laterals it turns back at, metres right of where it stood) starts by itself.
 */
export const spriteElement = (sprite: {
  readonly image: string;
  readonly palette: string;
  readonly at: CoursePosition;
  readonly lateral: number;
  readonly groundOffset: number;
  readonly body: number | readonly { readonly across: number; readonly width: number }[] | null;
  readonly knocked?: readonly { readonly airborne: string; readonly landed: string }[];
  readonly mass?: number;
  readonly near?: {
    readonly meters: number;
    readonly along: number;
    readonly across: number;
    readonly up: number;
    readonly between?: readonly [number, number];
  };
  /** A lying thing a tire treads: its layer's material ([Treads](../../../docs/content-and-gameplay.md#treads)). */
  readonly tread?: string;
}): SpriteDocument => ({
  kind: 'sprite',
  image: sprite.image,
  palette: sprite.palette,
  at: sprite.at,
  lateral: micrometre(sprite.lateral),
  groundOffset: micrometre(sprite.groundOffset),
  body:
    sprite.body === null
      ? null
      : (typeof sprite.body === 'number' ? [{ across: 0, width: sprite.body }] : sprite.body).map((part) => ({
          across: micrometre(part.across),
          width: micrometre(part.width),
          movable: sprite.knocked
            ? {
                mass: sprite.mass ?? THROWN.massKilograms,
                launchDegrees: THROWN.launchDegrees,
                near: sprite.near
                  ? {
                      meters: micrometre(sprite.near.meters),
                      along: micrometre(sprite.near.along),
                      across: micrometre(sprite.near.across),
                      up: micrometre(sprite.near.up),
                      ...(sprite.near.between
                        ? { between: [micrometre(sprite.near.between[0]), micrometre(sprite.near.between[1])] as const }
                        : {}),
                    }
                  : null,
                knocked: sprite.knocked.map((piece) => ({ ...piece })),
              }
            : null,
        })),
  ...(sprite.tread !== undefined && { tread: { material: sprite.tread } }),
});

/** A Strip from `start` to `end` between `left` and `right` (null: open), in `color` or `material`. */
export const stripElement = (
  start: CoursePosition,
  end: CoursePosition,
  left: Lateral | null,
  right: Lateral | null,
  color: StripDocument['color'],
  material: string | null,
): StripDocument => ({ kind: 'strip', start, end, left, right, color, material });

/** A lateral `offset` metres right of lane `lane`'s `side`, to the micrometre. */
export const laneLateral = (lane: string, side: 'left' | 'center' | 'right', offset: number): Lateral => ({
  lane,
  side,
  offset: micrometre(offset),
});

/** A lateral at a lane's centre, where each grid slot the conversions write stands. */
export const laneCentre = (lane: string) => laneLateral(lane, 'center', 0);

/** Knots without repeats of a position, nor knots where the value neither starts nor stops changing. */
export function simplified(knots: readonly [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  for (const knot of knots) {
    if (out.length && out.at(-1)![0] === knot[0]) continue;
    const [a, b] = [out.at(-2), out.at(-1)];
    if (a && b && (b[1] - a[1]) * (knot[0] - b[0]) === (knot[1] - b[1]) * (b[0] - a[0])) out.pop();
    out.push(knot);
  }
  return out;
}

/** A line of values at stations `values`, simplified: one number where it keeps one value, else each `knot` at its Position. */
const valueLine = <T>(
  values: readonly [number, number][],
  at: (s: number) => CoursePosition,
  knot: (at: CoursePosition, value: number) => T,
): number | T[] => {
  const simple = simplified(values);
  return simple.every(([, v]) => v === simple[0]![1]) ? simple[0]![1] : simple.map(([s, v]) => knot(at(s), v));
};

/** A width along a Section from its values at stations `values`, each station's Position by `at`. */
export const widthLine = (values: readonly [number, number][], at: (s: number) => CoursePosition): CourseWidth =>
  valueLine(values, at, (position, width) => ({ at: position, width }));

/** A lateral line along a Section from its values at stations `values`, each station's Position by `at`. */
export const lateralLine = (
  values: readonly [number, number][],
  at: (s: number) => CoursePosition,
): CourseLateralLine => valueLine(values, at, (position, lateral) => ({ at: position, lateral }));

/**
 * Sprite elements with each run of equal sprites without a body (all but `at`) at equal spacing written as one repeat
 * of its first: the original brings out a strip's pieces, and many objects, at a steady rate. An entry may be a unit,
 * sprites at one station (a board and its edge), repeated together. Runs are found in station order, each as long as it
 * keeps its spacing; the rest stay as they are, a body where its station is exactly.
 */
export function repeated<T extends { readonly at: { readonly offset: number }; readonly body: unknown }>(
  sprites: readonly (T | readonly T[])[],
) {
  const groups = new Map<string, (readonly T[])[]>();
  for (const [k, entry] of sprites.entries()) {
    const unit: readonly T[] = Array.isArray(entry) ? entry : [entry as T];
    const key = unit.every((s) => s.body === null)
      ? JSON.stringify(unit.map((s) => ({ ...s, at: null })))
      : `body ${k}`;
    groups.set(key, [...(groups.get(key) ?? []), unit]);
  }
  return [...groups.values()].flatMap((group) => {
    const sorted = [...group].sort((a, b) => a[0]!.at.offset - b[0]!.at.offset);
    const out: (T | { kind: 'repeat'; every: number; count: number; elements: T[] })[] = [];
    for (let i = 0; i < sorted.length;) {
      const first = sorted[i]!;
      const offset = (n: number) => sorted[n]![0]!.at.offset;
      const every = micrometre((sorted[i + 1] ? offset(i + 1) : offset(i)) - offset(i));
      let count = 1;
      while (
        every > 0 &&
        i + count < sorted.length &&
        Math.abs(offset(i + count) - (offset(i) + count * every)) <= WRITTEN_SLACK
      )
        count++;
      out.push(...(count > 1 ? [{ kind: 'repeat' as const, every, count, elements: [...first] }] : first));
      i += count;
    }
    return out;
  });
}

/**
 * Part `k` of `parts` of each `period` counted from `zero` over `[a, b]`, as a Section writes a stripe
 * (`periodicPieces`).
 */
export function stripeParts<T>(
  k: number,
  parts: number,
  period: number,
  zero: number,
  a: number,
  b: number,
  strip: (from: number, to: number) => T,
) {
  const part = period / parts;
  return periodicPieces(period, zero + k * part, part, a, b, strip);
}

/**
 * A piece `part` long from `phase` in each `period` over `[a, b]`, as a Section writes a stripe: a piece where `a` falls
 * in one, then the whole pieces as one repeat at the period as written (`round`), as many as end within `b` at it, then
 * what is left to `b`. `strip` makes each stretch from its two ends.
 */
export function periodicPieces<T>(
  period: number,
  phase: number,
  part: number,
  a: number,
  b: number,
  strip: (from: number, to: number) => T,
) {
  const first = phase + Math.ceil((a - phase) / period - 1e-9) * period;
  const out: (T | { kind: 'repeat'; every: number; count: number; elements: T[] })[] = [];
  if (first - period + part > a + 1e-6) out.push(strip(a, Math.min(b, first - period + part)));
  const every = micrometre(period);
  const count = first + part <= b + 1e-9 ? Math.max(0, Math.floor((b - first - part + 1e-9) / every) + 1) : 0;
  // The last whole part ends within `b` as written: its end to the micrometre, repeated at the period as written.
  const within = count > 0 && micrometre(first + part) + (count - 1) * every > b ? count - 1 : count;
  if (within > 0) {
    const element = strip(first, first + part);
    out.push(within === 1 ? element : { kind: 'repeat', every, count: within, elements: [element] });
  }
  const last = first + within * period;
  if (last < b - 1e-6) out.push(strip(last, b));
  return out;
}

/** Half `h` of each `period` counted from `zero` over `[a, b]` (`stripeParts`, of two). */
export function stripeHalves<T>(
  h: 0 | 1,
  period: number,
  zero: number,
  a: number,
  b: number,
  strip: (from: number, to: number) => T,
) {
  return stripeParts(h, 2, period, zero, a, b, strip);
}

/**
 * A Section's stripe painters, its Strips at the stations `atStation` gives, its stripes' `period` counted from `go`
 * (Section metres): `strip`, a Strip over `[a, b]`; `halves`, a color over half `h` of every period within `[a, b]`
 * (`stripeHalves`); `colored`, half `h` of every period in a stretch's two colors, but where it is the colors beneath in
 * every stage it shows.
 */
export function stripePainters(atStation: (s: number) => CoursePosition, period: number, go: number) {
  type Color = StripDocument['color'];
  const strip = (
    a: number,
    b: number,
    left: Lateral | null,
    right: Lateral | null,
    color: Color,
    material: string | null,
  ) => stripElement(atStation(a), atStation(b), left, right, color, material);
  const halves = (h: 0 | 1, a: number, b: number, left: Lateral | null, right: Lateral | null, color: Color) =>
    stripeHalves(h, period, go, a, b, (from, to) => strip(from, to, left, right, color, null));
  const colored = <S>(
    a: number,
    b: number,
    left: Lateral | null,
    right: Lateral | null,
    t: ColorStretch<S>,
    two: (stage: S) => readonly number[],
    under: (stage: S) => readonly number[],
  ) =>
    ([0, 1] as const).flatMap((h) =>
      [t.colors, t.before ?? t.colors].every((stage) => two(stage)[h] === under(stage)[h])
        ? []
        : halves(
            h,
            a,
            b,
            left,
            right,
            stretchColor(t, (stage) => two(stage)[h]!),
          ),
    );
  return { strip, halves, colored };
}

/**
 * Where P's road over `[from, to]` (metres), written as one Section, comes near itself: each pair of P's metres, the
 * earlier and the later, where the Section's plan clearance on a side ([Architecture](../../../docs/architecture.md#plan-authority))
 * falls short of `need(u, side)`, the least radius its lanes there keep (`leastLaneRadius`), the two to the micrometre
 * as the format writes lengths, sampled every `PASSAGE_STEP` metres. The clearance falls short because another passage of the Section comes within twice the need,
 * the passage the clearance's circle touches; a curve keeps its lanes' need by its plan (`headingPlan`).
 */
export function passagePairs(
  path: CoursePath,
  from: number,
  to: number,
  need: (u: number, side: 'left' | 'right') => number,
): [number, number][] {
  const step = PASSAGE_STEP;
  const at = (s: number) => from + s;
  const plan = compilePlanPath({ x: 0, z: 0, heading: 0 }, planGeometry(writtenPlan(path, { from, to })));
  const clearance = createPlanClearance(plan);
  const sample: PlanPathSample = { x: 0, z: 0, s: 0, heading: 0, segmentIndex: 0 };
  const scratch: PlanPathSample = { ...sample };
  const projection: PlanPathProjection = { s: 0, l: 0, segmentIndex: 0, distanceSquared: 0, isFoot: false };
  const pairs: [number, number][] = [];
  for (let k = 0; k * step <= plan.length; k++) {
    const s = Math.min(k * step, plan.length);
    for (const side of ['left', 'right'] as const) {
      const sign = side === 'right' ? 1 : -1;
      const wanted = need(at(s), side);
      const c = clearance(s, sign, wanted);
      if (micrometre(c) >= micrometre(wanted)) continue;
      // The passage the circle of radius c touches: of the segments that come as near as c, the farthest along.
      samplePlanPath(plan, s, sample);
      const n = normalFromHeading(sample.heading);
      const touch = { x: sample.x + sign * c * n.x, z: sample.z + sign * c * n.z };
      let other = s;
      for (const segment of plan.segments) {
        projectPlanSegmentInterval(segment, touch, segment.sStart, segment.sEnd, projection, scratch);
        if (Math.sqrt(projection.distanceSquared) <= c * (1 + 1e-9) && Math.abs(projection.s - s) > Math.abs(other - s))
          other = projection.s;
      }
      pairs.push([at(Math.min(s, other)), at(Math.max(s, other))]);
    }
  }
  return pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/** A stretch of P, metres along it. */
export interface Stretch {
  readonly a: number;
  readonly b: number;
}

/**
 * Cuts of P's `[from, to]` (metres) where its road comes near itself (`passagePairs` every `PASSAGE_STEP` metres, with
 * `need` the least radius its lanes keep, or `need(u, side)`)
 * ([Original road data](../../../docs/original-road-data.md#9-sections-gates-limits-of-admission)).
 * While a pair remains, one cut parts every pair whose earlier passage lies before the earliest later one where one
 * can, else the earliest later passage's pairs: between them, where `one` says the road is one road (all of it by
 * default) and before the `finish` (the format keeps it in the course's last Section), at the middle of the longest
 * straight there (lengths to the micrometre, of equal ones the earliest), else of the longest such stretch, clear of
 * the gates (metres along P) by `GATE_ROOM`, else on from that stretch's middle by half metres until clear. Where the
 * ground beyond the road stops being one-to-one is the course format's
 * ([Architecture](../../../docs/architecture.md#plan-authority)).
 */
export function domainCuts(
  path: CoursePath,
  from: number,
  to: number,
  need: number | ((u: number, side: 'left' | 'right') => number),
  gates: readonly number[],
  options: {
    readonly one?: (a: number, b: number) => readonly Stretch[];
    readonly finish?: number;
  } = {},
): number[] {
  const pairs = passagePairs(path, from, to, typeof need === 'number' ? () => need : need);
  if (!pairs.length) return [];
  const later = Math.min(...pairs.map(([, b]) => b));
  const latest = Math.max(...pairs.filter(([a]) => a < later).map(([a]) => a)) + PASSAGE_STEP;
  const earlier =
    latest < later ? latest : Math.max(...pairs.filter(([, b]) => b === later).map(([a]) => a)) + PASSAGE_STEP;
  const clear = (u: number) => gates.every((g) => Math.abs(g - u) > GATE_ROOM);
  const stretches = (options.one ?? ((a, b) => [{ a, b }]))(earlier, Math.min(later, options.finish ?? later)).filter(
    (t) => t.b > t.a,
  );
  const straights = path.elements
    .filter((e) => e.turn === 0)
    .flatMap((e) => stretches.map((t) => ({ a: Math.max(t.a, e.start), b: Math.min(t.b, e.start + e.length) })));
  // Longest first, by their lengths to the micrometre as the format writes them; of equal ones, the earliest.
  const longest = (all: readonly Stretch[]) =>
    [...all].sort((x, y) => micrometre(y.b - y.a) - micrometre(x.b - x.a) || x.a - y.a);
  const middle = (all: readonly Stretch[]) =>
    longest(all.filter((t) => t.b - t.a > 2 * GATE_ROOM && clear((t.a + t.b) / 2))).map((t) => (t.a + t.b) / 2)[0];
  let cut = middle(straights) ?? middle(stretches);
  const widest = longest(stretches)[0];
  if (cut === undefined && widest) {
    cut = (widest.a + widest.b) / 2;
    for (let d = 0; !clear(cut) && d < widest.b - widest.a; d += 0.5) cut = (widest.a + widest.b) / 2 + d;
  }
  if (cut === undefined || cut <= earlier || cut >= later || !clear(cut))
    throw contractUnmet(`No cut parts the road's passages at ${earlier} m`);
  return [
    ...domainCuts(path, from, cut, need, gates, options),
    cut,
    ...domainCuts(path, cut, to, need, gates, options),
  ];
}

/** A written plan's geometry in the course format's terms (arcs turn right positive). */
export const planGeometry = (written: readonly PlanElement[]): PlanSegmentGeometry[] =>
  written.map((e) =>
    e.kind === 'straight'
      ? { kind: 'straight', length: e.length }
      : { kind: 'arc', radius: e.radius, turn: ((e.turn === 'left' ? -1 : 1) * e.length) / e.radius },
  );

/**
 * A piece's plan: P's elements over it, on the plane, its joints at their stations to the micrometre; or, `exact`, as
 * they are, so that a lap closes as P does.
 */
export function writtenPlan(
  path: CoursePath,
  piece: { readonly from: number; readonly to: number },
  exact = false,
): PlanElement[] {
  const elements: PlanElement[] = [];
  const fixed = exact ? (value: number) => value : micrometre;
  // Each joint at its station from the piece's start to the micrometre, so the lengths add to the stations.
  const station = (u: number) => fixed(u - piece.from);
  for (const e of path.elements) {
    const [a, b] = [Math.max(e.start, piece.from), Math.min(e.start + e.length, piece.to)];
    if (b - a <= 1e-9) continue;
    const length = fixed(station(b) - station(a));
    const id = `${e.turn === 0 ? 's' : 'c'}${elements.length}`;
    if (e.turn === 0) elements.push({ kind: 'straight', id, length });
    else {
      const turn = (e.turn * (b - a)) / e.length;
      elements.push({
        kind: 'arc',
        id,
        length,
        radius: fixed(length / Math.abs(turn)),
        turn: turn > 0 ? 'left' : 'right',
      });
    }
  }
  return elements;
}

/**
 * A Section's stations as written, from its plan as written (`elements`): its length, its first joint, and a station's
 * Position from that joint, to the micrometre, a station within `WRITTEN_SLACK` of a joint the joint's (a position
 * reckoned apart from the plan's elements can round to the micrometre beside it), within `END_SNAP` of the end the end,
 * and never before the start; and whether two stations are `apart` as written, as a stretch's ends must be for it to be
 * written.
 */
export function sectionStations(elements: readonly PlanElement[]) {
  const size = elements.reduce((sum, e) => sum + e.length, 0);
  const joint = elements[0]!.id;
  const joints = elements.map((_, i) => micrometre(elements.slice(0, i).reduce((sum, e) => sum + e.length, 0)));
  const at = (s: number) => {
    const offset = micrometre(s);
    const written = joints.find((j) => Math.abs(j - offset) <= WRITTEN_SLACK) ?? offset;
    return { joint, offset: written > size - END_SNAP ? size : Math.max(0, written) };
  };
  const apart = (a: number, b: number) => at(b).offset > at(a).offset;
  return { size, joint, at, apart };
}

/** A checkpoint's or the finish's id and course station. */
export interface CourseGate {
  readonly id: string;
  readonly s: number;
}

/**
 * The checkpoints and the finish of a Section from course station `origin` (`stations`, its stations as written): each
 * after its start and up to its end, within `WRITTEN_SLACK`, a gate at its station; one at a Section's start is the
 * Section before's.
 */
export function sectionGates(
  stations: ReturnType<typeof sectionStations>,
  origin: number,
  checkpoints: readonly CourseGate[],
  finish: CourseGate,
): CourseLandmarkDocument[] {
  const holds = (s: number) => s > origin + WRITTEN_SLACK && s <= origin + stations.size + WRITTEN_SLACK;
  const gate = (kind: CourseLandmarkDocument['kind'], g: CourseGate) => ({
    kind,
    id: g.id,
    at: stations.at(g.s - origin),
  });
  return [
    ...checkpoints.filter((c) => holds(c.s)).map((c) => gate('checkpoint', c)),
    ...(holds(finish.s) ? [gate('finish', finish)] : []),
  ];
}
