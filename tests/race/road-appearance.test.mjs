import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { courseOffer, compileSeriesCatalog, loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { prepareRun } from '../../src/race/run-preparation.js';
import { planRun } from '../../src/race/run-plan.js';
import { plan, withOffer } from './field-class.mjs';
import { layCourseRun } from '../../src/course/course-run.js';
import { RUN_RULE_LIMITS } from '../../src/course/run-rules.js';
import { createCourseRace } from '../../src/race/course-race.js';
import { APPEARANCE_CLOSING } from '../../src/race/race-field.js';
import { createCourseLaneField } from '../../src/race/course-lane-field.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { courseBoundaryAt } from '../../src/course/course-boundaries.js';
import { courseRoadsAt } from '../../src/course/course-lanes.js';
import { SIM_DT, STEPS_PER_SECOND } from '../../src/race/fixed-step.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';
import { placeVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { footprintsOverlap } from '../../src/race/body-contacts.js';
import { readFileSync } from 'node:fs';
import { stepUntil, lapOccurrences, throughReady } from './run-steps.mjs';

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const catalog = { vehicles: definitions.vehicles, driving: definitions.driving, materials };
const series = await loadSeriesCatalog(
  content,
  definitions.vehicles,
  await loadScreenPictures(content),
  await loadMusic(content, TEXT_COLUMNS),
);
const ROADS = ['a', 'b', 'c-left', 'c-right', 'd', 'e'];
const courses = new Map();
const courseOf = async (id) => {
  if (!courses.has(id)) courses.set(id, await loadDeliveredCourse(content, id, materials));
  return courses.get(id);
};
const laneOf = (section, id) => section.lanes.elements.find((e) => e.kind === 'lane' && e.lane.id === id).lane;

/** RENDEZVOUS's class and its offer on OUTRUN's `road`, the player in the TESTAROSSA. */
const onRoad = async (road) => {
  const course = await courseOf(`outrun-${road}`);
  const rendezvous = series.seriesClass('rendezvous', 'outrun');
  return { course, rendezvous, settings: courseOffer(rendezvous, course.id) };
};

/** RENDEZVOUS on OUTRUN's `road` without traffic, seed 1, started; `limitMs` is its whole time limit, none when null. */
async function raceOf(road, limitMs = null) {
  const { settings, course, rendezvous } = await onRoad(road);
  const runClass = withOffer(rendezvous, course.id, () => ({ traffic: null, timeMargin: null }));
  const setup = (
    await prepareRun(content, catalog, plan(runClass, course, definitions.vehicles, 'TESTAROSSA'))
  ).resolve(1);
  const scene = createCourseScene(course.sections[0], course.gates, definitions.vehicles);
  const budgets = limitMs === null ? null : { initialMs: limitMs, after: () => 0 };
  const race = createCourseRace({ setup: { ...setup, budgets }, runtime: scene.runtime });
  race.start();
  // The rivals by their entries, the player's first left out.
  const entries = settings.entries.slice(1);
  // The racing line along the player's road, where the tests place the player.
  const lanes = createCourseLaneField(scene.runtime.route, setup.racingLines);
  return { settings, course, scene, race, entries, route: scene.runtime.route, lanes };
}

/**
 * Places the player at route station `s` on the racing line of its road at `speed`, having swept nothing to get there:
 * on the road it chose, whatever path its driver's avoiding would take.
 */
function placePlayer({ race, scene, lanes }, s, speed) {
  const { body } = race.player;
  const l = lanes.racingLine.at(s);
  placeVehicle(scene.runtime.readers, body.vehicle, body.model, { s, l, turn: 0, speed });
  body.previous.s = s;
  body.previous.l = body.vehicle.course.l;
}

test('an entry appearing on the road names a Section its first stage reaches, a lane of it and a point before the gate', async () => {
  const { settings, course, rendezvous } = await onRoad('a');
  const rival = settings.entries[2];
  const admitted = (entry) =>
    planRun(
      {
        runClass: withOffer(rendezvous, course.id, ({ entries }) => ({
          entries: entries.map((e) => (e === rival ? entry : e)),
        })),
        session: 'RACE',
        vehicleId: 'TESTAROSSA',
        color: null,
      },
      course,
      definitions.vehicles,
      'test',
    );
  assert.ok(admitted(rival).ok);
  const { start } = rival;
  for (const [appears, stages, path] of [
    [{ ...start.appears, section: 'nowhere' }, start.stages, 'section'],
    [start.appears, { first: 2, last: 2, fork: null }, 'section'],
    [{ ...start.appears, lane: 'k' }, start.stages, 'lane'],
    [{ ...start.appears, at: 100000 }, start.stages, 'at'],
  ]) {
    const result = admitted({ ...rival, start: { ...start, appears, stages } });
    assert.equal(result.ok, false, JSON.stringify(appears));
    assert.match(result.diagnostics[0].path, new RegExp(`/entries/2/start/appears/${path}$`));
  }
});

test('an appearance stands off the player within the live window, ahead or behind', async () => {
  const document = JSON.parse(
    readFileSync(new URL('../../content/series/rendezvous.series.json', import.meta.url), 'utf8'),
  );
  const [runClass] = document.classes;
  const courseList = runClass.courses.map((road) => road.course);
  const pictures = await loadScreenPictures(content);
  const music = await loadMusic(content, TEXT_COLUMNS);
  const compiled = (offset) =>
    compileSeriesCatalog(
      [
        {
          id: document.id,
          path: 'trial.series.json',
          value: {
            ...document,
            classes: [
              {
                ...runClass,
                courses: runClass.courses.map((road, i) =>
                  i === 0
                    ? {
                        ...road,
                        entries: road.entries.map((e, j) =>
                          j === 2 ? { ...e, start: { ...e.start, appears: { ...e.start.appears, offset } } } : e,
                        ),
                      }
                    : road,
                ),
              },
            ],
          },
          sha256: '',
        },
      ],
      courseList,
      definitions.vehicles,
      pictures,
      music,
    );
  const { liveWindow } = RUN_RULE_LIMITS;
  for (const offset of [50, -10, liveWindow, -liveWindow]) assert.ok(compiled(offset).ok, `${offset}`);
  for (const offset of [0, liveWindow + 1, -liveWindow - 1]) {
    const result = compiled(offset);
    assert.equal(result.ok, false, `${offset}`);
    assert.match(result.diagnostics[0].path, /\/classes\/0\/courses\/0\/entries\/2\/start\/appears\/offset$/);
  }
});

test('the plan settles the parting an entry leaves at: the same wherever it appears, and beyond its place', async () => {
  // TOP SPEED A REJOINED: a stage of several forks, an entry appearing before its first and after it.
  const course = await courseOf('top-speed-a-rejoined');
  const { route, lines } = layCourseRun(course, 1);
  const partings = route.occurrences.filter((o) => o.section.parting);
  const stage = Array.from({ length: lines.count }, (_, i) => i + 1).find(
    (k) => partings.filter((o) => lines.stageAt(o.start) === k).length > 1,
  );
  const forks = partings.filter((o) => lines.stageAt(o.start) === stage);
  const sports = series.seriesClass('rendezvous', 'top-speed');
  const planned = (occurrence, fork) =>
    planRun(
      {
        runClass: withOffer(sports, course.id, ({ entries }) => ({
          entries: [
            entries[0],
            {
              ...entries[1],
              messages: null,
              start: {
                from: 'road',
                stages: { first: stage, last: stage, fork },
                appears: {
                  section: occurrence.section.id,
                  at: 0,
                  lane: occurrence.section.lanes.center.id,
                  offset: 50,
                },
              },
            },
          ],
        })),
        session: 'RACE',
        vehicleId: 'RX_7_TURBO_II_1987',
        color: null,
      },
      course,
      definitions.vehicles,
      'test',
    );
  for (const occurrence of forks.slice(0, 2))
    for (const [i, parting] of forks.entries()) {
      const result = planned(occurrence, i + 1);
      const beyond = parting.start > occurrence.start;
      assert.equal(result.ok, beyond, JSON.stringify(result.diagnostics));
      if (beyond) assert.equal(result.value.entries[1].leavesAt, parting.start);
      else assert.match(result.diagnostics[0].path, /\/entries\/1\/start\/stages\/fork$/);
    }
});

test('an entry still waiting as the parting it leaves at comes never joins', async () => {
  // RENDEZVOUS A: the player set down where its first rival would appear just past the parting it leaves at.
  const run = await raceOf('a');
  const { race, scene } = run;
  const [rival] = race.rivals;
  const { appears, leavesAt } = rival.entry;
  throughReady(race);
  const s = leavesAt - appears.offset + 1;
  scene.runtime.refresh(s, s);
  placePlayer(run, s, 30);
  for (let step = 0; step < 5 * STEPS_PER_SECOND; step++) {
    race.advance(null);
    assert.equal(rival.present, false);
    assert.ok(!race.presenceEvents.some((event) => event.competitorId === rival.id));
  }
  assert.equal(rival.standing.kind, 'left');
});

test("stage 1's rival appears at its point once the player is its offset behind: on its lane, faster by the closing", async () => {
  // RENDEZVOUS A, the run driver driving: the Turbo Esprit, on COCONUT BEACH's right road, lane e.
  const run = await raceOf('a');
  const { race, route, entries } = run;
  const [esprit, ...later] = race.rivals;
  const { appears } = entries[0].start;
  assert.deepEqual([appears.section, appears.lane], ['coconut-beach', 'e']);
  for (let tick = 0; tick < 120 / SIM_DT && !esprit.present; tick++) {
    race.advance(null);
    // An absent rival is neither observed nor counted in the position.
    for (const other of later) assert.equal(other.present, false);
    assert.equal(race.observe().rivals.length, esprit.present ? 1 : 0);
    assert.equal(race.standing.count, esprit.present ? 2 : 1);
    if (esprit.present) break;
    const { s } = race.player.actor.vehicle.course;
    // Until the player is its offset behind the point it is absent.
    assert.ok(route.at(s).section.id !== appears.section || s - route.at(s).start < appears.at - appears.offset + 1);
  }
  assert.ok(esprit.present, 'the rival appears');
  const player = race.player.actor.vehicle;
  const { course: place, longitudinalSpeed } = esprit.actor.vehicle;
  const occurrence = route.at(place.s);
  assert.equal(occurrence.section.id, appears.section);
  assert.ok(place.s - occurrence.start >= appears.at);
  // As it settles on the road, the right road climbing 6° there: a few centimetres. Its speed along its axis.
  assert.equal(appears.offset, 50);
  assert.ok(Math.abs(place.s - player.course.s - appears.offset) < 0.05);
  assert.ok(Math.abs(longitudinalSpeed - player.longitudinalSpeed - APPEARANCE_CLOSING) < 0.01);
  // On the right road, at its lane's centre.
  const at = place.s - occurrence.start;
  const lane = laneOf(occurrence.section, appears.lane);
  assert.ok(Math.abs(courseBoundaryAt(lane.center, at) - occurrence.lateralOrigin - place.l) < 1e-6);
  const roads = courseRoadsAt(occurrence.section.lanes, at);
  assert.equal(roads.length, 2);
  assert.ok(roads[1].lanes.includes(lane), 'on the right road');
});

test('two rivals due at one place in one step appear one after the other: the later waits until the place is free', async () => {
  // RENDEZVOUS A with its first rival entered twice: both are due on COCONUT BEACH's lane e at once.
  const { settings, course, rendezvous } = await onRoad('a');
  const twice = [settings.entries[0], settings.entries[1], ...settings.entries.slice(1)];
  const runClass = withOffer(rendezvous, course.id, () => ({ entries: twice, traffic: null, timeMargin: null }));
  const setup = (
    await prepareRun(content, catalog, plan(runClass, course, definitions.vehicles, 'TESTAROSSA'))
  ).resolve(1);
  const scene = createCourseScene(course.sections[0], course.gates, definitions.vehicles);
  const race = createCourseRace({ setup, runtime: scene.runtime });
  race.start();
  const [first, second] = race.rivals;
  const footprint = (c) => ({
    s: c.actor.vehicle.course.s,
    l: c.actor.vehicle.course.l,
    length: c.actor.model.compiledVehicle.footprint,
    width: c.actor.model.compiledVehicle.footprint,
  });
  // A rival appearing stands on no other present vehicle's footprint.
  const free = (c) =>
    [race.player, ...race.rivals].every(
      (other) => other === c || !other.present || !footprintsOverlap(footprint(c), footprint(other)),
    );
  let firstAt = null,
    secondAt = null;
  for (let tick = 0; tick < 120 / SIM_DT && secondAt === null; tick++) {
    race.advance(null);
    if (first.present && firstAt === null) {
      firstAt = tick;
      assert.ok(free(first), `the first rival appears on another vehicle at step ${tick}`);
    }
    if (second.present && secondAt === null) {
      secondAt = tick;
      assert.ok(free(second), `the second rival appears on another vehicle at step ${tick}`);
    }
  }
  assert.ok(firstAt !== null && secondAt !== null, 'both appear');
  assert.ok(secondAt > firstAt, 'the later waits');
});

test('no rival joins the run from its ending on', async () => {
  // RENDEZVOUS A from 10 m short of where its first rival joins: the step it joins in, then the same run ending in that
  // very step, and in the one after it.
  const near = async (limitMs) => {
    const run = await raceOf('a', limitMs);
    const { race, course, entries, scene } = run;
    const { section, at, offset } = entries[0].start.appears;
    throughReady(race);
    const there = lapOccurrences(scene.runtime, course).find((o) => o.section.id === section);
    const s = there.start + at - offset - 10;
    scene.runtime.refresh(s, s);
    placePlayer(run, s, 60);
    return race;
  };
  const free = await near(null);
  const steps = stepUntil(
    () => free.rivals[0].present,
    () => free.advance(null),
    STEPS_PER_SECOND,
    'the first rival joining',
  );
  assert.deepEqual(free.presenceEvents, [{ competitorId: free.rivals[0].id, kind: 'join' }]);
  for (const [end, joins] of [
    [steps, false],
    [steps + 1, true],
  ]) {
    const race = await near((end / STEPS_PER_SECOND) * 1000);
    let joined = 0;
    for (let step = 0; step < steps + STEPS_PER_SECOND; step++) {
      race.advance(null);
      joined += race.presenceEvents.length;
    }
    assert.equal(race.outcome.status, 'GAME_OVER');
    assert.equal(race.rivals[0].present, joins);
    assert.equal(joined, joins ? 1 : 0);
  }
});

/**
 * Where the road an entry's lane lies on closes in its Section: the first station from the Section's start at which
 * that lane is on the road of the Section's centre lane; the Section's end if it never is.
 */
function closing(occurrence, laneId) {
  const { section } = occurrence;
  const lane = laneOf(section, laneId);
  const length = occurrence.end - occurrence.start;
  for (let at = 0; at < length; at += 0.25) {
    const road = courseRoadsAt(section.lanes, at).find((r) => r.lanes.includes(lane));
    if (road?.lanes.includes(section.lanes.center)) return occurrence.start + at;
  }
  return occurrence.end;
}

for (const road of ROADS)
  test(`RENDEZVOUS ${road.toUpperCase()}: every rival appears on its road coming in before it closes, the player at 30 and 60 m/s`, async (t) => {
    for (const speed of [30, 60]) {
      const run = await raceOf(road);
      const { race, route, entries } = run;
      const waiting = new Map(race.rivals.map((rival, i) => [rival, entries[i]]));
      const seen = [];
      let s = null;
      for (let tick = 0; tick < 1200 / SIM_DT && waiting.size; tick++) {
        if (race.outcome.status === 'RUNNING') {
          s = (s ?? race.player.actor.vehicle.course.s) + speed * SIM_DT;
          placePlayer(run, s, speed);
        }
        race.advance(null);
        for (const [rival, entry] of waiting) {
          if (!rival.present) continue;
          waiting.delete(rival);
          const place = rival.actor.vehicle.course.s;
          const occurrence = route.at(place);
          assert.equal(occurrence.section.id, entry.start.appears.section);
          const closes = closing(occurrence, entry.start.appears.lane);
          const ahead = place - race.player.actor.vehicle.course.s;
          seen.push({ entry, rival, at: place - occurrence.start, ahead, left: closes - place });
          // Ahead of the player, its offset from it, as its place there first holds it.
          assert.ok(ahead > 0 && ahead <= entry.start.appears.offset + 0.01, `${ahead.toFixed(2)} m ahead`);
          // On the road coming in: its lane is not on the road the player drives.
          assert.ok(
            place < closes,
            `${rival.entry.vehicle.vehicleDefinition.compiledVehicle.id} at ${speed} m/s appears after it closes`,
          );
          // Stage 5's queue: once the last has appeared, from the front COUNTACH, 911 Turbo, Turbo Esprit; with the
          // GTO of stage 4 driving on, or gone with its result, the player and four rivals.
          if (entry.start.stages.first === 4 && entry.start.appears.offset === 50) {
            const queue = [...race.rivals]
              .filter((r, i) => r.present && entries[i].start.stages.first === 4)
              .sort((p, q) => q.actor.vehicle.course.s - p.actor.vehicle.course.s)
              .map((r) => r.entry.vehicle.vehicleDefinition.compiledVehicle.id);
            assert.deepEqual(queue, ['COUNTACH_5000_QV_1985', '911_TURBO_3_3_1986', 'TURBO_ESPRIT_1984']);
            assert.deepEqual(
              race.rivals
                .filter((r) => r.present || r.tally.finishSeconds !== null)
                .map((r) => r.entry.vehicle.vehicleDefinition.compiledVehicle.id),
              ['FERRARI_GTO_1984', 'COUNTACH_5000_QV_1985', '911_TURBO_3_3_1986', 'TURBO_ESPRIT_1984'],
            );
          }
        }
      }
      assert.equal(waiting.size, 0, `${[...waiting.keys()].map((r) => r.id)} never appeared at ${speed} m/s`);
      for (const { entry, rival, at, ahead, left } of seen)
        t.diagnostic(
          `${speed} m/s ${entry.start.appears.section} ${rival.entry.vehicle.vehicleDefinition.compiledVehicle.id} ` +
            `appeared ${at.toFixed(1)} m into the Section, ${ahead.toFixed(1)} m ahead of the player, ` +
            `${left.toFixed(1)} m before it closes`,
        );
    }
  });

test("stage 4's GTO does not part at stage 4's fork: it drives on through stage 5 to the goal, where no fork comes", async () => {
  // RENDEZVOUS A, the player at 60 m/s to the goal.
  const run = await raceOf('a');
  const { race, entries } = run;
  const index = entries.findIndex((e) => e.car.vehicle === 'FERRARI_GTO_1984');
  assert.deepEqual(entries[index].start.stages, { first: 3, last: 5, fork: null });
  const gto = race.rivals[index];
  const presence = [];
  // Every event after the GTO's fork.
  const after = [];
  let s = null;
  let joined = false;
  for (let tick = 0; tick < 1200 / SIM_DT && race.outcome.status !== 'GOAL'; tick++) {
    if (race.outcome.status === 'RUNNING') {
      // From where its last step ended, so that every line on the way lies within a step's sweep, however its driver
      // slowed it in that step.
      s = race.player.actor.vehicle.course.s;
      placePlayer(run, s, 60);
    }
    race.advance(null);
    for (const event of race.presenceEvents) {
      if (presence.some((e) => e.kind === 'fork')) after.push(event);
      if (event.competitorId === gto.id) presence.push({ ...event, stage: race.stage });
    }
    joined ||= gto.present;
    // Once it has joined, it is there to the goal.
    if (joined && race.outcome.status === 'RUNNING') assert.ok(gto.present, `gone in STAGE ${race.stage}`);
  }
  assert.equal(race.outcome.status, 'GOAL');
  // It joins in STAGE 3 and reaches STAGE 4's fork, once; after it stage 5's three come back, and none reaches a fork:
  // STAGE 5 ends at the GOAL.
  assert.deepEqual(
    presence.map(({ kind, stage }) => [kind, stage]),
    [
      ['join', 3],
      ['fork', 4],
    ],
  );
  assert.deepEqual(
    after.map((e) => e.kind),
    ['join', 'join', 'join'],
  );
});

for (const road of ROADS)
  test(`RENDEZVOUS ${road.toUpperCase()}: each rival of stages 1 to 4 reaches its fork once, ahead where it passes first and behind where the player does`, async () => {
    for (const ahead of [true, false]) {
      // The player at 60 m/s until a rival of stages 1 to 4 is there, then held 30 m behind it (it passes its fork
      // first) or ahead of it (the player does), closing at most 3 m a step, until its fork.
      const run = await raceOf(road);
      const { race, entries } = run;
      const rivals = race.rivals.slice(0, 4);
      assert.deepEqual(
        rivals.map((r, i) => [
          r.entry.vehicle.vehicleDefinition.compiledVehicle.id,
          entries[i].start.stages.first <= 3,
        ]),
        ['TURBO_ESPRIT_1984', '911_TURBO_3_3_1986', 'COUNTACH_5000_QV_1985', 'FERRARI_GTO_1984'].map((id) => [
          id,
          true,
        ]),
      );
      const forks = new Map(rivals.map((r) => [r, []]));
      let s = null;
      let gtoInFive = false;
      for (let tick = 0; tick < 1200 / SIM_DT && !gtoInFive; tick++) {
        const held = rivals.find((r) => r.present && forks.get(r).length === 0);
        s ??= race.player.actor.vehicle.course.s;
        if (held) {
          const target = held.actor.vehicle.course.s + (ahead ? -30 : 30);
          s += Math.max(0, Math.min(3, target - s));
          placePlayer(run, s, held.actor.vehicle.speed);
        } else {
          s += 60 * SIM_DT;
          placePlayer(run, s, 60);
        }
        race.advance(null);
        for (const event of race.presenceEvents) {
          const rival = rivals.find((r) => r.id === event.competitorId);
          if (rival && event.kind === 'fork') forks.get(rival).push({ ...event, stage: race.stage });
          // Where the player passes first at its last stage's fork, it leaves the run there and then, behind it.
          if (rival && event.kind === 'fork' && !event.ahead && rival !== rivals[3]) assert.equal(rival.present, false);
        }
        gtoInFive = race.stage === 5 && forks.get(rivals[3]).length > 0;
      }
      // Each reaches the fork at its stage's end once, as held; stages 1 to 3's leave the run there, the GTO drives on.
      rivals.forEach((rival, i) => {
        assert.deepEqual(
          forks.get(rival).map((e) => [e.ahead, e.stage, e.leaves]),
          [[ahead, i + 1, i < 3]],
          `${rival.entry.vehicle.vehicleDefinition.compiledVehicle.id} ${ahead ? 'ahead' : 'behind'}`,
        );
      });
      assert.ok(gtoInFive && rivals[3].present, 'the GTO drives on in STAGE 5');
    }
  });
