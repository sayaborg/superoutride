import type { PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import type { ProfileReader } from '../course/geometry/profile.js';
import { boardWidthRatio, pseudoDepth, pseudoProject, type PseudoCamera, type PseudoProjection } from './projection.js';
import { createPlanCoordinateSample } from '../course/geometry/plan-coordinate.js';
import type { SpriteAsset } from '../image/sprite.js';

interface CourseSpriteAuthoring {
  name: string;
  s: number;
  l: number;
  groundOffset?: number;
  asset: SpriteAsset;
}

/**
 * Where a picture's shadow is anchored: the height at its base point, the road's under a moving picture's and a fixed
 * object's own (a floating one's above the road), the shadow lying on the ground about it as every ground picture does.
 */
export interface SpriteShadowPlace {
  readonly y: number;
}

interface CourseSpritePlace {
  name: string;
  x: number;
  y: number;
  z: number;
  sRender: number;
  /** Its shadow's place; null for a picture that casts none. */
  shadow: SpriteShadowPlace | null;
  /**
   * A course picture's road heading: the road's plan heading at its base point's station, read when it is placed. It
   * stands as a board in the road's section there (`boardWidthRatio`). A picture without one (a vehicle's, a puff's, an
   * explosion's, a knocked object's) keeps its width.
   */
  heading?: number;
}

/** A picture to draw. */
export type CourseSprite = CourseSpritePlace & { asset: SpriteAsset };

export interface VisibleCourseSprite extends CourseSpritePlace {
  asset: SpriteAsset;
  d: number;
  projection: PseudoProjection;
  /** The share of its width it is drawn at: a standing board's `boardWidthRatio`, else 1. */
  widthRatio: number;
}

// Stage BW trial only: DEV compares the board drawing with the former one. Removed when the trial is decided.
let boards = true;
/** Stage BW trial, DEV only: whether course pictures stand as boards in the road's section (the default) or not. */
export function setCourseBoards(on: boolean): void {
  boards = on;
}

/**
 * The share of its width `sprite` is drawn at by `camera`: a course picture standing, not lying, its board's
 * `boardWidthRatio` at its road heading; any other picture 1.
 */
export function spriteWidthRatio(
  sprite: Readonly<Pick<CourseSpritePlace, 'heading'>> & { readonly asset: SpriteAsset },
  camera: Readonly<Pick<PseudoCamera, 'yaw'>>,
): number {
  return boards && sprite.heading !== undefined && !sprite.asset.lies ? boardWidthRatio(sprite.heading, camera) : 1;
}

export function compileCourseSprite(
  guide: { readonly coordinates: PlanCoordinateReader },
  height: ProfileReader,
  source: CourseSpriteAuthoring,
): CourseSprite {
  const position = guide.coordinates.toWorld(source.s, source.l, createPlanCoordinateSample());
  const ground = height.sample(source.s);
  const y = ground + (source.groundOffset ?? 0);
  // A fixed object casts its shadow frame at its picture's size, anchored on the road beneath its base point.
  const place = {
    name: source.name,
    x: position.x,
    y,
    z: position.z,
    sRender: position.s,
    shadow: { y: ground },
    heading: position.heading,
  };
  return { ...place, asset: source.asset };
}

/**
 * The pictures `sprites` within the depth interval, far to near. A standing board seen edge on or from behind it, its
 * width ratio not above 0, is not drawn.
 */
export function collectVisibleCourseSprites(
  sprites: readonly CourseSprite[],
  camera: PseudoCamera,
  dStart: number,
  dEnd: number,
): readonly VisibleCourseSprite[] {
  const visible: VisibleCourseSprite[] = [];
  for (const sprite of sprites) {
    const d = pseudoDepth(sprite.sRender, camera.s);
    if (d < dStart || d > dEnd) continue;
    const widthRatio = spriteWidthRatio(sprite, camera);
    if (!(widthRatio > 0)) continue;
    const projection = pseudoProject({ x: sprite.x, y: sprite.y, z: sprite.z, s: sprite.sRender }, camera);
    visible.push({ ...sprite, d, projection, widthRatio });
  }
  visible.sort((a, b) => b.d - a.d);
  return visible;
}
