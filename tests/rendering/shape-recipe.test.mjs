import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile, readdir } from 'node:fs/promises';
import { readVehicleSpriteSetDocument } from '../../src/vehicle/vehicle-sprite-library.js';
import { readVehicleShapeRecipe, VEHICLE_SHAPE_RECIPE_FORMAT } from '../../tools/graphics/vehicle-shape-recipe.ts';

const sources = new URL('../../content/vehicle-picture-sources/', import.meta.url);
const recipes = async () => {
  const found = [];
  for (const file of (await readdir(sources)).filter((name) => name.endsWith('.json'))) {
    const value = JSON.parse(await readFile(new URL(file, sources), 'utf8'));
    if (value.format === VEHICLE_SHAPE_RECIPE_FORMAT) found.push([file, value]);
  }
  return found;
};
const refusedAt = (path) => (error) => error.path === path;

test('a shape recipe admits only the kinds, fields and banks its drawing knows: no shape is chosen by its set name', async () => {
  const all = await recipes();
  const kinds = new Set(all.map(([, value]) => value.shape.kind));
  assert.deepEqual([...kinds].sort(), ['formula-car', 'racing-bike', 'road-bike']);
  for (const [file, value] of all) {
    const recipe = readVehicleShapeRecipe(value);
    assert.equal(recipe.shape.kind, value.shape.kind, file);
    assert.throws(
      () => readVehicleShapeRecipe({ ...value, shape: { ...value.shape, kind: 'sports-car' } }),
      refusedAt('/shape/kind'),
      file,
    );
    assert.throws(() => readVehicleShapeRecipe({ ...value, shape: { ...value.shape, fins: 3 } }), file);
  }
  const [, banked] = all.find(([, value]) => value.banks);
  assert.throws(
    () => readVehicleShapeRecipe({ ...banked, banks: { ...banked.banks, count: 6 } }),
    refusedAt('/banks/count'),
  );
  assert.throws(
    () => readVehicleShapeRecipe({ ...banked, banks: { ...banked.banks, degrees: 90 } }),
    refusedAt('/banks/degrees'),
  );
});

test('every shape set is its recipe’s: its directions, banks and colors', async () => {
  for (const [file, value] of await recipes()) {
    const name = file.slice(0, -5);
    const recipe = readVehicleShapeRecipe(value);
    const saved = JSON.parse(await readFile(new URL(`../../content/sprites/${file}`, import.meta.url), 'utf8'));
    const { set } = readVehicleSpriteSetDocument(saved, name);
    assert.equal(set.yawVariants, recipe.yawVariants, name);
    assert.equal(set.bankVariants, recipe.banks?.count ?? 1, name);
    if (recipe.banks) assert.equal(set.bankDegrees, recipe.banks.degrees, name);
    assert.deepEqual(Object.keys(saved.palettes), Object.keys(value.palettes), name);
  }
});
