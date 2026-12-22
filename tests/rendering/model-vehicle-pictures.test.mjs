import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { readGlbModel } from '../../tools/graphics/glb-model.ts';
import { buildModelVehicleSolid } from '../../tools/graphics/model-vehicle-solid.ts';
import { readVehicleModelRecipe } from '../../tools/graphics/vehicle-model-recipe.ts';
import { savedRecipe, savedRecipes } from './vehicle-recipes.mjs';
import { readPictureParts } from '../../tools/authoring/vehicle-folders.ts';
import { drawModelSet, generateModelSpriteSet } from '../../tools/graphics/vehicle-model-sources.ts';
import { drawModelSpriteSet, modelTexelRoles } from '../../tools/graphics/vehicle-role-pictures.ts';
import { drawSize } from '../../tools/graphics/vehicle-pictures.ts';
import { paintTexelRoles } from '../../tools/graphics/vehicle-paint-pictures.ts';
import { openContentToRead } from '../../tools/node/node-content-store.ts';
import { readVehicleSpriteSetDocument } from '../../src/vehicle/vehicle-sprite-library.js';
import { CAMERA_DEFINITION } from '../../src/view/camera-definition.js';
import { cameraDistance } from '../../src/view/camera.js';

const VEHICLE = 'MCLAREN_M23_PP_SPEC',
  SET = 'mclaren-m23-pp-spec';
const recipeValue = await savedRecipe(VEHICLE);
const recipe = readVehicleModelRecipe(recipeValue);

/**
 * A small GLB made here: one mesh of `quads` (each four corners, counter-clockwise seen from the side it faces, with
 * an optional normal at every corner) under a node scaled by `scale` and moved `lift` up, textured by `pixels` (RGB rows, u across, v down)
 * over each quad whole; and a wheel node at the model's origin. With `surface` (rows of [roughness, occlusion], each
 * 0–1, as `pixels`), one more texture holds the occlusion in its red and the roughness in its green. `uvAccessor`
 * replaces fields of the texture coordinates' accessor.
 */
function glb({ quads, pixels = [[[255, 255, 255]]], lift = 0, scale = [1, 1, 1], surface = null, uvAccessor = {} }) {
  const height = pixels.length,
    width = pixels[0].length;
  const png = new PNG({ width, height });
  pixels.flat().forEach(([r, g, b], k) => png.data.set([r, g, b, 255], k * 4));
  const image = PNG.sync.write(png);
  const surfacePng = surface && new PNG({ width, height });
  surface
    ?.flat()
    .forEach(([rough, seen], k) =>
      surfacePng.data.set([Math.round(seen * 255), Math.round(rough * 255), 0, 255], k * 4),
    );
  const surfaceImage = surfacePng && PNG.sync.write(surfacePng);
  const withNormals = quads.every((q) => q.normals);
  const positions = new Float32Array(quads.flatMap((q) => q.corners.flat()));
  const uvs = new Float32Array(quads.flatMap(() => [0, 1, 1, 1, 1, 0, 0, 0]));
  const normals = withNormals ? new Float32Array(quads.flatMap((q) => q.normals.flat())) : null;
  const indices = new Uint16Array(quads.flatMap((_, k) => [0, 1, 2, 0, 2, 3].map((i) => k * 4 + i)));
  const pad = (n) => (n + 3) & ~3;
  const parts = [
    positions,
    uvs,
    indices,
    image,
    ...(normals ? [normals] : []),
    ...(surfaceImage ? [surfaceImage] : []),
  ].map((p) => new Uint8Array(p.buffer ?? p, p.byteOffset ?? 0, p.byteLength));
  const offsets = [];
  let length = 0;
  for (const part of parts) {
    offsets.push(length);
    length = pad(length + part.byteLength);
  }
  const bin = new Uint8Array(length);
  parts.forEach((part, i) => bin.set(part, offsets[i]));
  const count = quads.length * 4;
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [
      { name: 'root', children: [1, 2] },
      { name: 'body', mesh: 0, translation: [0, lift, 0], scale },
      { name: 'wheel_F', translation: [0, 0, 0] },
    ],
    meshes: [
      {
        primitives: [
          {
            attributes: { POSITION: 0, TEXCOORD_0: 1, ...(normals ? { NORMAL: 3 } : {}) },
            indices: 2,
            material: 0,
          },
        ],
      },
    ],
    materials: [
      {
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          ...(surfaceImage ? { metallicRoughnessTexture: { index: 1 } } : {}),
        },
        ...(surfaceImage ? { occlusionTexture: { index: 1 } } : {}),
      },
    ],
    textures: [{ source: 0 }, ...(surfaceImage ? [{ source: 1 }] : [])],
    images: [
      { bufferView: 3, mimeType: 'image/png' },
      ...(surfaceImage ? [{ bufferView: normals ? 5 : 4, mimeType: 'image/png' }] : []),
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3' },
      { bufferView: 1, componentType: 5126, count, type: 'VEC2', ...uvAccessor },
      { bufferView: 2, componentType: 5123, count: indices.length, type: 'SCALAR' },
      ...(normals ? [{ bufferView: 4, componentType: 5126, count, type: 'VEC3' }] : []),
    ],
    bufferViews: parts.map((part, i) => ({ buffer: 0, byteOffset: offsets[i], byteLength: part.byteLength })),
    buffers: [{ byteLength: bin.byteLength }],
  };
  let text = new TextEncoder().encode(JSON.stringify(json));
  const jsonPadded = new Uint8Array(pad(text.byteLength)).fill(0x20);
  jsonPadded.set(text);
  text = jsonPadded;
  const out = new Uint8Array(12 + 8 + text.byteLength + 8 + bin.byteLength);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, out.byteLength, true);
  view.setUint32(12, text.byteLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.set(text, 20);
  view.setUint32(20 + text.byteLength, bin.byteLength, true);
  view.setUint32(24 + text.byteLength, 0x004e4942, true);
  out.set(bin, 28 + text.byteLength);
  return out;
}

