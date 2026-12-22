import assert from 'node:assert/strict';
import test from 'node:test';
import { courseImageReader } from '../../tools/authoring/compile-course-images.ts';
import { readCourseImage } from '../../src/image/sprite.ts';
import { COURSE_PICTURE_AREA, PictureArea } from '../../src/image/picture-area.ts';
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

/** A course document as far as its images are read: one that places `names`. */
const naming = (...names) => ({
  sections: [{ environments: [], weather: [], sprites: names.map((image) => ({ kind: 'sprite', image })) }],
});

test('the courses of one compile share their images: each is read and admitted once, and kept in each one’s order', async () => {
  const reads = [];
  const imagesOf = courseImageReader(async (name) => {
    reads.push(name);
    return new TextEncoder().encode(JSON.stringify(board(name, 2, 2)));
  });
  const first = await imagesOf(naming('b', 'a')),
    second = await imagesOf(naming('a', 'c', 'b'));
  assert.deepEqual(reads, ['b', 'a', 'c']);
  assert.deepEqual(
    [first, second].map(({ images }) => images.map(({ id }) => id)),
    [
      ['b', 'a'],
      ['a', 'c', 'b'],
    ],
  );
  assert.equal(first.images[0], second.images[2]);
  assert.equal(first.files[0].bytes, second.files[2].bytes);
});

test('each course is admitted by its own images together, and is told every one it cannot have', async () => {
  // Four boards and their shadows hold more than a course may, two courses of two each do not.
  const side = 1 << 10,
    big = new TextEncoder().encode(JSON.stringify(board('big', 2 * side, side)));
  const imagesOf = courseImageReader((name) =>
    name.startsWith('big') ? Promise.resolve(big) : name === 'broken' ? Promise.resolve(new Uint8Array([1])) : null,
  );
  const codes = async (...names) => {
    try {
      await imagesOf(naming(...names));
      return [];
    } catch (error) {
      return error.diagnostics.map(({ code, image }) => [code, image]);
    }
  };
  assert.deepEqual(await codes('none', 'broken', 'text-tiles'), [
    ['asset_missing', 'none'],
    ['asset_parse_failure', 'broken'],
    ['asset_invalid_image', 'text-tiles'],
  ]);
  const { images } = await imagesOf(naming('big'));
  const most = Math.floor(COURSE_PICTURE_AREA.total / images[0].texels);
  const names = Array.from({ length: most + 1 }, (_, i) => `big${i || ''}`);
  assert.deepEqual(await codes(...names.slice(1)), []);
  assert.deepEqual(await codes(...names), [['resource_limit', names.at(-1)]]);
});
