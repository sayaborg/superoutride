import { wrapAngle, type Vec2 } from '../core/math.js';
import type { Writable } from '../core/writable.js';
import {
  PLAN_PROJECTION_WINDOW_METERS,
  type PlanCoordinateMetrics,
  type PlanCoordinateProjection,
  type PlanCoordinateSample,
  type PlanLateralBounds,
  type PlanProjectionWorkspace,
} from './geometry/plan-coordinate.js';
import type { CompiledSection } from './compiler/course-graph.js';
import { routePosition, sectionPosition, type RouteOccurrence, type CourseRoute } from './course-route.js';
import { createTreadReader, type TreadReader } from './course-treads.js';
import type { Footing, SurfaceMapReader } from './vehicle-world.js';

/** An inverted closed interval represents the empty coordinate domain. */
const EMPTY_ROUTE_DOMAIN = Object.freeze({ left: Infinity, right: -Infinity });

/** Route readers share Section lookup and conversion; their derived indexes change only with the route. */
export function createCourseRouteReaders(route: CourseRoute) {
  const native = { x: 0, z: 0, s: 0, l: 0, heading: 0 };
  const bounds = { left: 0, right: 0 };
  // The place each reader converts, read before the next conversion.
  const at = { s: 0, l: 0 };
  const endpoint = { x: 0, z: 0, s: 0, l: 0, heading: 0 };
  function extend(out: PlanCoordinateSample, s: number, l: number, end: number) {
    const tx = Math.sin(out.heading),
      tz = Math.cos(out.heading);
    out.x += (s - end) * tx + l * tz;
    out.z += (s - end) * tz - l * tx;
    out.s = s;
    out.l = l;
  }
  let indexed: readonly RouteOccurrence[] = [];
  let candidates: readonly {
    readonly occurrence: RouteOccurrence;
    readonly start: number;
    readonly end: number;
    readonly native: ReturnType<CompiledSection['coordinates']['projectionCandidates']>[number];
  }[] = [];
  let treads: TreadReader = createTreadReader([]);
  let heightKnots: readonly { readonly s: number; readonly y: number; readonly curveLength: number }[] = [];
  const sync = () => {
    if (indexed === route.occurrences) return;
    indexed = route.occurrences;
    candidates = indexed.flatMap((occurrence) =>
      occurrence.section.coordinates
        .projectionCandidates(0, occurrence.section.coordinates.domain.end)
        .map((candidate) => ({
          occurrence,
          start: routePosition(occurrence, candidate.start, 0).s,
          end: routePosition(occurrence, candidate.end, 0).s,
          native: candidate,
        })),
    );
    treads = createTreadReader(indexed);
    const profileKnots = indexed.flatMap((occurrence) =>
      occurrence.section.height.knots.map((knot) =>
        Object.freeze({ ...knot, s: routePosition(occurrence, knot.s, 0).s, y: knot.y + occurrence.heightOrigin }),
      ),
    );
    heightKnots = profileKnots.filter((knot, i) => i + 1 === profileKnots.length || knot.s !== profileKnots[i + 1]!.s);
  };
  const lookup = (s: number) => route.at(s);
  const heading = (occurrence: RouteOccurrence, sectionHeading: number) =>
    wrapAngle(sectionHeading + occurrence.rotation);
  const domain = Object.freeze({
    lateralAt,
  });
  const coordinates = Object.freeze({
    domain,
    forwardEnd(start: number, end: number, yaw: number) {
      const first = lookup(start);
      if (!first) return start;
      const way = end < start ? -1 : 1;
      const occurrences = route.occurrences;
      for (let i = occurrences.indexOf(first); i >= 0 && i < occurrences.length; i += way) {
        const occurrence = occurrences[i]!;
        const from = sectionPosition(occurrence, Math.max(occurrence.start, Math.min(occurrence.end, start)), 0, at).s,
          b = Math.max(occurrence.start, Math.min(occurrence.end, end)),
          to = sectionPosition(occurrence, b, 0, at).s;
        // An occurrence of no length ahead leaves its end to the next one.
        if (from !== to) {
          const native = occurrence.section.coordinates.forwardEnd(from, to, yaw - occurrence.rotation);
          if (native !== to) return routePosition(occurrence, native, 0).s;
        }
        if (b === end) break;
      }
      return end;
    },
    toWorld(s: number, l: number, out: PlanCoordinateSample): PlanCoordinateSample {
      const occurrence = lookup(s);
      if (!occurrence) {
        const end = s < route.start ? route.start : route.end;
        coordinates.toWorld(end, 0, out);
        extend(out, s, l, end);
        return out;
      }
      sectionPosition(occurrence, s, l, at);
      occurrence.section.coordinates.toWorld(at.s, at.l, native);
      const t = occurrence.worldFromSection;
      out.x = t.cosine * native.x + t.sine * native.z + t.translation.x;
      out.z = -t.sine * native.x + t.cosine * native.z + t.translation.z;
      out.s = s;
      out.l = l;
      out.heading = heading(occurrence, native.heading);
      return out;
    },
    metricsAt(s: number, l: number, out: Writable<PlanCoordinateMetrics>): PlanCoordinateMetrics {
      const occurrence = lookup(s);
      if (occurrence) {
        sectionPosition(occurrence, s, l, at);
        return occurrence.section.coordinates.metricsAt(at.s, at.l, out);
      }
      out.curvature = 0;
      out.offsetMetric = 1;
      return out;
    },
    locateLocal(
      world: Vec2,
      previousS: number,
      out: PlanCoordinateProjection,
      workspace: PlanProjectionWorkspace,
    ): PlanCoordinateProjection {
      sync();
      const from = previousS - PLAN_PROJECTION_WINDOW_METERS;
      const to = previousS + PLAN_PROJECTION_WINDOW_METERS;
      // Candidates are ordered by route chainage; binary search skips every earlier segment.
      let lo = 0,
        hi = candidates.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (candidates[mid]!.end <= from) lo = mid + 1;
        else hi = mid;
      }
      let bestDistance = Infinity,
        bestChange = Infinity,
        bestInside = false,
        bestOwner = false,
        found = false;
      for (let i = lo; i < candidates.length; i += 1) {
        const candidate = candidates[i]!;
        if (candidate.start >= to) break;
        const a = Math.max(from, candidate.start),
          b = Math.min(to, candidate.end);
        if (!(b > a)) continue;
        const occurrence = candidate.occurrence,
          t = occurrence.sectionFromWorld;
        workspace.local.x = t.cosine * world.x + t.sine * world.z + t.translation.x;
        workspace.local.z = -t.sine * world.x + t.cosine * world.z + t.translation.z;
        candidate.native.project(
          workspace.local,
          Math.max(candidate.native.start, sectionPosition(occurrence, a, 0, at).s),
          Math.min(candidate.native.end, sectionPosition(occurrence, b, 0, at).s),
          workspace.candidate,
        );
        const projected = workspace.candidate;
        occurrence.section.coordinates.domain.lateralAt(projected.s, workspace.bounds);
        const inside =
          projected.isFoot && projected.l >= workspace.bounds.left && projected.l <= workspace.bounds.right;
        const { s, l } = routePosition(occurrence, projected.s, projected.l, at),
          owner = lookup(s) === occurrence;
        if (
          found &&
          ((bestInside && !inside) ||
            (bestInside === inside &&
              (inside
                ? (bestOwner && !owner) || (bestOwner === owner && projected.distanceSquared >= bestDistance)
                : Math.abs(s - previousS) >= bestChange)))
        )
          continue;
        out.s = s;
        out.l = l;
        out.inDomain = inside;
        bestDistance = projected.distanceSquared;
        bestChange = Math.abs(s - previousS);
        bestInside = inside;
        bestOwner = owner;
        found = true;
      }
      // The two tangent rays complete the chainage ruler beyond the retained occurrences.
      for (let side = 0; side < 2; side += 1) {
        const end = side === 0 ? route.start : route.end;
        const a = side === 0 ? from : Math.max(from, end);
        const b = side === 0 ? Math.min(to, end) : to;
        if (b <= a) continue;
        coordinates.toWorld(end, 0, endpoint);
        const tx = Math.sin(endpoint.heading),
          tz = Math.cos(endpoint.heading);
        const dx = world.x - endpoint.x,
          dz = world.z - endpoint.z;
        const foot = end + dx * tx + dz * tz;
        const s = Math.max(a, Math.min(b, foot));
        const change = Math.abs(s - previousS);
        if (found && (bestInside || change >= bestChange)) continue;
        out.s = s;
        out.l = dx * tz - dz * tx;
        out.inDomain = false;
        bestChange = change;
        found = true;
      }
      return out;
    },
  });
  function lateralAt(s: number, out: Writable<PlanLateralBounds>): PlanLateralBounds {
    const occurrence = lookup(s);
    if (!occurrence) {
      out.left = EMPTY_ROUTE_DOMAIN.left;
      out.right = EMPTY_ROUTE_DOMAIN.right;
      return out;
    }
    occurrence.section.coordinates.domain.lateralAt(sectionPosition(occurrence, s, 0, at).s, bounds);
    out.left = bounds.left - occurrence.lateralOrigin;
    out.right = bounds.right - occurrence.lateralOrigin;
    return out;
  }
  const endpointHeight = (s: number) => {
    const occurrence = s < route.start ? route.occurrences[0]! : route.occurrences.at(-1)!;
    return (
      occurrence.section.height.sample(
        sectionPosition(occurrence, s < route.start ? route.start : route.end, 0, at).s,
      ) + occurrence.heightOrigin
    );
  };
  const height = Object.freeze({
    get knots() {
      sync();
      return heightKnots;
    },
    sample(s: number) {
      const occurrence = lookup(s);
      return occurrence
        ? occurrence.section.height.sample(sectionPosition(occurrence, s, 0, at).s) + occurrence.heightOrigin
        : endpointHeight(s);
    },
    sampleDifferential(s: number, out = { y: 0, dYdS: 0 }) {
      const occurrence = lookup(s);
      if (occurrence) {
        occurrence.section.height.sampleDifferential(sectionPosition(occurrence, s, 0, at).s, out);
        out.y += occurrence.heightOrigin;
        return out;
      }
      out.y = endpointHeight(s);
      out.dYdS = 0;
      return out;
    },
  });
  // The route has no material, and nothing lies on it, outside its coordinate domain.
  const footing: Writable<Footing> = { material: null, tread: null };
  const surfaces: SurfaceMapReader = Object.freeze({
    read(s: number, l: number, out: Writable<Footing>) {
      out.material = out.tread = null;
      const occurrence = lookup(s);
      if (!occurrence) return;
      sectionPosition(occurrence, s, l, at);
      occurrence.section.coordinates.domain.lateralAt(at.s, bounds);
      if (at.l < bounds.left || at.l > bounds.right) return;
      sync();
      out.tread = treads.at(s, l);
      out.material = out.tread
        ? out.tread.tread.material
        : occurrence.section.ground.sampleInChart(at.s, l, occurrence.lateralOrigin);
    },
    sample(s: number, l: number) {
      surfaces.read(s, l, footing);
      return footing.material;
    },
  });
  return Object.freeze({
    extent: route,
    coordinates,
    height,
    surfaces,
    sync,
  });
}
