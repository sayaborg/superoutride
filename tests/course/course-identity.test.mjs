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
import { withOtherRoundings } from '../content/inexact-math.mjs';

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

test('a picture only drawn moves no identity wherever it is placed; the order of overlapping treads does', async () => {
  const base = await identity();
  const [index, section] = [...source.sections.entries()].find(([, s]) => s.sprites.length > 1);
  const decoration = { ...structuredClone(section.sprites[1]), body: null, lateral: 15 };
  delete decoration.tread;
  for (const at of [0, 1, section.sprites.length])
    assert.equal(
      await identity((document) => document.sections[index].sprites.splice(at, 0, structuredClone(decoration))),
      base,
      `a decoration at ${at}`,
    );
  // The tread again on itself in another material: under it or over it, a tire treads the one on top.
  const [treadSection, treadIndex] = source.sections
    .flatMap((s, i) => s.sprites.map((sprite, j) => [i, j, sprite]))
    .find(([, , sprite]) => sprite.tread);
  const sand = { ...structuredClone(source.sections[treadSection].sprites[treadIndex]), tread: { material: 'SAND' } };
  const layered = (offset) =>
    identity((document) => document.sections[treadSection].sprites.splice(treadIndex + offset, 0, sand));
  const [under, over] = [await layered(0), await layered(1)];
  assert.notEqual(under, base);
  assert.notEqual(over, base);
  assert.notEqual(under, over);
});

test("a course's identity holds no number an engine rounds: every one an ulp off either way gives the same", async () => {
  const base = await identity();
  assert.deepEqual(await withOtherRoundings(identity), [base, base]);
});

test('a picture that breaks counts by the bodies of its pieces, not by its colors', async () => {
  const breaks = (document) => {
    for (const section of document.sections)
      for (const sprite of section.sprites)
        if (sprite.image === drawn)
          sprite.body = [{ across: 0, width: 0.1, movable: { launchDegrees: 45, near: null } }];
  };
  const base = await identity(breaks);
  assert.notEqual(base, await identity());
  const other = (change) => identity(breaks, (image) => image.name === drawn && change(image));
  assert.equal(
    await other((image) => {
      for (const palette of Object.values(image.palettes))
        palette.colors = palette.colors.map((color, i) => (i ? color ^ 1 : color));
    }),
    base,
  );
  // Its upper half clear: its pieces' shares and centres change, its size does not.
  assert.notEqual(
    await other((image) => {
      image.indices = image.indices.map((index, i) => (i < image.indices.length / 2 ? 0 : index));
    }),
    base,
  );
});
