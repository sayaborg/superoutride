import assert from 'node:assert/strict';

/**
 * The checks a vehicle misses while K tunes it, and nothing else: a table for each check, by vehicle, of what was measured
 * and when, the bound it is held to meanwhile, and when it is decided again. A check's own bound states what the model
 * guarantees or what the plan's approximation keeps to; an allowance only lets one vehicle's tuning miss it for a time.
 * Once the vehicle meets the check's own bound again, its allowance fails as no longer needed, so it is removed with the
 * tuning that ends it.
 */

// Stage VT-1's shared racing tire and suspension (docs/NEXT.md), which K tunes while playing.
const VT_1 = "the end of K's Stage VT-1 tuning";
export const BRAKING_ALLOWANCES = Object.freeze({
  MCLAREN_MP4_4: { measured: '5.9 % past the plan (2026-12-21)', bound: 0.07, until: VT_1 },
  FERRARI_640: { measured: '15.5 % past the plan (2026-12-21)', bound: 0.16, until: VT_1 },
  // The Beetle's DRIFT SPEC values (K's): rear-heavy, it stops short of the plan with any rear brake from 1,450 N m up.
  BEETLE_DRIFT_TUNED: {
    measured: '5.07 % short of the plan (5.0 % at 1,400 N m)',
    bound: 0.051,
    until: "K's next change of its values",
  },
});
export const TERMINAL_SPEED_ALLOWANCES = Object.freeze({
  LOTUS_79_SPECIAL: { measured: '356.7 km/h (2026-12-21)', bound: [350, 360], until: VT_1 },
});
export const RECOVERY_ALLOWANCES = Object.freeze({
  LOTUS_79_SPECIAL: { measured: '0.34 m past the backtrack (2026-12-23)', bound: 0.35, until: VT_1 },
});

/**
 * A check of `vehicles` (ids) against its `own` bound, or a vehicle's of its `allowances` while it has one: hold each
 * vehicle's result by `meets`, which tells whether it keeps within a bound. An allowance is always tried: one whose
 * vehicle the check does not drive fails here, and one whose vehicle meets the own bound fails as it is held.
 */
export function tuningCheck(own, allowances, vehicles) {
  for (const id of Object.keys(allowances))
    assert.ok(vehicles.includes(id), `${id} has a tuning allowance, but the check does not drive it`);
  return (vehicle, meets, message) => {
    const allowance = allowances[vehicle];
    if (!allowance) return assert.ok(meets(own), message);
    assert.ok(meets(allowance.bound), `${message} (allowed while tuned: ${JSON.stringify(allowance.bound)})`);
    assert.ok(
      !meets(own),
      `${vehicle} meets the check's own bound again: remove its allowance (${allowance.measured})`,
    );
  };
}
