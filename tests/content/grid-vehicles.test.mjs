import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { compileSeriesCatalog, standsOnGrid } from '../../src/content/series-catalog.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';

const content = await readDeliveredContent();
const { vehicles } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const pictures = await loadScreenPictures(content);
const music = await loadMusic(content, TEXT_COLUMNS);
// The driving scenarios' series: its class `traffic` names its candidate, its entry and its traffic.
const series = JSON.parse(readFileSync(new URL('../scenarios/run-rules.series.json', import.meta.url), 'utf8'));
const TRUCK = 'FORD_F_700_1980';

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

test('Every vehicle but the trucks (the Cargo DRIFT SPEC among them) stands on a grid, so FREE PLAY offers all the others', () => {
  const off = vehicles.filter((vehicle) => !standsOnGrid(vehicle)).map((vehicle) => vehicle.compiledVehicle.id);
  assert.deepEqual(off.sort(), ['CARGO_DRIFT_TUNED', 'FORD_CARGO_CF_6000_1986', 'FORD_F_700_1980']);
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
