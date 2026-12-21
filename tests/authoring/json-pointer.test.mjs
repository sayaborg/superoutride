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

test('document order is one order whichever way three tokens come: indices by number, then other keys', () => {
  const tokens = ['/2', '/10', '/1a'];
  const permutations = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ];
  for (const order of permutations)
    assert.deepEqual(order.map((i) => tokens[i]).sort(documentOrder), ['/2', '/10', '/1a']);
  for (const a of tokens)
    for (const b of tokens)
      for (const c of tokens)
        if (documentOrder(a, b) < 0 && documentOrder(b, c) < 0) assert.ok(documentOrder(a, c) < 0, `${a} ${b} ${c}`);
});
