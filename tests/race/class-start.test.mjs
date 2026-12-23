import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { courseRoadsAt } from '../../src/course/course-lanes.js';
import { courseStartGrid } from '../../src/course/compiler/course-rules.js';
import { referencePlan } from '../../src/race/run-plan.js';
import { fieldClass, plan } from './field-class.mjs';
import { resolveRunSetup } from '../../src/race/run-setup.js';
import { weightedCandidate } from '../../src/race/traffic.js';
import { createCourseRace } from '../../src/race/course-race.js';
import { READY_SECONDS } from '../../src/course/run-rules.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { ringDocument, withCourses } from '../course/ring-course.mjs';
import { stepUntil } from './run-steps.mjs';

const content = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const catalog = { vehicles: definitions.vehicles };
const course = await loadDeliveredCourse(content, 'tsukuba', await loadSurfaceMaterials(content));
const vehicle = createRunVehicle(
  definitions.vehicles.find((v) => v.compiledVehicle.id === 'TESTAROSSA'),
  definitions.driving,
);

/**
 * A class of TESTAROSSAs in slots 0 to `count` − 1 with `playerSlot`, `timeMargin` and `chase`; a CHASE's rival, its
 * second entry, in none.
 */
const runClass = (playerSlot, timeMargin, chase = null, count = 3) =>
  fieldClass(course, definitions.vehicles, 'TESTAROSSA', {
    playerSlot,
    timeMargin,
    chase,
    slots: Array.from({ length: count }, (_, slot) => (chase && slot === 1 ? null : slot)),
  });

const race = (settings, session = 'RACE', on = course) => {
  const planned = plan(settings, on, catalog.vehicles, 'TESTAROSSA', { session });
  const setup = resolveRunSetup(planned, 0, vehicle, null, { vehicleOf: () => ({ vehicle }) });
  return { planned, setup };
};

test('a class without a margin races without a clock', () => {
  const { planned, setup } = race(runClass('last', null));
  assert.equal(planned.timeMargin, null);
  assert.equal(setup.budgets, null);
});

test('`first` puts the player in the frontmost slot and the others behind it, in order', () => {
  const grid = courseStartGrid(course.gates, false);
  const slots = (playerSlot) =>
    race(runClass(playerSlot, null)).setup.entries.map((entry) => [entry.id, grid.indexOf(entry.slot)]);
  assert.deepEqual(slots('first'), [
    ['PLAYER', 0],
    ['RIVAL_01', 1],
    ['RIVAL_02', 2],
  ]);
  assert.deepEqual(slots('last'), [
    ['PLAYER', 2],
    ['RIVAL_01', 0],
    ['RIVAL_02', 1],
  ]);
});

test('the three starts: RACE as the class places its field, TIME ATTACK alone in the first slot, a reference run in the last', () => {
  const grid = courseStartGrid(course.gates, false);
  const starts = (planned) => planned.entries.map((entry) => [entry.id, grid.indexOf(entry.slot)]);
  const settings = runClass('last', null);
  assert.deepEqual(starts(race(settings).planned), [
    ['PLAYER', 2],
    ['RIVAL_01', 0],
    ['RIVAL_02', 1],
  ]);
  const attack = race(settings, 'TIME_ATTACK').planned;
  assert.deepEqual(starts(attack), [['PLAYER', 0]]);
  assert.deepEqual([attack.traffic, attack.timeMargin, attack.chase, attack.rankLimits], [null, null, null, {}]);
  assert.deepEqual(starts(referencePlan(course, catalog.vehicles, 'TESTAROSSA', 1)), [['PLAYER', grid.length - 1]]);
});

