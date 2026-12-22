import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveLateralInterval } from '../../src/course/compiler/course-lateral.js';

/** A Boundary with `count` edges over 100 m, a zigzag, counting the reads of its vertices' stations. */
function zigzag(count, reads) {
  const vertices = Array.from({ length: count + 1 }, (_, i) => ({
    at: {
      get s() {
        reads.count++;
        return (100 * i) / count;
      },
    },
    l: i % 2,
  }));
  return { id: `zigzag-${count}`, vertices };
}
const boundary = (id, offset = 0) => ({ boundary: id, offset });

test("an interval's vertices are its references', and following one reference its lines are the Boundary's own", () => {
  const reads = { count: 0 },
    lines = { four: zigzag(4, reads), five: zigzag(5, reads) };
  const lookup = (reference) => lines[reference.boundary];
  const between = resolveLateralInterval(boundary('four'), boundary('five'), 10, 100, lookup, '', '');
  assert.deepEqual(
    between.vertices.map((vertex) => vertex.at.s),
    [10, 20, 25, 40, 50, 60, 75, 80, 100],
  );
  assert.deepEqual(
    between.lines().map(({ start, end, from, to }) => [start, end, from, to]),
    between.vertices.slice(1).map((to, i) => {
      const from = between.vertices[i];
      return [from.at.s, to.at.s, from.l, to.l];
    }),
  );
  const along = resolveLateralInterval(boundary('four', 2), boundary('four', 2), 10, 60, lookup, '', '');
  assert.deepEqual(along.lines(), [
    { start: 0, end: 25, from: 2, to: 3, anchored: true },
    { start: 25, end: 50, from: 3, to: 2, anchored: true },
    { start: 50, end: 75, from: 2, to: 3, anchored: true },
  ]);
});

test('an interval reads a Boundary once through, however many vertices it has', () => {
  const readsOf = (count) => {
    const reads = { count: 0 },
      line = zigzag(count, reads);
    resolveLateralInterval(boundary('a'), boundary('a'), 0, 100, () => line, '', '').lines();
    return reads.count;
  };
  // Twice the vertices, twice the reads and a search one halving longer for each: never four times.
  assert.ok(readsOf(2000) < 3 * readsOf(1000));
});
