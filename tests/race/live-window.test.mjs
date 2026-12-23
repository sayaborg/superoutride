import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { prepareRun } from '../../src/race/run-preparation.js';
import { placeSafetyNet } from '../../src/race/safety-net.ts';
import { createCourseRace } from '../../src/race/course-race.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { COURSE_DOCUMENT_LIMITS } from '../../src/course/course-limits.js';
import { PLANNED_DRIVER } from '../../src/race/planned-driver.js';
import { RECOVERY_POLICY } from '../../src/race/recovery.js';
import { resolveLoadingCoverage } from '../../src/race/loading-coverage.js';
import { placeVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { drivenLateral } from '../../src/race/vehicle-driving.js';
import { footprintsOverlap } from '../../src/race/body-contacts.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { RUN_RULE_LIMITS } from '../../src/course/run-rules.js';
import { fieldPlan } from './field-class.mjs';
import { throughReady } from './run-steps.mjs';

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const catalog = { vehicles: definitions.vehicles, driving: definitions.driving, materials };
const course = await loadDeliveredCourse(content, 'tsukuba', materials);
const WINDOW = RUN_RULE_LIMITS.liveWindow;
// TSUKUBA's lap: its Sections, each once.
const LAP = course.sections.reduce((sum, section) => sum + section.coordinates.domain.end, 0);
const brake = Object.freeze({ steering: 0, throttle: false, brake: true });
const footprint = ({ vehicle, model }) => ({
  s: vehicle.course.s,
  l: vehicle.course.l,
  length: model.compiledVehicle.footprint,
  width: model.compiledVehicle.footprint,
});

/**
 * A RACE on TSUKUBA in the TESTAROSSA with `rivals` rivals ahead of the player and one lane group of GOLF GTI 16Vs at
 * 10 a kilometre and `kmh` (null for none), over `laps` laps: the run driver drives the player for `driveSeconds` from GO, then it brakes to a stop and
 * stands, for `seconds` in all. `each` sees the race and its scene after every step from GO.
 */
async function run({ rivals = 0, laps = 9, kmh = null, driveSeconds, seconds, seed = 3, each = () => {} }) {
  const traffic = [
    {
      density: 10,
      path: 'lane',
      vehicles: [{ vehicle: 'GOLF_GTI_16V', weight: 1 }],
      speedKilometersPerHour: kmh,
    },
  ];
  const plan = fieldPlan(course, catalog.vehicles, 'TESTAROSSA', {
    rivals,
    laps,
    traffic: kmh === null ? null : traffic,
  });
  const setup = (await prepareRun(content, catalog, plan)).resolve(seed);
  const scene = createCourseScene(course.sections[0], course.gates, definitions.vehicles);
  const race = createCourseRace({ setup, runtime: scene.runtime });
  race.start();
  throughReady(race);
  const digest = createHash('sha256');
  for (let tick = 0; tick * SIM_DT < seconds; tick++) {
    race.advance(tick * SIM_DT < driveSeconds ? null : brake);
    each(race, tick, scene);
    for (const c of [race.player, ...race.rivals]) digest.update(JSON.stringify(c.actor.vehicle));
    for (const t of race.traffic) digest.update(JSON.stringify([t.id, t.vehicle]));
  }
  return digest.digest('hex');
}

/**
 * Each traffic vehicle's station off the player's when it appeared and when it was last present, and whether it has
 * left since (`left`: present at one step and not at the next), but those present when the run's steps from GO begin,
 * which stand where the run placed them.
 */
function trafficTrail() {
  const trail = new Map();
  let placed = null;
  const each = (race) => {
    const p = race.player.actor.vehicle.course.s;
    placed ??= new Set(race.traffic.map((t) => t.id));
    const present = new Set(race.traffic.map((t) => t.id));
    for (const [id, was] of trail) was.left ||= !present.has(id);
    for (const t of race.traffic) {
      if (placed.has(t.id)) continue;
      const off = t.vehicle.course.s - p;
      if (!trail.has(t.id)) trail.set(t.id, { first: off, last: off, left: false });
      else trail.get(t.id).last = off;
    }
  };
  return { trail, each };
}

test('the held road reaches as far as a vehicle at either end of the live window needs; a camera window beyond it is refused', () => {
  const window = { cameraDistance: 6, near: 2.5, far: 200, behind: 200 };
  const coverage = resolveLoadingCoverage(window, definitions.vehicles);
  for (const needed of [PLANNED_DRIVER.lookahead, COURSE_DOCUMENT_LIMITS.objectNearMeters])
    assert.ok(coverage.forwardMeters >= WINDOW + needed, `${needed} m ahead`);
  assert.ok(coverage.rearMeters >= WINDOW + RECOVERY_POLICY.backtrackDistance);
  assert.throws(() => resolveLoadingCoverage({ ...window, far: WINDOW }, definitions.vehicles), RangeError);
  assert.throws(() => resolveLoadingCoverage({ ...window, behind: WINDOW + 1 }, definitions.vehicles), RangeError);
});

test('traffic slower than the player appears at the front end of the window and leaves at its rear end', async () => {
  const { trail, each } = trafficTrail();
  const digest = await run({ kmh: 60, driveSeconds: 60, seconds: 60, each });
  assert.ok(trail.size > 0, 'no traffic appeared');
  // A place appears at an end of the window, within a step's moves of it: at the front end once its vehicle was left
  // behind, at the rear end once it went ahead while the player was still slower.
  for (const [id, { first }] of trail) assert.ok(Math.abs(Math.abs(first) - WINDOW) < 3, `${id} appeared at ${first}`);
  assert.ok(
    [...trail.values()].some(({ first }) => first > 0),
    'no traffic appeared at the front end',
  );
  const left = [...trail.values()].filter(({ left }) => left);
  assert.ok(
    left.some(({ last }) => last < 0),
    'no traffic left at the rear end',
  );
  // None leaves before it is at an end.
  for (const { last } of left) assert.ok(Math.abs(Math.abs(last) - WINDOW) < 3, `one left at ${last}`);
  // The same seed drives the same run.
  assert.equal(await run({ kmh: 60, driveSeconds: 60, seconds: 60 }), digest);
});

test('traffic faster than the stopped player appears at the rear end, passes it and leaves at the front end', async () => {
  const { trail, each } = trafficTrail();
  // The player drives clear of the Route's start, so the window's rear end lies on the Route, then stops.
  await run({ kmh: 120, driveSeconds: 20, seconds: 70, each });
  const behind = [...trail.entries()].filter(([, { first }]) => first < 0);
  assert.ok(behind.length > 0, 'no traffic appeared behind');
  for (const [id, { first }] of behind) assert.ok(Math.abs(first + WINDOW) < 3, `${id} at ${first}`);
  assert.ok(
    behind.some(([, { last, left }]) => left && last > 0),
    'no traffic from behind passed the player and left at the front end',
  );
});

test('a rival outside the window runs as a point and drives its vehicle again once inside it', async (t) => {
  let pointSteps = 0,
    shown = 0,
    outside = false,
    drivenAfter = 0,
    lapping = 0,
    lastS = -Infinity;
  const crossings = [];
  await run({
    rivals: 1,
    kmh: 50,
    driveSeconds: 20,
    seconds: 110,
    each: (race) => {
      const rival = race.rivals[0];
      const { vehicle } = rival.actor;
      assert.ok(rival.progress.s >= lastS, 'its progress went back');
      lastS = rival.progress.s;
      crossings.push(...race.events.filter((e) => e.competitorId === rival.id).map((e) => e.timeSeconds));
      // Outside the window at a step's start, it runs as a point through the step: placed along the Route at its plan's
      // speed, with none of its physics.
      if (outside) {
        pointSteps++;
        assert.ok(vehicle.speed > 0, 'a point stood');
        assert.equal(vehicle.longitudinalAcceleration, 0);
      } else if (pointSteps > 0 && vehicle.longitudinalAcceleration !== 0) drivenAfter++;
      const off = Math.abs(vehicle.course.s - race.player.actor.vehicle.course.s);
      // Laps ahead by its progress, by its place it is never more than half a lap from the player, a step's motion aside.
      assert.ok(off <= LAP / 2 + 2, `${off} m off`);
      if (off <= WINDOW && Math.abs(rival.progress.s - race.player.progress.s) > LAP / 2) lapping++;
      // Still a point where the view shows it (the camera's distance and far depth): it could not enter.
      if (off <= 6 + 200 && vehicle.longitudinalAcceleration === 0 && vehicle.speed > 1) shown++;
      outside = off > WINDOW;
    },
  });
  assert.ok(pointSteps > 0, 'the rival never left the window');
  assert.ok(drivenAfter > 0, 'the rival never drove its vehicle again in the window');
  assert.ok(lapping > 0, 'the rival never came by the player a lap ahead of it');
  t.diagnostic(`steps a point was where the view shows it: ${shown}`);
  // Its gates are crossed in order through its time as a point: laps of them.
  assert.ok(crossings.length >= 4, `${crossings.length} crossings`);
  for (let i = 1; i < crossings.length; i++) assert.ok(crossings[i] > crossings[i - 1]);
});

test("a rival's explosion and its driver's memory end at the window's end, and it comes back made anew", async () => {
  let old = null,
    backs = 0;
  await run({
    rivals: 1,
    kmh: 50,
    driveSeconds: 20,
    seconds: 110,
    each: (race, tick, scene) => {
      const { body } = race.rivals[0];
      const { s } = body.vehicle.course;
      // 10 s on, it explodes just past the window's front end.
      if (tick === 600) {
        const at = race.player.actor.vehicle.course.s + WINDOW + 5;
        const l = drivenLateral(body.driving, at);
        placeVehicle(scene.runtime.readers, body.vehicle, body.model, { s: at, l, turn: 0, speed: 60 });
        Object.assign(body.actor.contactResponse, { phase: 'exploding', sequence: 1 });
        body.driving.net.standing = 100;
        old = { actor: body.actor, driving: body.driving };
      }
      if (tick === 601) {
        assert.ok(body.actor !== old.actor && body.driving !== old.driving);
        assert.deepEqual([body.actor.contactResponse.phase, body.actor.contactResponse.sequence], ['driving', 0]);
        assert.equal(body.driving.net.standing, 0);
        assert.equal(body.vehicle.course.l, body.driving.line.at(s));
        old = body.actor;
      }
      if (tick > 601 && body.actor !== old) {
        backs++;
        old = body.actor;
        assert.equal(body.actor.contactResponse.sequence, 0);
      }
    },
  });
  assert.ok(backs > 0, 'it came back');
});

test('a rival that has finished leaves the run outside the window, its rank kept, and holds no road', async () => {
  let finished = null,
    left = null;
  await run({
    rivals: 1,
    laps: 1,
    driveSeconds: 0,
    seconds: 100,
    each: (race, tick) => {
      const [rival] = race.rivals;
      assert.equal(race.standing.count, 2);
      if (rival.tally.finishSeconds === null) return;
      finished ??= rival.tally.finishSeconds;
      assert.deepEqual([rival.tally.finishSeconds, race.standing.rank], [finished, 2]);
      const off = Math.abs(rival.actor.vehicle.course.s - race.player.actor.vehicle.course.s);
      if (rival.present) {
        assert.ok(off <= WINDOW + 2, `present ${off} m off`);
        assert.equal(race.opponent.id, rival.id);
        return;
      }
      left ??= { tick, s: rival.actor.vehicle.course.s };
      // It moves no more, and the road held is the player's own.
      assert.equal(rival.actor.vehicle.course.s, left.s);
      assert.equal(race.opponent, null);
      assert.equal(race.observe().rivals.length, 0);
    },
  });
  assert.ok(left !== null, 'it never left');
});

test('a rival coming from behind the stopped player keeps clear of the traffic there and passes it', async () => {
  const PLACED = 3000;
  let passed = 0,
    overlaps = 0,
    steps = 0;
  const aheadOf = new Map();
  await run({
    rivals: 1,
    kmh: 50,
    driveSeconds: 20,
    seconds: 80,
    each: (race, tick, scene) => {
      const rival = race.rivals[0];
      const { body } = rival;
      const p = race.player.actor.vehicle.course.s;
      // Once traffic has filled the window behind the stopped player, the rival comes in 280 m behind it.
      if (tick === PLACED) {
        const s = p - 280;
        placeVehicle(scene.runtime.readers, body.vehicle, body.model, {
          s,
          l: drivenLateral(body.driving, s),
          turn: 0,
          speed: 30,
        });
        body.previous.s = s;
        body.previous.l = body.vehicle.course.l;
        // Its progress is counted from where it was put, not from the farthest it had come.
        placeSafetyNet(body.driving.net, s);
        assert.ok(
          race.traffic.some((t) => t.vehicle.course.s > s && t.vehicle.course.s < p),
          'no traffic ahead of the rival',
        );
        return;
      }
      // From where it drives its vehicle, a point until it may enter, to 200 m past the player: where on the way it passes
      // depends on the corners it meets the traffic in.
      if (tick < PLACED || rival.standing.point || rival.actor.vehicle.course.s >= p + 200) return;
      steps++;
      for (const t of race.traffic) {
        if (footprintsOverlap(footprint(rival.actor), footprint(t))) overlaps++;
        const ahead = t.vehicle.course.s > rival.actor.vehicle.course.s;
        if (aheadOf.get(t.id) === true && !ahead) passed++;
        aheadOf.set(t.id, ahead);
      }
    },
  });
  assert.ok(steps > 0);
  assert.equal(overlaps, 0, 'the rival ran into traffic');
  assert.ok(passed > 0, 'the rival passed no traffic');
});
