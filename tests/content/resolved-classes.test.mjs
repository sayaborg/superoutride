import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { classOnCourse, isFixedClass, loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';

const content = await readDeliveredContent();
const { vehicles } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const catalog = await loadSeriesCatalog(
  content,
  vehicles,
  await loadScreenPictures(content),
  await loadMusic(content, TEXT_COLUMNS),
);
// Each class's rules on each of its courses as they were resolved before a class ran several courses (Stage CL), by
// `<series>/<class>/<course>`: the SHA-256 of the resolved class's canonical JSON, its series and names left out.
const before = JSON.parse(readFileSync(new URL('./resolved-classes.json', import.meta.url), 'utf8'));
const canonical = (value) =>
  Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, canonical(value[key])]),
        )
      : value;

test('every class of its own courses resolves on each course it ran before to the rules it ran there', () => {
  const resolved = {};
  for (const series of catalog.series)
    for (const runClass of series.classes.filter(isFixedClass))
      for (const { course: id } of runClass.courses) {
        // A class of its own course reads of its course only the ID; its grid and laps are its own.
        const course = { id, rules: { maxLaps: Infinity }, gates: { grid: [], bikeGrid: null, intervals: [] } };
        const {
          series: _,
          id: __,
          title: ___,
          ...rules
        } = classOnCourse(runClass, course, runClass.vehicles[0], vehicles);
        resolved[`${series.id}/${runClass.id}/${id}`] = createHash('sha256')
          .update(JSON.stringify(canonical(rules)))
          .digest('hex');
      }
  // The 46 races of before; courses a class has taken since (Stage OS-1b) are new races, not compared. GHOST RIDERS'
  // four are recorded without a clock since Stage OS-1d (K, 2026-12-20), and every traffic density as LW-2's rule takes
  // it again for the ring.
  assert.equal(Object.keys(before).length, 46);
  assert.deepEqual(Object.fromEntries(Object.keys(before).map((key) => [key, resolved[key]])), before);
});
