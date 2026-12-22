import { wrapAngle } from '../core/math.js';
import type { PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import type { ProfileKnot, ProfileReader } from '../course/geometry/profile.js';
import { halveRgb555 } from '../image/rgb555.js';
import { mirroredExtend, mirroredFrame, type SpriteAsset, type SpriteFrame } from '../image/sprite.js';
import { castBoardShadow } from '../image/board-shadow.js';
import type { CourseWindow, RouteSky } from './background-transition.js';
import type { CourseSprite } from './course-sprite.js';
import type { StripGroundReader } from './strip-ground-sampler.js';

/** The road as a camera stands on it: its plan and its height along one ruler. */
export interface RoadReaders {
  readonly coordinates: Pick<PlanCoordinateReader, 'toWorld' | 'forwardEnd'>;
  readonly height: Pick<ProfileReader, 'knots' | 'sample' | 'sampleDifferential'>;
}

/** Everything the renderer reads of a course along one ruler, and how a picture stands on it. */
export interface CourseView extends RoadReaders {
  readonly extent: { readonly start: number; readonly end: number };
  /** The ground, read at route stations and laterals on either ruler. */
  readonly ground: StripGroundReader;
  /** The windows along the ruler, in order. */
  readonly windows: readonly CourseWindow[];
  skyAt(s: number): RouteSky;
  skyYawAt(s: number, yaw: number): number;
  /** A picture as it stands on this ruler; an `oriented` one has a picture of its own for every direction it is seen from. */
  picture(sprite: CourseSprite, oriented: boolean): CourseSprite;
}

const roads = new WeakMap<RoadReaders, RoadReaders>();

/**
 * The same road read the other way (K, 2026-11-14): station s reversed, lateral l mirrored and the heading turned half
 * round, so that a forward camera on it is a camera looking back along the road. World points are the road's own.
 */
export function reverseRoad(road: RoadReaders): RoadReaders {
  let reversed = roads.get(road);
  if (reversed) return reversed;
  let knotSource: readonly ProfileKnot[] | null = null,
    knots: readonly ProfileKnot[] = [];
  reversed = Object.freeze({
    coordinates: Object.freeze({
      toWorld(s, l, out) {
        road.coordinates.toWorld(-s, -l, out);
        out.s = s;
        out.l = l;
        out.heading = wrapAngle(out.heading + Math.PI);
        return out;
      },
      forwardEnd: (start, end, yaw) => -road.coordinates.forwardEnd(-start, -end, yaw),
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

/** `asset` flipped left to right: each level its mirror (`mirroredFrame`), continuing sideways as the mirror's sides do. */
function flipped(
  asset: SpriteAsset,
  shadowOf: (level: SpriteAsset['levels'][number], mirror: SpriteFrame) => SpriteFrame | null,
): SpriteAsset {
  return {
    ...asset,
    levels: Object.freeze(
      asset.levels.map((level) => {
        const mirror = mirroredFrame(level);
        return Object.freeze({ ...mirror, shadow: shadowOf(level, mirror) });
      }),
    ),
    ...(asset.extend && { extend: mirroredExtend(asset.extend) }),
  };
}

// Each shadow's counterpart cast from the mirror, made once for each shadow.
const flippedShadows = new WeakMap<SpriteFrame, SpriteFrame | null>();

/**
 * A picture drawn flipped left to right on its own ruler (a walking point moving right), its shadows cast from it as it
 * is now drawn, so the light still comes from the left.
 */
export function mirrored(asset: SpriteAsset): SpriteAsset {
  return made(mirrors, asset, () =>
    flipped(asset, ({ shadow }, mirror) => {
      if (!shadow) return null;
      let cast = flippedShadows.get(shadow);
      if (cast === undefined) flippedShadows.set(shadow, (cast = castBoardShadow(mirror)));
      return cast;
    }),
  );
}

/**
 * A picture as it stands on the reversed ruler, flipped left to right. It has no shadow there: what lies on the road, a
 * shadow too, is read on the route's own ruler whichever way the camera looks (`layOnGround`).
 */
const turned = (asset: SpriteAsset) => made(turns, asset, () => flipped(asset, () => null));

/** A picture in its palettes at half brightness, by RGB555's one halving: a standing board's back (K, 2026-11-14). */
function halfBright(asset: SpriteAsset): SpriteAsset {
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
 * The course read the other way, `reverseRoad`'s ruler throughout: its drawn height and extent follow the road; its
 * ground is the road's own, which a row reads at its own route station and laterals; the sky stands where it stands, its
 * turn the camera's; a picture stands at its reversed station. Every picture without its own image for each direction is
 * read `turned`; a standing one alone, a board seen from behind, is also at `halfBright`. A course picture's road heading
 * is the reversed road's, turned half round. `view` is a forward view.
 */
export function reverseCourseView(view: CourseView): CourseView {
  return Object.freeze({
    ...reverseRoad(view),
    extent: Object.freeze({
      get start() {
        return -view.extent.end;
      },
      get end() {
        return -view.extent.start;
      },
    }),
    ground: view.ground,
    // A camera looking back sees through no window: the rule is for the side a window faces.
    windows: Object.freeze([]),
    skyAt: (s: number) => view.skyAt(-s),
    skyYawAt: (s: number, yaw: number) => view.skyYawAt(-s, yaw - Math.PI) + Math.PI,
    picture: (sprite: CourseSprite, oriented: boolean) => ({
      ...sprite,
      sRender: -sprite.sRender,
      ...(sprite.l !== undefined && { l: -sprite.l }),
      ...(sprite.heading !== undefined && { heading: wrapAngle(sprite.heading + Math.PI) }),
      asset: oriented ? sprite.asset : turned(sprite.asset.lies ? sprite.asset : halfBright(sprite.asset)),
    }),
  });
}
