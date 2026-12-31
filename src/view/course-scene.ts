import { SIM_DT } from '../race/fixed-step.js';
import { vehicleSpriteYaw } from './dynamic-vehicle-sprite.js';
import { createCourseRouteVisualReaders } from './course-route-visual-readers.js';
import type { CompiledVehicleDefinition } from '../vehicle/definition-document.js';
import { cameraRulerStation, pseudoDepth } from './projection.js';
import { LOGICAL_HEIGHT } from './display-scale.js';
import { RENDER_NEAR_DEPTH_METERS, RENDER_FAR_DEPTH_METERS } from './camera.js';
import type { CompiledSection } from '../course/compiler/course-graph.js';
import type { CompiledCourse } from '../course/compiler/compiled-course.js';
import { cameraDistance, type CameraState } from './camera.js';
import { CAMERA_DEFINITION } from './camera-definition.js';
import type { VehicleRenderRead } from '../vehicle/physics/vehicle-contract.js';
import { createRenderWorkspace, renderDriving, type RenderMeasurements, type ShownPicture } from './renderer.js';
import type { CoursePictureDrawing, CourseSprite } from './course-sprite.js';
import type { VehicleSpriteImages } from '../vehicle/vehicle-sprite-set.js';
import { createCourseWorld } from '../race/course-world.js';
import type { CourseLoadingWindow } from '../race/loading-coverage.js';
import type { KnockedObjectObservation } from '../race/object-contacts.js';
import { createPlanCoordinateSample } from '../course/geometry/plan-coordinate.js';
import { basePoint, type BaseBody, type BasePoint } from './base-point.js';
import type { CourseWindow } from './background-transition.js';
import { plateStep } from '../image/piece-plates.js';
import { mirrored, reverseCourseView, type CourseView } from './reversed-view.js';
import { createStripRenderMetrics, pointLaterals } from './strip-ground-sampler.js';

/** No ground color: a value above RGB555's 15 bits. */
const NO_GROUND = 0xffff;
/**
 * The scene's loading window: the product camera stands `cameraDistance` behind the player's route position; an
 * onlooker that also looks back sees the drawing depth behind it.
 */
const loadingWindow = (looksBack: boolean): CourseLoadingWindow =>
  Object.freeze({
    cameraDistance: cameraDistance(CAMERA_DEFINITION),
    near: RENDER_NEAR_DEPTH_METERS,
    far: RENDER_FAR_DEPTH_METERS,
    behind: looksBack ? RENDER_FAR_DEPTH_METERS : 0,
  });

/** What is shown in turn, again and again, each for `seconds`. */
interface InTurn<T> {
  readonly seconds: number;
  readonly turn: readonly T[];
}

/**
 * The race's course world plus its rendering, shared by browser, tools, scenarios and smoke checks; `looksBack` when
 * its onlooker has cameras looking back (a watched run's); its course pictures drawn by `coursePictures`, the player's
 * COURSE PICTURES setting, as boards unless it says otherwise. `laps` is the run's, null where it has no GOAL.
 */