/** An axis-aligned quad of the model at `at` on `axis`, facing its `sign` side, spanning `a` and `b` on the others. */
function quad(axis, at, sign, [a0, a1], [b0, b1]) {
  const point = (a, b) => {
    const p = [0, 0, 0],
      [i, j] = [(axis + 1) % 3, (axis + 2) % 3];
    p[axis] = at;
    p[i] = a;
    p[j] = b;
    return p;
  };
  const corners = [point(a0, b0), point(a1, b0), point(a1, b1), point(a0, b1)];
  return { corners: sign > 0 ? corners : corners.reverse() };
}

const smallRecipe = { ...recipe, spacing: 0.02, model: { ...recipe.model, frontWheels: ['wheel_F'] } };
const fineRecipe = { ...smallRecipe, spacing: 0.006 };
/** The texel at size 0 showing vehicle point (x, y, z) from yaw 0, as a size's camera projects it. */
function texelAt(drawn, x, y, z) {
  const { focalLength, height } = CAMERA_DEFINITION,
    distance = cameraDistance(CAMERA_DEFINITION),
    depth = distance + z;
  const column = Math.floor(drawn.anchorX + (focalLength * x) / depth),
    row = Math.floor(drawn.anchorY - (focalLength * height) / distance + (focalLength * (height - y)) / depth);
  return row * drawn.width + column;
}

