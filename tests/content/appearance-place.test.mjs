import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { admitSeriesClass, classOnCourse, loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { appearancePlace, layCourseRun } from '../../src/course/course-run.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';

// Content compilation admits an appearance by the place the race finds for it (`appearancePlace`): on a circuit an
// entry may appear in a later lap's stage, on that lap's occurrence of its Section (audit P1-04).
const content = await readDeliveredContent();
const materials = await loadSurfaceMaterials(content);
const { vehicles } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const series = await loadSeriesCatalog(
  content,
  vehicles,
  await loadScreenPictures(content),
  await loadMusic(content, TEXT_COLUMNS),
);
const course = await loadDeliveredCourse(content, 'tsukuba', materials);
// CLUBMAN's PRODUCTION 750 on TSUKUBA, five laps of three stages each, its first entry appearing on the road.
const settings = classOnCourse(series.seriesClass('clubman', 'production-750'), course, 'VFR750R', vehicles);
const appearing = (stages, appears) =>
  admitSeriesClass(
    {
      ...settings,
      entries: settings.entries.map((entry, i) =>
        i === 0
          ? { ...entry, slot: null, stages, appears: { section: 'sector-1', lane: 'a', offset: 100, ...appears } }
          : entry,
      ),
    },
    course,
    vehicles,
    'trial',
  );

test('an appearance in a later lap is admitted on that lap and placed where the race places it', () => {
  for (const first of [1, 4, 13]) {
    const result = appearing({ first, last: 15, fork: null }, { at: 30 });
    assert.equal(result.ok, true, `STAGE ${first}: ${JSON.stringify(result.diagnostics)}`);
    const { route, lines } = layCourseRun(course, settings.laps);
    const place = appearancePlace(route, lines, { section: 'sector-1', at: 30, lane: 'a' }, first, 1);
    assert.equal(lines.stageAt(place.occurrence.start), first);
    assert.equal(place.occurrence.section.id, 'sector-1');
  }
});

test('an appearance without a place in its stage is refused where it is written', () => {
  const refused = (stages, appears, field) => {
    const result = appearing(stages, appears);
    assert.equal(result.ok, false);
    assert.match(result.diagnostics[0].path, new RegExp(`/entries/0/appears/${field}$`));
  };
  // SECTOR 1 begins no stage that is not a lap's first.
  refused({ first: 2, last: 15, fork: null }, { at: 30 }, 'section');
  refused({ first: 4, last: 15, fork: null }, { at: 30, lane: 'z' }, 'lane');
  // Past the stage's next race line.
  refused({ first: 4, last: 15, fork: null }, { at: 1e6 }, 'at');
});
