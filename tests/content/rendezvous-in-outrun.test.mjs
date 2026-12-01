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
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';

const content = await readDeliveredContent();
const { vehicles } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const catalog = await loadSeriesCatalog(
  content,
  vehicles,
  await loadScreenPictures(content),
  await loadMusic(content, TEXT_COLUMNS),
);
const series = catalog.series.find((s) => s.id === 'rendezvous-in-outrun');
const outrun = catalog.series.find((s) => s.id === 'arcade-tribute-outrun');
const ROADS = ['a', 'b', 'c-left', 'c-right', 'd', 'e'];
const document = (id) =>
  JSON.parse(readFileSync(new URL(`../../content/originals/courses/${id}.course.json`, import.meta.url), 'utf8'));
const laneIds = (section) => section.lanes.filter((lane) => lane.kind === 'lane').map((lane) => lane.id);
const gateIds = (course, kind) =>
  course.sections.flatMap((section) => section.gates.filter((gate) => gate.kind === kind).map((gate) => gate.id));

test("RENDEZVOUS in OUTRUN's roads begin every stage where a road comes in, and run OUTRUN's LONG roads' stages", () => {
  for (const road of ROADS) {
    const course = document(`rendezvous-in-outrun-${road}`);
    const own = document(`outrun-${road}`);
    // The start: the player's road the left one (d, e, f), the road coming in on the right (j, k, l) from 362.
    const [start, joined] = course.sections;
    assert.equal(course.entry, 'coconut-beach-start');
    assert.deepEqual([start.id, laneIds(start)], ['coconut-beach-start', ['d', 'e', 'f']]);
    assert.deepEqual([joined.id, laneIds(joined)], ['coconut-beach-start-2', ['d', 'e', 'f', 'j', 'k', 'l']]);
    // Five stages, each begun where a road comes in (lanes g, h, i or j, k, l); OUTRUN's own road joins four.
    const joins = (c) => c.sections.filter((section) => laneIds(section).some((lane) => 'ghijkl'.includes(lane)));
    assert.equal(joins(course).length, 5, road);
    assert.equal(joins(own).length, 4, road);
    // COCONUT BEACH has its checkpoint as a stage from a fork; the forks and the goal are its LONG road's.
    assert.deepEqual(gateIds(course, 'checkpoint'), ['COCONUT BEACH-CP', ...gateIds(own, 'checkpoint')]);
    assert.deepEqual(gateIds(course, 'finish'), gateIds(own, 'finish'));
    assert.equal(gateIds(course, 'parting').length, gateIds(own, 'parting').length);
  }
});

test("RENDEZVOUS IN OUTRUN: the TESTAROSSA on the grid, OUTRUN's clock, a rival a stage where its road comes in, and all four at the last", () => {
  assert.ok(series && !series.title.startsWith('ARCADE TRIBUTE'));
  assert.deepEqual(
    series.classes.map((runClass) => runClass.course),
    ROADS.map((road) => `rendezvous-in-outrun-${road}`),
  );
  const rivals = ['TURBO_ESPRIT_1984', '911_TURBO_3_3_1986', 'COUNTACH_5000_QV_1985', 'FERRARI_GTO_1984'];
  const own = (id) => vehicles.find((v) => v.compiledVehicle.id === id).listing.visuals.palette;
  series.classes.forEach((runClass, k) => {
    assert.deepEqual(runClass.vehicles, ['TESTAROSSA']);
    const [player, ...others] = runClass.entries;
    assert.deepEqual(
      [player.vehicle, player.color, player.stages, player.slot, player.ahead],
      ['TESTAROSSA', 'rosso-corsa', null, 0, null],
    );
    assert.equal(runClass.timeMargin, outrun.classes[k].timeMargin);
    // Stage n's rival, in its own color, appears where the road comes in at stage n's head, on its centre lane, 40 m
    // ahead (for now), from STAGE n to STAGE n + 1.
    const course = document(runClass.course);
    const joins = course.sections.filter((section) => laneIds(section).some((lane) => 'ghijkl'.includes(lane)));
    const centre = (section) => (laneIds(section).includes('h') ? 'h' : 'k');
    // At stage 5's head all four come back, by the same rule, one behind another on its centre lane at the car grid's
    // 12 m: the first met foremost, the last 40 m ahead; they drive to the goal.
    assert.deepEqual(
      others.map((entry) => [entry.vehicle, entry.color, entry.stages, entry.slot, entry.ahead]),
      [
        ...rivals.map((vehicle, n) => [
          vehicle,
          own(vehicle),
          { first: n + 1, last: n + 2 },
          null,
          { distance: 40, section: joins[n].id, lane: centre(joins[n]) },
        ]),
        ...rivals.map((vehicle, n) => [
          vehicle,
          own(vehicle),
          { first: 5, last: 6 },
          null,
          { distance: 40 + 12 * (3 - n), section: joins[4].id, lane: centre(joins[4]) },
        ]),
      ],
    );
  });
});

test("RENDEZVOUS in OUTRUN's traffic: one lane group, OUTRUN's seven cars weighing 3 and three motorcycles 1", () => {
  const cars = outrun.classes[0].traffic.find((group) => group.path === 'lane').vehicles;
  const bikes = ['PX200E_ARCOBALENO', 'R80_GS_PARIS_DAKAR', 'CB900F_1981'];
  for (const runClass of series.classes) {
    assert.equal(runClass.traffic.length, 1);
    const [group] = runClass.traffic;
    assert.deepEqual([group.path, group.density, group.speedKilometersPerHour], ['lane', 6, 90]);
    assert.deepEqual(group.vehicles, [...cars, ...bikes]);
    assert.deepEqual(group.weights, [...cars.map(() => 3), ...bikes.map(() => 1)]);
    for (const id of bikes) assert.equal(vehicles.find((v) => v.compiledVehicle.id === id).listing.form, 'bike');
  }
  // Over 24 000 positions each vehicle is drawn about as often as its weight: a car 1/8, a motorcycle 1/24.
  const [group] = series.classes[0].traffic;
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
