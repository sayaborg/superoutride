import { mkdir, writeFile } from 'node:fs/promises';
import { compileRunInputs } from '../authoring/compile-content.js';
import { requireInput } from '../authoring/authoring-error.js';
import { openContentToRead } from '../node/node-content-store.js';
import { requireCompiled, reportError } from '../node/authoring-io.js';
import { measureRacingVehicle, measureVehicleBraking } from './racing-vehicle-check.js';
import { SIM_DT } from '../../src/race/fixed-step.js';
import { VEHICLE_SUBSTEPS } from '../../src/vehicle/physics/vehicle-model.js';

/**
 * Measures catalog vehicles through the ordinary solver on one flat straight: every vehicle in selection order, or the
 * vehicles the arguments name. It writes `dist/vehicle-validation/measurements.json` and alters no vehicle data.
 */
try {
  using content = openContentToRead('the vehicle validation');
  const { definitions } = requireCompiled(await compileRunInputs(content.store, []));
  const catalog = definitions.vehicles;
  const named = process.argv.slice(2);
  named.forEach((id, index) =>
    requireInput(
      catalog.some((entry) => entry.compiledVehicle.id === id),
      `/arguments/${index}`,
      `${id} is not a catalog vehicle`,
    ),
  );
  const chosen = named.length ? catalog.filter((entry) => named.includes(entry.compiledVehicle.id)) : catalog;
  const vehicles = chosen.map((entry) => {
    const id = entry.compiledVehicle.id;
    const { terminalRangeKph: finalTenSecondsRangeKph, ...observed } = measureRacingVehicle(entry, definitions.driving);
    const end = observed.samples.at(-1)!;
    const recent = observed.samples.filter((sample) => sample.time >= observed.seconds - 10);
    const p = entry.compiledVehicle.powertrain;
    const measurement = {
      ...observed,
      accelerationEnd: {
        time: end.time,
        distance: end.distance,
        kph: end.kph,
        rpm: end.rpm,
        gear: end.gear,
        acceleration: end.acceleration,
        finalTenSecondsRangeKph,
        settled:
          finalTenSecondsRangeKph[1]! - finalTenSecondsRangeKph[0]! < 0.1 &&
          recent.every((sample) => Math.abs(sample.acceleration) < 0.01),
        sampledFuelCut: recent.some((sample) => sample.fuelCut),
      },
      gearing: p.gearRatios.map((ratio, index) => ({
        gear: index + 1,
        ratio,
        totalReduction: ratio * p.finalDriveRatio,
        redlineKph: observed.redlineKph[index],
        nominalPostUpshiftRpm:
          index + 1 < p.gearRatios.length ? (p.redlineRpm * p.gearRatios[index + 1]!) / ratio : null,
      })),
      braking100: measureVehicleBraking(entry, definitions.driving, 100),
    };
    console.log(
      JSON.stringify({
        id,
        end: { kph: end.kph, rpm: end.rpm, gear: end.gear, settled: measurement.accelerationEnd.settled },
        braking100: { seconds: measurement.braking100.seconds, metres: measurement.braking100.metres },
      }),
    );
    return measurement;
  });
  const report = {
    conditions: {
      straightMetres: 60000,
      initialPositionMetres: 100,
      initialKph: 0,
      accelerationSeconds: 240,
      accelerationThrottle: 1,
      slope: 0,
      wind: 0,
      otherActors: 0,
      surface: 'ASPHALT',
      gripFactor: 1,
      rollingResistance: 0.014,
      stepSeconds: SIM_DT,
      physicsSubsteps: VEHICLE_SUBSTEPS,
      braking:
        'After full-throttle acceleration, request throttle 0 and brake 1 through existing actuator rates; stop below 0.1 m/s or after 30 s. No reaction-time delay.',
      braking100:
        'A fresh vehicle starts rolling at exactly 100 km/h with controls initially released and the standard initial gear and engine state; request throttle 0 and brake 1 through existing actuator rates.',
      restart: 'Full throttle for 8 s after the acceleration-run braking stop.',
      cornering: 'Fresh vehicle at 25 m/s; 12 s, throttle 0.3, steering 0.25*sin(time), front steering rule 0.8.',
      aids: 'Unchanged automatic shifts, launch assistance, wheel-slip and pitch protection; fixed authored mass.',
      settledCriterion:
        'Final 10 s range below 0.1 km/h and every 1 s acceleration sample below 0.01 m/s² in magnitude.',
    },
    vehicles,
  };
  const directory = new URL('../../dist/vehicle-validation/', import.meta.url);
  await mkdir(directory, { recursive: true });
  await writeFile(new URL('measurements.json', directory), JSON.stringify(report, null, 2) + '\n');
} catch (error) {
  reportError(error);
}
