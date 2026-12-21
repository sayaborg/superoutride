import { readFile } from 'node:fs/promises';
import { compileContent, type CompiledContent } from '../authoring/compile-content.js';
import { requireInput } from '../authoring/authoring-error.js';
import { createNodeContentStore, CONTENT_ROOT } from '../node/node-content-store.js';
import {
  numberListOption,
  numberOption,
  options,
  reportError,
  requireCompiled,
  valueOptions,
} from '../node/authoring-io.js';
import { racingLinePath } from '../authoring/line-time.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { readRacingLines } from '../../src/content/racing-line.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import type { ClassRules } from '../../src/content/series-catalog.js';
import { courseStartGrid } from '../../src/course/compiler/course-rules.js';
import { READY_SECONDS } from '../../src/course/run-rules.js';
import { createCourseRace } from '../../src/race/course-race.js';
import { DRIFT_DRIVER } from '../../src/race/drift-driving.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import {
  compilePlannedDriver,
  createPlannedDriverWorkspace,
  PLANNED_DRIVER,
  samplePlannedDrivingInput,
  type DrivingStyle,
} from '../../src/race/planned-driver.js';
import { compileRunConfiguration } from '../../src/race/run-configuration.js';
import { resolveRunSetup } from '../../src/race/run-setup.js';
import { countSafetyNet, createSafetyNet, placeSafetyNet } from '../../src/race/safety-net.js';
import { contactResponseStopped } from '../../src/race/contact-response.js';
import { createCourseScene } from '../../src/view/course-scene.js';

/*
 * DRIFT EVALUATION, an evaluation and not a check (CI does not run it): one vehicle alone on a course's racing line,
 * `--laps` laps of a class's RACE without rivals or traffic, driven as the player by a planned driver of a driving
 * style at a utilization, under that style's steering rule and the vehicle's own wheel slip protection (a DRIFT SPEC
 * vehicle's is the drift style's: ABS without TCS and MSR). It prints the drive's measures as a Markdown row: time,
 * recoveries, spins, the sideslip's most, the distance driven sliding past `DRIFT_ANGLE` and its longest run, and the
 * most the vehicle strayed from its path once on it.
 */

const USAGE =
  'Usage: npm run drift-evaluation -- --course ID --vehicle ID [--laps N] [--utilization U] [--style drift|grip]';
const REVVING = Object.freeze({ steering: 0, throttle: true, brake: false });
const DEGREE = Math.PI / 180;
/** Degrees: sideslip past this is drifting, past `SPIN_ANGLE` a spin. */
const DRIFT_ANGLE = 15;
const SPIN_ANGLE = 90;
/** m/s: below this the sideslip is not read. */
const SIDESLIP_SPEED = 3;
/** Metres: the path is measured from once the vehicle has come this close to it. */
const ON_PATH = 0.5;
/** Seconds of race time a drive may take per lap before it counts as unfinished. */
const LAP_SECONDS = 1200;

const store = createNodeContentStore();
try {
  await evaluate(process.argv.slice(2));
} catch (error) {
  reportError(error);
}

