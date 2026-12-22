import assert from 'node:assert/strict';
import test from 'node:test';
import { placeOf, placeParameters } from '../../tools/course-viewer/course-place.ts';
import { pickBoard } from '../../tools/course-viewer/viewer-pick.ts';

test('a board is picked where the height scale draws it: its road stretched, its own height kept', () => {
  // A picture 2 m wide and high, standing on a road 10 m up, 5 m before the eye, repeated once to its right.
  const quad = (x, mesh) => ({
    corners: [x - 1, 12, 5, x + 1, 12, 5, x - 1, 10, 5, x + 1, 10, 5],
    texels: [0, 0, 2, 0, 0, 2, 2, 2],
    lying: false,
    mesh,
  });
  const record = {
    road: 10,
    image: { levels: [{ width: 2, height: 2, pattern: { indexAt: () => 1 } }] },
    quads: [quad(0, 'standing'), quad(2, 'bandStanding')],
  };
  const meets = (x, y, k, shown = () => true) => pickBoard([record], [x, y, 0], [0, 0, 1], k, shown) !== null;
  for (const k of [0.5, 1, 2]) {
    assert.ok(meets(0, 10 * k + 0.1, k), `${k}`);
    assert.ok(meets(0, 10 * k + 1.9, k), `${k}`);
    assert.ok(!meets(0, 10 * k + 2.1, k), `${k}`);
    assert.ok(!meets(0, 10 * k - 0.1, k), `${k}`);
  }
  // Its repetitions hidden, the picture itself is still picked.
  const itself = (one) => one.mesh === 'standing';
  assert.ok(meets(0, 11, 1, itself));
  assert.ok(meets(2, 11, 1) && !meets(2, 11, 1, itself));
});

test("an address names a station within its Section, never past the Section's end", () => {
  for (const s of [785.6, 785.629, 0, 0.09, 12.3]) {
    const again = placeOf(`?${new URLSearchParams(placeParameters({ course: 'c', section: 'a', s }))}`).s;
    assert.ok(again <= s && s - again < 0.1 + 1e-9, `${s} → ${again}`);
    assert.equal(placeParameters({ course: 'c', section: 'a', s: again }).s, String(again));
  }
});