export function createCourseScene(
  section: CompiledSection,
  gates: CompiledCourse['gates'],
  vehicles: readonly CompiledVehicleDefinition[],
  laps: number | null = null,
  looksBack = false,
  coursePictures: CoursePictureDrawing = 'BOARD',
) {
  const runtime = createCourseWorld(section, gates, vehicles, loadingWindow(looksBack), laps);
  const rendering = createCourseRouteVisualReaders(runtime.route);
  rendering.read();
  const renderWorkspace = createRenderWorkspace();
  const worldSprites: CourseSprite[] = [];
  const sample = createPlanCoordinateSample();
  // The standing movable placements' pictures at their base points, each with its shadow on the road there; rebuilt with
  // the sprite lists.
  let standingMovables: readonly { readonly key: string; readonly shown: InTurn<CourseSprite> }[] = [];
  const playerBase: BasePoint = { x: 0, y: 0, z: 0, s: 0 },
    playerShadow = { s: 0, l: 0, raise: 0 },
    baseSample = createPlanCoordinateSample();
  let lastRenderData: ReturnType<typeof rendering.read> | null = null;
  let staticSpriteCount = 0;
  /** The fixed steps shown, by which what is shown in turn turns. */
  let steps = 0;
  const now = <T>({ seconds, turn }: InTurn<T>): T => turn[Math.floor((steps * SIM_DT) / seconds) % turn.length]!;
  // The course as a camera reads it, forward and the other way (made when first wanted), for the latest render data,
  // with the terrain's parameters on each ruler; and the static pictures read the other way.
  type Viewed = {
    readonly view: CourseView;
    readonly terrain: Parameters<typeof renderDriving>[1]['terrainParameters'];
  };
  let viewsOf: ReturnType<typeof rendering.read> | null = null,
    forward: Viewed,
    reversed: Viewed | null = null,
    reversedStatic: CourseSprite[] | null = null;
  const viewed = (view: CourseView): Viewed => ({
    view,
    terrain: {
      screenHeight: LOGICAL_HEIGHT,
      dMin: RENDER_NEAR_DEPTH_METERS,
      dMax: RENDER_FAR_DEPTH_METERS,
      height: view.height,
      extent: view.extent,
    },
  });
  // The one choice of ruler: a camera reads the course forward, or the other way when it is reversed.
  const viewFor = (camera: CameraState): Viewed => {
    const renderData = rendering.read();
    if (viewsOf !== renderData) {
      const { coordinates, height } = runtime.readers;
      forward = viewed({
        coordinates,
        height,
        extent: runtime.route,
        ground: renderData.ground,
        windows: renderData.windows,
        skyAt: renderData.skyAt,
        skyYawAt: renderData.skyYawAt,
        picture: (sprite) => sprite,
      });
      [viewsOf, reversed] = [renderData, null];
    }
    return camera.reversed ? (reversed ??= viewed(reverseCourseView(forward.view))) : forward;
  };
  // One ground point's read: its pixel (an RGB555 color cannot be NO_GROUND), its lateral and its measurements.
  const groundPixel = new Uint16Array(1),
    groundMetrics = createStripRenderMetrics();
  // The pictures as the frame's camera reads them, and the windows ahead of the point it follows.
  const seen: CourseSprite[] = [];
  const ahead: CourseWindow[] = [];
  return Object.freeze({
    runtime,
    get world() {
      return runtime.readers;
    },
    /** The light the vehicles are seen in at route station `s`: the color white has in it (RGB555). */
    lightAt(s: number): number {
      return rendering.read().lightAt(s);
    },
    /** One fixed step: what is shown in turn goes on. */
    advance() {
      steps++;
    },
    /** A route station's depth from `camera`, on the ruler it reads the course by. */
    depth(camera: CameraState, s: number) {
      return pseudoDepth(cameraRulerStation(camera, s), camera.s);
    },
    /**
     * The ground's color at route station `s` and lateral `l` (RGB555), read as the ground is drawn at the camera's
     * own depth, so a ground darkening far away gives its near color; -1 where the ground is transparent.
     */
    groundColor(s: number, l: number): number {
      groundPixel[0] = NO_GROUND;
      rendering.read().ground.sampleSpan(groundPixel, 0, 1, s, pointLaterals(l), 0, groundMetrics);
      return groundPixel[0] === NO_GROUND ? -1 : groundPixel[0]!;
    },
    render(
      target: Parameters<typeof renderDriving>[0],
      /**
       * The player the viewer follows and its pictures in its color, lamp state and light; null draws the course without one.
       */
      player: {
        readonly vehicle: VehicleRenderRead & BaseBody;
        readonly set: VehicleSpriteImages;
      } | null,
      camera: CameraState,
      /** Every other vehicle's picture, its shadow place included. */
      vehicles: readonly CourseSprite[],
      /** The other pictures: the puffs'. */
      pictures: readonly CourseSprite[],
      /** The race's knocked movable objects' pieces; every other movable placement stands. */
      knocked: readonly KnockedObjectObservation[],
      /** DEV and tools only: receives the frame's measurements. */
      measurements: RenderMeasurements | null = null,
      /** The ID of a vehicle whose picture's place in the finished frame is returned (`ShownPicture`). */
      watched: string | null = null,
    ): ShownPicture | null {
      const readers = runtime.readers;
      const renderData = rendering.read();
      if (lastRenderData !== renderData) {
        worldSprites.length = 0;
        for (const sprite of renderData.worldSprites) worldSprites.push(sprite);
        staticSpriteCount = worldSprites.length;
        // A movable object's picture stands at its placement, its square's centre.
        standingMovables = renderData.movableSprites.map(({ occurrence, index, shown }) => ({
          key: `${occurrence.ordinal} ${index}`,
          shown,
        }));
        reversedStatic = null;
        lastRenderData = renderData;
      }
      worldSprites.length = staticSpriteCount;
      for (const shown of renderData.cycles) worldSprites.push(now(shown));
      // A knocked object's picture: its placement among its Section's sprites.
      const picture = (k: KnockedObjectObservation) => k.occurrence.section.appearance.objectPictures[k.object]!;
      const down = knocked.length ? new Set(knocked.map((k) => `${k.occurrence.ordinal} ${picture(k)}`)) : null;
      for (const movable of standingMovables) if (!down?.has(movable.key)) worldSprites.push(now(movable.shown));
      for (const k of knocked) {
        if (!runtime.route.at(k.s)) continue;
        const { pieces, whole } = renderData.flownPictures(k.occurrence.section, picture(k));
        // A knocked object's picture stands at its square's centre at its own height, its shadow cast on the road by its
        // raise over the ground there, none once it has landed. A broken piece is a plate, seen at the step nearest its
        // angle to the camera's line of sight: its turn less the camera's elevation over it.
        const { x, z } = readers.coordinates.toWorld(k.s, k.l, sample);
        const elevation = Math.atan2(camera.y - k.y, Math.hypot(x - camera.x, z - camera.z));
        const step = k.turn === null ? now(whole) : pieces[k.piece]![plateStep(k.turn - elevation)]!;
        worldSprites.push({
          x,
          y: k.y,
          z,
          sRender: k.s,
          // A walking point walking back is drawn mirrored.
          asset: k.mirrored ? mirrored(step) : step,
          shadow: { s: k.s, l: k.l, raise: k.y - readers.height.sample(k.s) },
        });
      }
      for (const sprite of pictures) worldSprites.push(sprite);
      const oriented = worldSprites.length;
      for (const sprite of vehicles) worldSprites.push(sprite);
      if (player) {
        playerShadow.s = player.vehicle.course.s;
        playerShadow.l = player.vehicle.course.l;
        playerShadow.raise = player.vehicle.renderY - readers.height.sample(playerShadow.s);
      }
      const { view, terrain } = viewFor(camera);
      // Every picture stands on a reversed camera's ruler, the vehicles' with their own pictures for each direction.
      if (player && camera.reversed) throw new Error('A reversed camera draws the player as any other vehicle');
      let standing: readonly CourseSprite[] = worldSprites;
      if (camera.reversed) {
        reversedStatic ??= worldSprites.slice(0, staticSpriteCount).map((sprite) => view.picture(sprite, false));
        seen.length = 0;
        for (const sprite of reversedStatic) seen.push(sprite);
        for (let i = staticSpriteCount; i < worldSprites.length; i++)
          seen.push(view.picture(worldSprites[i]!, i >= oriented));
        standing = seen;
      }
      // A window is seen through from before its knot: the point the camera follows, which selects the sky.
      ahead.length = 0;
      for (const window of view.windows) if (window.picture.sRender > camera.follows) ahead.push(window);
      return renderDriving(
        target,
        {
          // The sky at the point the camera follows, by its place alone: a still frame shows what a run shows there.
          sky: view.skyAt(camera.follows),
          skyYaw: view.skyYawAt(camera.follows, camera.yaw),
          windows: ahead,
          guide: view,
          camera,
          player: player && {
            vehicle: player.vehicle,
            base: basePoint(readers.coordinates, player.vehicle, playerBase, baseSample),
            relativeYaw: vehicleSpriteYaw(readers.coordinates, player.vehicle, playerBase, camera),
            shadow: playerShadow,
            set: player.set,
          },
          terrainParameters: terrain,
          worldSprites,
          standingSprites: standing,
          coursePictures,
        },
        { ground: view.ground, workspace: renderWorkspace },
        measurements,
        watched,
      );
    },
  });
}
