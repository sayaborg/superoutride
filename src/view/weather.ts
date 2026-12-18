import type { CourseSpriteResource } from '../course/course-appearance.js';
import type { WeatherFalling, WeatherWind } from '../course/course-document.js';
import type { RouteOccurrence } from '../course/course-route.js';
import { routeS } from '../course/course-route.js';
import { createPlanCoordinateSample, createPlanProjectionWorkspace } from '../course/geometry/plan-coordinate.js';
import type { PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import type { ProfileReader } from '../course/geometry/profile.js';
import { createSpritePalette, type SpriteAsset } from '../image/sprite.js';
import { SIM_DT } from '../race/fixed-step.js';
import { cameraDistance, type CameraState } from './camera.js';
import type { CourseSprite } from './course-sprite.js';
import { cameraRulerStation } from './reversed-view.js';

/**
 * How a weather's particles move and how many there are ([Calibration](../../docs/calibration.md#weather)): the speed
 * they fall at and are driven across the road at (m/s), and how many fill a thousand cubic metres.
 */
interface WeatherMotion {
  readonly fallMps: number;
  readonly acrossMps: number;
  readonly perThousandCubicMetres: number;
}

/** Each weather's motion, by what falls and the wind. */
export const WEATHER_MOTION: Readonly<Record<WeatherFalling, Readonly<Record<WeatherWind, WeatherMotion>>>> =
  Object.freeze({
    rain: Object.freeze({
      none: Object.freeze({ fallMps: 6.5, acrossMps: 0, perThousandCubicMetres: 11 }),
      across: Object.freeze({ fallMps: 6.5, acrossMps: 30, perThousandCubicMetres: 11 }),
    }),
    snow: Object.freeze({
      none: Object.freeze({ fallMps: 1, acrossMps: 0, perThousandCubicMetres: 11 }),
      across: Object.freeze({ fallMps: 1, acrossMps: 30, perThousandCubicMetres: 11 }),
    }),
    sand: Object.freeze({
      none: Object.freeze({ fallMps: 1, acrossMps: 0, perThousandCubicMetres: 11 }),
      across: Object.freeze({ fallMps: 0, acrossMps: 30, perThousandCubicMetres: 11 }),
    }),
  });

/**
 * The volume that particles fill (metres): along the road from the camera to `ahead` beyond the player's place (the
 * camera's distance ahead of it), weather falling between the camera and the car as everywhere; to each side across the
 * road, about the camera; and up from the road; and how long a landing particle shows each of its landing pictures (s).
 */
export const WEATHER_VOLUME = Object.freeze({
  ahead: 45,
  side: 10,
  height: 7.5,
  landingFrameSeconds: 0.05,
});

/** The densest weather's particles a thousand cubic metres. */
const DENSEST = Math.max(
  ...Object.values(WEATHER_MOTION).flatMap((winds) => Object.values(winds).map((m) => m.perThousandCubicMetres)),
);
/** The cells the volume's particles are drawn in, metres square along and across the road. */
const CELL_METERS = 4;
/** The particles' fixed seed: the same run draws the same particles. */
const SEED = 0x5eed;

/** A weather stretch on the route ruler: its stations, its motion and its particle's pictures. */
interface RouteStretch {
  readonly start: number;
  readonly end: number;
  readonly motion: WeatherMotion;
  readonly pictures: readonly SpriteAsset[];
}

/** What the weather reads of the scene: the Route's plan and heights and its resident window. */
interface WeatherScene {
  readonly world: { readonly coordinates: PlanCoordinateReader; readonly height: Pick<ProfileReader, 'sample'> };
  readonly runtime: { readonly window: { readonly occurrences: readonly RouteOccurrence[] } };
}

/** A number in [0, 1) from three whole numbers and the seed, the same every time. */
function hash(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ SEED, 0x9e3779b1) ^ Math.imul(b, 0x85ebca77) ^ Math.imul(c, 0xc2b2ae3d);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** `value` within `[0, period)`. */
const wrap = (value: number, period: number) => value - Math.floor(value / period) * period;

/**
 * The weather's particles ([Weather](../../docs/content-and-gameplay.md#weather)), owned by the observer like its puffs.
 * Particles fill the volume about the camera everywhere, each fixed in the world but for its fall and the wind, and
 * are drawn where they lie in a weather stretch, in its pictures and by its motion: so a stretch's particles come and go
 * as the volume enters and leaves it, and come from ahead as the car drives on. Each fixed step `advance` moves time on;
 * `sprites` gives the frame's particles. A particle's place is a function of its cell, its number and the time alone,
 * from a fixed seed: the same run draws the same particles.
 */
export function createWeather() {
  let time = 0;
  const assets = new Map<CourseSpriteResource, SpriteAsset>();
  const asset = (resource: CourseSpriteResource) => {
    let resolved = assets.get(resource);
    if (!resolved) assets.set(resource, (resolved = createSpritePalette(resource.asset.image, resource.palette)));
    return resolved;
  };
  const stretches: RouteStretch[] = [];
  const sprites: CourseSprite[] = [];
  const pool: CourseSprite[] = [];
  const projection = { s: 0, l: 0, inDomain: false },
    workspace = createPlanProjectionWorkspace(),
    sample = createPlanCoordinateSample(),
    point = { x: 0, z: 0 };

  /** The route's weather stretches within `[from, to]`, read from the resident window's occurrences. */
  const readStretches = (occurrences: readonly RouteOccurrence[], from: number, to: number) => {
    stretches.length = 0;
    for (const occurrence of occurrences) {
      if (occurrence.end < from || occurrence.start > to) continue;
      for (const { stretch, pictures } of occurrence.section.appearance.weather) {
        const start = routeS(occurrence, stretch.start),
          end = routeS(occurrence, stretch.end);
        if (end < from || start > to) continue;
        stretches.push({
          start,
          end,
          motion: WEATHER_MOTION[stretch.falling][stretch.wind],
          pictures: pictures.map(asset),
        });
      }
    }
  };

  return Object.freeze({
    /** One fixed step: time moves on. */
    advance() {
      time += SIM_DT;
    },
    /** Every particle `camera` sees this frame, in the air or landing, casting no shadow; reused frame to frame. */
    sprites(camera: CameraState, scene: WeatherScene): readonly CourseSprite[] {
      sprites.length = 0;
      const { ahead, side, height, landingFrameSeconds } = WEATHER_VOLUME;
      const s = cameraRulerStation(camera, camera.s);
      const player = camera.reversed ? s - cameraDistance(camera) : s + cameraDistance(camera);
      const [from, to] = camera.reversed ? [player - ahead, s] : [s, player + ahead];
      readStretches(scene.runtime.window.occurrences, from, to);
      if (stretches.length === 0) return sprites;
      point.x = camera.x;
      point.z = camera.z;
      const l = scene.world.coordinates.locateLocal(point, s, projection, workspace).l;
      // Every cell holds as many particles as the densest weather's volume, the fraction by chance; a stretch keeps its
      // share of them.
      const expected = (DENSEST * CELL_METERS * CELL_METERS * height) / 1000;
      let used = 0;
      // The wind drives the whole field of cells across, each speed its own: a particle is fixed in the world but for its
      // fall and the wind, and comes and goes only at the volume's sides.
      for (const acrossMps of new Set(stretches.map((t) => t.motion.acrossMps))) {
        const drift = acrossMps * time;
        for (let i = Math.floor(from / CELL_METERS); i * CELL_METERS < to; i++)
          for (let j = Math.floor((l - side - drift) / CELL_METERS); j * CELL_METERS + drift < l + side; j++) {
            const count = Math.floor(expected) + (hash(i, j, -1) < expected % 1 ? 1 : 0);
            for (let k = 0; k < count; k++) {
              const along = (i + hash(i, j, 4 * k)) * CELL_METERS;
              if (along < from || along >= to) continue;
              const stretch = stretches.find((t) => along >= t.start && along < t.end);
              if (!stretch || stretch.motion.acrossMps !== acrossMps) continue;
              if (hash(i, j, 4 * k + 3) * DENSEST >= stretch.motion.perThousandCubicMetres) continue;
              const { motion, pictures } = stretch;
              const across = (j + hash(i, j, 4 * k + 1)) * CELL_METERS + drift;
              if (across < l - side || across >= l + side) continue;
              // Up: falling from the volume's top to the road, then showing its landing pictures in turn, over and over;
              // one that does not fall is held at its own height in the volume.
              const falling = height / motion.fallMps;
              const cycle = falling + (pictures.length - 1) * landingFrameSeconds;
              const phase = motion.fallMps > 0 ? wrap(hash(i, j, 4 * k + 2) * cycle + time, cycle) : 0;
              const landed = phase >= falling;
              const sprite = pool[used] ?? (pool[used] = createParticle());
              used++;
              scene.world.coordinates.toWorld(along, across, sample);
              sprite.x = sample.x;
              sprite.z = sample.z;
              sprite.y =
                scene.world.height.sample(along) +
                (landed ? 0 : motion.fallMps > 0 ? height - motion.fallMps * phase : hash(i, j, 4 * k + 2) * height);
              sprite.sRender = along;
              sprite.asset = landed
                ? pictures[1 + Math.min(pictures.length - 2, Math.floor((phase - falling) / landingFrameSeconds))]!
                : pictures[0]!;
              sprites.push(sprite);
            }
          }
      }
      return sprites;
    },
  });
}

function createParticle(): CourseSprite {
  return { name: 'particle', x: 0, y: 0, z: 0, sRender: 0, asset: null!, shadow: null };
}
