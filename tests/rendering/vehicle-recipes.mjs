import { readFile, readdir } from 'node:fs/promises';

const vehicles = new URL('../../content/vehicles/', import.meta.url);
const json = async (path) => JSON.parse(await readFile(new URL(path, vehicles), 'utf8'));

/** The recipe `vehicle`'s sprite set is made from, as it is saved. */
export const savedRecipe = (vehicle) => json(`${vehicle}/pictures.json`);

/** Every vehicle's saved recipe with the name of the set it makes, its listing's. */
export async function savedRecipes() {
  const files = (await readdir(vehicles, { recursive: true })).filter((file) => /^[^/]+\/pictures\.json$/.test(file));
  return Promise.all(
    files.sort().map(async (file) => {
      const [vehicle] = file.split('/');
      const { visuals } = await json(`${vehicle}/listing.json`);
      return { vehicle, set: visuals.spriteSet, value: await savedRecipe(vehicle) };
    }),
  );
}
