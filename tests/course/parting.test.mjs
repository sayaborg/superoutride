import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { readCourseImages } from '../../tools/authoring/read-course-images.ts';
import { compileCourseImages } from '../../tools/authoring/compile-course-images.ts';
import { courseFileSha256 } from '../../tools/authoring/course-file-id.ts';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { compileCourseDocument } from '../../src/course/compiler/compiled-course.js';
import { courseImageNames, readCourseDocument, readCourseDocumentBytes } from '../../src/course/course-document.js';
import { roadNotTakenMiddle } from '../../src/course/course-parting.js';

const place = new URL('../../content/originals/', import.meta.url);
const materials = await loadSurfaceMaterials(await readDeliveredContent());
const name = 'outrun-d.course.json';
const read = readCourseDocumentBytes(new Uint8Array(await readFile(new URL(`courses/${name}`, place))), name);
const { document, images } = await compileCourseImages(
  read.value,
  await readCourseImages(
    courseImageNames(read.value),
    async (image) => new Uint8Array(await readFile(new URL(`images/${image}`, place))),
  ),
);

/** The course compiled from a document, or its first diagnostic. */
async function compiled(written) {
  const admitted = readCourseDocument(written);
  if (!admitted.ok) return { ok: false, diagnostic: admitted.diagnostics[0] };
  const result = await compileCourseDocument(
    admitted.value,
    'parting',
    await courseFileSha256(admitted.value),
    images,
    materials,
  );
  return result.ok ? result : { ok: false, diagnostic: result.diagnostics[0] };
}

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
  const course = await compiled(document);
  assert.equal(course.ok, true);
  const before = partings(course.value);
  // OUTRUN D parts four times.
  assert.equal(before.length, 4);
  // Every Boundary and every reference to it renamed together: the same partings, each road going the same way.
  const renamed = await compiled(JSON.parse(JSON.stringify(document).replaceAll('"leaving-', '"beside-')));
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
    const edited = structuredClone(document);
    change(edited.sections[index]);
    const result = await compiled(edited);
    assert.equal(result.ok, false, at);
    assert.equal(result.diagnostic.path, `/sections/${index}/parting/roadNotTaken${at}`);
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
  const first = structuredClone(document);
  first.sections[0].parting = first.sections[index].parting;
  first.sections[0].boundaries = first.sections[index].boundaries.map((b) => ({
    ...b,
    knots: [
      { at: { joint: first.sections[0].plan[0].id, offset: 0 }, lateral: 0 },
      { at: { joint: first.sections[0].plan[0].id, offset: 5 }, lateral: 0 },
    ],
  }));
  assert.equal((await compiled(first)).diagnostic.path, '/sections/0/parting');
});
