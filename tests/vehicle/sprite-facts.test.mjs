import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/course/read-content.ts';
import { compileVehicleDefinitions, loadVehicleSpriteSets, spriteFactsOf } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';

// A vehicle is admitted against its sprite set's facts alone (its ID, color names and bank count), never its pictures;
// what draws it reads the set by that ID.
const content = await readDeliveredContent();
const sounds = await loadEngineSounds(content);
const sets = await loadVehicleSpriteSets(content);
const driving = await content.documents('driving'),
  mechanics = await content.documents('vehicle'),
  listings = await content.documents('vehicle-listing');
const admit = (facts) => compileVehicleDefinitions(facts, sounds, driving, mechanics, listings);

test("a vehicle holds its sprite set's facts, from which the catalog is admitted without a picture", () => {
  // Facts copied by hand, so nothing of a set's pictures reaches admission.
  const facts = Object.fromEntries(
    Object.entries(sets).map(([id, set]) => [id, { id, colors: [...set.colors], bankVariants: set.bankVariants }]),
  );
  const admitted = admit(facts);
  assert.ok(admitted.ok);
  for (const vehicle of admitted.value.vehicles) {
    assert.deepEqual(Object.keys(vehicle.spriteSet).sort(), ['bankVariants', 'colors', 'id']);
    assert.equal(vehicle.spriteSet.id, vehicle.listing.visuals.spriteSet);
    assert.ok(sets[vehicle.spriteSet.id].colors.includes(vehicle.listing.visuals.palette));
  }
  assert.deepEqual(spriteFactsOf(sets), facts);
});

test("a listing is refused at its sprite set's facts: a color or bank count the facts lack", () => {
  const car = listings.find((file) => file.value.form === 'car');
  const id = car.value.visuals.spriteSet;
  const without = (change) => admit({ ...spriteFactsOf(sets), [id]: { ...spriteFactsOf(sets)[id], ...change } });
  const colorless = without({ colors: sets[id].colors.filter((color) => color !== car.value.visuals.palette) });
  assert.ok(!colorless.ok);
  assert.ok(colorless.diagnostics.some((d) => d.path === '/visuals/palette'));
  const banked = without({ bankVariants: 3 });
  assert.ok(!banked.ok);
  assert.ok(banked.diagnostics.some((d) => d.path === '/visuals/spriteSet'));
});
