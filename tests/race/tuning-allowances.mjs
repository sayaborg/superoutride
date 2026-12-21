import assert from 'node:assert/strict';

/**
 * The checks a vehicle misses while K tunes it, and nothing else: each names the vehicle, the check, what was measured
 * and when, the bound it is held to meanwhile, and when it is decided again. A check's own bound states what the model
 * guarantees or what the plan's approximation keeps to; an allowance only lets one vehicle's tuning miss it for a time.
 * Once the vehicle meets the check's own bound again, its allowance fails as no longer needed, so it is removed with the
 * tuning that ends it.
 */
export const TUNING_ALLOWANCES = Object.freeze([
  // Stage VT-1's shared racing tire and suspension (docs/NEXT.md), which K tunes while playing.
  {
    vehicle: 'MCLAREN_MP4_4',
    check: 'braking',
    measured: '5.9 % past the plan (2026-12-21)',
    bound: 0.07,
    until: "the end of K's Stage VT-1 tuning",
  },
  {
    vehicle: 'FERRARI_640',
    check: 'braking',
    measured: '15.5 % past the plan (2026-12-21)',
    bound: 0.16,
    until: "the end of K's Stage VT-1 tuning",
  },
  {
    vehicle: 'LOTUS_79_SPECIAL',
    check: 'terminal speed',
    measured: '356.7 km/h (2026-12-21)',
    bound: [350, 360],
    until: "the end of K's Stage VT-1 tuning",
  },
  {
    vehicle: 'LOTUS_79_SPECIAL',
    check: 'recovery past the end',
    measured: '0.03 m past the backtrack (2026-12-21)',
    bound: 0.05,
    until: "the end of K's Stage VT-1 tuning",
  },
  // The Beetle's DRIFT SPEC values (K's): rear-heavy, it stops short of the plan with any rear brake from 1,450 N m up.
  {
    vehicle: 'BEETLE_DRIFT_TUNED',
    check: 'braking',
    measured: '5.07 % short of the plan (5.0 % at 1,400 N m)',
    bound: 0.051,
    until: "K's next change of its values",
  },
]);

/**
 * Hold `vehicle`'s result in `check` to the check's own bound, or to its tuning allowance while it has one: `meets`
 * tells whether the result keeps within a bound. A vehicle with an allowance that meets the own bound fails, naming the
 * allowance to remove.
 */
export function holdToBound(check, vehicle, own, meets, message) {
  const allowance = TUNING_ALLOWANCES.find((a) => a.vehicle === vehicle && a.check === check);
  if (!allowance) return assert.ok(meets(own), message);
  assert.ok(meets(allowance.bound), `${message} (allowed while tuned: ${JSON.stringify(allowance.bound)})`);
  assert.ok(
    !meets(own),
    `${vehicle} meets ${check}'s own bound again: remove its tuning allowance (${allowance.measured})`,
  );
}
