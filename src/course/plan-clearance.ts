import { extentOf, normalFromHeading, tangentFromHeading } from '../core/math.js';
import {
  planSegmentFoot,
  samplePlanPath,
  type CompiledPlanSegment,
  type PlanPath,
  type PlanPathSample,
} from './geometry/plan-path.js';
import { FORMAT_STEP_METERS, MAXIMUM_VEHICLE_REACH } from './course-coordinate-domain.js';
import { stripEdgeAt, stripSlabAt, type StripPiece } from './strip-slabs.js';
import type { StripMaterial } from './strip-material.js';
import type { SurfaceMaterial } from './surface-material.js';

/**
 * The most a sampled cell of an arc turns, five degrees: with the clearance's sampling at the extent's own scale it sets
 * how finely a curve's clearance is followed, not whether it holds.
 */
const CELL_TURN_RADIANS = Math.PI / 36;
/**
 * Metres: how closely the clip line follows the clearance less the reach. The line is a polyline under a curved
 * clearance, so it needs a tolerance; a centimetre is far below anything a driver or a picture resolves, and keeps the
 * clips to cells of metres. The line lies this much inside, so a chord within it of the clearance keeps out of it.
 */
const CLEARANCE_TOLERANCE_METERS = 0.01;
/**
 * The least radius a curve may turn at for its lanes, whose farthest edge on its inside lies `edge` metres from the
 * plan: the clip line lies the reach and the tolerance inside the clearance, to the micrometre as the format writes
 * laterals, and the clearance on a curve's inside is at most its radius, so a tighter curve leaves a lane without
 * material (`invalid_lane`).
 */
export const leastLaneRadius = (edge: number) => edge + MAXIMUM_VEHICLE_REACH + CLEARANCE_TOLERANCE_METERS;
/** Metres: the side of the grid that finds the segments near a station, about the clearance asked for. */
const GRID_CELL_METERS = 64;
/** A grid cell's key is its row times this plus its column: far more columns than any Section spans. */
const GRID_ROW = 2 ** 24;
const TAU = 2 * Math.PI;
/**
 * The plan's clearance ([Architecture](../../docs/specifications/architecture.md#plan-authority)): at station `s` on
 * side `side` (1 right, −1 left), up to `bound`, the radius of the largest circle tangent to the plan there on that
 * side whose inside holds no point of the Section's plan, its distance to the plan's medial axis there. The segment
 * through `s`, and one ending within `CLEARANCE_TOLERANCE_METERS` of it, limits it to its own radius on a curve's
 * inside: as `s` nears a joint, the neighbour's limit nears its radius, and its end and touch would divide vanishing
 * lengths. Every other segment limits it exactly: the circles grow nested from the tangent point, so one first meets a
 * segment at an end or where it touches the segment's line or circle.
 */
export function createPlanClearance(path: PlanPath): (s: number, side: 1 | -1, bound: number) => number {
  const scratch: PlanPathSample = { x: 0, z: 0, s: 0, heading: 0, segmentIndex: 0 };
  // Each segment's ends, and its middle and half length (a circle holding the whole segment).
  const features = path.segments.map((segment) => {
    const end = samplePlanPath(path, segment.sEnd, { ...scratch });
    const middle = samplePlanPath(path, (segment.sStart + segment.sEnd) / 2, { ...scratch });
    return { segment, end, middle, half: (segment.sEnd - segment.sStart) / 2 };
  });
  // The features by grid cell, each in every cell its holding circle meets.
  const cells = new Map<number, number[]>();
  const cellOf = (x: number) => Math.floor(x / GRID_CELL_METERS);
  features.forEach(({ middle, half }, index) => {
    for (let i = cellOf(middle.x - half); i <= cellOf(middle.x + half); i++)
      for (let j = cellOf(middle.z - half); j <= cellOf(middle.z + half); j++) {
        const key = i * GRID_ROW + j;
        const list = cells.get(key);
        if (list) list.push(index);
        else cells.set(key, [index]);
      }
  });
  const seen = new Int32Array(features.length).fill(-1);
  let query = 0;
  const sample = { ...scratch };
  return (s, side, bound) => {
    samplePlanPath(path, s, sample);
    const normal = normalFromHeading(sample.heading);
    const [px, pz, nx, nz] = [sample.x, sample.z, side * normal.x, side * normal.z];
    query++;
    // The radius at which the circle tangent at p first holds point q: |q − p|² / 2(q − p)·n, if q lies on its side.
    const through = (qx: number, qz: number) => {
      const [dx, dz] = [qx - px, qz - pz];
      const along = dx * nx + dz * nz;
      return along > 0 ? (dx * dx + dz * dz) / (2 * along) : Infinity;
    };
    let limit = bound;
    // The circle up to the bound lies within twice the bound of p: the segments of the cells that square meets.
    for (let i = cellOf(px - 2 * bound); i <= cellOf(px + 2 * bound); i++)
      for (let j = cellOf(pz - 2 * bound); j <= cellOf(pz + 2 * bound); j++)
        for (const index of cells.get(i * GRID_ROW + j) ?? []) {
          if (seen[index] === query) continue;
          seen[index] = query;
          const { segment, end, middle, half } = features[index]!;
          // A segment through s, or ending within the tolerance of it: its own curve, on its inside, is as far as its
          // radius. Beside a joint a neighbour's end and touch would divide vanishing lengths.
          if (segment.sStart - CLEARANCE_TOLERANCE_METERS <= s && s <= segment.sEnd + CLEARANCE_TOLERANCE_METERS) {
            if (segment.curvature !== 0 && Math.sign(segment.curvature) === side)
              limit = Math.min(limit, 1 / Math.abs(segment.curvature));
            continue;
          }
          if (Math.hypot(middle.x - px, middle.z - pz) - half >= 2 * limit) continue;
          limit = Math.min(limit, through(segment.start.x, segment.start.z), through(end.x, end.z));
          const touch = touching(segment, px, pz, nx, nz);
          if (touch < limit) limit = touch;
        }
    return limit;
  };
}

