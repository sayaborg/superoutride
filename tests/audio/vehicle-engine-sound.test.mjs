import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { compileVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadVehicleSpriteFacts } from '../../src/content/vehicle-sprite-index.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { retuneVehicleMechanics } from '../../src/vehicle/definition-document.js';

const content = await readDeliveredContent();
const sounds = await loadEngineSounds(content);
const sprites = await loadVehicleSpriteFacts(content);
const driving = await content.documents('driving'),
  mechanics = await content.documents('vehicle'),
  listings = await content.documents('vehicle-listing');
const ID = '911_TURBO_3_3_1986';
/** The mechanics with `ID`'s displacement `displacementCc`. */
const displaced = (value, displacementCc) => ({ ...value, powertrain: { ...value.powertrain, displacementCc } });

// A displacement positive in cubic centimetres can be no volume in cubic metres over six cylinders; the exhaust divides
// by one cylinder's.
test('a vehicle is paired with its sound only where one cylinder’s swept volume is finite and positive', () => {
  const catalog = (displacementCc) =>
    compileVehicleDefinitions(
      sprites,
      sounds,
      driving,
      mechanics.map((file) => (file.id === ID ? { ...file, value: displaced(file.value, displacementCc) } : file)),
      listings,
    );
  const tiny = catalog(1e-318);
  assert.equal(tiny.ok, false);
  const [{ code, document, path }] = tiny.diagnostics;
  assert.deepEqual(
    { code, document, path },
    {
      code: 'invalid_value',
      document: listings.find((file) => file.id === ID).path,
      path: '/sound',
    },
  );
  const small = catalog(1e-9);
  assert.ok(small.ok);
  assert.ok(small.value.vehicles.find((vehicle) => vehicle.compiledVehicle.id === ID).sound.sweptVolume > 0);
  const definition = small.value.vehicles.find((vehicle) => vehicle.compiledVehicle.id === ID);
  const retuned = retuneVehicleMechanics(definition, displaced(definition.mechanics, 1e-318), 'DEV');
  assert.equal(retuned.ok, false);
  assert.equal(retuned.diagnostics[0].path, '/powertrain/displacementCc');
});
