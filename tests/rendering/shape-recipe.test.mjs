import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { readVehicleSpriteSetDocument } from '../../src/vehicle/vehicle-sprite-library.js';
import { readVehicleShapeRecipe, VEHICLE_SHAPE_RECIPE_FORMAT } from '../../tools/graphics/vehicle-shape-recipe.ts';
import { savedRecipes } from './vehicle-recipes.mjs';

const recipes = async () => (await savedRecipes()).filter(({ value }) => value.format === VEHICLE_SHAPE_RECIPE_FORMAT);
const refusedAt = (path) => (error) => error.path === path;

test('a shape recipe admits only the kinds, fields and banks its drawing knows: no shape is chosen by its set name', async () => {
  const all = await recipes();
  const kinds = new Set(all.map(({ value }) => value.shape.kind));
  assert.deepEqual([...kinds].sort(), ['formula-car', 'racing-bike', 'road-bike']);
  for (const { set: name, value } of all) {
    const recipe = readVehicleShapeRecipe(value);
    assert.equal(recipe.shape.kind, value.shape.kind, name);
    assert.throws(
      () => readVehicleShapeRecipe({ ...value, shape: { ...value.shape, kind: 'sports-car' } }),
      refusedAt('/shape/kind'),
      name,
    );
    assert.throws(() => readVehicleShapeRecipe({ ...value, shape: { ...value.shape, fins: 3 } }), name);
  }
  const { value: banked } = all.find(({ value }) => value.banks);
  assert.throws(
    () => readVehicleShapeRecipe({ ...banked, banks: { ...banked.banks, count: 6 } }),
    refusedAt('/banks/count'),
  );
  assert.throws(
    () => readVehicleShapeRecipe({ ...banked, banks: { ...banked.banks, degrees: 90 } }),
    refusedAt('/banks/degrees'),
  );
});

test('a painted shape has a color to paint with', async () => {
  const { value } = (await recipes()).find((recipe) => recipe.value.shape.kind === 'road-bike');
  const { body, neutral } = value.slots;
  const [[name, palette]] = Object.entries(value.palettes);
  const unpainted = {
    ...value,
    slots: { ...value.slots, body: 0, neutral: neutral + body },
    bodyKeys: [],
    palettes: { [name]: palette },
  };
  assert.throws(() => readVehicleShapeRecipe(unpainted), refusedAt('/slots/body'));
});

test('every shape set is its recipe’s: its directions, banks and colors', async () => {
  for (const { set: name, value } of await recipes()) {
    const recipe = readVehicleShapeRecipe(value);
    const saved = JSON.parse(await readFile(new URL(`../../content/sprites/${name}.json`, import.meta.url), 'utf8'));
    const { set } = readVehicleSpriteSetDocument(saved, name);
    assert.equal(set.yawVariants, recipe.yawVariants, name);
    assert.equal(set.bankVariants, recipe.banks?.count ?? 1, name);
    if (recipe.banks) assert.equal(set.bankDegrees, recipe.banks.degrees, name);
    assert.deepEqual(Object.keys(saved.palettes), Object.keys(value.palettes), name);
  }
});