test('a GLB becomes a solid of its texture’s colors and its faces’ normals, the same each time', () => {
  // A quad 1 m by 0.5 m facing the model's forward, its texture's left half red and right half white.
  const model = () =>
    glb({
      quads: [quad(2, 1, 1, [-0.5, 0.5], [0, 0.5]).corners].map((c) => ({ corners: [c[0], c[1], c[2], c[3]] })),
      pixels: [
        [
          [230, 20, 20],
          [255, 255, 255],
        ],
      ],
      lift: 0.25,
    });
  const solid = buildModelVehicleSolid(readGlbModel(model(), PNG), smallRecipe, 1.5);
  // 0.5 m² at 0.02 m: about 1,250 samples.
  assert.ok(Math.abs(solid.count - 1250) <= 1, `${solid.count} samples`);
  for (let n = 0; n < solid.count; n++) {
    const [x, y, z] = [solid.positions[n * 3], solid.positions[n * 3 + 1], solid.positions[n * 3 + 2]];
    // The model's left (+x) is the vehicle's left, so its right (-x): the texture's red left half lies at x > 0.
    const red = solid.colors[n * 3 + 1] < 100;
    assert.equal(red, x > 0, `sample ${n} at x ${x}`);
    // The face looks forward.
    assert.ok(Math.abs(solid.normals[n * 3]) < 1e-9 && Math.abs(solid.normals[n * 3 + 1]) < 1e-9);
    assert.equal(solid.normals[n * 3 + 2], 1);
    // Its front wheel's origin, at model z 0, lies 1.5 m ahead of the base point; its lowest sample on the road.
    assert.ok(Math.abs(z - 2.5) < 1e-6);
    assert.ok(y >= 0 && y <= 0.5 + 1e-6);
  }
  const again = buildModelVehicleSolid(readGlbModel(model(), PNG), smallRecipe, 1.5);
  for (const key of ['positions', 'normals', 'colors', 'footprint']) assert.deepEqual(again[key], solid[key], key);
});

test('a GLB with vertex normals gives its samples those normals interpolated, not its faces’', () => {
  // A flat quad 1 m across whose normals lean 45° outward at its two sides, so that they turn with the way across.
  const { corners } = quad(2, 0, 1, [-0.5, 0.5], [0, 0.5]);
  const normals = corners.map(([x]) => [Math.sign(x) * Math.SQRT1_2, 0, Math.SQRT1_2]);
  const solid = buildModelVehicleSolid(readGlbModel(glb({ quads: [{ corners, normals }] }), PNG), smallRecipe, 0);
  assert.ok(solid.count > 0);
  for (let n = 0; n < solid.count; n++) {
    const x = solid.positions[n * 3];
    const length = Math.hypot(2 * x, 1);
    [(2 * x) / length, 0, 1 / length].forEach((value, i) =>
      assert.ok(
        Math.abs(solid.normals[n * 3 + i] - value) < 1e-5,
        `sample ${n} at x ${x}: ${solid.normals[n * 3 + i]}`,
      ),
    );
  }
});

test('a mirrored part faces as it is drawn, with vertex normals or without', () => {
  const { corners } = quad(2, 0, 1, [-0.5, 0.5], [0, 0.5]);
  const forward = [0, 0, 1];
  for (const scale of [
    [-1, 1, 1],
    [-1, -1, -1],
  ])
    for (const normals of [undefined, [forward, forward, forward, forward]]) {
      const model = readGlbModel(glb({ quads: [{ corners, normals }], scale }), PNG);
      const { normals: faces } = buildModelVehicleSolid(model, smallRecipe, 0);
      for (let k = 0; k < faces.length; k += 3)
        assert.deepEqual(
          [...faces.subarray(k, k + 3)].map((v) => v + 0),
          [0, 0, scale[2]],
        );
    }
});

test('the floor of a hollow is darker than the face around it that looks the same way', () => {
  // A white plate facing the camera behind the vehicle, 0.6 m high, with a pocket 0.3 m square and 0.4 m deep.
  const back = -1,
    floor = -0.6;
  const quads = [
    quad(2, back, -1, [-0.5, 0.5], [0, 0.15]),
    quad(2, back, -1, [-0.5, 0.5], [0.45, 0.6]),
    quad(2, back, -1, [-0.5, -0.15], [0.15, 0.45]),
    quad(2, back, -1, [0.15, 0.5], [0.15, 0.45]),
    quad(2, floor, -1, [-0.15, 0.15], [0.15, 0.45]),
    quad(0, -0.15, 1, [0.15, 0.45], [back, floor]),
    quad(0, 0.15, -1, [0.15, 0.45], [back, floor]),
    quad(1, 0.15, 1, [back, floor], [-0.15, 0.15]),
    quad(1, 0.45, -1, [back, floor], [-0.15, 0.15]),
  ];
  const solid = buildModelVehicleSolid(readGlbModel(glb({ quads }), PNG), fineRecipe, 0);
  const drawn = drawSize(solid, modelTexelRoles(solid, fineRecipe), CAMERA_DEFINITION, 0, 0);
  const pocket = drawn.brightness[texelAt(drawn, 0, 0.3, floor)],
    plate = drawn.brightness[texelAt(drawn, -0.35, 0.3, back)];
  assert.ok(pocket > 0 && plate > 0, `${pocket} ${plate}`);
  assert.ok(pocket < plate * 0.8, `the pocket ${pocket} against the plate ${plate}`);
});

