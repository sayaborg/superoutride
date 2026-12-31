import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readDeliveredContent } from '../tools/node/read-content.ts';
import { loadContactExplosion } from '../src/content/contact-explosion-pictures.js';
import { requireLoaded } from '../src/content/content-load-error.js';
import { loadEngineSounds } from '../src/content/engine-sound-catalog.js';
import { loadDeliveredCourse } from '../src/content/load-delivered-course.js';
import { loadPuffs } from '../src/content/puff-catalog.js';
import { loadMusic } from '../src/content/recording-catalog.js';
import { loadScreenPictures } from '../src/content/screen-picture-catalog.js';
import { loadSeriesCatalog, runsAnyCourse } from '../src/content/series-catalog.js';
import { loadSurfaceMaterials } from '../src/content/surface-material-catalog.js';
import { loadVehicleDefinitions, loadVehicleSpriteSets } from '../src/content/vehicle-catalog.js';
import { READY_SECONDS } from '../src/course/run-rules.js';
import { createCourseRace } from '../src/race/course-race.js';
import { SIM_DT, STEPS_PER_SECOND } from '../src/race/fixed-step.js';
import { prepareRun } from '../src/race/run-preparation.js';
import { planRun } from '../src/race/run-plan.js';
import { DEFAULT_CAMERAS } from '../src/shell/player-record.js';
import { MAXIMUM_VEHICLE_SPEED } from '../src/vehicle/physics/vehicle-definitions.js';
import { CAMERA_DEFINITION } from '../src/view/camera-definition.js';
import { createCameraRig, updateCamera } from '../src/view/camera.js';
import { createContactExplosionSprites, explosionShowsVehicle } from '../src/view/contact-explosion-sprites.js';
import { createCourseScene } from '../src/view/course-scene.js';
import { createLogicalFrame } from '../src/view/display-scale.js';
import { createPuffs, PUFF_LIMIT } from '../src/view/puffs.js';
import { createRaceSprites } from '../src/view/race-sprites.js';
import { TEXT_COLUMNS } from '../src/view/text-layer.js';
import { createVehicleSprites } from '../src/view/vehicle-sprites.js';
import { RENDER_FAR_DEPTH_METERS } from '../src/view/camera.js';

/*
 * The delivered game driven as it is played: a request becomes a run as in the browser (`planRun`, `prepareRun`), the
 * standard driver takes the player's place, and every step is judged by what holds in any run. What is driven is read
 * from the delivered content, so a new vehicle or class is driven without a new test.
 */

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
export const { vehicles, driving } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const sets = await loadVehicleSpriteSets(content);
const explosion = await loadContactExplosion(content);
const puffDocument = await loadPuffs(
  content,
  materials.source.materials.map(({ id }) => id),
);
export const { series, seriesClass } = await loadSeriesCatalog(
  content,
  vehicles,
  await loadScreenPictures(content),
  await loadMusic(content, TEXT_COLUMNS),
);