/**
 * The radius at which the circle tangent at p with inward normal n first touches the segment's own line or circle, if
 * that touch lies on the segment; otherwise infinite.
 */
function touching(segment: CompiledPlanSegment, px: number, pz: number, nx: number, nz: number): number {
  const { start, curvature } = segment;
  // In the start's frame: `u` along its tangent, `v` along its right normal, and the circle's normal likewise.
  const tangent = tangentFromHeading(start.heading);
  const right = normalFromHeading(start.heading);
  const [ax, az] = [px - start.x, pz - start.z];
  const [u, v] = [ax * tangent.x + az * tangent.z, ax * right.x + az * right.z];
  const [nu, nv] = [nx * tangent.x + nz * tangent.z, nx * right.x + nz * right.z];
  // The segment's circle is `k(u² + v²) = 2v`, a straight's line at k = 0; p's side of it is the sign of the difference,
  // and the circle about p + r·n touches it, on that side, at this r.
  const excess = curvature * (u * u + v * v) - 2 * v;
  const along = curvature * (u * nu + v * nv);
  const r = excess > 0 ? excess / (2 * (1 + nv - along)) : -excess / (2 * (1 - nv + along));
  if (!(r >= 0 && r < Infinity)) return Infinity;
  const foot = planSegmentFoot(segment, u + r * nu, v + r * nv);
  return foot >= 0 && foot <= segment.sEnd - segment.sStart ? r : Infinity;
}

/**
 * The stations at which the clearance can be least between its neighbours, in order, for clearances up to `bound`. On one
 * segment, the circle tangent at `s` and held by another segment's end, or touching its line or circle, has a radius that
 * turns only at the feet, near and far, of that end, of that circle's centre, or on an arc of the line (a parabola in `s`
 * along a straight; along an arc, a ratio of terms linear in the cosine of the angle from the foot), and that is 0 where
 * the two lines cross. The clearance is the least of these radii, so between two neighbours of these stations and the
 * segments' ends it is nowhere less than at both.
 */
function clearanceFeet(path: PlanPath, bound: number): number[] {
  const scratch: PlanPathSample = { x: 0, z: 0, s: 0, heading: 0, segmentIndex: 0 };
  const marks = path.segments.map((segment) => {
    const { start, curvature, sStart, sEnd } = segment;
    const right = normalFromHeading(start.heading);
    const centre = curvature === 0 ? null : { x: start.x + right.x / curvature, z: start.z + right.z / curvature };
    const end = { ...samplePlanPath(path, sEnd, scratch) };
    const middle = { ...samplePlanPath(path, (sStart + sEnd) / 2, scratch) };
    return { segment, right, centre, radius: 1 / Math.abs(curvature), end, middle, half: (sEnd - sStart) / 2 };
  });
  const feet: number[] = [];
  for (const own of marks) {
    const { start, curvature, sStart, sEnd } = own.segment;
    const tangent = tangentFromHeading(start.heading);
    // Vector (x, z) in the frame of the segment's start: along its tangent and along its right normal.
    const along = (x: number, z: number) => x * tangent.x + z * tangent.z,
      across = (x: number, z: number) => x * own.right.x + z * own.right.z;
    const add = (s: number) => {
      if (s > sStart && s < sEnd) feet.push(s);
    };
    // On an arc: where it lies from its centre along (x, z), its opposite, and `angle` either way from it.
    const turns = (x: number, z: number, angle = 0) => {
      const foot = Math.atan2(along(x, z), -Math.sign(curvature) * across(x, z));
      for (const turn of [foot, foot + Math.PI, foot + angle, foot - angle])
        add(sStart + (((turn % TAU) + TAU) % TAU) * own.radius);
    };
    for (const other of marks) {
      if (other === own) continue;
      const apart = Math.hypot(other.middle.x - own.middle.x, other.middle.z - own.middle.z);
      if (apart - own.half - other.half >= 2 * bound) continue;
      const origin = own.centre ?? start;
      for (const q of [other.segment.start, other.end])
        if (own.centre) turns(q.x - origin.x, q.z - origin.z);
        else add(sStart + along(q.x - origin.x, q.z - origin.z));
      if (other.centre) {
        const [x, z] = [other.centre.x - origin.x, other.centre.z - origin.z];
        const square = x * x + z * z - other.radius * other.radius;
        if (own.centre)
          turns(x, z, Math.acos((square + own.radius * own.radius) / (2 * Math.hypot(x, z) * own.radius)));
        else {
          const foot = along(x, z);
          const reach = Math.sqrt(foot * foot - square);
          for (const u of [foot, foot - reach, foot + reach]) add(sStart + u);
        }
      } else {
        const { x, z } = other.right;
        const distance = (other.segment.start.x - origin.x) * x + (other.segment.start.z - origin.z) * z;
        if (own.centre) turns(x, z, Math.acos(distance / own.radius));
        else add(sStart + distance / along(x, z));
      }
    }
  }
  return feet.sort((a, b) => a - b);
}

