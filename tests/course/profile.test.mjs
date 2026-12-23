import assert from 'node:assert/strict';
import test from 'node:test';
import { Profile } from '../../src/course/geometry/profile.js';

test('a height is its knots’ own at each of them, on a road of any length, and no later write to them reaches it', () => {
  for (const length of [42_000, 1, 1e-9, 1e-10]) {
    const knots = [0, 0.5, 1].map((share, i) => ({ s: share * length, y: [3, 5, 4][i], curveLength: 0 }));
    const profile = new Profile(length, knots);
    knots[1].y = 100;
    assert.deepEqual(
      profile.knots.map(({ s }) => profile.sample(s)),
      [3, 5, 4],
      `${length} m`,
    );
    assert.ok(Object.isFrozen(profile.knots) && profile.knots.every((knot) => Object.isFrozen(knot)));
  }
});
