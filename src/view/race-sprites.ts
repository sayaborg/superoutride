import { createVehicleSprites, type VehicleSprites } from './vehicle-sprites.js';
import type { VehicleSpriteSetOf } from '../vehicle/vehicle-sprite-set.js';
import type { CompiledVehicleDefinition } from '../vehicle/definition-document.js';
import type { CompetitorObservation } from '../race/competitor-observation.js';
import type { ContactResponseObservation } from '../race/contact-response.js';
import type { CameraState } from './camera.js';
import type { CourseSprite } from './course-sprite.js';
import { createDynamicVehicleCourseSprite } from './dynamic-vehicle-sprite.js';
import { createPlanCoordinateSample, type PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import type { ProfileReader } from '../course/geometry/profile.js';
import { basePoint, type BasePoint } from './base-point.js';

/** What a drawn vehicle's picture reads of it: a competitor, traffic or a crossing car. */
export type DrawnVehicle = Pick<
  CompetitorObservation,
  | 'id'
  | 'vehicleId'
  | 'color'
  | 'contactResponse'
  | 'course'
  | 'renderY'
  | 'x'
  | 'z'
  | 'yaw'
  | 'lateralAcceleration'
  | 'brakeLampOn'
>;

/** The course the vehicles are drawn on: its road, and the light at a route station. */
interface RaceScenery {
  readonly world: { readonly coordinates: PlanCoordinateReader; readonly height: Pick<ProfileReader, 'sample'> };
  readonly lightAt: (s: number) => number;
}

/**
 * Observer-owned sprite assembly over borrowed, camera-independent competitor observations. Each competitor is
 * drawn from its own vehicle's sprite set (`setOf`) in its observed color, bound once per vehicle and color on first use,
 * in the light of its place, standing at its base point on the scene's route coordinates and seen from the camera's direction of view to it, its
 * shadow on the ground beneath that point. Each keeps its previous frame's yaw image near that image's sector. A stopped competitor is drawn where `shows` its contact response (its explosion's
 * frames that draw it standing).
 */
export function createRaceSprites(
  vehicles: readonly CompiledVehicleDefinition[],
  setOf: VehicleSpriteSetOf,
  shows: (response: ContactResponseObservation) => boolean,
) {
  const sprites: CourseSprite[] = [];
  const bound = new Map<string, VehicleSprites>();
  const spritesOf = (vehicleId: string, color: string) => {
    const key = `${vehicleId}\u0000${color}`;
    let pictures = bound.get(key);
    if (!pictures) {
      const vehicle = vehicles.find((v) => v.compiledVehicle.id === vehicleId);
      if (!vehicle) throw new Error(`No sprite set for vehicle ${vehicleId}`);
      bound.set(key, (pictures = createVehicleSprites(setOf(vehicle.spriteSet.id), color)));
    }
    return pictures;
  };
  const base: BasePoint = { x: 0, y: 0, z: 0, s: 0 },
    sample = createPlanCoordinateSample();
  // Each drawn competitor's shadow place, beneath its base point, reused frame to frame.
  const places: { s: number; l: number; raise: number }[] = [];
  // Each competitor's yaw image in the previous frame, held near its sector; only the previous frame's are kept.
  let held = new Map<string, number>(),
    shown = new Map<string, number>();
  return (actors: readonly DrawnVehicle[], camera: CameraState, { world, lightAt }: RaceScenery) => {
    sprites.length = 0;
    [held, shown] = [shown, held];
    shown.clear();
    for (const actor of actors) {
      if (!shows(actor.contactResponse)) continue;
      basePoint(world.coordinates, actor, base, sample);
      const place = (places[sprites.length] ??= { s: 0, l: 0, raise: 0 });
      place.s = actor.course.s;
      place.l = actor.course.l;
      place.raise = base.y - world.height.sample(place.s);
      const { sprite, yawIndex } = createDynamicVehicleCourseSprite(
        actor.id,
        world.coordinates,
        actor,
        base,
        place,
        camera,
        spritesOf(actor.vehicleId, actor.color)(actor.brakeLampOn, lightAt(actor.course.s)),
        held.get(actor.id),
      );
      shown.set(actor.id, yawIndex);
      sprites.push(sprite);
    }
    return sprites;
  };
}
