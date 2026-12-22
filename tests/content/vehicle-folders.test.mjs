import assert from 'node:assert/strict';
import test from 'node:test';
import { ContentLoadError } from '../../src/content/content-load-error.js';
import { compileContent } from '../../tools/authoring/compile-content.ts';
import { createLayeredStore } from '../../tools/authoring/layered-store.ts';
import { readPictureParts, readVehicleCatalog } from '../../tools/authoring/vehicle-folders.ts';
import { openContentToRead } from '../../tools/node/node-content-store.ts';

const store = openContentToRead('a test').store;
const parse = (bytes) => JSON.parse(new TextDecoder().decode(bytes));
const bytes = (value) => new TextEncoder().encode(JSON.stringify(value));
const seen = (changes) => createLayeredStore(store, new Map(changes));
const refusal = (changes) =>
  readVehicleCatalog(seen(changes)).then(
    () => null,
    (error) => {
      assert.ok(error instanceof ContentLoadError);
      return error.diagnostics.map(({ document, path }) => `${document}#${path}`);
    },
  );

test("a listing leaves its own mechanics and sound out, names another's by its ID, and is delivered complete", async () => {
  const { listings } = await readVehicleCatalog(store);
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

// One vehicle's pictures are made whatever state another's files are in; what it does share says how it was reached.
test("a vehicle's pictures are made from what its own files name alone", async () => {
  const broken = new TextEncoder().encode('{');
  const whole = await readPictureParts(store, 'TESTAROSSA');
  for (const other of ['vehicles/911_TURBO_3_3_1986/listing.json', 'vehicles/911_TURBO_3_3_1986/mechanics.json'])
    assert.deepEqual(await readPictureParts(seen([[other, broken]]), 'TESTAROSSA'), whole);

  // A tune with a recipe of its own is made on its base, which is read through it.
  const recipe = await store.read('vehicles/TESTAROSSA/pictures.json');
  const tune = (await store.paths('vehicles')).find(
    (path) => path.endsWith('/mechanics.json') && path.includes('_DRIFT_TUNED/'),
  );
  const id = tune.split('/')[1],
    { base } = parse(await store.read(tune));
  const own = [`vehicles/${id}/pictures.json`, recipe];
  assert.equal((await readPictureParts(seen([own]), id)).mechanics.format, 'superoutride.vehicle-mechanics');
  const baseFile = `vehicles/${base}/mechanics.json`;
  await assert.rejects(readPictureParts(seen([own, [baseFile, broken]]), id), (error) => {
    const [{ document, message }] = error.diagnostics;
    assert.equal(document, `content/${baseFile}`);
    assert.ok(
      message.endsWith(`(content/vehicles/${id}/listing.json > content/${tune} > content/${baseFile})`),
      message,
    );
    return true;
  });
});

test('one vehicle alone has the recipe of a sprite set', async () => {
  const listing = parse(await store.read('vehicles/TESTAROSSA/listing.json'));
  const other = '911_TURBO_3_3_1986';
  const taken = {
    ...parse(await store.read(`vehicles/${other}/listing.json`)),
    visuals: listing.visuals,
  };
  const [refused] = await refusal([[`vehicles/${other}/listing.json`, bytes(taken)]]);
  assert.match(refused, /\/pictures\.json#$/);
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
