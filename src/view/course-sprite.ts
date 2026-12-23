import type { PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import type { ProfileReader } from '../course/geometry/profile.js';
import { boardWidthRatio, pseudoDepth, pseudoProject, type PseudoCamera, type PseudoProjection } from './projection.js';
import { createPlanCoordinateSample } from '../course/geometry/plan-coordinate.js';
import type { SpriteAsset } from '../image/sprite.js';

interface CourseSpriteAuthoring {
  s: number;
  l: number;
  groundOffset?: number;
  asset: SpriteAsset;
}

/**
 * Where a picture's shadow lies on the road: its base point's station and lateral on the ruler the picture is read by,
 * where its shadow's base point lies ([Shadows](../../docs/specifications/architecture.md#shadows)), and how far the
 * picture's base point is raised above the ground there (`raise`, negative sunk into it): a fixed object's
 * `groundOffset`, a flying object's height, a vehicle's underside's. A shadow lies on the ground whatever `raise`: the
 * road's light moves a cast shadow by it, and a shadow drawn with its picture lies beneath its base point.
 */
export interface SpriteShadowPlace {
  readonly s: number;
  readonly l: number;
  readonly raise: number;
}

interface CourseSpritePlace {
  /** The ID of the vehicle it is the picture of; none on any other picture. */
  vehicle?: string;
  x: number;
  y: number;
  z: number;
  sRender: number;
  /** Its shadow's place; null for a picture that casts none. */
  shadow: SpriteShadowPlace | null;
  /**
   * A course picture's road heading: the road's plan heading at its base point's station, read when it is placed. It
   * is drawn as a board in the road's section there (`boardWidthRatio`). A picture without one (a vehicle's, a puff's,
   * an explosion's, a knocked object's once it flies) keeps its width.
   */
  heading?: number;
  /**
   * A course picture's lateral on its ruler, with its road heading: it stands to its base point and lays its rows below
   * it and an image that all lies on the road there ([Pictures on the
   * road](../../docs/specifications/architecture.md#pictures-on-the-road), `layOnGround`). A picture without one folds
   * at its base point.
   */
  l?: number;
  /** A course picture's place among the Route's pictures, by which the pictures lying on the ground lie (`lyingOrder`). */
  placement?: number;
}

/** A picture to draw. */
export type CourseSprite = CourseSpritePlace & { asset: SpriteAsset };

export interface VisibleCourseSprite extends CourseSpritePlace {
  asset: SpriteAsset;
  d: number;
  projection: PseudoProjection;
  /** The share of its width it is drawn at: a board's `boardWidthRatio`, else 1. */
  widthRatio: number;
}

/**
 * How course pictures are drawn, the player's COURSE PICTURES setting: `BOARD`, each in the road's section at its base
 * point (`boardWidthRatio`), or `NORMAL`, every picture at its full width.
 */
export type CoursePictureDrawing = 'BOARD' | 'NORMAL';
export const COURSE_PICTURE_DRAWINGS: readonly CoursePictureDrawing[] = Object.freeze(['BOARD', 'NORMAL']);

/**
 * The share of its width `sprite` is drawn at by `camera` under `drawing`: a picture with a road heading drawn as a
 * board, whatever part of it stands or lies, its `boardWidthRatio` there; any other picture 1.
 */
export function spriteWidthRatio(
  sprite: Readonly<Pick<CourseSpritePlace, 'heading'>>,
  camera: Readonly<Pick<PseudoCamera, 'yaw'>>,
  drawing: CoursePictureDrawing,
): number {
  return drawing === 'BOARD' && sprite.heading !== undefined ? boardWidthRatio(sprite.heading, camera) : 1;
}

export function compileCourseSprite(
  guide: { readonly coordinates: PlanCoordinateReader },
  height: ProfileReader,
  source: CourseSpriteAuthoring,
): CourseSprite {
  const position = guide.coordinates.toWorld(source.s, source.l, createPlanCoordinateSample());
  const ground = height.sample(source.s);
  const y = ground + (source.groundOffset ?? 0);
  // A fixed object lays its shadow on the road at its base point, moved by the light as far as its base point is raised.
  const place = {
    x: position.x,
    y,
    z: position.z,
    sRender: position.s,
    shadow: { s: position.s, l: source.l, raise: source.groundOffset ?? 0 },
    heading: position.heading,
    l: source.l,
  };
  return { ...place, asset: source.asset };
}

/**
 * The pictures `sprites` within the depth interval, far to near, drawn by `drawing`. A board seen edge on or from
 * behind, its width ratio 0, is not drawn: its section turns from the camera as the road's visible end does.
 */
export function collectVisibleCourseSprites(
  sprites: readonly CourseSprite[],
  camera: PseudoCamera,
  dStart: number,
  dEnd: number,
  drawing: CoursePictureDrawing,
): readonly VisibleCourseSprite[] {
  const visible: VisibleCourseSprite[] = [];
  for (const sprite of sprites) {
    const d = pseudoDepth(sprite.sRender, camera.s);
    if (d < dStart || d > dEnd) continue;
    const widthRatio = spriteWidthRatio(sprite, camera, drawing);
    // A guard only: the visible interval ends where the road turns 90° from the camera (`forwardEnd`), so a board
    // within it turns less, and one at that end, edge on, keeps no width.
    if (widthRatio === 0) continue;
    const projection = pseudoProject({ x: sprite.x, y: sprite.y, z: sprite.z, s: sprite.sRender }, camera);
    visible.push({ ...sprite, d, projection, widthRatio });
  }
  visible.sort((a, b) => b.d - a.d);
  return visible;
}
