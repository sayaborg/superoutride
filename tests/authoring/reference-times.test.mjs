import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadDeliveredCourse } from '../../src/content/load-delivered-course.js';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { readRacingLines } from '../../src/content/racing-line.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { layCourseRun } from '../../src/course/course-run.js';
import { referenceTimesOf } from '../../tools/authoring/course-reference.ts';
import { racingLinePath, referenceTimesPath } from '../../tools/authoring/measured-products.ts';
import { runCourseReference } from '../../tools/authoring/reference-run.ts';

const content = await readDeliveredContent();
const course = await loadDeliveredCourse(content, 'tsukuba', await loadSurfaceMaterials(content));

/** A run crossing every race line of the course through its maximum laps, the n-th `n` seconds after the one before. */
function run() {
  const { race } = layCourseRun(course, course.rules.maxLaps);
  let timeSeconds = 0;
  const events = race
    .slice(0, race.findIndex((line) => line.finish) + 1)
    .map(({ landmark, lap }, i) => ({ landmarkId: landmark.id, lap, timeSeconds: (timeSeconds += i + 1) }));
  return { elapsedSeconds: timeSeconds, events };
}

test("a reference run's times are the intervals to the next race line, by gate and lap", () => {
  const { events, elapsedSeconds } = run();
  const { initialSeconds, after } = referenceTimesOf(course, { events, elapsedSeconds });
  assert.equal(initialSeconds, 1);
  for (const [gate, laps] of after)
    laps.forEach((seconds, i) => {
      const at = events.findIndex((event) => event.landmarkId === gate && event.lap === i + 1);
      assert.equal(seconds, at + 2, `${gate} on lap ${i + 1}`);
    });
  // Every interval but the first is some gate's.
  assert.equal(after.flatMap(([, laps]) => laps).length, events.length - 1);
});

test('a reference run that misses, repeats, reorders or misdates a race line has no times', () => {
  const { events, elapsedSeconds } = run();
  const edited = (edit) => events.with(1, edit(events[1]));
  for (const [reason, wrong] of [
    ['a gate missed', { events: events.toSpliced(1, 1), elapsedSeconds }],
    ['another lap', { events: edited((event) => ({ ...event, lap: event.lap + 1 })), elapsedSeconds }],
    ['another gate', { events: edited((event) => ({ ...event, landmarkId: 'NO_GATE' })), elapsedSeconds }],
    [
      'no time passed',
      { events: edited((event) => ({ ...event, timeSeconds: events[0].timeSeconds })), elapsedSeconds },
    ],
    ['another end', { events, elapsedSeconds: elapsedSeconds + 1 }],
  ])
    assert.throws(() => referenceTimesOf(course, wrong), /Reference run on tsukuba/, reason);
});

test('the saved reference times are those the reference run gives, to the last bit', async () => {
  const saved = async (path) => JSON.parse(await readFile(new URL(`../../content/${path}`, import.meta.url), 'utf8'));
  const lines = readRacingLines(course, await saved(racingLinePath('tsukuba')));
  assert.ok(lines.ok);
  const [{ vehicleId, initialSeconds, after }] = (await saved(referenceTimesPath('tsukuba'))).vehicles;
  const { vehicles, driving } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
  const vehicle = createRunVehicle(
    vehicles.find((entry) => entry.compiledVehicle.id === vehicleId),
    driving,
  );
  // Two of its laps, the second begun where the first ended: a change of the run that shows here and leaves the
  // measurements as they were lacks its version (`REFERENCE_RUN`).
  const { events } = runCourseReference(course, vehicle, { vehicles }, 2, lines.value);
  const times = new Map(after);
  assert.deepEqual(
    events.map((event) => event.intervalSeconds),
    events.map((_, i) => (i ? times.get(events[i - 1].landmarkId)[events[i - 1].lap - 1] : initialSeconds)),
  );
});