/** The place in `stations`, in order, of the first past `s`. */
function firstPast(stations: readonly number[], s: number): number {
  let lo = 0,
    hi = stations.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (stations[mid]! <= s) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * A lateral as the format writes it, to the micrometre (`FORMAT_STEP_METERS`): its whole micrometres over their count
 * a metre, the nearest double to the written decimal.
 */
const written = (lateral: number) => Math.round(lateral / FORMAT_STEP_METERS) / (1 / FORMAT_STEP_METERS);

/** One sample of the clearance on a side: its station, the clearance asked for there and the clearance up to it. */
export interface ClearanceSample {
  readonly s: number;
  readonly bound: number;
  readonly c: number;
}

/**
 * The plan's clearance on side `side`, up to `asked(s)` at each station, sampled as a polyline that keeps within it:
 * at the `base` stations (sorted, the Section's ends among them), at cells no longer than the extent asked for nor
 * turning more than five degrees, and halved while the clearance lies more than `CLEARANCE_TOLERANCE_METERS` below the
 * line between its samples: a cell is taken only once the clearance's least over each part of it (`clearanceFeet`) shows
 * that it does so nowhere. Where `asked` is 0 nothing is asked and the sample's clearance is 0. The samples enter a
 * course's identity, and engines round the plan's own values differently: so those only decide whether a cell is halved,
 * no sample lies at one, and a clearance short of what is asked is written to the micrometre.
 */
export function sampleClearance(
  path: PlanPath,
  side: 1 | -1,
  asked: (s: number) => number,
  base: readonly number[],
  clearance = createPlanClearance(path),
): ClearanceSample[] {
  const sample = (s: number): ClearanceSample => {
    const bound = asked(s);
    const c = bound > 0 ? written(clearance(s, side, bound)) : 0;
    return { s, bound, c: c < written(bound) ? c : bound };
  };
  const samples: ClearanceSample[] = [];
  const feet = clearanceFeet(path, extentOf(base.map(asked))[1]);
  // Whether the clearance lies more than the tolerance below the line of samples `a` and `b` anywhere between them.
  const below = (a: ClearanceSample, b: ClearanceSample): boolean => {
    const top = Math.max(a.c, b.c);
    if (!(top > 0)) return false;
    // The clearance up to the line's higher end, and the least the line allows there.
    const point = (s: number) => ({
      s,
      c: clearance(s, side, top),
      least: a.c + ((b.c - a.c) * (s - a.s)) / (b.s - a.s) - CLEARANCE_TOLERANCE_METERS,
    });
    // The feet from `first` up to `end` are those between the two; the middle one parts them.
    const search = (
      from: ReturnType<typeof point>,
      to: ReturnType<typeof point>,
      first: number,
      end: number,
    ): boolean => {
      const part = (first + end) >>> 1;
      const foot = first < end ? feet[part]! : undefined;
      // Between feet the clearance is nowhere less than at both ends.
      if (foot === undefined && Math.min(from.c, to.c) >= Math.max(from.least, to.least)) return false;
      if (to.s - from.s <= FORMAT_STEP_METERS) return false;
      const middle = point((from.s + to.s) / 2);
      if (middle.c < middle.least) return true;
      const at = foot === undefined ? middle : point(foot);
      return (
        at.c < at.least || search(from, at, first, part) || search(at, to, foot === undefined ? end : part + 1, end)
      );
    };
    return search(point(a.s), point(b.s), firstPast(feet, a.s), firstPast(feet, b.s));
  };
  const refine = (a: ClearanceSample, b: ClearanceSample) => {
    if (b.s - a.s <= FORMAT_STEP_METERS || !below(a, b)) return;
    const m = sample((a.s + b.s) / 2);
    refine(a, m);
    samples.push(m);
    refine(m, b);
  };
  let index = 0;
  for (let i = 0; i + 1 < base.length; i++) {
    const [from, to] = [base[i]!, base[i + 1]!];
    while (path.segments[index]!.sEnd < to) index++;
    const turn = Math.abs(path.segments[index]!.curvature) * (to - from);
    const scale = Math.max(asked(from), asked(to), MAXIMUM_VEHICLE_REACH);
    const count = Math.max(1, Math.ceil(turn / CELL_TURN_RADIANS), Math.ceil((to - from) / scale));
    let a = sample(from);
    if (i === 0) samples.push(a);
    for (let j = 1; j <= count; j++) {
      const b = sample(j === count ? to : from + ((to - from) * j) / count);
      refine(a, b);
      samples.push(b);
      a = b;
    }
  }
  return samples;
}

/**
 * The material table's clips ([Architecture](../../docs/specifications/architecture.md#plan-authority)): on each side,
 * where the plan's clearance falls short of the outer covered edge plus `MAXIMUM_VEHICLE_REACH`, a piece of no material
 * beyond the clip line, declared after the Section's material so that it overrides it. The line is a polyline through
 * the clearance less the reach and `CLEARANCE_TOLERANCE_METERS`, sampled by `sampleClearance` at the segments' and the
 * slabs' ends, each sample's lateral written to the micrometre; so it keeps within the clearance less the reach, and a
 * lane edge that lies where `leastLaneRadius` puts it meets it as written. Each clip begins and ends on the edge it
 * crosses.
 */
export function clearanceClips(path: PlanPath, material: StripMaterial): StripPiece<SurfaceMaterial | null>[] {
  const clips: StripPiece<SurfaceMaterial | null>[] = [];
  const length = path.length;
  // The outer covered edge each side at s (lateral), or null where the slab covers nothing.
  const covered = material.slabs.map((slab) => slab.spans.filter((span) => span.value !== null));
  const outer = (s: number, side: 1 | -1) => {
    const spans = covered[stripSlabAt(material.slabs, s)]!;
    if (!spans.length) return null;
    return side > 0 ? stripEdgeAt(spans.at(-1)!, 'right', s) : stripEdgeAt(spans[0]!, 'left', s);
  };
  const base = [
    ...new Set([
      0,
      length,
      ...path.segments.flatMap((segment) => [segment.sStart, segment.sEnd]),
      ...material.slabs.flatMap((slab) => [slab.start, slab.end]),
    ]),
  ]
    .filter((s) => s >= 0 && s <= length)
    .sort((a, b) => a - b);
  const clearance = createPlanClearance(path);
  for (const side of [1, -1] as const) {
    // The clearance asked for at s: the outer edge's distance plus the reach and the tolerance (0 with no material
    // there); where the plan leaves that much, the clearance returns it unchanged.
    const asked = (s: number) => {
      const edge = outer(s, side);
      return edge === null ? 0 : Math.max(0, side * edge + MAXIMUM_VEHICLE_REACH + CLEARANCE_TOLERANCE_METERS);
    };
    const samples = sampleClearance(path, side, asked, base, clearance);
    // The clip line, lateral on this side, at a sample short of what it asked for; a clip between two such samples, or
    // from where the outer edge crosses the line to such a sample and back.
    const line = (x: ClearanceSample) => side * written(x.c - MAXIMUM_VEHICLE_REACH - CLEARANCE_TOLERANCE_METERS);
    for (let k = 0; k + 1 < samples.length; k++) {
      const [a, b] = [samples[k]!, samples[k + 1]!];
      const [da, db] = [a.bound - a.c, b.bound - b.c];
      if (da <= 0 && db <= 0) continue;
      let [s0, v0, s1, v1] = [a.s, line(a), b.s, line(b)];
      const crossing = a.s + ((b.s - a.s) * da) / (da - db);
      if (da <= 0) [s0, v0] = [crossing, outer(crossing, side)!];
      if (db <= 0) [s1, v1] = [crossing, outer(crossing, side)!];
      if (!(s1 > s0)) continue;
      const edge = Object.freeze({ start: s0, end: s1, from: v0, to: v1, anchored: true as const });
      clips.push(
        side > 0
          ? { start: s0, end: s1, left: edge, right: null, value: null }
          : { start: s0, end: s1, left: null, right: edge, value: null },
      );
    }
  }
  return clips;
}
