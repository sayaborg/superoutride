import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { prepareRun } from '../../src/race/run-preparation.js';
import { trialPlan } from '../../src/race/run-plan.js';
import { runParameters } from '../../src/race/run-address.js';
import { readUrlRunRequest } from '../../src/shell/run-request.js';
import { fieldPlan } from '../race/field-class.mjs';

const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const { vehicles, driving } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const player = { settings: { vehicleColors: {} } };

test('a run’s URL parameters name the run they were made from, whatever its IDs hold', () => {
  for (const id of ['gti-sprint', 'gti sprint', 'gti/sprint', 'gti&class=other', 'gti+sprint%20'])
    for (const session of ['RACE', 'TIME_ATTACK'])
      for (const trial of [false, true]) {
        const run = {
          seriesId: `series ${id}`,
          classId: id,
          courseId: 'tsukuba',
          session,
          vehicleId: 'F40_1987',
          trial,
        };
        const series = {
          seriesClass: (seriesId, classId) =>
            seriesId === run.seriesId && classId === id
              ? {
                  id,
                  series: { id: seriesId },
                  courses: [{ course: 'tsukuba' }, { course: 'other' }],
                  vehicles: ['TESTAROSSA', run.vehicleId],
                }
              : null,
        };
        const url = new URL(`https://game.example/?${runParameters(run)}`);
        const read = readUrlRunRequest(url.searchParams, series, vehicles, player);
        assert.deepEqual(read, { ...run, color: null, track: null });
      }
});

test('a run needs the measured products its plan names: a trial none, any other its racing line', async () => {
  const measured = ['racing-line', 'reference-times', 'engine-loudness'];
  const delivered = (read) => (kind, id) =>
    measured.includes(kind) ? Promise.reject(new Error(`Not delivered: ${kind} ${id}`)) : read(kind, id);
  const unmeasured = {
    ...content,
    manifest: { ...content.manifest, files: content.manifest.files.filter(({ kind }) => !measured.includes(kind)) },
    bytes: delivered(content.bytes),
    json: delivered(content.json),
  };
  const course = await loadDeliveredCourse(unmeasured, 'tsukuba', materials);
  const planned = fieldPlan(course, vehicles, 'TESTAROSSA', { rivals: 3, timeMargin: 1.35 });
  await assert.rejects(prepareRun(unmeasured, { vehicles, driving }, planned), /Not delivered: reference-times/);
  await assert.rejects(
    prepareRun(unmeasured, { vehicles, driving }, { ...planned, timeMargin: null }),
    /Not delivered: racing-line/,
  );
  const setup = (await prepareRun(unmeasured, { vehicles, driving }, trialPlan(planned, vehicles))).resolve(0);
  assert.deepEqual([setup.entries.length, setup.budgets, setup.racingLines], [1, null, null]);
});
