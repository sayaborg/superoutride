import assert from 'node:assert/strict';
import test from 'node:test';
import { requireLoaded } from '../../src/content/content-load-error.js';
import { createCourseRoute } from '../../src/course/course-route.js';
import { createCourseRouteReaders } from '../../src/course/course-route-readers.js';
import { createCourseRouteVisualReaders } from '../../src/view/course-route-visual-readers.js';
import { createPlanCoordinateSample } from '../../src/course/geometry/plan-coordinate.js';
import { skyPainter } from '../../src/view/background-transition.js';
import { newLineCount } from '../../src/view/line-thinning.js';
import { backgroundPan } from '../../src/view/tile-background.js';
import { SoftwareSurface } from '../../src/view/software-surface.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { wrapAngle } from '../../src/core/math.js';
import { linearToRgb555, rgb555LinearChannel } from '../../src/image/image-filter.js';
import { createStripRenderMetrics, pointLaterals } from '../../src/view/strip-ground-sampler.js';
import { savedCourse } from '../course/saved-course.mjs';

// OUTRUN A with the fork's GATEWAY sky changing over 1000 m from its knot, past its Section's end, and a color pair over
// the road's whole width from 100 m to 400 m into the change.
const LENGTH = 1000;
const PAIR = { from: 0x001f, to: 0x7c00 };
const { compile } = await savedCourse('outrun-a');
const compileChanging = (pair = [100, 400], strips = (own, strip) => [...own, strip(PAIR)]) =>
  compile((document) => {
    const fork = document.sections.find((section) => section.id === 'coconut-beach-left');
    const knot = fork.environments.find((e) => e.background.image === 'outrun-gateway-sky');
    knot.transition = LENGTH;
    // A station `along` metres from the knot, measured from its nearest joint as the format has it.
    const joints = fork.plan.reduce(
      (list, e) => [...list, { id: e.id, s: (list.at(-1)?.s ?? 0) + (list.at(-1)?.length ?? 0), length: e.length }],
      [],
    );
    const at = (along) => {
      const s = joints.find((j) => j.id === knot.at.joint).s + knot.at.offset + along;
      const joint = joints.reduce((best, j) => (Math.abs(j.s - s) < Math.abs(best.s - s) ? j : best));
      return { joint: joint.id, offset: s - joint.s };
    };
    const strip = (color, left = null, right = null) => ({
      kind: 'strip',
      start: at(pair[0]),
      end: at(pair[1]),
      left,
      right,
      color,
      material: null,
    });
    fork.strips = strips(fork.strips, strip);
  });
async function changingCourse(...change) {
  const course = requireLoaded(await compileChanging(...change));
  const builder = createCourseRoute(course.sections[0]);
  builder.hold(0, Infinity);
  return builder;
}

/** The lines in the order the new sky takes them: their numbers' 8 bits reversed, those below 240. */
const order = Array.from({ length: 256 }, (_, n) =>
  parseInt(n.toString(2).padStart(8, '0').split('').reverse().join(''), 2),
).filter((line) => line < 240);

test('a change of sky takes round(240p) lines, spread by their bits reversed, in exact proportion to the road', async () => {
  const { route } = await changingCourse();
  const visual = createCourseRouteVisualReaders(route).read();
  const knot = route.occurrences
    .flatMap((o) => o.section.appearance.environments.map((e) => ({ o, e })))
    .find(({ e }) => e.transition === LENGTH);
  const start = knot.o.start + knot.e.at.s;
  const camera = { ...CAMERA_DEFINITION, x: 0, y: 2, z: 0, yaw: 0.3, pitch: 0, s: 0 };
  const frame = (sky) => {
    const surface = new SoftwareSurface(320, 240);
    skyPainter(sky, camera, 0.3, 240)(surface, 0, 240, 0, 320);
    return surface.pixels;
  };
  const row = (pixels, y) => pixels.subarray(y * 320, (y + 1) * 320);
  for (const along of [0, 1, 125, 250, 500, 640, 875, 999]) {
    const sky = visual.skyAt(start + along);
    const p = along / LENGTH;
    assert.ok(Math.abs(sky.p - p) < 1e-9, `the share ${sky.p} at ${along} m`);
    const shown = frame(sky),
      to = frame({ from: null, to: sky.to, p: 1 }),
      from = frame({ from: null, to: sky.from, p: 1 });
    const newLines = new Set(order.slice(0, newLineCount(240, p)));
    assert.equal(newLines.size, Math.round(240 * p));
    for (let y = 0; y < 240; y++)
      assert.deepEqual(row(shown, y), row(newLines.has(y) ? to : from, y), `line ${y} at ${along} m`);
  }
  // Past the Section the change began in, it runs on; at its end the new sky alone.
  assert.notEqual(route.at(start + 900), knot.o);
  assert.equal(visual.skyAt(start + LENGTH).from, null);
  assert.equal(visual.skyAt(start - 1).from, null);
});

