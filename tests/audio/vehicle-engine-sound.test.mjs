import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { createRunVehicle } from '../../src/content/run-vehicle.js';
import { retuneVehicleMechanics } from '../../src/vehicle/definition-document.js';
import { ENGINE_FACT_LIMITS } from '../../src/vehicle/physics/automatic-powertrain.js';
import { createVehicleModel } from '../../src/vehicle/physics/vehicle-model.js';
import { createHeldVehicle, updateHeldVehicle } from '../../src/vehicle/physics/vehicle-physics.js';
import { Exhaust } from '../../src/audio/exhaust.js';
import { SIM_DT } from '../../src/race/fixed-step.js';

const content = await readDeliveredContent();
const { vehicles, driving } = await loadVehicleDefinitions(content, await loadEngineSounds(content));
const { least, most } = ENGINE_FACT_LIMITS.displacementCc;
/** The vehicle with the most cylinders, its engine's displacement `displacementCc`. */
const twelve = vehicles.find(({ compiledVehicle }) => compiledVehicle.id === 'TESTAROSSA');
const displaced = (displacementCc) =>
  retuneVehicleMechanics(
    twelve,
    { ...twelve.mechanics, powertrain: { ...twelve.mechanics.powertrain, displacementCc } },
    'DEV',
  );

// The mechanics' inertia and the exhaust's cylinders both divide by the displacement: one domain serves both.
test('an engine at either end of its displacement’s domain revs, is cut, fires again and sounds in finite numbers', () => {
  for (const displacementCc of [least, most]) {
    const { ok, value } = displaced(displacementCc);
    assert.ok(ok);
    const model = createVehicleModel(createRunVehicle(value, driving), SIM_DT);
    const vehicle = createHeldVehicle(model);
    const exhaust = new Exhaust(value.sound, 48000, 0.025);
    const samples = 800,
      out = new Float64Array(samples);
    let cuts = 0;
    for (let step = 0; step < 240; step++) {
      updateHeldVehicle(vehicle, model, { steering: 0, throttle: step % 120 < 60, brake: false });
      const { engineRpm, effectiveOpening, fuelCut } = vehicle.powertrain;
      assert.ok(Number.isFinite(engineRpm) && Number.isFinite(effectiveOpening), `${displacementCc} cc at ${step}`);
      cuts += fuelCut;
      const all = (of) => new Float64Array(samples).fill(of);
      exhaust.render(out, 0, samples, all(engineRpm), all(effectiveOpening), !fuelCut);
      assert.ok(out.every(Number.isFinite), `${displacementCc} cc sounds at ${step}`);
    }
    if (displacementCc === least) assert.ok(cuts > 0 && cuts < 240, `cut in ${cuts} steps`);
  }
});

test('a displacement outside its domain is refused where it is written', () => {
  for (const displacementCc of [6e-317, least / 2, most * 2]) {
    const { ok, diagnostics } = displaced(displacementCc);
    assert.equal(ok, false);
    assert.equal(diagnostics[0].path, '/powertrain/displacementCc');
  }
});
