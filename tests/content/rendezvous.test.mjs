import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { trafficDraw, weightedCandidate } from '../../src/race/traffic.js';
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
  assert.ok(
    Object.values(content.files).every((files) => [...files.keys()].every((id) => !id.startsWith('rendezvous-'))),
  );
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
      [player.car, player.start],
      [
        { vehicle: 'TESTAROSSA', color: 'rosso-corsa' },
        { from: 'grid', slot: 0, stages: null },
      ],
    );
    assert.equal(road.timeMargin, outrun.classes[0].courses[k].timeMargin);
    // Stage 1's rival, in its own color, appears on COCONUT BEACH's right road, on its centre lane e, 1180 m into the
    // Section, 68 m before the median closes; stage n's after it where the road comes in at the fork before stage n, on
    // its centre lane, where it first holds it from the fork Section's start; each 50 m ahead of the player, from
    // STAGE n to its fork, the first of its last stage, the GTO of stage 4 on to the goal.
    const course = document(road.course);
    const joins = course.sections.filter((section) => laneIds(section).some((lane) => 'ghijkl'.includes(lane)));
    assert.equal(joins.length, 4);
    const centre = (section) => (laneIds(section).includes('h') ? 'h' : 'k');
    const at = (n) =>
      n === 0
        ? { section: 'coconut-beach', at: 1180, lane: 'e' }
        : { section: joins[n - 1].id, at: 0, lane: centre(joins[n - 1]) };
    // At stage 5 the other three come back where the road comes in, one behind another on its centre lane at the car
    // grid's 12 m, from the front the Countach, the 911 Turbo and the Turbo Esprit, 74 to 50 m ahead of the player;
    // they drive to the goal.
    const queue = rivals.slice(0, 3).reverse();
    assert.deepEqual(
      others.map(({ car, start }) => [car, start]),
      [
        ...rivals.map((vehicle, n) => [
          { vehicle, color: own(vehicle) },
          {
            from: 'road',
            stages: { first: Math.max(1, n), last: n === 3 ? 5 : n + 1, fork: n === 3 ? null : 1 },
            appears: { ...at(n), offset: 50 },
          },
        ]),
        ...queue.map((vehicle, n) => [
          { vehicle, color: own(vehicle) },
          { from: 'road', stages: { first: 4, last: 5, fork: null }, appears: { ...at(4), offset: 74 - 12 * n } },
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

test('on every road each rival of stages 1 to 4 speaks as it joins and at its forks, whoever passed first; at 5 one says it for all', () => {
  const [{ entries: first }, ...others] = series.classes[0].courses;
  const said = first.map(({ messages }) => messages);
  for (const road of others)
    assert.deepEqual(
      road.entries.map(({ messages }) => messages),
      said,
      road.course,
    );
  const [player, ...rivals] = said;
  assert.equal(player, null);
  const both = (fork) => fork !== null && fork.ahead !== null && fork.behind !== null;
  // At the fork it leaves at, or for the GTO, which leaves at none, at each it goes on at (K, 2026-12-20).
  assert.deepEqual(
    rivals.slice(0, 4).map(({ join, fork, onward }) => [join !== null, both(fork), both(onward)]),
    [
      [true, true, false],
      [true, true, false],
      [true, true, false],
      [true, false, true],
    ],
  );
  // Of the three that come back together the first says one line for all, and nothing at a fork.
  const [together, ...rest] = rivals.slice(4);
  assert.deepEqual([together.join !== null, together.fork, together.onward], [true, null, null]);
  assert.deepEqual(rest, [null, null]);
});

test('SPORTS CARS: the RX-7 on TOP SPEED REJOINED, no clock, three American rivals each on its own course', () => {
  const sports = series.classes.find((c) => c.id === 'top-speed');
  assert.equal(sports.title, 'SPORTS CARS');
  assert.deepEqual(sports.vehicles, ['RX_7_TURBO_II_1987']);
  assert.deepEqual(
    sports.courses.map((road) => road.course),
    ['a', 'b', 'c', 'd'].map((c) => `top-speed-${c}-rejoined`),
  );
  for (const road of sports.courses) {
    const [player, ...rivals] = road.entries;
    assert.deepEqual(
      [player.car, player.start],
      [
        { vehicle: 'RX_7_TURBO_II_1987', color: 'sunrise-red' },
        { from: 'grid', slot: 0, stages: null },
      ],
    );
    // Four cars drive A to D, one each (K, 2026-12-21): the rivals the other three courses in their order, the C3 the
    // first, the C4 the second and the Trans Am the third, each its own road and nothing else.
    const others = ['a', 'b', 'c', 'd'].map((c) => `top-speed-${c}-rejoined`).filter((c) => c !== road.course);
    assert.deepEqual(
      rivals.map((e) => [e.car, e.start, e.messages.onward]),
      [
        ['CORVETTE_C3_1970', 'daytona-yellow'],
        ['CORVETTE_C4_1984', 'white'],
        ['PONTIAC_FIREBIRD_TRANS_AM_1979', 'starlight-black'],
      ].map(([vehicle, color], k) => [{ vehicle, color }, { from: 'course', course: others[k] }, null]),
    );
    // Its traffic is ARCADE TRIBUTE - TOP SPEED's lane group alone.
    assert.deepEqual(
      road.traffic.map((group) => group.path),
      ['lane'],
    );
  }
});
