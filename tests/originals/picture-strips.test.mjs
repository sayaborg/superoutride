import assert from 'node:assert/strict';
import test from 'node:test';
import { laysOwnBand, mostCommon, STRIPE_PART } from '../../tools/originals/jaleco/picture-strips.ts';

/** A stripe of `parts` parts, each its color. */
const stripe = (...parts) => parts.flatMap((color) => Array(STRIPE_PART).fill(color));

test('the most common run is the stripe and ground the most width takes, not the widest run', () => {
  const [gray, dark] = [stripe(1, 1), stripe(2, 2)];
  assert.deepEqual(
    mostCommon([
      { colors: gray, ground: 'ASPHALT', width: 30 },
      { colors: dark, ground: 'ASPHALT', width: 40 },
      { colors: gray, ground: 'ASPHALT', width: 30 },
      { colors: gray, ground: 'SAND', width: 30 },
    ]),
    { colors: gray, ground: 'ASPHALT', width: 60 },
  );
  assert.equal(mostCommon([]), null);
});

test('a run lays its own band where it takes no more strips than its parts that differ', () => {
  assert.equal(laysOwnBand(stripe(1, 1, 1), stripe(1, 1, 1)), false); // alike: nothing
  assert.equal(laysOwnBand(stripe(1, 2, 1, 1), stripe(1, 1, 1, 1)), false); // one part over
  assert.equal(laysOwnBand(stripe(3, 3, 3, 3), stripe(1, 3, 1, 1)), true); // two parts, or one band
});
