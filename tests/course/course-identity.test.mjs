import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { readCourseImages } from '../../tools/authoring/read-course-images.ts';
import { compileCourseImages } from '../../tools/authoring/compile-course-images.ts';
import { courseFileSha256 } from '../../tools/authoring/course-file-id.ts';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { compileCourseDocument } from '../../src/course/compiler/compiled-course.js';
import { courseImageNames, readCourseDocument } from '../../src/course/course-document.js';
import { withOtherRounding } from '../content/inexact-math.mjs';

const content = new URL('../../content/originals/', import.meta.url);
const materials = await loadSurfaceMaterials(await readDeliveredContent());
const source = JSON.parse(await readFile(new URL('courses/pole-position-ii-fuji.course.json', content), 'utf8'));

/** POLE POSITION II FUJI's identity with `edit` applied to its document and `picture` to each image by name. */
async function identity(edit = () => {}, picture = () => {}) {
  const value = structuredClone(source);
  edit(value);
  const admitted = readCourseDocument(value);
  assert.ok(admitted.ok);
  const prepared = await compileCourseImages(
    admitted.value,
    await readCourseImages(courseImageNames(admitted.value), async (name) => {
      const image = JSON.parse(await readFile(new URL(`images/${name}`, content), 'utf8'));
      picture(image);
      return new TextEncoder().encode(JSON.stringify(image));
    }),
  );
  const result = await compileCourseDocument(
    prepared.document,
    'fuji',
    await courseFileSha256(prepared.document),
    prepared.images,
    materials,
  );
  assert.ok(result.ok, JSON.stringify(result.diagnostics));
  return result.value.identity.buildSha256;
}

const sprites = source.sections.flatMap((section) => section.sprites);
const tread = sprites.find((sprite) => sprite.tread)?.image;
const drawn = sprites.find((sprite) => !sprite.tread && sprite.body === null && sprite.image !== tread)?.image;

test("a course's identity is what runs read of it: a tread's shape counts, a color does not", async () => {
  assert.ok(tread && drawn, 'FUJI has a tread and a drawn-only picture');
  const base = await identity();
  // The tread's lying texels all opaque: the ground a tire reads changes (P0-02).
  assert.notEqual(
    await identity(undefined, (image) => {
      if (image.name === tread) image.indices = image.indices.map(() => 1);
    }),
    base,
  );
  // A picture only drawn, given other colors; the road's Strips, given another color.
  assert.equal(
    await identity(undefined, (image) => {
      if (image.name === drawn)
        for (const palette of Object.values(image.palettes))
          palette.colors = palette.colors.map((color, i) => (i ? color ^ 1 : color));
    }),
    base,
  );
  assert.equal(
    await identity((document) => {
      for (const strip of document.sections[0].strips) if (strip.kind === 'strip') strip.color ^= 1;
    }),
    base,
  );
  // The tread in another material.
  assert.notEqual(
    await identity((document) => {
      for (const section of document.sections)
        for (const sprite of section.sprites) if (sprite.tread) sprite.tread.material = 'SAND';
    }),
    base,
  );
});

test("a course's identity holds no number an engine rounds: another engine's rounding gives the same", async () => {
  assert.equal(await withOtherRounding(identity), await identity());
});