const LIVE = ['READY', 'RUNNING'];
/** Drives `vehicleId` in a RACE of `runClass` for `seconds` after READY or to its ending; the race as it stands then. */
export async function drive(runClass, vehicleId, seconds) {
  const courseId = runsAnyCourse(runClass) ? 'tsukuba' : runClass.courses[0].course;
  const course = await loadDeliveredCourse(content, courseId, materials);
  const entry = vehicles.find((v) => v.compiledVehicle.id === vehicleId);
  const plan = requireLoaded(planRun({ runClass, vehicleId, color: null }, course, vehicles, runClass.series.id));
  const prepared = await prepareRun(content, { vehicles, driving, materials }, plan);
  const scene = createCourseScene(course.sections[0], course.gates, vehicles, plan.laps);
  const race = createCourseRace({ setup: prepared.resolve(0), runtime: scene.runtime });
  const { coordinates } = scene.world;
  const rig = createCameraRig(),
    frame = createLogicalFrame(),
    puffs = createPuffs(puffDocument, vehicles),
    own = createVehicleSprites(sets[entry.spriteSet.id], entry.listing.visuals.palette),
    shown = (response) => explosionShowsVehicle(explosion.script, response),
    sprites = createRaceSprites(vehicles, (id) => sets[id], shown),
    explosions = createContactExplosionSprites(explosion);
  const trace = createHash('sha256');
  const starts = new Map();
  let traffic = false,
    steps = 0;
  race.start();
  for (let step = 1; step <= (READY_SECONDS + seconds) * STEPS_PER_SECOND; step++) {
    const held = race.outcome.status === 'READY';
    race.advance(null);
    const { player, rivals, traffic: cars, crossings, knocked } = race.observe();
    const others = [...rivals, ...cars];
    const yawSource = DEFAULT_CAMERAS[entry.listing.form];
    const camera = updateCamera(rig, scene.world, player, CAMERA_DEFINITION, yawSource, race.finishAhead);
    puffs.advance([player, ...others], camera, scene);
    traffic ||= cars.length > 0;

    assert.ok(puffs.count <= PUFF_LIMIT, 'more puffs than the limit');
    const drivers = [race.player, ...race.rivals.filter((c) => c.present)];
    for (const { id, actor, body, progress } of drivers) {
      const { x, y, z, yaw, speed } = actor.vehicle;
      assert.ok([x, y, z, yaw, speed].every(Number.isFinite), `${id} is nowhere at step ${step}`);
      trace.update(`${id} ${x} ${y} ${z} ${yaw} ${speed}\n`);
      const last = starts.get(id);
      if (last?.actor === actor && !body.recovered)
        assert.ok(Math.hypot(x - last.x, z - last.z) <= MAXIMUM_VEHICLE_SPEED * SIM_DT, `${id} jumped at step ${step}`);
      // A vehicle drives from GO, or from when it joined.
      starts.set(id, { ...(held || last?.actor !== actor ? { from: progress.s, since: step } : last), actor, x, z });
    }
    // One running as a point goes among no vehicles, and is never seen.
    const points = race.rivals.filter(({ standing }) => standing.kind === 'driving' && standing.point);
    for (const { id, actor } of points)
      assert.ok(
        Math.abs(actor.vehicle.course.s - race.player.actor.vehicle.course.s) > RENDER_FAR_DEPTH_METERS,
        `${id} is seen as a point`,
      );
    const solid = [
      ...drivers.filter((c) => !points.includes(c)).map(({ id, actor }) => ({ id, ...actor })),
      ...race.traffic,
    ];
    for (const [i, a] of solid.entries())
      for (const b of solid.slice(i + 1)) assert.ok(!inside(a, b), `${a.id} drives inside ${b.id} at step ${step}`);

    const ended = !LIVE.includes(race.outcome.status);
    if (ended || step % STEPS_PER_SECOND === 0) {
      frame.pixels.fill(0);
      scene.render(
        frame,
        shown(player.contactResponse)
          ? { vehicle: player, set: own(player.brakeLampOn, scene.lightAt(player.course.s)) }
          : null,
        camera,
        sprites([...others, ...crossings], camera, scene),
        [...puffs.sprites(coordinates), ...explosions([player, ...others], coordinates)],
        knocked,
      );
      assert.ok(
        frame.pixels.some((pixel) => pixel !== 0),
        `nothing was drawn at step ${step}`,
      );
    }
    steps = step;
    if (ended) break;
  }
  // The mean speed of each on the road, from GO or from when it joined.
  const speeds = [race.player, ...race.rivals].flatMap(({ id, progress }) => {
    const start = starts.get(id);
    return start && steps > start.since ? [(progress.s - start.from) / ((steps - start.since) * SIM_DT)] : [];
  });
  return { race, plan, traffic, speeds, trace: trace.digest('hex') };
}

/** Whether one vehicle's middle is at another's: contact keeps them apart, though the narrow ones of a pile press in. */
function inside(a, b) {
  const reach = (a.model.compiledVehicle.footprint + b.model.compiledVehicle.footprint) / 8;
  const [p, q] = [a.vehicle, b.vehicle];
  return Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < reach;
}
