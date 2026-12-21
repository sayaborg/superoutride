import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { admitSeriesClass, classOnCourse, loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { prepareRun } from '../../src/race/run-preparation.js';
import { createCourseRace } from '../../src/race/course-race.js';
import { createCourseLaneField, LINE } from '../../src/race/course-lane-field.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { courseBoundaryAt } from '../../src/course/course-boundaries.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';
import { placeVehicle } from '../../src/vehicle/physics/vehicle-physics.js';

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
const RX_7 = 'RX_7_TURBO_II_1987';

/** RENDEZVOUS's SPORTS CARS on TOP SPEED `road` REJOINED without traffic, seed `seed`, started. */
async function raceOf(road, seed) {
  const course = await loadDeliveredCourse(content, `top-speed-${road}-rejoined`, materials);
  const settings = classOnCourse(series.seriesClass('rendezvous', 'top-speed'), course, RX_7, definitions.vehicles);
  const runClass = requireLoaded(
    admitSeriesClass({ ...settings, traffic: null }, course, definitions.vehicles, 'test'),
  );
  const request = { mode: 'RACE', vehicleId: RX_7, color: null };
  const setup = (await prepareRun(content, catalog, course, runClass, request, 0)).resolve(seed);
  const scene = createCourseScene(course.sections[0], course.gates, definitions.vehicles);
  const race = createCourseRace({ setup, runtime: scene.runtime });
  race.start();
  const lanes = createCourseLaneField(scene.runtime.route, setup.racingLines);
  return { race, scene, lanes, course, route: scene.runtime.route, entries: settings.entries.slice(1) };
}

/**
 * Each rival's events, from GO until every one of the last stretches has finished, and where each one coming in first
 * stood: the player at 60 m/s on the racing line through the GOAL.
 */
async function runOf(road, seed) {
  const { race, scene, lanes, course, route, entries } = await raceOf(road, seed);
  const events = race.rivals.map(() => []);
  const comings = new Map();
  const last = race.rivals.filter((_, i) => entries[i].stages.fork === null);
  // The GOAL's station, once the Route is laid as far.
  const finish = () =>
    route.occurrences.flatMap((o) => {
      const interval = course.gates.intervals.find((x) => x.section === o.section);
      return interval.finish ? [o.start + interval.finish.at.s] : [];
    })[0] ?? Infinity;
  // The race ends at the player's GOAL; the field drives on, and each of the last stretches reaches the GOAL's line
  // while it takes part.
  const reached = new Set();
  const through = () => last.every((r) => reached.has(r));
  let s = null;
  for (let tick = 0; tick < 1500 / SIM_DT && (race.outcome.status !== 'GOAL' || !through()); tick++) {
    // On past the GOAL too, as far as the road goes, so that no one behind it is held up.
    if (race.outcome.status === 'RUNNING' || (s !== null && s + 60 * SIM_DT < route.occurrences.at(-1).end - 20)) {
      s = (s ?? race.player.actor.vehicle.course.s) + 60 * SIM_DT;
      const { body } = race.player;
      placeVehicle(scene.runtime.readers, body.vehicle, body.model, {
        s,
        l: lanes.targetL(s, { lane: LINE, at: 0 }),
        turn: 0,
        speed: 60,
      });
      body.previous.s = s;
      body.previous.l = body.vehicle.course.l;
    }
    race.advance(null);
    for (const r of last) if (r.present && r.actor.vehicle.course.s > finish()) reached.add(r);
    for (const event of race.presenceEvents) {
      const i = race.rivals.findIndex((r) => r.id === event.competitorId);
      events[i].push(event.kind === 'join' ? ['join', race.stage] : ['fork', event.leaves]);
      if (event.kind === 'join')
        comings.set(i, { ...race.rivals[i].actor.vehicle.course, player: race.player.actor.vehicle.course.s });
    }
  }
  assert.equal(race.outcome.status, 'GOAL');
  return { race, events, comings, course, route, entries, last, through };
}

const RIVALS = ['CORVETTE_C3_1970', 'CORVETTE_C4_1984', 'PONTIAC_FIREBIRD_TRANS_AM_1979'];

// One rule (K, 2026-12-21: at a fork always goodbye, at a merge always hello): the rivals drive the other three courses,
// each its own road, coming in where its road joins the player's and leaving where they part.
for (const road of ['a', 'b', 'c', 'd'])
  for (const seed of [0, 1, 2])
    test(`SPORTS CARS on ${road.toUpperCase()} REJOINED, seed ${seed}: every fork parts someone, every merge brings someone, all four reach the GOAL`, async () => {
      const { race, events, comings, course, route, entries, last, through } = await runOf(road, seed);
      const words = ['a', 'b', 'c', 'd'].filter((w) => w !== road).map((w) => `top-speed-${w}-rejoined`);
      // Where the player's road parts and joins, by route station, and the stage each lies in.
      const gates = route.occurrences.flatMap((o) => {
        const i = course.gates.intervals.find((x) => x.section === o.section);
        return [...i.checkpoints, ...(i.finish ? [i.finish] : [])].map((g) => o.start + g.at.s);
      });
      const stageAt = (s) => gates.filter((g) => g <= s).length + 1;
      const along = (kind) =>
        route.occurrences.flatMap((o) => {
          const interval = course.gates.intervals.find((x) => x.section === o.section);
          return interval[kind].map((g) => ({ g, section: o.section.id, s: o.start + g.at.s }));
        });
      const [partings, joinings] = [along('partings'), along('joinings')];
      // Each stretch comes in at a joining that names its course and leaves at the parting the next one mirrors: the
      // `fork`-th of its last stage beyond where it comes in.
      const joinedAt = (e) => joinings.find((j) => j.section === e.appears.section).s;
      const leavesAt = (e) =>
        e.stages.fork === null
          ? null
          : partings.filter((p) => p.s > joinedAt(e) && stageAt(p.s) === e.stages.last)[e.stages.fork - 1].s;
      const left = entries.map(leavesAt).filter((at) => at !== null);
      for (const p of partings) assert.ok(left.includes(p.s), `No one parts at ${p.section}`);
      for (const j of joinings) {
        const coming = entries.filter((e) => e.appears.section === j.section);
        assert.ok(coming.length > 0, `No one comes in at ${j.section}`);
        // Each on the joining's lane, 50 m ahead as an appearing rival is, once the lane has room.
        assert.ok(coming.every((e) => e.appears.offset === 50 && e.appears.lane === j.g.lane));
      }
      // Each stretch is one of the three, in its own color, on its own course; joining's words.
      for (const e of entries) {
        const rival = RIVALS.indexOf(e.vehicle);
        assert.ok(rival >= 0, e.vehicle);
        const j = joinings.find((x) => x.section === e.appears.section).g;
        assert.ok(j.courses.includes(words[rival]), `${e.vehicle} comes in on ${j.courses}, not ${words[rival]}`);
      }
      // At run time each comes in once, in its first stage, and passes each parting beyond its joining up to its last
      // stage, leaving at the one its stretch ends at, the last ones not at all: what the settings expect, derived
      // before the events are read.
      race.rivals.forEach((r, i) => {
        const e = entries[i],
          end = leavesAt(e);
        const passed = partings.filter(
          (p) => p.s > joinedAt(e) && stageAt(p.s) <= e.stages.last && (end === null || p.s <= end),
        );
        const expected = [['join', e.stages.first], ...passed.map((p) => ['fork', p.s === end])];
        assert.deepEqual(events[i], expected, `${r.id} events ${JSON.stringify(events[i])}`);
      });
      // All four reach the GOAL: the player, and the last stretch of each of the three through its line.
      assert.deepEqual(last.map((r) => entries[race.rivals.indexOf(r)].vehicle).sort(), [...RIVALS].sort());
      assert.ok(through(), 'Not every rival reached the GOAL');
      // Each comes in on its lane of the road, where that lane first holds it, its offset ahead of the player.
      for (const [i, at] of comings) {
        const o = route.at(at.s);
        const lane = o.section.lanes.elements.find(
          (e) => e.kind === 'lane' && e.lane.id === entries[i].appears.lane,
        ).lane;
        const [l, r] = [lane.left, lane.right].map((b) => courseBoundaryAt(b, at.s - o.start) - o.lateralOrigin);
        assert.ok(at.l > l && at.l < r, `${entries[i].vehicle} came in at ${at.l.toFixed(1)}, not in its lane`);
        assert.ok(
          Math.abs(at.s - at.player - entries[i].appears.offset) < 0.05,
          `${entries[i].vehicle} came in ${(at.s - at.player).toFixed(2)} ahead at ${at.s.toFixed(1)} on ${entries[i].appears.lane}`,
        );
      }
    });
