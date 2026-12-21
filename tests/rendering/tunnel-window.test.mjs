import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { readCourseImages } from '../../tools/authoring/read-course-images.ts';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { compileCourseImages } from '../../tools/authoring/compile-course-images.ts';
import { compileCourseDocument } from '../../src/course/compiler/compiled-course.js';
import { courseFileSha256 } from '../../tools/authoring/course-file-id.ts';
import { courseImageNames, readCourseDocument, readCourseDocumentBytes } from '../../src/course/course-document.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { routeCamera } from '../../src/view/route-camera.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { createLogicalFrame } from '../../src/view/display-scale.js';

// Three colors no picture of TSUKUBA shows: its sky, a tunnel's inside, and the background beyond its exit.
const SKY = 0x7fe0,
  INSIDE = 0x7c1f,
  EXIT = 0x03ff;
const content = await readDeliveredContent();
const definitions = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const materials = await loadSurfaceMaterials(content);
const root = new URL('../../content/', import.meta.url);
const read = readCourseDocumentBytes(
  new Uint8Array(await readFile(new URL('courses/tsukuba.course.json', root))),
  'tsukuba.course.json',
);
assert.ok(read.ok);

/**
 * A tunnel mouth's face, as wide and high as TSUKUBA's DUNLOP arch: a wall one texel thick left, right and above its
 * opening, which reaches the ground.
 */
const FACE = 'test-face',
  FACE_WIDTH = 1200,
  FACE_HEIGHT = 458;
const faceBytes = new TextEncoder().encode(
  JSON.stringify({
    format: 'superoutride.course-image',
    version: 10,
    name: FACE,
    width: FACE_WIDTH,
    height: FACE_HEIGHT,
    anchorX: FACE_WIDTH / 2 - 0.5,
    indices: Array.from({ length: FACE_WIDTH * FACE_HEIGHT }, (_, i) => {
      const [x, y] = [i % FACE_WIDTH, Math.floor(i / FACE_WIDTH)];
      return x === 0 || x === FACE_WIDTH - 1 || y === 0 ? 1 : 0;
    }),
    defaultPalette: 'wall',
    palettes: { wall: { colors: [0, ...Array(15).fill(0x4210)] } },
  }),
);

/** A station of the first Section, measured from its nearest joint as the format has it. */
const joints = read.value.sections[0].plan.reduce(
  (list, e) => [...list, { id: e.id, s: (list.at(-1)?.s ?? 0) + (list.at(-1)?.length ?? 0), length: e.length }],
  [],
);
const at = (s) => {
  const joint = joints.reduce((best, j) => (Math.abs(j.s - s) < Math.abs(best.s - s) ? j : best));
  return { joint: joint.id, offset: s - joint.s };
};

/**
 * TSUKUBA with a tunnel on its first Section, from `entrance` to `exit` metres along it, its windows the opening of
 * `FACE` (the face itself not placed); or without one. Its sky is one color.
 */
async function scene(tunnel) {
  const document = structuredClone(read.value);
  for (const { environments } of document.sections) for (const e of environments) e.background = { color: SKY };
  const section = document.sections[0];
  if (tunnel) {
    const window = { image: FACE, lateral: 0, groundOffset: 0 };
    section.environments.push(
      { at: at(tunnel.entrance), name: 'IN', background: { color: INSIDE }, window, transition: 0 },
      { at: at(tunnel.exit), name: 'OUT', background: { color: EXIT }, window, transition: 0 },
    );
  }
  const admitted = readCourseDocument(document);
  assert.ok(admitted.ok, JSON.stringify(admitted.diagnostics));
  const images = await readCourseImages(courseImageNames(admitted.value), async (name) =>
    name === `${FACE}.json` ? faceBytes : new Uint8Array(await readFile(new URL(`images/${name}`, root))),
  );
  const prepared = await compileCourseImages(admitted.value, images);
  const compiled = await compileCourseDocument(
    prepared.document,
    'tsukuba',
    await courseFileSha256(prepared.document),
    prepared.images,
    materials,
  );
  assert.ok(compiled.ok, JSON.stringify(compiled.diagnostics));
  const built = createCourseScene(compiled.value.sections[0], compiled.value.gates, definitions.vehicles);
  const start = built.runtime.route.occurrences[0].start;
  return {
    /** The frame from a camera `s` metres along the first Section, on the road's centre. */
    frame(s) {
      const camera = routeCamera(built.world, { s: start + s, l: 0, height: 2, aim: 0 }, CAMERA_DEFINITION);
      const target = createLogicalFrame();
      built.render(target, null, camera, [], [], []);
      return { pixels: target.pixels, width: target.width };
    },
  };
}
const count = (pixels, color) => pixels.reduce((n, p) => n + (p === color), 0);

const plain = await scene(null);

test('from outside, the inside shows through the entrance window alone, and the sky about it is the same', async () => {
  // The home straight: the entrance 100 m along it, the exit beyond the drawing depth from the camera.
  const tunnel = await scene({ entrance: 100, exit: 500 });
  const shown = tunnel.frame(40),
    without = plain.frame(40);
  assert.ok(count(shown.pixels, INSIDE) > 0, 'the inside shows through the window');
  assert.equal(count(shown.pixels, EXIT), 0, 'the exit lies beyond the drawing depth');
  // The window stands on the road 60 m ahead: the sky about it, as without it.
  assert.ok(count(shown.pixels, SKY) > 0);
  for (const i of [0, shown.width - 1]) assert.equal(shown.pixels[i], without.pixels[i], `pixel ${i}`);
});

test('from inside, the frame is the inside but for what the exit window shows', async () => {
  const long = await scene({ entrance: 10, exit: 500 });
  const deep = long.frame(60);
  // No sky: the inside where it was, the pictures and road as without the tunnel.
  assert.equal(count(deep.pixels, SKY), 0);
  const without = plain.frame(60);
  for (let i = 0; i < deep.pixels.length; i++)
    assert.equal(deep.pixels[i], without.pixels[i] === SKY ? INSIDE : without.pixels[i], `pixel ${i}`);
  const short = await scene({ entrance: 10, exit: 150 });
  const near = short.frame(60);
  assert.ok(count(near.pixels, EXIT) > 0, 'what lies beyond the exit shows through its window');
  assert.equal(count(near.pixels, SKY), 0);
});

test('from outside a short tunnel, the exit window shows through the entrance window', async () => {
  const tunnel = await scene({ entrance: 100, exit: 150 });
  const shown = tunnel.frame(40),
    without = plain.frame(40);
  assert.ok(count(shown.pixels, INSIDE) > 0, 'the inside shows through the entrance window');
  assert.ok(count(shown.pixels, EXIT) > 0, 'beyond the exit shows through both windows');
  assert.equal(shown.pixels[0], without.pixels[0]);
  assert.equal(shown.pixels[0], SKY);
  // Past the entrance the exit is the one window ahead: the frame's outside is the inside.
  const inside = tunnel.frame(110);
  assert.ok(count(inside.pixels, EXIT) > 0);
  assert.equal(count(inside.pixels, SKY), 0);
});

test('an environment with a window changes at once', () => {
  const document = structuredClone(read.value);
  document.sections[0].environments.push({
    at: at(100),
    name: 'IN',
    background: { color: INSIDE },
    window: { image: 'dunlop-arch', lateral: 0, groundOffset: 0 },
    transition: 10,
  });
  const admitted = readCourseDocument(document);
  assert.equal(admitted.ok, false);
  assert.equal(admitted.diagnostics[0].code, 'invalid_appearance');
});
