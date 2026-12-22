import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { readCourseImages } from '../../tools/authoring/read-course-images.ts';
import { loadSurfaceMaterials } from '../../src/content/surface-material-catalog.js';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { compileCourseImages } from '../../tools/authoring/compile-course-images.ts';
import { compileCourseDocument } from '../../src/course/compiler/compiled-course.js';
import { courseFileSha256 } from '../../tools/authoring/course-file-id.ts';
import { courseImageNames, readCourseDocument, readCourseDocumentBytes } from '../../src/course/course-document.js';
import { createPlanCoordinateSample } from '../../src/course/geometry/plan-coordinate.js';
import { createCourseScene } from '../../src/view/course-scene.js';
import { createCameraRig, updateCamera } from '../../src/view/camera.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { createLogicalFrame } from '../../src/view/display-scale.js';
import { pseudoProject } from '../../src/view/projection.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { createVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { IndexedPattern } from '../../src/image/indexed-image.js';

const content = new URL('../../content/originals/', import.meta.url);
const delivered = await readDeliveredContent();
const materials = await loadSurfaceMaterials(delivered);
const definitions = await loadVehicleDefinitions(delivered, await loadEngineSounds(delivered));
const read = await readCourseDocumentBytes(
  new Uint8Array(await readFile(new URL('courses/super-hang-on-africa.course.json', content))),
  'super-hang-on-africa.course.json',
);
assert.ok(read.ok);

// A picture that all lies: a copy of a board anchored at its top edge.
const LYING = 'shangon-045-lying';
const lyingImage = { ...JSON.parse(await readFile(new URL('images/shangon-045.json', content), 'utf8')) };
lyingImage.name = LYING;
lyingImage.anchorY = -0.5;
const board = (s, at) => ({
  kind: 'sprite',
  image: LYING,
  palette: 'p104',
  at,
  lateral: 0,
  groundOffset: 0,
  body: null,
});
// The images are admitted with the copy standing once at the course's far end, so every frame names it.
const base = structuredClone(read.value);
const last = base.sections.at(-1);
last.sprites = [...last.sprites, board(0, { joint: 'end', offset: -1 })];
const images = await readCourseImages(courseImageNames(base), async (name) =>
  name === `${LYING}.json`
    ? new TextEncoder().encode(JSON.stringify(lyingImage))
    : new Uint8Array(await readFile(new URL(`images/${name}`, content))),
);
const prepared = await compileCourseImages(base, images);

/** Section 0's station `s` from its nearest joint: `s0`, then `c1` from its start. */
const c1 = base.sections[0].plan[0].length;
const at = (s) => (s <= c1 / 2 ? { joint: 's0', offset: s } : { joint: 'c1', offset: Number((s - c1).toFixed(6)) });
/**
 * Section 0's profile through `knots` ([station, height]), on its own last tangent over its last 50 m, so that it meets
 * the next Section as it does.
 */
const [beforeEnd, atEnd] = base.sections[0].profile.slice(-2);
const endGrade = (atEnd.y - beforeEnd.y) / (atEnd.at.offset - beforeEnd.at.offset);
const profile = (knots) => [
  ...knots.map(([s, y]) => ({ at: at(s), y, curveLength: 0 })),
  { at: { joint: 'end', offset: -50 }, y: atEnd.y - 50 * endGrade, curveLength: 0 },
  { at: { joint: 'end', offset: 0 }, y: atEnd.y, curveLength: 0 },
];

// A vehicle's picture with nothing in it but the shadow drawn with it, half of it above its base point and half below.
const plain = (index) => ({
  width: 32,
  height: 60,
  anchorX: 15.5,
  anchorY: 29.5,
  pattern: new IndexedPattern(32, 60, new Uint8Array(32 * 60).fill(index)),
});
const SHADOW_ALONE = { name: 'vehicle', levels: [{ ...plain(0), paletteRgb555: [0], shadow: plain(1) }] };

/**
 * The frame seen from Section 0's station 60 m with no player, its profile through `knots` (as it is where null) and
 * the lying picture at station `s` (none where null), with the screen row of the road's middle at a station; and that
 * frame again with a vehicle's shadow alone beneath the road's middle at a station.
 */
