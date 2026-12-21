import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { compileSeriesCatalog, standsOnGrid } from '../../src/content/series-catalog.js';
import { GRID_BODIES } from '../../src/course/run-rules.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';

const content = await readDeliveredContent();
const { vehicles } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const pictures = await loadScreenPictures(content);
const music = await loadMusic(content, TEXT_COLUMNS);
// The driving scenarios' series: its class `traffic` names its candidate, its entry and its traffic.
const series = JSON.parse(readFileSync(new URL('../scenarios/run-rules.series.json', import.meta.url), 'utf8'));
// A vehicle of the content that stands on no grid, the subject of the refusals below.
const TRUCK = vehicles.find((vehicle) => !standsOnGrid(vehicle))?.compiledVehicle.id;

// The scenario series with its class `traffic` changed by `change`.
const compiled = (change) =>
  compileSeriesCatalog(
    [
      {
        id: series.id,
        path: 'run-rules.series.json',
        value: {
          ...series,
          classes: series.classes.map((runClass) => (runClass.id === 'traffic' ? change(runClass) : runClass)),
        },
        sha256: '',
      },
    ],
    ['tsukuba'],
    vehicles,
    pictures,
    music,
  );

test('A vehicle stands on a grid when its form’s grid body holds it, and the content has one it does not', () => {
  for (const vehicle of vehicles) {
    const body = GRID_BODIES[vehicle.listing.form];
    const { overallLength, overallWidth } = vehicle.compiledVehicle;
    assert.equal(standsOnGrid(vehicle), overallLength <= body.length && overallWidth <= body.width);
  }
  assert.ok(TRUCK, 'a vehicle that stands on no grid');
});

test('A class naming a vehicle that stands on no grid, as its candidate or an entry, is not admitted', () => {
  const entry = (runClass) => ({ ...runClass.entries[0], vehicle: TRUCK, color: 'white' });
  for (const [what, change, path] of [
    ['candidate', (c) => ({ ...c, vehicles: [...c.vehicles, TRUCK] }), '/vehicles/1'],
    ['entry', (c) => ({ ...c, entries: [entry(c), ...c.entries] }), '/entries/0/vehicle'],
  ]) {
    const result = compiled(change);
    assert.equal(result.ok, false, `a truck ${what} admitted`);
    assert.ok(result.diagnostics[0].path.endsWith(path), result.diagnostics[0].path);
    assert.match(result.diagnostics[0].message, /stands on no grid/);
  }
  // Its traffic may run one.
  const traffic = compiled((c) => ({
    ...c,
    traffic: [{ ...c.traffic[0], vehicles: [...c.traffic[0].vehicles, { vehicle: TRUCK, weight: 1 }] }],
  }));
  assert.ok(traffic.ok, JSON.stringify(traffic.diagnostics));
});
