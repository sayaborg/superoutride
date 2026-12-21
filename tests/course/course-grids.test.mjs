import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir, readFile } from 'node:fs/promises';
import { GRID_BODIES, RUN_RULE_LIMITS } from '../../src/course/run-rules.js';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { readCourseImages } from '../../tools/authoring/read-course-images.ts';
import { compileCourseImages } from '../../tools/authoring/compile-course-images.ts';
import { courseFileSha256 } from '../../tools/authoring/course-file-id.ts';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { compileCourseDocument } from '../../src/course/compiler/compiled-course.js';
import { courseImageNames, readCourseDocument, readCourseDocumentBytes } from '../../src/course/course-document.js';

const places = ['../../content/courses/', '../../content/originals/courses/'].map((p) => new URL(p, import.meta.url));

test('every course has a car grid and a bike grid, each a run of competitors', async () => {
  let courses = 0;
  for (const place of places)
    for (const file of (await readdir(place)).filter((f) => f.endsWith('.course.json'))) {
      const document = JSON.parse(await readFile(new URL(file, place), 'utf8'));
      const starts = document.sections.flatMap((s) => s.gates.filter((g) => g.kind === 'start'));
      assert.equal(starts.length, 1, file);
      const [start] = starts;
      assert.equal(start.grid.length, RUN_RULE_LIMITS.competitors, `${file}: its car grid`);
      assert.equal(start.bikeGrid?.length, RUN_RULE_LIMITS.competitors, `${file}: its bike grid`);
      // A grid holds no slot a run does not use: one more is refused.
      start.grid.push(start.grid.at(-1));
      const read = readCourseDocument(document, file);
      assert.equal(read.ok, false, `${file}: a seventeenth slot`);
      assert.match(read.diagnostics[0].path, /\/grid$/);
      courses++;
    }
  assert.ok(courses > 2);
});

test('two slots of a grid whose bodies overlap are refused, naming both', async () => {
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
  // Two slots beside each other, then one behind the other: refused when nearer than a car's body by more than the
  // format's step, admitted when as far apart as its width or length, or farther.
  const { width, length } = GRID_BODIES.car;
  const pair =
    (along, across) =>
    ([front]) => [front, { at: { ...front.at, offset: front.at.offset - along }, lateral: front.lateral - across }];
  for (const [along, across] of [
    [0, width],
    [length, 0],
  ])
    for (const d of [-1e-3, 0, 1e-3]) {
      const result = await compiled(pair(along && along + d, across && across + d));
      assert.equal(result.ok, d >= 0, `${along} m along and ${across} m across, ${d} more`);
      if (!result.ok) assert.match(result.diagnostics[0].message, /slots 0 and 1 overlap/);
    }
});

test("every course's grid places are clear: each grid body on the road, nothing fixed in its column ahead", async () => {
  const { readDeliveredContent } = await import('../../tools/node/read-content.ts');
  const { loadCourseIndex } = await import('../../src/content/course-index.js');
  const { loadDeliveredCourse } = await import('../../src/content/load-delivered-course.js');
  const { loadSurfaceMaterials } = await import('../../src/content/surface-material-catalog.js');
  const { courseStartGrid } = await import('../../src/course/compiler/course-rules.js');
  const { gridPlaceClear } = await import('../../src/course/vehicle-place.js');
  const { GRID_BODIES } = await import('../../src/course/run-rules.js');
  const content = await readDeliveredContent();
  const materials = await loadSurfaceMaterials(content);
  const blocked = [];
  for (const { id } of await loadCourseIndex(content)) {
    const { gates } = await loadDeliveredCourse(content, id, materials);
    for (const [kind, bikes] of [
      ['car', false],
      ['bike', true],
    ])
      for (const [k, slot] of courseStartGrid(gates, bikes).entries())
        if (!gridPlaceClear(gates.start, slot.at.s, slot.l, GRID_BODIES[kind])) blocked.push(`${id} ${kind} ${k}`);
  }
  assert.deepEqual(blocked, []);
});

test('a grid keeps clear as far as a driver steers from rest', async () => {
  const { PLACE_CLEAR_AHEAD } = await import('../../src/course/run-rules.js');
  const { steeringPathReach } = await import('../../src/race/planned-driver.js');
  assert.equal(PLACE_CLEAR_AHEAD, steeringPathReach(0));
});
