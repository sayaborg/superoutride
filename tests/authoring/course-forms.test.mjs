import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import {
  applyCleaning,
  joinCandidates,
  offStepValues,
  roundCandidates,
} from '../../tools/authoring/course-cleaning.ts';
import { courseFindings } from '../../tools/authoring/course-findings.ts';
import { bindCourseLateral, explodeCourseRepeat } from '../../tools/authoring/course-forms.ts';
import { taperCourseWidth } from '../../tools/authoring/course-lane-edits.ts';
import { readCourseStructure } from '../../tools/authoring/course-structure.ts';
import { REPEATED_LISTS } from '../../src/course/course-document.ts';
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

/** One straight of `length`, `change` made to it, nothing beside its lanes on it. */
const straightOf = (length, change = () => {}) =>
  changed((section) => {
    section.plan = [{ kind: 'straight', id: 'home-a', length }];
    for (const list of ['profile', 'boundaries', 'strips', 'sprites', 'environments', 'crossings', 'weather', 'gates'])
      section[list] = [];
    section.centerLateral = 0;
    section.lanes = [{ kind: 'lane', id: 'a', width: 3 }];
    section.centerLane = 'a';
    change(section);
  });
const at = (offset) => ({ joint: 'home-a', offset });

// What an edit leaves unresolved has not stayed where it was: how far it moved is not known.
test('an edge is written from a line only where the line runs all along it (T20)', () => {
  const band = (end) =>
    straightOf(100, (section) => {
      section.boundaries = [{ id: 'line', knots: [0, end].map((offset) => ({ at: at(offset), lateral: -2 })) }];
      section.strips = [{ kind: 'strip', start: at(5), end: at(30), left: -2, right: 0, color: 1, material: null }];
    });
  const strip = '/sections/0/strips/0';
  const bound = (end) => bindCourseLateral(band(end), strip, 'left', { boundary: 'line' });
  const short = bound(20);
  assert.deepEqual([short.ok, short.pointer], [false, `${strip}/left/boundary`]);
  assert.deepEqual([bound(30).ok, bound(30).shift], [true, 0]);
  // Nor does a search propose it, and the reading says where it does not resolve.
  const joined = (end) =>
    joinCandidates(band(end), { tolerance: 0.1 }).filter(({ changes }) => changes[0].pointer === `${strip}/left`);
  assert.deepEqual(joined(20), []);
  assert.deepEqual(
    joined(30).map(({ operation, shift }) => [operation, shift]),
    [['join-reference', 0]],
  );
  const draft = band(20);
  draft.sections[0].strips[0].left = { boundary: 'line', offset: 0 };
  const read = readCourseStructure(draft).sections[0].elements.find((e) => e.pointer === strip);
  assert.equal(read.problem?.pointer, `${strip}/left/boundary`);
});

test('a repeat is not exploded where all it stands for is more than a course expands (T17)', () => {
  const most = REPEATED_LISTS.sprites;
  const inner = { kind: 'repeat', every: 1, count: 2, elements: Array.from({ length: most }, () => ({})) };
  const outer = (elements) => ({ kind: 'repeat', every: 1, count: 16, elements });
  const pointer = '/sections/0/sprites/0';
  const exploded = (elements) =>
    explodeCourseRepeat(
      straightOf(100, (section) => (section.sprites = [outer(elements)])),
      pointer,
    );
  const result = exploded([inner]);
  assert.deepEqual([result.ok, result.pointer], [false, `${pointer}/count`]);
  assert.match(result.reason, /expansion/);
  assert.ok(exploded([{ ...inner, elements: [{}] }]).ok);
});

test('a width that is none along its Section is not tapered, a draft too (T18)', () => {
  const knots = (...stations) => stations.map((offset) => ({ at: at(offset), width: 3 }));
  const tapered = (width) =>
    taperCourseWidth(
      straightOf(100, (section) => (section.lanes[0].width = width)),
      '/sections/0/lanes/0',
      10,
      20,
      4,
    );
  for (const width of [knots(), knots(0), knots(0, 0), knots(50, 0)]) {
    const result = tapered(width);
    assert.equal(result.ok, false);
    assert.match(result.reason, /^\/sections\/0\/lanes\/0\/width /);
  }
  assert.ok(tapered(knots(0, 100)).ok);
});

test('two roads are two whatever their lanes are named (T19)', () => {
  const lane = (id) => ({ kind: 'lane', id, width: 3 });
  const document = straightOf(100, (section) => {
    section.lanes = [lane('a b'), { kind: 'median', width: 1 }, lane('a'), lane('b')];
  });
  const roads = readCourseStructure(document).sections[0].elements.filter((e) => e.kind === 'road');
  assert.deepEqual(
    roads.map((road) => road.values.lanes),
    [['a b'], ['a', 'b']],
  );
});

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
  const [proposed] = offStepValues(tsukuba, { step: 1e6, values: ['length'] });
  const result = applyCleaning(tsukuba, [{ ...proposed, shift: 0, exact: false }]);
  assert.equal(result.ok, false);
  assert.match(result.reason, /^\/sections\/0\/plan\/0\/length/);
});

test('a shortened straight moves its centreline by what it loses, a lengthened one by nothing (T15)', () => {
  const straight = straightOf(100.4);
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
