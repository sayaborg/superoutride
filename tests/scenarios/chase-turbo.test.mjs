import { scenarioTests } from './driving-harness.mjs';

// Each newly selectable car drives on TSUKUBA from the delivered catalog through the product scene, in a class of its
// own (`fieldClass`) with one rival of the same car, its frames rendered. A replay repeats every step's vehicle state,
// camera and puffs (the harness's digest); no pixels are compared.
scenarioTests({
  tsukuba: [
    'PORSCHE_928_S4_1987',
    'TURBO_ESPRIT_1984',
    'COUNTACH_5000_QV_1985',
    '911_TURBO_3_3_1986',
    'FERRARI_GTO_1984',
    'FERRARI_F40_1988',
    'PORSCHE_959_1987',
    'CORVETTE_C4_1984',
    'CHEVROLET_NOVA_1975',
    'CHEVROLET_NOVA_POLICE_1975',
  ].map((vehicleId) => ({
    name: `${vehicleId}: drives and renders beside a rival of its own`,
    vehicleId,
    policy: 'finish',
    seconds: 25,
    rivals: 1,
    seed: 7,
    bounded: true,
  })),
});
