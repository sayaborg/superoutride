import assert from 'node:assert/strict';
import test from 'node:test';
import { COURSE_DOCUMENT_LIMITS } from '../../src/course/course-limits.js';
import { createRoadsideObjects } from '../../src/race/object-contacts.js';

const near = { meters: 40, speedS: 0, speedL: 0, speedY: 0, between: null };
const post = (i, width = 1, movable = null) => ({ s: i, l: 3, width, bottom: 0, top: 1, movable });
const of = (count) => Array.from({ length: count }, (_, i) => post(i));

/** The reach of the objects of a road whose one Section holds `objects`. */
function reachOf(objects) {
  const section = { id: 'section', objects, coordinates: { domain: { start: 0, end: objects.length } } };
  const occurrence = { ordinal: 0, section, start: 0, end: objects.length, lateralOrigin: 0, heightOrigin: 0 };
  const contacts = createRoadsideObjects({ route: { occurrences: [occurrence], at: () => occurrence } });
  return contacts.objectReach();
}

test("a Section's objects reach half its widest one's width, of none and of as many as a course may hold", () => {
  assert.equal(reachOf([]), 0);
  assert.equal(reachOf([post(0), post(1, 6, { near })]), 3);
  // Every placement a Section may have, each a body of as many parts as one may.
  const most = of(COURSE_DOCUMENT_LIMITS.spritePlacements * COURSE_DOCUMENT_LIMITS.bodyParts);
  most.push(post(most.length, 8));
  assert.equal(reachOf(most), 4);
});
