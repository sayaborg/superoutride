import type { CourseSpriteResource } from '../course/course-appearance.js';
import type { WeatherFalling, WeatherWind } from '../course/course-document.js';
import type { RouteOccurrence } from '../course/course-route.js';
import { routePosition } from '../course/course-route.js';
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

/**
 * The weather's particles ([Weather](../../docs/content-and-gameplay.md#weather)), owned by the observer like its puffs.
 * Particles fill the volume about the camera everywhere, each fixed in the world but for its fall and the wind, and
 * are drawn where they lie in a weather stretch, in its pictures and by its motion: so a stretch's particles come and go
 * as the volume enters and leaves it, and come from ahead as the car drives on. Each fixed step `advance` moves time on;
 * `sprites` gives the frame's particles: first what the camera sees (the volume's stations and lateral, the stretches
 * within it and their winds), then each particle there (`weatherParticle`). The same run draws the same particles.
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
  // The wind speeds of the stretches in view, each a field of cells of its own.
  const winds: number[] = [];
  const sprites: CourseSprite[] = [];
  const pool: CourseSprite[] = [];
  const particle: WeatherParticle = { along: 0, across: 0, up: 0, picture: 0 };
  const projection = { s: 0, l: 0, inDomain: false },
    workspace = createPlanProjectionWorkspace(),
    sample = createPlanCoordinateSample(),
    point = { x: 0, z: 0 };

  /** The route's weather stretches within `[from, to]`, read from the held occurrences, and their winds. */
  const readStretches = (occurrences: readonly RouteOccurrence[], from: number, to: number) => {
    stretches.length = 0;
    winds.length = 0;
    for (const occurrence of occurrences) {
      if (occurrence.end < from || occurrence.start > to) continue;
      for (const { stretch, pictures } of occurrence.section.appearance.weather) {
        const start = routePosition(occurrence, stretch.start, 0).s,
          end = routePosition(occurrence, stretch.end, 0).s;
        if (end < from || start > to) continue;
        const motion = WEATHER_MOTION[stretch.falling][stretch.wind];
        stretches.push({ start, end, motion, pictures: pictures.map(asset) });
        if (!winds.includes(motion.acrossMps)) winds.push(motion.acrossMps);
      }
    }
  };
  const stretchAt = (along: number) => stretches.find((t) => along >= t.start && along < t.end);

  return Object.freeze({
    /** One fixed step: time moves on. */
    advance() {
      time += SIM_DT;
    },
    /** Every particle `camera` sees this frame, in the air or landing, casting no shadow; reused frame to frame. */
    sprites(camera: CameraState, scene: WeatherScene): readonly CourseSprite[] {
      sprites.length = 0;
      // What the camera sees: the volume from the camera to `ahead` beyond the player, `side` about its lateral.
      const { ahead, side, height } = WEATHER_VOLUME;
      const s = cameraRulerStation(camera, camera.s);
      const player = camera.reversed ? s - cameraDistance(camera) : s + cameraDistance(camera);
      const [from, to] = camera.reversed ? [player - ahead, s] : [s, player + ahead];
      readStretches(scene.runtime.route.occurrences, from, to);
      if (stretches.length === 0) return sprites;
      point.x = camera.x;
      point.z = camera.z;
      const l = scene.world.coordinates.locateLocal(point, s, projection, workspace).l;
      // Every cell holds as many particles as the densest weather's volume, the fraction by chance; a stretch keeps its
      // share of them. The wind drives each field of cells across, each speed its own, so a particle comes and goes
      // only at the volume's sides, and at a stretch's ends, which its place along the road never crosses.
      const expected = (DENSEST * CELL_METERS * CELL_METERS * height) / 1000;
      let used = 0;
      for (const acrossMps of winds) {
        const drift = acrossMps * time;
        for (let i = Math.floor(from / CELL_METERS); i * CELL_METERS < to; i++)
          for (let j = Math.floor((l - side - drift) / CELL_METERS); j * CELL_METERS + drift < l + side; j++) {
            const count = Math.floor(expected) + (hash(i, j, -1) < expected % 1 ? 1 : 0);
            for (let k = 0; k < count; k++) {
              const along = (i + hash(i, j, 4 * k)) * CELL_METERS;
              if (along < from || along >= to) continue;
              const stretch = stretchAt(along);
              if (!stretch || stretch.motion.acrossMps !== acrossMps) continue;
              if (hash(i, j, 4 * k + 3) * DENSEST >= stretch.motion.perThousandCubicMetres) continue;
              weatherParticle(i, j, k, stretch.motion, stretch.pictures.length, time, particle);
              if (particle.across < l - side || particle.across >= l + side) continue;
              const sprite = pool[used] ?? (pool[used] = createParticle());
              used++;
              scene.world.coordinates.toWorld(along, particle.across, sample);
              sprite.x = sample.x;
              sprite.z = sample.z;
              sprite.y = scene.world.height.sample(along) + particle.up;
              sprite.sRender = along;
              sprite.asset = stretch.pictures[particle.picture]!;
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
