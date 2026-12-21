import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { PNG } from 'pngjs';
import { readVehiclePictureRecipe } from '../../tools/graphics/vehicle-picture-recipe.ts';
import { buildVehicleSolid, readViewPicture } from '../../tools/graphics/vehicle-solid.ts';
import { decodeSpritePng } from '../../tools/graphics/sprite-png.ts';

test('a four-view recipe whose colors differ after the body colors is refused: no palette is the others’ reference', async () => {
  const value = JSON.parse(
    await readFile(new URL('../../content/vehicle-picture-sources/golf-gti-16v.json', import.meta.url), 'utf8'),
  );
  readVehiclePictureRecipe(value);
  const [name, colors] = Object.entries(value.palettes).at(-1);
  const body = value.slots.body;
  assert.throws(
    () =>
      readVehiclePictureRecipe({
        ...value,
        palettes: { ...value.palettes, [name]: colors.map((color, slot) => (slot === body ? [1, 2, 3] : color)) },
      }),
    (error) => error.path === '/palettes',
  );
  readVehiclePictureRecipe({
    ...value,
    palettes: { ...value.palettes, [name]: colors.map((color, slot) => (slot === 0 ? [1, 2, 3] : color)) },
  });
});

test('a four-view solid leaves its views as given, so one reading builds the same solid again', async () => {
  const value = JSON.parse(
    await readFile(new URL('../../content/vehicle-picture-sources/golf-gti-16v.json', import.meta.url), 'utf8'),
  );
  const recipe = readVehiclePictureRecipe(value);
  const views = {};
  for (const view of ['front', 'side', 'rear', 'top']) {
    const bytes = await readFile(
      new URL(`../../content/vehicle-picture-sources/golf-gti-16v-${view}.png`, import.meta.url),
    );
    const { width, height, pixels } = await decodeSpritePng(bytes, PNG);
    views[view] = readViewPicture(pixels, width, height, recipe.background);
  }
  const side = views.side.rgb.slice();
  const vehicle = {
    length: 3.985,
    width: 1.68,
    height: 1.405,
    frontAxle: 1.2,
    rearAxle: -1.27,
    frontWheelRadius: 0.29,
    rearWheelRadius: 0.29,
  };
  buildVehicleSolid(recipe, vehicle, views);
  // The side view's wheels were drawn turning on a copy.
  assert.ok(Buffer.from(views.side.rgb.buffer).equals(Buffer.from(side.buffer)));
});