test('CHASE: the rival passes the held player at its top speed READY_SECONDS into READY; GO comes its seconds later', () => {
  const seconds = 5;
  const { planned, setup } = race(runClass('first', null, { seconds }, 2));
  assert.deepEqual(planned.chase, { seconds });
  // The rival stands on no grid: it passes on the road free beside the player's slot, clear of both its edges and it.
  const [, chaser] = setup.entries;
  assert.equal(chaser.slot, null);
  const [slot] = courseStartGrid(course.gates, false);
  const width = vehicle.vehicleDefinition.compiledVehicle.footprint;
  const road = courseRoadsAt(course.gates.start.lanes, slot.at.s).find(
    ({ left, right }) => left < slot.l && slot.l < right,
  );
  assert.ok(Math.abs(chaser.passes - slot.l) >= width);
  assert.ok(chaser.passes - width / 2 >= road.left && chaser.passes + width / 2 <= road.right);
  const scene = createCourseScene(course.sections[0], course.gates, definitions.vehicles);
  const run = createCourseRace({ setup, runtime: scene.runtime });
  const at = (c) => c.actor.vehicle.course.s;
  const from = at(run.player);
  assert.equal(at(run.player), from);
  run.start();
  // From READY the gap is measured: its top speed for READY_SECONDS behind.
  const top = setup.mechanicsOf(chaser.vehicle).speedCap;
  assert.ok(Math.abs(run.approachGap + top * READY_SECONDS) < 1e-6);
  assert.equal(run.opponent, null);
  const [rival] = run.rivals;
  // It comes at full throttle, no lamp lit and the player held where it stands, until it draws level.
  const steps = stepUntil(
    () => rival.present && at(rival) >= at(run.player),
    () => {
      assert.deepEqual([run.outcome.status, run.countdown.signalLamps, at(run.player)], ['READY', 0, from]);
      assert.ok((run.opponent?.gap ?? run.approachGap) < 0);
      run.advance(null);
    },
    600,
    'the rival passes',
  );
  // It draws level when READY_SECONDS have passed, as near as its speed holds at full throttle.
  assert.ok(Math.abs(steps * SIM_DT - READY_SECONDS) < 0.1, `${steps * SIM_DT} s`);
  // From there READY counts its seconds, the lamps lit in the last READY_SECONDS, the player still held, to GO.
  const lamps = [];
  stepUntil(
    () => run.outcome.status !== 'READY',
    () => {
      lamps.push(run.countdown.signalLamps);
      assert.equal(at(run.player), from);
      run.advance(null);
    },
    Math.ceil(seconds / SIM_DT),
    'GO',
  );
  // The step it drew level in counted the first of them.
  assert.equal(lamps.length + 1, Math.round(seconds / SIM_DT));
  assert.equal(lamps.filter((lit) => lit === 0).length + 1, Math.round((seconds - READY_SECONDS) / SIM_DT));
  assert.deepEqual([...new Set(lamps)], [0, 1, 2, 3]);
  assert.equal(run.clock.elapsedSeconds, 0);
  assert.ok(at(rival) > from && run.approachGap === null);
  assert.deepEqual([run.opponent.id, run.opponent.rank, run.opponent.gap > 0], [rival.id, 1, true]);
  // From GO both run, and the rival's crossings count in race time from where it stood at GO.
  let crossed = false;
  for (let i = 0; i < 3000 && !crossed; i++) {
    run.advance(null);
    crossed = run.events.some((event) => event.competitorId === rival.id);
  }
  assert.ok(crossed, 'the rival crosses its next gate after GO');
  assert.ok(at(run.player) > from + 1, 'the player leaves');
});

/**
 * A straight road of three Sections of 500 m, its one lane `width` wide (a course document's width), then 40 m, all of it
 * asphalt; its grid's first slot 300 m into it.
 */
const straightRoad = (width) =>
  ringDocument((document) => {
    document.kind = 'LINEAR';
    document.maxLaps = 1;
    document.sections.forEach((section, k) => {
      const [start, end] = [
        { joint: `s${k}`, offset: 0 },
        { joint: 'end', offset: 0 },
      ];
      section.plan = [{ kind: 'straight', id: `s${k}`, length: 500 }];
      section.lanes = [{ kind: 'lane', id: 'a', width: k === 0 ? width : 40 }];
      section.centerLateral = 0;
      const [left, right] = ['left', 'right'].map((side) => ({ lane: 'a', side, offset: 0 }));
      section.strips = [{ kind: 'strip', start, end, left, right, color: 12683, material: 'ASPHALT' }];
    });
    document.sections[0].gates[0].grid = Array.from({ length: 16 }, (_, slot) => ({
      at: { joint: 's0', offset: 300 - 6 * slot },
      lateral: { lane: 'a', side: 'center', offset: 0 },
    }));
    document.sections[2].exit = null;
  });

