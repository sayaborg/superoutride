import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir, readFile } from 'node:fs/promises';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { compileVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadVehicleSpriteFacts } from '../../src/content/vehicle-sprite-index.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { authoredDocumentSource } from '../../src/content/document-catalog.js';
import { completeVehicleMechanics } from '../../tools/authoring/vehicle-tunes.ts';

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

// A tune is its base with the values a tune may give of its own: the base's other values are the tune's.
const authored = await Promise.all(
  (await readdir(new URL('../../content/vehicles/', import.meta.url))).map(async (name) => {
    const path = `content/vehicles/${name}`;
    return authoredDocumentSource(
      name.slice(0, -5),
      path,
      JSON.parse(await readFile(new URL(`../../${path}`, import.meta.url))),
    );
  }),
);
const tune = authored.find((source) => source.value.format === 'superoutride.vehicle-tune');
const base = authored.find((source) => source.id === tune.value.base);
/** The sources with `id`'s value replaced by `change` of it. */
const changed = (id, change) =>
  Promise.all(
    authored.map((source) =>
      source.id === id ? authoredDocumentSource(source.id, source.path, change(source.value)) : source,
    ),
  );
const completed = async (sources, id) => {
  const result = await completeVehicleMechanics(sources);
  assert.ok(result.ok);
  return result.value.find((source) => source.id === id).value;
};

test('a tune is delivered complete: its base’s values but those it gives', async () => {
  const before = await completed(authored, tune.id);
  assert.equal(before.format, 'superoutride.vehicle-mechanics');
  assert.deepEqual(before.powertrain.torqueCurve, tune.value.powertrain.torqueCurve);
  assert.deepEqual(before.tire, tune.value.tire);
  assert.equal(before.mass, base.value.mass);
  // The base's change reaches the tune where the tune gives nothing of its own, and nowhere else.
  const after = await completed(
    await changed(base.id, (value) => ({
      ...value,
      mass: value.mass + 1,
      powertrain: {
        ...value.powertrain,
        torqueCurve: value.powertrain.torqueCurve.map((point) => ({
          ...point,
          torqueNewtonMeters: point.torqueNewtonMeters + 1,
        })),
      },
    })),
    tune.id,
  );
  assert.equal(after.mass, base.value.mass + 1);
  assert.deepEqual(after.powertrain.torqueCurve, tune.value.powertrain.torqueCurve);
});

test('a tune is one step from a complete base, and gives only what a tune may', async () => {
  const failure = async (change) => {
    const result = await completeVehicleMechanics(await changed(tune.id, change));
    assert.equal(result.ok, false);
    const [{ code, document, path }] = result.diagnostics;
    assert.equal(document, tune.path);
    return [code, path];
  };
  const other = authored.find((source) => source !== tune && source.value.format === tune.value.format);
  assert.deepEqual(await failure((value) => ({ ...value, base: 'NO_SUCH_VEHICLE' })), [
    'unresolved_reference',
    '/base',
  ]);
  assert.deepEqual(await failure((value) => ({ ...value, base: tune.id })), ['invalid_value', '/base']);
  assert.deepEqual(await failure((value) => ({ ...value, base: other.id })), ['invalid_value', '/base']);
  assert.deepEqual(await failure((value) => ({ ...value, mass: 1 })), ['unsupported_feature', '/mass']);
  assert.deepEqual(await failure((value) => ({ ...value, powertrain: { ...value.powertrain, gearRatios: [1] } })), [
    'unsupported_feature',
    '/powertrain/gearRatios',
  ]);
  assert.deepEqual(await failure((value) => ({ ...value, tire: { ...value.tire, grip: -1 } })), [
    'invalid_value',
    '/tire/grip',
  ]);
  // With its base gone, a tune names where it was used.
  const result = await completeVehicleMechanics(authored.filter((source) => source !== base));
  assert.deepEqual(result.ok ? null : result.diagnostics.map(({ document, path }) => [document, path]), [
    [authored.find((source) => source.value.base === base.id).path, '/base'],
  ]);
});
