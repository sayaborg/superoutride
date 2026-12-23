import assert from 'node:assert/strict';
import test from 'node:test';
import { savedCourse } from './saved-course.mjs';

const { document, compile } = await savedCourse('tsukuba', { place: '' });
const [first] = document.sections[0].plan;
const environment = (offset) => ({
  at: { joint: first.id, offset },
  name: 'PLAIN',
  background: { color: 0 },
  window: null,
  transition: 0,
});

test('an environment that does not come after the last is refused at its own place in the document', async () => {
  const step = first.length / 8;
  const course = await compile(({ sections }) => {
    sections[0].environments = [
      { kind: 'repeat', every: step, count: 2, elements: [environment(0)] },
      environment(step / 2),
    ];
  });
  assert.equal(course.ok, false);
  assert.equal(course.diagnostics[0].code, 'invalid_appearance');
  assert.equal(course.diagnostics[0].path, '/sections/0/environments/1/at');
});
