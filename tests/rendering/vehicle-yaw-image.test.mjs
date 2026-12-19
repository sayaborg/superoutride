import assert from 'node:assert/strict';
import test from 'node:test';
import { wrapAngle } from '../../src/core/math.js';
import { vehicleSpriteYaw } from '../../src/view/dynamic-vehicle-sprite.js';
import { selectVehicleSprite } from '../../src/vehicle/vehicle-sprite-set.js';

// A road heading `heading` at every station, turning `curvature` per metre: its stretch at lateral l is 1 − κ·l.
const road = (heading, curvature) =>
  Object.freeze({
    toWorld: (s, l, out = {}) => Object.assign(out, { x: 0, z: 0, s, l, heading }),
    metricsAt: (s, l, out = {}) => Object.assign(out, { curvature, offsetMetric: 1 - curvature * l }),
  });
const set = Object.freeze({
  yawVariants: 64,
  bankVariants: 1,
  bankDegrees: null,
  assets: Object.freeze(Array.from({ length: 64 }, (_, i) => Object.freeze([Object.freeze({ name: String(i) })]))),
});
const image = (angle) => selectVehicleSprite(set, angle).yawIndex;

test('a camera along the road chooses the image its body yaw relative to the camera chose before', () => {
  const heading = 0.7;
  const coordinates = road(heading, 0.02);
  // The camera on the road's heading, 6 m behind the station; vehicles on the road's centre line and beside it ahead.
  const camera = { x: 0, z: 0, y: 2, s: 100, yaw: heading, pitch: 0 };
  for (const [ahead, right] of [
    [6, 0],
    [20, 3],
    [40, -5],
  ])
    for (let yaw = -Math.PI; yaw < Math.PI; yaw += 0.05) {
      const base = {
        x: ahead * Math.sin(heading) + right * Math.cos(heading),
        z: ahead * Math.cos(heading) - right * Math.sin(heading),
        y: 0,
        s: 100 + ahead,
      };
      const vehicle = { yaw, course: { s: base.s, l: 0 } };
      const before = wrapAngle(yaw - camera.yaw - Math.atan2(right, ahead));
      assert.equal(image(vehicleSpriteYaw(coordinates, vehicle, base, camera)), image(before));
    }
});

test('a body along the road seen by a camera held 45° from it shows 35.3°, not 45°', () => {
  const coordinates = road(0, 0);
  for (const side of [1, -1]) {
    // The player's base point on the camera's axis, 6 m ahead; the camera at its limit, turned from the road.
    const camera = { x: 0, z: 0, y: 2, s: 0, yaw: (-side * Math.PI) / 4, pitch: 0 };
    const base = { x: 6 * Math.sin(camera.yaw), z: 6 * Math.cos(camera.yaw), y: 0, s: 6 * Math.cos(camera.yaw) };
    const angle = vehicleSpriteYaw(coordinates, { yaw: 0, course: { s: base.s, l: base.x } }, base, camera);
    assert.ok(Math.abs(angle - side * Math.atan(Math.SQRT1_2)) < 1e-9);
    assert.equal(image(angle), (64 + side * 6) % 64);
    assert.equal(image(side * (Math.PI / 4)), (64 + side * 8) % 64);
  }
});
