import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { classCourse, compileSeriesCatalog } from '../../src/content/series-catalog.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';

const content = await readDeliveredContent();
const { vehicles } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const pictures = await loadScreenPictures(content);
const music = await loadMusic(content, TEXT_COLUMNS);
// ARCADE TRIBUTE - OUTRUN's document: one class of six courses, its clock the class's but A's, each its own traffic.
const document = JSON.parse(
  readFileSync(new URL('../../content/series/arcade-tribute-outrun.series.json', import.meta.url), 'utf8'),
);
const [outrun] = document.classes;
const courseIds = outrun.courses.map((road) => road.course);
const compiled = (change) =>
  compileSeriesCatalog(
    [{ id: document.id, path: 'trial.series.json', value: { ...document, classes: [change(outrun)] }, sha256: '' }],
    courseIds,
    vehicles,
    pictures,
    music,
  );

test("a course of a class gives its road's own values, and leaves the rest to the class", () => {
  const result = compiled((c) => c);
  assert.ok(result.ok, JSON.stringify(result.diagnostics));
  const runClass = result.value.seriesClass(document.id, 'outrun');
  assert.deepEqual(
    runClass.courses.map((road) => [road.course, road.timeMargin]),
    courseIds.map((id) => [id, id === 'outrun-a' ? null : 1.35]),
  );
  assert.equal(classCourse(runClass, 'outrun-e'), runClass.courses[5]);
  assert.throws(() => classCourse(runClass, 'tsukuba'), RangeError);
});

test("a value is the class's or every course's, never both or neither, and a course is run once", () => {
  const [first, ...others] = outrun.courses;
  for (const [change, path] of [
    // Every course gives its traffic: the class gives none.
    [(c) => ({ ...c, traffic: first.traffic }), '/classes/0/traffic'],
    // A course leaves its clock to the class, which gives none.
    [({ timeMargin: _, ...c }) => c, '/classes/0/timeMargin'],
    [(c) => ({ ...c, courses: [first, first, ...others] }), '/classes/0/courses/1'],
    [(c) => ({ ...c, courses: [{ ...first, laps: 2 }, ...others] }), '/classes/0/courses/0/laps'],
    [(c) => ({ ...c, courses: [] }), '/classes/0/courses'],
  ]) {
    const result = compiled(change);
    assert.equal(result.ok, false, path);
    assert.equal(result.diagnostics[0].path, path);
  }
});
