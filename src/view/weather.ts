import type { CourseSpriteResource } from '../course/course-appearance.js';
import type { WeatherFalling, WeatherWind } from '../course/course-document.js';
import type { RouteOccurrence } from '../course/course-route.js';
import { routePosition } from '../course/course-route.js';
import { createPlanCoordinateSample, createPlanProjectionWorkspace } from '../course/geometry/plan-coordinate.js';
import type { PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import type { ProfileReader } from '../course/geometry/profile.js';
import { oncePer } from '../core/once-per.js';
import { createSpritePalette, type SpriteAsset } from '../image/sprite.js';
import { SIM_DT } from '../race/fixed-step.js';
import { cameraDistance, type CameraState } from './camera.js';
import type { CourseSprite } from './course-sprite.js';
import { cameraRulerStation } from './projection.js';

/**
 * How a weather's particles move ([Calibration](../../docs/specifications/calibration.md#weather)): the speed they fall
 * at and are driven across the road at (m/s).
 */
interface WeatherMotion {
  readonly fallMps: number;
  readonly acrossMps: number;
}

/** Each weather's motion, by what falls and the wind. */
export const WEATHER_MOTION: Readonly<Record<WeatherFalling, Readonly<Record<WeatherWind, WeatherMotion>>>> =
  Object.freeze({
    rain: Object.freeze({
      none: Object.freeze({ fallMps: 6.5, acrossMps: 0 }),
      across: Object.freeze({ fallMps: 6.5, acrossMps: 30 }),
    }),
    snow: Object.freeze({
      none: Object.freeze({ fallMps: 1, acrossMps: 0 }),
      across: Object.freeze({ fallMps: 1, acrossMps: 30 }),
    }),
    sand: Object.freeze({
      none: Object.freeze({ fallMps: 1, acrossMps: 0 }),
      across: Object.freeze({ fallMps: 0, acrossMps: 30 }),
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

/** How many particles fill a thousand cubic metres of any weather. */
const PER_THOUSAND_CUBIC_METRES = 11;
/** The cells the volume's particles are drawn in, metres square along and across the road. */
const CELL_METERS = 4;
/** The particles a cell holds on average. */
const PER_CELL = (PER_THOUSAND_CUBIC_METRES * CELL_METERS * CELL_METERS * WEATHER_VOLUME.height) / 1000;
/** The particles' fixed seed: the same run draws the same particles. */
const SEED = 0x5eed;

/** What of a weather stretch the camera sees: its stations on the route ruler, its motion and its particle's pictures. */
interface RouteStretch {
  readonly start: number;
  readonly end: number;
  readonly motion: WeatherMotion;
  readonly pictures: readonly SpriteAsset[];
}

/** What the weather reads of the scene: the Route's plan and heights and the stretch held. */
interface WeatherScene {
  readonly world: { readonly coordinates: PlanCoordinateReader; readonly height: Pick<ProfileReader, 'sample'> };
  readonly runtime: { readonly route: { readonly occurrences: readonly RouteOccurrence[] } };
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

/** Where a particle lies and what it shows: metres along and across the road and up from it, and its picture. */
export interface WeatherParticle {
  along: number;
  across: number;
  up: number;
  /** Its picture: 0 in the air, then each landing picture in turn. */
  picture: number;
}

/**
 * Particle `k` of cell `(i, j)`, in the field of `motion`'s wind, at `time`, with `pictures` pictures: fixed in the
 * world but for the wind, which drives it across, and its fall, from the volume's top to the road, after which it shows
 * its landing pictures in turn, over and over. One that does not fall is held at its own height in the volume. A
 * function of its cell, number and the time alone.
 */
export function weatherParticle(
  i: number,
  j: number,
  k: number,
  motion: WeatherMotion,
  pictures: number,
  time: number,
  out: WeatherParticle,
): WeatherParticle {
  const { height, landingFrameSeconds } = WEATHER_VOLUME;
  out.along = (i + hash(i, j, 4 * k)) * CELL_METERS;
  out.across = (j + hash(i, j, 4 * k + 1)) * CELL_METERS + motion.acrossMps * time;
  const seed = hash(i, j, 4 * k + 2);
  if (motion.fallMps <= 0) {
    out.up = seed * height;
    out.picture = 0;
    return out;
  }
  const falling = height / motion.fallMps,
    cycle = falling + (pictures - 1) * landingFrameSeconds;
  const phase = wrap(seed * cycle + time, cycle);
  const landed = phase >= falling;
  out.up = landed ? 0 : height - motion.fallMps * phase;
  out.picture = landed ? 1 + Math.min(pictures - 2, Math.floor((phase - falling) / landingFrameSeconds)) : 0;
  return out;
}

/** How many particles cell `(i, j)` holds: `PER_CELL`, its fraction by chance. */
const particlesIn = (i: number, j: number) => Math.floor(PER_CELL) + (hash(i, j, -1) < PER_CELL % 1 ? 1 : 0);

const spriteOf = oncePer(({ asset, palette }: CourseSpriteResource) => createSpritePalette(asset.image, palette));

/** The weather stretches held by `occurrences`, cut to the stations from `from` to `to`, in order and apart. */
function stretchesWithin(occurrences: readonly RouteOccurrence[], from: number, to: number): RouteStretch[] {
  return occurrences
    .flatMap((occurrence) =>
      occurrence.section.appearance.weather.map(({ stretch, pictures }) => ({
        start: Math.max(from, routePosition(occurrence, stretch.start, 0).s),
        end: Math.min(to, routePosition(occurrence, stretch.end, 0).s),
        motion: WEATHER_MOTION[stretch.falling][stretch.wind],
        pictures: pictures.map(spriteOf),
      })),
    )
    .filter(({ start, end }) => start < end);
}

/**
 * The weather's particles ([Weather](../../docs/specifications/content-and-gameplay.md#weather)), owned by the observer
 * like its puffs. Particles fill the volume about the camera everywhere, each fixed in the world but for its fall and
 * the wind, and are drawn where they lie in a weather stretch, in its pictures and by its motion: so a stretch's
 * particles come and go as the volume enters and leaves it, and come from ahead as the car drives on. Each fixed step
 * `advance` moves time on; `sprites` gives the frame's particles: those of each stretch the camera sees, cell by cell
 * (`weatherParticle`). The same run draws the same particles.
 */
export function createWeather() {
  let time = 0;
  const sprites: CourseSprite[] = [];
  const pool: CourseSprite[] = [];
  const particle: WeatherParticle = { along: 0, across: 0, up: 0, picture: 0 };
  const projection = { s: 0, l: 0, inDomain: false },
    workspace = createPlanProjectionWorkspace(),
    sample = createPlanCoordinateSample(),
    point = { x: 0, z: 0 };

  return Object.freeze({
    /** One fixed step: time moves on. */
    advance() {
      time += SIM_DT;
    },
    /** Every particle `camera` sees this frame, in the air or landing, casting no shadow; reused frame to frame. */
    sprites(camera: CameraState, { world, runtime }: WeatherScene): readonly CourseSprite[] {
      sprites.length = 0;
      // What the camera sees: the volume from the camera to `ahead` beyond the player, `side` about its lateral.
      const { ahead, side } = WEATHER_VOLUME;
      const s = cameraRulerStation(camera, camera.s);
      const [from, to] = camera.reversed
        ? [s - cameraDistance(camera) - ahead, s]
        : [s, s + cameraDistance(camera) + ahead];
      const stretches = stretchesWithin(runtime.route.occurrences, from, to);
      if (stretches.length === 0) return sprites;
      point.x = camera.x;
      point.z = camera.z;
      const l = world.coordinates.locateLocal(point, s, projection, workspace).l,
        [left, right] = [l - side, l + side];
      for (const { start, end, motion, pictures } of stretches) {
        // The wind drives the stretch's cells across.
        const drift = motion.acrossMps * time;
        for (let i = Math.floor(start / CELL_METERS); i * CELL_METERS < end; i++)
          for (let j = Math.floor((left - drift) / CELL_METERS); j * CELL_METERS + drift < right; j++)
            for (let k = 0, count = particlesIn(i, j); k < count; k++) {
              const { along, across, up, picture } = weatherParticle(i, j, k, motion, pictures.length, time, particle);
              if (along < start || along >= end || across < left || across >= right) continue;
              const sprite = (pool[sprites.length] ??= createParticle());
              world.coordinates.toWorld(along, across, sample);
              sprite.x = sample.x;
              sprite.z = sample.z;
              sprite.y = world.height.sample(along) + up;
              sprite.sRender = along;
              sprite.asset = pictures[picture]!;
              sprites.push(sprite);
            }
      }
      return sprites;
    },
  });
}

function createParticle(): CourseSprite {
  return { x: 0, y: 0, z: 0, sRender: 0, asset: null!, shadow: null };
}
