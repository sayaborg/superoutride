import assert from 'node:assert/strict';
import test from 'node:test';
import { FakeElement, installFakePage } from './fake-page.mjs';

const page = installFakePage();
const { pointerDrag } = await import('../../tools/browser-shared/pending-edit.ts');

// A drag from x to x, committed once on release (R08).
function dragOn() {
  const target = new FakeElement('canvas');
  const commits = [];
  pointerDrag(target, {
    start: (event) => ({ from: event.x, to: event.x }),
    move: (pending, event) => ({ ...pending, to: event.x }),
    show() {},
    commit: (pending) => commits.push(pending),
  });
  const at = (type, pointerId, x) => target.dispatch(type, { pointerId, x });
  return { target, commits, at };
}

test('one pointer drags and commits once', () => {
  const { commits, at } = dragOn();
  at('pointerdown', 1, 40);
  at('pointermove', 1, 100);
  at('pointerup', 1, 100);
  assert.deepEqual(commits, [{ from: 40, to: 100 }]);
});

test("a second pointer's press, movement and release are not the drag's", () => {
  for (const order of [
    [1, 2],
    [2, 1],
  ]) {
    const { commits, at } = dragOn();
    at('pointerdown', 1, 40);
    at('pointerdown', 2, 220);
    at('pointermove', 2, 300);
    at('pointermove', 1, 100);
    for (const pointer of order) at('pointerup', pointer, pointer === 1 ? 100 : 300);
    assert.deepEqual(commits, [{ from: 40, to: 100 }], `released ${order}`);
  }
});

test('Escape, a cancelled pointer and a lost capture commit nothing', () => {
  for (const cancel of [
    ({ target }) => target.releasePointerCapture(1),
    ({ at }) => at('pointercancel', 1, 100),
    () => page.dispatchWindow('keydown', { key: 'Escape' }),
  ]) {
    const drag = dragOn();
    drag.at('pointerdown', 1, 40);
    drag.at('pointermove', 1, 100);
    cancel(drag);
    drag.at('pointerup', 1, 100);
    assert.deepEqual(drag.commits, []);
  }
});
