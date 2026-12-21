import { scenarioTests } from './driving-harness.mjs';
import { createTrafficFlow, trafficGroupSeed } from '../../src/race/traffic.js';

// The first seed whose two traffic groups, 100 m apart each, have their positions within 1 cm of each other's: as both
// flow at one speed, every position of the second group falls where one of the first appears, in the same step.
const coincidentSeed = (() => {
  const offset = (seed) => createTrafficFlow({ spacing: 100, speed: 0 }, seed).station(0, 0);
  for (let seed = 0; seed < 100_000; seed++)
    if (Math.abs(offset(trafficGroupSeed(seed, 0)) - offset(trafficGroupSeed(seed, 1))) < 0.01) return seed;
  throw new Error('no seed below 100,000 has its two traffic groups within 1 cm');
})();

// Short deterministic scenarios on the product course TSUKUBA.
scenarioTests({
  tsukuba: [
    // On the home straight the player steers into the left course limit, which pushes it back.
    { name: 'course limit pushes back', policy: 'limit', steering: -0.12, steerSeconds: 4, seconds: 14 },
    // Stopped a quarter turn toward the left course limit with its front contact past the limit, the player keeps
    // both contacts on ground and does not recover.
    { name: 'stopped broadside against a course limit', policy: 'broadside', ahead: 60, reach: 0.6, seconds: 4 },
    // Lifted 2 m above the home straight at 12 m/s in first gear with the throttle open, the player's driven wheels
    // spin the engine up to the fuel cut in the air and its gear holds, for its speed keeps first gear.
    {
      name: 'wheels spinning in the air shift no gear',
      policy: 'airborne',
      ahead: 60,
      height: 2,
      speed: 12,
      seconds: 2,
      bounded: true,
    },
    // A TIME ATTACK on a circuit has no finish: the player laps alone from the first slot until ending the run, here
    // after one lap of TSUKUBA, the quickest lap to drive.
    {
      name: 'TIME ATTACK lap without a finish from the first slot',
      mode: 'TIME_ATTACK',
      class: 'tsukuba',
      policy: 'finish',
      endAfterLaps: 1,
      seconds: 120,
      expect: { outcome: 'ENDED', position: 'P1/1' },
    },
    // RACE with traffic on TSUKUBA, the test series' traffic class: a bounded stretch in which traffic slower than the
    // player appears ahead and leaves the live window behind it; the outcome is open.
    {
      name: 'RACE with the test series traffic',
      mode: 'RACE',
      class: 'traffic',
      policy: 'finish',
      seed: 7,
      seconds: 45,
      bounded: true,
      expect: { traffic: true },
    },
    // RACE with two traffic groups on TSUKUBA, cars in their lanes and cars on the racing line, at 10 a kilometre each,
    // flowing at one speed in a seed whose groups' positions coincide: both groups appear, each its own vehicles on its
    // own path, and no car appears on another's place, though the two groups' reach it in one step.
    {
      name: 'RACE with two traffic groups at the same places',
      mode: 'RACE',
      class: 'traffic-groups',
      policy: 'finish',
      seed: coincidentSeed,
      seconds: 60,
      bounded: true,
      expect: { traffic: true },
    },
  ],
});
