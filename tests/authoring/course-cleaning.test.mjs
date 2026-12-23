import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  applyCleaning,
  applyCourseChanges,
  joinCandidates,
  mergeCandidates,
  roundCandidates,
  unneededKnotCandidates,
} from '../../tools/authoring/course-cleaning.ts';
import { courseFindings } from '../../tools/authoring/course-findings.ts';
import { plotCourseReport } from '../../tools/course/plot-report.ts';

const tsukuba = JSON.parse(
  await readFile(new URL('../../content/courses/tsukuba.course.json', import.meta.url), 'utf8'),
);

/** TSUKUBA with PVIs 0.6 m apart at the start of its first Section: a bump shorter than any sampling interval. */
function bumped() {
  const document = structuredClone(tsukuba);
  const at = (offset, y) => ({ at: { joint: 'home-a', offset }, y, curveLength: 0 });
  document.sections[0].profile.splice(1, 0, at(0.4, 0.0064), at(1, 0.0285), at(1.6, 0.0106));
  return document;
}

test('a knot whose removal changes the road height, however short the change, is needed', () => {
  const document = bumped();
  const scope = { pointers: ['/sections/0/profile/2'] };
  assert.deepEqual(unneededKnotCandidates(document, { tolerance: 0, scope }), []);
  // Within a tolerance above the bump's 2 cm it is not needed, and its move is measured as it is.
  const [found] = unneededKnotCandidates(document, { tolerance: 0.05, scope });
  assert.ok(found?.exact);
  assert.ok(Math.abs(found.shift - 0.02) < 0.001, `${found.shift}`);
});

test('a stretch is measured at its end as at its start, found and applied alike, though it ends up empty (T11)', () => {
  for (const [end, rounded] of [
    [20.4, 20],
    [10.4, 10],
  ]) {
    const document = structuredClone(tsukuba);
    document.sections[0].weather = [
      {
        start: { joint: 'home-a', offset: 10 },
        end: { joint: 'home-a', offset: end },
        falling: 'rain',
        wind: 'none',
      },
    ];
    const scope = { pointers: ['/sections/0/weather'] };
    const found = roundCandidates(document, { step: 1, values: ['offset'], scope });
    assert.deepEqual(
      found.map((c) => c.changes[0].after),
      [rounded],
    );
    const applied = applyCleaning(document, found);
    for (const { shift, exact } of [found[0], applied]) assert.ok(exact && Math.abs(shift - 0.4) < 1e-9, `${shift}`);
  }
});

test('candidates that change what another changes or takes are not applied together', () => {
  const candidate = (id, changes) => ({
    id,
    operation: 'x',
    pointer: '/sections/0',
    description: '',
    shift: 0,
    exact: true,
    changes,
  });
  const result = applyCleaning(tsukuba, [
    candidate('a', [{ pointer: '/sections/0/profile/1/y', before: 0.04, after: 0.041 }]),
    candidate('b', [{ pointer: '/sections/0/profile/1', before: null, after: undefined }]),
  ]);
  assert.equal(result.ok, false);
  // Near Positions each taking the other's (a join found both ways round) are never applied together.
  const joins = joinCandidates(tsukuba, { tolerance: 0.1 });
  const pair = joins.find((a) =>
    joins.some((b) => b.id === a.id.replace(/^join (\S+) to (\S+)$/, 'join $2 to $1') && b !== a),
  );
  assert.ok(pair, 'TSUKUBA has near Positions');
  const back = joins.find((b) => b.id === pair.id.replace(/^join (\S+) to (\S+)$/, 'join $2 to $1'));
  assert.equal(applyCleaning(tsukuba, [pair, back]).ok, false);
});

test('removals from one array go last first by index, /10 before /2', () => {
  const next = applyCourseChanges({ list: Array.from({ length: 12 }, (_, i) => i) }, [
    { pointer: '/list/2', before: 2, after: undefined },
    { pointer: '/list/10', before: 10, after: undefined },
  ]);
  assert.deepEqual(next.list, [0, 1, 3, 4, 5, 6, 7, 8, 9, 11]);
});

