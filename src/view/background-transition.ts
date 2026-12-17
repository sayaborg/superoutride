import type { RouteOccurrence } from '../course/course-route.js';
import type { CourseSprite } from './course-sprite.js';
import type { PseudoCamera } from './projection.js';
import type { SoftwareSurface } from './software-surface.js';
import {
  backgroundHorizon,
  backgroundPan,
  backgroundRow,
  paintBackgroundSpan,
  type SkyBackground,
} from './tile-background.js';
import { lineThinningRanks, newLineCount } from './line-thinning.js';
import { pixelCentre } from './display-scale.js';

/** An environment interval on the route ruler: its background, where its knot lies and how long its change runs. */
export interface RouteEnvironment {
  readonly occurrence: RouteOccurrence;
  readonly index: number;
  /** The route station of the interval's knot. */
  readonly start: number;
  readonly background: SkyBackground;
  /** The background in force before its knot along the Route; its own where none is. */
  readonly before: SkyBackground;
  /** Metres from the knot over which its background replaces the one before it; 0 at once. */
  readonly transition: number;
}

/**
 * A window on a ruler ([Tunnels](../../docs/content-and-gameplay.md#tunnels)): its picture at its environment's knot,
 * whose colored texels are the opening, the background beyond it and the one in force before its knot.
 */
export interface CourseWindow {
  readonly picture: CourseSprite;
  readonly beyond: SkyBackground;
  readonly before: SkyBackground;
}

/** The sky at a route station: `to`, and while a change runs, `from` with the share `p` of lines already `to`. */
export interface RouteSky {
  readonly from: SkyBackground | null;
  readonly to: SkyBackground;
  readonly p: number;
}

/**
 * Paints frame rows `top` to `bottom` (exclusive), pixels `left` to `right`, of a sky; a row showing what the row above
 * it in the same call showed (one background's one image row) is copied from it.
 */
export type SkyPainter = (target: SoftwareSurface, top: number, bottom: number, left: number, right: number) => void;

/**
 * The painter of `sky` for `camera` at the sky's yaw `yaw` ([Image assets](../../docs/image-assets.md#background-transitions))
 * into a frame of `height` display rows at fineness `k`: every line from one map, each by its own scroll, by line
 * thinning counted in the frame's `height / k` logical lines: the display rows whose centres lie in the logical lines
 * ranked below `newLineCount` from `to` and the rest from `from`. No palette is rewritten and no color mixed.
 */
export function skyPainter(sky: RouteSky, camera: PseudoCamera, yaw: number, height: number, k = 1): SkyPainter {
  const yH = backgroundHorizon(camera);
  const to = sky.to,
    toPan = backgroundPan(to, yaw, camera);
  const from = sky.from;
  const fromPan = from ? backgroundPan(from, yaw, camera) : 0;
  const lines = Math.round(height / k);
  const rank = from ? lineThinningRanks(lines) : null,
    shown = from ? newLineCount(lines, sky.p) : 0;
  return (target, top, bottom, left, right) => {
    const width = target.width;
    let shownBackground: SkyBackground | null = null,
      shownRow = -1;
    for (let y = top; y < bottom; y++) {
      const background = from && rank![Math.floor(pixelCentre(y, k))]! >= shown ? from : to;
      const row = backgroundRow(background, y, yH, k);
      if (background === shownBackground && row === shownRow)
        target.pixels.copyWithin(y * width + left, (y - 1) * width + left, (y - 1) * width + right);
      else paintBackgroundSpan(target, background, background === to ? toPan : fromPan, y, row, left, right, k);
      shownBackground = background;
      shownRow = row;
    }
  };
}

/** Draw `sky` over the whole of `target`, a frame of fineness `k` (`skyPainter`). */
export function drawSky(target: SoftwareSurface, sky: RouteSky, camera: PseudoCamera, yaw: number, k = 1): void {
  skyPainter(sky, camera, yaw, target.height, k)(target, 0, target.height, 0, target.width);
}
