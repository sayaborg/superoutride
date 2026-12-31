import type { CourseAppearance } from '../course/course-appearance.js';
import type { PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import type { ProfileReader } from '../course/geometry/profile.js';
import type { RoadPosition } from '../course/course-route.js';
import { createSpritePalette } from '../image/sprite.js';
import { SIM_DT } from '../race/fixed-step.js';
import { compileCourseSprite, type CourseSprite } from './course-sprite.js';
import { mirrored } from './reversed-view.js';

/**
 * The crowd that runs in round the player where it stands past the finish (K, 2026-12-31): from the step it sets off,
 * every group runs straight across the road to its place beside the player, `run` seconds, and stays there, showing the
 * pictures in turn all along, the groups spread evenly over a turn so that no two step alike. One running right is drawn
 * mirrored, as a walking point is.
 */
export function createCrowd({ pictures, seconds, run, groups }: NonNullable<CourseAppearance['crowd']>) {
  const left = pictures.map(({ asset, palette }) => createSpritePalette(asset.image, palette));
  const right = left.map(mirrored);
  /** The fixed steps since it set off; null until it does. */
  let steps: number | null = null;
  return Object.freeze({
    /** Whether every group is in its place. */
    get gathered() {
      return steps !== null && steps * SIM_DT >= run;
    },
    /** One fixed step; it sets off at the first with `comes`. */
    advance(comes: boolean) {
      if (steps !== null) steps++;
      else if (comes) steps = 0;
    },
    /** Its pictures round the player at `player` on `world`'s road; none until it sets off. */
    sprites(
      player: RoadPosition,
      world: { readonly coordinates: PlanCoordinateReader; readonly height: ProfileReader },
    ): readonly CourseSprite[] {
      if (steps === null) return [];
      const time = steps * SIM_DT;
      const share = Math.min(1, time / run);
      return groups.map(({ ahead, from, to }, i) =>
        compileCourseSprite(world, world.height, {
          s: player.s + ahead,
          l: player.l + from + (to - from) * share,
          asset: (to > from ? right : left)[
            Math.floor(time / seconds + (i / groups.length) * left.length) % left.length
          ]!,
        }),
      );
    },
  });
}
