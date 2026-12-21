import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir, readFile } from 'node:fs/promises';
import { RUN_RULE_LIMITS } from '../../src/course/run-rules.js';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { readCourseImages } from '../../tools/course/read-course-images.ts';
import { compileCourseImages } from '../../tools/course/compile-course-images.ts';
import { courseFileSha256 } from '../../tools/course/course-file-id.ts';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { compileCourseDocument } from '../../src/course/compiler/compiled-course.js';
import { courseImageNames, readCourseDocument, readCourseDocumentBytes } from '../../src/course/course-document.js';

const places = ['../../content/courses/', '../../content/originals/courses/'].map((p) => new URL(p, import.meta.url));

test('every course has a car grid and a bike grid, each with a run of competitors', async () => {
  let courses = 0;
  for (const place of places)
    for (const file of (await readdir(place)).filter((f) => f.endsWith('.course.json'))) {
      const document = JSON.parse(await readFile(new URL(file, place), 'utf8'));
      const starts = document.sections.flatMap((s) => s.gates.filter((g) => g.kind === 'start'));
      assert.equal(starts.length, 1, file);
      const [start] = starts;
      assert.ok(start.grid.length >= RUN_RULE_LIMITS.competitors, `${file}: its car grid`);
      assert.ok(
        start.bikeGrid !== null && start.bikeGrid.length >= RUN_RULE_LIMITS.competitors,
        `${file}: its bike grid`,
      );
      courses++;
    }
  assert.ok(courses > 2);
});

test('two slots of a grid at one point are refused, naming both', async () => {
  const place = new URL('../../content/originals/', import.meta.url);
  const materials = await loadSurfaceMaterials(await readDeliveredContent());
  const read = readCourseDocumentBytes(
    new Uint8Array(await readFile(new URL('courses/pole-position-ii-fuji.course.json', place))),
    'pole-position-ii-fuji.course.json',
  );
  const prepared = await compileCourseImages(
    read.value,
    await readCourseImages(
      courseImageNames(read.value),
      async (name) => new Uint8Array(await readFile(new URL(`images/${name}`, place))),
    ),
  );
  const compiled = async (grid) => {
    const document = structuredClone(prepared.document);
    const start = document.sections.flatMap((s) => s.gates).find((g) => g.kind === 'start');
    start.grid = grid(start.grid);
    const admitted = readCourseDocument(document);
    return compileCourseDocument(
      admitted.value,
      'grid',
      await courseFileSha256(admitted.value),
      prepared.images,
      materials,
    );
  };
  assert.equal((await compiled((grid) => grid)).ok, true);
  // The third slot copied over the fourth.
  const result = await compiled((grid) => grid.map((slot, i) => (i === 3 ? grid[2] : slot)));
  assert.equal(result.ok, false);
  assert.match(result.diagnostics[0].path, /\/grid\/3$/);
  assert.match(result.diagnostics[0].message, /slots 2 and 3/);
});
