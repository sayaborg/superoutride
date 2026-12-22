import assert from 'node:assert/strict';
import test from 'node:test';
import { ATTRACT_SECONDS, attractSeries, createAttractDemo, createDemoRandom } from '../../src/shell/attract-demo.js';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadCourseIndex } from '../../src/content/course-index.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { loadSeriesCatalog } from '../../src/content/series-catalog.js';
import { loadScreenPictures } from '../../src/content/screen-picture-catalog.js';
import { loadMusic } from '../../src/content/recording-catalog.js';
import { TEXT_COLUMNS } from '../../src/view/text-layer.js';
import { createSceneFrame } from '../../src/view/display-scale.js';
import { SIM_DT } from '../../src/race/fixed-step.js';

const TURN = Math.round(ATTRACT_SECONDS / SIM_DT);
const classOf = (id) => ({
  series: { id: `series-${id}`, title: 'SERIES', description: 'THE SERIES' },
  id,
  title: id.toUpperCase(),
  courses: [{ course: id, entries: [], traffic: null, timeMargin: null }],
  vehicles: ['V'],
});
// Three series of one class each.
const threeSeries = ['a', 'b', 'c'].map((id) => [classOf(id)]);
const courses = ['a', 'b', 'c'].map((id) => ({ id, name: `COURSE ${id.toUpperCase()}`, description: 'A COURSE' }));
const vehicles = [
  {
    compiledVehicle: { id: 'V' },
    spriteSet: { colors: ['red'] },
    listing: {
      metadata: {
        manufacturer: 'Make',
        model: 'Model',
        period: '1989',
        identifier: null,
        engine: 'V8',
        selectedSpecification: [],
      },
      visuals: { colorNames: { red: 'RED' } },
    },
  },
];

// A demo whose random source always draws 0: the series alternate a, b, a, b as one drawn other than the one before.
// Its reels count their race's fixed steps; `endAfter` steps of a class end its run. Each reel's course film
// lasts `intro` steps.
function demoOf(endAfter = Infinity, intro = 0, series = threeSeries, random = () => 0) {
  const runs = [];
  const demo = createAttractDemo(
    series,
    vehicles,
    courses,
    random,
    async (request, subjects) => {
      const run = { classId: request.classId, steps: 0, disposed: false };
      let introduced = 0;
      runs.push(run);
      return {
        films: [
          {
            subjects: [subjects.course],
            get ended() {
              return introduced >= intro;
            },
            step: () => (introduced++, false),
            draw() {},
          },
          {
            subjects: [subjects.series, subjects.machine],
            get ended() {
              return run.steps >= endAfter;
            },
            step: () => (run.steps++, false),
            draw() {},
          },
        ],
        dispose: () => (run.disposed = true),
      };
    },
    () => scene,
  );
  return { demo, runs };
}
// The scene layer the films draw into.
const scene = createSceneFrame(80);
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const steps = (demo, count) => {
  for (let i = 0; i < count; i++) demo.tick();
};

// The runs the demo holds: loaded and not released.
const held = (runs) => runs.filter((s) => !s.disposed).map((s) => s.classId);

test("the demo holds the shown and the next series' runs, and a series shown again starts a new one", async () => {
  const { demo, runs } = demoOf();
  demo.enter();
  await settle();
  // The first series is shown from its start; the next is loaded meanwhile, not stepped.
  assert.deepEqual(
    runs.map((s) => [s.classId, s.steps]),
    [
      ['a', 0],
      ['b', 0],
    ],
  );
  steps(demo, TURN);
  await settle();
  // The first turn's run is released; the second series is shown and one other than it loaded.
  assert.deepEqual(held(runs), ['b', 'a']);
  steps(demo, 2 * TURN);
  await settle();
  assert.deepEqual(
    runs.map((s) => [s.classId, s.steps]),
    [
      ['a', TURN],
      ['b', TURN],
      ['a', TURN],
      ['b', 0],
      ['a', 0],
    ],
  );
  // The fourth turn shows the second series again from a new run.
  steps(demo, 10);
  assert.equal(runs[3].steps, 10);
  assert.deepEqual(held(runs), ['b', 'a']);
  // Leaving ends the shown turn; returning resumes with the next series, whose run stood loaded.
  demo.leave();
  steps(demo, 50);
  assert.deepEqual(held(runs), ['a']);
  demo.enter();
  steps(demo, 5);
  await settle();
  assert.equal(runs[4].steps, 5);
  assert.deepEqual(held(runs), ['a', 'b']);
});

