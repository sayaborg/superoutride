import assert from 'node:assert/strict';
import test from 'node:test';
import { Profile } from '../../src/course/geometry/profile.js';
import { generateTerrainLines } from '../../src/view/terrain-line.js';

// A straight road along +z over a crest: rising 1 in 15 into a 60 m parabola about station 60, falling 1 in 10 after.
const height = new Profile(400, [
  { s: 0, y: 0, curveLength: 0 },
  { s: 60, y: 4, curveLength: 60 },
  { s: 400, y: -30, curveLength: 0 },
]);
const plan = {
  coordinates: {
    toWorld: (s, l, out = {}) => Object.assign(out, { x: l, z: s, s, l, heading: 0, segmentIndex: 0 }),
    forwardEnd: (start, end) => end,
  },
};
const camera = { x: 0, y: 3, z: 0, yaw: 0, pitch: 0.02, s: 5, focalLength: 240, centerX: 160, centerY: 120 };
const { lines } = generateTerrainLines(plan, camera, {
  extent: { start: 0, end: 400 },
  screenHeight: 240,
  dMin: 2.5,
  dMax: 200,
  height,
  reversed: false,
});
const F = camera.focalLength * Math.cos(camera.pitch);
const horizon = camera.centerY - camera.focalLength * Math.sin(camera.pitch);

test('every ground row lies where the authoritative profile projects to its centre', () => {
  assert.ok(lines.length > 100);
  for (const line of lines) {
    const drawn = horizon - (F * (height.sample(line.s) - camera.y)) / line.d;
    assert.ok(Math.abs(drawn - (line.y + 0.5)) < 1e-6, `row ${line.y} at ${line.s}: ${drawn}`);
  }
});

test('over the crest a row meets the road twice, its far side facing away where the tangent passes above the eye', () => {
  const byRow = new Map();
  for (const line of lines) byRow.set(line.y, [...(byRow.get(line.y) ?? []), line]);
  assert.ok([...byRow.values()].some((rows) => rows.length >= 2));
  for (const line of lines) {
    const { y, dYdS } = height.sampleDifferential(line.s);
    // The tangent's height at the camera's station, above the eye, faces away.
    assert.equal(line.away, y - dYdS * line.d > camera.y, `${line.s}`);
  }
  assert.ok(lines.some((line) => line.away));
  assert.ok(lines.some((line) => !line.away && line.s > 30 && line.s < 60));
});
