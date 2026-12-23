import type { Writable } from '../../core/writable.js';
import type { Vec2 } from '../../core/math.js';
import { normalFromHeading, wrapAngle } from '../../core/math.js';
import {
  planSegmentIndexAt,
  projectPlanSegmentInterval,
  samplePlanPath,
  type CompiledPlanSegment,
  type PlanPath,
} from './plan-path.js';
import {
  PLAN_PROJECTION_WINDOW_METERS,
  type SectionPlanCoordinateReader,
  type PlanCoordinateSample,
  type PlanCoordinateProjection,
  type PlanCoordinateMetrics,
  type PlanProjectionWorkspace,
  type PlanProjectionCandidate,
  type PlanProjectionCandidateSample,
  type PlanLateralBounds,
} from './plan-coordinate.js';

interface NativePlanDomain {
  readonly start: number;
  readonly end: number;
  lateralAt(s: number, out: Writable<PlanLateralBounds>): PlanLateralBounds;
}

/** A Section reader over its authored straight/circular plan authority. */
export function createPlanCoordinateReader(
  segments: readonly CompiledPlanSegment[],
  length: number,
  lateralAt: NativePlanDomain['lateralAt'],
): SectionPlanCoordinateReader {
  const plan: PlanPath = Object.freeze({ segments, length });
  const sample = { x: 0, z: 0, s: 0, heading: 0, segmentIndex: -1 };
  const projectionSample = { x: 0, z: 0, s: 0, heading: 0, segmentIndex: -1 };
  const projected = { s: 0, l: 0, segmentIndex: -1, distanceSquared: 0, isFoot: false };
  const bounds = { left: 0, right: 0 };
  const reader: SectionPlanCoordinateReader = Object.freeze({
    forwardEnd(start: number, end: number, yaw: number) {
      // Walked against the ruler, the road heads half round and its curvature turns the other way.
      const way = end < start ? -1 : 1;
      for (let i = planSegmentIndexAt(plan, start); i >= 0 && i < segments.length; i += way) {
        const segment = segments[i]!;
        const a = Math.max(segment.sStart, Math.min(segment.sEnd, start)),
          b = Math.max(segment.sStart, Math.min(segment.sEnd, end));
        const heading = segment.start.heading + segment.curvature * (a - segment.sStart);
        const relative = wrapAngle(heading + (way < 0 ? Math.PI : 0) - yaw);
        if (Math.abs(relative) >= Math.PI / 2) return a;
        const turning = way * segment.curvature;
        if (turning !== 0) {
          const station = a + (way * ((Math.sign(turning) * Math.PI) / 2 - relative)) / turning;
          if (way * (b - station) >= 0) return station;
        }
        if (b === end) break;
      }
      return end;
    },
    projectionCandidates(start: number, end: number) {
      const candidates: PlanProjectionCandidate[] = [];
      for (let i = planSegmentIndexAt(plan, start); i < segments.length; i += 1) {
        const segment = segments[i]!;
        if (segment.sStart >= end) break;
        const a = Math.max(start, segment.sStart),
          b = Math.min(end, segment.sEnd);
        if (!(b > a)) continue;
        candidates.push(
          Object.freeze({
            start: a,
            end: b,
            project(world: Vec2, from: number, to: number, out: PlanProjectionCandidateSample) {
              projectPlanSegmentInterval(segment, world, from, to, projected, projectionSample);
              out.s = projected.s;
              out.l = projected.l;
              out.isFoot = projected.isFoot;
              out.distanceSquared = projected.distanceSquared;
            },
          }),
        );
      }
      return Object.freeze(candidates);
    },
    domain: Object.freeze({
      start: 0,
      end: length,
      lateralAt(s: number, out: Writable<PlanLateralBounds>) {
        return lateralAt(s, out);
      },
    }),
    toWorld(s: number, l: number, out: PlanCoordinateSample) {
      samplePlanPath(plan, s, sample);
      const normal = normalFromHeading(sample.heading);
      out.x = sample.x + normal.x * l;
      out.z = sample.z + normal.z * l;
      out.s = sample.s;
      out.heading = sample.heading;
      out.l = l;
      return out;
    },
    metricsAt(s: number, l: number, out: Writable<PlanCoordinateMetrics>) {
      const segment = segments[planSegmentIndexAt(plan, s)]!;
      out.curvature = segment.curvature;
      out.offsetMetric = 1 - segment.curvature * l;
      return out;
    },
    locateLocal(world: Vec2, previousS: number, out: PlanCoordinateProjection, workspace: PlanProjectionWorkspace) {
      const from = Math.max(0, previousS - PLAN_PROJECTION_WINDOW_METERS);
      const to = Math.min(length, previousS + PLAN_PROJECTION_WINDOW_METERS);
      if (!(to > from)) {
        // The window lies wholly beyond an end: that end, read along its tangent.
        out.s = samplePlanPath(plan, from, sample).s;
        out.l = (world.x - sample.x) * Math.cos(sample.heading) - (world.z - sample.z) * Math.sin(sample.heading);
        out.inDomain = false;
        return out;
      }
      const candidate = workspace.candidate;
      let bestDistance = Infinity,
        bestChange = Infinity,
        bestInDomain = false,
        found = false;
      for (let i = planSegmentIndexAt(plan, from); i < segments.length; i += 1) {
        const segment = segments[i]!;
        if (segment.sStart >= to) break;
        const a = Math.max(from, segment.sStart),
          b = Math.min(to, segment.sEnd);
        if (!(b > a)) continue;
        projectPlanSegmentInterval(segment, world, a, b, projected, projectionSample);
        reader.domain.lateralAt(projected.s, bounds);
        const inDomain = projected.isFoot && projected.l >= bounds.left && projected.l <= bounds.right;
        if (
          found &&
          ((bestInDomain && !inDomain) ||
            (bestInDomain === inDomain &&
              (inDomain ? projected.distanceSquared >= bestDistance : Math.abs(projected.s - previousS) >= bestChange)))
        )
          continue;
        candidate.s = projected.s;
        candidate.l = projected.l;
        candidate.isFoot = projected.isFoot;
        candidate.distanceSquared = projected.distanceSquared;
        out.s = candidate.s;
        out.l = candidate.l;
        out.inDomain = inDomain;
        bestDistance = candidate.distanceSquared;
        bestChange = Math.abs(candidate.s - previousS);
        bestInDomain = inDomain;
        found = true;
      }
      return out;
    },
  });
  return reader;
}
