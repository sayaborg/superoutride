import type { CompiledSection } from '../course/compiler/course-graph.js';
import type { RouteOccurrence, CourseRoute } from '../course/course-route.js';
import { routePosition, standsOn } from '../course/course-route.js';
import { transformPlanarPoint } from '../core/planar-transform.js';
import { wrapAngle } from '../core/math.js';
import { createStripGroundSampler, type StripGroundReader } from './strip-ground-sampler.js';
import { createCourseRenderResources } from './course-render-resources.js';
import { createRoadSky } from './route-sky.js';
import type { SpriteAsset } from '../image/sprite.js';
import type { CourseSprite } from './course-sprite.js';
import type { CourseWindow } from './background-transition.js';

/**
 * The ground along a Route's occurrences as the game samples it: each occurrence's Section ground on the route ruler,
 * its color pairs mixed by `shareAt`, the share of the change of sky at a route station (`createRoadSky`).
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
    ...(sprite.l !== undefined && { l: routePosition(occurrence, sprite.sRender, sprite.l).l }),
    shadow:
      sprite.shadow &&
      Object.freeze({
        ...sprite.shadow,
        ...routePosition(occurrence, sprite.shadow.s, sprite.shadow.l),
      }),
    ...(sprite.heading !== undefined && {
      heading: wrapAngle(sprite.heading + Math.atan2(transform.sine, transform.cosine)),
    }),
  };
}

/** Visual content over the same route ruler as the physical readers. Derived lists change with the route. */
export function createCourseRouteVisualReaders(route: CourseRoute) {
  const resources = createCourseRenderResources();
  const sky = createRoadSky(route.lap);
  const sections = new Map<CompiledSection, ReturnType<typeof resources.createSectionReaders>>();
  const sectionReaders = (section: CompiledSection) => {
    let readers = sections.get(section);
    if (!readers) {
      // The same on every lap, as the sky is.
      const start = route.lap.startOf(route.lap.sections.indexOf(section));
      readers = resources.createSectionReaders(section.appearance, section, section.height, (s) =>
        sky.shareAt(start + s),
      );
      sections.set(section, readers);
    }
    return readers;
  };
  let indexed: CourseRoute['occurrences'] | null = null;
  let snapshot: ReturnType<typeof build>;
  function build() {
    const occurrences = route.occurrences;
    const mapped = occurrences.map((occurrence) => ({ occurrence, native: sectionReaders(occurrence.section) }));
    const sampler = createRouteGroundSampler(occurrences, sky.shareAt);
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
      return native.sprites.flatMap(({ sprite, cycle, pieces, goal }, index) => {
        if (!standsOn(occurrence, goal)) return [];
        const place = {
          ...placeInWorld(occurrence, sprite),
          sRender: routePosition(occurrence, sprite.sRender, 0).s,
          placement: first + index,
        };
        const positioned: CourseSprite = Object.freeze({ ...sprite, ...place });
        // What it shows in turn, each with one sprite a picture; one alone where it keeps its own.
        const shown = Object.freeze({
          seconds: cycle?.seconds ?? 1,
          turn: Object.freeze(
            cycle ? cycle.pictures.map((asset: SpriteAsset) => Object.freeze({ ...positioned, asset })) : [positioned],
          ),
        });
        return [{ occurrence, shown, movable: pieces !== null, index }];
      });
    });
    // The windows of the environments on the Route, each picture at its knot in its occurrence.
    const windows: CourseWindow[] = mapped.flatMap(({ occurrence, native }) =>
      sky.environmentsOf(occurrence.section).flatMap(({ background, before }, index) => {
        const picture = native.windows[index];
        if (!picture) return [];
        const place = {
          ...placeInWorld(occurrence, picture),
          sRender: routePosition(occurrence, picture.sRender, 0).s,
        };
        return [
          Object.freeze({
            picture: Object.freeze({ ...picture, ...place, shadow: null }),
            beyond: background,
            before,
          }),
        ];
      }),
    );
    return Object.freeze({
      ground,
      windows: Object.freeze(windows),
      worldSprites: Object.freeze(
        placements.filter((p) => !p.movable && p.shown.turn.length === 1).map((p) => p.shown.turn[0]!),
      ),
      // The placements for good showing several pictures in turn, in their order.
      cycles: Object.freeze(placements.filter((p) => !p.movable && p.shown.turn.length > 1).map((p) => p.shown)),
      // Movable placements stand until the race knocks them; the scene shows each by its occurrence and placement index.
      movableSprites: Object.freeze(
        placements.filter((p) => p.movable).map(({ occurrence, index, shown }) => ({ occurrence, index, shown })),
      ),
      /**
       * What a movable placement shows, by its Section and placement index: its pieces' pictures, flying and landed, each
       * by its plate steps, none where it flies whole; and its own, those it shows in turn where it does.
       */
      flownPictures(section: CompiledSection, index: number) {
        const { pieces, cycle, sprite } = sectionReaders(section).sprites[index]!;
        return { pieces: pieces!, whole: { seconds: cycle?.seconds ?? 1, turn: cycle?.pictures ?? [sprite.asset] } };
      },
      /** The sky along the road ([`createRoadSky`](./route-sky.ts)): its yaw, the sky and the light at a station. */
      skyYawAt: sky.skyYawAt,
      skyAt: sky.skyAt,
      lightAt: sky.lightAt,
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
