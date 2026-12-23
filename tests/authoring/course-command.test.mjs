import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { regularStations } from '../../tools/authoring/course-views.ts';
import { plotCourseReport } from '../../tools/course/plot-report.ts';
import { removeCourseWidthKnot, taperCourseWidth } from '../../tools/authoring/course-lane-edits.ts';

const TSUKUBA = 'content/courses/tsukuba.course.json';
const tsukuba = JSON.parse(await readFile(new URL(`../../${TSUKUBA}`, import.meta.url), 'utf8'));
const course = (...args) =>
  spawnSync(process.execPath, ['--import', 'tsx', 'tools/course/course.ts', ...args], {
    encoding: 'utf8',
    maxBuffer: 2 ** 28,
  });

/** The verbs whose examples compile the whole content; the others read the document alone. */
const COMPILED = ['compile', 'render', 'report'];

test("the guide's course examples run on the course they name, and write no course the game ships (T14)", async (t) => {
  const guide = await readFile(new URL('../../docs/guide/development.md', import.meta.url), 'utf8');
  const examples = [...guide.matchAll(/^npm run course -- (.+)$/gm)].map((match) => match[1].split(' '));
  const run = examples.filter(([verb]) => !COMPILED.includes(verb));
  assert.ok(run.length > 0);
  const directory = await mkdtemp(path.join(tmpdir(), 'course-examples-'));
  t.after(() => rm(directory, { recursive: true }));
  for (const [i, example] of run.entries()) {
    const at = example.indexOf('--out') + 1,
      out = path.join(directory, `${i}.course.json`);
    if (at) assert.ok(!example[at].startsWith('content/'), example.join(' '));
    const result = course(...example.map((arg, k) => (at && k === at ? out : arg)));
    assert.equal(result.status, 0, `${example.join(' ')}\n${result.stdout}${result.stderr}`);
    if (!at) continue;
    const { changes } = JSON.parse(result.stdout);
    assert.ok(changes.length > 0, example.join(' '));
    assert.equal(course('structure', out).status, 0);
  }
});

test('a Pointer that is not one is refused before anything is written (T13)', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'course-pointers-'));
  t.after(() => rm(directory, { recursive: true }));
  const out = path.join(directory, 'out.course.json');
  for (const args of [
    ['set', TSUKUBA, '--values', 'xsections/0/plan/1/radius=420'],
    ['set', TSUKUBA, '--values', '/sections/0/plan/1/rad~2ius=420'],
    ['remove-width', TSUKUBA, '--element', 'sections/0/lanes/0/width/1'],
  ]) {
    const result = course(...args, '--out', out);
    assert.equal(result.status, 1);
    assert.equal(JSON.parse(result.stdout).diagnostics[0].path, `/arguments/${args[2]}`);
    assert.ok(!existsSync(out));
  }
});

test('a width value is removed where there is one, and no width is left zero all along (T12)', () => {
  const at = (offset, width) => ({ at: { joint: 'home-a', offset }, width });
  const document = structuredClone(tsukuba);
  const lane = '/sections/0/lanes/0';
  document.sections[0].lanes[0].width = [at(0, 0), at(20, 3), at(40, 0)];
  for (const index of [0, 1, 2, 3, 99])
    assert.equal(removeCourseWidthKnot(document, `${lane}/width/${index}`).ok, false, String(index));
  // Zero, or zero as it is written (T16).
  for (const width of [0, 1e-10]) assert.equal(taperCourseWidth(document, lane, 0, 418, width).ok, false);
  document.sections[0].lanes[0].width[2].width = 2;
  assert.equal(removeCourseWidthKnot(document, `${lane}/width/1`).ok, true);
});

test('regular stations end at the end they come to, never past it, and are counted before they are made (T28)', () => {
  const exact = regularStations(0, 121, 1.1, 240);
  assert.deepEqual([exact.length, exact.at(-1)], [111, 121]);
  assert.deepEqual(regularStations(5, 8, 2, 240), [5, 7]);
  assert.deepEqual(regularStations(5, 5, 2, 240), [5]);
  // The start is itself, an end within the steps' arithmetic of it too.
  assert.deepEqual(regularStations(5, 5 + 1e-10, 2, 240), [5]);
  assert.throws(() => regularStations(0, 1e300, 1, 240), /At most 240 stations/);
});

test('a report draws the curvature its segments hold, stepping where they meet, wherever it samples', () => {
  const report = (step) => ({
    course: 'x',
    section: 'x',
    lengthMeters: 300,
    boundaries: [],
    sprites: [],
    environments: [{ s: 0, name: 'x' }],
    segments: [0, 0.01, 0].map((curvature, i) => ({ index: i, curvature, start: i * 100, end: (i + 1) * 100 })),
    samples: regularStations(0, 300, step, 240).map((s) => ({
      s,
      curvaturePerMeter: s > 100 && s < 200 ? 0.01 : 0,
      heightMeters: 0,
      x: 0,
      z: s,
      boundaries: [],
    })),
  });
  // The first series drawn after its panel's title.
  const curvature = (step) =>
    /Guide curvature.*?<path d="([^"]*)"[^>]*stroke-width="1\.6"/.exec(plotCourseReport(report(step)).stationPlots)[1];
  const stations = [...curvature(75).matchAll(/([\d.]+),/g)].map((match) => Number(match[1]).toFixed(1));
  assert.deepEqual(stations, ['100.0', '446.7', '446.7', '793.3', '793.3', '1140.0']);
  assert.equal(curvature(75), curvature(2));
});

test("a sequence is not written among another's frames, and leaves them as they are", async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'course-frames-'));
  t.after(() => rm(directory, { recursive: true }));
  const render = () =>
    course('render', TSUKUBA, ...['--start', '0', '--end', '10', '--step', '10', '--out', directory]);
  // A file that is no frame may lie there.
  await writeFile(path.join(directory, 'notes.txt'), '');
  const first = render();
  assert.equal(first.status, 0, first.stdout + first.stderr);
  const written = await readdir(directory);
  assert.deepEqual(written.sort(), ['0000.png', '0001.png', 'notes.txt']);
  await rm(path.join(directory, '0000.png'));
  const second = render();
  assert.equal(second.status, 1);
  assert.equal(JSON.parse(second.stdout).diagnostics[0].path, '/arguments/--out');
  assert.deepEqual((await readdir(directory)).sort(), ['0001.png', 'notes.txt']);
});
