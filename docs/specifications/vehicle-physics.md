# Common vehicle physics

CAR and BIKE use one two-station vehicle solver with yaw and pitch. Contact and control constraints
use a local heightfield approximation. The model separates these inputs:

| Boundary           | Parameters                                                                                                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| Compiled vehicle   | Mass, geometry, inertia, suspension, wheel/brake data, drag, fixed drive split, powertrain; optionally its own tire and TCS/ABS |
| Driving definition | M/ACT steering, pedal actuators, pitch limit, and the game-wide default per-load tire and TCS/ABS                               |
| Composition policy | Fixed update step                                                                                                               |

The [driving definition](../../content/driving/default.json) holds the game-wide driving values
([Calibration](calibration.md) owns value authority); these are design values, not difficulty settings. Its immutable, nested plain data contains
M=65 degrees, ACT=0.3 seconds, throttle/brake traversal times,
the game-wide defaults `wheelSlip` with both sides on and one tire (G=2.5, C=40, SR=1), which serve every vehicle whose
mechanics document does not give its own `wheelSlip` or `tire` ([documents](#material-vehicle-and-driving-documents)),
and the game-wide tire load sensitivity (LS=0.15), which serves every vehicle.
[Calibration](calibration.md) describes units, pedal values and the shell-owned DEV grids.

Driving compilation, [`compileDriving`](../../src/vehicle/physics/compiled-driving.ts), converts degrees and traversal
times to runtime angles/rates and compiles the tire law once. Its product, `CompiledDriving`, holds every converted
driving fact once: powertrain rules, the steering/throttle/brake actuator rates (one steering rate; a single traversal
time makes steering response symmetric by construction), steering geometry (the rack bound M), the tire characteristics
and the torque-protection policy `{wheelSlip: {drive, brake}, pitchLimit}`.
[`createVehicleModel`](../../src/vehicle/physics/vehicle-model.ts) is the single place that builds a vehicle model, from
the compiled vehicle, the compiled driving product and the fixed outer update step, which its caller supplies
(`SIM_DT`). The step must be finite and positive. It is also the one place that chooses each vehicle's tire and
`wheelSlip`: the compiled vehicle's own where it has them, else the driving product's; the pitch limit is always the
driving product's. It divides the chosen tire's grip between the axles by the vehicle's grip balance ([tire
law](#tire-law)), the model's two axle tires. The model is one immutable value, frozen throughout: the compiled vehicle,
the step and its integration substep (step divided by the mechanics substep count), the driving product's actuator,
steering and suspension-progression values unchanged, the two axle tires and the torque-protection policy, and the
powertrain constants. It reads no driving source field. Model construction admits [suspension
stability](#suspension-stability) for both stations and revalidates no admitted value. Updates never recheck compiled
values (step, actuator rates, steering, tires, stations, materials or numerical constants). They check the canonical
pedal input once per update and the finiteness of wheel state, contact observations and torque requests once per wheel
and substep; numerical solvers keep guards on the values they generate. Browser, race, reference tools, scenarios,
startup smoke and image generation use the same input. Creation, updates and recovery receive the vehicle state and its
model separately; nothing copies a model value into state. Updates take no step argument; they integrate the model's
step and substep. Each station's wheel solve reads its axle's tire, and so do the vehicle's limits model, planned
drivers, torque protection, the tire observations and their sound, smoke and the HUD's tire gauge; the steering limit
reads the front tire, and the steering rules both. DEV tuning edits the driving definition, or the vehicle's own tire,
grip balance or `wheelSlip` in its mechanics document, and rebuilds the player's model from them; the next step uses the
replacement.

`RunVehicle` holds the admitted vehicle and driving definitions; `createVehicleModel` derives nothing from the
vehicle's listing. Its reference identity `vehicleSha256` (`runVehicleSha256`, with the surface material catalog it
drives on) derives from the delivered SHA-256 of the mechanics, driving and material documents.
[Series and races](series-and-races.md#reference-times-and-clock) owns this cross-product identity.

Three engine values are not derived from the model and decide what the player sees; they are values the author chose,
each owned by its module, the same for every vehicle, and not tuned by DEV:

- The tire's low-speed regularization `v0` (1.0 m/s, `physics/tire-wheel.ts`) smooths the slip denominator and the
  rolling sign at standstill, and is the speed above which ABS and MSR act on a station
  ([Torque protection](#torque-protection)).
- The steering's low-speed regularization `steeringV0` (1.0 m/s, `physics/vehicle-physics.ts`) smooths the travel
  direction at standstill, and so decides how the front wheel turns at walking pace
  ([Actuators and steering](#actuators-and-steering)).
- The pitch barrier's frequency `w` (6 rad/s, `physics/torque-protection.ts`) decides how early pitch protection
  anticipates its limit ([Torque protection](#torque-protection)).

The mechanics modules under `src/vehicle/physics/` divide by responsibility, without import cycles:
`vehicle-state.ts` holds the shared dynamic state, the control observation, body kinematics, the plan
coordinate observation of the state and gravity; `vehicle-surface-sampling.ts` samples the surface geometry at a
route coordinate; `vehicle-suspension.ts` compiles contact stations and owns the spring/damper law and its
stability check; `vehicle-contact.ts` derives and steers contact observations, the tire frame and contact
force and moment; `suspension-bump-stop.ts` owns the bump stop; `vehicle-model.ts` owns the substep count; and
`vehicle-physics.ts` runs the update.
[Driving and contact](driving-and-contact.md#recovery) owns recovery outside the mechanical domain.

## State and integration

[Vehicle physics](../../src/vehicle/physics/vehicle-physics.ts) state holds only dynamic values and
observations: world position/velocity, yaw/pitch and their rates, wheel angular speeds, rack angle,
three normalized actuators and powertrain state. Course coordinates, contact loads, accelerations,
the render height (CG height minus the model's desired CG height, written with every pose change) and
HUD quantities are observations. Every definition value comes from the vehicle model passed beside the
state; compiled vehicles, vehicle models and their nested data are immutable.

Each fixed update has 12 substeps. Semi-implicit Euler updates velocity before pose; yaw and pitch
wrap as angles. Gravity is 9.80665 m/s2. The body basis is:

```text
forward = (sin(yaw)*cos(pitch), sin(pitch), cos(yaw)*cos(pitch))
right = (cos(yaw), 0, -sin(yaw))
up = normalized(forward cross right)
omega = worldUp*yawRate-right*pitchRate
```

Vehicle compilation requires positive finite quantities and feasible geometry.
[Browser](browser.md#display-and-scheduling) owns the fixed-step schedule.

## Surface and contact

For curvature `kappa`, lateral coordinate `l` and height derivative `h'=dY/ds`,
require `J=1-kappa*l > 0`. Surface normal is proportional to
`worldUp*J-horizontalTangent*h'`; grade is `atan2(h',J)`.
The vehicle keeps its last observed s for the next center and contact projection. Spawn and
recovery supply their known route s. Each contact projects its free suspension reach point first.
If `inDomain:false`, it reads no surface position, metric, normal, grade or material. Its support,
compression, load and tire force are zero; its tire frame is invalid. Borrowed observations are
cleared so a preceding supported substep cannot contribute stale contact forces. Wheel and body
motion continue under the ordinary unsupported mechanics. Within the admitted coordinate domain,
compilation guarantees J>0, so contact sampling needs no second metric-domain check.

The free suspension reach offset is `forward*axleOffset-up*freeReach`, with velocity
`v+omega cross offset`. A material at the contact (no material is `null`: no support) and an upright body permit
unilateral contact:

```text
q = max(-gap,0)
qDot = -reachVelocity dot surfaceNormal
N = max(0,springRate*q+damping*qDot)
```

Each tire of a contact reads the ground it stands on: a station with a track (`frontTrack`, `rearTrack`) has a left
and a right tire at its contact plus and minus half the track along the body's right, carried into the route's (s, l)
through the contact's frame (`s + t·(right·tangent)/J`, `l + t·(right·surfaceRight)`); one without has one tire at
the contact. A tire stands on the tread lying there, else the ground's material ([Treads](courses.md#treads)).
The station's tire law reads the mean of its tires' grip factors and rolling resistances, a tire on no material
counting zero. A loaded station's tires on a tread push its layer aside: each meets `½ ρ v² w d` against its place's
velocity over the ground, the part along the ground, applied at its place with the tire forces, in the one wrench
that integration and pitch protection both evaluate.

### Suspension

Both stations' suspension is set by three vehicle values, `rideFrequency`, `dampingRatio` and
`qTravel`, one of each for front and rear. With a station's own static load `W` and `m = W/g`, `springRate = (2*pi*rideFrequency)^2*m`,
`qStatic = W/springRate` and `damping = 2*dampingRatio*sqrt(springRate*m)`; compilation requires
`0 < qStatic < qTravel`.

The spring is linear and the damper too: `springRate*q + damping*qDot`. Both terms depend only on the
contact's own compression and rate; the spring is conservative and the damper dissipative. A large
landing ends at the bump stop below, which has no restitution.

The three values are author values. While the game is being tuned every vehicle has the same ones:
`rideFrequency` 1.5 Hz, `dampingRatio` 0.4 and `qTravel` 0.3 m, so vehicles differ by their engines and centres
of mass alone. Pitch is how the player controls the body's attitude, so the values are soft and lightly damped to make
its motion visible. Each vehicle keeps its own fields, so vehicles may differ again later.

A vehicle stands on its springs. Pitched by `a`, its contacts go `a` times their reach below the centre of mass under
it, so its weight tips it on; the springs right it. With `L` the wheelbase, and each station's static load `W`, spring rate
`k` and reach `r` (the centre of mass's height and `qStatic`), compilation requires

```text
(W_f*r_f + W_r*r_r)/L^2 * (1/k_f + 1/k_r) < 1
```

and names `desiredCgHeight` where it does not hold. The delivered vehicles lie far below it.

### Suspension stability

A vehicle model admits explicit integration of each station's suspension at its substep `h`. For each
front and rear station, with the static-load mass `m = W/g`, all derived from the compiled station:

```text
h^2*springRate/m + 2*h*damping/m < 4
```

This equals `(omega*h)^2 + 4*dampingRatio*omega*h < 4` with `omega = 2*pi*rideFrequency`. The spring is linear, so
one stiffness holds over the whole travel. It is a per-station approximation: each station is treated as an isolated
oscillator on its static-load mass, and coupling through body pitch is not included. A violation is a `RangeError`
naming the vehicle ID and station. DEV tuning changes no vehicle value, so it cannot fail this check.

`qTravel` is a bump stop that cannot be passed. After each substep's force and velocity update, and
before the position update, every supported contact with an upright body limits its compression
rate, the approach of the body point at the contact along the surface normal, to
`max(0,(qTravel-q)/substep)`. Nonnegative normal impulses at the front and rear contact points solve
this two-row linear complementarity problem exactly: the unique solution is chosen from the both,
front-only and rear-only active sets. The impulses change translation, yaw rate and pitch rate
through the vehicle mass and the same yaw and pitch inertias as contact moments, so a stop at one
axle also arrests the body's rotation about the other. The stop has no restitution and never adds
kinetic energy: with the response matrix `K`, impulses `lambda >= 0` and final compression rates
`c'`, the change is `-sum(lambda*c')-lambda*K*lambda/2 <= 0`, because every active row ends at
`c' = max(0,...) >= 0` and `K` is positive semidefinite. The contact's tire load for that substep
remains the suspension force. The stop is deterministic and allocates nothing. It returns, as an observation, the
kinetic energy it took, `sum(lambda*c) - lambda*K*lambda/2` with the rates `c` before it; vehicle state's
`bumpStopWork` sums it over the update's substeps and both axles (0 for a held or placed vehicle and after a recovery),
and the race copies it into the competitor observation's `rubs.bottom` ([Puffs](puffs.md#throwing)). Nothing in
the physics reads it.

Contact mechanics never distinguishes stations by identity. Each contact's wheel direction is the body
forward rotated about body up by the steering angle it receives, the front rack angle or zero for the rear,
without renormalization: the rotation preserves the unit length and is rebuilt from the body forward every substep. Degenerate projection of that wheel direction onto the surface
plane transmits zero tire force. The shared wrench combines contact,
wheel reaction, gravity and planar quadratic drag for protection and integration.

## Body contact

Vehicle mechanics takes one external force as an input of each update: a world force from outside the vehicle, held
through the fixed step and integrated in every substep with the vehicle's own forces (velocity before pose). It acts at
the centre of mass, so it makes no yaw, pitch or roll moment; a held (READY) vehicle ignores it. Physics knows neither
the other vehicle nor the race: the race computes the force ([Driving and contact](driving-and-contact.md#body-contact))
and nothing writes velocity, pose or progress to separate vehicles.

The force law (`physics/body-contact.ts`) is a spring-damper on the reduced mass of the two vehicles,
`μ = m₁m₂/(m₁ + m₂)`, along their contact axis:

```text
F = max(0, μ(ω²x + 2ζωv))     ω = 2π × bodyContact.frequencyHertz, ζ = bodyContact.dampingRatio
```

`x` is the overlap along the axis and `v` the approach speed along it. It never pulls. Course limits and standing
objects push by the same law ([Driving and contact](driving-and-contact.md#barrier-lines)). On the reduced mass the
relative motion is the oscillator `x'' = −ω²x − 2ζωx'`, so the frequency and damping ratio hold for every pair of
vehicles, cars and motorcycles alike.

### Body contact stability

The force is held through one fixed step `T` of `N = 12` substeps, each updating velocity before position. One step
then maps the overlap and its rate by a linear map; with `p = ωT` and `c = (N + 1)/(2N)` its trace is
`2 − cp² − 2ζp` and its determinant `1 − 2ζp + (1 − c)p²`. Both eigenvalues lie inside the unit circle (Jury) exactly
when:

```text
(1 − c)·p < 2ζ
2 − 2ζp + (1 − c)·p² > 0
4 − 4ζp + (1 − 2c)·p² > 0
```

so ζ must be positive. Run resolution admits these once at the race's fixed step (`assertBodyContactStability`);
a violation is a `RangeError`. At the 1/60 s step the defaults (3 Hz, ζ = 1) give p = 0.314; with ζ = 1 the third condition bounds
p below 0.98 (about 9.4 Hz).

## Airborne state and recovery

Airborne driving is an ordinary state. Unsupported contacts carry no load and no tire force; the
wheels, powertrain (including free-revving and fuel cut), steering actuators, rendering and audio run
under their ordinary laws, and landings stay in the simulation through the suspension and its bump
stop. No time limit applies to unsupported flight, and body rotation in the air never recovers by itself.
Pitch protection is inactive in the air; see [Torque protection](#torque-protection).

Recovery applies only when driving cannot continue. After each gameplay step, recovery checks the
first three conditions in order; race composition and the player request the last two:

| Reason       | Condition                                                                                                                                  |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `overturned` | Body up points at or below the surface plane (`up dot normal <= 0`) and the CG is within `desiredCgHeight` of the surface along its normal |
| `fallen`     | The CG lies more than `RECOVERY_POLICY.fallDepth` (3 m) below the heightfield along its normal, supported or not                           |
| `stuck`      | Drive reaches the driven wheels and the vehicle's speed is below `RECOVERY_POLICY.stuckSpeed` (0.15 m/s), for 44 consecutive fixed steps   |
| `explosion`  | Race composition: the authored contact response's stopped interval has ended                                                               |
| `manual`     | The player's request, or a driver's: the safety net after its vehicle has stood 2 s or not passed its farthest point for 10 s              |

A vehicle whose centre of gravity is more than 3 m below the ground's height there recovers, supported or not
(K, 2026-11-12). The heightfield is the one at the center's route coordinate, material-free ground included, so a
vehicle that falls through material-free ground recovers in the step its CG passes 3 m below it, and a vehicle the
ground supports from below (its suspension reaching up to it) recovers there as well.

A vehicle to whose wheels drive reaches while its speed stays below 0.15 m/s for 44 fixed steps recovers, whatever
holds it (K, 2026-11-12): an object, a course limit or another vehicle, or nothing. Recovery reads the
vehicle's state alone, not its driving input. Drive reaches the wheels in a step when any of its substeps delivers
positive drive torque to the driven wheels after the protections bound it (`control.driveTorque`, the step's largest
delivered torque, an observation physics writes and never reads); the speed is `hypot(longitudinalSpeed,
lateralSpeed)`. The count starts again whenever either fails. So an engine still rising from idle through the slipping
clutch, which delivers no torque until it nears peak-torque speed, counts nothing however long it takes, nor does a
throttle too small to lift the engine above idle; a vehicle let go or braked to rest, or one sliding or spinning at
0.15 m/s or more, does not recover. READY holds every vehicle without recovery, and an exploding or recovering vehicle
is let go and braked.

A vehicle does not leave its course: the course limits are closed everywhere, along both sides and across the road at a
linear course's beginning and at its end (K, 2026-11-12; [Driving and contact](driving-and-contact.md#barrier-lines)). A
vehicle whose centre is nonetheless outside the coordinate domain, which should not happen, recovers the one way in that
step, its `lastReason` `outside-domain` a record for development, not a condition (the auditor's choice); outside the
domain recovery queries no surface and counts no stuck steps.

No collision shape meets the ground (body contact footprints act only between vehicles, course limits and objects), so
overturning is judged by pose and height: an inverted body
higher than its ride CG height above the surface is still rotating in the air and may right itself
before landing; at or below that height it has landed inverted. Any inverted CG below the surface
therefore reports `overturned`, before it counts as fallen.

The last safe station is the route s of the latest step that was supported, not inverted and met no condition.
Recovery clamps the farther of current and last-safe route s to the retained extent, then backs up
by the policy's backtrack distance within it; from that station the race resolves the place: the lane there, and
further back behind any vehicle or standing object in the way ([Recovery](driving-and-contact.md#recovery)). Every
recovery reconstructs the vehicle at rest, whatever its reason: zero velocity, wheels and engine as at a standing
start. Reset steps award no crossing credit.

## Tire law

The tire is a brush (K, 2026-11-16): its grip `mu` and its stiffness `c`, the force over the load at unit slip, are
its two values, and its peak slip `3*mu/c` follows from them. Its force opposes its slip, alike along the wheel and
across it. `theta`, its slip over its peak slip, is the part of its contact that slides.

A tire may give its sliding ratio; it is 1 without one (K, 2026-11-16). The load sensitivity is the game's, not a
tire's: it bounds what a landing's load can raise (K, 2026-11-16).

A vehicle's grip balance `b` gives its front tires the grip `mu*(1-b)` and its rear tires `mu*(1+b)`, the stiffness
alike (K, 2026-11-16). It is 0 unless the vehicle gives one, and not below 0 but for a vehicle built to slide its rear.
So the axles' peak slips differ too, the front's `P*(1-b)` and the rear's `P*(1+b)`, while a small slip's force is the
same on both. Admission takes `-0.5 < b < 0.5`, so each axle keeps more than half the tire's grip.

Positive grip `mu` (G), positive stiffness `c` (C) and sliding ratio `0 < s <= 1` (SR) define a tire; the game-wide
load sensitivity `0 <= r < 1` (LS) serves every tire. The slips are dimensionless; on a dry road (unit grip factor) the
game-wide tire's peak slip is `3*2.5/40 = 0.1875`. With wheel radius `r`, angular speed `Omega`, contact velocities
`vx,vy` and low-speed regularization `v0`:

```text
U     = hypot(vx,v0)
sx    = (r*Omega-vx)/U         sy = -vy/U
sigma = hypot(sx,sy)
P     = gripFactor*3*mu/c      the peak slip
theta = sigma/P
```

The brush's force rises to its bound at the peak:

```text
H(theta) = 1-(1-theta)^3                  theta < 1
         = 1                              theta >= 1
```

Past the peak the force falls toward the sliding ratio `s`, the force sliding far past the peak over the peak's:

```text
D(theta) = 1                              theta <= 1
         = s+(1-s)/(1+u^2)                theta > 1,  u = theta-1
```

`H` reaches the peak with zero slope and `D` leaves it with zero slope, so the force and its slope are continuous
there; `D` falls monotonically toward `s` over the width of the peak slip, and `s = 1` holds the peak, `D = 1` at every
slip. The force is radial:

```text
(Fx,Fy) = Ne*gripFactor*mu*H(theta)*D(theta)*(sx,sy)/sigma
```

so it opposes the slip velocity, and `hypot(Fx,Fy) <= Ne*gripFactor*mu`. `H` has slope 3 at zero slip, so a small slip
gives the force `Ne*c*sigma` whatever the surface's grip factor, and the peak slip is proportional to the grip factor;
zero load or grip returns zero force. Slip work is dissipative.

The force law reads the tire's effective load rather than the contact's normal load `N`. With `N0` the station's
static load (its share of the vehicle's weight at rest, derived from mass and axle distances):

```text
Ne = N/(1+r*(N/N0-1))
```

`Ne` equals `N0` at rest, rises with slope `1-r` there, keeps rising with load and approaches `N0/r`, so the force a
load several times static (a landing) can raise stays bounded. The load sensitivity is the driving definition's
`tireLoadSensitivity`, one value for every vehicle; no vehicle gives its own. Real tires lose friction coefficient with
load: in Milliken's _Race Car Vehicle Dynamics_ (Fig. 2.9) the peak lateral force per load falls from 1.10 to 0.97 as
the load doubles from 900 to 1800 lbf, and published Magic Formula coefficients for car and truck tires give a slope of
0.07 to 0.20 per reference load. The Magic Formula's linear friction falls to zero at 6 to 11 times the reference load,
so it does not serve landing loads; this rational form has the same slope near static load and stays monotonic. The
peak slip does not depend on load. Force, bound, rolling resistance and the torque protections all read `Ne`; the
suspension and the body's vertical force, and the tire observation's `load`, keep `N`. The formula has one owner,
`effectiveTireLoad`: the physics, the vehicle limits model (with the load in units of `N0`) and the planned driver's
steering read it there.

## Wheel and powertrain

Each wheel solves the implicit signed torque balance using that same tire law:

```text
I*(Omega-OmegaOld)/dt+r*Fx(Omega)+rollingTorque(Omega)
  = driveTorque-signedBrakeTorque
rollingTorque = Cr*N*r*(r*Omega)/hypot(r*Omega,v0)
```

Zero wheel speed is the solution when it satisfies the static brake interval. Otherwise a finite bracket and at most 60
bisections solve the monotone residual, with early return below 1e-10 N m absolute torque residual. Contact reference
speed stays fixed during the scalar solve, and so does the fall: the solve takes `D` at the slip of the substep's
starting wheel speed `OmegaOld` under the substep's contact velocities, and solves `H` implicitly, so its force is
`Ne*gripFactor*mu*H(theta(Omega))*D(theta(OmegaOld))` in the law's direction. The residual then increases with `Omega`
whatever the sliding ratio, as it does with `H` alone: with `f(sigma)` the force's magnitude, increasing and concave,
`dFx/dsx = f'(sigma)*sx^2/sigma^2 + (f(sigma)/sigma)*sy^2/sigma^2 >= 0`. Its root is unique: the torque protections'
bounds and the locked engine's root search below rely on that. A fall taken at `Omega` itself would let the residual
decrease where `I/dt < r^2*Ne*gripFactor*mu*|dD/dtheta|/(P*U)` (at pure longitudinal slip), at low speed under load, and
give the solve several roots. The fall so takes the wheel's own speed change one substep late; a sliding ratio of 1
changes nothing.

The automatic powertrain derives a wheel-derived RPM from drive-split wheel speed and the current
ratio; the clutch, and through it the engine, follow it. Shift decisions read the vehicle's speed alone, through the
rolling RPM: the current ratio at the driven wheels' rolling speed (`rollingDrivenWheelOmega`), the speed they would
turn rolling without slip, each wheel's speed along its heading (its contact reach point's velocity along the wheel's
forward direction) over its rolling radius, mixed by the drive split as the wheel-derived RPM mixes the wheels' own
speeds. The powertrain upshifts one gear
when the rolling RPM's magnitude reaches redline and downshifts one gear when the same rolling speed in the next lower
ratio would put the engine at or below peak-power RPM, the RPM of the torque curve's point D. Driven wheels that spin,
rev freely in the air or lock under the brake therefore move no shift. The vehicle's limits model turns its speed into
engine speed by the same rolling speed ([Drivers](driving-and-contact.md#drivers)).
One fixed simulation step performs at most one shift across all mechanics substeps; the ratio change is instantaneous and does not interrupt drive.
A held vehicle does not shift.
A driver may hold its gear (the driving input's `holdGear`): while it holds, the powertrain neither upshifts nor
downshifts, so wheels that turn the engine past redline take it to the fuel cut. A drifting driver holds the gear its
drift runs in (K, 2026-12-19).
The handbrake (the driving input's `handbrake`) opens the clutch while it is pulled, as a driver's foot does: the
powertrain runs with zero clutch capacity, as a held vehicle's does, so the engine revs freely with the throttle and the
clutch bites again on release.

The powertrain publishes its last shift as an observation, `shift`: a sequence numbered from 1, the
direction `UP` or `DOWN`, and engine RPM before the shift and after the shift's clutch update (the
new ratio's wheel-derived RPM while locked, unchanged while unlocked). Before the first shift the
sequence is 0 and the direction `NONE`. An update without a shift leaves the record unchanged, so a
consumer reads each shift once by its sequence and recognizes an update without a shift by an
unchanged sequence. Recovery sets the gear without a shift and keeps the record. Mechanics never
read the observation.

The powertrain also decides when its engine afterfires, for every vehicle, whether it is heard or not (K, 2026-11-21):
an afterfire is a charge that leaves its cylinder unburned and burns in the exhaust, which the engine sound sounds
([Audio](audio.md#engine-synthesis)) and an exhaust flame will later show. After each mechanics substep of `dt`, while
the effective opening is below `AFTERFIRE.openingBelow` (0.02), engine RPM is above `AFTERFIRE.idleRatio` (1.3) times
idle and fuel is not cut, the engine afterfires with chance `AFTERFIRE.perSecond × dt`, once a second on average; the
three values are provisional ([`automatic-powertrain.ts`](../../src/vehicle/physics/automatic-powertrain.ts)). Each such
substep draws once from a xorshift32 word the powertrain keeps, never 0; a race seeds each vehicle's from the run's
seed and the competitor's ID (`vehicleWord`), so a run of the same seed and inputs afterfires alike; a vehicle outside a
race starts from 1. The powertrain publishes the afterfires' count from 0, `afterfire.count`, which a consumer reads once
by its count; recovery keeps it, and mechanics never read it.

Fuel cut is a hysteretic latch on engine RPM, whatever the clutch state. It enters when RPM exceeds
`redlineRpm * fuelCutEnterRedlineRatio`, clears when RPM returns to `redlineRpm * fuelCutClearRedlineRatio` or
below, and holds the effective opening's upper bound at 0 while latched. There is no pre-redline torque taper. The
game-wide driving definition owns the two ratios, 1.05 and 1.03. Upshift stays at the rolling RPM's redline, so engine
RPM passes redline only in top gear, while the driven wheels turn faster than they would roll (spinning on the ground or
revving freely in the air), where fuel cut limits it, or while held.

Engine friction torque derives from the vehicle's displacement and cycle and the game-wide friction
mean effective pressure (FMEP):

```text
frictionTorque = FMEP(rpm) * displacement / (2*pi*revolutionsPerCycle)
revolutionsPerCycle = 2 (4-stroke) or 1 (2-stroke)
FMEP(rpm) = linear from idle FMEP at idleRpm to redline FMEP at redlineRpm, held outside that range
engineTorque = effectiveOpening*(curveTorque+frictionTorque) - frictionTorque
wheelTorque = engineTorque * gearRatio * finalDriveRatio * drivelineEfficiency
```

The effective opening is the engine's only command. The driver's throttle actuator is the requested
opening, and one clamp sets `effectiveOpening = min(upper, max(lower, requestedOpening))` with the
upper bound winning a conflict. The lower bound is the idle-holding opening and, while the clutch is
locked, the opening whose wheel torque equals the drive-torque lower bound (MSR) from
[torque protection](#torque-protection). The upper bound is 0 during fuel cut; otherwise it is the
opening whose wheel torque equals the drive-torque upper bound, capped at 1. Wheel torque is affine in the opening at
the step's starting engine speed, so that inverse is unique: locked, `wheelTorque / (gearRatio *
finalDriveRatio * drivelineEfficiency)` plus friction over `curveTorque + frictionTorque`; slipping,
the clutch's launch gap `(peakTorqueRpm - rpm) / rpmPerTorque` is added to the engine torque, and a
bound at or below zero allows exactly the opening that lifts the engine to launch RPM. A slipping
clutch never transmits negative torque, so the drive-torque lower bound applies only while locked.
Priority is therefore fuel cut, then the drive-torque upper bound (TCS and anti-wheelie), then idle
holding and MSR. The powertrain state publishes
the effective opening as an observation. Full opening therefore delivers exactly the curve torque; smaller openings, released
throttle and fuel cut give less or negative engine torque. Below idle, curve torque keeps its idle
value; above redline it continues the straight line of the curve's D–E segment, never below zero, while FMEP stays
at its redline value.

Engine speed is powertrain state with a rotor inertia derived from displacement:
`engineInertia = displacementLitres * engineInertiaKilogramSquareMetersPerLitre`.
`resolvePowertrainConstants` resolves the two friction torques (at idle and redline FMEP), the inertia, the
clutch lock RPM `idleRpm * (1 + clutchLockIdleMargin)`, the clutch capacity
`maximumCurveTorque * clutchCapacityFactor` and the game-wide efficiency and fuel-cut margin once, as
the vehicle model's powertrain constants; none of them is a vehicle value. The launch RPM is peak-torque RPM, the RPM of the curve's point C; it only limits engine speed while the clutch
slips.

The clutch lock is a hysteretic latch on the signed wheel-derived RPM, the powertrain state's only
clutch memory (`clutchLocked`). An unlocked clutch locks when the wheel-derived RPM reaches the larger
of engine RPM and the clutch lock RPM; a locked clutch releases when it falls below idle. A clutch
with zero capacity holds no lock. The margin keeps a gap
between locking and releasing at idle, so tire slip recovering after a release cannot relock the
clutch. A new or recovered powertrain applies the same rule to an engine at idle: it starts locked
with the wheel-derived RPM when that RPM reaches the clutch lock RPM, and otherwise slips at idle.

- Locked: engine RPM equals the wheel-derived RPM, and the signed engine torque reaches the wheels with the
  engine's inertia. Engine braking exists only while locked.
- Unlocked: one law advances engine RPM,
  `dRPM/dt = (opening*(curveTorque+frictionTorque) - frictionTorque - clutchTorque) / engineInertia`,
  by forward Euler at the RPM of the step's start. The clutch is a friction element with a fixed
  capacity that no controller changes. It transmits the torque that would keep the engine at
  peak-torque RPM, `clamp(engineTorque - launchGapTorque, 0, clutchCapacity)` with
  `launchGapTorque = (peakTorqueRpm - rpm) / rpmPerTorque`; the engine rises to launch RPM and holds
  there while the excess drives the wheels. An engine above launch RPM comes down through the
  capacity and its friction instead of in one step, so engine speed never jumps and no inertia
  energy is discarded. Wheel torque is `clutchTorque * gearRatio * finalDriveRatio *
drivelineEfficiency` and never negative. The locked clutch has no capacity limit.

While the clutch is locked the engine is rigidly geared to the driven wheels, so its inertia joins the wheel solve.
With `G = gearRatio * finalDriveRatio` of the current gear, `Ie = engineInertia`, `f = frontDriveTorqueFraction` and
`omegaDotF`, `omegaDotR` the wheel angular accelerations of the step's implicit solve:

```text
engineOmegaDot = G * (f*omegaDotF + (1-f)*omegaDotR)
inertiaTorque  = Ie * engineOmegaDot
driveTorque    = engineTorque*G*drivelineEfficiency - inertiaTorque*G
frontDrive     = f*driveTorque,   rearDrive = (1-f)*driveTorque
```

The fixed drive split is a differential whose input turns at the drive-split wheel speed that the wheel-derived RPM
uses, so the wheel pair's inertia matrix is `diag(Ifront, Irear) + Ie*G^2 * [[f^2, f(1-f)], [f(1-f), (1-f)^2]]`. The
reflected inertia passes through the driveline without loss; `drivelineEfficiency` is a loss on the engine's own
torque only. The term is solved inside the same implicit step, never lagged. With one driven wheel (`f` of 0 or 1),
`Ie*G^2` adds to that wheel's inertia, which is exact. Otherwise an outer monotone scalar solve finds the root of the
residual `G*inertiaTorque - Ie*G^2*(f*omegaDotF + (1-f)*omegaDotR)`, which increases with the inertia torque with
slope at least 1. It starts from the substep's last solved value `x0`, 0 at its first, so that a step's result is its
starting state's alone: the root lies between `x0` and `x0` minus the residual there, and Illinois regula falsi
narrows that bracket, bisecting whenever its secant point leaves it, until a residual or the bracket is within 1e-6 N
m or the bracket holds no number inside it. Each trial runs the unchanged front and rear wheel solves. Every
wheel-pair solve uses the same locked inertia: the drive-torque bounds (TCS, nose-up pitch protection, MSR), the
protected pair (ABS, nose-down pitch protection) and all their trials. Unlocked or held, the wheels carry only their
own inertia. A shift while locked keeps the wheel speeds and moves engine RPM to the new ratio; the clutch absorbs the
engine's kinetic-energy difference, which is not modelled as a torque. The body wrench keeps its wheel-inertia terms;
the engine rotor's reaction on the body is not modelled.

While the clutch is at capacity, changing the opening does not change wheel torque, so a
drive-torque upper bound below the capacity may be unreachable. The opening's upper bound is then
0, the smallest opening, which lowers engine speed fastest; the driven wheels may spin briefly (a
chirp) until the engine reaches launch RPM. A bound at or above the capacity does not limit the
opening while unlocked, and no bound limits an opening at which the clutch transmits zero: a bound
at or below zero allows up to the opening that lifts the engine to launch RPM, and at zero capacity
every bound is at or above the capacity.

The one vehicle update takes a hold constraint. A held vehicle, as in a race's READY phase, is constrained
explicitly inside that update: its body and wheels keep their pose and motion and its gear holds, while its
actuators follow the input and its powertrain runs with the step's clutch capacity set to zero, so the clutch
transmits nothing and the engine revs freely with the throttle. Fuel cut and idle holding
still bound the opening, and the effective opening follows the throttle as it does when driving. The next free update
uses the fixed capacity again, so the clutch slips from the engine speed the hold left. The held step is one
function (`updateHeldVehicle`), which reads and writes only the actuators, powertrain, wheel speeds and control
observation; a vehicle's card in focus on the rows revs a vehicle standing at idle through it
([Browser](browser.md#card-rows)).

The idle-holding opening is the opening whose step would land exactly on idle. Idle is therefore
held by torque, not by a clamp on engine speed, and settles without oscillation. A small throttle whose torque cannot exceed friction does not raise engine speed or
move the vehicle. Engine RPM changes continuously except at a ratio change and one bounded case:
locking happens where the wheels reach the engine, except that an engine idling with the wheels
turning it faster locks at the clutch lock RPM, `clutchLockIdleMargin` above idle; slipping starts
from the idle RPM the engine already has. Negative wheel torque is engine braking: signed drive
torque split by the drive fraction like positive drive, protected by MSR rather than by ABS.

The torque curve is five points joined linearly, in this order: A at `idleRpm`, B the knee between A and C,
C the maximum torque, D the maximum power and E at `redlineRpm` ([Calibration](calibration.md#vehicle-values)).
Admission requires exactly five points with finite, strictly increasing RPM and positive finite torques, A at
`idleRpm` and E at `redlineRpm`, C's torque above every other point's, and peak-power RPM equal to D's RPM.
Compilation derives peak-power RPM once as the maximum of `rpm * torque` over the piecewise-linear curve, including
an interior maximum within a segment; since D is below E, peak power lies below redline. `powertrain.displacementCc` lies within 10 to 100 000 cc; `powertrain.cycle` is
exactly 2 or 4 strokes; `powertrain.compressionRatio` is above 1 and at most 50 (`ENGINE_FACT_LIMITS`: where the
powertrain and the engine sound's exhaust kernel stay finite, [Audio](audio.md#observations-and-engine-sounds)). Physics does not read the compression ratio: it describes
the engine, and its engine sound's cylinders read it ([Audio](audio.md#derived-values)).

[Calibration](calibration.md#vehicle-values) owns per-vehicle value authority, value meanings and
running-body assumptions; admission owns structural and domain validation.

## Torque protection

Each mechanics substep runs in one order: the powertrain prepares its step (shift, clutch and
fuel-cut latches, and the opening-to-wheel-torque map at the current engine speed); torque
protection bounds the engine term, the engine's own torque at the wheels, from the tires; the powertrain completes
the step with the effective opening, engine torque and clutch; the wheel pair is solved. Protection never trims
drive torque after the powertrain: the bounds only limit the effective opening, so the wheels receive exactly the
signed engine term `clutchTorque * gearRatio * finalDriveRatio * drivelineEfficiency`, less the locked engine's
inertia torque. Each bound below is found on the delivered total drive and becomes the engine term that delivers it
with the locked engine's inertia; the opening's inverse keeps inverting the engine's own torque.

Wheel slip protection has two sides, each acting when the rule of whoever drives the vehicle asks for it ([Actuators and
steering](#actuators-and-steering)): the drive side, TCS and MSR, which bounds the engine's effective opening, and the
brake side, ABS, which bounds the pedal brake. The player's input drives with the vehicle's `wheelSlip`, every planned
driver with both sides on. They only bound the opening and the pedal brake, so they are an aid on the input side; pitch
protection always acts. TCS, MSR and ABS invert the wheel residual at the peak slip `P = grip*3*mu/c`, along the wheel.
A station's brake against a drive torque is its pedal brake, ABS-limited against that drive where ABS acts, plus its
handbrake (below). Its brake at zero
drive is that brake against zero drive:

- TCS gives each forward-moving driven station an upper drive-torque bound: the net torque that
  reaches maximum rolling speed in the step, plus that station's brake at zero drive.
- MSR gives each driven station moving forward faster than tire v0 a lower drive-torque bound
  (engine braking): the net torque that reaches minimum rolling speed, plus the same brake, capped at zero. The
  brakes take their share first; engine braking gets the rest.

Each total bound is the station bound divided by its fixed drive fraction, taking the tighter
station; one opening drives both axles, so a limit on either axle changes drive to both. Stations
without force are unbounded. ABS limits each pedal brake against the signed drive torque actually
delivered; drive within both bounds never limits the pedal brake below its ABS value at zero drive,
so the bounds stay valid. Low-speed ABS yields to the signed static brake solve. A station off the ground (no load) or on no grip has no
slip to hold, so ABS releases its pedal brake there while it moves; landing, the wheel still turns with the road (a
wheel braked to a stop in the air spun a 1,000 hp drift car on landing over OUTRUN's crests).

The handbrake brakes the rear station alone with its brake's full torque (`maxBrakeTorque`), added after ABS and
outside it, so it can lock the rear wheels where ABS would keep them turning. Nose-down pitch protection scales the
pedal brake alone. A drifting driver pulls it to start a drift where power alone does not spin the rear wheels loose
(DT-11).

Pitch protection keeps the body within `pitchLimitDegrees` (15°) of the road, nose up and nose down,
for both forms. Pitch is the angle of the body's forward axis to the line joining the road points under
the front and rear contacts, positive nose up. Each road point is the heightfield point sampled below
its contact's free suspension reach point, also when that wheel is off the ground, so suspension
attitude is included and grades are not. The pitch rate is the body pitch rate minus the line's
rotation rate, from the two contacts' velocities along the road. Protection is inactive in the air
(neither contact loaded) and when either road point lies outside the coordinate domain; material-free
ground still supplies its heightfield point.

Protection anticipates the limit with a critically damped barrier on the remaining angle `h`:

```text
h'' + 2*w*h' + w^2*h >= 0      w = 6 rad/s
h = limit - pitch (nose up)    h = pitch + limit (nose down)
```

`h''` uses the body pitch acceleration of the integration wrench, every force and moment on the body but the bump
stops' each added once, the treads' push included; the road line's own acceleration is
neglected. The nose-up side is part of the drive-torque bound: with the brake request fixed, it tests
the drive torque the requested opening would deliver (capped by TCS), and if that fails but zero
drive holds, 12 bounded bisections of total drive torque select a feasible sampled lower endpoint;
if zero drive also fails, the bound is zero. The nose-down side acts in the final wheel solve with
the delivered drive torque: a failing brake request bisects one brake scale 12 times, applying ABS
to each trial, and if zero brake also fails, brake torque is zero.
Protection only reduces the opening and the brake; it adds no restoring force, also when a landing
or a step has rotated the body beyond the limit. There `h < 0` and the same inequality applies, so the drive
bound and the brake scale fall, to zero when zero drive or zero brake still fails.

The barrier guarantees one bound: the drive and brake contribution to the body pitch acceleration under the
wrench evaluated at substep start. It does not cover the road line's own acceleration, the bump-stop impulses
applied after the barrier is evaluated (which can change the pitch rate), or discretization error; within those,
pitch can exceed the limit. The bound is a continuous function of the current
state, so it does not chatter near the limit. Torque protection is the same for both forms.

## Actuators and steering

The solver consumes normalized steering and exclusive throttle/brake inputs. Digital input (keys, D-pad,
buttons) and AI requests use finite-rate actuators (`RATE_LIMITED`); positional analog input (touch, stick,
triggers) is `DIRECT` while held, then uses normal release.
Input arbitration is specified in [Browser](browser.md#driving-input).

Steering is a rule of whoever drives the vehicle at the time, not a mechanism of the vehicle or of its model: the rack
is the vehicle's, and the driver's rule says how input moves it. A rule is a reference position and a utilization `X`
(`0 < X <= 1`). The game-wide driving definition's `steeringReference` and `steeringUtilization` are the default rule, the
player's until it chooses its own ([Browser](browser.md#player-record)); the player drives by its rule only while its
own input reaches its vehicle. Every planned driver drives by one rule, the centre reference at 100 %, independent of
its utilization ([Driving and contact](driving-and-contact.md#drivers)). The player's rule changes no vehicle identity,
reference time or pace schedule.
Wheel slip protection belongs to the same rule, each of its two sides, TCS and MSR (`drive`) and ABS (`brake`), its own
choice: the player's input drives with the vehicle's `wheelSlip` (its own, else the game-wide default), and every
planned driver with both sides on, whatever the vehicle's choice ([Torque protection](#torque-protection)); the
vehicle's physics is the same for both.
The vehicle step receives a rule as the lever in metres from its reference position to the front axle, with `X`, and
the torque protection it drives with: that wheel slip protection and the model's pitch limit. The
name becomes a length once, outside physics: `front` (the front wheel) is 0 and `center` (the centre of mass) is
`frontAxle`, the front axle's distance from the centre of mass. Cars and bikes share the rule and its law.

The input decides the front tire's force: input `u` asks the front tire for the fraction `|u|*X` of its lateral bound
at its static load, the same part of the yaw rate the input asks for (`w(u)` below). An input asks the front tire for a
force, not for a part of its bound (K, 2026-11-16). A load that rises under the front wheel does not raise the force
the same input asks, so lifting off in a turn leaves the front tire's force where the input set it. A load that falls
leaves the tire at `X` of the bound it has: the force asked never passes `X` of the bound at the load now (the
auditor's choice). With `N0` the front station's static load and `Ne` the effective load the tire law reads at the
pre-steer front contact (none without a valid tire frame, where the part is `X`), the part of the bound it has now is
`f(u)`. The slip over the peak slip `theta(f)` at which the pure-lateral force is the fraction `f` is the inverse of
`H` ([tire law](#tire-law)):

```text
f(u)     = min(X, |u|*X*N0/Ne)
theta(f) = 1-(1-f)^(1/3)
S(f)     = P*theta(f)          P = grip*3*muFront/c
```

`theta(1) = 1`, so at full input and `X = 1` the slip `S` is the front tire's peak `P`, with `muFront` its grip. `grip`
is the front tires' mean gripFactor, airborne or not, and 1 where the contact has no material (outside the coordinate
domain or on no material), so the angle changes only where the material changes and not at
landing. With the steering actuator `u` in `[-1,1]`, the body's yaw rate `r`, rack bound `M` in `(0, pi/2)`, the
steering low-speed regularization `steeringV0`, gravity `g`, the wheelbase `frontAxle + rearAxle` and the lever `lever`:

```text
slip(u)    = sign(u)*min(M, atan(S(f(u))))
L          = min(M, atan(S(X)))
wGrip      = grip*g*min(X*muFront,muRear)/hypot(bodyForwardSpeed,bodyLateralSpeed,steeringV0)
wRack      = hypot(bodyForwardSpeed,steeringV0)*tan(M-L)/wheelbase
w(u)       = u*min(wGrip, wRack)
lat        = frontLateralSpeed - lever*(r - w(u))
frontSteer = clamp(atan2(lat,hypot(frontForwardSpeed,steeringV0)),-(M-L),M-L) + slip(u)
```

Each speed is a velocity's component along the body's forward or right axis: the body's at its centre of mass, the
front's at the front reach point of the pre-steer front contact observation (its `reachVelocity`). `S` is the tangent
of a slip angle (the tire law's `sy = -vy/U`), so `slip(u)` is that angle: zero at zero input, rising continuously and
monotonically with `|u|` to `L` at full input, and `|frontSteer| <= M` by construction. `L` does not depend on speed.
What widens the angle is the travel-direction term: while the vehicle moves, it turns the travel direction the rack
follows, up to its range `M-L`. With the front reference the front wheel turns through `slip(u)` alone only at
standstill (`L`, 6.7° on dry asphalt at 95 % and 10.6° at 100 %); once the vehicle moves, the turn it starts turns the
front wheel's travel direction, and full input reaches the whole rack (65°) from about 7–9 km/h. With the centre
reference the yaw rate asked for turns it even at standstill: `lat = frontAxle*w(u)`, with `w` the rack's turn at
`steeringV0`, moves the front wheel through 38–52° at 95 % (by vehicle, with its front axle's share of the wheelbase),
and full input reaches the whole rack from about 6.5–8 km/h.

The front wheel is the rule's essence. With `lever = 0`, while the travel direction is within the rack and the speed is
well above `steeringV0`, the tangent of the front tire's slip is `S(f(u))`: zero input leaves the front tire without
slip and input `u` sets it at the fraction `|u|*X` of its lateral bound at its static load, whatever the yaw rate. Since
`w(u)` asks the same fraction of the grip's turn, the steady turn on flat ground meets the yaw rate asked for at every
input, and the yaw-rate term below stays zero there. Scaling the full input's slip `L` by `u` instead would ask more
force than that below full input, the small slip's force being `3*u*theta(X)` against `u*X`: three times as much at
`X = 1` and twice at 95 %. The brush's rounding toward the peak stays for the feel of the limit coming. Measuring from
the front wheel's own travel direction also takes away the front tire's yaw damping, which a fixed steering angle has:
the front tire's slip `frontSteer - beta - frontAxle*r/V` falls as the yaw rate rises. The yaw-rate term
`lever*(r - w(u))` restores that damping against the departure from the turn the input asks for: it turns the direction
the slip is measured from by the lever's lateral speed at the yaw rate's excess. At `lever = frontAxle` it is the
damping a real front wheel has, now measured from the turn asked for rather than from going straight. The term acts only
through the steering angle, never as a force or moment, and its strength is a length, not a gain.

`w(u)` is the yaw rate the input asks for: the fraction `u` of the tightest steady turn the vehicle holds, by definition
on flat ground at constant speed with the static loads, the looser of its grip's turn and its rack's. In the grip's turn
the weaker of the front tire at the fraction `X` of its bound and the rear tire at its whole bound holds the turn: its
lateral acceleration is `grip*g*min(X*muFront, muRear)` (the auditor's choice), at the yaw rate `wGrip`; with a grip
balance of 0 or more it is the front tire's, `X*grip*muFront*g`.
In the rack's turn, with the rear wheel rolling, the front wheel's travel direction stands at `M-L`
(`tan(M-L) = wheelbase*w/bodyForwardSpeed`), so with the slip `L` the front wheel reaches the rack `M`. The grip's turn
is the looser at speed, and in it `r = w(u)` at full input, the term is zero and full input uses the front tire at `X`
whatever the lever. At low speed the rack's turn is the looser, so the input asks for no turn the rack cannot reach.
With `lever = 0` the term vanishes and `w(u)` plays no part.
The term moves the front tire's slip only within the utilization left above `X`: at `X = 1` the front tire is at the
peak and a yaw rate below the one asked for cannot raise its force, while a yaw rate above it still relieves the front
tire.

The front road-wheel angle equals `frontSteer` each substep, computed from the pre-steer state before steering the
front contact; the integration order is unchanged. The previous angle remains in state for the next pre-steer contact
observation, for observations and for the recovery reset to zero.

## Observations

Vehicle state records observations of input, actuators (the steering actuator the front road wheel was set from),
automatic steering, target/actual rack, requested/delivered torques, the clutch lock and transmitted clutch torque, the selected gear and the last shift.
The race copies the product HUD's subset into each competitor observation ([Architecture](architecture.md)). The bike
lean display is
`atan2(lateralAcceleration,g)`, the equilibrium lean of the rider-and-machine centre-of-mass line, shown with
discrete bank images that the sprite set's `bankDegrees` calibrates; physical state contains yaw and pitch. Yaw images
are chosen by the body's yaw as seen along the direction of view ([Architecture](architecture.md#sprites-and-painter)).

Vehicle state holds one read-only tire observation per station, written only by vehicle physics. The last substep of
every update writes it for every vehicle from the accepted wheel solve: contact longitudinal and lateral velocity, wheel
speed and angular speed, dissipated longitudinal and lateral slip power, the sliding power, the utilization, the sliding
fraction and the surface material ID, all zero (surface null) when the contact transmits no force or has no valid tire
frame, and the contact normal load in every case. Spawn starts every value at zero; recovery initializes the loads to
the static axle loads and every other value to zero. Graphics, HUD and sound consume mechanical observations without
contributing forces or alternate mechanical state.

The utilization is how far up the [tire law](#tire-law) the tire is: its force's fraction of its bound before the fall
past the peak, `hypot(fx,fy)/(Ne*gripFactor*mu)/D` with the solve's `D`, which is `H`: 1 at and past the peak whatever
the sliding ratio. A tire sliding past the peak therefore reads as saturated, as it is, though its force
has fallen.

The sliding fraction `slidingFraction` is the part of the contact that slides, `min(1, theta)` with the accepted solve's
`theta`: 0 rolling without slip, 1 at and past the peak. The HUD's tire gauge shows it
([HUD design sources](image-assets.md#hud-design-sources)).

The sliding power `slidingPower` is the slip power beyond the [tire law](#tire-law)'s peak:

```text
slidingPower = (longitudinalPower + lateralPower) * max(0, 1 - 1/theta)
```

It is the force times the slip speed beyond the peak's along the slip's own direction (the peak at `theta = 1`): zero
before the peak and at it, where the torque protections hold a tire, and approaching the whole slip power as the slip
grows. It reads the accepted solve's `theta` rather than the utilization, whose `hypot` need not reach exactly 1 where
a protection holds the tire. Physics does not read it; the competitor observations copy it with the other tire
observations.

`grounds` holds each tire's ground as its contact found it, one tire's or a track's left and right: its place across
(`lateral`), its material, its tread and the mass of its tread's layer it pushes aside (`pushedMass`, kg/s,
[Treads](courses.md#treads)). What a tire throws ([Puffs](puffs.md#throwing)) reads it, so nothing flies
from a ground the tire did not stand on. It is empty while the contact transmits no force.

## Material, vehicle and driving documents

This section owns the Surface Material format. `content/materials/surface.json` stores the single
`superoutride.surface-materials` document: `format`, `version` and an ordered,
nonempty `materials` array. Each material has a filename-safe `id`
(unique in the document), a `gripFactor` from 0.01 to 2 and a `rollingResistance` from 0 to 1, and, for a
material a tire pushes aside where it lies as a tread, its layer `tread`: a positive `depth` up to 1 m and a positive
`density` up to 10,000 kg/m³ ([Treads](courses.md#treads)). The ranges (`SURFACE_MATERIAL_RANGES`) hold
every ground there is, and within them no tire's force leaves the numbers its solver holds.
The material catalog is the only set of material IDs, and the set is open: IDs are content data, not a
TypeScript enum, and adding one needs no course or physics code change; the
[surface-sound document](tire-audio.md#surface-sounds) must also have the ID. No physics code or tool requires a particular ID.
The format carries physical values only; tire effects will be declared on the appearance side when they
are implemented.
The content layer's `compileSurfaceMaterials` admits it once from the build's file or delivery's manifest entry: exactly one
document, named `surface`. It publishes one immutable catalog. Course compilation resolves Strip material IDs through that catalog;
runtime physics receives the resolved object or `null`, never a fixed material enum.

A vehicle is one folder, `content/vehicles/<ID>/`, named by its ID, and holds what is its own under fixed names:
`listing.json` always, and any of `mechanics.json`, `sound.json` ([Audio](audio.md#observations-and-engine-sounds)) and
`pictures.json`, its sprite set's recipe
([Image assets](image-assets.md#what-each-set-is-made-from)). Any other file there is refused, and so is a folder
without a listing. No file repeats the ID.

The listing is a `superoutride.vehicle-listing` document: everything players see or hear of the vehicle, and
what it is made of, its mechanics, its sprite set and its engine sound. A saved listing gives `mechanics` or `sound`
only where they are another vehicle's, by that vehicle's ID, and naming its own is refused; the build delivers it with
both. The mechanics, a `superoutride.vehicle-mechanics` document,
are a physical vehicle's description — the values vehicle physics reads and its overall dimensions. Several listings
may name one mechanics document, as a police car and its car do: the vehicles then drive the same mechanics, and a
change to the document is a change to each of them. A `mechanics.json` may instead be a
tune, a `superoutride.vehicle-tune` document: its `base`, the ID of a complete mechanics document (not
another tune, so a tune is one step from what it changes), and any of the values a tune may give of its own, `wheelSlip`,
`tire` and `rearBrakeTorqueMax` whole and of its `powertrain` `finalDriveRatio` and `torqueCurve`; any other field is
rejected (`unsupported_feature`), as is a base that is absent (`unresolved_reference` at `/base`) or a tune
(`invalid_value` at `/base`). The build makes a tune complete: its base's values with the tune's in their place,
admitted as a mechanics document under the tune's ID and delivered so, in the mechanics' own field order; the game
never reads a tune. A change to the base is therefore a change to its tunes wherever they give nothing of their own;
mechanics that are to differ from the base in more than a tune's values are a complete document of their own. A DEV
export of a tune's vehicle is its complete document. A value belongs to the mechanics document when it describes
the physical vehicle and to the listing otherwise; `form` and the metadata's `physicsAnchor` therefore
belong to the listing. `content/driving/default.json` stores the sole `superoutride.driving-definition`.
A material, vehicle or driving document's only identifier is its file name without `.json`, which is
also its manifest ID; the documents carry none. The content layer's `compileVehicleDefinitions` admits
the catalog from the build's files or delivery's manifest entries alike: exactly one driving definition,
named `default`, and at least one vehicle. Each listing is a vehicle, its identifier the compiled vehicle ID, and
drives the mechanics document its `mechanics` names (`unresolved_reference` at `/mechanics` for none); a mechanics
document no listing names is rejected (`unresolved_reference` at its root); selection orders are unique. A listing naming gears names each of
its mechanics' gears (`invalid_value` at `/visuals/gearNames`; a DEV retune of the mechanics, at
`/powertrain/gearRatios`), and its engine kind takes its mechanics' powertrain `cycle`: 4 for `4-stroke`, 2 for
`2-stroke` and `rotary` (`invalid_value` at `/metadata/engineKind`; a DEV retune, at `/powertrain/cycle`). The kind
is the engine's own; physics reads the cycle alone.
[Calibration](calibration.md) owns tuning meanings and units. Document admission in
`vehicle/definition-document.ts` publishes detached, deeply immutable source and compiled products. A compiled
vehicle definition publishes each fact once: its two admitted documents (`mechanics` and `listing`, from which form
and metadata are read), the vehicle the mechanics compile to (`compiledVehicle`), and what the listing's IDs name (the
sprite set's facts `spriteSet`, its ID, color names and bank count, whose pictures are read by that ID where drawn, the HUD picture `steeringPicture` and the engine sound `sound`).

| Mechanics field     | Contract                                                                                                                                                                                      |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format`, `version` | `superoutride.vehicle-mechanics`, `8`                                                                                                                                                         |
| `wheelSlip`         | Optional: the vehicle's own wheel slip protection, `drive` (TCS and MSR) and `brake` (ABS), both boolean; absent, the driving definition's                                                    |
| `tire`              | Optional: the vehicle's own tire, all three values (grip/stiffness/slidingRatio) in the driving definition's domains, compiled once at admission; absent, the driving definition's whole tire |
| `gripBalance`       | Optional: the vehicle's grip balance `b`, finite with `-0.5 < b < 0.5`: front grip `mu*(1-b)`, rear `mu*(1+b)`; absent, 0                                                                     |
| Remaining fields    | All other `VehicleDefinition` fields except `id`, including `powertrain`, at the root                                                                                                         |

| Listing field       | Contract                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format`, `version` | `superoutride.vehicle-listing`, `8`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `form`              | `car` or `bike`; selects sprite bank dimensions and form-specific displays; physics does not read it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `selectionOrder`    | Positive safe integer, unique across the catalog; ascending selection order independent of filenames and manifest order                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `mechanics`         | ID of the vehicle whose mechanics document it drives; saved only where that is another vehicle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `visuals`           | `spriteSet` names a vehicle sprite set; `palette` names its default color; `steeringPicture` names the HUD's steering picture ([Image assets](image-assets.md#text-tiles)); `colorNames` names every color of the set for display, its period paint name (`GUARDS RED`), 1 to 24 of `A`–`Z`, digits, space and `.'&/-`; presentation only, as records and settings keep color IDs; optional `gearNames` names each forward gear, lowest first, by one segment character (`SEGMENT_CHARACTERS`: a digit, `L`, `H`, `G` or `o`), which the HUD's gear digit, the card's GEARS and DRIVETRAIN show in place of the gear's number; absent, numbers                                                                                                             |
| `sound`             | ID of the vehicle whose engine sound it has; saved only where that is another vehicle ([Audio](audio.md#observations-and-engine-sounds))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `metadata`          | Required manufacturer, model and period strings; engine, 1 to 4 characters of layout and cylinders (`F12`, `V8`); engineKind, `4-stroke`, `2-stroke` or `rotary` (K, 2026-11-20: what the card shows, not the mechanics' `cycle`); officialLabel (null or a string); selectedSpecification string array; physicsAnchor (modelYear/market). Every metadata string is text the text tiles draw (`TEXT_CHARACTERS`: printable ASCII and the marks); each is admitted as far as the screen's fields hold it ([`TEXT_FIELDS`](../../src/image/text-fields.ts)): the manufacturer, a space and the model in 39 characters (a message's speaker), the period in 38 (the attract demo's words), the model year in 4 and the official label in 14 (the card's line) |

A listing's words are English as English-speaking enthusiasts say them (K, 2026-12-19). The name a player sees is
`manufacturer` and `model`, the maker's own name for the model in its period (`Supra Turbo`, `Sedan deVille`). A
vehicle that is this project's own specification of a real model, rather than one the maker built, adds one suffix to
the model, `<purpose> SPEC`: `DRIFT SPEC` for a car tuned for its drift driver, `ARCADE SPEC` for a car set up
to an arcade original's rules (two gears, exploding on contact). A police car adds `Police Car`. Each specification
entry is a plain phrase of what the vehicle is (`5MT`, `SHAFT DRIVE`, `EXPLODES ON CONTACT`), never where a value came
from, and the market is where the vehicle was sold, `Europe` or `US` ([Markets](../vehicles/README.md#markets)), or a racing
vehicle's setup (`1976 setup`). A color is its
period paint name; a color this project made is a plain color word (`RED`), and two colors of one vehicle never share
a name. Vehicle IDs are not names: they stay as authored, since records and settings keep them.

Vehicle numerical domains and cross-field relationships are those of vehicle, suspension and
powertrain compilation: positive mass/inertia/geometry, finite nonnegative brakes/drag/damping,
front drive fraction in [0,1], feasible static suspension compression, a vehicle that stands on its springs, and ordered gear/torque data, with 1 to 9 forward
gears, each one digit on the HUD.

Each is checked once, where what it reads is first known, and nothing later checks it again:

| Checked                                       | What is held                                                                                                                                                                                                    | Where                                          |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| The mechanics document                        | Each field's domain; stations inside the body; [it stands on its springs](#suspension); its top gear's speed and its reach within the product's bounds; its [powertrain](#wheel-and-powertrain)'s own relations | `compileVehicle`                               |
| The listing with the mechanics and the images | Gear names, the engine kind's `cycle`, the sprite set, its colors and its banks                                                                                                                                 | `compileVehicleDefinitions`, listing admission |
| The vehicle at the race's fixed step          | [Suspension stability](#suspension-stability)                                                                                                                                                                   | `createVehicleModel`                           |
| The driving definition at that step           | [Body contact stability](#body-contact-stability)                                                                                                                                                               | Run resolution                                 |

A vehicle's top-gear redline road speed, `redlineRpm * 2π/60 / (top gear ratio * finalDriveRatio)` times the
larger rolling radius among its driven wheels (front when the front drive fraction is above 0, rear when it is
below 1), must not exceed the product's vehicle speed bound `MAXIMUM_VEHICLE_SPEED`, 240 m/s; a violation
points to the top gear's `powertrain/gearRatios` element. A vehicle's reach must not exceed the product's vehicle
reach bound `MAXIMUM_VEHICLE_REACH`, 4 m, which the course layer owns and from which the Section lateral domain extends
([Architecture](architecture.md#plan-authority)); a violation points to `overallLength`.
`overallLength`, `overallWidth` and `overallHeight` are the body's overall dimensions in metres, positive and
finite. The body, the `overallLength` by `overallWidth` rectangle centred on the vehicle centre, must contain both
contact stations (`overallLength / 2 >= max(frontAxle, rearAxle)`); its reach is that rectangle's half diagonal. The
vehicle's footprint is the square of its overall width (`footprint`), centred on its route position and laid along the
road; it does not turn with the vehicle. Physics does not read the dimensions. The race reads the footprint and
`overallHeight`, the height of its contact range ([Driving and contact](driving-and-contact.md#body-contact)), and
nothing in the race reads `overallLength`, which stays the vehicle's recorded size and bounds its reach and stations.
A body that does not contain both contact stations points to `overallLength`. The compiled vehicle publishes the three
dimensions and its derived `reach` and `footprint`.
`frontTrack` and `rearTrack` are the distances in metres between the left and right tire centres at the front and rear
axles, finite and in [0, `overallWidth`]; a single-track vehicle's are 0. Physics reads them as where each tire stands
(each station's `track`); the compiled vehicle publishes them.

The driving document has `format`, `version` and the current `DrivingDefinition`
fields: `maxRoadWheelSteerDegrees`,
`steeringTraversalSeconds`, `fuelCutEnterRedlineRatio` and `fuelCutClearRedlineRatio` with
1 < clear < enter, positive
`idleFrictionMeanEffectivePressureBar` and `redlineFrictionMeanEffectivePressureBar`,
`drivelineEfficiency` in (0,1], positive `engineInertiaKilogramSquareMetersPerLitre`, positive
`clutchLockIdleMargin`, `clutchCapacityFactor` above 1,
`pitchLimitDegrees` in (0,45], `throttle`
and `brake` (each applySeconds/releaseSeconds),
`wheelSlip` (drive/brake, both boolean), `tire` (grip/stiffness/slidingRatio), `tireLoadSensitivity`,
`roles` (`rival`: utilization/leastUtilization/mostUtilization/spanMeters/responseSeconds, with 0 < least ≤ utilization
≤ most ≤ 1 and a positive finite span and response time; `standard` and `traffic`: utilization in (0,1]) and
`bodyContact`
(frequencyHertz/dampingRatio, both positive and finite, and barrierFriction, finite and at least 0). `roles` drives no
vehicle mechanics: drivers read it ([Driver roles](driving-and-contact.md#driver-roles)). `bodyContact` is the
[body contact](#body-contact) spring-damper. Vehicle models do not carry it: a run reads it once, from the run's driving
definition, and admits its stability at the race's fixed step. Angles are degrees, traversal times are seconds,
pressures are bar, inertia is kg m² per litre, and tire, fuel-cut and efficiency values are dimensionless. Require
0 < offset < maximum < 90 degrees, positive finite actuator rates and finite pressures in pascals after conversion, positive finite
tire grip and stiffness, 0 < slidingRatio ≤ 1 and 0 ≤ tireLoadSensitivity < 1. A document that gives a tire any
other value (the earlier gripX, peakSlipX, gripY, peakSlipY, knee or loadSensitivity among them) is not admitted.
Later game-wide launch and pitch rules extend this same document rather than creating separate
assist configuration files.

Both readers reject missing required fields, unknown fields, wrong shapes, unsupported formats/versions,
invalid domains and unresolved sound IDs; results and diagnostics follow the
[admission contract](architecture.md#content-admission-toolkit). Domain errors identify a field
or an array element, never a containing document record. Mechanics reports slash-separated paths
relative to the definition it receives, without a leading slash (for example `mass` or
`powertrain/gearRatios/2`). Nested compilers prepend their own field or map derived inputs back to
authored fields: station fields map to front/rear suspension fields, static load to `mass`, actuator
rates to traversal seconds and steering radians to degree fields; tire values are their own fields. A
nonrepresentable static compression points
to ride frequency; otherwise a travel not beyond the static compression points to the travel field.
Relationships identify an actionable field and name related inputs: gear ordering points to the
violating element, the point count and the idle and redline ends to `torqueCurve`, a point
whose torque reaches C's to that element's `torqueNewtonMeters`, and a peak-power RPM other than D's to
`torqueCurve/3/rpm`.
Only `definition-document.ts` converts these relative paths into document JSON Pointers (through
`admitDomain`) with the document filename; mechanics paths start at the mechanics document's root
(for example `/mass`). Driving paths start at the
driving document's fields. Unsupported earlier versions have no migration reader.
Nested arrays and records are
copied and frozen, including powertrain gears/curve points, metadata, a vehicle's own tire and the driving tire/pedals.
The shared vehicle loader verifies manifest SHA-256 before decoding and admission, checks
selection-order uniqueness, then exposes the sorted immutable
collection. Surface-material diagnostics likewise carry the source document and exact JSON Pointer;
course references to unknown material IDs report the authored Strip `/material` path.

Listing admission receives the sprite sets' facts with the listing document. It resolves the
named set and the default color for every image once. Cars require exactly one bank image per yaw;
bikes require an odd bank count of at least three, including neutral. Image admission guarantees
one to eight named color choices across the set and one shared brake-lamp off/on declaration
for reserved slot 15. Image colors omit that reserved slot.
Unresolved set/color and incompatible bank dimensions produce listing-document diagnostics;
malformed library/set declarations identify the image document. Consumers receive the set's facts.
