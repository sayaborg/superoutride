import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';

const vehicles = new URL('../../content/vehicles/', import.meta.url);
const json = async (path) => JSON.parse(await readFile(new URL(path, vehicles), 'utf8'));

/** The recipe `vehicle`'s sprite set is made from, as it is saved. */
export const savedRecipe = (vehicle) => json(`${vehicle}/pictures.json`);

/** Every vehicle's saved recipe with the name of the set it makes, its listing's. */
export async function savedRecipes() {
  const found = await readdir(vehicles, { withFileTypes: true });
  const drawn = found
    .filter((entry) => entry.isDirectory() && existsSync(new URL(`${entry.name}/pictures.json`, vehicles)))
    .map((entry) => entry.name);
  assert.ok(drawn.length > 0, 'no vehicle has a recipe');
  return Promise.all(
    drawn.sort().map(async (vehicle) => {
      const { visuals } = await json(`${vehicle}/listing.json`);
      return { vehicle, set: visuals.spriteSet, value: await savedRecipe(vehicle) };
    }),
  );
}