test('the light stays with the picture: a face turned to the camera is as bright from any side', () => {
  // A white plate facing the vehicle's rear, seen from behind, and one facing its right, seen with the vehicle turned
  // a quarter: both face the camera from the same place.
  const rear = quad(2, -0.5, -1, [-0.4, 0.4], [0, 0.6]);
  const right = quad(0, -0.5, -1, [0, 0.6], [-0.4, 0.4]);
  const brightness = (q, yaw) => {
    const solid = buildModelVehicleSolid(readGlbModel(glb({ quads: [q] }), PNG), smallRecipe, 0);
    const drawn = drawSize(solid, modelTexelRoles(solid, smallRecipe), CAMERA_DEFINITION, yaw, 0);
    return drawn.brightness[texelAt(drawn, 0, 0.3, -0.5)];
  };
  const fromBehind = brightness(rear, 0),
    fromTheSide = brightness(right, Math.PI / 2);
  assert.ok(fromBehind > 0);
  assert.ok(Math.abs(fromBehind - fromTheSide) < 1e-3, `${fromBehind} ${fromTheSide}`);
});

/** The slot of the texel at `level` of the set's picture 0 (yaw 0) showing vehicle point (x, y, z). */
function slotAt(set, level, x, y, z) {
  const frame = set.pictures[0].sizes[level];
  const { focalLength, height } = CAMERA_DEFINITION,
    distance = cameraDistance(CAMERA_DEFINITION) * 2 ** level;
  const column = Math.floor(frame.anchorX + 0.5 + (focalLength * x) / (distance + z)),
    row = Math.floor(
      frame.anchorY + 0.5 - (focalLength * height) / distance + (focalLength * (height - y)) / (distance + z),
    );
  return parseInt(frame.rows[row]?.[column] ?? '0', 16);
}

test('a surface just behind a nearer one gets a step line on the nearest sizes alone, and the outline none', () => {
  // A white plate seen from behind, its right half (the model's left) covered by a nearer plate `gap` in front.
  const steps = (gap) => {
    const near = -1,
      far = near + gap;
    const quads = [quad(2, near, -1, [-0.5, 0], [0, 0.6]), quad(2, far, -1, [-0.5, 0.5], [0, 0.6])];
    const recipe = { ...fineRecipe, yawVariants: 1 };
    const solid = buildModelVehicleSolid(readGlbModel(glb({ quads }), PNG), recipe, 0);
    return { set: drawModelSpriteSet(solid, recipe, CAMERA_DEFINITION), far };
  };
  const body = 1,
    shade = recipe.colors.indexOf(recipe.shade) + 1;
  const deep = steps(0.2),
    shallow = steps(0.05);
  // Beside the nearer plate's edge (vehicle x 0), on the farther plate: a line 20 cm behind, none 5 cm behind.
  assert.equal(slotAt(deep.set, 0, -0.011, 0.3, deep.far), shade);
  assert.equal(slotAt(shallow.set, 0, -0.011, 0.3, shallow.far), body);
  // The nearer plate's own edge and the outline get none.
  assert.equal(slotAt(deep.set, 0, 0.011, 0.3, -1), body);
  assert.equal(slotAt(deep.set, 0, -0.49, 0.3, deep.far), body);
  // Size 2 gets no line.
  assert.equal(slotAt(deep.set, 2, -0.05, 0.3, deep.far), body);
});

