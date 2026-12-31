import type { CrowdGroupDocument } from './course-document.js';
import type { CompiledCoursePosition } from './course-geometry.js';
import type { SkyPicture } from '../image/sky-picture.js';
import type { CourseImage, SpriteAsset } from '../image/sprite.js';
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

/** An environment's background: a sky picture, or one color over the whole frame. */
export type CourseBackground =
  | {
      readonly asset: DecodedImage<SkyPicture>;
      /** The picture's palette it shows; null for the picture's own colors. */
      readonly palette: string | null;
      readonly horizonY: number;
      readonly yawOriginRadians: number;
    }
  | { readonly color: number };

/** A ground's colors from `beyond` metres ahead of the camera, `colorFrom` as the appearance's own. */
export interface StripDepthGround {
  readonly beyond: number;
  readonly color: StripGround;
  readonly colorFrom: StripGround | null;
}

export interface CourseAppearance {
  /** The road's colors, color pairs at their new color; with far colors, those of the Strips over the ground. */
  readonly color: StripGround;
  /**
   * Where a color pair of theirs changes, the road's colors with each pair at its old color, which a change of sky mixes
   * from; else null.
   */
  readonly colorFrom: StripGround | null;
  /**
   * With far colors, the ground beneath `color`, the Strips with them: its colors from 0 and from each distance ahead
   * where any far color begins, in increasing order; else none.
   */
  readonly under: readonly StripDepthGround[];
  readonly environments: readonly {
    readonly at: CompiledCoursePosition;
    readonly name: string;
    readonly background: CourseBackground;
    /**
     * Its window at its knot ([Tunnels](../../docs/specifications/courses.md#tunnels)): its face's opening
     * as a picture (`openingPicture`), whose colored texels are the opening, at its lateral and height above the road;
     * null for none.
     */
    readonly window: {
      readonly opening: SpriteAsset;
      readonly l: number;
      readonly groundOffset: number;
    } | null;
    /** Metres from the knot over which its background replaces the one before it; 0 at once. */
    readonly transition: number;
    /** Metres from the knot over which its picture replaces the one before it: `transition`, or less. */
    readonly swap: number;
    /** The light the vehicles are seen in: the RGB555 color white has in it. */
    readonly light: number;
  }[];
  readonly sprites: readonly {
    readonly instance: CourseSpriteResource;
    /** Within a change of sky, the palette its pictures' change begins in, mixed toward `instance`'s; null for one palette. */
    readonly paletteFrom: string | null;
    /** The pictures it shows in turn, `instance` first, again and again, each for `seconds`; null on most. */
    readonly cycle: { readonly seconds: number; readonly pictures: readonly CourseSpriteResource[] } | null;
    readonly at: CompiledCoursePosition;
    readonly l: number;
    readonly groundOffset: number;
    /** Whether it stands at the GOAL alone (`standsOn`). */
    readonly goal: boolean;
    /**
     * What a movable placement flies as, in its palette, flying and landed: each piece it breaks into as a plate at its
     * steps (`piecePlates`), none where it flies whole, as it stands; null for any other.
     */
    readonly pieces:
      readonly (readonly CourseSpriteResource<CourseSpriteImage & { readonly kind: 'sprite' }>[])[] | null;
  }[];
  /** Each of the Section's objects' placement in `sprites`, in the objects' order: the picture it is drawn by. */
  readonly objectPictures: readonly number[];
  /** Each of the Section's treads' color (RGB555), in the order they are placed (`CourseTread.order`). */
  readonly treadColors: readonly number[];
  /** Each of the Section's crossing cars' color of its vehicle, in the crossings' order. */
  readonly crossingPalettes: readonly string[];
  /**
   * Each weather stretch's particle ([Weather](../../docs/specifications/courses.md#weather)): its
   * pictures in its palette, the first as it falls and any after it in turn as it lands.
   */
  readonly weather: readonly {
    readonly stretch: CourseWeather;
    readonly pictures: readonly CourseSpriteResource[];
  }[];
  /** The crowd at its finish (`CrowdDocument`); null where it has none. */
  readonly crowd: {
    readonly pictures: readonly CourseSpriteResource[];
    readonly seconds: number;
    readonly run: number;
    readonly groups: readonly CrowdGroupDocument[];
  } | null;
}
