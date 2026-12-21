import type {
  CompiledPuffs,
  PuffDocument,
  PuffEvent,
  PuffGroundRecord,
  PuffKindRecord,
  PuffThrowRecord,
} from '../content/puff-catalog.js';
import { fly, type FlyingPoint } from '../core/flight.js';
import { createPlanCoordinateSample, createPlanProjectionWorkspace } from '../course/geometry/plan-coordinate.js';
import type { PlanCoordinateReader } from '../course/geometry/plan-coordinate.js';
import type { ProfileReader } from '../course/geometry/profile.js';
import { TREAD_TIRE_WIDTH, treadDepth, type SurfaceMaterial } from '../course/surface-material.js';
import type { CourseTread } from '../course/course-treads.js';
import { puffPictures, type PuffPictureSize } from '../image/puff-pictures.js';
import { createSpriteColors, type CourseImage } from '../image/sprite.js';
import type { CompetitorObservation } from '../race/competitor-observation.js';
import { SIM_DT } from '../race/fixed-step.js';
import type { CompiledVehicleDefinition } from '../vehicle/definition-document.js';
import { RENDER_FAR_DEPTH_METERS, RENDER_NEAR_DEPTH_METERS, type CameraState } from './camera.js';
import type { CourseSprite } from './course-sprite.js';

/** The most puffs alive at once, an author's value for performance; a new puff replaces the oldest beyond it. */
export const PUFF_LIMIT = 256;

/** One puff: a flying point on the Route, whether it has landed, its age and its look. */
interface Puff extends FlyingPoint {
  landed: boolean;
  age: number;
  kind: PuffKindRecord;
  sizes: readonly PuffPictureSize[];
  /** The palette its pictures take: transparent, then its one color. */
  colors: readonly number[];
  /** Its birth's order, which turns its shapes. */
  serial: number;
  sprite: CourseSprite;
}

/** One vehicle's carried fractions of a puff per rubbing contact and its exhaust's state. */
interface VehicleState {
  /** Each rear tire's carried fraction, left then right (one for a single track). */
  tires: number[];
  bottom: number;
  wall: number;
  afterfire: number;
  fuelCut: boolean;
}

/** The scene a step reads: the Route's coordinates, height and ground, its resident window, and a station's depth. */
interface PuffScene {
  readonly world: {
    readonly coordinates: PlanCoordinateReader;
    readonly height: ProfileReader;
    readonly surfaces: {
      sample(s: number, l: number): SurfaceMaterial | null;
      tread(s: number, l: number): CourseTread | null;
    };
  };
  readonly runtime: { readonly window: { at(s: number): unknown } };
  depth(camera: CameraState, s: number): number;
  /** The ground's drawn color at a route point (RGB555), -1 where it is transparent. */
  groundColor(s: number, l: number): number;
}

/**
 * The puffs vehicles throw ([Puffs](../../docs/puffs.md)), owned by the observer like its vehicle sprites.
 * Each fixed step `advance` flies every puff, then each vehicle within the drawing depth throws, from its rear alone:
 * from the work its rubbing contacts lost (its rear tire on the ground, its body bottoming on the ground and rubbing on
 * walls), one puff per whole work per puff carried, and one puff per event (`event`). On hard ground and on a wall the
 * touching side wears and throws its kind in its own color; soft ground throws its own kind in its drawn color. It reads the records of
 * `records` at that step; `sprites` gives every puff's picture for the frame, the size nearest its diameter in its color,
 * of the pictures baked from its kind's record.
 * It draws no randomness.
 */