test('a GLB whose vertex attributes are not 32-bit floats is refused by name, not read as something else', () => {
  const quads = [quad(2, 0.5, 1, [-0.5, 0.5], [0, 1])];
  assert.equal(readGlbModel(glb({ quads }), PNG).primitives.length, 1);
  for (const uvAccessor of [{ componentType: 5121, normalized: true }, { componentType: 5123 }, { normalized: true }])
    assert.throws(() => readGlbModel(glb({ quads, uvAccessor }), PNG), {
      name: 'TypeError',
      message: 'Expected texture coordinates as 32-bit floats',
    });
  assert.throws(() => readGlbModel(glb({ quads, uvAccessor: { type: 'VEC3' } }), PNG), {
    message: 'Expected texture coordinates as VEC2',
  });
});

test('a model recipe admits only what the baker can draw: a main light with a half-way direction, whole hollow cells', async () => {
  const refused = (value, path) =>
    assert.throws(
      () => readVehicleModelRecipe(value),
      (error) => error.path === path,
    );
  for (const vehicle of [VEHICLE, PAINTED, 'TESTAROSSA']) {
    const value = await savedRecipe(vehicle);
    for (const main of [
      [0, 0, -1],
      [0, 0, -0.5],
    ])
      refused({ ...value, light: { ...value.light, main } }, '/light/main');
    readVehicleModelRecipe({ ...value, light: { ...value.light, main: [0.01, 0, -1] } });
  }
  for (const cells of [1, 2, 3, 6])
    readVehicleModelRecipe({ ...recipeValue, hollows: { ...recipeValue.hollows, cells } });
  for (const cells of [4, 5, 7, 12])
    refused({ ...recipeValue, hollows: { ...recipeValue.hollows, cells } }, '/hollows/cells');
});

test('a model recipe traces its model to where it is kept: a branch, a fixed commit and a path, or it is refused', () => {
  const { source, ...untraced } = recipeValue.model;
  assert.equal(readVehicleModelRecipe(recipeValue).model.source.commit, source.commit);
  assert.throws(
    () => readVehicleModelRecipe({ ...recipeValue, model: untraced }),
    (error) => error.path === '/model/source',
  );
  for (const [field, value] of [
    ['branch', 'main'],
    ['commit', 'codex/m23-glb-source'],
    ['commit', source.commit.slice(0, 12)],
    ['path', 'mclaren-m23-pp-spec.glb'],
  ])
    assert.throws(
      () =>
        readVehicleModelRecipe({
          ...recipeValue,
          model: { ...recipeValue.model, source: { ...source, [field]: value } },
        }),
      (error) => error.path === `/model/source/${field}`,
    );
});

test('the model recipe refuses a model whose SHA-256 is not its own', async () => {
  await assert.rejects(
    generateModelSpriteSet(
      await readPictureParts(openContentToRead('a test').store, VEHICLE),
      async () => glb({ quads: [quad(2, 0, 1, [0, 1], [0, 1])] }),
      PNG,
    ),
    (error) => error instanceof RangeError && /SHA-256/.test(error.message),
  );
});

