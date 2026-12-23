/**
 * A point flying through still air on route coordinates: its route position `s`, lateral `l` and height `y`, and its
 * speeds along them, m/s.
 */
export interface FlyingPoint {
  s: number;
  l: number;
  y: number;
  speedS: number;
  speedL: number;
  speedY: number;
}

/**
 * The air a point flies through: how long still air takes to catch it, `holdSeconds` (τ, positive; `Infinity` for a
 * point the air never catches), and the steady vertical acceleration of its weight less its buoyancy, `pullMps2` (up
 * positive). Its velocity obeys `dv/dt = pull·up − v/τ`, so it settles to the vertical speed `pull·τ`.
 */
export interface FlightAir {
  readonly holdSeconds: number;
  readonly pullMps2: number;
}

/**
 * The one flight ([Flight](../../docs/specifications/puffs.md#flight)): `point` moved `seconds` through `air`, solved
 * exactly, so it is stable however short the hold. With `x = seconds/τ` the air keeps `e^(-x)` of the speed, the speed
 * at the start carries for `τ(1 - e^(-x))` seconds and the pull for `τ(seconds - that)` seconds squared; a point the
 * air never catches (`x = 0`) takes their limits, `seconds` and `seconds²/2`, its parabola under the pull alone. The
 * point lands when its height reaches `ground(s)` at its new route position: it is set on it, its speeds 0, and the
 * call returns true.
 */
export function fly(point: FlyingPoint, seconds: number, air: FlightAir, ground: (s: number) => number): boolean {
  const { holdSeconds, pullMps2 } = air;
  const x = seconds / holdSeconds;
  const hold = Math.exp(-x);
  const carry = x > 0 ? (-Math.expm1(-x) / x) * seconds : seconds;
  const drift = x > 0 ? (seconds - carry) * holdSeconds : (seconds * seconds) / 2;
  point.s += point.speedS * carry;
  point.l += point.speedL * carry;
  point.y += point.speedY * carry + pullMps2 * drift;
  point.speedS *= hold;
  point.speedL *= hold;
  point.speedY = point.speedY * hold + pullMps2 * carry;
  const floor = ground(point.s);
  if (point.y > floor) return false;
  point.y = floor;
  point.speedS = 0;
  point.speedL = 0;
  point.speedY = 0;
  return true;
}