test('CHASE: the rival comes along a road narrower than the one it passes on, one vehicle all the way', async () => {
  const widening = [
    [0, 6],
    [140, 6],
    [200, 40],
    [500, 40],
  ].map(([offset, width]) => ({ at: offset === 500 ? { joint: 'end', offset: 0 } : { joint: 's0', offset }, width }));
  const roads = withCourses(content, { widening: straightRoad(widening), even: straightRoad(40) });
  for (const id of ['widening', 'even']) {
    const road = await loadDeliveredCourse(roads, id, await loadSurfaceMaterials(content));
    const chase = fieldClass(road, definitions.vehicles, 'TESTAROSSA', {
      playerSlot: 'first',
      chase: { seconds: READY_SECONDS },
      slots: [0, null],
    });
    const { setup } = race(chase, 'RACE', road);
    const run = createCourseRace({
      setup,
      runtime: createCourseScene(road.sections[0], road.gates, definitions.vehicles).runtime,
    });
    const [rival] = run.rivals;
    const start = run.player.actor.vehicle.course.s;
    const bodies = new Set();
    run.start();
    stepUntil(
      () => run.outcome.status !== 'READY',
      () => {
        run.advance(null);
        if (!rival.present) return;
        bodies.add(rival.body);
        // Until it passes the player its centre is on the road there, however wide that is.
        const { s, l } = rival.actor.vehicle.course;
        const { left, right } = run.laneField.roadEdges(s);
        if (s < start) assert.ok(l > left && l < right, `${id}: ${l} at ${s} m`);
      },
      (2 * READY_SECONDS) / SIM_DT + 1,
      `${id}: GO`,
    );
    assert.equal(run.outcome.status, 'RUNNING');
    assert.ok(rival.actor.vehicle.course.s > start, `${id}: the rival has passed`);
    assert.equal(bodies.size, 1, `${id}: vehicles made for the rival`);
  }
});

test('CHASE: a run whose road has no room for the rival beside the player is refused before it starts', () => {
  const [slot] = courseStartGrid(course.gates, false);
  // The same start with one lane, 1.5 m either side of the slot.
  const edge = (offset) => ({ vertices: [0, 1e4].map((s) => ({ at: { s }, l: slot.l + offset })) });
  const lane = { id: 'a', left: edge(-1.5), center: edge(0), right: edge(1.5), width: edge(3 - slot.l) };
  const lanes = { center: lane, elements: [{ kind: 'lane', lane }] };
  const narrow = { ...course, gates: { ...course.gates, start: { ...course.gates.start, lanes } } };
  assert.throws(
    () => plan(runClass('first', null, { seconds: 5 }, 2), narrow, catalog.vehicles, 'TESTAROSSA'),
    /no room beside the player's slot/,
  );
});

test('a traffic draw falls on each candidate as many times as its weight, in order', () => {
  const candidates = [
    { id: 'A', weight: 3 },
    { id: 'B', weight: 1 },
    { id: 'C', weight: 2 },
  ];
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5].map((draw) => weightedCandidate(candidates, draw).id),
    ['A', 'A', 'A', 'B', 'C', 'C'],
  );
  // With every weight 1 the draw is the candidate's index.
  const even = candidates.map(({ id }) => ({ id, weight: 1 }));
  assert.deepEqual(
    [0, 1, 2].map((draw) => weightedCandidate(even, draw).id),
    ['A', 'B', 'C'],
  );
  assert.throws(() => weightedCandidate(candidates, 6), RangeError);
});