test('the M23 ARCADE SPEC’s saved set: 64 directions and six sizes in five colors, each channel off or on', async () => {
  const value = JSON.parse(await readFile(new URL(`../../content/sprites/${SET}.json`, import.meta.url), 'utf8'));
  const { set } = readVehicleSpriteSetDocument(value, SET);
  assert.equal(set.yawVariants, 64);
  assert.equal(set.bankVariants, 1);
  const table = {
    'white-blue': [0x7fff, 0x001f, 0x7fe0, 0x03ff, 0],
    'white-red': [0x7fff, 0x7c00, 0x001f, 0x03ff, 0],
    'white-green': [0x7fff, 0x03e0, 0x7c00, 0x03ff, 0],
    'white-yellow': [0x7fff, 0x7fe0, 0x03e0, 0x03ff, 0],
  };
  assert.deepEqual(Object.keys(value.palettes).sort(), Object.keys(table).sort());
  for (const [name, colors] of Object.entries(value.palettes)) {
    assert.deepEqual(colors.slice(0, 5), table[name]);
    // Every channel of every slot is 0 or 31.
    for (const color of colors) for (const shift of [0, 5, 10]) assert.ok([0, 31].includes((color >> shift) & 31));
  }
  assert.deepEqual(value.brakeLamp, { off: 0, on: 0 });
  const used = new Set(),
    helmet = new Set();
  for (const picture of value.pictures) {
    assert.equal(picture.sizes.length, 6);
    picture.sizes.forEach((size, level) => {
      assert.ok(
        size.shadow.rows.some((row) => /[^0]/.test(row)),
        `a shadow at size ${level}`,
      );
      for (const row of size.rows)
        for (const digit of row) {
          used.add(digit);
          if (digit === '3') helmet.add(level);
        }
    });
  }
  // The pictures use the five slots of the table, and transparency.
  assert.deepEqual([...used].sort(), ['0', '1', '2', '3', '4', '5']);
  for (const level of [0, 1, 2, 3, 4]) assert.ok(helmet.has(level), `a helmet at size ${level}`);
});

const PAINTED = 'NSR500_1984';
const paintedValue = await savedRecipe(PAINTED);

test('a model colored by paints stands on its front hub, spins its wheels and draws every bank', () => {
  // A plate facing the model's rear in four stripes, the two paints, the lamp's magenta and a grey; and a spoke: a thin
  // plate across a wheel's rim.
  const wheel = { center: [0, 0.3, 0.2], radius: 0.3, rim: 0.2, width: 0.1 };
  const spoke = quad(0, 0, 1, [0.2, 0.35], [0.15, 0.25]);
  const model = (withSpoke) =>
    glb({
      quads: [quad(2, -0.5, -1, [-0.3, 0.3], [0, 0.6]), ...(withSpoke ? [spoke] : [])],
      pixels: [
        [
          [215, 5, 17],
          [255, 0, 255],
          [32, 46, 131],
          [120, 120, 120],
        ],
      ],
    });
  const value = {
    ...paintedValue,
    yawVariants: 4,
    spacing: 0.02,
    model: { ...paintedValue.model, frontHub: [0, 0.3, 1] },
    ramps: { ...paintedValue.ramps, measuredYaws: 4 },
    wheels: [wheel],
  };
  const painted = readVehicleModelRecipe(value);
  const plain = readVehicleModelRecipe({ ...value, wheels: [] });
  const solid = buildModelVehicleSolid(readGlbModel(model(false), PNG), painted, 1.5);
  // The hub, 1 m ahead of the plate, stands 1.5 m ahead of the base point: not the node at the model's origin.
  for (let n = 0; n < solid.count; n++) assert.ok(Math.abs(solid.positions[n * 3 + 2]) < 1e-6);
  // Nothing inside a rim: the solid is the one a recipe without wheels makes.
  const same = buildModelVehicleSolid(readGlbModel(model(false), PNG), plain, 1.5);
  for (const key of ['positions', 'normals', 'colors']) assert.deepEqual(solid[key], same[key], key);
  // The spoke, inside the rim, is spun into rings all round the axle, of its own color.
  const spun = buildModelVehicleSolid(readGlbModel(model(true), PNG), painted, 1.5);
  const quarters = new Set();
  for (let n = solid.count; n < spun.count; n++) {
    const dy = spun.positions[n * 3 + 1] - 0.3,
      dz = spun.positions[n * 3 + 2] - (0.2 + 0.5);
    quarters.add(`${dy > 0}${dz > 0}`);
  }
  assert.equal(quarters.size, 4);
  // Banked to the right, it leans right (its centre, 0.3 m up, 0.15 m right) and its lowest sample stays on the road.
  const banked = buildModelVehicleSolid(readGlbModel(model(false), PNG), painted, 1.5, Math.PI / 6);
  let lowest = Infinity,
    across = 0;
  for (let n = 0; n < banked.count; n++) {
    lowest = Math.min(lowest, banked.positions[n * 3 + 1]);
    across += banked.positions[n * 3] / banked.count;
  }
  assert.equal(lowest, 0);
  assert.ok(Math.abs(across - 0.15) < 0.01, `its centre at x ${across}`);
  const draw = () => drawModelSet(painted, model(false), 1.5, PNG, 'test');
  const { document, bytes } = draw();
  assert.equal(document.bankVariants, paintedValue.banks.count);
  assert.equal(document.bankDegrees, paintedValue.banks.degrees);
  for (const row of document.assets) assert.equal(row.length, paintedValue.banks.count);
  // Seen from behind upright: the first paint's ramp and the lamp.
  const upright = document.pictures[document.assets[0][(paintedValue.banks.count - 1) / 2]].sizes[0];
  const digits = new Set(upright.rows.join(''));
  assert.ok(digits.has('f'), 'a lamp texel');
  assert.ok(
    ['1', '2', '3'].some((d) => digits.has(d)),
    'a first ramp texel',
  );
  assert.deepEqual(draw().bytes, bytes);
});

