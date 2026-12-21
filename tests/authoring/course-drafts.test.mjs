import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { readCourseImages } from '../../tools/authoring/read-course-images.ts';
import { compileCourseImages } from '../../tools/authoring/compile-course-images.ts';
import { courseFileSha256 } from '../../tools/authoring/course-file-id.ts';
import { readCourseStructure } from '../../tools/authoring/course-structure.ts';
import { valueAt } from '../../tools/authoring/json-pointer.ts';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { compileCourseDocument } from '../../src/course/compiler/compiled-course.js';
import { courseImageNames, readCourseDocument } from '../../src/course/course-document.js';

const tsukuba = JSON.parse(
  await readFile(new URL('../../content/courses/tsukuba.course.json', import.meta.url), 'utf8'),
);

test('a draft that does not admit still reads, each problem where it is written', () => {
  const draft = structuredClone(tsukuba);
  draft.sections[0].sprites[0].lateral = 'left of the stand';
  draft.sections[0].ceilings = [
    {
      start: { joint: 'home-a', offset: 5 },
      end: { joint: 'home-a', offset: 20 },
      left: -5,
      right: 5,
      height: 6,
      color: 0,
    },
  ];
  const structure = readCourseStructure(draft);
  const elements = structure.sections[0].elements;
  const sprite = elements.find((e) => e.pointer === '/sections/0/sprites/0');
  assert.equal(sprite.problem?.pointer, '/sections/0/sprites/0/lateral');
  // Every element a Section writes is read, a ceiling too.
  assert.ok(elements.some((e) => e.kind === 'ceiling' && e.pointer === '/sections/0/ceilings/0' && e.s !== null));
});

test("what is said of a ceiling's footprint names a place the ceiling writes", async () => {
  const draft = structuredClone(tsukuba);
  draft.sections[0].ceilings = [
    {
      start: { joint: 'home-a', offset: 5 },
      end: { joint: 'home-a', offset: 5 },
      left: -5,
      right: 5,
      height: 6,
      color: 0,
    },
  ];
  const admitted = readCourseDocument(draft);
  assert.ok(admitted.ok);
  const content = await readDeliveredContent();
  const images = await compileCourseImages(
    admitted.value,
    await readCourseImages(
      courseImageNames(admitted.value),
      async (name) => new Uint8Array(await readFile(new URL(`../../content/images/${name}`, import.meta.url))),
    ),
  );
  const result = await compileCourseDocument(
    images.document,
    'draft',
    await courseFileSha256(images.document),
    images.images,
    await loadSurfaceMaterials(content),
  );
  assert.equal(result.ok, false);
  for (const diagnostic of result.diagnostics)
    assert.notEqual(valueAt(draft, diagnostic.path), undefined, `${diagnostic.path}: ${diagnostic.message}`);
});
