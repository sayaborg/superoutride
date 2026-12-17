import type { PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import type { ProfilePolylineReader, ProfileReader } from '../course/geometry/profile.js';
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
 * Where a picture's shadow is anchored: the ground's height beneath its base point, the shadow lying on the ground about
 * it as every ground picture does; and how far a fixed object's base point is raised above that ground (its
 * `groundOffset`, negative sunk into it), by which the light moves its shadow. A moving picture's shadow lies beneath
 * it, raised by none.
 */
export interface SpriteShadowPlace {
  readonly y: number;
  readonly raise?: number;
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
   * is drawn as a board in the road's section there (`boardWidthRatio`). A picture without one (a vehicle's, a puff's,
   * an explosion's, a knocked object's once it flies) keeps its width.
   */
  heading?: number;
}

/** A picture to draw. */
export type CourseSprite = CourseSpritePlace & { asset: SpriteAsset };

export interface VisibleCourseSprite extends CourseSpritePlace {
  asset: SpriteAsset;
  d: number;
  projection: PseudoProjection;
  /** The share of its width it is drawn at: a board's `boardWidthRatio`, else 1. */
  widthRatio: number;
  /**
   * The shear its lying parts take, columns right per row down: a board's, the camera's line's at its station
   * (`groundLineShear`), else 0. A board foreshortened as the ground is, the parts of it lying on the ground (its rows
   * below its base point's, every row of a picture that all lies, its shadow) lie parallel to that line; its standing
   * rows do not move.
   */
  shear: number;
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
  // A fixed object casts its shadow frame at its picture's size, anchored on the road beneath its base point and moved
  // by the light as far as its base point is raised.
  const place = {
    name: source.name,
    x: position.x,
    y,
    z: position.z,
    sRender: position.s,
    shadow: { y: ground, raise: source.groundOffset ?? 0 },
    heading: position.heading,
  };
  return { ...place, asset: source.asset };
}

/** The road a frame draws, as its camera's line reads it: its plan and its drawn height. */
export interface GroundLineReaders {
  readonly coordinates: Pick<PlanCoordinateReader, 'toWorld'>;
  readonly height: Pick<ProfilePolylineReader, 'sample'>;
}

/**
 * How far a lying part leans, columns per row: as the camera's line does up to `LYING_SHEAR_EXACT`, then ever more
 * slowly toward `LYING_SHEAR_LIMIT`, which a line on the ground running toward the horizon's side on screen (over a
 * crest, or turned from the camera) reaches. The lean changes continuously, and so does its rate.
 */
export const LYING_SHEAR_EXACT = 4;
export const LYING_SHEAR_LIMIT = 8;
/** Half the station interval over which the camera's line's lean is measured, metres. */
const LINE_STEP = 0.5;
const linePoint = { x: 0, y: 0, z: 0, s: 0 },
  lineSample = createPlanCoordinateSample(),
  heightSample = { y: 0, grade: 0 },
  near = { x: 0, y: 0, scale: 0, depth: 0, cameraRightDistance: 0 },
  far = { x: 0, y: 0, scale: 0, depth: 0, cameraRightDistance: 0 };

/**
 * The lean on screen of `camera`'s line at station `s`, columns right per row down: the line along the road at the
 * camera's `lineLateral`, on the drawn ground, projected `LINE_STEP` (at most half the depth) before and after `s`: its
 * run across over its run down, held as `LYING_SHEAR_EXACT` says. On a level, straight road it is `(D_cam / H)·sin θ`
 * at every depth for the player's camera, θ its yaw from the road; 0 turned 0, and 0 for a camera standing on the
 * route.
 */
export function groundLineShear(ground: GroundLineReaders, camera: PseudoCamera, s: number): number {
  const step = Math.min(LINE_STEP, pseudoDepth(s, camera.s) / 2);
  const project = (station: number, out: PseudoProjection) => {
    const at = ground.coordinates.toWorld(station, camera.lineLateral, lineSample);
    linePoint.x = at.x;
    linePoint.z = at.z;
    linePoint.y = ground.height.sample(station, heightSample).y;
    linePoint.s = station;
    return pseudoProject(linePoint, camera, out);
  };
  project(s - step, near);
  project(s + step, far);
  const across = near.x - far.x,
    down = near.y - far.y;
  if (across === 0) return 0;
  const lean = down > 0 ? Math.abs(across) / down : Infinity;
  const held =
    lean <= LYING_SHEAR_EXACT
      ? lean
      : LYING_SHEAR_EXACT +
        (LYING_SHEAR_LIMIT - LYING_SHEAR_EXACT) *
          Math.tanh((lean - LYING_SHEAR_EXACT) / (LYING_SHEAR_LIMIT - LYING_SHEAR_EXACT));
  return Math.sign(across) * held;
}

/**
 * The pictures `sprites` within the depth interval, far to near, drawn by `drawing`. A board seen edge on or from
 * behind, its width ratio not above 0, is not drawn: its section turns from the camera as the road's visible end does.
 */
export function collectVisibleCourseSprites(
  sprites: readonly CourseSprite[],
  camera: PseudoCamera,
  dStart: number,
  dEnd: number,
  drawing: CoursePictureDrawing,
  ground: GroundLineReaders,
): readonly VisibleCourseSprite[] {
  const visible: VisibleCourseSprite[] = [];
  for (const sprite of sprites) {
    const d = pseudoDepth(sprite.sRender, camera.s);
    if (d < dStart || d > dEnd) continue;
    const widthRatio = spriteWidthRatio(sprite, camera, drawing);
    if (!(widthRatio > 0)) continue;
    const projection = pseudoProject({ x: sprite.x, y: sprite.y, z: sprite.z, s: sprite.sRender }, camera);
    const shear =
      drawing === 'BOARD' && sprite.heading !== undefined ? groundLineShear(ground, camera, sprite.sRender) : 0;
    visible.push({ ...sprite, d, projection, widthRatio, shear });
  }
  visible.sort((a, b) => b.d - a.d);
  return visible;
}