test('a grey paint keeps its color in every livery', () => {
  const grey = structuredClone(paintedValue);
  const before = grey.paints.colors[0];
  grey.paints.colors[0] = [128, 128, 128];
  for (const livery of Object.values(grey.liveries)) livery[0] = [128, 128, 128];
  readVehicleModelRecipe(grey);
  const [name] = Object.keys(grey.liveries);
  grey.liveries[name][0] = before;
  assert.throws(() => readVehicleModelRecipe(grey), { path: `/liveries/${name}/0` });
});

test('a glossy finish mirrors and glares by roughness, darkens by occlusion and tells glass by color and roughness', () => {
  // A plate facing the model's rear in five columns: paint smooth and open, paint rough, paint smooth and shut, glass's
  // color smooth, and the same color rough.
  const columns = [
    [[231, 10, 14], 0.1, 1],
    [[231, 10, 14], 1, 1],
    [[231, 10, 14], 0.1, 0],
    [[14, 14, 16], 0.1, 1],
    [[14, 14, 16], 0.9, 1],
  ];
  const model = glb({
    quads: [quad(2, -0.5, -1, [-0.5, 0.5], [0, 0.5])],
    pixels: [columns.map(([color]) => color)],
    surface: [columns.map(([, rough, seen]) => [rough, seen])],
  });
  const { gloss: _gloss, banks: _banks, ...plain } = paintedValue;
  const recipe = readVehicleModelRecipe({
    ...plain,
    spacing: 0.01,
    model: { ...paintedValue.model, frontHub: [0, 0.3, 0] },
    paints: { colors: [[231, 10, 14]], within: 8, lamp: [255, 0, 255] },
    ramps: { paints: [7], glass: 3, grey: 4, measuredYaws: 16 },
    glass: { color: [14, 14, 16], within: 4, rough: 0.5 },
    light: {
      main: [-0.25, 0.85, 0.46],
      fill: [0.6, 0.2, 0.5],
      ambient: 0.08,
      sky: 0.14,
      mainWeight: 0.92,
      fillWeight: 0.06,
      greyGain: 1.5,
    },
    reflection: Object.fromEntries(
      ['paint', 'glass'].map((name) => [
        name,
        {
          f0: name === 'glass' ? 0.8 : 0.1,
          horizon: [205, 218, 238],
          zenith: [120, 160, 230],
          haze: [70, 66, 68],
          ground: [20, 18, 20],
          fall: 0.1,
          power: 0.6,
        },
      ]),
    ),
    glare: [{ power: 30, strength: 2, glass: 1 }],
    wheels: [],
    liveries: { red: [[231, 10, 14]] },
  });
  const solid = buildModelVehicleSolid(readGlbModel(model, PNG, true), recipe, 0);
  const drawn = drawSize(solid, paintTexelRoles(solid, recipe, 3), CAMERA_DEFINITION, 0, 0);
  // Column k lies across the model's x from −0.5 + 0.2 k; the model's +x is the vehicle's left.
  const at = (k) => texelAt(drawn, 0.5 - 0.2 * (k + 0.5), 0.25, -0.5);
  const color = (k) => [0, 1, 2].map((c) => drawn.color[at(k) * 3 + c]);
  const [smooth, rough, shut] = [0, 1, 2].map(color);
  // A rough paint neither mirrors nor glares: its color is its base color lit, red's own hue.
  assert.ok(Math.abs(rough[1] / rough[0] - 10 / 231) < 1e-3, `rough ${rough}`);
  assert.ok(Math.abs(rough[2] / rough[0] - 14 / 231) < 1e-3, `rough ${rough}`);
  // A smooth one mirrors the sky: its green and blue rise above its hue's.
  assert.ok(smooth[1] > rough[1] + 0.01 && smooth[2] > rough[2] + 0.01, `smooth ${smooth}, rough ${rough}`);
  // What sees none of its surroundings is black.
  assert.ok(Math.max(...shut) < 0.01, `shut ${shut}`);
  // Paint is group 1, the smooth glass color glass (2) and the rough one grey (3).
  assert.deepEqual(
    [0, 1, 2, 3, 4].map((k) => drawn.indices[at(k)]),
    [1, 1, 1, 2, 3],
  );
});