export function createPuffs(
  puffs: CompiledPuffs,
  vehicles: readonly CompiledVehicleDefinition[],
  records: () => PuffDocument = () => puffs.source,
) {
  // The records each step throws with: the delivered document's, or DEV's; a puff keeps its kind's as it was thrown.
  let document = puffs.source;
  const compiled = new Map(vehicles.map((vehicle) => [vehicle.compiledVehicle.id, vehicle.compiledVehicle]));
  // Live puffs from the oldest; spent ones wait in the pool.
  const live: Puff[] = [],
    pool: Puff[] = [];
  let births = 0;
  // How many more puffs the open step may throw: no more than the live puffs hold, since any more would only replace
  // the step's own. What a step carries past it is let go, so every step's work is bounded whatever the records say.
  let room = 0;
  // The whole puffs of `carried` a step throws.
  const throws = (carried: number) => Math.min(Math.floor(carried), room);
  let states = new Map<string, VehicleState>(),
    seen = new Map<string, VehicleState>();
  const projection = { s: 0, l: 0, inDomain: false },
    workspace = createPlanProjectionWorkspace(),
    sample = createPlanCoordinateSample(),
    point = { x: 0, z: 0 };
  // Each color's palette, and each picture in each, resolved once on first use.
  const palettes = new Map<number, readonly number[]>();
  const paletteOf = (color: number) => {
    let palette = palettes.get(color);
    if (!palette) palettes.set(color, (palette = Object.freeze([0, color, ...Array<number>(14).fill(0)])));
    return palette;
  };
  const colored = new Map<CourseImage, Map<readonly number[], CourseImage>>();
  const inColors = (asset: CourseImage, colors: readonly number[]) => {
    let byColors = colored.get(asset);
    if (!byColors) colored.set(asset, (byColors = new Map()));
    let resolved = byColors.get(colors);
    if (!resolved) byColors.set(colors, (resolved = createSpriteColors(asset, colors)));
    return resolved;
  };
  const sprites: CourseSprite[] = [];

  /**
   * Throw one puff of `kind` from the world point (`x`, `z`) near `actor`, `lift` above the road, with the world
   * velocity (`velocityX`, `velocityY`, `velocityZ`): in `color`, or the ground's there when null, where the ground is
   * drawn, and none where it is transparent or off the resident Route; taken toward white when it is `ground` flying.
   */
  const throwAt = (
    actor: CompetitorObservation,
    scene: PuffScene,
    kind: string,
    color: number | null,
    ground: boolean,
    x: number,
    z: number,
    lift: number,
    velocityX: number,
    velocityY: number,
    velocityZ: number,
  ) => {
    if (room === 0) return;
    room -= 1;
    point.x = x;
    point.z = z;
    const { world } = scene;
    const { s, l, inDomain } = world.coordinates.locateLocal(point, actor.course.s, projection, workspace);
    if (!inDomain || !scene.runtime.window.at(s)) return;
    const picked = color ?? scene.groundColor(s, l);
    if (picked < 0) return;
    const drawn = ground ? towardWhite(picked, document.groundTowardWhite) : picked;
    const routeHeading = world.coordinates.toWorld(s, l, sample).heading;
    const puff = live.length < PUFF_LIMIT ? (pool.pop() ?? createPuff()) : live.shift()!;
    puff.s = s;
    puff.l = l;
    puff.y = world.height.sample(s) + lift;
    puff.speedS = velocityX * Math.sin(routeHeading) + velocityZ * Math.cos(routeHeading);
    puff.speedL = velocityX * Math.cos(routeHeading) - velocityZ * Math.sin(routeHeading);
    puff.speedY = velocityY;
    puff.landed = false;
    puff.age = 0;
    puff.kind = document.kinds[kind]!;
    puff.sizes = puffPictures(kind, puff.kind);
    puff.colors = paletteOf(drawn);
    puff.serial = births++;
    live.push(puff);
  };

  /**
   * What wears where the ground at the route point nearest the world point (`x`, `z`) is, a tread's where one lies: its
   * soft ground's record, the touching side's on hard ground, or null where there is no ground. `soft` tells which.
   */
  const wearing = (actor: CompetitorObservation, scene: PuffScene, x: number, z: number, side: 'tire' | 'body') => {
    point.x = x;
    point.z = z;
    const { s, l, inDomain } = scene.world.coordinates.locateLocal(point, actor.course.s, projection, workspace);
    const tread = inDomain ? scene.world.surfaces.tread(s, l) : null;
    const material = tread ? tread.material : inDomain ? scene.world.surfaces.sample(s, l) : null;
    if (!material) return null;
    const soft = document.surfaces[material.id] ?? null;
    return { material, tread, soft: soft !== null, record: (soft ?? document.sides[side]) as PuffThrowRecord };
  };

  /** One vehicle's rubbing and exhaust over a step, at its rear. */
  const throwFrom = (actor: CompetitorObservation, scene: PuffScene, state: VehicleState) => {
    const vehicle = compiled.get(actor.vehicleId)!;
    const sinYaw = Math.sin(actor.yaw),
      cosYaw = Math.cos(actor.yaw);
    // A point `forward` along the body and `lateral` to its right.
    const atX = (forward: number, lateral: number) => actor.x + sinYaw * forward + cosYaw * lateral;
    const atZ = (forward: number, lateral: number) => actor.z + cosYaw * forward - sinYaw * lateral;
    // The body's rear end, its overhangs taken as equal: half its length behind the middle of its axles.
    const rearEnd = (vehicle.frontAxle - vehicle.rearAxle) / 2 - vehicle.overallLength / 2;

    // The rear tires, each at its place across the rear track, one alone for a single track: each its share of the
    // rear's sliding work, and on soft ground of its rolling resistance's, and on a tread the layer it pushes aside, the
    // mass `ρ w d v` a second.
    const tire = actor.tires.rear;
    const radius = vehicle.rearStation.rollingRadius;
    const tires = vehicle.rearTrack > 0 ? 2 : 1;
    const tireSpeed = Math.hypot(tire.longitudinalVelocity, tire.lateralVelocity);
    for (let i = 0; i < tires; i++) {
      const lateral = tires === 2 ? ((2 * i - 1) * vehicle.rearTrack) / 2 : 0;
      const x = atX(-vehicle.rearAxle, lateral),
        z = atZ(-vehicle.rearAxle, lateral);
      const patch = wearing(actor, scene, x, z, 'tire');
      if (!patch) continue;
      const rolling = patch.soft ? patch.material.rollingResistance * tire.load * Math.abs(tire.wheelSpeed) : 0;
      const pushed =
        patch.tread && patch.soft
          ? (patch.material.density ?? 0) * TREAD_TIRE_WIDTH * treadDepth(patch.material) * tireSpeed
          : 0;
      state.tires[i]! +=
        ((tire.slidingPower + rolling) * SIM_DT) / tires / patch.record.joulesPerPuff +
        (pushed > 0 ? (pushed * SIM_DT) / (patch.record as PuffGroundRecord).kilogramsPerPuff : 0);
      const kind = document.kinds[patch.record.kind]!;
      const release = (kind.releaseDegrees * Math.PI) / 180;
      // The tread leaves the patch turned `release` past it, behind the patch for a wheel turning forward, with its
      // velocity in the wheel's frame (forward, right, up).
      const behind = -Math.sign(tire.wheelSpeed) * radius * Math.sin(release);
      const along = tire.longitudinalVelocity - tire.wheelSpeed * Math.cos(release),
        across = tire.lateralVelocity;
      // What flies is the worn side's color, or the ground's: a tread's picture's where one lies.
      const color = patch.soft ? (patch.tread?.color ?? null) : (kind.color ?? null);
      const thrown = throws(state.tires[i]!);
      state.tires[i]! %= 1;
      for (let k = thrown; k > 0; k--)
        throwAt(
          actor,
          scene,
          patch.record.kind,
          color,
          patch.soft,
          atX(-vehicle.rearAxle + behind, lateral),
          atZ(-vehicle.rearAxle + behind, lateral),
          radius * (1 - Math.cos(release)),
          sinYaw * along + cosYaw * across,
          Math.abs(tire.wheelSpeed) * Math.sin(release),
          cosYaw * along - sinYaw * across,
        );
    }
    // The body: bottoming at its rear end's middle on the ground, rubbing a wall at its rear corner on the wall's side,
    // each thrown from the road's height with the body's velocity over the ground, turned `releaseDegrees` up, as the
    // tread's is. What flies is the rubbed face's: the ground's where it bottoms, and a wall, which has no material, is
    // hard, so the body wears on it.
    const speed = Math.hypot(actor.longitudinalSpeed, actor.lateralSpeed);
    const body = (
      carried: 'bottom' | 'wall',
      work: number,
      lateral: number,
      rubbed: (x: number, z: number) => { readonly soft: boolean; readonly record: PuffThrowRecord } | null,
    ) => {
      const x = atX(rearEnd, lateral),
        z = atZ(rearEnd, lateral);
      const face = rubbed(x, z);
      if (!face) return;
      state[carried] += work / face.record.joulesPerPuff;
      const kind = document.kinds[face.record.kind]!;
      const color = face.soft ? null : (kind.color ?? null);
      const release = (kind.releaseDegrees * Math.PI) / 180;
      const along = actor.longitudinalSpeed * Math.cos(release),
        across = actor.lateralSpeed * Math.cos(release);
      const thrown = throws(state[carried]);
      state[carried] %= 1;
      for (let k = thrown; k > 0; k--)
        throwAt(
          actor,
          scene,
          face.record.kind,
          color,
          face.soft,
          x,
          z,
          0,
          sinYaw * along + cosYaw * across,
          speed * Math.sin(release),
          cosYaw * along - sinYaw * across,
        );
    };
    body('bottom', actor.rubs.bottom, 0, (x, z) => wearing(actor, scene, x, z, 'body'));
    body('wall', actor.rubs.wall, (actor.rubs.wallSide * vehicle.overallWidth) / 2, () => ({
      soft: false,
      record: document.sides.body,
    }));
  };

  /** One puff of `event`'s kind from `actor`: at its rear end's middle, its rear wheel's radius up, with its velocity. */
  const event = (actor: CompetitorObservation, scene: PuffScene, name: PuffEvent) => {
    const vehicle = compiled.get(actor.vehicleId)!;
    const kind = document.events[name].kind;
    const sinYaw = Math.sin(actor.yaw),
      cosYaw = Math.cos(actor.yaw);
    const rearEnd = (vehicle.frontAxle - vehicle.rearAxle) / 2 - vehicle.overallLength / 2;
    throwAt(
      actor,
      scene,
      kind,
      document.kinds[kind]!.color!,
      false,
      actor.x + sinYaw * rearEnd,
      actor.z + cosYaw * rearEnd,
      vehicle.rearStation.rollingRadius,
      sinYaw * actor.longitudinalSpeed + cosYaw * actor.lateralSpeed,
      0,
      cosYaw * actor.longitudinalSpeed - sinYaw * actor.lateralSpeed,
    );
  };

  return Object.freeze({
    /** The puffs alive. */
    get count() {
      return live.length;
    },
    /**
     * One fixed step: every puff flies, landing on the road where it reaches it, grows older and ends at the end of its
     * life or off the resident Route; then every vehicle of `actors` whose route position lies within the drawing
     * depth of `camera` throws its new puffs. A vehicle's exhaust throws one flame per afterfire and one as its fuel is
     * cut; one first seen throws none for what it did before.
     */
    advance(actors: readonly CompetitorObservation[], camera: CameraState, scene: PuffScene) {
      const ground = (s: number) => scene.world.height.sample(s);
      let kept = 0;
      for (const puff of live) {
        if (!puff.landed) puff.landed = fly(puff, SIM_DT, airOf(puff.kind), ground);
        puff.age += SIM_DT;
        if (puff.age >= puff.kind.lifeSeconds || !scene.runtime.window.at(puff.s)) pool.push(puff);
        else live[kept++] = puff;
      }
      live.length = kept;
      room = PUFF_LIMIT;
      document = records();
      [states, seen] = [seen, states];
      seen.clear();
      for (const actor of actors) {
        const { afterfire, fuelCut } = actor.powertrain;
        const state = states.get(actor.id) ?? { tires: [0, 0], bottom: 0, wall: 0, afterfire, fuelCut };
        seen.set(actor.id, state);
        const fires = afterfire - state.afterfire + (fuelCut && !state.fuelCut ? 1 : 0);
        state.afterfire = afterfire;
        state.fuelCut = fuelCut;
        const depth = scene.depth(camera, actor.course.s);
        if (depth < RENDER_NEAR_DEPTH_METERS || depth > RENDER_FAR_DEPTH_METERS) continue;
        throwFrom(actor, scene, state);
        for (let k = throws(fires); k > 0; k--) event(actor, scene, 'exhaust');
      }
    },
    /** Every puff's picture this frame, standing at its base point and casting no shadow; reused frame to frame. */
    sprites(coordinates: PlanCoordinateReader): readonly CourseSprite[] {
      sprites.length = 0;
      for (const puff of live) {
        const diameter = puff.kind.startDiameterMeters + puff.kind.growthMps * puff.age;
        const size = nearestSize(puff.sizes, diameter);
        const position = coordinates.toWorld(puff.s, puff.l, sample);
        const sprite = puff.sprite;
        sprite.x = position.x;
        sprite.y = puff.y;
        sprite.z = position.z;
        sprite.sRender = puff.s;
        sprite.asset = inColors(size.shapes[puff.serial % size.shapes.length]!, puff.colors);
        sprites.push(sprite);
      }
      return sprites;
    },
  });
}

