import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { trafficDraw, weightedCandidate } from '../../src/race/traffic.js';
import { runMessages } from '../../src/race/run-setup.js';
import { createRunMessages } from '../../src/shell/run-messages.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { HUD_DURATIONS } from '../../src/shell/run-hud.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';

const content = await readDeliveredContent();
const { vehicles } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const catalog = await loadSeriesCatalog(
  content,
  vehicles,
  await loadScreenPictures(content),
  await loadMusic(content, TEXT_COLUMNS),
);
const series = catalog.series.find((s) => s.id === 'rendezvous');
const outrun = catalog.series.find((s) => s.id === 'arcade-tribute-outrun');
const ROADS = ['a', 'b', 'c-left', 'c-right', 'd', 'e'];
const document = (id) =>
  JSON.parse(readFileSync(new URL(`../../content/originals/courses/${id}.course.json`, import.meta.url), 'utf8'));
const laneIds = (section) => section.lanes.filter((lane) => lane.kind === 'lane').map((lane) => lane.id);

test("RENDEZVOUS runs OUTRUN's six roads and TOP SPEED's four REJOINED on their racing lines, and has none of its own", () => {
  assert.equal(series.racingLines, 'borrowed');
  const outrunRoads = ['outrun', ROADS.map((road) => `outrun-${road}`)];
  const shown = (s) => s.classes.map((runClass) => [runClass.id, runClass.courses.map((road) => road.course)]);
  assert.deepEqual(shown(outrun), [outrunRoads]);
  assert.deepEqual(shown(series), [
    outrunRoads,
    ['top-speed', ['a', 'b', 'c', 'd'].map((c) => `top-speed-${c}-rejoined`)],
  ]);
  assert.equal(series.classes[0].title, 'SUPERCARS');
  assert.ok(content.manifest.files.every((file) => !file.id.startsWith('rendezvous-')));
});

test("RENDEZVOUS: the TESTAROSSA on the grid, OUTRUN's clock, a rival a stage where its road comes in, and all four at the last", () => {
  assert.ok(series && !series.title.startsWith('ARCADE TRIBUTE'));
  const rivals = ['TURBO_ESPRIT_1984', '911_TURBO_3_3_1986', 'COUNTACH_5000_QV_1985', 'FERRARI_GTO_1984'];
  const own = (id) => vehicles.find((v) => v.compiledVehicle.id === id).listing.visuals.palette;
  const [runClass] = series.classes;
  assert.deepEqual(runClass.vehicles, ['TESTAROSSA']);
  runClass.courses.forEach((road, k) => {
    const [player, ...others] = road.entries;
    assert.deepEqual(
      [player.vehicle, player.color, player.stages, player.slot, player.appears],
      ['TESTAROSSA', 'rosso-corsa', null, 0, null],
    );
    assert.equal(road.timeMargin, outrun.classes[0].courses[k].timeMargin);
    // Stage 1's rival, in its own color, appears on COCONUT BEACH's right road, on its centre lane e, once the player
    // passes 1130 m into the Section, 116 m before the median closes; stage n's after it where the road comes in at
    // the fork before stage n, on its centre lane, from the fork Section's start; each 50 m ahead of the player, from
    // STAGE n to its fork, the first of its last stage, the GTO of stage 4 on to the goal.
    const course = document(road.course);
    const joins = course.sections.filter((section) => laneIds(section).some((lane) => 'ghijkl'.includes(lane)));
    assert.equal(joins.length, 4);
    const centre = (section) => (laneIds(section).includes('h') ? 'h' : 'k');
    const at = (n) =>
      n === 0
        ? { section: 'coconut-beach', at: 1130, lane: 'e' }
        : { section: joins[n - 1].id, at: 0, lane: centre(joins[n - 1]) };
    // At stage 5 the other three come back where the road comes in, one behind another on its centre lane at the car
    // grid's 12 m, from the front the Countach, the 911 Turbo and the Turbo Esprit, 74 to 50 m ahead of the player;
    // they drive to the goal.
    const queue = rivals.slice(0, 3).reverse();
    assert.deepEqual(
      others.map((entry) => [entry.vehicle, entry.color, entry.stages, entry.slot, entry.appears]),
      [
        ...rivals.map((vehicle, n) => [
          vehicle,
          own(vehicle),
          { first: Math.max(1, n), last: n === 3 ? 5 : n + 1, fork: n === 3 ? null : 1 },
          null,
          { ...at(n), offset: 50 },
        ]),
        ...queue.map((vehicle, n) => [
          vehicle,
          own(vehicle),
          { first: 4, last: 5, fork: null },
          null,
          { ...at(4), offset: 74 - 12 * n },
        ]),
      ],
    );
  });
});

