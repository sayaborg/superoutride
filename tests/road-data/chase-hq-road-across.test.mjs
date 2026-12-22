import assert from 'node:assert/strict';
import test from 'node:test';
import { RECORD_METRES } from '../../tools/road-data/chase-hq/chase-hq-plan.ts';
import { spanBands } from '../../tools/road-data/chase-hq/chase-hq-road-across.ts';

const record = (kind) => ({
  curve: 0,
  grade: 0,
  event: 0,
  secondRoad: 0,
  mask: 0x7e,
  kind,
  scene: 0,
  palette: 0,
  background: 0,
  parameter: 0,
});
test("a Section's road bands are cut where the road's material changes, its edges the outermost", () => {
  // Two records of six lanes of 3.6 m, the second dirt road: each band asphalt then dirt.
  const { pieces, outermost } = spanBands(
    ({ mask }) => mask,
    { lane: 3.6, lateral: 3.6 / 0x4a0 },
    [record(0), record(6)],
    { from: 0, to: 2 * RECORD_METRES },
    0.5,
  );
  assert.deepEqual(
    pieces.map((q) => [q.band, q.from, q.to, q.material]),
    [
      [0, 0, RECORD_METRES, 'ASPHALT'],
      [0, RECORD_METRES, 2 * RECORD_METRES, 'PACKED_DIRT'],
      [1, 0, RECORD_METRES, 'ASPHALT'],
      [1, RECORD_METRES, 2 * RECORD_METRES, 'PACKED_DIRT'],
      [2, 0, RECORD_METRES, 'ASPHALT'],
      [2, RECORD_METRES, 2 * RECORD_METRES, 'PACKED_DIRT'],
    ],
  );
  assert.deepEqual(
    [outermost[0].band.left, outermost[0].band.right, outermost[1].band.left, outermost[1].band.right],
    [-11.3, -10.8, 10.8, 11.3],
  );
});