// Every set colored by paints, from its recipe: no list of sets beside the recipes.
test('every set colored by paints is its recipe’s: its directions and banks, a palette a livery, each paint its own steps', async () => {
  const rgb555 = ([r, g, b]) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
  let sets = 0;
  for (const { set: name, value } of await savedRecipes()) {
    if (!Object.hasOwn(value, 'paints')) continue;
    const painted = readVehicleModelRecipe(value);
    const saved = JSON.parse(await readFile(new URL(`../../content/sprites/${name}.json`, import.meta.url), 'utf8'));
    const { set } = readVehicleSpriteSetDocument(saved, name);
    assert.equal(set.yawVariants, painted.yawVariants, name);
    assert.equal(set.bankVariants, painted.banks?.count ?? 1, name);
    if (painted.banks) assert.equal(set.bankDegrees, painted.banks.degrees, name);
    const liveries = Object.entries(painted.liveries);
    assert.deepEqual(
      Object.keys(saved.palettes),
      liveries.map(([livery]) => livery),
      name,
    );
    // Each paint's steps are each livery's own, the same where its color is; the glass, the greys and the lamp are all
    // the liveries'.
    const paintSlots = painted.ramps.paints.reduce((sum, n) => sum + n, 0);
    painted.ramps.paints.forEach((count, paint) => {
      const from = painted.ramps.paints.slice(0, paint).reduce((sum, n) => sum + n, 0);
      for (const [a, colorsA] of liveries)
        for (const [b, colorsB] of liveries)
          assert.equal(
            saved.palettes[a].slice(from, from + count).join() === saved.palettes[b].slice(from, from + count).join(),
            colorsA[paint].join() === colorsB[paint].join(),
            `${name}: paint ${paint} in ${a} and ${b}`,
          );
    });
    for (const [livery] of liveries)
      assert.deepEqual(
        saved.palettes[livery].slice(paintSlots),
        saved.palettes[liveries[0][0]].slice(paintSlots),
        name,
      );
    // No color is the model's lamp key.
    const key = rgb555(painted.paints.lamp);
    for (const color of [...Object.values(saved.palettes).flat(), saved.brakeLamp.off, saved.brakeLamp.on])
      assert.notEqual(color, key, name);
    // Six sizes, each with its shadow; at size 0 every slot shows, and so does the lamp.
    const used = new Set();
    for (const picture of saved.pictures) {
      assert.equal(picture.sizes.length, 6, name);
      picture.sizes.forEach((size, level) =>
        assert.ok(
          size.shadow.rows.some((row) => /[^0]/.test(row)),
          `${name}: a shadow at size ${level}`,
        ),
      );
      for (const row of picture.sizes[0].rows) for (const digit of row) used.add(digit);
    }
    assert.deepEqual([...used].sort(), [...'0123456789abcdef'], name);
    sets++;
  }
  assert.ok(sets > 0);
});
