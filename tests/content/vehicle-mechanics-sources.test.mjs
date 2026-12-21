import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { compileVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadVehicleSpriteFacts } from '../../src/content/vehicle-sprite-index.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';

const content = await readDeliveredContent();
const sounds = await loadEngineSounds(content);
const sprites = await loadVehicleSpriteFacts(content);
const driving = await content.documents('driving'),
  mechanics = await content.documents('vehicle'),
  listings = await content.documents('vehicle-listing');
const catalog = (mechanicsSources, listingSources) =>
  compileVehicleDefinitions(sprites, sounds, driving, mechanicsSources, listingSources);
const failure = (result) => {
  assert.equal(result.ok, false);
  const [{ code, document, path }] = result.diagnostics;
  return { code, document, path };
};

test('a vehicle drives the mechanics its listing names, under its own ID', () => {
  const result = catalog(mechanics, listings);
  assert.ok(result.ok);
  for (const vehicle of result.value.vehicles) {
    const id = vehicle.compiledVehicle.id;
    const named = listings.find((file) => file.id === id).value.mechanics;
    assert.equal(vehicle.mechanicsSha256, mechanics.find((file) => file.id === named).sha256, id);
  }
});

test('a listing naming no mechanics document is rejected at its name', () => {
  const [first] = listings;
  const named = first.value.mechanics;
  assert.deepEqual(
    failure(
      catalog(
        mechanics.filter((file) => file.id !== named),
        listings.filter((file) => file === first || file.value.mechanics !== named),
      ),
    ),
    { code: 'unresolved_reference', document: first.path, path: '/mechanics' },
  );
});

test('a mechanics document no listing names is rejected', () => {
  const [first] = mechanics;
  const result = catalog(
    mechanics,
    listings.filter((file) => file.value.mechanics !== first.id),
  );
  assert.deepEqual(failure(result), { code: 'unresolved_reference', document: first.path, path: '' });
});
