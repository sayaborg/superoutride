import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { ORIGINALS } from '../../tools/originals/originals-register.ts';

// The document's list of the originals: an item each, its original's document, its zips and its courses' ids.
const text = await readFile(new URL('../../docs/original-road-data.md', import.meta.url), 'utf8');
const items = text
  .split('\n## ')
  .find((section) => section.startsWith('The originals\n'))
  .split('\n- ')
  .slice(1)
  .map((item) => {
    const names = [...item.matchAll(/`([^`]+)`/g)].map((match) => match[1]);
    return {
      original: item.match(/\]\(([\w-]+)-road-data\.md\)/)[1],
      zips: names.filter((name) => name.endsWith('.zip')),
      courses: names.filter((name) => !name.endsWith('.zip')),
    };
  });

test('the list of the originals is the register and the courses raised', async () => {
  assert.deepEqual(
    items.map(({ original, zips }) => ({ original, zips })),
    ORIGINALS.map(({ source }) => ({
      original: source.original,
      zips: source.sets.map((set) => `reference-media/${source.original}/rom/${set}.zip`),
    })),
  );
  const raised = (await readdir(new URL('../../content/originals/courses/', import.meta.url))).map((file) =>
    file.replace('.course.json', ''),
  );
  assert.deepEqual(items.flatMap(({ courses }) => courses).sort(), raised.sort());
  for (const { original, courses } of items)
    for (const course of courses) assert.ok(course.startsWith(original), `${course} is listed under ${original}`);
});
