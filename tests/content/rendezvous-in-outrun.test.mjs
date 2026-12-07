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

test("RENDEZVOUS IN OUTRUN runs OUTRUN's six roads on their racing lines, and has none of its own", () => {
  assert.equal(series.racingLines, 'borrowed');
  assert.deepEqual(
    series.classes.map((runClass) => [runClass.title, runClass.course]),
    ROADS.map((road) => [`RENDEZVOUS IN OUTRUN ${road.toUpperCase().replace('-', ' ')}`, `outrun-${road}`]),
  );
  assert.deepEqual(
    outrun.classes.map((runClass) => runClass.course),
    ROADS.map((road) => `outrun-${road}`),
  );
  assert.ok(content.manifest.files.every((file) => !file.id.startsWith('rendezvous-in-outrun-')));
});

test("RENDEZVOUS IN OUTRUN: the TESTAROSSA on the grid, OUTRUN's clock, a rival a stage where its road comes in, and all four at the last", () => {
  assert.ok(series && !series.title.startsWith('ARCADE TRIBUTE'));
  const rivals = ['TURBO_ESPRIT_1984', '911_TURBO_3_3_1986', 'COUNTACH_5000_QV_1985', 'FERRARI_GTO_1984'];
  const own = (id) => vehicles.find((v) => v.compiledVehicle.id === id).listing.visuals.palette;
  series.classes.forEach((runClass, k) => {
    assert.deepEqual(runClass.vehicles, ['TESTAROSSA']);
    const [player, ...others] = runClass.entries;
    assert.deepEqual(
      [player.vehicle, player.color, player.stages, player.slot, player.appears],
      ['TESTAROSSA', 'rosso-corsa', null, 0, null],
    );
    assert.equal(runClass.timeMargin, outrun.classes[k].timeMargin);
    // Stage 1's rival, in its own color, appears on COCONUT BEACH's right road, on its centre lane e, once the player
    // passes 100 m beyond GO (the grid's front slot, 186 m in); stage n's after it where the road comes in at the fork
    // before stage n, on its centre lane, from the fork Section's start; each 10 m behind the player, from STAGE n to its
    // fork.
    const course = document(runClass.course);
    const joins = course.sections.filter((section) => laneIds(section).some((lane) => 'ghijkl'.includes(lane)));
    assert.equal(joins.length, 4);
    const centre = (section) => (laneIds(section).includes('h') ? 'h' : 'k');
    const at = (n) =>
      n === 0
        ? { section: 'coconut-beach', at: 286, lane: 'e' }
        : { section: joins[n - 1].id, at: 0, lane: centre(joins[n - 1]) };
    // At stage 5 all four come back where the road comes in, one behind another on its centre lane at the car grid's
    // 12 m, from the front the GTO, the Countach, the 911 Turbo and the Turbo Esprit; they drive to the goal.
    const queue = [...rivals].reverse();
    assert.deepEqual(
      others.map((entry) => [entry.vehicle, entry.color, entry.stages, entry.slot, entry.appears]),
      [
        ...rivals.map((vehicle, n) => [
          vehicle,
          own(vehicle),
          { first: Math.max(1, n), last: n + 1 },
          null,
          { ...at(n), behind: 10 },
        ]),
        ...queue.map((vehicle, n) => [
          vehicle,
          own(vehicle),
          { first: 4, last: 5 },
          null,
          { ...at(4), behind: 10 + 12 * n },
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
