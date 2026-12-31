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
 * every group runs straight across the road to its place beside the player, `run` seconds, and stays there, showing its
 * pictures in turn all along. One running right is drawn mirrored, as a walking point is.
 */
export function createCrowd({ seconds, run, groups }: NonNullable<CourseAppearance['crowd']>) {
  const bound = groups.map(({ pictures, ahead, from, to }) => ({
    ahead,
    from,
    to,
    pictures: pictures.map(({ asset, palette }) => {
      const picture = createSpritePalette(asset.image, palette);
      return to > from ? mirrored(picture) : picture;
    }),
  }));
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
      return bound.map(({ ahead, from, to, pictures }) =>
        compileCourseSprite(world, world.height, {
          s: player.s + ahead,
          l: player.l + from + (to - from) * share,
          asset: pictures[Math.floor(time / seconds) % pictures.length]!,
        }),
      );
    },
  });
}
