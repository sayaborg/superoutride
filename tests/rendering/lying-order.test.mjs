import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { readCourseImages } from '../../tools/authoring/read-course-images.ts';
import { courseFileSha256 } from '../../tools/authoring/course-file-id.ts';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { compileCourseDocument } from '../../src/course/compiler/compiled-course.js';
import { courseImageNames, readCourseDocument, readCourseDocumentBytes } from '../../src/course/course-document.js';
import { routePosition } from '../../src/course/course-route.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { routeCamera } from '../../src/view/route-camera.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { createSceneFrame } from '../../src/view/display-scale.js';
import { halveRgb555 } from '../../src/image/rgb555.js';

const content = new URL('../../content/originals/', import.meta.url);
const delivered = await readDeliveredContent();
const materials = await loadSurfaceMaterials(delivered);
const definitions = await loadVehicleDefinitions(delivered, await loadEngineSounds(delivered));
const document = readCourseDocumentBytes(
  new Uint8Array(await readFile(new URL('courses/pole-position-ii-fuji.course.json', content))),
  'pole-position-ii-fuji.course.json',
);
assert.ok(document.ok);
// POLE POSITION II's puddle, lying, with a second palette whose every opaque color is one green.
const PUDDLE = 'polepos2-150a',
  GREEN = 0x03e0;
const images = await readCourseImages(courseImageNames(document.value), async (name) => {
  const bytes = await readFile(new URL(`images/${name}`, content));
  if (name !== `${PUDDLE}.json`) return new Uint8Array(bytes);
  const image = JSON.parse(bytes.toString('utf8'));
  const colors = image.palettes[image.defaultPalette].colors;
  image.palettes.green = { colors: colors.map((color, index) => (index === 0 ? color : GREEN)) };
  return new Uint8Array(Buffer.from(JSON.stringify(image)));
});

/**
 * The course with the puddle placed twice, overlapping: a WATER one where it lies and a green SAND one 1.5 m farther
 * and 0.6 m across, placed after it or, `greenFirst`, before it; every other tread taken away.
 */
async function course(greenFirst) {
  const source = structuredClone(document.value);
  for (const s of source.sections) for (const e of s.sprites) for (const x of e.elements ?? [e]) delete x.tread;
  const section = source.sections.find((s) => s.sprites.some((e) => e.image === PUDDLE));
  const index = section.sprites.findIndex((e) => e.image === PUDDLE);
  const water = { ...section.sprites[index], tread: { material: 'WATER' } };
  const sand = {
    ...water,
    palette: 'green',
    at: { ...water.at, offset: water.at.offset + 1.5 },
    lateral: 0.6,
    tread: { material: 'SAND' },
  };
  section.sprites.splice(index, 1, ...(greenFirst ? [sand, water] : [water, sand]));
  const admitted = readCourseDocument(source);
  assert.ok(admitted.ok);
  const compiled = await compileCourseDocument(
    admitted.value,
    'lying-order',
    await courseFileSha256(admitted.value),
    images,
    materials,
  );
  assert.ok(compiled.ok);
  return { compiled: compiled.value, section: section.id };
}

// The green pixels of the frame from a camera 12 m before the puddles, or 12 m beyond them looking back.
function greens(scene, s, back) {
  const target = createSceneFrame(80);
  const camera = routeCamera(
    scene.world,
    { s: back ? s + 12 : s - 12, l: 0, height: 2, aim: 0, back },
    CAMERA_DEFINITION,
  );
  target.pixels.fill(0x1234);
  scene.render(target, null, camera, [], [], []);
  return target.pixels.reduce((n, pixel) => n + (pixel === GREEN || pixel === halveRgb555(GREEN) ? 1 : 0), 0);
}

test('of two pictures lying over each other, the one placed later is drawn on top from either way and is the one a tire treads', async () => {
  const [later, earlier] = await Promise.all([course(false), course(true)]);
  const occurrenceOf = ({ compiled, section }) => {
    const scene = createCourseScene(compiled.sections[0], compiled.gates, definitions.vehicles);
    // The Route read on until it holds the Section.
    const held = () => scene.runtime.route.occurrences.find((o) => o.section.id === section);
    for (let s = 0; !held(); s += 100) scene.runtime.refresh(s, s + 100);
    return { scene, occurrence: held() };
  };
  const placed = [occurrenceOf(later), occurrenceOf(earlier)];
  // Where both puddles lie, the tire treads the one placed later: the two orders tread differently there alone.
  const [laterGround, earlierGround] = placed.map(({ occurrence }) => occurrence.section.ground);
  let both = null;
  for (let s = 0; s < placed[0].occurrence.section.coordinates.domain.end && !both; s += 0.05)
    for (let l = -4; l <= 4 && !both; l += 0.05) {
      const a = laterGround.treadInChart(s, l, 0)?.material.id,
        b = earlierGround.treadInChart(s, l, 0)?.material.id;
      if (a !== b) both = { s, a, b };
    }
  assert.deepEqual({ a: both?.a, b: both?.b }, { a: 'SAND', b: 'WATER' });
  // Placed later, the green puddle shows more of itself, from ahead and from behind alike.
  const [[aheadOnTop, behindOnTop], [aheadUnder, behindUnder]] = placed.map(({ scene, occurrence }) => {
    const at = routePosition(occurrence, both.s, 0).s;
    scene.runtime.refresh(at - 20, at + 20);
    return [greens(scene, at, false), greens(scene, at, true)];
  });
  assert.ok(aheadUnder > 0 && behindUnder > 0);
  assert.ok(aheadOnTop > aheadUnder, `${aheadOnTop} > ${aheadUnder}`);
  assert.ok(behindOnTop > behindUnder, `${behindOnTop} > ${behindUnder}`);
});
