import assert from 'node:assert/strict';
import test from 'node:test';
import { readDeliveredContent } from '../../tools/node/read-content.ts';
import { loadVehicleDefinitions } from '../../src/content/vehicle-catalog.js';
import { loadEngineSounds } from '../../src/content/engine-sound-catalog.js';
import { drivenWheelOmega } from '../../src/vehicle/physics/vehicle-definitions.js';
import { measureRacingVehicle } from '../../tools/build/racing-vehicle-check.ts';

const content = await readDeliveredContent();
const { vehicles, driving } = await loadVehicleDefinitions(content, await loadEngineSounds(content));

// The figures convert the road's speed to the engine's by the wheels it drives (T16), as the drivetrain itself does.
test("a vehicle's measured gearing is its driven wheels', front, both or rear", () => {
  const front = vehicles.find((v) => v.compiledVehicle.frontDriveTorqueFraction === 1),
    rear = vehicles.find((v) => v.compiledVehicle.frontDriveTorqueFraction === 0),
    both = vehicles.find(
      ({ compiledVehicle: v }) =>
        v.frontDriveTorqueFraction > 0 &&
        v.frontDriveTorqueFraction < 1 &&
        v.frontStation.rollingRadius !== v.rearStation.rollingRadius,
    );
  for (const entry of [front, both, rear]) {
    assert.ok(entry);
    const { id, frontStation, rearStation, powertrain } = entry.compiledVehicle;
    const { redlineKph, samples } = measureRacingVehicle(entry, driving, 20);
    redlineKph.forEach((kph, i) => {
      const speed = kph / 3.6,
        driven = drivenWheelOmega(
          entry.compiledVehicle,
          speed / frontStation.rollingRadius,
          speed / rearStation.rollingRadius,
        ),
        rpm = (driven * powertrain.gearRatios[i] * powertrain.finalDriveRatio * 30) / Math.PI;
      assert.ok(Math.abs(rpm / powertrain.redlineRpm - 1) < 1e-12, `${id} gear ${i + 1}: ${rpm}`);
    });
    // Under power and coupled, the driven wheels turn no slower than the road.
    const { coupledSlip } = samples.findLast((sample) => sample.clutchLocked);
    assert.ok(coupledSlip > 0 && coupledSlip < 0.05, `${id}: ${coupledSlip}`);
  }
});
