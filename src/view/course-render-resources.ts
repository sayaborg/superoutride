import type { ProfileReader } from '../course/geometry/profile.js';
import type { PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import { createSpritePalette, type SpriteAsset } from '../image/sprite.js';
import type { CourseAppearance, CourseSpriteResource } from '../course/course-appearance.js';
import { compileCourseSprite } from './course-sprite.js';

/** A knocked piece's pictures as the appearance holds them. */
type KnockedPieceResources = NonNullable<CourseAppearance['sprites'][number]['knocked']>[number];

/** Rendering resources over the compiled course's decoded images, which are borrowed read-only. */
export function createCourseRenderResources() {
  // Only palette instances are materialized here; the compiled images are shared, never decoded again.
  const instances = new Map<CourseSpriteResource, SpriteAsset>();
  function instanceImage(instance: CourseSpriteResource): SpriteAsset {
    let asset = instances.get(instance);
    if (!asset) {
      asset = createSpritePalette(instance.asset.image, instance.palette);
      instances.set(instance, asset);
    }
    return asset;
  }
  const createSectionReaders = (
    p: CourseAppearance,
    geometry: { readonly coordinates: PlanCoordinateReader },
    height: ProfileReader,
  ) => {
    if (!p || !Array.isArray(p.environments) || !Array.isArray(p.sprites) || !geometry?.coordinates || !height)
      throw new TypeError('Section rendering requires compiled content, plan and height readers');

    return Object.freeze({
      /** Each environment's window picture at its knot, by the environment's index; null for none. */
      windows: Object.freeze(
        p.environments.map(
          (environment) =>
            environment.window &&
            Object.freeze(
              compileCourseSprite(geometry, height, {
                name: environment.window.instance.asset.image.name,
                s: environment.at.s,
                l: environment.window.l,
                groundOffset: environment.window.groundOffset,
                asset: instanceImage(environment.window.instance),
              }),
            ),
        ),
      ),
      sprites: Object.freeze(
        p.sprites.map((placement) =>
          Object.freeze({
            l: placement.l,
            knocked:
              placement.knocked &&
              Object.freeze(
                placement.knocked.map((piece: KnockedPieceResources) =>
                  Object.freeze({ airborne: instanceImage(piece.airborne), landed: instanceImage(piece.landed) }),
                ),
              ),
            sprite: Object.freeze(
              compileCourseSprite(geometry, height, {
                name: placement.instance.asset.image.name,
                s: placement.at.s,
                l: placement.l,
                groundOffset: placement.groundOffset,
                asset: instanceImage(placement.instance),
              }),
            ),
          }),
        ),
      ),
    });
  };
  return Object.freeze({ createSectionReaders });
}