async function evaluate(args: readonly string[]) {
  const opts = options(args, valueOptions(['--course', '--vehicle', '--laps', '--utilization', '--style']));
  requireInput(opts.has('--course') && opts.has('--vehicle'), '/arguments', USAGE);
  const list = (key: string, fallback: string) => (opts.get(key) ?? fallback).split(',');
  const styles = list('--style', 'drift') as DrivingStyle[];
  requireInput(
    styles.every((style) => style === 'drift' || style === 'grip'),
    '/style',
    USAGE,
  );
  const content = requireCompiled(await compileContent(store, { measured: false }));
  const laps = numberOption(opts, '--laps', { min: 1, whole: true }, 1);
  console.log(
    '| Course | Vehicle | Style | Utilization | Time | Recoveries | Spins | Most sideslip | Drifted | Longest drift | ' +
      'In a held gear | Most from the path | Corners planned / drifts / given up | Drifted by gear |',
  );
  console.log('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const courseId of list('--course', ''))
    for (const vehicleId of list('--vehicle', ''))
      for (const style of styles)
        for (const u of numberListOption(opts, '--utilization', { min: 0, max: 1 }) ?? [null])
          await drive(content, courseId, vehicleId, style, u, laps);
}

async function drive(
  content: CompiledContent,
  courseId: string,
  vehicleId: string,
  style: DrivingStyle,
  chosen: number | null,
  laps: number,
) {
  const course = content.courses.find((candidate) => candidate.id === courseId);
  requireInput(course, '/course', `Unknown course ${courseId}`);
  const entry = content.definitions.vehicles.find((e) => e.compiledVehicle.id === vehicleId);
  requireInput(entry, '/vehicle', `Unknown catalog vehicle ${vehicleId}`);
  const lines = requireLoaded(
    readRacingLines(
      course,
      JSON.parse(await readFile(new URL(`racing-lines/${course.id}.json`, CONTENT_ROOT), 'utf8')) as unknown,
    ),
  );
  const vehicleConfiguration = createRunVehicle(entry, content.definitions.driving);
  const catalog = { vehicles: content.definitions.vehicles };
  const scene = createCourseScene(course.sections[0], course.gates, catalog.vehicles);
  const id = entry.compiledVehicle.id;
  const rules: ClassRules = Object.freeze({
    course: course.id,
    laps,
    vehicles: Object.freeze([id]),
    entries: Object.freeze([
      Object.freeze({
        vehicle: id,
        color: null,
        stages: null,
        slot: courseStartGrid(course.gates, entry.listing.form === 'bike').length - 1,
        appears: null,
        messages: null,
      }),
    ]),
    playerSlot: 'own',
    chase: null,
    rankLimits: Object.freeze({}),
    traffic: null,
    timeMargin: null,
    fixedColors: false,
  });
  const configuration = compileRunConfiguration({ mode: 'RACE', vehicleId: id, color: null }, course, rules, catalog);
  const setup = resolveRunSetup(course, rules, configuration, 0, vehicleConfiguration, null, {
    vehicleOf: (vehicleId) => ({
      vehicle: createRunVehicle(
        catalog.vehicles.find((v) => v.compiledVehicle.id === vehicleId)!,
        vehicleConfiguration.drivingDefinition,
      ),
    }),
  });
  const standard = setup.driverOf(vehicleConfiguration);
  const utilization = chosen ?? standard.utilization;
  const driver = compilePlannedDriver(standard.model, standard.limits, utilization, standard.speedCap, false, style);
  const rule = style === 'drift' ? DRIFT_DRIVER.steering : PLANNED_DRIVER.steering;
  const race = createCourseRace({ setup, runtime: scene.runtime, playerSteering: rule });
  const { actor } = race.player;
  const { vehicle } = actor;
  const lane = racingLinePath(scene.runtime.route, lines);
  const workspace = createPlannedDriverWorkspace();
  const net = createSafetyNet();
  let spins = 0,
    spinning = false,
    mostSideslip = 0,
    drifted = 0,
    run = 0,
    longest = 0,
    mostAway = 0,
    entries = 0,
    givenUp = 0,
    side = 0,
    given = 0,
    plannedCorners = 0,
    planned = false,
    onPath = false,
    driftedHeld = 0;
  const gears = new Map<number, number>();
  race.start();
  const maxTicks = Math.ceil((READY_SECONDS + LAP_SECONDS * laps) / SIM_DT);
  let finished = false;
  for (let tick = 0; tick < maxTicks; tick++) {
    const input =
      race.outcome.status === 'READY'
        ? REVVING
        : samplePlannedDrivingInput(scene.world, vehicle, driver, lane, workspace, scene.runtime.window, true);
    const running = race.outcome.status === 'RUNNING';
    const { recovered } = race.advance(input);
    if (
      countSafetyNet(net, vehicle, {
        running,
        recovered,
        exploding: contactResponseStopped(actor.contactResponse),
        terminal: workspace.plan.terminal,
      })
    ) {
      race.recoverPlayer();
      if (race.player.body.recovered) placeSafetyNet(net, vehicle.course.s);
    }
    if (race.outcome.status === 'GOAL') {
      finished = true;
      break;
    }
    if (!running) continue;
    const speed = Math.hypot(vehicle.longitudinalSpeed, vehicle.lateralSpeed);
    const sideslip =
      speed > SIDESLIP_SPEED ? Math.abs(Math.atan2(vehicle.lateralSpeed, vehicle.longitudinalSpeed)) / DEGREE : 0;
    mostSideslip = Math.max(mostSideslip, Math.min(sideslip, SPIN_ANGLE));
    if (sideslip > SPIN_ANGLE && !spinning) spins++;
    spinning = sideslip > SPIN_ANGLE;
    if (sideslip > DRIFT_ANGLE && !spinning) {
      drifted += speed * SIM_DT;
      run += speed * SIM_DT;
      longest = Math.max(longest, run);
      if ('holdGear' in input && input.holdGear === true) driftedHeld += speed * SIM_DT;
    } else run = 0;
    // The drifts started and given up, the corners the plan drifted, and the distance drifted in each gear.
    if (side === 0 && workspace.drift.side !== 0) entries++;
    if (given === 0 && workspace.drift.givenUp !== 0) givenUp++;
    side = workspace.drift.side;
    given = workspace.drift.givenUp;
    const drifts = workspace.count > 0 && workspace.driftGears[1] !== 0;
    if (drifts && !planned) plannedCorners++;
    planned = drifts;
    if (sideslip > DRIFT_ANGLE && !spinning)
      gears.set(vehicle.powertrain.gear, (gears.get(vehicle.powertrain.gear) ?? 0) + speed * SIM_DT);
    // The path is measured from once the vehicle has come onto it from its grid slot.
    const away = Math.abs(vehicle.course.l - lane(vehicle.course.s));
    if (away < ON_PATH) onPath = true;
    if (onPath) mostAway = Math.max(mostAway, away);
  }
  const row = [
    course.id,
    id,
    style,
    utilization.toFixed(2),
    finished ? `${race.clock.elapsedSeconds.toFixed(1)} s` : 'unfinished',
    actor.recovery.recoveries,
    spins,
    `${mostSideslip.toFixed(0)}°`,
    `${drifted.toFixed(0)} m`,
    `${longest.toFixed(0)} m`,
    `${driftedHeld.toFixed(0)} m`,
    `${mostAway.toFixed(1)} m`,
    `${plannedCorners} / ${entries} / ${givenUp}`,
    [...gears]
      .sort(([a], [b]) => a - b)
      .map(([g, m]) => `${g}: ${m.toFixed(0)} m`)
      .join(', '),
  ];
  console.log(`| ${row.join(' | ')} |`);
}
