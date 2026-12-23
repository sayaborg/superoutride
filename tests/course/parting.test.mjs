import assert from 'node:assert/strict';
import test from 'node:test';
import { roadNotTakenMiddle } from '../../src/course/course-parting.js';
import { savedCourse } from './saved-course.mjs';

const { document, compile } = await savedCourse('outrun-d');

/** Each parting of a course: its Section, the side its road takes, and the road not taken's middle every 10 m. */
const partings = (course) =>
  course.sections.flatMap(({ id, parting }) => {
    if (!parting) return [];
    const { end } = parting.roadNotTaken;
    const middles = [];
    for (let s = 0; s < end; s += 10) middles.push(roadNotTakenMiddle(parting.roadNotTaken, s));
    return [{ id, side: parting.side, end, middles }];
  });

test("a parting's road not taken is the Boundaries it names, whatever they are called", async () => {
  const course = await compile();
  assert.equal(course.ok, true);
  const before = partings(course.value);
  // OUTRUN D parts four times.
  assert.equal(before.length, 4);
  // Every Boundary and every reference to it renamed together: the same partings, each road going the same way.
  const renamed = await compile((d) =>
    Object.assign(d, JSON.parse(JSON.stringify(d).replaceAll('"leaving-', '"beside-'))),
  );
  assert.equal(renamed.ok, true);
  assert.equal(
    renamed.value.sections.some((section) => section.boundaries.some((b) => b.id.startsWith('leaving-'))),
    false,
  );
  assert.deepEqual(partings(renamed.value), before);
  // Boundaries called so in a Section no roads part at say nothing: the picture goes on, the parting does not.
  assert.ok(course.value.sections.some((s) => !s.parting && s.boundaries.some((b) => b.id.startsWith('leaving-'))));
});

test('a parting naming what is not its road not taken is refused where it names it', async () => {
  const index = document.sections.findIndex((section) => section.parting);
  const refused = async (change, at) => {
    const result = await compile(({ sections }) => change(sections[index]));
    assert.equal(result.ok, false, at);
    assert.equal(result.diagnostics[0].path, `/sections/${index}/parting/roadNotTaken${at}`);
  };
  await refused(({ parting }) => (parting.roadNotTaken[1] = 'no-such-boundary'), '/1');
  await refused(({ parting }) => (parting.roadNotTaken[1] = parting.roadNotTaken[0]), '/1');
  // One edge is no road.
  await refused(({ parting }) => (parting.roadNotTaken = parting.roadNotTaken.slice(0, 1)), '');
  // An edge that begins past the parting is not the road's there.
  await refused(({ parting, boundaries }) => {
    const edge = structuredClone(boundaries.find((b) => b.id === parting.roadNotTaken[2]));
    edge.id = 'begins-late';
    edge.knots[0].at.offset += 0.5;
    boundaries.push(edge);
    parting.roadNotTaken[2] = edge.id;
  }, '/2');
  // No road leads to a linear course's first Section.
  const first = await compile(({ sections }) => {
    sections[0].parting = sections[index].parting;
    sections[0].boundaries = sections[index].boundaries.map((b) => ({
      ...b,
      knots: [0, 5].map((offset) => ({ at: { joint: sections[0].plan[0].id, offset }, lateral: 0 })),
    }));
  });
  assert.equal(first.ok, false);
  assert.equal(first.diagnostics[0].path, '/sections/0/parting');
});
