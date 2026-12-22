import { clamp, normalFromHeading, tangentFromHeading, wrapAngle, type Vec2 } from '../../core/math.js';
import type { Writable } from '../../core/writable.js';
/**
 * One stretch of a plan: its length and its curvature, metres and 1/metres, turning right where positive. A straight's
 * curvature is 0; no reader of a stretch asks which it is. Derived geometry only; never part of the saved course schema.
 */
export interface PlanStretch {
  readonly length: number;
  readonly curvature: number;
}

const TAU = Math.PI * 2;
// Metres: plan evaluation/endpoint arithmetic budget, about 1,370 ulps at a Section's 43,000 m native extent.
// Shared with conservative plan-domain separation; does not widen point ownership.
// Metres: 1 nm radial ambiguity budget (about 137 ulps at 43,000 m); at the arc's centre a point has no
// direction, so projection chooses the interval midpoint.
const ARC_CENTER_TOLERANCE_METERS = 1e-9;

export interface CompiledPlanSegment {
  readonly index: number;
  readonly sStart: number;
  readonly sEnd: number;
  readonly start: Readonly<{ x: number; z: number; heading: number }>;
  readonly curvature: number;
}

export interface PlanPath {
  readonly segments: readonly CompiledPlanSegment[];
  readonly length: number;
}

export interface PlanPathSample extends Writable<Vec2> {
  s: number;
  heading: number;
  segmentIndex: number;
}

export interface PlanPathProjection {
  s: number;
  l: number;
  segmentIndex: number;
  distanceSquared: number;
  /** The perpendicular foot lies within the requested interval before endpoint clamping. */
  isFoot: boolean;
}

/**
 * The plan path of `stretches` laid from `start`: each segment's chainage, start pose and curvature. A trusted
 * transform that checks nothing itself. Its caller owns admission: course plans are admitted once by the course
 * compiler (`compileCourseGeometry`), which checks the elements before this call (each arc less than once round) and
 * the result after it (every segment of positive representable length and finite curvature, the ruler within the
 * document limit). Other callers pass constant stretches.
 */
export function compilePlanPath(
  start: Readonly<{ x: number; z: number; heading: number }>,
  stretches: readonly PlanStretch[],
): PlanPath {
  let s = 0;
  const end = { x: start.x, z: start.z, s, heading: wrapAngle(start.heading), segmentIndex: 0 };
  const segments = stretches.map(({ length, curvature }, index): CompiledPlanSegment => {
    const sStart = s;
    s += length;
    const segment = Object.freeze({
      index,
      sStart,
      sEnd: s,
      start: Object.freeze({ x: end.x, z: end.z, heading: end.heading }),
      curvature,
    });
    samplePlanSegment(segment, s, end);
    return segment;
  });
  return Object.freeze({ segments: Object.freeze(segments), length: s });
}

function normalizePlanChainage(path: PlanPath, s: number): number {
  if (s <= 0) return 0;
  if (s >= path.length) return path.length;
  return s;
}

export function planSegmentIndexAt(path: PlanPath, s: number): number {
  const sLocal = normalizePlanChainage(path, s);
  let low = 0;
  let high = path.segments.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const segment = path.segments[mid]!;
    if (sLocal < segment.sStart) high = mid - 1;
    else if (sLocal >= segment.sEnd && mid < path.segments.length - 1) low = mid + 1;
    else return mid;
  }
  return path.segments.length - 1;
}

/**
 * The pose at `s` on `segment`, from its start alone: the chord to it, `ds · sinc(φ/2)` for the turn `φ = k · ds`, lies at
 * the heading `φ/2` past the start's. A straight is its `k` = 0, and no term holds the radius, so one of any finite size
 * keeps its points to the start's own precision.
 */
function samplePlanSegment(segment: CompiledPlanSegment, s: number, out: Writable<PlanPathSample>): PlanPathSample {
  const { start, curvature } = segment;
  const clamped = clamp(s, segment.sStart, segment.sEnd);
  const ds = clamped - segment.sStart;
  const half = (curvature * ds) / 2;
  const chord = half === 0 ? ds : (ds * Math.sin(half)) / half;
  const toward = tangentFromHeading(start.heading + half);
  out.x = start.x + toward.x * chord;
  out.z = start.z + toward.z * chord;
  out.s = clamped;
  out.heading = wrapAngle(start.heading + curvature * ds);
  out.segmentIndex = segment.index;
  return out;
}

export function samplePlanPath(path: PlanPath, s: number, out: Writable<PlanPathSample>): PlanPathSample {
  const checked = normalizePlanChainage(path, s);
  return samplePlanSegment(path.segments[planSegmentIndexAt(path, checked)]!, checked, out);
}

/**
 * How far along `segment`'s line or circle from its start the foot of a point lies, the point in the start's frame:
 * `along` its tangent and `right` along its normal. On a circle, whose every foot comes again once round, the one nearer
 * the segment.
 */
export function planSegmentFoot(segment: CompiledPlanSegment, along: number, right: number): number {
  const k = segment.curvature;
  if (k === 0) return along;
  const length = segment.sEnd - segment.sStart;
  const round = TAU / Math.abs(k);
  // The turn from the start to the point about the centre, k·ds, within half a circle.
  const foot = Math.atan2(k * along, 1 - k * right) / k;
  const [ahead, behind] = foot < 0 ? [foot + round, foot] : [foot, foot - round];
  return -behind < ahead - length ? behind : ahead;
}

export function projectPlanSegmentInterval(
  segment: CompiledPlanSegment,
  world: Vec2,
  start: number,
  end: number,
  out: Writable<PlanPathProjection>,
  sample: Writable<PlanPathSample>,
): PlanPathProjection {
  // The point in the start's frame, along its tangent and its normal.
  const { start: from, curvature } = segment;
  const tangent = tangentFromHeading(from.heading);
  const right = normalFromHeading(from.heading);
  const [px, pz] = [world.x - from.x, world.z - from.z];
  const u = px * tangent.x + pz * tangent.z;
  const v = px * right.x + pz * right.z;
  const atCentre = Math.hypot(curvature * u, 1 - curvature * v) < ARC_CENTER_TOLERANCE_METERS * Math.abs(curvature);
  const rawS = atCentre ? (start + end) / 2 : segment.sStart + planSegmentFoot(segment, u, v);

  const s = clamp(rawS, start, end);
  samplePlanSegment(segment, s, sample);
  const dx = world.x - sample.x;
  const dz = world.z - sample.z;
  const normal = normalFromHeading(sample.heading);
  out.s = sample.s;
  out.l = dx * normal.x + dz * normal.z;
  out.segmentIndex = segment.index;
  out.distanceSquared = dx * dx + dz * dz;
  out.isFoot = rawS >= start && rawS <= end;
  return out;
}
