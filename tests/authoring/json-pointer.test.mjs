import assert from 'node:assert/strict';
import test from 'node:test';
import { pointerWithin } from '../../tools/authoring/json-pointer.ts';

test('a pointer is within its ancestors only, never within a sibling that shares its digits', () => {
  assert.ok(pointerWithin('/sections/1', '/sections/1'));
  assert.ok(pointerWithin('/sections/1/plan/0', '/sections/1'));
  assert.ok(pointerWithin('/sections/10/plan/0', ''));
  assert.ok(!pointerWithin('/sections/10/plan/0', '/sections/1'));
  assert.ok(!pointerWithin('/sections/1', '/sections/1/plan'));
});
