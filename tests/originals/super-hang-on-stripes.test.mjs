import assert from 'node:assert/strict';
import test from 'node:test';
import { showsOver } from '../../tools/originals/super-hang-on/super-hang-on-road.ts';

test("a stripe's half shows wherever the stripes beneath it are another color, in step with them or not", () => {
  const [red, white] = [1, 2];
  const surface = { share: 1, first: 0 };
  const under = [red, white];
  // In step, a half lies over the same half; twice as often or a half period off, over both.
  assert.equal(showsOver([red, white], surface, 1, under, surface), false);
  assert.equal(showsOver([red, white], { share: 0.5, first: 0 }, 1, under, surface), true);
  assert.equal(showsOver([red, white], { share: 1, first: 1 }, 1, under, surface), true);
  // Over one color alone, only another color shows.
  assert.equal(showsOver([red, white], { share: 0.5, first: 0 }, 1, [white, white], surface), false);
});
