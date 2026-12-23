import assert from 'node:assert/strict';
import test from 'node:test';
import { savedCourse } from './saved-course.mjs';

test('a course is its Sections in order: each exits to the next, a circuit last to its first', async () => {
  const circuit = await savedCourse('pole-position-ii-fuji');
  const course = await circuit.compile();
  assert.equal(course.ok, true);
  const { sections } = course.value;
  assert.equal(course.value.type, 'CIRCUIT');
  sections.forEach((section, i) => assert.equal(section.exit.to.section, sections[(i + 1) % sections.length]));
  // A circuit's last Section without an exit, or one naming no lane of it, is refused where it is written.
  const last = `/sections/${sections.length - 1}/exit`;
  const open = await circuit.compile((d) => (d.sections.at(-1).exit = null));
  assert.equal(open.ok, false);
  assert.equal(open.diagnostics[0].path, last);
  const unknown = await circuit.compile((d) => (d.sections.at(-1).exit = { lane: 'no-such-lane' }));
  assert.equal(unknown.ok, false);
  assert.equal(unknown.diagnostics[0].path, `${last}/lane`);

  const linear = await savedCourse('big-run-victory-run');
  const road = await linear.compile();
  assert.equal(road.ok, true);
  assert.equal(road.value.sections.at(-1).exit, null);
  // A linear course's last Section leads nowhere: an exit written there is refused.
  const onward = await linear.compile((d) => (d.sections.at(-1).exit = { lane: d.sections.at(-1).centerLane }));
  assert.equal(onward.ok, false);
  assert.equal(onward.diagnostics[0].path, `/sections/${road.value.sections.length - 1}/exit`);
});
