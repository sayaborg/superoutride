import type { ProfileReader } from '../course/geometry/profile.js';
import type { PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import { createMixedPalette, createSpritePalette, type SpriteAsset } from '../image/sprite.js';
import type { CourseAppearance, CourseSpriteResource } from '../course/course-appearance.js';
import { compileCourseSprite } from './course-sprite.js';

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
  /**
   * A placement's pictures, mixed where it stands within a change of sky from its palette `from` by the change's share `p`
   * there.
   */
  const picturesAt = (from: string | null, p: number) =>
    from === null || p === 1
      ? instanceImage
      : ({ asset, palette }: CourseSpriteResource) => createMixedPalette(asset.image, from, palette, p);
  /** A Section's readers, `shareAt` the share of the change of sky at its station `s`. */
  const createSectionReaders = (
    p: CourseAppearance,
    geometry: { readonly coordinates: PlanCoordinateReader },
    height: ProfileReader,
    shareAt: (s: number) => number,
  ) => {
    if (!p || !Array.isArray(p.environments) || !Array.isArray(p.sprites) || !geometry?.coordinates || !height)
      throw new TypeError('Section rendering requires compiled content, plan and height readers');

    return Object.freeze({
      /** Each environment's window, its face's opening as a picture, at its knot, by the environment's index; null for none. */
      windows: Object.freeze(
        p.environments.map(
          (environment) =>
            environment.window &&
            Object.freeze(
              compileCourseSprite(geometry, height, {
                s: environment.at.s,
                l: environment.window.l,
                groundOffset: environment.window.groundOffset,
                asset: environment.window.opening,
              }),
            ),
        ),
      ),
      sprites: Object.freeze(
        p.sprites.map((placement) => {
          const picture = picturesAt(placement.paletteFrom, shareAt(placement.at.s));
          return Object.freeze({
            l: placement.l,
            goal: placement.goal,
            cycle:
              placement.cycle &&
              Object.freeze({
                seconds: placement.cycle.seconds,
                pictures: Object.freeze(placement.cycle.pictures.map(picture)),
              }),
            pieces:
              placement.pieces &&
              Object.freeze(
                placement.pieces.map((steps: readonly CourseSpriteResource[]) =>
                  Object.freeze(steps.map(instanceImage)),
                ),
              ),
            sprite: Object.freeze(
              compileCourseSprite(geometry, height, {
                s: placement.at.s,
                l: placement.l,
                groundOffset: placement.groundOffset,
                asset: picture(placement.instance),
              }),
            ),
          });
        }),
      ),
    });
  };
  return Object.freeze({ createSectionReaders });
}
