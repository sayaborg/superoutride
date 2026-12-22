import assert from 'node:assert/strict';
import test from 'node:test';
import { ContentLoadError } from '../../src/content/content-load-error.js';
import { compileContent } from '../../tools/authoring/compile-content.ts';
import { createLayeredStore } from '../../tools/authoring/layered-store.ts';
import { readVehicleCatalog } from '../../tools/authoring/vehicle-folders.ts';
import { createNodeContentStore } from '../../tools/node/node-content-store.ts';

const store = createNodeContentStore();
const parse = (bytes) => JSON.parse(new TextDecoder().decode(bytes));
const bytes = (value) => new TextEncoder().encode(JSON.stringify(value));
const seen = (changes) => createLayeredStore(store, new Map(changes));
const refusal = (changes) =>
  readVehicleCatalog(seen(changes), parse).then(
    () => null,
    (error) => {
      assert.ok(error instanceof ContentLoadError);
      return error.diagnostics.map(({ document, path }) => `${document}#${path}`);
    },
  );

test("a listing leaves its own mechanics and sound out, names another's by its ID, and is delivered complete", async () => {
  const { listings } = await readVehicleCatalog(store, parse);
  for (const { id, value } of listings) {
    const saved = parse(await store.read(`vehicles/${id}/listing.json`));
    assert.deepEqual([value.mechanics, value.sound], [saved.mechanics ?? id, saved.sound ?? id]);
  }
  const path = 'vehicles/TESTAROSSA/listing.json';
  const own = { ...parse(await store.read(path)), sound: 'TESTAROSSA' };
  assert.deepEqual(await refusal([[path, bytes(own)]]), [`content/${path}#/sound`]);
});

test("a vehicle's folder holds a vehicle's files alone, its listing among them", async () => {
  for (const path of [
    'vehicles/TESTAROSSA.json',
    'vehicles/TESTAROSSA/engine.json',
    'vehicles/TESTAROSSA/old/listing.json',
    'vehicles/NEW_CAR/mechanics.json',
  ])
    assert.deepEqual(await refusal([[path, bytes({})]]), [`content/${path}#`]);
});

// What an archive of a build from before the vehicles' folders adds: nothing is there to differ from its base.
test('a file new in a place vehicles had before is refused by name, never written where nothing reads', async () => {
  for (const path of [
    'vehicle-listings/NEW_CAR.json',
    'engine-sounds/NEW_CAR.json',
    'vehicle-picture-sources/new-car.json',
    'vehicles/NEW_CAR.json',
  ]) {
    const { ok, diagnostics } = await compileContent(seen([[path, bytes({})]]));
    assert.equal(ok, false);
    assert.deepEqual(
      diagnostics.map(({ document }) => document),
      [`content/${path}`],
    );
  }
});