test("RENDEZVOUS in OUTRUN's traffic: one lane group, OUTRUN's seven cars weighing 3 and three motorcycles 1", () => {
  const cars = outrun.classes[0].courses[0].traffic.find((group) => group.path === 'lane').vehicles;
  const bikes = ['PX200E_ARCOBALENO', 'R80_GS_PARIS_DAKAR', 'CB900F_1981'];
  const { courses } = series.classes[0];
  for (const road of courses) {
    assert.equal(road.traffic.length, 1);
    const [group] = road.traffic;
    // Its density is each road's own (Stage LW-2).
    assert.deepEqual([group.path, group.speedKilometersPerHour], ['lane', 90]);
    assert.deepEqual(group.vehicles, [...cars, ...bikes]);
    assert.deepEqual(group.weights, [...cars.map(() => 3), ...bikes.map(() => 1)]);
    for (const id of bikes) assert.equal(vehicles.find((v) => v.compiledVehicle.id === id).listing.form, 'bike');
  }
  // Over 24 000 positions each vehicle is drawn about as often as its weight: a car 1/8, a motorcycle 1/24.
  const [group] = courses[0].traffic;
  const candidates = group.vehicles.map((vehicle, k) => ({ vehicle, weight: group.weights[k] }));
  const counts = new Map(group.vehicles.map((vehicle) => [vehicle, 0]));
  const draws = 24000;
  for (let position = 0; position < draws; position++) {
    const { vehicle } = weightedCandidate(candidates, trafficDraw(7, 'vehicle', position, 24));
    counts.set(vehicle, counts.get(vehicle) + 1);
  }
  for (const [vehicle, count] of counts) {
    const expected = (draws * (bikes.includes(vehicle) ? 1 : 3)) / 24;
    assert.ok(Math.abs(count - expected) < expected * 0.1, `${vehicle}: ${count} of ${draws}, about ${expected}`);
  }
});

test('every road shows the same messages: each stage 1 to 4 rival, by its name, joins and says at its fork who passed first; at 5 all say one', () => {
  // Its join, and at its fork its line where it passes first and where the player does (K, 2026-12-08): the fork it
  // leaves at, or for the GTO, which leaves at none, each fork it goes on at (K, 2026-12-20).
  const lines = {
    TURBO_ESPRIT_1984: [
      'Hey there! Mind if I tag along?',
      'This is me. Better luck next time, mate!',
      'Fair play, mate. You had me there.',
    ],
    '911_TURBO_3_3_1986': [
      "Nice car. Let's see what it can do.",
      'Good drive. Not quite enough, though.',
      'Impressive. Until next time.',
    ],
    COUNTACH_5000_QV_1985: [
      'Ciao, bello! Room for one more?',
      "Arrivederci! Don't miss me too much!",
      "Mamma mia, you're fast! Arrivederci!",
    ],
    FERRARI_GTO_1984: [
      'Some roads are too good to drive alone.',
      'Same way? Then follow me into the sun.',
      "Going my way? Lead on, I'm right behind.",
    ],
  };
  const vehicleOf = (id) => vehicles.find((v) => v.compiledVehicle.id === id);
  const nameOf = (id) => {
    const { manufacturer, model } = vehicleOf(id).listing.metadata;
    return `${manufacturer} ${model}`;
  };
  for (const road of series.classes[0].courses) {
    // Each rival of stages 1 to 4 joins and reaches a fork, here both ways, in turn; the three of stage 5 join
    // together and, were they to reach one, say nothing at a fork: the run shows each message for its time, one at a
    // time, in that order.
    const rivals = road.entries.slice(1);
    const entries = rivals.map((entry, i) => ({
      id: `r${i}`,
      messages: runMessages(entry.messages, vehicleOf(entry.vehicle)),
    }));
    const ids = rivals.map((_, i) => `r${i}`);
    const fork = (competitorId, ahead, leaves) => ({ competitorId, kind: 'fork', ahead, leaves });
    const events = [
      ...ids
        .slice(0, 4)
        .flatMap((id, n) => [[{ competitorId: id, kind: 'join' }], [fork(id, true, n < 3)], [fork(id, false, n < 3)]]),
      ids.slice(4).map((id) => ({ competitorId: id, kind: 'join' })),
      ids.slice(4).flatMap((id) => [fork(id, true, false), fork(id, false, false)]),
    ];
    const shown = [];
    const messages = createRunMessages(entries);
    const steps = Math.round(HUD_DURATIONS.message / SIM_DT);
    for (const step of events) {
      messages.step(step);
      for (let k = 0; k < steps; k++) {
        if (messages.shown && shown.at(-1) !== messages.shown) shown.push(messages.shown);
        messages.step([]);
      }
    }
    assert.deepEqual(
      shown.map(({ speaker, text }) => [speaker, text]),
      [...Object.entries(lines).flatMap(([id, said]) => said.map((text) => [nameOf(id), text])), ['ALL', 'Miss us?']],
      road.course,
    );
    // Each line fits the text layer's line.
    for (const said of Object.values(lines)) for (const text of said) assert.ok(text.length <= TEXT_COLUMNS, text);
  }
});

