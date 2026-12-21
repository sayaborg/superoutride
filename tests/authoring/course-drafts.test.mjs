import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readCourseStructure } from '../../tools/authoring/course-structure.ts';

const tsukuba = JSON.parse(
  await readFile(new URL('../../content/courses/tsukuba.course.json', import.meta.url), 'utf8'),
);

test('a draft that does not admit still reads, each problem where it is written', () => {
  const draft = structuredClone(tsukuba);
  draft.sections[0].sprites[0].lateral = 'left of the stand';
  const structure = readCourseStructure(draft);
  const elements = structure.sections[0].elements;
  const sprite = elements.find((e) => e.pointer === '/sections/0/sprites/0');
  assert.equal(sprite.problem?.pointer, '/sections/0/sprites/0/lateral');
});
