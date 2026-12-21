import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { readCourseImages } from '../../tools/authoring/read-course-images.ts';
import { compileCourseImages } from '../../tools/authoring/compile-course-images.ts';
import { courseFileSha256 } from '../../tools/authoring/course-file-id.ts';
import { moveCourseSection } from '../../tools/authoring/course-forms.ts';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { compileCourseDocument } from '../../src/course/compiler/compiled-course.js';
import { courseImageNames, readCourseDocument, readCourseDocumentBytes } from '../../src/course/course-document.js';

const place = new URL('../../content/originals/', import.meta.url);
const materials = await loadSurfaceMaterials(await readDeliveredContent());

/** An original course read and its images compiled, ready to be compiled again with its document changed. */
async function prepared(name) {
  const read = readCourseDocumentBytes(new Uint8Array(await readFile(new URL(`courses/${name}`, place))), name);
  return compileCourseImages(
    read.value,
    await readCourseImages(
      courseImageNames(read.value),
      async (image) => new Uint8Array(await readFile(new URL(`images/${image}`, place))),
    ),
  );
}

/** The course compiled with its document changed, or its first diagnostic. */
async function compiled({ document, images }, change) {
  const edited = structuredClone(document);
  change(edited);
  const admitted = readCourseDocument(edited);
  if (!admitted.ok) return { ok: false, diagnostic: admitted.diagnostics[0] };
  const result = await compileCourseDocument(
    admitted.value,
    'order',
    await courseFileSha256(admitted.value),
    images,
    materials,
  );
  return result.ok ? result : { ok: false, diagnostic: result.diagnostics[0] };
}

test('a course is its Sections in order: each exits to the next, a circuit last to its first', async () => {
  const circuit = await prepared('pole-position-ii-fuji.course.json');
  const course = await compiled(circuit, () => {});
  assert.equal(course.ok, true);
  const { sections } = course.value;
  assert.equal(course.value.type, 'CIRCUIT');
  sections.forEach((section, i) => assert.equal(section.exit.to.section, sections[(i + 1) % sections.length]));
  // A circuit's last Section without an exit, or one naming no lane of it, is refused where it is written.
  const last = `/sections/${sections.length - 1}/exit`;
  const open = await compiled(circuit, (d) => (d.sections.at(-1).exit = null));
  assert.equal(open.ok, false);
  assert.equal(open.diagnostic.path, last);
  const unknown = await compiled(circuit, (d) => (d.sections.at(-1).exit = { lane: 'no-such-lane' }));
  assert.equal(unknown.ok, false);
  assert.equal(unknown.diagnostic.path, `${last}/lane`);

  const linear = await prepared('big-run-victory-run.course.json');
  const road = await compiled(linear, () => {});
  assert.equal(road.ok, true);
  assert.equal(road.value.sections.at(-1).exit, null);
  // A linear course's last Section leads nowhere: an exit written there is refused.
  const onward = await compiled(linear, (d) => (d.sections.at(-1).exit = { lane: d.sections.at(-1).centerLane }));
  assert.equal(onward.ok, false);
  assert.equal(onward.diagnostic.path, `/sections/${road.value.sections.length - 1}/exit`);
});

test('moving a Section changes the road: the seams it removes and makes are named', async () => {
  const document = JSON.parse(await readFile(new URL('courses/big-run-victory-run.course.json', place), 'utf8'));
  const [a, b, c] = document.sections;
  const moved = moveCourseSection(document, 2, 0);
  assert.equal(moved.ok, true);
  assert.deepEqual(
    moved.document.sections.map((s) => s.id),
    [c.id, a.id, b.id],
  );
  // The new last Section leaves by none, the former last by its centre lane; the others keep theirs.
  assert.equal(moved.document.sections.at(-1).exit, null);
  assert.deepEqual(moved.document.sections[0].exit, { lane: c.centerLane });
  assert.deepEqual(moved.document.sections[1].exit, a.exit);
  assert.deepEqual(moved.seams.removed, [`${b.id} → ${c.id} (lane ${b.exit.lane})`]);
  assert.deepEqual(moved.seams.made, [`${c.id} → ${a.id} (lane ${c.centerLane})`]);
  assert.equal(moveCourseSection(document, 0, 0).ok, false);
  assert.equal(moveCourseSection(document, 0, 3).ok, false);
});
