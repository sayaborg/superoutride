import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { prepareRun } from '../../src/race/run-preparation.js';
import { createCourseRace } from '../../src/race/course-race.js';
import { RECOVERY_POLICY } from '../../src/race/recovery.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { placeVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { wayOffset } from '../../src/race/way.js';
import { fieldPlan } from './field-class.mjs';
import { stepUntil, throughReady } from './run-steps.mjs';

// The order of one fixed step, observed from outside the race: what each part of the step reads is what the parts
// before it left, and nothing of the parts after it.
const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const catalog = { vehicles: definitions.vehicles, driving: definitions.driving, materials };
const tsukuba = await loadDeliveredCourse(content, 'tsukuba', materials);
const idle = { steering: 0, throttle: false, brake: false };
const SPEED = 60;

/** A race over `setup`, past GO; `initialMs` is its whole time limit in ms, none when null. */
function start(course, setup, initialMs = null) {
  const scene = createCourseScene(course.sections[0], course.gates, definitions.vehicles);
  const budgets = initialMs === null ? null : { initialMs, after: () => 0 };
  const race = createCourseRace({ setup: { ...setup, budgets }, runtime: scene.runtime });
  race.start();
  throughReady(race, idle);
  return { race, scene };
}
const circuit = (
  await prepareRun(content, catalog, fieldPlan(tsukuba, definitions.vehicles, 'TESTAROSSA', { rivals: 1 }))
).resolve(0);

/** Places `body` at route (s, l), along the road at `speed`, `drop` metres into the ground, having swept nothing. */
function place({ scene }, body, s, l, { speed = SPEED, drop = 0 } = {}) {
  placeVehicle(scene.runtime.readers, body.vehicle, body.model, { s, l, turn: 0, speed });
  body.vehicle.y -= drop;
  Object.assign(body.previous, { s, l: body.vehicle.course.l });
}

/**
 * The circuit's race, the earlier lines crossed by both, with the player and its rival `before` metres short of the
 * finish of its one lap, side by side.
 */
function atFinish(before, initialMs = null, playerDrop = 0) {
  const run = start(tsukuba, circuit, initialMs);
  const { runtime } = run.scene;
  const [player, rival] = [run.race.player, run.race.rivals[0]];
  let line = player.progress.next;
  stepUntil(
    () => line.finish,
    () => {
      runtime.refresh(line.s - 50, line.s + 50);
      place(run, player.body, line.s - 0.5, -2);
      place(run, rival.body, line.s - 0.5, 2);
      run.race.advance(null);
      line = player.progress.next;
    },
    tsukuba.sections.length,
    'the finish awaited',
  );
  runtime.refresh(line.s - 50, line.s + 50);
  place(run, player.body, line.s - before.player, -2, { drop: playerDrop });
  place(run, rival.body, line.s - before.rival, 2);
  return { ...run, player, rival, line };
}
const crossers = (race) => race.events.map((event) => event.competitorId);

test('crossings of one step are accepted in race-time order, and none after the ending', () => {
  // At 60 m/s a step covers 1 m.
  const first = atFinish({ player: 0.7, rival: 0.3 });
  first.race.advance(null);
  assert.deepEqual(crossers(first.race), [first.rival.id, first.player.id]);
  const [a, b] = first.race.events;
  assert.ok(a.timeSeconds < b.timeSeconds);
  assert.equal(first.race.outcome.status, 'GOAL');
  // The player first: its finish ends the run, and the rival's crossing later in the step is no fact of it.
  const second = atFinish({ player: 0.3, rival: 0.7 });
  second.race.advance(null);
  assert.deepEqual(crossers(second.race), [second.player.id]);
  assert.equal(second.race.outcome.status, 'GOAL');
  assert.equal(second.rival.tally.finishSeconds, null);
});