async function frame(knots, s) {
  const document = structuredClone(prepared.document);
  const section = document.sections[0];
  if (knots) section.profile = profile(knots);
  if (s !== null) section.sprites = [...section.sprites, board(s, at(s))];
  const admitted = readCourseDocument(document);
  assert.ok(admitted.ok, JSON.stringify(admitted.diagnostics));
  const compiled = await compileCourseDocument(
    admitted.value,
    'beyond-crest',
    await courseFileSha256(admitted.value),
    prepared.images,
    materials,
  );
  assert.ok(compiled.ok, JSON.stringify(compiled.diagnostics));
  const entry = definitions.vehicles.find((v) => v.compiledVehicle.id === 'TESTAROSSA');
  const scene = createCourseScene(compiled.value.sections[0], compiled.value.gates, definitions.vehicles);
  const model = createVehicleModel(createRunVehicle(entry, definitions.driving), SIM_DT);
  const vehicle = createVehicle(model, scene.world, { s: 60, l: 0, initialSpeed: 0 });
  const camera = updateCamera(createCameraRig(), scene.world, vehicle, CAMERA_DEFINITION, 'FACING');
  const target = createLogicalFrame();
  scene.render(target, null, camera, [], [], []);
  const sample = createPlanCoordinateSample();
  const row = (station) => {
    const point = scene.world.coordinates.toWorld(station, 0, sample);
    const y = scene.world.height.sample(station);
    return pseudoProject({ x: point.x, y, z: point.z, s: station }, camera).y;
  };
  const shadowed = (station) => {
    const { x, z } = scene.world.coordinates.toWorld(station, 0, sample);
    const place = { s: station, l: 0, raise: 0 };
    const vehicle = { name: 'vehicle', sRender: station, x, y: scene.world.height.sample(station), z };
    const drawn = createLogicalFrame();
    scene.render(drawn, null, camera, [{ ...vehicle, asset: SHADOW_ALONE, shadow: place }], [], []);
    return drawn;
  };
  return { target, row, shadowed };
}

/** The screen rows where `a` and `b` differ, from the top. */
const differingRows = (a, b) =>
  Array.from({ length: a.height }, (_, y) => y).filter((y) =>
    a.pixels.subarray(y * a.width, (y + 1) * a.width).some((pixel, x) => pixel !== b.pixels[y * a.width + x]),
  );

/** The lowest row the lying picture at `s` changes over the profile through `knots`, and that frame's rows. */
async function shown(knots, s) {
  const [without, withPicture] = [await frame(knots, null), await frame(knots, s)];
  return { lowest: differingRows(without.target, withPicture.target).at(-1) ?? -1, row: withPicture.row };
}

const CREST = [
  [0, 0],
  [75, 0],
  [95, 3],
  [300, -17.5],
  [400, -17.5],
];
const valley = (flatEnd) => [
  [0, 0],
  [75, 0],
  [95, 3],
  [flatEnd, 3],
  [235, 28],
  [400, 28],
];
const BUMP = [
  [0, 0],
  [110, 0],
  [120, 0.6],
  [130, 0],
];

/**
 * How far the lying picture lies on the road in front of its base point: its 153 rows where the picture camera, 6 m
 * behind and 2 m above at 240 px, saw them, the nearest 240·2 / (80 + 153) m from that camera.
 */
const LENGTH = 6 - (240 * 2) / (80 + 153);

test('on level ground a picture lies on the road in front of its base point, as far as its rows reach', async () => {
  const { lowest, row } = await shown(null, 80);
  assert.ok(lowest > Math.floor(row(80)) + 2, `${lowest} against the anchor's row ${row(80)}`);
  assert.ok(lowest <= Math.ceil(row(80 - LENGTH)), `${lowest} against its nearest point's row ${row(80 - LENGTH)}`);
});

test('a picture lying wholly beyond a crest is hidden; one lying across it shows on the nearer slope alone', async () => {
  for (const s of [95 + LENGTH + 0.5, 140]) {
    const { lowest } = await shown(CREST, s);
    assert.equal(lowest, -1, `the picture at ${s} m shows at row ${lowest}`);
  }
  const { lowest, row } = await shown(CREST, 97);
  assert.ok(lowest >= 0 && lowest <= Math.ceil(row(97 - LENGTH)), `${lowest} against ${row(97 - LENGTH)}`);
});

test("beyond a valley a picture's rows lie as far as the far ground is seen, none over the nearer slope", async () => {
  for (const flatEnd of [110, 100]) {
    const { row: rowOf } = await frame(valley(flatEnd), null);
    const crestRow = rowOf(95);
    let s = 96;
    while (s < 300 && rowOf(s) > crestRow - 3) s += 0.25;
    assert.ok(s < 300, 'the far ground is seen over the crest');
    const { lowest, row } = await shown(valley(flatEnd), s);
    assert.ok(lowest > Math.floor(row(s)), `level to ${flatEnd} m, at ${s} m: ${lowest} against ${row(s)}`);
    assert.ok(lowest < crestRow, `level to ${flatEnd} m, at ${s} m: ${lowest} against the crest's ${crestRow}`);
  }
});

test("beyond a low bump a picture lies over the bump's nearer side where its rows reach", async () => {
  const { lowest, row } = await shown(BUMP, 122);
  assert.ok(lowest >= 0 && lowest <= Math.ceil(row(122 - LENGTH)), `${lowest} against ${row(122 - LENGTH)}`);
});

test("a vehicle's shadow lies on the ground about it alone: none on the far ground seen just over its crest", async () => {
  const { target, row, shadowed } = await frame(valley(110), null);
  const rows = differingRows(target, shadowed(94));
  assert.ok(rows.length > 0, 'the shadow is seen');
  assert.ok(rows[0] >= Math.floor(row(95)), `row ${rows[0]} against the crest's ${row(95)}`);
});
