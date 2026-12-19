import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { compileSeriesCatalog } from '../../src/content/series-catalog.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';

const content = await readDeliveredContent();
const { vehicles } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const pictures = await loadScreenPictures(content);
const music = await loadMusic(content, TEXT_COLUMNS);
// The driving scenarios' series, whose class `traffic-groups` has a group of each path.
const series = JSON.parse(readFileSync(new URL('../scenarios/run-rules.series.json', import.meta.url), 'utf8'));
const groups = series.classes.find((runClass) => runClass.id === 'traffic-groups').traffic;
const [lane, line] = groups;

// The scenario series with its two-group class's traffic replaced by `traffic`.
const compiled = (traffic) =>
  compileSeriesCatalog(
    [
      {
        id: series.id,
        path: 'run-rules.series.json',
        value: {
          ...series,
          classes: series.classes.map((runClass) =>
            runClass.id === 'traffic-groups' ? { ...runClass, traffic } : runClass,
          ),
        },
        sha256: '',
      },
    ],
    ['tsukuba'],
    vehicles,
    pictures,
    music,
  );

test('A class runs no traffic, or one or two traffic groups of different paths in document order', () => {
  // A vehicle may be a candidate of both groups.
  const shared = { ...line, vehicles: lane.vehicles };
  for (const traffic of [null, [lane], [line], [lane, line], [line, lane], [lane, shared]]) {
    const result = compiled(traffic);
    assert.ok(result.ok, JSON.stringify(result.diagnostics));
    const [road] = result.value.seriesClass(series.id, 'traffic-groups').courses;
    assert.deepEqual(
      road.traffic?.map((group) => [group.path, group.density, group.vehicles]) ?? null,
      traffic?.map((group) => [group.path, group.density, group.vehicles.map((v) => v.vehicle)]) ?? null,
    );
  }
});

test('Traffic of no group, of three, or of two groups of one path is not admitted', () => {
  for (const traffic of [[], [lane, line, lane], [lane, { ...lane, density: 1 }], [line, line]]) {
    const result = compiled(traffic);
    assert.equal(result.ok, false, `${JSON.stringify(traffic.map((group) => group.path))} admitted`);
    assert.match(result.diagnostics[0].path, /^\/classes\/\d+\/traffic/);
  }
});