test('a finish exactly at the deadline is a GOAL, and one just after it a GAME OVER at the deadline', () => {
  const before = { player: 0.5, rival: 30 };
  const free = atFinish(before);
  free.race.advance(null);
  const seconds = free.player.tally.finishSeconds;
  const at = atFinish(before, seconds * 1000);
  assert.equal(at.race.clock.deadlineSeconds, seconds);
  at.race.advance(null);
  assert.deepEqual([at.race.outcome.status, at.race.outcome.endSeconds], ['GOAL', seconds]);
  assert.deepEqual(crossers(at.race), [at.player.id]);
  const late = atFinish(before, seconds * 1000 - 1e-6);
  const deadline = late.race.clock.deadlineSeconds;
  late.race.advance(null);
  assert.deepEqual(
    [late.race.outcome.status, late.race.outcome.cause, late.race.outcome.endSeconds],
    ['GAME_OVER', 'TIME', deadline],
  );
  assert.deepEqual(crossers(late.race), []);
  assert.equal(late.player.tally.finishSeconds, null);
});

test('a step that recovers the player crosses no line, and the line it drove over awaits it still', () => {
  const run = atFinish({ player: 0.5, rival: 30 }, null, 2 * RECOVERY_POLICY.fallDepth);
  const { race, player, line } = run;
  assert.ok(race.advance(null).recovered);
  assert.deepEqual(crossers(race), []);
  assert.equal(race.outcome.status, 'RUNNING');
  assert.equal(player.progress.next.s, line.s);
  place(run, player.body, line.s - 0.5, -2);
  race.advance(null);
  assert.deepEqual(crossers(race), [player.id]);
  assert.equal(race.outcome.status, 'GOAL');
});

test('contact forces come from where the vehicles stand as the step begins, whatever the player does in it', () => {
  const forces = [
    { ...idle, throttle: true },
    { ...idle, brake: true },
  ].map((input) => {
    const run = atFinish({ player: 20, rival: 20 });
    const { race, player, rival, line } = run;
    // Side by side, 0.2 m into each other.
    place(run, rival.body, line.s - 20, -2 + player.actor.model.compiledVehicle.footprint - 0.2);
    race.advance(input);
    return { ...rival.body.contactForce };
  });
  assert.ok(Math.hypot(forces[0].x, forces[0].z) > 0);
  assert.deepEqual(forces[0], forces[1]);
});

test('drivers decide from the front of the road to the back, whatever their order on the list', async () => {
  const setup = (
    await prepareRun(content, catalog, fieldPlan(tsukuba, definitions.vehicles, 'TESTAROSSA', { rivals: 2 }))
  ).resolve(0);
  // The player stands on the line; one rival comes to it and the other follows close behind, both planning this step.
  const ways = (front, back) => {
    const run = start(tsukuba, setup);
    const { race, scene } = run;
    const line = race.player.progress.next.s;
    scene.runtime.refresh(line - 150, line + 150);
    const { target, way: held } = race.rivals[0].body.driving;
    const onLine = (s) => target(s) - wayOffset(held, s);
    place(run, race.player.body, line + 60, onLine(line + 60), { speed: 0 });
    for (const [index, s] of [
      [front, line + 15],
      [back, line],
    ]) {
      const { body } = race.rivals[index];
      place(run, body, s, onLine(s), { speed: index === front ? 20 : 40 });
      body.recovered = true;
    }
    race.advance(idle);
    return [front, back].map((index) => {
      const { way, workspace } = race.rivals[index].body.driving;
      const { count, stations, times, offsets } = way;
      // Its times are at speeds its plan has read.
      assert.ok(workspace.stations[workspace.count] >= stations[count]);
      return { count, stations: [...stations], times: [...times], offsets: [...offsets] };
    });
  };
  const [first, second] = [ways(0, 1), ways(1, 0)];
  assert.ok(
    first[0].offsets.some((offset) => Math.abs(offset) > 1),
    'the front one goes aside',
  );
  assert.deepEqual(first, second);
});

test('after ENDED the run driver stops the player, whatever input is given', () => {
  const { race } = start(tsukuba, { ...circuit, plan: { ...circuit.plan, laps: null } });
  const full = { steering: 0, throttle: true, brake: false };
  const { player } = race;
  for (let step = 0; step < 180; step++) race.advance(full);
  assert.ok(player.actor.vehicle.longitudinalSpeed > 10);
  assert.equal(player.body.driving, null);
  race.end();
  for (let step = 0; step < 3600 && player.actor.vehicle.longitudinalSpeed > 0.05; step++) race.advance(full);
  assert.equal(race.outcome.status, 'ENDED');
  assert.notEqual(player.body.driving, null);
  assert.ok(player.actor.vehicle.longitudinalSpeed <= 0.05, 'the player drives on');
});
