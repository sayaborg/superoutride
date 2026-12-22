import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { courseImageReader } from '../../tools/authoring/compile-course-images.ts';
import { courseFileSha256 } from '../../tools/authoring/course-file-id.ts';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { compileCourseDocument } from '../../src/course/compiler/compiled-course.js';
import { readCourseDocument, readCourseDocumentBytes } from '../../src/course/course-document.js';
import { createCourseRoute, routePosition } from '../../src/course/course-route.js';
import { createCourseRouteReaders } from '../../src/course/course-route-readers.js';
import { pictureDepthAt } from '../../src/image/picture-camera.js';

const content = new URL('../../content/originals/', import.meta.url);
const materials = await loadSurfaceMaterials(await readDeliveredContent());
const read = readCourseDocumentBytes(
  new Uint8Array(await readFile(new URL('courses/pole-position-ii-fuji.course.json', content))),
  'pole-position-ii-fuji.course.json',
);
assert.ok(read.ok);
const { images } = await courseImageReader(
  async (name) => new Uint8Array(await readFile(new URL(`images/${name}.json`, content))),
)(read.value);

/** The course compiled with `tread` given to the first placement of `image` (POLE POSITION II's puddle, lying). */
async function compiled(image, tread) {
  const document = structuredClone(read.value);
  const [section, index] = document.sections
    .map((s, i) => [i, s.sprites.findIndex((e) => e.kind === 'sprite' && e.image === image)])
    .find(([, k]) => k >= 0);
  // Every other tread taken away, so that this one is the course's only one (or none).
  for (const s of document.sections) for (const e of s.sprites) for (const x of e.elements ?? [e]) delete x.tread;
  if (tread) document.sections[section].sprites[index].tread = tread;
  const admitted = readCourseDocument(document);
  assert.ok(admitted.ok);
  const result = await compileCourseDocument(
    admitted.value,
    'treads',
    await courseFileSha256(admitted.value),
    images,
    materials,
  );
  return { result, section: document.sections[section].id, placement: document.sections[section].sprites[index] };
}

/** What a tire at `(s, l)` of a Section of `course` stands on, from the whole road laid. */
function footingIn(course, id) {
  const { route, hold } = createCourseRoute(course.sections[0]);
  hold(0, course.sections.reduce((sum, section) => sum + section.coordinates.domain.end, 0)); // prettier-ignore
  const { surfaces } = createCourseRouteReaders(route);
  const occurrence = route.occurrences.find((o) => o.section.id === id);
  return (s, l) => {
    const at = routePosition(occurrence, s, l);
    const out = { material: null, tread: null };
    surfaces.read(at.s, at.l, out);
    return out;
  };
}

test("a tread is its picture's opaque lying texels, in its material, over the ground", async () => {
  const { result, section } = await compiled('polepos2-150a', { material: 'WATER' });
  assert.ok(result.ok);
  const compiledSection = result.value.sections.find((s) => s.id === section);
  const { height, anchorY = height - 0.5 } = JSON.parse(
    await readFile(new URL('images/polepos2-150a.json', content), 'utf8'),
  );
  // The placement's station and lateral, as its compiled ground reads them.
  const plain = await compiled('polepos2-150a', null);
  const plainFooting = footingIn(plain.result.value, section),
    footing = footingIn(result.value, section);
  const length = compiledSection.coordinates.domain.end;
  let found = null;
  for (let s = 0; s < length && !found; s += 0.05)
    for (let l = -10; l <= 10 && !found; l += 0.05) {
      const { tread } = footing(s, l);
      if (tread) found = { s, l, tread };
    }
  assert.ok(found, 'the puddle is found');
  assert.equal(found.tread.tread.material.id, 'WATER');
  assert.equal(footing(found.s, found.l).material.id, 'WATER');
  assert.notEqual(plainFooting(found.s, found.l).material?.id, 'WATER');
  assert.equal(plainFooting(found.s, found.l).tread, null);
  // It lies no farther along than its picture's rows, where the picture camera, 6 m behind, saw them.
  let near = found.s;
  while (near > 0 && footing(near - 0.01, found.l).tread) near -= 0.01;
  let far = found.s;
  while (far < length && footing(far + 0.01, found.l).tread) far += 0.01;
  assert.ok(far - near <= pictureDepthAt(-anchorY - 0.5, 6) - pictureDepthAt(height - anchorY - 0.5, 6) + 0.02);
});

test("a picture's treads share one shape, which no reader of theirs can write", async () => {
  const { value } = (await compiled('polepos2-150a', { material: 'WATER' })).result;
  const document = structuredClone(read.value);
  for (const section of document.sections)
    section.sprites = section.sprites.flatMap((e) =>
      e.kind === 'sprite' && e.image === 'polepos2-150a' ? [e, { ...e, tread: { material: 'SNOW' } }] : [],
    );
  const admitted = readCourseDocument(document);
  assert.ok(admitted.ok);
  const twice = await compileCourseDocument(admitted.value, 'twice', '', images, materials);
  assert.ok(twice.ok);
  const placed = [value, twice.value].flatMap((course) => course.sections.flatMap((s) => s.ground.treads.placed));
  assert.ok(placed.length > 2);
  assert.equal(new Set(placed.map((tread) => tread.shape)).size, 1);
  const { shape } = placed[0];
  assert.ok(Object.isFrozen(shape) && Object.isFrozen(shape.rows));
  assert.ok(shape.rows.every((row) => typeof row === 'string'));
});

test('a tread lies, and its material is known', async () => {
  const standing = read.value.sections
    .flatMap((s) => s.sprites)
    .find((e) => e.kind === 'sprite' && e.image !== 'polepos2-150a' && e.body === null);
  const { result } = await compiled(standing.image, { material: 'WATER' });
  assert.equal(result.ok, false);
  assert.deepEqual(
    result.diagnostics.map((d) => [d.code, d.path.replace(/^.*\/tread/, '/tread')]),
    [['invalid_placement', '/tread']],
  );
  const unknown = await compiled('polepos2-150a', { material: 'LAVA' });
  assert.equal(unknown.result.ok, false);
  assert.deepEqual(
    unknown.result.diagnostics.map((d) => [d.code, d.path.replace(/^.*\/tread/, '/tread')]),
    [['unresolved_reference', '/tread/material']],
  );
});
