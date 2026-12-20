import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';

const read = async (folder, id) =>
  JSON.parse(await readFile(new URL(`../../content/${folder}/${id}.json`, import.meta.url), 'utf8'));

// A DRIFT SPEC vehicle is derived from a vehicle in the catalog (K, 2026-12-18): its body and pictures are the base's;
// its tire, wheel slip protection, engine's torque, rear brake (the handbrake) and final drive are the tune's alone.
const DERIVED = {
  FC3S_DRIFT_TUNED: 'RX_7_TURBO_II_1987',
  Z31_DRIFT_TUNED: 'NISSAN_300ZX_TURBO_1984',
  A70_DRIFT_TUNED: 'TOYOTA_SUPRA_TURBO_1987',
  BEETLE_DRIFT_TUNED: 'VOLKSWAGEN_BEETLE_1500_1968',
  C3_DRIFT_TUNED: 'CORVETTE_C3_1970',
  CARGO_DRIFT_TUNED: 'FORD_CARGO_CF_6000_1986',
  E30_DRIFT_TUNED: 'BMW_325I_CONVERTIBLE_1987',
  SJ410_DRIFT_TUNED: 'SUZUKI_SJ410_PICKUP_1983',
  W123_DRIFT_TUNED: 'MERCEDES_BENZ_240D_1977',
  MORRIS_DRIFT_TUNED: 'MORRIS_850_1960',
};

for (const [id, base] of Object.entries(DERIVED)) {
  test(`${id} differs from ${base} in its tune alone`, async () => {
    const { tire, wheelSlip, powertrain, rearBrakeTorqueMax, ...body } = await read('vehicles', id);
    const { powertrain: basePowertrain, rearBrakeTorqueMax: baseRear, ...baseBody } = await read('vehicles', base);
    assert.deepEqual(body, baseBody);
    // The handbrake is the rear brake: a tune may strengthen it, and may take a taller final drive.
    assert.ok(rearBrakeTorqueMax >= baseRear);
    assert.ok(powertrain.finalDriveRatio <= basePowertrain.finalDriveRatio);
    const tuned = { ...powertrain, torqueCurve: [], finalDriveRatio: 0 };
    assert.deepEqual(tuned, { ...basePowertrain, torqueCurve: [], finalDriveRatio: 0 });
    assert.deepEqual(wheelSlip, { drive: false, brake: true });
    assert.ok(tire.slidingRatio < 1);
    const [listing, baseListing] = [await read('vehicle-listings', id), await read('vehicle-listings', base)];
    assert.deepEqual(listing.visuals, baseListing.visuals);
    assert.equal(listing.sound, baseListing.sound);
  });
}
