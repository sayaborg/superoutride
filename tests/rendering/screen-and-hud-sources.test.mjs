import assert from 'node:assert/strict';
import test from 'node:test';
import { PNG } from 'pngjs';
import { openContentToRead } from '../../tools/node/node-content-store.ts';
import { drawTilePictures } from '../../tools/graphics/screen-pictures.ts';
import { drawHudPictures } from '../../tools/graphics/hud-pictures.ts';

/** A PNG `width` by `height` of one RGBA color. */
function png(width, height, rgba) {
  const image = new PNG({ width, height });
  for (let i = 0; i < image.data.length; i += 4) image.data.set(rgba, i);
  return new Uint8Array(PNG.sync.write(image));
}

/** The content store with `files` (path to bytes) in place of its own. */
function storeWith(files) {
  const store = openContentToRead('a test').store;
  return { ...store, read: async (path) => files[path] ?? store.read(path) };
}

const refusedAt = (path) => (error) => error.diagnostics?.some((d) => d.path === path);

test('a contained source keeps a pixel each way however thin, and a source of nothing is refused by name', async () => {
  const directory = 'screen-picture-sources';
  const recipes = (pictures) =>
    new TextEncoder().encode(JSON.stringify({ format: 'superoutride.screen-picture-recipes', version: 1, pictures }));
  const thin = await drawTilePictures(
    storeWith({
      [`${directory}/recipes.json`]: recipes({ thin: { columns: 1, rows: 1, fit: 'contain' } }),
      [`${directory}/thin.png`]: png(17, 1, [200, 40, 40, 255]),
    }),
    PNG,
  );
  assert.ok(thin.get('thin').patterns.some(({ indices }) => indices.some(Boolean)));
  await assert.rejects(
    drawTilePictures(
      storeWith({
        [`${directory}/recipes.json`]: recipes({ clear: { columns: 1, rows: 1, fit: 'fill' } }),
        [`${directory}/clear.png`]: png(8, 8, [0, 0, 0, 0]),
      }),
      PNG,
    ),
    refusedAt(`content/${directory}/clear.png`),
  );
});

test("a steering wheel's source that shows no rim is refused by name", async () => {
  await assert.rejects(
    drawHudPictures(storeWith({ 'hud-picture-sources/prototipo.png': png(8, 8, [255, 255, 255, 255]) }), PNG),
    (error) =>
      refusedAt('content/hud-picture-sources/prototipo.png')(error) && /no rim/.test(error.diagnostics[0].message),
  );
});