/**
 * The RGB555 color `rgb555` taken the share `m` of the way to white, channel by channel: `c + (31 − c) m`, rounded. Its
 * hue stays; it grows lighter and paler, as fine flying grains scatter light.
 */
function towardWhite(rgb555: number, m: number): number {
  let out = 0;
  for (const shift of [10, 5, 0]) {
    const c = (rgb555 >> shift) & 31;
    out |= Math.round(c + (31 - c) * m) << shift;
  }
  return out;
}

/** A kind's air: still air holds it over its response and pulls it toward its settling speed. */
const airs = new WeakMap<PuffKindRecord, { holdSeconds: number; pullMps2: number }>();
function airOf(kind: PuffKindRecord) {
  let air = airs.get(kind);
  if (!air)
    airs.set(kind, (air = { holdSeconds: kind.responseSeconds, pullMps2: kind.riseMps / kind.responseSeconds }));
  return air;
}

function createPuff(): Puff {
  return {
    s: 0,
    l: 0,
    y: 0,
    speedS: 0,
    speedL: 0,
    speedY: 0,
    landed: false,
    age: 0,
    kind: null!,
    sizes: [],
    colors: [],
    serial: 0,
    sprite: { name: 'puff', x: 0, y: 0, z: 0, sRender: 0, asset: null!, shadow: null },
  };
}

/** The size whose diameter is nearest `diameter` by ratio; beyond the ends, the end's. */
function nearestSize(sizes: readonly PuffPictureSize[], diameter: number): PuffPictureSize {
  let best = sizes[0]!;
  for (const size of sizes)
    if (Math.abs(Math.log(size.diameterMeters / diameter)) < Math.abs(Math.log(best.diameterMeters / diameter)))
      best = size;
  return best;
}