test("within a change both skies move only as the camera turns, and the change outlives its knot's occurrence", async () => {
  const { route, hold } = await changingCourse();
  const readers = createCourseRouteVisualReaders(route);
  const visual = readers.read();
  const coordinates = createCourseRouteReaders(route).coordinates;
  const sample = createPlanCoordinateSample();
  const camera = { focalLength: CAMERA_DEFINITION.focalLength };
  const fork = route.occurrences.find((o) => o.section.id === 'coconut-beach-left');
  const knot = fork.start + fork.section.appearance.environments.find((e) => e.transition === LENGTH).at.s;
  const view = (s) => {
    coordinates.toWorld(s, 0, sample);
    const yaw = wrapAngle(sample.heading + 0.2 * Math.sin(s / 37));
    const sky = visual.skyAt(s);
    const skyYaw = visual.skyYawAt(s, yaw);
    return { yaw, sky, x: [sky.from, sky.to].map((b) => backgroundPan(b, skyYaw, camera)) };
  };
  let previous = view(knot + 0.5);
  for (let s = knot + 2.5; s < knot + LENGTH; s += 2) {
    const next = view(s);
    const turned = camera.focalLength * wrapAngle(next.yaw - previous.yaw);
    for (const k of [0, 1]) {
      const width = next.sky[k === 0 ? 'from' : 'to'].image.width;
      let moved = next.x[k] - previous.x[k];
      moved -= width * Math.round(moved / width);
      assert.ok(Math.abs(moved - turned) <= 1, `sky ${k} at ${s} m moved ${moved} px for ${turned.toFixed(2)} px`);
    }
    previous = next;
  }
  // A Route that has let the knot's occurrence go shows the same sky as it did whole, as a still frame would.
  hold(knot + 800, Infinity);
  assert.notEqual(route.occurrences[0], fork);
  for (const along of [800, 900, 999]) {
    const a = readers.read().skyAt(knot + along),
      b = visual.skyAt(knot + along);
    assert.equal(a.p, b.p);
    assert.equal(a.from.image, b.from.image);
    assert.equal(a.to.image, b.to.image);
  }
});

test("a color pair mixes in linear light by the change's share at each row's station", async () => {
  const { route } = await changingCourse();
  const visual = createCourseRouteVisualReaders(route).read();
  const fork = route.occurrences.find((o) => o.section.id === 'coconut-beach-left');
  const knot = fork.start + fork.section.appearance.environments.find((e) => e.transition === LENGTH).at.s;
  const linear = (rgb555) => [rgb555 >> 10, (rgb555 >> 5) & 31, rgb555 & 31].map(rgb555LinearChannel);
  const [from, to] = [linear(PAIR.from), linear(PAIR.to)];
  const stats = createStripRenderMetrics();
  // Within the pair (100 m to 400 m), not on its start, which a route station meets only to its rounding.
  for (const along of [101, 137.5, 250, 333, 399]) {
    const p = along / LENGTH;
    const pixels = new Uint16Array(1);
    // A row's point mixes by the share at its own station, near or far.
    for (const depth of [0, 150]) {
      visual.ground.sampleSpan(pixels, 0, 1, knot + along, pointLaterals(0), depth, stats);
      const mixed = linearToRgb555(...from.map((c, i) => c + p * (to[i] - c)));
      assert.equal(pixels[0], mixed, `the road at ${along} m (${depth} m ahead)`);
    }
  }
});

test('only a layer and a distance whose color changes keeps its old colors, and every point mixes the same', async () => {
  const [near, far, line] = [0x03e0, 0x2108, 0x7fff];
  const flat = { from: near, to: near };
  const pair = (color) => (typeof color === 'object' ? color : { from: color, to: color });
  // The ground near and from 50 m ahead, and the line over it; then which of the three hold a change.
  for (const [ground, distant, over, changes] of [
    [near, PAIR, line, [false, true, false]],
    [flat, far, PAIR, [false, false, true]],
  ]) {
    const { route } = await changingCourse([100, 400], (own, strip) => [
      strip({ near: ground, far: [{ beyond: 50, color: distant }] }),
      ...own.filter((s) => s.material !== null && s.kind === 'strip').map((s) => ({ ...s, color: null })),
      strip(over, -1, 1),
    ]);
    const fork = route.occurrences.find((o) => o.section.id === 'coconut-beach-left');
    const { under, colorFrom, environments } = fork.section.appearance;
    assert.deepEqual(
      [...under.map((band) => band.colorFrom), colorFrom].map((from) => from !== null),
      changes,
    );
    const visual = createCourseRouteVisualReaders(route).read();
    const knot = fork.start + environments.find((e) => e.transition === LENGTH).at.s;
    const linear = (rgb555) => [rgb555 >> 10, (rgb555 >> 5) & 31, rgb555 & 31].map(rgb555LinearChannel);
    for (const along of [101, 250, 399])
      for (const [depth, lateral, color] of [
        [0, 5, ground],
        [150, 5, distant],
        [0, 0, over],
        [150, 0, over],
      ]) {
        const pixels = new Uint16Array(1);
        visual.ground.sampleSpan(pixels, 0, 1, knot + along, pointLaterals(lateral), depth, createStripRenderMetrics());
        const [from, to] = [linear(pair(color).from), linear(pair(color).to)];
        assert.equal(pixels[0], linearToRgb555(...from.map((c, i) => c + (along / LENGTH) * (to[i] - c))));
      }
  }
});

test("a color pair lies within one environment interval, so it is the change's in force there", async () => {
  // Across the GATEWAY knot it would show the old change's share before it.
  const compiled = await compileChanging([-10, 50]);
  assert.equal(compiled.ok, false);
  assert.ok(
    compiled.diagnostics.some((d) => d.code === 'invalid_strip' && /^\/sections\/2\/strips\/\d+\/color$/.test(d.path)),
    JSON.stringify(compiled.diagnostics),
  );
});
