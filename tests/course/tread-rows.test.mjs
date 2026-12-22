import assert from 'node:assert/strict';
import test from 'node:test';
import { compileCourseTreads } from '../../src/course/course-treads.js';
import { readCourseImage } from '../../src/image/sprite.js';
import { PICTURE_CAMERA, pictureDepthAt, pictureTexelAcross } from '../../src/image/picture-camera.js';

const D = PICTURE_CAMERA.distance;
const water = Object.freeze({
  id: 'WATER',
  gripFactor: 0.5,
  rollingResistance: 0.1,
  tread: { depth: 0.01, density: 1000 },
});
const materials = { get: (id) => (id === 'WATER' ? water : undefined) };

/** A picture `width` by `height`, colored but for its corners, its anchor's height `anchorY` as the format writes it. */
const picture = (width, height, anchorX, anchorY) => ({
  format: 'superoutride.course-image',
  version: 10,
  name: 'puddle',
  width,
  height,
  anchorX,
  ...(anchorY === undefined ? {} : { anchorY }),
  defaultPalette: 'original',
  palettes: { original: { colors: [0, ...Array(15).fill(0x7fff)] } },
  indices: Array.from({ length: width * height }, (_, i) => {
    const [u, v] = [i % width, Math.floor(i / width)];
    return (u === 0 || u === width - 1) && (v === 0 || v === height - 1) ? 0 : 1;
  }),
});

test('a tire treads each lying texel of a picture where the picture camera saw it, whatever its size and base point', () => {
  for (const width of [3, 4])
    for (const anchorX of [1, 1.25, 1.5])
      for (const ground of [0, 1, 3]) {
        const height = 5;
        const image = readCourseImage(picture(width, height, anchorX, ground - 0.5));
        const treads = compileCourseTreads(
          [{ source: { tread: { material: 'WATER' } }, path: '', at: { s: 100 }, l: 2, image: { image } }],
          materials,
        );
        const at = (u, v) => {
          const z = pictureDepthAt(v + 0.5 - ground, D);
          return treads.at(100 + z - D, 2 + (u - anchorX) * pictureTexelAcross(z));
        };
        for (let v = -1; v <= height; v++)
          for (let u = -1; u <= width; u++) {
            const inside = u >= 0 && u < width && v >= ground && v < height;
            const lies = inside && image.levels[0].pattern.indexAt(v * width + u) !== 0;
            assert.equal(at(u, v) !== null, lies, `${width} wide, anchor ${anchorX}, ground ${ground}: ${u}, ${v}`);
          }
      }
});

test("a picture's ground line lies between two of its rows", () => {
  assert.throws(() => readCourseImage(picture(3, 3, 1, 0)), { code: 'invalid_value', path: '/anchorY' });
});
