import assert from 'node:assert/strict';
import test from 'node:test';
import { admitCourseImageSources } from '../../src/course/compiler/course-image-source.ts';
import { readCourseImage } from '../../src/image/sprite.ts';
import { PictureArea } from '../../src/image/picture-area.ts';
import { readVehicleSpriteSet } from '../../src/vehicle/vehicle-sprite-library.ts';
import { selectVehicleSprite, createVehiclePaletteVariant } from '../../src/vehicle/vehicle-sprite-set.ts';

const board = (name, width, height) => ({
  format: 'superoutride.course-image',
  version: 10,
  name,
  width,
  height,
  anchorX: 0,
  defaultPalette: 'day',
  palettes: { day: { colors: Array(16).fill(0) } },
  indices: Array(width * height).fill(1),
});
const refused = (code, path) => (error) => error.code === code && error.path === path;

const frame = (width = 1, height = 1, rows = ['1']) => ({ width, height, anchorX: 0, anchorY: 0, rows });
const set = (size, bankDegrees = 30) => ({
  yawVariants: 1,
  bankVariants: 3,
  bankDegrees,
  palettes: { red: Array(14).fill(0) },
  brakeLamp: { off: 0, on: 0 },
  assets: [[0, 0, 0]],
  pictures: [{ sizes: Array.from({ length: 6 }, () => size) }],
});

test('a board is admitted by its picture and by the shadow it casts, before either is made', () => {
  readCourseImage(board('sign', 200, 100));
  // 100,000 texels one across, whose shadow would hold 1.7 billion.
  assert.throws(() => readCourseImage(board('pole', 1, 100000)), refused('resource_limit', '/height'));
  assert.throws(
    () => readCourseImage({ ...board('vast', 1, 1), width: 1 << 20, height: 1 << 20 }),
    refused('resource_limit', '/height'),
  );
});

test('a set of pictures is admitted by all its texels together', () => {
  const area = new PictureArea({ each: 10, total: 25 });
  area.take(5, 2, '/a');
  area.take(2, 5, '/b');
  assert.throws(() => area.take(3, 2, '/c'), refused('resource_limit', '/c'));
});

test('a vehicle frame is admitted by its area and its rows before its texels are made', () => {
  const at = '/pictures/0/sizes/0';
  const shadow = frame();
  assert.throws(
    () => readVehicleSpriteSet(set({ ...frame(65536, 65536, []), shadow }), 'set'),
    refused('resource_limit', `${at}/height`),
  );
  assert.throws(
    () => readVehicleSpriteSet(set({ ...frame(1, 100000, []), shadow }), 'set'),
    refused('invalid_shape', `${at}/rows`),
  );
});

test('every lean a set is admitted with selects a picture', () => {
  const size = { ...frame(), shadow: frame() };
  for (const degrees of [30, 1e-300]) {
    const images = createVehiclePaletteVariant(readVehicleSpriteSet(set(size, degrees), 'set'), 'red');
    assert.equal(selectVehicleSprite(images, 0).bankIndex, 1);
  }
  assert.throws(
    () => readVehicleSpriteSet(set(size, Number.MIN_VALUE), 'set'),
    refused('invalid_value', '/bankDegrees'),
  );
});

test('a course’s images are kept in its order, and their documents only by one who asks', async () => {
  const names = ['b', 'a'];
  const inputs = ['a', 'b'].map((name) => ({
    name,
    bytes: new TextEncoder().encode(JSON.stringify(board(name, 2, 2))),
  }));
  const kept = await admitCourseImageSources(names, inputs, (image, document) => [image.id, document.name]);
  assert.deepEqual(kept.value, [
    ['b', 'b'],
    ['a', 'a'],
  ]);
});
