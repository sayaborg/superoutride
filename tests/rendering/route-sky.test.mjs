import assert from 'node:assert/strict';
import test from 'node:test';
import { createRouteSkies } from '../../src/view/route-sky.js';

/** Occurrences end to end, each `[length, [[station, color, transition], ...]]`, on the route ruler from `start`. */
function routeOf(start, sections) {
  let at = start;
  const occurrences = sections.map(([length, environments]) => ({
    ...{ start: at, end: (at += length), lateralOrigin: 0, lapHeading: 0, heading: 0 },
    section: {
      segments: [{ start: { heading: 0 } }],
      coordinates: { domain: { start: 0, end: length } },
      appearance: {
        environments: environments.map(([s, color, transition]) => ({ at: { s }, background: { color }, transition })),
      },
    },
  }));
  return {
    occurrences,
    start,
    end: at,
    at: (s) => occurrences.find((o) => s >= o.start && s < o.end) ?? null,
  };
}

test('the sky at a station is its last knot’s, and its change the last begun, across Section borders', () => {
  // A change of 30 m begun 10 m before a border runs on into the next Section, which begins with the same sky.
  const route = routeOf(-20, [
    [70.1, [[0, 1, 0], [60.1, 2, 30]]], // prettier-ignore
    [40.3, [[0, 2, 0], [25, 3, 5], [35.2, 4, 0]]], // prettier-ignore
    [50, [[0, 4, 0]]], // prettier-ignore
  ]);
  const sky = createRouteSkies()(route);
  const knots = route.occurrences.flatMap((o) =>
    o.section.appearance.environments.map((e) => ({ s: o.start + e.at.s, ...e })),
  );
  for (const near of [...knots.map((k) => k.s), route.start, route.end, 55, 65, 69])
    for (const s of [near - 5, near - 1e-9, near, near + 1e-9, near + 2]) {
      const i = Math.max(
        0,
        knots.findLastIndex((k) => k.s <= s),
      );
      assert.deepEqual(sky.environmentAt(s).background, knots[i].background, `s ${s}`);
      // The knots whose color is a new one begin a change.
      const j = knots.findLastIndex(
        (k, n) => n > 0 && k.s <= s && k.background.color !== knots[n - 1].background.color,
      );
      const share = j < 0 || knots[j].transition === 0 ? 1 : Math.min(1, (s - knots[j].s) / knots[j].transition);
      assert.equal(sky.shareAt(s), share, `s ${s}`);
      assert.deepEqual(sky.skyAt(s).from, share < 1 ? knots[j - 1].background : null, `s ${s}`);
    }
});
