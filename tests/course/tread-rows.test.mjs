import assert from 'node:assert/strict';
import test from 'node:test';
import { compileCourseTreads, createTreadReader } from '../../src/course/course-treads.js';
import { readCourseImage } from '../../src/image/sprite.js';
import { PICTURE_CAMERA, pictureDepthAt, pictureTexelAcross } from '../../src/image/picture-camera.js';
import { importSprite, readSpriteRecipe } from '../../tools/graphics/sprite-import.js';
import { namedBoardMaster } from '../../tools/originals/shared/pixel-grid.js';

const D = PICTURE_CAMERA.distance;
const water = Object.freeze({
  id: 'WATER',
  gripFactor: 0.5,
  rollingResistance: 0.1,
  tread: { depth: 0.01, density: 1000 },
});
/** A Section placed at `start` and `lateralOrigin`, its `treads` lying on it in `color`. */
const along = (treads, start = 0, lateralOrigin = 0, color = 0) => ({
  section: { ground: { treads }, appearance: { treadColors: [color] } },
  start,
  lateralOrigin,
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
          [
            {
              source: { tread: { material: 'WATER' } },
              path: '',
              at: { s: 100 },
              l: 2,
              instance: { asset: { image } },
            },
          ],
          materials,
        );
        const reader = createTreadReader([along(treads)]);
        const at = (u, v) => {
          const z = pictureDepthAt(v + 0.5 - ground, D);
          return reader.at(100 + z - D, 2 + (u - anchorX) * pictureTexelAcross(z));
        };
        for (let v = -1; v <= height; v++)
          for (let u = -1; u <= width; u++) {
            const inside = u >= 0 && u < width && v >= ground && v < height;
            const lies = inside && image.levels[0].pattern.indexAt(v * width + u) !== 0;
            assert.equal(at(u, v) !== null, lies, `${width} wide, anchor ${anchorX}, ground ${ground}: ${u}, ${v}`);
          }
      }
});

test('a tire treads a picture that continues sideways as far as it is drawn, clear columns clear', () => {
  // Four columns, the second clear, and what a row of them shows from 8 columns left of its first.
  const image = (extend) =>
    readCourseImage({
      ...picture(4, 3, 1, -0.5),
      ...{ lies: true, indices: Array(3).fill([1, 0, 1, 1]).flat(), ...(extend && { extend }) },
    });
  const own = '1011',
    none = '00000000';
  for (const [extend, shown] of [
    [undefined, none + own + none],
    [{ right: 3 }, none + own + '01101101'],
    [{ left: 2 }, '10101010' + own + none],
    [{ left: 2, right: 1 }, '10101010' + own + '11111111'],
  ]) {
    const placed = { source: { tread: { material: 'WATER' } }, path: '', at: { s: 100 }, l: 2 };
    const treads = compileCourseTreads([{ ...placed, instance: { asset: { image: image(extend) } } }], materials);
    const reader = createTreadReader([along(treads)]);
    for (let v = 0; v < 3; v++) {
      const z = pictureDepthAt(v + 0.5, D);
      const trodden = Array.from(shown, (_, i) =>
        Number(reader.at(100 + z - D, 2 + (i - 8 - 1) * pictureTexelAcross(z)) !== null),
      );
      assert.equal(trodden.join(''), shown, JSON.stringify(extend));
    }
  }
});

test('a tread across a seam is trodden on both sides of it in its own Section’s color, the later placed on top', () => {
  const image = readCourseImage(picture(4, 8, 1.5, 3.5));
  const lay = (s, l, id) =>
    compileCourseTreads(
      [{ source: { tread: { material: id } }, path: '', at: { s }, l, instance: { asset: { image } } }],
      {
        get: () => ({ ...water, id }),
      },
    );
  // One lies up to the end of its Section, at 100 m; the next one's, its laterals 7 m aside, from before its start.
  const first = along(lay(100, 0, 'WATER'), 0, 0, 0x7c00),
    next = along(lay(0.02, 7, 'SAND'), 100, 7, 0x03e0);
  const [{ s: placedAt, shape }] = next.section.ground.treads.placed;
  const near = placedAt + pictureDepthAt(shape.height - shape.v, D) - D;
  assert.ok(near < 0);
  const at = (road, s) => {
    const lying = createTreadReader(road).at(s, 0);
    return lying && [lying.material.id, lying.color];
  };
  for (const s of [100 + near / 2, 100, 100.01]) {
    assert.deepEqual(at([first], s), s > 100 ? null : ['WATER', 0x7c00], `the first alone at ${s}`);
    assert.deepEqual(at([first, next], s), ['SAND', 0x03e0], `both at ${s}`);
  }
});

test("a picture's ground line lies between two of its rows", () => {
  assert.throws(() => readCourseImage(picture(3, 3, 1, 0)), { code: 'invalid_value', path: '/anchorY' });
});

test('every writer of a master puts its base point on the nearest ground line, which the reader takes as it is', () => {
  const colors = [0, ...Array(15).fill(0x7fff)];
  // A row's middle is as near either of its edges.
  const check = (master, y, told) => {
    const written = master.anchorY ?? master.height - 0.5;
    assert.equal(readCourseImage(JSON.parse(JSON.stringify(master))).anchorY, written, told);
    assert.ok(Math.abs(written - y) <= 0.5 + 1e-12, `${told}: written ${written}`);
  };
  // A crop of 5 by `rows` source pixels at 3, 5 and 7 texels across, scales of 0.6, 1 and 1.4: its top edge, its bottom
  // edge and the middle of its master's row 1.
  for (const width of [3, 5, 7])
    for (const rows of [4, 5]) {
      const image = { width: 5, height: rows, pixels: new Uint32Array(5 * rows).fill(0xffffffff) };
      const scale = width / 5;
      for (const y of [-0.5, rows * scale - 0.5, 1]) {
        const recipe = readSpriteRecipe({
          format: 'superoutride.sprite-recipe',
          version: 7,
          crop: { x: 0, y: 0, width: 5, height: rows },
          widthMeters: width / 40,
          anchor: { x: 2, y: (y + 0.5) / scale - 0.5 },
          mask: [],
          palettes: { default: 'original', colors: { original: colors } },
        });
        const master = importSprite(image, recipe, 'puddle');
        assert.equal(master.width, width);
        check(master, y, `${rows} rows at ${width} across, base point ${y}`);
      }
    }
  for (const y of [-0.5, 3.5, 1])
    check(
      namedBoardMaster('puddle', { width: 3, height: 4 }, Array(12).fill(1), { x: 1, y }, [
        { name: 'original', colors },
      ]),
      y,
      `a board's base point ${y}`,
    );
});
