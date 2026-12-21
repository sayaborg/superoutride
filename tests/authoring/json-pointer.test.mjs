import assert from 'node:assert/strict';
import test from 'node:test';
import { documentOrder, pointerWithin } from '../../tools/authoring/json-pointer.ts';

test('a pointer is within its ancestors only, never within a sibling that shares its digits', () => {
  assert.ok(pointerWithin('/sections/1', '/sections/1'));
  assert.ok(pointerWithin('/sections/1/plan/0', '/sections/1'));
  assert.ok(pointerWithin('/sections/10/plan/0', ''));
  assert.ok(!pointerWithin('/sections/10/plan/0', '/sections/1'));
  assert.ok(!pointerWithin('/sections/1', '/sections/1/plan'));
});

test('document order reads an array index as its number, and a pointer before what lies inside it', () => {
  const sorted = ['/sections/10', '/sections/2/plan', '/sections/2', '/plan', '/sections/1/profile/3'].sort(
    documentOrder,
  );
  assert.deepEqual(sorted, ['/plan', '/sections/1/profile/3', '/sections/2', '/sections/2/plan', '/sections/10']);
});
