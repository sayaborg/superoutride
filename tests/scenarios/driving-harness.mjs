import { createVehicleSprites } from '../../src/view/vehicle-sprites.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { createCourseScene } from '../../src/view/course-scene.js';
import { createCourseRace } from '../../src/race/course-race.js';
import { prepareRun } from '../../src/race/run-preparation.js';
import { loadVehicleDefinitions, loadVehicleSpriteSets } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createCameraRig, updateCamera } from '../../src/view/camera.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { DEFAULT_CAMERAS } from '../../src/shell/player-record.js';
import { createLogicalFrame } from '../../src/view/display-scale.js';
import { createRaceSprites } from '../../src/view/race-sprites.js';
import { loadContactExplosion } from '../../src/content/contact-explosion-pictures.js';
import { createContactExplosionSprites, explosionShowsVehicle } from '../../src/view/contact-explosion-sprites.js';
import { createPuffs } from '../../src/view/puffs.js';
import { loadPuffs } from '../../src/content/puff-catalog.js';
import { STEPS_PER_SECOND } from '../../src/race/fixed-step.js';
import { READY_SECONDS } from '../../src/course/run-rules.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { readFileSync } from 'node:fs';
import { compileSeriesCatalog } from '../../src/content/series-catalog.js';
import { planRun } from '../../src/race/run-plan.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { fieldClass } from '../race/field-class.mjs';
import { POLICIES } from './driving-policies.mjs';
import { courseLimits, replayTrace, runRules, stepInvariants, trafficPresence } from './driving-observers.mjs';

const content = await readDeliveredContent();
const explosion = await loadContactExplosion(content);
const materials = await loadSurfaceMaterials(content);
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const sets = await loadVehicleSpriteSets(content);
const puffDocument = await loadPuffs(
  content,
  materials.source.materials.map((material) => material.id),
);

const idle = { steering: 0, throttle: false, brake: false };
// The player's vehicle: a RACE class's first vehicle, or the FREE PLAY scenario's selection.
const playerVehicle = (id) => ({ entry: definitions.vehicles.find((v) => v.compiledVehicle.id === id) });
// Runs are prepared from the delivered catalogs as in the browser.
const catalog = { vehicles: definitions.vehicles, driving: definitions.driving, materials };

const screenPictures = await loadScreenPictures(content);
const music = await loadMusic(content, TEXT_COLUMNS);

// The test-only series (never delivered) gives TSUKUBA RACE settings that exercise run rules with the build's
// time budgets.
const SCENARIO_SERIES_PATH = new URL('./run-rules.series.json', import.meta.url);
const scenarioSeries = requireLoaded(
  compileSeriesCatalog(
    [
      {
        id: 'scenario-rules',
        path: SCENARIO_SERIES_PATH.pathname,
        value: JSON.parse(readFileSync(SCENARIO_SERIES_PATH, 'utf8')),
        sha256: '',
      },
    ],
    ['tsukuba'],
    definitions.vehicles,
    screenPictures,
    music,
  ),
);

export async function loadScenarioCourse(stem) {
  return { course: await loadDeliveredCourse(content, stem, materials) };
}

/** One test per course: its scenarios, each replayed once more from the same fixed inputs. */
export function scenarioTests(courses) {
  for (const [stem, scenarios] of Object.entries(courses))
    test(`${stem}: deterministic driving scenarios`, async (t) => {
      const loaded = await loadScenarioCourse(stem);
      for (const scenario of scenarios)
        await t.test(scenario.name, async () => {
          const result = await runScenario(loaded, scenario);
          assert.deepEqual(await runScenario(loaded, scenario), result, 'fixed-input replay diverged');
          t.diagnostic(`${scenario.name}: ${JSON.stringify(result)}`);
        });
    });
}

/** The RACE or TIME ATTACK class a scenario names: `class` of the test series. */
function scenarioClass(course, { class: classId }) {
  const settings = scenarioSeries.seriesClass('scenario-rules', classId);
  assert.ok(
    settings && settings.courses.some((road) => road.course === course.id),
    `No class ${classId} on ${course.id}`,
  );
  return settings;
}

/**
 * Fresh product assembly per replay, through the browser's path from a request to a run (`prepareRun`); only the
 * series, initial conditions and input policy differ from the browser. The run is driven in fixed steps from READY,
 * its camera and puffs advanced and its frames rendered as the browser does; what it shows is its observers' (the
 * always-on ones, its policy's and its run rules'), each read after every step and judged at the end.
 */
export async function runScenario({ course }, scenario, policy = POLICIES[scenario.policy]) {
  assert.ok(policy, `${scenario.name}: no policy ${scenario.policy}`);
  const run = await assembleRun(course, scenario, policy);
  const observers = [
    replayTrace,
    stepInvariants,
    (r) => courseLimits(r, policy),
    trafficPresence,
    ...(policy.observers ?? []),
    // Run rules: a RACE or TIME ATTACK scenario that runs to its ending; a bounded scenario drives a stretch only.
    ...(scenario.mode && !scenario.bounded ? [runRules] : []),
  ].map((observe) => observe(run));
  const end = drive(run, policy, observers);
  policy.verdict?.(run, end);
  for (const observer of observers) observer.verdict?.(end);
  return Object.assign({ frames: end.frames }, ...observers.map((observer) => observer.evidence()), {
    ticks: end.ticks,
    finishes: run.competitors.map((c) => c.progress.acceptedFinishCount),
  });
}

