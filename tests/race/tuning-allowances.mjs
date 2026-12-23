import assert from 'node:assert/strict';

/**
 * The checks a vehicle misses while K tunes it, and nothing else: a table for each check, by vehicle, of what the check
 * measures of it, to four significant digits. A check's own bound states what the model guarantees or what the plan's
 * approximation keeps to; an allowance lets one vehicle miss it as tuned when it was measured, and no longer: once the
 * check measures anything else of the vehicle, whatever changed it, the allowance fails and is decided again.
 */

// Stage VT-1's shared racing tire and suspension (docs/NEXT.md), which K tunes while playing, and the Beetle's DRIFT
// SPEC values (K's): rear-heavy, it stops short of the plan with any rear brake from 1,450 N m up.
// How far past the plan's braking distance, as a part of it.
export const BRAKING_ALLOWANCES = Object.freeze({
  MCLAREN_MP4_4: 0.05931,
  FERRARI_640: 0.1553,
  BEETLE_DRIFT_TUNED: -0.05072,
});
// km/h.
export const TERMINAL_SPEED_ALLOWANCES = Object.freeze({ LOTUS_79_SPECIAL: 356.7 });
// Metres past the backtrack.
export const RECOVERY_ALLOWANCES = Object.freeze({ LOTUS_79_SPECIAL: 0.3399 });

/**
 * A check of `vehicles` (ids) by its own bound `meets`, but for those of its `allowances`: hold each vehicle's measured
 * value. An allowance is always tried: one whose vehicle the check does not drive fails here, and one whose vehicle
 * meets the own bound, or measures otherwise than it says, fails as it is held.
 */
export function tuningCheck(meets, allowances, vehicles) {
  for (const id of Object.keys(allowances))
    assert.ok(vehicles.includes(id), `${id} has a tuning allowance, but the check does not drive it`);
  return (vehicle, value, message) => {
    const allowed = allowances[vehicle];
    if (allowed === undefined) return assert.ok(meets(value), message);
    assert.ok(!meets(value), `${message}: it meets the check's own bound again, so its allowance goes`);
    assert.equal(Number(value.toPrecision(4)), allowed, `${message}: its allowance was for another tuning`);
  };
}
