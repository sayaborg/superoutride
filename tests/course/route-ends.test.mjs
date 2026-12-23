import assert from 'node:assert/strict';
import test from 'node:test';
import { appearancePlace } from '../../src/course/course-run.js';
import { routePosition, sectionPosition } from '../../src/course/course-route.js';

/** One lane 3 m wide through a Section `length` long, laid from `start` on the Route. */
const laid = (start, length) => {
  const line = (l) => ({ vertices: [0, length].map((s) => ({ at: { s }, l })) });
  const lane = { id: 'a', left: line(-1.5), center: line(0), right: line(1.5), width: line(3) };
  const lanes = { elements: [{ kind: 'lane', lane }], center: lane };
  const section = { id: 'S', coordinates: { domain: { start: 0, end: length } }, lanes };
  return { section, start, end: start + length, lateralOrigin: 1 };
};

test('a Section’s ends are its own both ways, and an entry appears before its end on the Route, however its place rounds', () => {
  let rounded = 0;
  for (const start of [0, 100, 1234.5, 1e6 + 0.3])
    for (const length of [10, 10.1, 10.2, 33.3, 1000 / 3]) {
      const occurrence = laid(start, length);
      if (occurrence.end - start !== length) rounded++;
      for (const [native, route] of [
        [0, start],
        [length, occurrence.end],
      ]) {
        assert.deepEqual(routePosition(occurrence, native, 1), { s: route, l: 0 });
        assert.deepEqual(sectionPosition(occurrence, route, 0), { s: native, l: 1 });
      }
      const place = (at) =>
        appearancePlace(
          { occurrences: [occurrence] },
          { stageAt: () => 1, after: () => undefined },
          { section: 'S', at, lane: 'a' },
          1,
          1,
        );
      assert.ok(place(length - 1e-6).opening < occurrence.end);
      assert.equal(place(length).field, 'at', `${start} + ${length}`);
      // The last station short of its end that the Route tells from it, and the ones it does not.
      for (const at of [length * (1 - Number.EPSILON), occurrence.end - start]) {
        const { opening, field } = place(at);
        assert.ok(field === 'at' || opening < occurrence.end, `${start} + ${length}: ${at}`);
      }
    }
  assert.ok(rounded > 0);
});