test('a scope is Pointers and what they hold: a Section holds its colours, and not those of a Section it begins', () => {
  const strip = (color) => ({ kind: 'strip', color });
  const document = { sections: Array.from({ length: 12 }, () => ({ strips: [1, 1, 2].map(strip) })) };
  const merged = (pointers) => mergeCandidates(document, { colorTolerance: 1, scope: { pointers } });
  const [found] = merged(['/sections/1']);
  assert.deepEqual(
    found?.changes.map((change) => change.pointer),
    ['/sections/1/strips/2/color'],
  );
  const alone = { ...tsukuba, sections: tsukuba.sections.slice(0, 1) };
  const ids = (options) => mergeCandidates(alone, { colorTolerance: 1, ...options }).map((c) => c.id);
  assert.ok(ids({}).length > 0);
  assert.deepEqual(ids({ scope: { pointers: ['/sections/0'] } }), ids({}));
});

test('a Boundary is used by the laterals written from it alone, not by a value of the same text', () => {
  const unused = (sprite) =>
    courseFindings(
      { sections: [{ id: 'one', boundaries: [{ id: 'edge' }], sprites: [sprite] }] },
      { step: 1, tolerance: 0, colorTolerance: 0 },
    ).filter((finding) => finding.kind === 'unused').length;
  assert.equal(unused({ kind: 'sprite', image: 'edge', lateral: 0 }), 1);
  assert.equal(unused({ kind: 'sprite', image: 'edge', lateral: { boundary: 'edge', offset: 0 } }), 0);
});

test('a report of the most stations and Boundaries is plotted', () => {
  const samples = Array.from({ length: 4097 }, (_, s) => ({
    s,
    x: s,
    z: 0,
    curvaturePerMeter: 0,
    heightMeters: 0,
    boundaries: Array.from({ length: 32 }, (_, b) => b),
  }));
  const plots = plotCourseReport({
    course: 'c',
    section: 's',
    lengthMeters: 4096,
    boundaries: samples[0].boundaries.map((b) => `b${b}`),
    samples,
    sprites: [],
    environments: [],
    segments: [{ index: 0, curvature: 0, start: 0, end: 4096 }],
  });
  for (const plot of Object.values(plots)) assert.doesNotMatch(plot, /NaN|Infinity/);
});

test('the command applies every candidate it is told or none, and says whether the shift is exact', async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), 'course-command-'));
  t.after(() => rm(directory, { recursive: true }));
  const file = path.join(directory, 'one.course.json'),
    out = path.join(directory, 'out.course.json');
  await writeFile(file, JSON.stringify({ ...tsukuba, sections: tsukuba.sections.slice(0, 1) }));
  const course = (verb, ...args) => {
    const run = spawnSync(process.execPath, ['--import', 'tsx', 'tools/course/course.ts', verb, file, ...args], {
      encoding: 'utf8',
      maxBuffer: 2 ** 28,
    });
    return { failed: run.status !== 0, text: run.stdout + run.stderr, value: () => JSON.parse(run.stdout) };
  };
  const [{ id }] = course('round', '--step', '1').value().candidates;
  const mixed = course('round', '--step', '1', '--apply', `${id},stale-id`, '--out', out);
  assert.ok(mixed.failed && mixed.text.includes('stale-id') && !existsSync(out));
  assert.equal(course('round', '--step', '1', '--apply', id).value().applied, 1);
  // A changed plan is measured at points, so its shift is not exact.
  assert.equal(course('round', '--step', '1', '--values', 'length', '--apply', 'all').value().exact, false);
  const none = course('merge', '--elements', '/none', '--apply', 'all').value();
  assert.deepEqual([none.applied, none.exact, none.changes], [0, true, []]);
  assert.ok(course('same', '--apply', 'all').failed);
  assert.ok(course('round', '--step', '1', '--out', out).failed);
});
