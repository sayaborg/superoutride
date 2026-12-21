import type { CompiledSection } from '../course/compiler/course-graph.js';
import type { RouteOccurrence, RouteWindow } from '../course/course-route.js';
import { routeS, routeSectionS } from '../course/course-route.js';
import { transformPlanarPoint } from '../core/planar-transform.js';
import { wrapAngle } from '../core/math.js';
import { createStripGroundSampler, type StripGroundReader } from './strip-ground-sampler.js';
import { createCourseRenderResources } from './course-render-resources.js';
import { courseBoundaryAt } from '../course/course-boundaries.js';
import type { RouteWall } from './course-wall.js';
import type { RouteCeiling } from './course-ceiling.js';
import { createRouteSkies } from './route-sky.js';
import type { CourseSprite } from './course-sprite.js';
import type { CourseWindow } from './background-transition.js';

/**
 * The ground along a Route's occurrences as the game samples it: each occurrence's Section ground on the route ruler,
 * its color pairs mixed by `shareAt`, the share of the change of sky at a route station (`createRouteSkies`).
 */
export function createRouteGroundSampler(occurrences: readonly RouteOccurrence[], shareAt: (s: number) => number) {
  return createStripGroundSampler(
    occurrences.map((occurrence) => ({
      ground: occurrence.section.appearance.color,
      from: occurrence.section.appearance.colorFrom,
      under: occurrence.section.appearance.under,
      start: occurrence.start,
      end: occurrence.end,
      lateralOrigin: occurrence.lateralOrigin,
    })),
    shareAt,
  );
}

/**
 * A course picture's place in its occurrence's world: its point and its road heading turned with the Section, its
 * height raised by the occurrence's height origin, and its lateral and its shadow's place on the route's ruler, its
 * shadow's own raise kept.
 */
function placeInWorld(occurrence: RouteOccurrence, sprite: CourseSprite) {
  const transform = occurrence.worldFromSection;
  return {
    ...transformPlanarPoint(transform, sprite),
    y: sprite.y + occurrence.heightOrigin,
    ...(sprite.l !== undefined && { l: sprite.l - occurrence.lateralOrigin }),
    shadow:
      sprite.shadow &&
      Object.freeze({
        ...sprite.shadow,
        s: routeS(occurrence, sprite.shadow.s),
        l: sprite.shadow.l - occurrence.lateralOrigin,
      }),
    ...(sprite.heading !== undefined && {
      heading: wrapAngle(sprite.heading + Math.atan2(transform.sine, transform.cosine)),
    }),
  };
}

