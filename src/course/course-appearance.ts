import type { CompiledCoursePosition } from './course-geometry.js';
import type { TilePicture } from '../image/tile-picture.js';
import type { CourseImage } from '../image/sprite.js';
import type { CompiledBoundary } from './course-boundaries.js';
import type { StripGround } from './strip-ground.js';
import type { CourseWeather } from './course-weather.js';

/** Decoded image facet; a compiler's canonical asset record structurally supplies it. */
interface DecodedImage<Image> {
  readonly image: Image;
}

/** A placement's image: a course image. */
export type CourseSpriteImage = DecodedImage<CourseImage> & { readonly kind: 'sprite' };

export interface CourseSpriteResource<Image extends CourseSpriteImage = CourseSpriteImage> {
  readonly palette: string;
  readonly asset: Image;
}

/**
 * A visible wall's picture along its Boundary over Section stations `[start, end]`: its color Strip ground, read at station
 * `s - start` with height above the road as lateral, and the heights `bottom` to `top` its opaque Strips span.
 */
export interface CourseWallAppearance {
  readonly boundary: CompiledBoundary;
  readonly start: number;
  readonly end: number;
  readonly bottom: number;
  readonly top: number;
  readonly color: StripGround;
}

/** An environment's background: a sky picture, or one color over the whole frame. */
export type CourseBackground =
  | {
      readonly asset: DecodedImage<TilePicture>;
      readonly horizonY: number;
      readonly yawOriginRadians: number;
    }
  | { readonly color: number };

export interface CourseAppearance {
  readonly environments: readonly {
    readonly at: CompiledCoursePosition;
    readonly name: string;
    readonly background: CourseBackground;
    /**
     * Its window at its knot ([Tunnels](../../docs/content-and-gameplay.md#tunnels)): its picture, whose colored
     * texels are the opening, at its lateral and height above the road; null for none.
     */
    readonly window: {
      readonly instance: CourseSpriteResource;
      readonly l: number;
      readonly groundOffset: number;
    } | null;
    /** Metres from the knot over which its background replaces the one before it; 0 at once. */
    readonly transition: number;
  }[];
  readonly sprites: readonly {
    readonly instance: CourseSpriteResource;
    readonly at: CompiledCoursePosition;
    readonly l: number;
    readonly groundOffset: number;
    /** A movable placement's knocked pieces' pictures while flying and once landed, in its palette; null for any other. */
    readonly knocked:
      | readonly {
          readonly airborne: CourseSpriteResource<CourseSpriteImage & { readonly kind: 'sprite' }>;
          readonly landed: CourseSpriteResource<CourseSpriteImage & { readonly kind: 'sprite' }>;
        }[]
      | null;
  }[];
  /** The visible walls, in authored order; invisible walls draw nothing. */
  readonly walls: readonly CourseWallAppearance[];
  /**
   * Each weather stretch's particle ([Weather](../../docs/content-and-gameplay.md#weather)): its pictures in its palette,
   * the first as it falls and any after it in turn as it lands.
   */
  readonly weather: readonly {
    readonly stretch: CourseWeather;
    readonly pictures: readonly CourseSpriteResource[];
  }[];
}
