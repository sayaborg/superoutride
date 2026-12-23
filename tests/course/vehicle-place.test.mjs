import assert from 'node:assert/strict';
import test from 'node:test';
import { lateralFree, nearestFree } from '../../src/course/vehicle-place.js';

/** The nearest free lateral to `l` tried centimetre by centimetre out to 20 m, the left first. */
function tried(taken, l) {
  for (let cm = 0; cm <= 2000; cm++)
    for (const at of [l - cm / 100, l + cm / 100]) if (lateralFree(taken, at)) return at;
  return null;
}
/** Everything but a road from `left` to `right`. */
const road = (left, right) => [
  { left: -Infinity, right: left },
  { left: right, right: Infinity },
];

test('the nearest free lateral is the one tried centimetre by centimetre', () => {
  // Overlapping, touching, nested and apart, their ends on centimetres and off them.
  let state = 1;
  const draw = (n) => (state = (state * 48271) % 2147483647) % n;
  const found = { stays: 0, left: 0, right: 0, none: 0 };
  for (let k = 0; k < 2000; k++) {
    const unit = k % 2 ? 0.01 : 0.0137;
    const taken = [
      ...road(-6, 6),
      ...Array.from({ length: draw(24) }, () => {
        const left = -7 + draw(1300) * unit;
        return { left, right: left + draw(400) * unit };
      }),
    ];
    const l = -6 + draw(1200) * unit;
    const free = nearestFree(taken, l);
    assert.equal(free, tried(taken, l), JSON.stringify({ taken, l }));
    found[free === null ? 'none' : free === l ? 'stays' : free < l ? 'left' : 'right']++;
  }
  for (const [kind, times] of Object.entries(found)) assert.ok(times > 20, `${kind}: ${times}`);
});

test('a lateral free on both sides alike is the left one, and an end of what is taken is free', () => {
  assert.equal(nearestFree([...road(-5, 5), { left: -1, right: 1 }], 0), -1);
  assert.equal(nearestFree([...road(-5, 5), { left: -1, right: 0.99 }], 0), 0.99);
  assert.equal(nearestFree([...road(-5, 5), { left: -1, right: 0 }], 0), 0);
  assert.equal(nearestFree([{ left: -Infinity, right: Infinity }], 0), null);
});

test('what is taken is read as often on a wide road as on a narrow one', () => {
  const reads = (half) => {
    let count = 0;
    const post = (left) => ({
      get left() {
        count++;
        return left;
      },
      right: half,
    });
    assert.equal(nearestFree([...road(-half, half), ...Array.from({ length: 1000 }, () => post(-half))], 0), -half);
    return count;
  };
  assert.equal(reads(50), reads(1));
});
