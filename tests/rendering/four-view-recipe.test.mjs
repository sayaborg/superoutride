import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readVehiclePictureRecipe } from '../../tools/graphics/vehicle-picture-recipe.ts';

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
