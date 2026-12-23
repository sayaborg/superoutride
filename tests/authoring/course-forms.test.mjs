import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { applyCleaning, joinCandidates, roundCandidates } from '../../tools/authoring/course-cleaning.ts';
import { courseFindings } from '../../tools/authoring/course-findings.ts';
import { bindCourseLateral, explodeCourseRepeat } from '../../tools/authoring/course-forms.ts';
import { readCourseStructure } from '../../tools/authoring/course-structure.ts';
import { COURSE_DOCUMENT_LIMITS } from '../../src/course/course-limits.ts';

const tsukuba = JSON.parse(
  await readFile(new URL('../../content/courses/tsukuba.course.json', import.meta.url), 'utf8'),
);
tsukuba.sections = tsukuba.sections.slice(0, 1);

/** TSUKUBA's first Section, `change` made to it. */
function changed(change) {
  const document = structuredClone(tsukuba);
  change(document.sections[0]);
  return document;
}

test('a repeat is exploded only as the format reads it and where its list has room, a draft too (T14)', () => {
  const environment = { at: { joint: 'home-a', offset: 0 }, name: 'n' };
  const inner = { kind: 'repeat', every: 1, count: 2, elements: [environment] };
  const repeat = (count, elements = [environment]) => ({ kind: 'repeat', every: 10, count, elements });
  const at = '/sections/0/environments/0';
  const exploded = (value) =>
    explodeCourseRepeat(
      changed((section) => (section.environments = [value])),
      at,
    );
  for (const count of [-1, 0, 1, 1.5, 1e15, '3']) {
    const result = exploded(repeat(count));
    assert.deepEqual([result.ok, result.pointer], [false, `${at}/count`], String(count));
  }
  // Each count within its limit, their copies together past the list's.
  const most = COURSE_DOCUMENT_LIMITS.environmentKnots;
  assert.equal(exploded(repeat(most, [environment, environment])).pointer, `${at}/count`);
  // The environments are no whole ones, so the document is a draft; the repeat is whole, and one level opens.
  const { ok, document } = exploded(repeat(3, [inner]));
  assert.ok(ok);
  assert.deepEqual(
    document.sections[0].environments.map(({ kind, elements }) => [kind, elements[0].at.offset]),
    [0, 10, 20].map((offset) => ['repeat', offset]),
  );
});

test('a course that admits is never cleaned into one that does not', () => {
  const [found] = roundCandidates(tsukuba, { step: 1e6, values: ['length'] });
  const result = applyCleaning(tsukuba, [found]);
  assert.equal(result.ok, false);
  assert.match(result.reason, /^\/sections\/0\/plan\/0\/length/);
});

test('a shortened straight moves its centreline by what it loses, a lengthened one by nothing (T15)', () => {
  const straight = changed((section) => (section.plan = [{ kind: 'straight', id: 'home-a', length: 100.4 }]));
  const moved = (after) =>
    applyCleaning(straight, [
      {
        id: 'x',
        operation: 'round',
        pointer: '/sections/0/plan/0',
        description: '',
        shift: 0,
        exact: false,
        changes: [{ pointer: '/sections/0/plan/0/length', before: 100.4, after }],
      },
    ]).sections[0].centreline;
  assert.ok(Math.abs(moved(100) - 0.4) < 1e-9);
  assert.equal(moved(101), 0);
});

test("the centre lane's lateral is found, rounded and moved as it is written, and is never a reference (T13)", () => {
  const at = (joint, offset, lateral) => ({ at: { joint, offset }, lateral });
  for (const [centerLateral, pointers] of [
    [0.1234, ['/sections/0/centerLateral']],
    [
      [at('home-a', 0, 0.1234), at('end', 0, 0.2345)],
      ['/sections/0/centerLateral/0/lateral', '/sections/0/centerLateral/1/lateral'],
    ],
  ]) {
    const document = changed((section) => (section.centerLateral = centerLateral));
    const scope = { kinds: ['center-lateral', 'center-lateral-knot'] };
    const found = roundCandidates(document, { step: 0.01, values: ['lateral'], scope });
    assert.deepEqual(
      found.map(({ changes }) => changes[0].pointer),
      pointers,
    );
    for (const { shift } of found) assert.ok(shift > 0.003 && shift < 0.005, `${shift}`);
    assert.deepEqual(joinCandidates(document, { tolerance: 1, scope }), []);
  }
  const crossed = changed(
    (section) =>
      (section.crossings = [
        {
          vehicle: 'v',
          palette: 'p',
          at: { joint: 'home-a', offset: 5 },
          lateral: 0,
          to: 9,
          near: { meters: 1, along: 0, across: 1, up: 0 },
        },
      ]),
  );
  const [lane] = readCourseStructure(crossed).sections[0].elements.filter((e) => e.kind === 'lane');
  const target = { lane: lane.values.id, side: 'center' };
  assert.equal(bindCourseLateral(crossed, '/sections/0/crossings/0', 'lateral', target).ok, false);
});

test('a Boundary that edges the road not taken at a parting is used (T12)', () => {
  const edge = (id) => ({ id, knots: [] });
  const document = {
    sections: [
      {
        id: 'one',
        boundaries: ['parted', 'lateral', 'neither'].map(edge),
        sprites: [{ kind: 'sprite', lateral: { boundary: 'lateral', offset: 0 } }],
        parting: { side: 'left', roadNotTaken: ['parted'] },
      },
    ],
  };
  const unused = courseFindings(document, { step: 1, tolerance: 0, colorTolerance: 0 }).filter(
    (f) => f.kind === 'unused',
  );
  assert.deepEqual(
    unused.map((finding) => finding.pointer),
    ['/sections/0/boundaries/2'],
  );
});
