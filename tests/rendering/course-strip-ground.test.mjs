import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { readCourseImages } from '../../tools/authoring/read-course-images.ts';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { compileCourseImages } from '../../tools/authoring/compile-course-images.ts';
import { compileCourseDocument } from '../../src/course/compiler/compiled-course.js';
import { courseFileSha256 } from '../../tools/authoring/course-file-id.ts';
import { courseImageNames, readCourseDocument, readCourseDocumentBytes } from '../../src/course/course-document.js';
import { createStripGroundSampler, createStripRenderMetrics } from '../../src/view/strip-ground-sampler.js';

test('visual Strips can erase all ground without changing material slabs, support or material readings', async () => {
  const content = new URL('../../content/originals/', import.meta.url);
  const read = await readCourseDocumentBytes(
    new Uint8Array(await readFile(new URL('courses/super-hang-on-africa.course.json', content))),
    'super-hang-on-africa.course.json',
  );
  assert.ok(read.ok);
  const document = read.value;
  const images = await readCourseImages(
    courseImageNames(document),
    async (name) => new Uint8Array(await readFile(new URL(`images/${name}`, content))),
  );
  const materials = await loadSurfaceMaterials(await readDeliveredContent());
  const prepared = await compileCourseImages(document, images);
  const original = await compileCourseDocument(
    prepared.document,
    'super-hang-on-africa',
    await courseFileSha256(prepared.document),
    prepared.images,
    materials,
  );
  assert.ok(original.ok);
  const erased = structuredClone(prepared.document);
  for (const section of erased.sections)
    section.strips = section.strips
      .filter((s) => s.kind === 'strip' && s.material !== null)
      .map((s) => ({ ...s, color: null }));
  const admitted = readCourseDocument(erased);
  assert.ok(admitted.ok);
  const replacement = await compileCourseDocument(
    admitted.value,
    'super-hang-on-africa',
    await courseFileSha256(admitted.value),
    prepared.images,
    materials,
  );
  assert.ok(replacement.ok);
  const a = original.value.sections[0],
    b = replacement.value.sections[0];
  assert.deepEqual(a.material.slabs, b.material.slabs);
  const surfaceA = a.material;
  const surfaceB = b.material;
  for (const s of [0, 45, 350, 700, a.coordinates.domain.end])
    for (const l of [-100, -8, -3, 0, 3, 8, 100]) assert.deepEqual(surfaceA.sample(s, l), surfaceB.sample(s, l));
  const sampler = createStripGroundSampler([
    { ground: b.appearance.color, start: 0, end: b.coordinates.domain.end, lateralOrigin: 0 },
  ]);
  // Bit 15 is never set in an RGB555 pixel.
  const pixels = new Uint16Array(320).fill(0x8000);
  // Pixel x at lateral -40 + x × 0.25.
  const laterals = { first: 0, k: 1, times: 0.25, minus: 40.125, over: 1 };
  sampler.sampleSpan(pixels, 0, 320, 350, laterals, 0, createStripRenderMetrics());
  assert.ok(
    pixels.every((p) => p === 0x8000),
    'transparent plane must preserve the existing BG/Painter pixels',
  );

  const invalidText = structuredClone(document);
  invalidText.sections[0].strips = [
    {
      kind: 'text',
      at: { joint: document.sections[0].plan[0].id, offset: 40 },
      lateral: 0,
      height: 7,
      text: 'lowercase',
      color: 32767,
    },
  ];
  assert.equal(readCourseDocument(invalidText).ok, false);
});

test('a ground row takes the far color its depth reaches, a nearer row the near color, beneath the other Strips', async () => {
  const content = new URL('../../content/originals/', import.meta.url);
  const read = await readCourseDocumentBytes(
    new Uint8Array(await readFile(new URL('courses/super-hang-on-africa.course.json', content))),
    'super-hang-on-africa.course.json',
  );
  assert.ok(read.ok);
  const images = await readCourseImages(
    courseImageNames(read.value),
    async (name) => new Uint8Array(await readFile(new URL(`images/${name}`, content))),
  );
  const materials = await loadSurfaceMaterials(await readDeliveredContent());
  const prepared = await compileCourseImages(read.value, images);
  const [near, middle, far, road] = [0x001f, 0x03e0, 0x7c00, 0x7fff];
  const document = structuredClone(prepared.document);
  const joint = document.sections[0].plan[0].id;
  const strip = (left, right, color) => ({
    kind: 'strip',
    start: { joint, offset: 0 },
    end: { joint, offset: 40 },
    left,
    right,
    color,
    material: null,
  });
  // The ground with far colors, then the Section's materials alone, then a road over the ground.
  document.sections[0].strips = [
    strip(null, null, {
      near,
      far: [
        { beyond: 50, color: middle },
        { beyond: 120, color: far },
      ],
    }),
    ...document.sections[0].strips
      .filter((s) => s.kind === 'strip' && s.material !== null)
      .map((s) => ({ ...s, color: null })),
    strip(-3, 3, road),
  ];
  const admitted = readCourseDocument(document);
  assert.ok(admitted.ok);
  const compile = async (value) =>
    compileCourseDocument(value, 'super-hang-on-africa', await courseFileSha256(value), prepared.images, materials);
  const compiled = await compile(admitted.value);
  assert.ok(compiled.ok);
  const section = compiled.value.sections[0];
  assert.deepEqual(
    section.appearance.under.map((band) => band.beyond),
    [0, 50, 120],
  );
  const sampler = createStripGroundSampler([
    {
      ground: section.appearance.color,
      under: section.appearance.under,
      start: 0,
      end: section.coordinates.domain.end,
      lateralOrigin: 0,
    },
  ]);
  for (const [depth, color] of [
    [10, near],
    [49.9, near],
    [50, middle],
    [119, middle],
    [120, far],
    [500, far],
  ]) {
    const pixels = new Uint16Array(2);
    sampler.sampleSpan(
      pixels,
      0,
      2,
      20,
      { first: 0, k: 1, times: 10, minus: 5, over: 1 },
      depth,
      createStripRenderMetrics(),
    );
    assert.deepEqual([...pixels], [road, color], `at ${depth} m`);
  }

  const unordered = structuredClone(document);
  unordered.sections[0].strips[0].color.far.reverse();
  assert.equal(readCourseDocument(unordered).ok, false);
  // A Strip with far colors after one without, or a transparent Strip over them, is refused.
  for (const strips of [
    [...document.sections[0].strips.slice(1), document.sections[0].strips[0]],
    [...document.sections[0].strips, strip(-1, 1, 'transparent')],
  ]) {
    const invalid = structuredClone(document);
    invalid.sections[0].strips = strips;
    const admittedInvalid = readCourseDocument(invalid);
    assert.ok(admittedInvalid.ok);
    const refused = await compile(admittedInvalid.value);
    assert.equal(refused.ok, false);
    assert.equal(refused.diagnostics[0].code, 'invalid_strip');
  }
});