/** The run a scenario drives: its class, the player's vehicle, the scene, the race and what draws it. */
async function assembleRun(course, scenario, policy) {
  // RACE and TIME ATTACK take their class of the test series; any other scenario a class of its own vehicle, with the
  // scenario's rivals of that vehicle.
  const classed = scenario.mode === 'RACE' || scenario.mode === 'TIME_ATTACK';
  const { entry } = playerVehicle(
    classed ? scenarioClass(course, scenario).vehicles[0] : (scenario.vehicleId ?? 'TESTAROSSA'),
  );
  assert.ok(entry, `${scenario.name}: missing selected vehicle`);
  const runClass = classed
    ? scenarioClass(course, scenario)
    : fieldClass(course, definitions.vehicles, entry.compiledVehicle.id, { rivals: scenario.rivals ?? 0 });
  const scene = createCourseScene(course.sections[0], course.gates, definitions.vehicles);
  const plan = requireLoaded(
    planRun(
      { runClass, session: scenario.mode ?? 'RACE', vehicleId: entry.compiledVehicle.id, color: null },
      course,
      definitions.vehicles,
      SCENARIO_SERIES_PATH.pathname,
      policy.initialSpeed ?? 0,
    ),
  );
  const prepared = await prepareRun(content, catalog, plan);
  const setup = prepared.resolve(scenario.seed ?? 0);
  // The race builds every competitor, the player included; the observers read their state for evidence.
  const race = createCourseRace({ setup, runtime: scene.runtime });
  const { actor } = race.player;
  return {
    scenario,
    course,
    entry,
    scene,
    setup,
    race,
    actor,
    vehicle: actor.vehicle,
    slot: setup.entries[0].slot,
    competitors: [race.player, ...race.rivals],
    // The puffs advance every fixed step as the run's do, and are drawn with the other vehicles.
    puffs: createPuffs(puffDocument, definitions.vehicles),
  };
}

/**
 * Drives a run from READY for the scenario's seconds after it, or until its ending and `afterEndingSeconds` more: each
 * fixed step takes the policy's input (none while READY holds the player), advances the race, the camera and the puffs,
 * shows the step to every observer, and renders a frame every second, at the ending and every tenth of a second outside
 * the domain. A run without a finish ends once the player has completed `endAfterLaps` laps.
 */
function drive(run, policy, observers) {
  const { scenario, scene, race, entry, vehicle, puffs, competitors } = run;
  const rig = createCameraRig();
  const target = createLogicalFrame();
  const visual = createVehicleSprites(sets[entry.spriteSet.id], entry.listing.visuals.palette);
  const sprites = createRaceSprites(
    definitions.vehicles,
    (id) => sets[id],
    (response) => explosionShowsVehicle(explosion.script, response),
  );
  const explosionSprites = createContactExplosionSprites(explosion);
  let camera,
    frames = 0;
  // Display and camera read only the race's borrowed competitor observations, as the browser does.
  const render = () => {
    const observed = race.observe();
    const others = [...observed.rivals, ...observed.traffic];
    scene.render(
      target,
      explosionShowsVehicle(explosion.script, observed.player.contactResponse)
        ? { vehicle: observed.player, set: observed.player.brakeLampOn ? visual.on : visual.off }
        : null,
      camera,
      sprites([...others, ...observed.crossings], camera, scene.world),
      [
        ...puffs.sprites(scene.world.coordinates),
        ...explosionSprites([observed.player, ...others], scene.world.coordinates),
      ],
      observed.knocked,
    );
    frames++;
  };
  race.start();
  // A policy that places the player does so before READY, which holds it there until GO.
  policy.place?.(run);
  // Scenario seconds count from GO; READY runs through the same product start first.
  const maxTicks = Math.ceil((READY_SECONDS + scenario.seconds) * STEPS_PER_SECOND);
  // The steps taken, and whether the run has reached its outcome and its seconds after it.
  let ticks = 0,
    endedAt = null,
    reached = false;
  while (ticks < maxTicks && !reached) {
    const tick = ticks++;
    const previous = competitors.map(
      (c) =>
        c.present && {
          actor: c.actor,
          x: c.actor.vehicle.x,
          z: c.actor.vehicle.z,
          s: c.actor.vehicle.course.s,
          recoveries: c.actor.recovery.recoveries,
        },
    );
    const held = race.outcome.status === 'READY';
    const shiftBefore = vehicle.powertrain.shift.sequence;
    const step = race.advance(held ? idle : policy.input(run));
    if (scenario.endAfterLaps && race.player.progress.acceptedFinishCount >= scenario.endAfterLaps && race.endable)
      race.end();
    camera = updateCamera(
      rig,
      scene.world,
      race.observe().player,
      CAMERA_DEFINITION,
      DEFAULT_CAMERAS[entry.listing.form],
    );
    {
      const observed = race.observe();
      puffs.advance([observed.player, ...observed.rivals, ...observed.traffic], camera, scene);
    }
    const ended = ['GOAL', 'GAME_OVER', 'ENDED'].includes(race.outcome.status);
    const first = ended && endedAt === null;
    if (first) endedAt = tick;
    for (const observer of observers) observer.step?.({ tick, step, held, shiftBefore, previous, camera, ended });
    if (tick % 60 === 0 || first || (!vehicle.course.inDomain && tick % 6 === 0)) render();
    reached = ended && tick - endedAt >= (scenario.afterEndingSeconds ?? 0) * STEPS_PER_SECOND;
  }
  return { ticks, frames, reached };
}
