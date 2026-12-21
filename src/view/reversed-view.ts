import { wrapAngle } from '../core/math.js';
import { createPlanCoordinateSample, type PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import type { ProfileKnot, ProfileReader } from '../course/geometry/profile.js';
import { halveRgb555 } from '../image/rgb555.js';
import { mirroredExtend, mirroredFrame, type SpriteAsset, type SpriteFrame } from '../image/sprite.js';
import { castBoardShadow, turnBoardShadow } from '../image/board-shadow.js';
import type { CourseWindow, RouteSky } from './background-transition.js';
import type { CourseSprite } from './course-sprite.js';
import type { RouteWall } from './course-wall.js';
import type { RouteCeiling } from './course-ceiling.js';
import type { StripGroundReader } from './strip-ground-sampler.js';

/** The road as a camera stands on it: its plan and its height along one ruler. */
export interface RoadReaders {
  readonly coordinates: Pick<PlanCoordinateReader, 'toWorld' | 'forwardEnd'>;
  readonly height: Pick<ProfileReader, 'knots' | 'sample' | 'sampleDifferential'>;
}

/** Everything the renderer reads of a course along one ruler, and how a route station and a picture stand on it. */
export interface CourseView extends RoadReaders {
  readonly extent: { readonly start: number; readonly end: number };
  readonly ground: StripGroundReader;
  readonly walls: readonly RouteWall[];
  readonly ceilings: readonly RouteCeiling[];
  /** The windows along the ruler, in order. */
  readonly windows: readonly CourseWindow[];
  skyAt(s: number): RouteSky;
  skyYawAt(s: number, yaw: number): number;
  /** A route station on this ruler. */
  station(s: number): number;
  /** A picture on this ruler; an `oriented` one has a picture of its own for every direction it is seen from. */
  picture(sprite: CourseSprite, oriented: boolean): CourseSprite;
}

/** The step, metres, at which the reversed plan looks for its first station turned from a yaw; bisection refines it. */
const FACING_STEP_METERS = 1;
const FACING_BISECTIONS = 20;

const roads = new WeakMap<RoadReaders, RoadReaders>();

/**
 * A route station on the ruler `camera` reads the road by: on a camera looking back, the reversed ruler's
 * (`reverseRoad`), else its own. A depth along the road is a station on that ruler less the camera's.
 */
export function cameraRulerStation(camera: { readonly reversed?: true }, s: number): number {
  return camera.reversed ? -s : s;
}

/**
 * The same road read the other way (K, 2026-11-14): station s reversed, lateral l mirrored and the heading turned half
 * round, so that a forward camera on it is a camera looking back along the road. World points are the road's own.
 */
export function reverseRoad(road: RoadReaders): RoadReaders {
  let reversed = roads.get(road);
  if (reversed) return reversed;
  const point = createPlanCoordinateSample();
  let knotSource: readonly ProfileKnot[] | null = null,
    knots: readonly ProfileKnot[] = [];
  const faces = (s: number, yaw: number) =>
    Math.abs(wrapAngle(road.coordinates.toWorld(-s, 0, point).heading + Math.PI - yaw)) < Math.PI / 2;
  reversed = Object.freeze({
    coordinates: Object.freeze({
      toWorld(s, l, out) {
        road.coordinates.toWorld(-s, -l, out);
        out.s = s;
        out.l = l;
        out.heading = wrapAngle(out.heading + Math.PI);
        return out;
      },
      // The plan's own scan runs forward alone: here the turned heading is stepped, and the step that turns it bisected.
      forwardEnd(start, end, yaw) {
        if (!faces(start, yaw)) return start;
        for (let a = start; a < end;) {
          let b = Math.min(end, a + FACING_STEP_METERS);
          if (faces(b, yaw)) {
            a = b;
            continue;
          }
          for (let i = 0; i < FACING_BISECTIONS; i++) {
            const middle = (a + b) / 2;
            if (faces(middle, yaw)) a = middle;
            else b = middle;
          }
          return b;
        }
        return end;
      },
    } satisfies RoadReaders['coordinates']),
    height: Object.freeze({
      get knots() {
        if (road.height.knots !== knotSource) {
          knotSource = road.height.knots;
          knots = Object.freeze(knotSource.map((knot) => Object.freeze({ ...knot, s: -knot.s })).reverse());
        }
        return knots;
      },
      sample: (s: number) => road.height.sample(-s),
      sampleDifferential(s: number, out = { y: 0, dYdS: 0 }) {
        road.height.sampleDifferential(-s, out);
        out.dYdS = -out.dYdS;
        return out;
      },
    }),
  });
  roads.set(road, reversed);
  return reversed;
}

const mirrors = new WeakMap<SpriteAsset, SpriteAsset>(),
  turns = new WeakMap<SpriteAsset, SpriteAsset>(),
  halves = new WeakMap<SpriteAsset, SpriteAsset>();
// One made picture for each picture, made on first use.
const made = (cache: WeakMap<SpriteAsset, SpriteAsset>, asset: SpriteAsset, make: () => SpriteAsset) => {
  let picture = cache.get(asset);
  if (!picture) cache.set(asset, (picture = Object.freeze(make())));
  return picture;
};

// Each shadow's flipped and turned counterparts, made once for each shadow.
const flippedShadows = new WeakMap<SpriteFrame, SpriteFrame | null>(),
  turnedShadows = new WeakMap<SpriteFrame, SpriteFrame>();

/**
 * `asset` flipped left to right: each level its mirror (`mirroredFrame`), with its shadow `shadowOf` the level and its
 * mirror; one continuing sideways continues from its sides as the mirror has them.
 */
function flipped(
  asset: SpriteAsset,
  shadowOf: (level: SpriteAsset['levels'][number], mirror: SpriteFrame) => SpriteFrame | null,
): SpriteAsset {
  const levels = asset.levels.map((level) => {
    const mirror = mirroredFrame(level);
    return Object.freeze({ ...mirror, shadow: level.shadow ? shadowOf(level, mirror) : null });
  });
  return {
    ...asset,
    levels: Object.freeze(levels),
    ...(asset.extend && { extend: mirroredExtend(asset.extend) }),
  };
}

/**
 * A picture drawn flipped left to right on its own ruler (a walking point moving right), its shadows cast from it as it
 * is now drawn, so the light still comes from the left.
 */
export function mirrored(asset: SpriteAsset): SpriteAsset {
  return made(mirrors, asset, () =>
    flipped(asset, (level, mirror) => {
      let shadow = flippedShadows.get(level.shadow!);
      if (shadow === undefined) flippedShadows.set(level.shadow!, (shadow = castBoardShadow(mirror)));
      return shadow;
    }),
  );
}

/**
 * A picture read on the reversed ruler: flipped left to right, continuing sideways the other way, its shadows the same
 * ground turned half round (`turnBoardShadow`), so each lies where it lies on the road whichever way the camera looks.
 */
export function turned(asset: SpriteAsset): SpriteAsset {
  return made(turns, asset, () =>
    flipped(asset, (level) => {
      let shadow = turnedShadows.get(level.shadow!);
      if (!shadow) turnedShadows.set(level.shadow!, (shadow = turnBoardShadow(level.shadow!)));
      return shadow;
    }),
  );
}

/** A picture in its palettes at half brightness, by RGB555's one halving: a standing board's back (K, 2026-11-14). */
export function halfBright(asset: SpriteAsset): SpriteAsset {
  return made(halves, asset, () => ({
    ...asset,
    levels: Object.freeze(
      asset.levels.map((level) =>
        Object.freeze({ ...level, paletteRgb555: Object.freeze(level.paletteRgb555.map(halveRgb555)) }),
      ),
    ),
  }));
}

/**
 * The course read the other way, `reverseRoad`'s ruler throughout: its drawn height, extent, ground, walls and ceilings follow
 * the road; the sky stands where it stands, its turn the camera's; a picture stands at its reversed station. Every
 * picture without its own image for each direction is read `turned`, standing or lying, as the reversed ruler reads
 * it; a standing one alone, a board seen from behind, is also at `halfBright`. A course picture's road heading is the
 * reversed road's, turned half round. `view` is a forward view.
 */
export function reverseCourseView(view: CourseView): CourseView {
  const road = reverseRoad(view);
  // The road's own laterals, mirrored: negating the divisor negates each exactly, so each point is the road's own.
  const mirroredLaterals = { first: 0, k: 1, times: 0, minus: 0, over: 1 };
  const mirror = (reader: StripGroundReader, lateral: -1 | 1) => {
    const reading: StripGroundReader = {
      sampleSpan(pixels, offset, count, s, laterals, depth, stats, shade) {
        if (lateral === 1) return reader.sampleSpan(pixels, offset, count, -s, laterals, depth, stats, shade);
        mirroredLaterals.first = laterals.first;
        mirroredLaterals.k = laterals.k;
        mirroredLaterals.times = laterals.times;
        mirroredLaterals.minus = laterals.minus;
        mirroredLaterals.over = -laterals.over;
        reader.sampleSpan(pixels, offset, count, -s, mirroredLaterals, depth, stats, shade);
      },
    };
    return Object.freeze(reading);
  };
  return Object.freeze({
    ...road,
    extent: Object.freeze({
      get start() {
        return -view.extent.end;
      },
      get end() {
        return -view.extent.start;
      },
    }),
    ground: mirror(view.ground, -1),
    // A wall's colors run up its height, which no reversal turns.
    walls: Object.freeze(
      view.walls.map((wall) =>
        Object.freeze({
          start: -wall.end,
          end: -wall.start,
          holds: (s: number) => wall.holds(-s),
          lateralAt: (s: number) => -wall.lateralAt(-s),
          bottom: wall.bottom,
          top: wall.top,
          color: mirror(wall.color, 1),
        }),
      ),
    ),
    // A ceiling's footprint is read as the ground is, mirrored.
    ceilings: Object.freeze(
      view.ceilings.map((ceiling) =>
        Object.freeze({
          start: -ceiling.end,
          end: -ceiling.start,
          holds: (s: number) => ceiling.holds(-s),
          height: ceiling.height,
          color: mirror(ceiling.color, -1),
        }),
      ),
    ),
    // A camera looking back sees through no window: the rule is for the side a window faces.
    windows: Object.freeze([]),
    skyAt: (s: number) => view.skyAt(-s),
    skyYawAt: (s: number, yaw: number) => view.skyYawAt(-s, yaw - Math.PI) + Math.PI,
    station: (s: number) => -s,
    picture: (sprite: CourseSprite, oriented: boolean) => ({
      ...sprite,
      sRender: -sprite.sRender,
      ...(sprite.l !== undefined && { l: -sprite.l }),
      ...(sprite.shadow && { shadow: { ...sprite.shadow, s: -sprite.shadow.s, l: -sprite.shadow.l } }),
      ...(sprite.heading !== undefined && { heading: wrapAngle(sprite.heading + Math.PI) }),
      asset: oriented ? sprite.asset : turned(sprite.asset.lies ? sprite.asset : halfBright(sprite.asset)),
    }),
  });
}
