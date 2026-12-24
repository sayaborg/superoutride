import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { createCountedReading } from '../../src/content/content-delivery.js';
import { loadTextTiles } from '../../src/content/text-tiles-catalog.js';
import { UNSLICED } from '../../src/core/work-slices.js';
import { createLogicalFrame } from '../../src/view/display-scale.js';
import { createRaceSprites } from '../../src/view/race-sprites.js';
import { explosionShowsVehicle } from '../../src/view/contact-explosion-sprites.js';
import { createPageSpriteSets } from '../../src/shell/page-sprite-sets.js';
import { openPlayerRecord } from '../../src/shell/player-record.js';
import { assemblePlayedRun, assembleWatchedRun, createWatchedCourses } from '../../src/shell/run-assembly.js';
import { createRunScreenState } from '../../src/shell/run-screen.js';
import { productRunSettings } from '../../src/shell/run-settings.js';
import { readStartupCatalogs, startupFiles } from '../../src/shell/startup-content.js';

const content = await readDeliveredContent();
const reading = createCountedReading(content, startupFiles(content.files), UNSLICED);
await reading.read(loadTextTiles);
const catalogs = await readStartupCatalogs(reading, UNSLICED);
const spriteSets = createPageSpriteSets(content);
const page = {
  content,
  ...catalogs,
  spriteSets,
  raceSprites: createRaceSprites(catalogs.vehicles, spriteSets.of, (response) =>
    explosionShowsVehicle(catalogs.explosion.script, response),
  ),
  ...productRunSettings(catalogs.puffs),
  player: openPlayerRecord(null),
  drawSeed: () => 17,
  workSlices: () => UNSLICED,
};
const request = {
  seriesId: 'clubman',
  classId: 'gti-cup',
  courseId: 'tsukuba',
  vehicleId: 'GOLF_GTI_16V',
  session: 'RACE',
  color: null,
  track: null,
};

test('watched runs share only a held course and draw into the film without page devices', async () => {
  const courses = createWatchedCourses();
  const watch = (next = request) => assembleWatchedRun(page, next, { finish: assert.fail }, courses);
  const [first, second] = await Promise.all([watch(), watch()]);
  assert.equal(first.course, second.course);
  first.dispose();
  const frame = createLogicalFrame();
  const director = {
    camera: null,
    step(sight) {
      assert.equal(sight.status, 'READY');
      return true;
    },
  };
  assert.equal(second.tick(director), true);
  second.draw(frame, director.camera);
  assert.ok(frame.pixels.some((pixel) => pixel !== 0));
  // A failure after borrowing the course must not keep it alive when its last user goes away.
  await assert.rejects(watch({ ...request, track: 'missing' }), /Unknown track/);
  second.dispose();
  const next = await watch();
  assert.notEqual(next.course, first.course);
  next.dispose();
});

test('a played run reports its grid and reads one input per step', async () => {
  let samples = 0;
  const shell = {
    inputManager: {
      sample() {
        samples++;
        return { steering: 0, throttle: false, brake: false };
      },
    },
    playRecording: () => ({ stop() {} }),
  };
  const state = createRunScreenState(() => {});
  const progress = [],
    facts = [];
  const run = await assemblePlayedRun({ ...page, shell }, request, state, {
    progress: (share) => progress.push(share),
    prepared: (grid) => facts.push(grid),
  });
  assert.equal(progress.at(-1), 0.9);
  assert.equal(facts.length, 1);
  assert.equal(facts[0].best, undefined);
  assert.ok(facts[0].slot >= 1 && facts[0].slot <= facts[0].field);
  assert.equal(samples, 0);
  run.tick();
  assert.equal(samples, 1);
  assert.equal(run.end(), false);
  run.dispose();
});