/** Visual content over the same route ruler as the physical readers. Derived lists change with the route. */
export function createCourseRouteVisualReaders(route: RouteWindow) {
  const resources = createCourseRenderResources();
  const sections = new Map<CompiledSection, ReturnType<typeof resources.createSectionReaders>>();
  // The solid body of a Section's movable placement, found by its placement index.
  const movableBody = (section: CompiledSection, index: number) => {
    const body = section.objects.find((object) => object.sprite === index && object.movable);
    if (!body) throw new Error(`Placement ${index} of Section ${section.id} has no movable body`);
    return body;
  };
  const sectionReaders = (section: CompiledSection) => {
    let readers = sections.get(section);
    if (!readers) {
      readers = resources.createSectionReaders(section.appearance, section, section.height);
      sections.set(section, readers);
    }
    return readers;
  };
  const readSkies = createRouteSkies();
  let indexed: RouteWindow['occurrences'] | null = null;
  let snapshot: ReturnType<typeof build>;
  function build() {
    const occurrences = route.occurrences;
    const mapped = occurrences.map((occurrence) => ({ occurrence, native: sectionReaders(occurrence.section) }));
    const skies = readSkies(route);
    const sampler = createRouteGroundSampler(occurrences, skies.shareAt);
    const ground: StripGroundReader = {
      sampleSpan(pixels, offset, count, s, laterals, depth, stats, shade) {
        // Outside the Route there is no ground: the row keeps the Painter image beneath it.
        if (!route.at(s)) return;
        sampler.sampleSpan(pixels, offset, count, s, laterals, depth, stats, shade);
      },
    };
    Object.freeze(ground);
    // Each placement's place among the Route's pictures (`lyingOrder`): its occurrence's, then its own in its Section.
    let placed = 0;
    const placements = mapped.flatMap(({ occurrence, native }) => {
      const first = placed;
      placed += native.sprites.length;
      return native.sprites
        .map((entry, index) => ({ ...entry, index, placement: first + index }))
        .filter(({ sprite }) => route.at(routeS(occurrence, sprite.sRender)) === occurrence)
        .map(({ sprite, pieces, index, placement }) => {
          const place = {
            ...placeInWorld(occurrence, sprite),
            sRender: routeS(occurrence, sprite.sRender),
            placement,
          };
          const positioned: CourseSprite = Object.freeze({ ...sprite, ...place });
          return { occurrence, sprite: positioned, movable: pieces !== null, index };
        });
    });
    // The windows of the environments on the Route, each picture at its knot in its occurrence.
    const windows: CourseWindow[] = skies.environments.flatMap((environment) => {
      const { occurrence } = environment;
      const picture = sectionReaders(occurrence.section).windows[environment.index];
      if (!picture || route.at(environment.start) !== occurrence) return [];
      const place = {
        ...placeInWorld(occurrence, picture),
        sRender: routeS(occurrence, picture.sRender),
      };
      return [
        Object.freeze({
          picture: Object.freeze({ ...picture, ...place, shadow: null }),
          beyond: environment.background,
          before: environment.before,
        }),
      ];
    });
    // Each occurrence's visible walls on the route ruler; the lateral reads the Boundary in its Section and the color
    // sampler reads the wall's Strips from its route start.
    const walls: RouteWall[] = occurrences.flatMap((occurrence) =>
      occurrence.section.appearance.walls.map((picture) => {
        const start = routeS(occurrence, picture.start),
          end = routeS(occurrence, picture.end);
        return Object.freeze({
          start,
          end,
          holds: (s: number) => start <= s && s < end,
          lateralAt: (s: number) =>
            courseBoundaryAt(picture.boundary, routeSectionS(occurrence, s)) - occurrence.lateralOrigin,
          bottom: picture.bottom,
          top: picture.top,
          color: createStripGroundSampler([{ ground: picture.color, start, end, lateralOrigin: 0 }]),
        });
      }),
    );
    // Each occurrence's ceilings on the route ruler, their footprints read as the Section's ground is.
    const ceilings: RouteCeiling[] = occurrences.flatMap((occurrence) =>
      occurrence.section.appearance.ceilings.map((ceiling) => {
        const start = routeS(occurrence, ceiling.start),
          end = routeS(occurrence, ceiling.end);
        return Object.freeze({
          start,
          end,
          holds: (s: number) => start <= s && s < end,
          height: ceiling.height,
          color: createStripGroundSampler([
            {
              ground: ceiling.color,
              start: occurrence.start,
              end: occurrence.end,
              lateralOrigin: occurrence.lateralOrigin,
            },
          ]),
        });
      }),
    );
    return Object.freeze({
      ground,
      walls: Object.freeze(walls),
      ceilings: Object.freeze(ceilings),
      windows: Object.freeze(windows),
      worldSprites: Object.freeze(placements.filter((p) => !p.movable).map((p) => p.sprite)),
      // Movable placements stand until the race knocks them; the scene shows each by its Section and placement index.
      movableSprites: Object.freeze(
        placements
          .filter((p) => p.movable)
          .map((p) => ({ section: p.occurrence.section, index: p.index, sprite: p.sprite })),
      ),
      /** A movable placement's pieces' pictures, flying and landed, each by its plate steps, by its Section and placement index. */
      piecePictures(section: CompiledSection, index: number) {
        return sectionReaders(section).sprites[index]!.pieces!;
      },
      /** The body of the movable placement at `index` of a Section. */
      movableBody,
      /** The sky along the Route ([`createRouteSkies`](./route-sky.ts)): its yaw, the sky and the environment at a station. */
      skyYawAt: skies.skyYawAt,
      skyAt: skies.skyAt,
      environmentAt: skies.environmentAt,
    });
  }
  return Object.freeze({
    read() {
      if (indexed !== route.occurrences) {
        snapshot = build();
        indexed = route.occurrences;
      }
      return snapshot;
    },
  });
}
