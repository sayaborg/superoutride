import assert from 'node:assert/strict';
import test from 'node:test';
import { laneWidths } from '../../tools/road-data/shared/lane-mask.ts';
import { centreLaneFrom } from '../../tools/road-data/taito/centre-lane.ts';

/** Six slots a to f, bits 6 to 1, P between c and d, 3.6 m a slot. */
const SLOTS = {
  names: ['a', 'b', 'c', 'd', 'e', 'f'],
  bits: [6, 5, 4, 3, 2, 1],
  centre: 3,
  width: 3.6,
  placement: 'starting',
  perLane: false,
  shape: [
    [0, 0],
    [1, 1],
  ],
};
const lane = (name, width) => ({ lane: name, pieces: [{ from: 0, knots: [[0, width]], width: () => width }] });

test('the centre lane is the first asked for of the two beside P that is wide to the next cut, with its side', () => {
  // The right half closes over 100 to 150 m.
  const lanes = laneWidths(SLOTS, 0, 0x7e, [{ mask: 0x70, at: 100, length: 50 }], []);
  const from = (order, cuts, s) => centreLaneFrom('A course', lanes, order, cuts, 400, s);
  assert.deepEqual(from(['c', 'd'], [], 0), { lane: 'c', side: -1 });
  assert.deepEqual(from(['d', 'c'], [100], 0), { lane: 'd', side: 1 });
  assert.deepEqual(from(['d', 'c'], [], 0), { lane: 'c', side: -1 });
});

test('a stretch with neither lane beside P open is refused, though another is', () => {
  const lanes = ['a', 'b', 'c', 'd', 'e', 'f'].map((name) => lane(name, name === 'b' ? 3.6 : 0));
  assert.throws(() => centreLaneFrom('STAGE 1', lanes, ['c', 'd'], [80], 400, 20), /STAGE 1 .* from 20 m to 80 m/);
});
