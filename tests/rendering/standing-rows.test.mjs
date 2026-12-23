import assert from 'node:assert/strict';
import test from 'node:test';
import { createSceneFrame, pixelCentre, pixelsBefore, sceneFineness } from '../../src/view/display-scale.js';

// A picture stands on the screen rows whose centres lie above its anchor and lays the rest, as the ground's rows are
// measured at their centres: a row whose centre is at or below the anchor shows ground at or nearer than it.
test('a screen row stands where its centre lies above the anchor', () => {
  for (const k of [1, 2, 3, 4.5])
    for (const y of [10, 10.25, 10.5, 10.75, 37 / k, 37.5 / k]) {
      const lying = pixelsBefore(y, k);
      assert.ok(pixelCentre(lying, k) >= y, `k ${k}, anchor ${y}: row ${lying} lies`);
      assert.ok(pixelCentre(lying - 1, k) < y, `k ${k}, anchor ${y}: row ${lying - 1} stands`);
    }
  // An anchor on a row's top edge, as a vehicle's on a whole logical y: that row lies.
  assert.equal(pixelsBefore(10, 1), 10);
  assert.equal(pixelsBefore(10, 2), 20);
});

test('as many rows lie before a row’s centre as its number, at every scene frame’s size', () => {
  for (let m = 80; m <= 320; m++) {
    const frame = createSceneFrame(m),
      k = sceneFineness(frame);
    for (let i = 0; i <= frame.width; i++) assert.ok(pixelsBefore(pixelCentre(i, k), k) === i, `m ${m}, pixel ${i}`);
  }
});
