import assert from 'node:assert/strict';
import test from 'node:test';
import { choosePiece, solvePiece } from '../../tools/road-data/shared/screen-solve.ts';

/** A measure whose cost is each border's grade's square distance from `target`'s, its look that cost in rows. */
function measure(target) {
  const cost = (g) => {
    const gradient = Float64Array.from(g, (x, j) => 2 * (x - target[j]));
    return { cost: g.reduce((sum, x, j) => sum + (x - target[j]) ** 2, 0), gradient };
  };
  return {
    cell: 1,
    edges: target.length - 1,
    hillFrames: 1,
    cost,
    look: (g) => 1e4 * cost(g).cost,
    gaussNewton: (g) => Array.from(g, (_, i) => Float64Array.from(g, (_, j) => (i === j ? 2 : 0))),
  };
}

// A road climbing from level to 10 % over the stretch [2, 8] of 12 cells, and on at 10 % past it.
const target = Float64Array.from({ length: 13 }, (_, j) => 0.1 * Math.min(1, Math.max(0, (j - 2) / 6)));

test('a piece ends level, its grade held at 0 past its stretch', () => {
  const { piece } = choosePiece(solvePiece(measure(target), 2, 8));
  assert.equal(piece.grades[2], 0);
  assert.equal(piece.grades[8], 0);
  assert.equal(piece.grades[12], 0);
});

test('an open piece, its road ending with it, keeps its grade at its end, held past its stretch', () => {
  const { piece } = choosePiece(solvePiece(measure(target), 2, 8, undefined, false, true));
  assert.equal(piece.grades[2], 0);
  assert.ok(Math.abs(piece.grades[8] - 0.1) < 1e-6);
  assert.equal(piece.grades[12], piece.grades[8]);
});
