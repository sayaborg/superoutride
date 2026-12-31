import { createPlanCoordinateSample } from '../../src/course/geometry/plan-coordinate.js';
import { courseBoundaryAt } from '../../src/course/course-boundaries.js';
import type { CompiledCourse } from '../../src/course/compiler/compiled-course.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { createVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { createRenderMeasurements, type RenderMeasurements } from '../../src/view/renderer.js';
import { createCameraRig, updateCamera } from '../../src/view/camera.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { createLogicalFrame } from '../../src/view/display-scale.js';
import { createVehicleSprites } from '../../src/view/vehicle-sprites.js';
import { requireInput } from './authoring-error.js';
import type { RunInputs } from './compile-content.js';

/**
 * Views of a compiled course for its authors, free of Node and the DOM: a Section's numeric report and the game's
 * frame at a position. The course command writes them as files. Arguments outside their domain throw a `RangeError`.
 */

type CompiledSection = CompiledCourse['sections'][number];

export interface CourseReport {
  course: string;
  section: string;
  lengthMeters: number;
  identity: CompiledCourse['identity'];
  boundaries: string[];
  samples: {
    s: number;
    curvaturePerMeter: number;
    heightMeters: number;
    x: number;
    z: number;
    boundaries: (number | null)[];
  }[];
  sprites: { s: number; l: number; asset: string }[];
  environments: { s: number; name: string }[];
  segments: { index: number; curvature: number; start: number; end: number }[];
}

/** Stations at most a report samples regularly. */
const REPORT_STATIONS = 4096;

/**
 * The stations from `start` to `end` every `step` metres, at most `most`: `start` is the first, `end` the last where the steps come to it
 * within their arithmetic, and none lies past it.
 */
export function regularStations(start: number, end: number, step: number, most: number): number[] {
  const steps = (end - start) / step,
    whole = Math.floor(steps + 1e-9);
  requireInput(
    whole < most,
    '/arguments/--step',
    `At most ${most} stations: from ${start} to ${end} m every ${step} m`,
  );
  return Array.from({ length: whole + 1 }, (_, i) =>
    i > 0 && i === whole && steps - whole <= 1e-9 ? end : start + i * step,
  );
}

/**
 * A Section's numeric report: plan position, curvature, height and every Boundary's lateral position at each `step`
 * metres and at every geometry, height and Boundary knot station; its sprites, environments and plan segments.
 */
export function courseReport(course: CompiledCourse, section: CompiledSection, step = 10): CourseReport {
  if (!(step >= 0.01 && step <= 100000)) throw new RangeError('Report step must be 0.01 to 100000 m');
  const length = section.coordinates.domain.end;
  const stations = [
    ...new Set([
      ...regularStations(0, length, step, REPORT_STATIONS),
      length,
      ...section.height.knots.map((n) => n.s),
      ...section.segments.flatMap((p) => [p.sStart, p.sEnd]),
      ...section.height.knots.flatMap((n) => [n.s - n.curveLength / 2, n.s + n.curveLength / 2]),
      ...section.boundaries.flatMap((b) => b.vertices.map((k) => k.at.s)),
    ]),
  ].sort((a, b) => a - b);
  const metric = { curvature: 0, offsetMetric: 1 };
  const samples = stations.map((s) => {
    const world = section.coordinates.toWorld(s, 0, createPlanCoordinateSample());
    return {
      s,
      curvaturePerMeter: section.coordinates.metricsAt(s, 0, metric).curvature,
      heightMeters: section.height.sample(s),
      x: world.x,
      z: world.z,
      boundaries: section.boundaries.map((b) =>
        s < b.vertices[0]!.at.s || s > b.vertices.at(-1)!.at.s ? null : courseBoundaryAt(b, s),
      ),
    };
  });
  return {
    course: course.id,
    section: section.id,
    lengthMeters: length,
    identity: course.identity,
    boundaries: section.boundaries.map((b) => b.id),
    samples,
    sprites: section.appearance.sprites.map((p) => ({
      s: p.at.s,
      l: p.l,
      asset: p.instance.asset.image.name,
    })),
    environments: section.appearance.environments.map((e) => ({ s: e.at.s, name: e.name })),
    segments: section.segments.map((p) => ({ index: p.index, curvature: p.curvature, start: p.sStart, end: p.sEnd })),
  };
}

/** One rendered frame: the logical frame's RGB555 pixels and where the vehicle stood. */
export interface CourseFrame {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint16Array;
  readonly section: string;
  readonly s: number;
  readonly l: number;
  readonly vehicle: string;
  readonly stats: RenderMeasurements;
}

/**
 * The game's frame of a Section through the product scene and renderer: a catalog vehicle (the first unless named)
 * standing at rest at a position, the camera behind it, with what stands at the GOAL alone. One renderer draws any number of positions on its one scene.
 */
export function createCourseFrameRenderer(
  content: Pick<RunInputs, 'definitions' | 'sprites'>,
  course: CompiledCourse,
  section: CompiledSection,
  { vehicle: vehicleId }: { readonly vehicle?: string } = {},
) {
  const { definitions } = content;
  const entry = vehicleId
    ? definitions.vehicles.find((e) => e.compiledVehicle.id === vehicleId)
    : definitions.vehicles[0];
  if (!entry) throw new RangeError('Unknown vehicle');
  const sprites = createVehicleSprites(content.sprites.sets[entry.spriteSet.id]!, entry.listing.visuals.palette);
  const scene = createCourseScene(section, course.gates, definitions.vehicles, 0);
  return {
    render(s: number, l: number): CourseFrame {
      if (!(s >= 0 && s <= section.coordinates.domain.end)) throw new RangeError('s is outside the Section');
      if (!(l >= -1000 && l <= 1000)) throw new RangeError('l must be -1000 to 1000 m');
      const vehicle = createVehicle(
        createVehicleModel(createRunVehicle(entry, definitions.driving), SIM_DT),
        scene.world,
        { s, l, initialSpeed: 0 },
      );
      // At rest both camera yaw sources take the body's heading.
      const camera = updateCamera(createCameraRig(), scene.world, vehicle, CAMERA_DEFINITION, 'FACING'),
        target = createLogicalFrame();
      const stats = createRenderMeasurements();
      const player = { vehicle, set: sprites(false, scene.lightAt(vehicle.course.s)) };
      scene.render(target, player, camera, [], [], [], stats);
      return {
        width: target.width,
        height: target.height,
        pixels: target.pixels,
        section: section.id,
        s: vehicle.course.s,
        l: vehicle.course.l,
        vehicle: entry.compiledVehicle.id,
        stats,
      };
    },
  };
}
