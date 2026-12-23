import assert from 'node:assert/strict';
import test from 'node:test';
import { courseRoadOf, courseRoadsAt } from '../../src/course/course-lanes.js';

/** A line through `[s, l]` places. */
const line = (...places) => ({ vertices: places.map(([s, l]) => ({ at: { s }, l })) });

test('a lane’s road is the one of the roads there that holds it, as lanes open and close and medians part them', () => {
  // Widths at 0, 100 and 200 m, left to right: an outer lane closing, a median opening, a middle lane gone half way, a
  // second median closing beside it, and an outer lane opening.
  const widths = [
    ['lane', 3, 0, 0],
    ['median', 0, 2, 2],
    ['lane', 3, 3, 3],
    ['lane', 3, 0, 3],
    ['median', 1, 1, 0],
    ['lane', 3, 3, 3],
    ['median', 0, 0, 4],
    ['lane', 0, 3, 3],
  ];
  const left = [0, 0, 0];
  const elements = widths.map(([kind, ...w], i) => {
    const at = (share) => line(...[0, 1, 2].map((k) => [k * 100, left[k] + share * w[k]]));
    const width = line(...w.map((l, k) => [k * 100, l]));
    const lane = { id: `${i}`, left: at(0), center: at(0.5), right: at(1), width };
    w.forEach((l, k) => (left[k] += l));
    return kind === 'lane' ? { kind, lane } : { kind, width };
  });
  const lanes = { elements, center: elements[2].lane };
  const counts = new Set();
  for (let s = 0; s <= 200; s += 12.5) {
    const roads = courseRoadsAt(lanes, s);
    counts.add(roads.length);
    for (const road of roads) assert.ok(road.lanes.length > 0 && road.left < road.right);
    for (const { kind, lane } of elements)
      if (kind === 'lane')
        assert.deepEqual(
          courseRoadOf(lanes, lane, s),
          roads.find((road) => road.lanes.includes(lane)),
          `lane ${lane.id} at ${s}`,
        );
  }
  assert.deepEqual([...counts].sort(), [2, 3]);
});