test('SPORTS CARS: the RX-7 on TOP SPEED REJOINED, no clock, three American rivals meeting at merges and parting at forks', () => {
  const sports = series.classes.find((c) => c.id === 'top-speed');
  assert.equal(sports.title, 'SPORTS CARS');
  assert.deepEqual(sports.vehicles, ['RX_7_TURBO_II_1987']);
  assert.deepEqual(
    sports.courses.map((road) => road.course),
    ['a', 'b', 'c', 'd'].map((c) => `top-speed-${c}-rejoined`),
  );
  for (const road of sports.courses) {
    const [player, ...rivals] = road.entries;
    assert.deepEqual([player.vehicle, player.color, player.slot], ['RX_7_TURBO_II_1987', 'sunrise-red', 0]);
    // Slowest first, each from its stage to the fork it leaves at; all three again from STAGE 4's merges to the GOAL,
    // each 50 m ahead of the player as it reaches a merge, from the lane two from P on the side its road came in by, the
    // Trans Am and the C4 at the last one by the car grid's 12 m.
    const appearing = (e) => [e.appears.at, e.appears.offset, 'be'.includes(e.appears.lane)];
    assert.deepEqual(
      rivals.map((e) => [e.vehicle, e.color, e.stages, appearing(e)]),
      [
        ['PONTIAC_FIREBIRD_TRANS_AM_1979', 'starlight-black', { first: 1, last: 3, fork: 1 }, [0, 50, false]],
        ['CORVETTE_C4_1984', 'white', { first: 2, last: 4, fork: 1 }, [0, 50, true]],
        ['CORVETTE_C3_1970', 'daytona-yellow', { first: 3, last: 4, fork: 2 }, [0, 50, true]],
        ['PONTIAC_FIREBIRD_TRANS_AM_1979', 'starlight-black', { first: 4, last: 5, fork: null }, [0, 74, true]],
        ['CORVETTE_C4_1984', 'white', { first: 4, last: 5, fork: null }, [0, 62, true]],
        ['CORVETTE_C3_1970', 'daytona-yellow', { first: 4, last: 5, fork: null }, [0, 50, true]],
      ],
    );
    // The gathering comes back at STAGE 4's two merges: the C3 at the first, the other two together at the last.
    const [transAm, c4, c3] = rivals.slice(3).map((e) => e.appears.section);
    assert.equal(transAm, c4);
    assert.notEqual(c3, c4);
    // Its traffic is ARCADE TRIBUTE - TOP SPEED's lane group alone.
    assert.deepEqual(
      road.traffic.map((group) => group.path),
      ['lane'],
    );
  }
});