test('one series loads at a time, and only the one chosen last takes its load, be it a reel or a failure', async () => {
  const loads = [];
  const demo = createAttractDemo(
    threeSeries,
    vehicles,
    courses,
    () => 0,
    (request) => new Promise((resolve, reject) => loads.push({ id: request.classId, resolve, reject })),
    () => scene,
  );
  let released = 0;
  const reel = () => ({
    films: [{ subjects: ['FILM'], ended: false, step: () => false, draw() {} }],
    dispose: () => released++,
  });
  demo.enter();
  loads[0].resolve(reel());
  await settle();
  // The shown series is a and the next, b, loads; pressed again and again, nothing more loads until it is done.
  for (let i = 0; i < 100; i++) demo.steer('DOWN');
  assert.deepEqual(
    loads.map((l) => l.id),
    ['a', 'b'],
  );
  // The replaced series' failure is nobody's: the one chosen last loads, and b stays open.
  loads[1].reject(new Error('replaced'));
  await settle();
  assert.deepEqual(
    loads.map((l) => l.id),
    ['a', 'b', 'b'],
  );
  // A replaced series' reel is released, and the shown turn goes on.
  demo.steer('DOWN');
  loads[2].resolve(reel());
  await settle();
  assert.equal(released, 1);
  assert.equal(loads.at(-1).id, 'c');
  loads.at(-1).resolve(reel());
  await settle();
  // The chosen one's own reel ends the shown turn.
  assert.equal(released, 2);
  demo.dispose();
  assert.equal(released, 3);
});

test('a run that ends ends its turn early and is released', async () => {
  const { demo, runs } = demoOf(100);
  demo.enter();
  await settle();
  // The ended run's turn ends there; the next series follows.
  steps(demo, 100);
  await settle();
  assert.equal(runs[0].steps, 100);
  assert.ok(runs[0].disposed);
  steps(demo, 1);
  assert.equal(runs[1].classId, 'b');
  assert.equal(runs[1].steps, 1);
  assert.deepEqual(held(runs), ['b', 'a']);
});

test('a turn thins in over the turn before, and the ticker runs the course, then the series and the machine', async () => {
  const { demo } = demoOf(1000, 40);
  demo.enter();
  await settle();
  const written = [];
  const text = { write: (column, row, line) => written.push([column, row, line]) };
  const frame = { width: 4, height: 4, pixels: new Uint16Array(16) };
  // The first turn thins in over black.
  demo.draw(frame, text);
  // The ticker's row: one character entering at the right edge after its first steps.
  const tickerOf = () => written.filter(([, row]) => row === 27);
  steps(demo, 3);
  written.length = 0;
  demo.draw(frame, text);
  assert.deepEqual(tickerOf(), [[39, 27, 'C']]);
  // When the course film ends the ticker runs the series, and once it has run to its end, the machine.
  steps(demo, 40);
  written.length = 0;
  demo.draw(frame, text);
  assert.deepEqual(tickerOf(), [[39, 27, 'S']]);
  steps(demo, ('SERIES A  THE SERIES'.length + 40) * 3);
  written.length = 0;
  demo.draw(frame, text);
  assert.deepEqual(tickerOf(), [[39, 27, 'M']]);
});

test("a turn draws its series other than the one before, and the series' class plainly", async () => {
  // Drawing 0.99: the first turn draws from every series, the last of two; then the series other than it, its second
  // class.
  const { demo, runs } = demoOf(Infinity, 0, [[classOf('a'), classOf('b')], [classOf('c')]], () => 0.99);
  demo.enter();
  await settle();
  assert.deepEqual(held(runs), ['c', 'b']);
});

// Over the delivered series, classes and vehicles: whatever the start time draws, the first turn's run is one its class
// admits, every series can be the first, and the next turn's series is another.
test('every draw of the delivered demo requests a run its class admits', async () => {
  const content = await readDeliveredContent();
  const { vehicles } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
  const pictures = await loadScreenPictures(content);
  const catalog = await loadSeriesCatalog(content, vehicles, pictures, await loadMusic(content, TEXT_COLUMNS));
  const series = attractSeries(catalog.series);
  const courseIndex = await loadCourseIndex(content);
  // A reel that stands still: only the draws matter here.
  const still = () => ({ films: [{ subjects: ['FILM'], ended: false, step: () => false, draw() {} }], dispose() {} });
  const firsts = new Set();
  for (let seed = 0; seed < 2000; seed++) {
    const requests = [];
    const demo = createAttractDemo(
      series,
      vehicles,
      courseIndex,
      createDemoRandom(seed),
      async (request) => (requests.push(request), still()),
      () => scene,
    );
    demo.enter();
    await settle();
    assert.equal(requests.length, 2, `seed ${seed}`);
    for (const request of requests) {
      const shownClass = series.flat().find((c) => c.series.id === request.seriesId && c.id === request.classId);
      assert.ok(shownClass?.vehicles.includes(request.vehicleId), `seed ${seed}: ${JSON.stringify(request)}`);
      assert.ok(
        shownClass.courses.some((road) => road.course === request.courseId),
        `seed ${seed}`,
      );
    }
    assert.notEqual(requests[1].seriesId, requests[0].seriesId, `seed ${seed}`);
    firsts.add(requests[0].seriesId);
    demo.dispose();
  }
  assert.deepEqual([...firsts].sort(), series.map((classes) => classes[0].series.id).sort());
});
