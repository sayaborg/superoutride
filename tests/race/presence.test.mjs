import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { courseBoundaryAt } from '../../src/course/course-boundaries.js';
import { createCourseRace } from '../../src/race/course-race.js';
import { STEPS_PER_SECOND } from '../../src/race/fixed-step.js';
import { prepareRun } from '../../src/race/run-preparation.js';
import { placeVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';
import { ringDocument, withCentreLine, withCourses } from '../course/ring-course.mjs';
import { fieldClass, plan, withOffer } from './field-class.mjs';
import { throughReady } from './run-steps.mjs';

// Whether a rival is in the run is decided once a step, by where it and the player were and are: it appears whole on its
// lane inside its part or not at all, and leaves at its fork however late it came.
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
const VEHICLE = 'TESTAROSSA';

/** A run of `runClass` on `course` through READY, seed 1; a made course's racing line is its centre lane's. */
async function raceOf(source, runClass, course) {
  const setup = (await prepareRun(source, catalog, plan(runClass, course, definitions.vehicles, VEHICLE))).resolve(1);
  const scene = createCourseScene(course.sections[0], course.gates, definitions.vehicles);
  const race = createCourseRace({ setup, runtime: scene.runtime });
  race.start();
  return { race, scene, setup };
}

/** Puts the player at route station `s` on the racing line at `speed`, having swept nothing to get there. */
function placePlayer({ race, scene }, s, speed) {
  const { body } = race.player;
  const l = race.laneField.racingLine.at(s);
  placeVehicle(scene.runtime.readers, body.vehicle, body.model, { s, l, turn: 0, speed });
  Object.assign(body.previous, { s, l });
}

/**
 * A made course's own race: the player alone on its grid and one rival appearing in its one stage, `offset` metres off
 * the player from `at` metres into Section `section` on lane `lane`.
 */
async function appearingOn(document, { section, at, lane, offset }) {
  const source = withCourses(content, { made: document });
  const course = await loadDeliveredCourse(source, 'made', materials);
  const runClass = withOffer(fieldClass(course, definitions.vehicles, VEHICLE), 'made', ({ entries }) => ({
    entries: [
      ...entries,
      {
        ...entries[0],
        start: { from: 'road', stages: { first: 1, last: 1, fork: null }, appears: { section, at, lane, offset } },
      },
    ],
  }));
  return { ...(await raceOf(withCentreLine(source, course), runClass, course)), course };
}

test('a rival appearing just before the parting it leaves at leaves there, and at it or past it never comes', async () => {
  // RENDEZVOUS A's first rival, due 5 m before its fork on the lane drivers drive there; the player set down so that its
  // place is `off` metres from the fork.
  const course = await loadDeliveredCourse(content, 'outrun-a', materials);
  const [first] = course.sections;
  const appears = {
    section: first.id,
    at: first.coordinates.domain.end - 5,
    lane: first.lanes.center.id,
    offset: 50,
  };
  const runClass = withOffer(series.seriesClass('rendezvous', 'outrun'), course.id, ({ entries }) => ({
    entries: [entries[0], { ...entries[1], start: { ...entries[1].start, appears } }],
    traffic: null,
  }));
  for (const [off, comes] of [
    [-0.1, true],
    [-1, true],
    [0, false],
    [1, false],
  ]) {
    const run = await raceOf(content, runClass, course);
    const { race, scene } = run;
    const [rival] = race.rivals;
    const { leavesAt } = rival.entry;
    throughReady(race);
    // At rest, the player's place at the step's end is the one it is set down at.
    const s = leavesAt - appears.offset + off;
    scene.runtime.refresh(s, s);
    placePlayer(run, s, 0);
    const events = [];
    for (let step = 0; step < 8 * STEPS_PER_SECOND; step++) {
      race.advance({ steering: 0, throttle: false, brake: true });
      // One waiting or gone has no vehicle.
      assert.equal(rival.body === null, ['waiting', 'left'].includes(rival.standing.kind));
      const mine = race.presenceEvents.filter((event) => event.competitorId === rival.id);
      events.push(...mine);
      // In the very step it passes the fork it is off the road, on the one not taken or gone.
      if (mine.some((event) => event.kind === 'fork')) assert.ok(['onWay', 'left'].includes(rival.standing.kind));
      if (rival.standing.kind === 'driving') assert.ok(rival.actor.vehicle.course.s < leavesAt, `${off} m`);
    }
    assert.equal(rival.standing.kind, 'left', `${off} m`);
    assert.deepEqual(
      events.map(({ kind, ahead, leaves }) => [kind, ahead, leaves]),
      comes
        ? [
            ['join', undefined, undefined],
            ['fork', true, true],
          ]
        : [],
      `${off} m`,
    );
  }
});

test('an appearance whose place lies at the end of its stage or past the end of the road never comes', async () => {
  // The ring's first Section alone, a road ending 368 m on, its finish at 230 m; the player on its grid at 150 m.
  const line = ringDocument((document) => {
    const [section] = document.sections;
    Object.assign(document, { kind: 'LINEAR', maxLaps: 1, sections: [section] });
    section.gates[1] = { kind: 'finish', id: 'LINE-FINISH', at: { joint: 'c0', offset: 30 } };
    section.exit = null;
  });
  for (const [offset, comes] of [
    [79, true],
    [80, false],
    [300, false],
  ]) {
    const { race } = await appearingOn(line, { section: 'sector-1', at: 200, lane: 'a', offset });
    const [rival] = race.rivals;
    assert.equal(race.player.actor.vehicle.course.s, 150);
    throughReady(race, { steering: 0, throttle: false, brake: true });
    race.advance({ steering: 0, throttle: false, brake: true });
    assert.equal(rival.standing.kind, comes ? 'driving' : 'left', `${offset} m`);
  }
});

test('a rival due where its lane is moving over a median to another waits until it is on that one', async () => {
  // The ring's Sector 2 with a median 4 m wide opening between its lanes, on asphalt or with none on it, and lane b
  // ending 130 m to 150 m in: at the speed a driver may drive the move over to lane a is over 100 m long.
  const width = (...points) => [
    ...points.map(([offset, width]) => ({ at: { joint: 's1', offset }, width })),
    { at: { joint: 'end', offset: 0 }, width: points.at(-1)[1] },
  ];
  for (const paved of [true, false]) {
    const ring = ringDocument((document) => {
      const [, section] = document.sections;
      const [a, b] = section.lanes;
      section.lanes = [
        a,
        { kind: 'median', width: width([0, 0], [20, 4], [180, 4], [195, 0]) },
        { ...b, width: width([0, 5], [130, 5], [150, 0], [170, 0], [190, 5]) },
      ];
      const [ground] = section.strips;
      if (!paved)
        section.strips = [
          { ...ground, right: { lane: 'a', side: 'right', offset: 0 } },
          { ...ground, left: { lane: 'b', side: 'left', offset: 0 } },
        ];
      document.sections[0].gates = document.sections[0].gates.filter((gate) => gate.kind !== 'checkpoint');
    });
    const run = await appearingOn(ring, { section: 'sector-2', at: 40, lane: 'b', offset: 50 });
    const { race, scene } = run;
    const [rival] = race.rivals;
    throughReady(race);
    const start = scene.runtime.route.occurrences.find((o) => o.section.id === 'sector-2').start;
    placePlayer(run, start, 20);
    let at = null;
    for (let step = 0; step < 20 * STEPS_PER_SECOND && at === null; step++) {
      race.advance(null);
      if (rival.present) at = rival.actor.vehicle.course;
    }
    assert.ok(at !== null, 'it never came');
    const occurrence = scene.runtime.route.at(at.s);
    const [lane] = occurrence.section.lanes.elements;
    assert.ok(at.s > start + 130, `at ${at.s - start} m`);
    assert.equal(at.l, courseBoundaryAt(lane.lane.center, at.s - occurrence.start) - occurrence.lateralOrigin);
  }
});
