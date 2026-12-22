# Calibration values

These tables describe the authored settings. [Vehicle physics](vehicle-physics.md),
[Audio](audio.md) and [Tire audio](tire-audio.md) define their models;
[Browser](browser.md#dev-controls) defines the controls.

## Vehicle settings

The [game-wide driving definition](../content/driving/default.json) is the sole value authority
for cars and bikes in browser, race and tools, except that a vehicle's mechanics document may give its own tire and
`wheelSlip`. The table documents that definition; it does not supply another set of defaults. The immutable record contains only authored numbers and choices,
stored as versioned JSON. Derived radians, actuator rates and tire coefficients belong to admission.
The [vehicles' mechanics documents](../content/vehicles/) contain the per-vehicle mechanical data.

DEV tunes the author-facing values below in their saved units; each grid wraps at its ends. A grid only places
steps and never rejects a driving definition.

| Group      | Key   | Definition field                            | Meaning                                      | Default | DEV range / step       |
| ---------- | ----- | ------------------------------------------- | -------------------------------------------- | ------- | ---------------------- |
| Steering   | M     | `maxRoadWheelSteerDegrees`                  | Mechanical road-wheel rack bound             | 65°     | 50–80° / 5°            |
| Steering   | ACT   | `steeringTraversalSeconds`                  | Symmetric normalized steering traversal time | 0.30 s  | 0.20–0.40 s / 0.025 s  |
| Pedals     | THR+  | `throttle.applySeconds`                     | Throttle apply time                          | 0.25 s  | 0.05–0.50 s / 0.025 s  |
| Pedals     | THR-  | `throttle.releaseSeconds`                   | Throttle release time                        | 0.125 s | 0.025–0.50 s / 0.025 s |
| Pedals     | BRK+  | `brake.applySeconds`                        | Brake apply time                             | 0.15 s  | 0.05–0.50 s / 0.025 s  |
| Pedals     | BRK-  | `brake.releaseSeconds`                      | Brake release time                           | 0.10 s  | 0.025–0.50 s / 0.025 s |
| Tires¹     | G     | `tire.grip`                                 | Tire grip, the force bound over the load     | 2.5     | 0.5–4 / 0.05           |
| Tires¹     | C     | `tire.stiffness`                            | Force over the load at unit slip             | 40      | 10–150 / 1             |
| Tires¹     | SR    | `tire.slidingRatio`                         | Force far past the peak, × the peak force    | 1       | 0.50–1.00 / 0.01       |
| Tires      | LS    | `tireLoadSensitivity`                       | Tire force's sublinearity in load (r)        | 0.15    | 0.00–0.50 / 0.01       |
| Tires²     | BAL   | `gripBalance` (mechanics)                   | Front grip × (1 − BAL), rear × (1 + BAL)     | 0       | −0.10–+0.20 / 0.01     |
| Powertrain | FMEP0 | `idleFrictionMeanEffectivePressureBar`      | Friction mean effective pressure at idle     | 1.0 bar | 0.5–3.0 bar / 0.1 bar  |
| Powertrain | FMEP1 | `redlineFrictionMeanEffectivePressureBar`   | Friction mean effective pressure at redline  | 2.5 bar | 1.0–5.0 bar / 0.1 bar  |
| Powertrain | J     | `engineInertiaKilogramSquareMetersPerLitre` | Engine inertia per litre (kg m²/L)           | 0.04    | 0.010–0.100 / 0.005    |
| Powertrain | ETA   | `drivelineEfficiency`                       | Driveline efficiency                         | 0.90    | 0.70–1.00 / 0.01       |
| Powertrain | CLU   | `clutchCapacityFactor`                      | Clutch capacity × maximum curve torque       | 1.5     | 1.1–3.0 / 0.1          |
| Rivals     | ULVL  | `roles.rival.utilization`                   | Rival utilization level with the player      | 0.85    | 0.30–1.00 / 0.01       |
| Rivals     | UMIN  | `roles.rival.leastUtilization`              | Rival utilization at the span ahead          | 0.70    | 0.30–1.00 / 0.01       |
| Rivals     | UMAX  | `roles.rival.mostUtilization`               | Rival utilization at the span behind         | 0.98    | 0.30–1.00 / 0.01       |
| Rivals     | SPAN  | `roles.rival.spanMeters`                    | Lead at which a rival's target is a bound    | 200 m   | 20–1000 m / 10 m       |
| Rivals     | RESP  | `roles.rival.responseSeconds`               | Rival utilization response time constant     | 6.0 s   | 0.5–30.0 s / 0.5 s     |
| Contact    | BCF   | `bodyContact.frequencyHertz`                | Body contact natural frequency (Hz)          | 3.0 Hz  | 1.0–6.0 Hz / 0.5 Hz    |
| Contact    | BCZ   | `bodyContact.dampingRatio`                  | Body contact damping ratio                   | 1.0     | 0.2–1.5 / 0.1          |
| Contact    | BWF   | `bodyContact.barrierFriction`               | Wall friction, as a fraction of the push     | 0.30    | 0.00–1.00 / 0.05       |
| Assists¹   | —     | `wheelSlip.drive`                           | TCS and MSR with the player's input          | on      | on / off               |
| Assists¹   | —     | `wheelSlip.brake`                           | ABS with the player's input                  | on      | on / off               |

¹ `wheelSlip` is the protection the player's input drives with, each side its own switch; planned drivers always drive
with both sides on ([Vehicle physics](vehicle-physics.md#actuators-and-steering)). The driving definition's tire and `wheelSlip` are the
game-wide defaults: they serve every vehicle whose
[mechanics document](vehicle-physics.md#material-vehicle-and-driving-documents) does not give its own `tire` (all three
values) or `wheelSlip` (both sides); a vehicle that gives one uses its own. They are not difficulty or player choices. A vehicle on
the defaults follows the game-wide tuning, its identity changing with the driving definition's. The load sensitivity
LS is the game's, not a tire's (K, 2026-11-16): every vehicle reads the driving definition's, and no mechanics document
gives one.

² BAL is the player vehicle's grip balance in its mechanics document, whatever owns its tire; DEV writes it there.
Every vehicle's is 0 until K sets it in DEV; a rear grip below the front's (BAL below 0) is for a vehicle built to
slide its rear (K, 2026-11-16).

`fuelCutEnterRedlineRatio` (1.05), `fuelCutClearRedlineRatio` (1.03) and `clutchLockIdleMargin` (0.02) set the
latches' thresholds and keep them from chattering; they are edited only in the file.
`steeringReference` (`center`; `front` or `center`) and `steeringUtilization` (0.95, in `(0, 1]`) are the default
steering rule, a driver's rule rather than a vehicle value ([Vehicle physics](vehicle-physics.md#actuators-and-steering));
DEV does not tune them, so they too are edited only in the file.

C is a force over the load per unit of the dimensionless slip (across the wheel, per radian of small slip angle). The
peak slip `3*G/C` is not a value of its own: the defaults put it at 0.1875 on unit grip under the
[tire law](vehicle-physics.md#tire-law). Full steering input sets the front tire's pure-lateral slip at which its lateral force reaches the fraction X of its
bound at its static load on the material under the front wheel (at X = 100%, the peak), and never more than X of the
bound at its load now (K, 2026-11-16), measured from the front wheel's travel
direction turned back by the steering rule's lever times the yaw rate's departure from the steady turn asked for. The
travel direction has the rest of the rack, `M` minus that slip angle ([Vehicle physics](vehicle-physics.md#actuators-and-steering)); neither angle is an
authored value. The [DEV tuning registry](../src/shell/driving-tuning.ts) owns only these choices and
step positions. From any finite value, + moves to the smallest grid value above it and − to the largest below
it, wrapping from the last grid value to the first and back, also from outside the range; values off the grid are
shown exactly. A DEV adjustment steps the
player's tuned driving definition, or, for TIRES and the wheel slip switches of a vehicle whose mechanics document gives
its own tire or `wheelSlip`, the player's tuned mechanics document, as its model uses them; it admits the stepped
document with that document's compiler (a rejected candidate leaves both documents unchanged) and rebuilds the run
around a run vehicle of the tuned documents ([Browser](browser.md#dev-controls)).

Tuned values reach the product only through the definition files. DEV EXPORT downloads the tuned
driving source document as `default.json` and the selected vehicle's tuned mechanics source document as
`<vehicle id>.json`, written from the admitted documents, never from runtime values. Both use the
saved layout of [`formatSavedJson`](../src/content/saved-json.ts), which Prettier leaves unchanged: admission's field
order, two-space indentation, 120 columns, a below-root value on one line when it fits unless it is an object holding
more than primitives or an array Prettier always breaks, otherwise one entry per line with an array of numbers filling
each line, and JSON's own number and string spelling. The files in
`content/driving/` and the vehicles' `mechanics.json` are kept in that layout, so an untuned export is
byte-identical to its content file, a tune's excepted: its export is the complete document the build makes of it.
To adopt tuned values, replace `content/driving/default.json` (or a mechanics file; a tune's, with the values it
gives) with the export and rebuild; admission, identity and generated references follow
the new file. Tires are dimensionless
coefficients per unit normal load; one set serves both stations of a vehicle, the vehicle's own or the game-wide
default. Driving assists are not difficulty controls.

The same definition selects the default `wheelSlip`, both sides on: `drive` (TCS and MSR) and `brake` (ABS), which a
vehicle's own `wheelSlip` replaces whole. TCS, MSR (engine-braking slip) and the nose-up side of pitch protection act only through the
engine's effective opening; ABS and the nose-down side of pitch protection act on the pedal brake. The
driver's throttle actuator keeps its traversal time as the requested opening, and the opening's
bounds take effect within each mechanics substep. Drive is split by the fixed front drive fraction,
so a bound from either axle changes drive to both.
Throttle traversal is 0.25 s apply / 0.125 s release; brake traversal is 0.15 s apply / 0.10 s release.
Rates are their reciprocals. The fuel-cut ratios are dimensionless: fuel cuts above 1.05 times redline
and returns at 1.03 times redline. Engine friction uses provisional game-wide friction mean effective
pressures of 1.0 bar at idle (`idleFrictionMeanEffectivePressureBar`) and 2.5 bar at redline
(`redlineFrictionMeanEffectivePressureBar`), linear in RPM between them and held outside that range;
a 4-stroke engine's friction torque is `FMEP * displacement / (4*pi)` and a 2-stroke engine's is
`FMEP * displacement / (2*pi)`. `drivelineEfficiency=0.9` applies to every vehicle and to positive
and negative engine torque alike. `engineInertiaKilogramSquareMetersPerLitre=0.04` gives each engine
a rotor inertia of 0.04 kg m² per litre of displacement. A slipping clutch locks when the
wheel-derived RPM reaches engine speed and at least `clutchLockIdleMargin=0.02` above idle, and a
locked clutch slips below idle; the curve's peak-torque RPM limits a slipping engine.
`clutchCapacityFactor=1.5` sets the slipping clutch's fixed capacity to 1.5 times the curve's
maximum torque; it must exceed 1 so an ordinary launch transmits the full engine torque. None of these
is a vehicle value. `pitchLimitDegrees=15` is the game-wide pitch protection limit, nose up and nose
down, for both forms, against the road line under the wheels
([Vehicle physics](vehicle-physics.md#torque-protection)); it is edited only in the file. Torque
protection is the same for both forms.
The tire and steering low-speed regularizations and the pitch barrier's frequency are engine values the author chose
([Vehicle physics](vehicle-physics.md)); DEV does not tune them.
`bodyContact` is the spring-damper of every body contact: between two vehicles whose footprints overlap
([Vehicle physics](vehicle-physics.md#body-contact)), and against course limits and roadside objects: `frequencyHertz` is the natural frequency of the pair's
relative motion in hertz, independent of the masses because the force scales with the pair's reduced mass, and
`dampingRatio` is dimensionless (1 is critical damping: no rebound). Every DEV grid point is stable at the 1/60 s step.
`barrierFriction` is the dimensionless ratio of the friction along a course limit to its push (0.3 is a
provisional value, to be judged on devices).

The full driving source document participates in vehicle identity for reference times and time budgets.

A driver's utilization is the fraction of its tires' friction ellipses it plans to use, with no other factor: it scales
the lateral and longitudinal semi-axes of every axle alike, and the brake torques, so it acts on cornering, braking and
acceleration alike; at 1 the plan corners at the limit itself (K, 2026-11-12). It plans speed alone: a planned driver steers by its driving style's one rule, a grip driver by CENTER at
100 % ([Drivers](content-and-gameplay.md#drivers)), and a drift driver plans the corners it drifts on its tires' sliding
force ([Drift style](content-and-gameplay.md#drift-style)). A vehicle's speed cap
is its steady speed on a level straight of unit grip without rolling resistance, at full utilization.

The roles' utilizations are the driving definition's `roles` ([Driver roles](content-and-gameplay.md#driver-roles)):
a rival's follows the player within the five DEV values above, the standard driver's is 0.90 (`roles.standard`) and
traffic's 0.75 (`roles.traffic`).

| Setting            | Value | Meaning                                                               |
| ------------------ | ----- | --------------------------------------------------------------------- |
| Following time     | 1.5 s | Drivers' following time (`CONDUCT.followSeconds`)                     |
| Stop gap           | 2 m   | Left behind the vehicle ahead when both stand (`CONDUCT.stopGap`)     |
| Terminal clearance | 2 m   | Left before a terminal at a stop (`PLANNED_DRIVER.terminalClearance`) |

The rules among vehicles read the following time and the stop gap
([Content and gameplay](content-and-gameplay.md#drivers)).

A driver's rules are two. The driving rule is how a vehicle drives by itself: planning, pedals, steering, stopping,
the safety net and replanning. `PLANNED_DRIVER` holds its values and nothing else. The rules among vehicles are how it
drives with the others: a driver of the racing line by its way, one that keeps lanes by the gap to the vehicle ahead and
merging. They
read a driver only through its terms (`DriverTerms`: its lookahead, the speed its plan allows before an end, and its
steering path and reach), hand it the vehicle ahead as an end of its plan, and keep their values in two records,
[`WAY`](../src/race/way.ts) and [`CONDUCT`](../src/race/lane-following.ts).

`DRIFT_DRIVER.version` identifies the drift style ([Drift style](content-and-gameplay.md#drift-style)): its values
([`DRIFT_DRIVER`](../src/race/drift-driving.ts)) and the drift law that reads them, apart from the planned driver's,
whose plan and path following it shares. It rises by one with every change that alters a drift driver's input for the
same vehicle state and observations, and with every field added to or removed from the record. It is 8: a slide starting under grip driving lifts the brake as it lifts the throttle (7, which also drifted up to 162 km/h and held a front-driven car's handbrake 12° short, drove DRIFT SPEC on the game's grip of 2.5 and went with it); a vehicle with no drive to the rear holds its angle with the handbrake; a gear drifts up to the speed at which its band holds a 40° steady drift, and never past 130 km/h; past
the asked angle the front adds no more than the steady drift's share, and beyond its slack the throttle lifts; a drift
comes in hot, `entryOver` over a steady drift's lateral acceleration (DT-7's 1 was never merged). No reference run drives the drift style. Its values are author values, each one's meaning written beside
it.

`PLANNED_DRIVER.version` identifies the driving rule: the record's values and the law that reads them. It rises by one
with every change that alters a driver's input for the same vehicle state and the same end, whether the change is to a
value or to that law, and with every field added to or removed from the record; a change that leaves every input the
same keeps it. The reference driver's record, part of the reference run's and the racing line's procedure records,
contains it. It is 12: no speed holds a curved path where the ground lifts the vehicle off, so a crest's cornering limit is the
smaller of the grip limit and the speed at which the load reaches 0 (Stage AU-4); a plan's cornering speeds are cached
by every input they are computed from, so a plan at a place no longer depends on what its workspace read before; the plan corners at the driver's utilization of the limit itself, with no margin and no capacity
correction; every node of the plan, the speed now included, keeps within the driver's speed cap (K, 2026-12-02); a driver whose vehicle has stood 2 s (`standingSeconds`, K's, 2026-11-13) or has not passed its farthest
point for 10 s (`progressSeconds`, K's, 2026-11-15) asks for the player's manual recovery; and a driver plans once in
three of its steps, driving its held plan between.

The rules among vehicles have no version and are no part of any measured product's identity: no measurement reads
them, since measurements drive one vehicle alone (K, 2026-12-02). Changing `CONDUCT` changes drivers' inputs in a
field, never a racing line or a reference time.

The driving rule is the vehicle's: a vehicle is driven by one driving rule only. Vehicles that a later driving rule
drives (DRIFT SPEC, for its drift driver) are kept out of every AI-driven measurement, so `PLANNED_DRIVER` remains the
one driving rule in measured identity (K, 2026-12-02).

The driving rule's other values ([`PLANNED_DRIVER`](../src/race/planned-driver.ts)) and the rules among vehicles'
([`CONDUCT`](../src/race/lane-following.ts)) are author values: chosen by the implementer, neither derived from a
model nor DEV settings; each one's meaning is written beside it. Among them are the path-following error's natural
frequency, 1.2 rad/s, and damping ratio, 0.8; the pedals' speed-closing time, 0.5 s, and the stopping response time,
0.45 s; the step the plan reads utilization in, 0.01; and the steps from one plan to the next, 3 (K, 2026-11-13); and
among the rules', an offset change's least blend distance, 30 m, and the offset's resolution, 0.25 m.

## Camera settings

The [camera definition](../src/view/camera-definition.ts) holds the camera's values; DEV camera controls replace
the camera height, the horizon row and the height frequency for the session without saving, and a reload restores them.
The focal length (240 px), the critically damped height spring and the yaw limit (45° about the road heading at the car, taken at once) are fixed; what the yaw follows is the
player's setting ([Architecture](architecture.md#camera-and-fixed-metric)). The camera height is measured above the
player's base point with a level body; the player's base point stands `f*h/D_cam` rows below the horizon (80 at 2 m,
60 at 1.5 m, 40 at 1 m) and its size does not change. The horizon row moves the whole view up or down the screen, the
background with it; [Image assets](image-assets.md#infinite-tiled-background) owns how the background maps to the
screen.

| Setting          | Value | DEV choices                   | Meaning                                           |
| ---------------- | ----- | ----------------------------- | ------------------------------------------------- |
| Camera height    | 2 m   | 1, 1.5, 2 m                   | Height above the player's base point, level body  |
| Horizon row      | 120   | 60, 70, 80, 90, 100, 110, 120 | The horizon's screen row with a level body        |
| Height frequency | 2 Hz  | 0.5, 1, 2, 3, 5, 10 Hz        | Natural frequency of the sprung base point height |

## Vehicle values

The mechanics documents and listings in [the vehicles' folders](../content/vehicles/) are the
sole authority for per-vehicle values. A mechanics document may give the vehicle its own tire and `wheelSlip` in place
of the game-wide defaults ([Vehicle settings](#vehicle-settings)). A DRIFT SPEC vehicle's mechanics are a tune of a
vehicle's in the catalog ([Material, vehicle and driving documents](vehicle-physics.md#material-vehicle-and-driving-documents)),
which gives its tire, wheel slip protection, rear brake, final drive and torque curve and takes the rest from its base
(K, 2026-12-18): `Z31_DRIFT_TUNED` from `NISSAN_300ZX_TURBO_1984`, `A70_DRIFT_TUNED` from
`TOYOTA_SUPRA_TURBO_1987` and `FC3S_DRIFT_TUNED` from `RX_7_TURBO_II_1987` (K, 2026-12-19); and, for SUNDAY DRIVERS'
traffic, each of OUTRUN's lane traffic tuned on its own (K, 2026-12-20): `BEETLE_DRIFT_TUNED`, `C3_DRIFT_TUNED`,
`CARGO_DRIFT_TUNED`, `E30_DRIFT_TUNED`, `SJ410_DRIFT_TUNED`, `W123_DRIFT_TUNED` and `MORRIS_DRIFT_TUNED` from `VOLKSWAGEN_BEETLE_1500_1968`,
`CORVETTE_C3_1970`, `FORD_CARGO_CF_6000_1986`, `BMW_325I_CONVERTIBLE_1987`, `SUZUKI_SJ410_PICKUP_1983`,
`MERCEDES_BENZ_240D_1977` and `MORRIS_850_1960`. It keeps its base's body, gears, redline, pictures and engine sound, and gives
`wheelSlip` with its drive side (TCS and MSR) off and ABS on, a drift tire, the same on both axles as today's competition drift cars run (G=1.1, C=33, so its peak is at the slip 0.1 on unit grip, and SR=0.8; K, 2026-12-19; third gear's thrust, about 9.5 kN on A70, passes the rear's peak of about 8.5 kN, so power holds a slide above 100 km/h), and a tuned engine of about twice its base's power and torque. The game's own grip
of 2.5 was tried for pace (2026-12-20, torque and brakes raised with it) and withdrawn by K the same day, show before
pace: a drift is on show for the time it is held, and on TSUKUBA A70 slid past 15° for 24 s of a lap at G=1.1, 17.5 s at
1.3, 12 s at 1.5, 6 s at 1.8 and 5 s at 2.5 (no drift there longer than 1.1 s, where at 1.1 each hairpin is cleared
sideways in 5.6 s); a sliding ratio of 0.6 at 2.5 slid 3 s.
The tunes are street builds of the stock engines on more boost (a larger turbocharger, intercooler, metal head gasket,
larger injectors and an engine computer for them): a healthy 7M-GTE so built holds about 450 hp
([drifted.com](https://www.drifted.com/7m-gte/)), so A70's is 460 hp (C 650 N m at 4,400, D 584.9 N m at 5,600). Z31's
matches it (K, 2026-12-19): 460 hp (C 680 N m at 4,400 rpm, D 630 N m at 5,200). The VG30ET's stock head holds 350–400
hp ([z31.com turbo FAQ](https://www.z31.com/faq/turbo.faq.shtml)), so Z31's build adds head work (ported head, stronger
valve springs). FC3S's 13B-T takes the common aftermarket kit, an HKS T04E turbocharger with a front-mount intercooler,
larger injectors and a fuel cut defender, which tops out around 400 hp
([Fast Car's FC tuning guide](https://fastcar.co.uk/tuning/mazda-rx-7-fc-tuning-guide/)), so FC3S's is 400 hp at its
base's D of 6,500 rpm (D 438.2 N m, C 480 N m at 4,300), about 2.2 times its base's 182 hp. A stays its base's (no boost at idle); B moves to 2,800 rpm for
the larger turbocharger's later boost; E is its base's E/D ratio of D. SUNDAY DRIVERS' traffic is boosted until it
drifts: every point of its base's curve but A times one factor, so its peak power stays at its base's engine speed: C3
3.2 (747 hp, a blown small block of the 750 hp a Greenwood C3 drifted at Daytona,
[LSX Magazine](https://www.lsxmag.com/?p=911928); K: "twice is not enough"), E30 2.1 (353 hp, a turbocharged M20),
Beetle 5.4 (234 hp), SJ410 6.0 (266 hp), 240D 5.9 (380 hp) and the Cargo 6.7 (1,106 hp, a racing truck's 1,100 bhp,
[Top Gear](https://www.topgear.com/car-news/speed-week-2022/anatomy-1100bhp-racing-truck)): at about 2.5 times less
power for its weight than the A70's, a drift driver did not spin the rear wheels loose (Beetle at 130 hp drifted 26 m
of TSUKUBA, 240D at 180 hp 29 m). The front-driven 850 drifts on the handbrake, not on power, so it is boosted only
to a 1275 Cooper S's power: 2.2 (75 hp); at 170 hp its front tires spent their grip on the drive alone and it ran wide
into OUTRUN TRIAL A's roadside five times, at 102 hp once. Three of them slid for about 1 % of a lap of OUTRUN TRIAL A as tuned so far and take what holds a slide there
(2026-12-21): the Beetle's handbrake, its rear brake, is raised by half (1,700 N m), as its base's could not stop rear wheels
carrying 58 % of the car (slid 4 s → 35 s of a lap; 1,300 N m 12 s, 2,250 N m 37 s); the SJ410 takes a final drive reaching 220 km/h at the redline
(3.599), its base's 6.5365 leaving it short of the speed a drift needs (9 s → 66 s, the lap 851 s → 726 s); the Cargo both,
a final drive of 3.4 and a rear brake of 17,040 N m (9 s → 32.5 s, 843 s → 724 s). A70 with a rear brake 1.4 times its
base's spun, so the others keep theirs. A test holds each to its base. Production gameplay tuning edits those
documents directly. [Vehicle physics](vehicle-physics.md) owns document admission and structural/domain validation.

Mass (kg) and CG height (m) describe one running rigid body including a 75 kg occupant and fuel.
The provisional bike CG height is wheelbase × 0.3 for gameplay, including occupant and fuel in that
same rigid body. Car CG heights are provisional estimates. These values are gameplay parameters,
not claims of measured physical specifications.
Overall length, width and height are the real vehicle's body dimensions (mirrors excluded), not tuning values; the
width is also the side of the vehicle's square footprint ([Vehicle physics](vehicle-physics.md)).
The front and rear tracks are published figures; no primary source was found, so each value is one that two or more
sources agree on. A two-wheeler's tracks are 0, its wheels in one line. Physics does not read them:

| Vehicle            | Front track | Rear track | Sources                                                                             |
| ------------------ | ----------- | ---------- | ----------------------------------------------------------------------------------- |
| TESTAROSSA         | 1.518 m     | 1.660 m    | ultimatespecs (Europe 1986–89, 151.8 / 166.0 cm); conceptcarz 1989 (59.8 / 65.4 in) |
| 911_TURBO_3_3_1986 | 1.432 m     | 1.501 m    | auto-data (930 3.3 Turbo 300 PS); the wider rear with the 9J wheels from 1986       |
| GOLF_GTI_16V       | 1.427 m     | 1.422 m    | auto-data (GTI 16V 1987–91); carsales 1988 GTI                                      |
| VFR750R            | 0           | 0          | Single track                                                                        |
| FXRT_SPORT_GLIDE   | 0           | 0          | Single track                                                                        |
| R80_GS_PARIS_DAKAR | 0           | 0          | Single track                                                                        |
| PX200E_ARCOBALENO  | 0           | 0          | Single track                                                                        |

Each torque curve has five points of RPM and torque in N m, joined linearly: A at idle; B, the knee between A and
C where the slope changes markedly; C, the maximum torque; D, the maximum power; and E at redline. C and D are the
vehicle's rated figures where they are known (D's torque is rated power / ω); B and the curve's shape follow published
descriptions of the engine; A and E are estimates, with E low enough that D stays the power peak
([Vehicle physics](vehicle-physics.md#wheel-and-powertrain) admits the curve). Shifts read the vehicle's speed: upshift
occurs when the driven wheels, rolling without slip at that speed, would turn the engine at redline; downshift occurs
when the next lower ratio would place the engine at or below D's RPM at the same speed. Wheel spin moves no shift: the
engine follows the spinning wheels to the fuel cut. Shift RPM thresholds are not vehicle values.
Displacement is in cc and cycle is 2 or 4 strokes. Gear ratios and final drive are dimensionless. The compression
ratio is the geometric ratio from references; physics does not read it, and the engine sound's cylinders do
([Audio](audio.md#derived-values)):

| Vehicle            | Compression ratio |
| ------------------ | ----------------- |
| TESTAROSSA         | 9.2               |
| 911_TURBO_3_3_1986 | 7.0               |
| GOLF_GTI_16V       | 10.0              |
| VFR750R            | 11.0              |
| FXRT_SPORT_GLIDE   | 8.5               |
| R80_GS_PARIS_DAKAR | 8.2               |
| PX200E_ARCOBALENO  | 9.8               |

## Exhaust topologies

The [vehicles' engine-sound documents](../content/vehicles/) write each exhaust as the exhaust kernel reads it: one diameter, the
bore of the real headers, and tubes from the valves to the mouths that have only a length. Where each exhaust, its valve
included, comes from is [Audio](audio.md#observations-and-engine-sounds)'s rule: each document's `metadata.note` names
its first-written exhaust in `sayaborg/callcutter`, which keeps its references. DEV's ENGINE SOUNDS panel changes the
valve, the diameter and the lengths ([Browser](browser.md#sound-controls)).

## Engine sound settings

The engine sound has no DEV settings (K, 2026-11-21). Its values are [derived](#derived-values), physical assumptions
(the exhaust kernel's `GAS`, `ENGINE` and `FRICTION`, [Audio](audio.md#the-exhaust-kernel)) or the owner's, chosen by listening and kept by the code:

| Value                         | Meaning                                                         | Value  | Owner                       |
| ----------------------------- | --------------------------------------------------------------- | ------ | --------------------------- |
| `LISTENED.chargeVariation`    | The exhaust kernel's: each charge varies by up to this share    | 0.03   | K, 2026-11-20 and 11-23     |
| `LISTENED.afterfireSeconds`   | The exhaust kernel's: an afterfire burns at its valve over this | 1.5 ms | K, 2026-11-20 and 11-23     |
| `ENGINE_CHAIN.levelSeconds`   | The compressor follows the sound's mean square over this        | 50 ms  | K, 2026-11-21               |
| `ENGINE_CHAIN.ratio`          | The compressor's ratio, threshold at the bottom                 | 2:1    | K, 2026-11-21               |
| `ENGINE_CHAIN.ceiling`        | The soft clip's ceiling over the level the gain brings          | 2      | K, 2026-11-21               |
| `DOWNSHIFT_BLIP.opening`      | A locked downshift's blip opening peak                          | 1      | K (EX-10)                   |
| `DOWNSHIFT_BLIP.decaySeconds` | Its exponential decay time                                      | 0.25 s | K (EX-10)                   |
| `AFTERFIRE.openingBelow`      | An afterfire needs the effective opening below this             | 0.02   | provisional (K, 2026-11-21) |
| `AFTERFIRE.idleRatio`         | and engine RPM above this times idle, fuel not cut              | 1.3    | provisional (K, 2026-11-21) |
| `AFTERFIRE.perSecond`         | Afterfires a second on average while so                         | 1      | provisional (K, 2026-11-21) |

The engines play the exhaust kernel at the output's rate, the one engine sound (K, 2026-11-24;
[Audio](audio.md#the-exhaust-kernel)).

## UNIFIED tire settings

[UNIFIED acoustics](../src/audio/tire-unified-acoustics.ts) supplies these friction-model listening settings, for the
mapping in [Tire audio](tire-audio.md#work-and-slip-mapping). `noiseForcePerSecond` and `outputGainPerSecond` are the
values of the mapping K chose by listening (TN-1): they match the version 7 sound's level in an ordinary corner (rear
tire, 1.25 m/s, 15 kW, 10 kN) and its share of squeal in a large slide (12 m/s, 150 kW, 10 kN: about 76 % of the
20–8000 Hz energy within 700–1400 Hz).

| Key                         | Meaning                                                   | Default               | Range / step        |
| --------------------------- | --------------------------------------------------------- | --------------------- | ------------------- |
| `feedbackMaximumPerSecond`  | Maximum positive friction feedback                        | 8500 s⁻¹              | 2000–12000 / 100    |
| `noiseForcePerSecond`       | Colored force of the roughest input at 1 m/s power/load   | 7450 s⁻¹              | 0–15000 / 50        |
| `lowFrequencyHz`            | Low passive-mode frequency                                | 300 Hz                | 275–600 Hz / 5 Hz   |
| `highFrequencyHz`           | High passive-mode frequency                               | 1000 Hz               | 800–2400 Hz / 25 Hz |
| `outputGainPerSecond`       | Displacement-pickup gain per √(load / 1 kN)               | 42.5 s⁻¹              | 0–85 / 0.5          |
| `slipHalfMps`               | Feedback slip half-response                               | 3 m/s                 | 1–12 m/s / 0.25     |
| `slipRolloffMps`            | High-slip feedback rolloff                                | 45 m/s                | 20–80 m/s / 1       |
| `noiseBandwidthHz`          | Colored-force bandwidth                                   | 600 Hz                | 100–2000 Hz / 25    |
| `outputCutoffHz`            | Friction output-filter cutoff                             | 8000 Hz               | 1000–12000 Hz / 100 |
| `resonanceDampingPerSecond` | Damping of both passive modes                             | `2*pi*500` ≈ 3142 s⁻¹ | 500–12000 / 50      |
| `lowParticipation`          | Low-mode participation; the high mode uses `sqrt(1-low²)` | 0.45                  | 0.05–0.95 / 0.01    |
| `dcHz`                      | Friction output DC removal                                | 18 Hz                 | 5–60 Hz / 1         |

Resolution also requires `resonanceDampingPerSecond/2 < 2*pi*lowFrequencyHz`, so both modes stay underdamped;
the DEV slider keeps its previous value when a change would break it. Control following uses the TIMING
`observationSeconds`.

## IMPACT settings

[Impact acoustics](../src/audio/impact-acoustics.ts) supplies each counterpart's impact reference work
(`ImpactSettings`): an impact sounds at `W / (W + reference)`. Ranges are about a quarter to four times each default.
The defaults are the implementer's, not chosen by listening: about a 10 m/s closing of two cars (about 45 kJ), a hard
hit of a wall or object (wall starts measured on departures from a road ran from about 300 J to 1.6 MJ) and a cone at race
speed (about 7 kJ).

| Key             | Counterpart     | Default  | Range / step            |
| --------------- | --------------- | -------- | ----------------------- |
| `vehicleJoules` | Another vehicle | 50000 J  | 12500–200000 J / 500 J  |
| `wallJoules`    | Course limit    | 100000 J | 25000–400000 J / 1000 J |
| `objectJoules`  | Fixed object    | 100000 J | 25000–400000 J / 1000 J |
| `movableJoules` | Movable object  | 7000 J   | 1750–28000 J / 50 J     |

## ROLLING tire settings

[Rolling acoustics](../src/audio/tire-rolling-acoustics.ts) supplies the rolling-model listening settings
(`RollingSettings`); ranges are about a quarter to four times each default. The orders are integers. The band
width is kept inside the noise band's numerical domain.

| Key                   | Meaning                               | Default | Range / step         |
| --------------------- | ------------------------------------- | ------- | -------------------- |
| `toneSeconds`         | Surface and wheel-frequency following | 0.02 s  | 0.005–0.08 / 0.001   |
| `lowOrder`            | Wheel order of the low band           | 4       | 1–24 / 1             |
| `highOrder`           | Wheel order of the high band          | 12      | 1–24 / 1             |
| `minimumHz`           | Lowest band centre                    | 35 Hz   | 9–140 Hz / 1         |
| `bandwidthRatio`      | Band width / centre                   | 0.8     | 0.2–3.2 / 0.05       |
| `loadHalfNewtons`     | Load half-response                    | 2000 N  | 500–8000 N / 50      |
| `speedHalfMps`        | Speed half-response                   | 15 m/s  | 4–60 m/s / 0.5       |
| `speedExponent`       | Speed-response exponent               | 1.5     | 0.4–6 / 0.1          |
| `attackSeconds`       | Level rise                            | 0.015 s | 0.004–0.06 / 0.001   |
| `releaseSeconds`      | Level fall                            | 0.01 s  | 0.0025–0.04 / 0.0005 |
| `textureMinimumDepth` | Minimum texture modulation depth      | 0.22    | 0.05–0.88 / 0.01     |
| `textureMaximumHz`    | Highest texture rate                  | 160 Hz  | 40–640 Hz / 5        |
| `gain`                | Rolling output gain                   | 0.04    | 0.01–0.16 / 0.005    |
| `outputHz`            | Rolling output low-pass cutoff        | 900 Hz  | 225–3600 Hz / 25     |
| `dcHz`                | Rolling output DC removal             | 18 Hz   | 5–60 Hz / 1          |

The [surface-sound document](../content/surface-sounds/default.json) holds these values, which DEV's SURFACES panel
changes ([Browser](browser.md#sound-controls)). Friction roughness and susceptibility are the
[friction input](tire-audio.md#work-and-slip-mapping)'s fractions in [0, 1].

| Surface     | Rolling low | Rolling high | Texture length | Texture depth | Friction roughness | Friction susceptibility |
| ----------- | ----------- | ------------ | -------------- | ------------- | ------------------ | ----------------------- |
| ASPHALT     | 0.9         | 0.18         | 0.3 m          | 0.12          | 0.5                | 1                       |
| PACKED_DIRT | 1           | 0.55         | 0.8 m          | 0.8           | 0.75               | 0.12                    |
| KERB        | 0.85        | 0.7          | 0.6 m          | 0.4           | 0.65               | 0.4                     |
| GRASS       | 0.85        | 0.12         | 1.4 m          | 0.45          | 0.375              | 0.04                    |
| DIRT        | 1           | 0.55         | 0.8 m          | 0.8           | 0.75               | 0.12                    |
| SAND        | 0.3         | 0.8          | 0.12 m         | 0.2           | 0.55               | 0.02                    |
| WATER       | 0.9         | 0.72         | 0.3 m          | 0.12          | 0.5                | 0.6                     |
| SNOW        | 0.9         | 0.09         | 0.3 m          | 0.12          | 0.5                | 0.25                    |
| OIL         | 0.9         | 0.18         | 0.3 m          | 0.12          | 0.5                | 0.35                    |

PACKED_DIRT's and DIRT's surface sounds both start from the loose dirt's earlier record, KERB's from the earlier
SHOULDER's coarse rolling (K, 2026-12-16): starting points for K to set by ear with DEV's SURFACES panel.

WATER's surface sound is ASPHALT's under a layer of standing water: a water film adds spray and drainage noise above
about 1 kHz, by several decibels on wet surfaces (Sandberg and Ejsmont, _Tyre/Road Noise Reference Book_, 2002), and a
standing layer more, taken as 12 dB over ASPHALT's high band (0.18 × 4); its friction susceptibility, the tendency of
sliding to excite the tire, scales by its grip factor, 0.6 ([Surface materials](#surface-materials)). The texture under
the water is ASPHALT's. Both are starting points to set by ear with DEV's SURFACES panel.

OIL's surface sound is ASPHALT's, its friction susceptibility scaled by its grip factor, 0.35, as WATER's is.

SNOW's surface sound is ASPHALT's under a thin layer of snow, which absorbs sound above about 1 kHz (fresh snow is
porous): the high band halved, 6 dB under ASPHALT's (0.18 / 2), and the friction susceptibility scaled by its grip
factor, 0.25, as WATER's is. The texture is the asphalt's under the snow. Both are starting points to set by ear.

The only tire constants are structural: the random seeds (`UNIFIED_SYNTHESIS`), the rolling noise stream indices
and the internal rolling control rate (`ROLLING_SYNTHESIS`), the noise band's numerical domain
(`NOISE_BAND_DOMAIN`: bandwidths 50 to 6000 Hz and a centre up to 0.4 × the rate, author values under Nyquist, each
bound included) and the
synthesis's sample rates (`SYNTHESIS_RATE_DOMAIN`, 44100 to 192000 Hz, author values).

## Puffs

The [puff document](../content/puffs/default.json) holds the [puffs](puffs.md)' values. None has a measured
basis: they are the implementer's provisional values, for K to set with DEV's PUFFS group and adopt by its export
(仮の値、K が DEV の PUFFS で決める). Flying ground goes halfway toward white, `groundTowardWhite` 0.5: dust over grass
then reads as a pale green against the grass, its hue kept. Per kind (a color as `0xRRGGBB` before its RGB555
rounding):

| Kind  | `releaseDegrees` | `responseSeconds` | `riseMps` | `startDiameterMeters` | `growthMps` | `lifeSeconds` | `particles` | `dotTexels` | `color`  |
| ----- | ---------------- | ----------------- | --------- | --------------------- | ----------- | ------------- | ----------- | ----------- | -------- |
| smoke | 0                | 0.05              | 0.5       | 0.5                   | 1.5         | 1.5           | 60          | 2           | 0xD8DCE0 |
| spray | 20               | 0.1               | −1.0      | 0.5                   | 1.0         | 1.0           | 40          | 2           | ground's |
| dust  | 30               | 0.15              | −0.3      | 0.6                   | 1.2         | 2.0           | 60          | 2           | ground's |
| flame | 0                | 0.05              | 0.5       | 0.4                   | 0           | 0.1           | 40          | 2           | 0xFF8020 |
| spark | 4                | 0.4               | −1.0      | 0.25                  | 3           | 1.0           | 12          | 2           | 0xFFE000 |

Smoke particles are held by the air almost at once and rise slowly with their heat. Spray is drops of about 0.1–0.2 mm:
their Stokes response time is about 0.03–0.12 s and their terminal speed about 0.3–0.7 m/s, the larger the faster; at
30 m/s and φ = 20° a drop rises to about 0.8 m in 0.24 s and would reach the road at about 1.15 s, after its 1.0 s life.
Dust is fine and settles slowly. A flame does not spread (one size) and lives about 0.1 s; the air leaves it behind a
moving vehicle within its 0.05 s response. A spark is one motion in three parts (K, 2026-12-16): few particles burst
apart (3 m/s), thrown from a bottoming body at 40 m/s turned 4° up they rise in an arc to about 0.6 m in about 0.5 s
as the air (τ = 0.4 s) takes their speed, then drift down at 1 m/s, a loud yellow, for 1 s.

Per surface material and touching side, the lost work per puff:

| Ground      | Throws | `joulesPerPuff` |
| ----------- | ------ | --------------- |
| ASPHALT     | hard   |                 |
| KERB        | hard   |                 |
| PACKED_DIRT | dust   | 500             |
| GRASS       | dust   | 800             |
| DIRT        | dust   | 1000            |
| SAND        | dust   | 1300            |
| WATER       | spray  | 700             |
| SNOW        | dust   | 300             |
| OIL         | spray  | 700             |
| tire (hard) | smoke  | 10000           |
| body (hard) | spark  | 2000            |

With the game-wide tire (G = 2.5, C = 40, a peak slip of 0.1875) and TESTAROSSA's static rear load of about 9.6 kN, the
peak lies at a lateral slip speed of about 5.6 m/s at 30 m/s; a drift at a slip speed of 10 m/s gives a sliding power of
about 105 kW, about 10 smoke puffs a second, and a light slide at 7 m/s about 3 a second, as before only the rear threw.
Soft ground throws while the tire only rolls: each material's work per puff is about its rolling resistance times that
load over 1.3 m (TESTAROSSA's rear rolling on DIRT, 0.08 × 9.6 kN, loses about 770 J a metre), so a rear tire rolling at
30 m/s throws about 20 puffs a second on any soft ground, and a slide adds its sliding work. A bump stop that takes 2 kJ
(a 1.5 t body landing about 1.6 m/s faster than its suspension can take) throws one spark.

Per surface material, the mass per puff of the layer a tire pushes aside on a tread ([Treads](content-and-gameplay.md#treads)),
provisional: a rear tire on a tread at 30 m/s pushes aside `ρ w d v` (with the depths below: WATER 75 kg/s, SAND
240 kg/s, SNOW 112.5 kg/s, DIRT 112.5 kg/s, OIL 13.5 kg/s), so these throw about 30 puffs a second a tire (OIL,
as thin as it lies, about 5), more than the ground's own
rolling throws (about 10 a tire), as a tread should (K, 2026-12-18: more than the ground's).

| Ground      | `kilogramsPerPuff` |
| ----------- | ------------------ |
| PACKED_DIRT | 4                  |
| GRASS       | 4                  |
| DIRT        | 4                  |
| SAND        | 8                  |
| WATER       | 2.5                |
| SNOW        | 4                  |
| OIL         | 2.5                |

## Treads

A tread's layer ([Treads](content-and-gameplay.md#treads)) has its material's depth (`TREAD_DEPTH` in
[surface-material.ts](../src/course/surface-material.ts)), one value per material, every one provisional, for K to set
with DEV's PUFFS group (仮の値、K が DEV で決める); a material not listed lies at depth 0. The width a tire pushes it
aside over is one value for every tire, `TREAD_TIRE_WIDTH` 0.25 m (the vehicles' data have no tire width), provisional.

| Material | Depth (m) | Density (kg/m³) |
| -------- | --------- | --------------- |
| WATER    | 0.01      | 1000            |
| SAND     | 0.02      | 1600            |
| SNOW     | 0.05      | 300             |
| DIRT     | 0.01      | 1500            |
| OIL      | 0.002     | 900             |
| GRASS    | 0         | —               |

The densities are the materials' (`density` in the [material catalog](../content/materials/surface.json)): water's by
definition; sand's, dry sand's bulk density, about 1,400–1,700 kg/m³ in soil mechanics' tables; dirt's, loose dry
earth's in the same tables, about 1,300–1,700; snow's, the middle of settled snow's 200–400 (W. S. B. Paterson, _The
Physics of Glaciers_, Table 2.1: settled snow 200–300, wind-packed 350–400); oil's, a light mineral oil's, about 850–900.
OIL is a tread's material only, no ground's: its grip, 0.35, is oiled pavement's as it is commonly given (0.25–0.35 to
dry pavement's 0.8–1.0), provisional, and its rolling resistance pavement's (CISCO HEAT STAGE 5's oil). One tire in 1 cm of water at 30 m/s meets
`½ × 1000 × 30² × 0.25 × 0.01` ≈ 1.1 kN and pushes aside 75 kg a second; a car's four tires there slow its 1.5 t by
about 3 m/s² while they are on it.

## Weather

The [weather](content-and-gameplay.md#weather)'s particles move by these values (`WEATHER_MOTION`, `WEATHER_VOLUME` in
[weather.ts](../src/view/weather.ts)), one set for every course; no original's or stage's own. A fall speed with a
source is physics; how many, how near and how fast across are the original's; the rest is provisional, for K to set in
DEV.

| Falls | Wind   | Fall (m/s)        | Across (m/s) | Particles / 1000 m³ | Volume: beyond the player, each side, up (m) | Landing frame (s)  |
| ----- | ------ | ----------------- | ------------ | ------------------- | -------------------------------------------- | ------------------ |
| rain  | none   | 6.5¹              | 0            | 11³                 | 45, 10, 7.5³                                 | 0.05 (provisional) |
| rain  | across | 6.5¹              | 30³          | 11³                 | 45, 10, 7.5³                                 | 0.05 (provisional) |
| snow  | none   | 1.0²              | 0            | 11³                 | 45, 10, 7.5³                                 | —                  |
| snow  | across | 1.0²              | 30³          | 11³                 | 45, 10, 7.5³                                 | —                  |
| sand  | none   | 1.0 (provisional) | 0            | 11³                 | 45, 10, 7.5³                                 | —                  |
| sand  | across | 0²                | 30³          | 11³                 | 45, 10, 7.5³                                 | —                  |

¹ The terminal speed of a raindrop 2 mm across in still air, 6.49 m/s (Gunn and Kinzer, "The terminal velocity of fall
for water droplets in stagnant air", _J. Meteor._ 6, 1949).
² Snowflakes, aggregates of dendrites, fall at about 0.8 to 1.5 m/s (Locatelli and Hobbs, "Fall speeds and masses of
solid precipitation particles", _J. Geophys. Res._ 79, 1974); 1.0 m/s. A grain of sand the wind drives is held up by
its turbulence rather than falling at its own terminal speed, so it does not fall; sand with no wind, which no course
has, is provisional.
³ How many, how near and how fast across are TURBO OUTRUN's (K, 2026-12-18): up to 50 drops at once (the 0x32 at M
0x6968), about 65 flakes and about 58 wind-driven particles counted in MAME, in about 45 m ahead of the car, ±10 m
across and 7 m up (rain starts at height 0xDC, about 7.3 m; snow at 300 units, about 7.4 m), about 11 a thousand
cubic metres; none behind the car; driven across at 0x48 a tick (M 0x6ACA), about 27 to
32 m/s. The volume runs from the camera to 45 m beyond the player's place, the camera's distance ahead of the camera
([`cameraDistance`](../src/view/camera.ts)): weather does not stop between the camera and the car (K, 2026-12-18).

A particle is one picture of the original's, a cloud of drops, flakes or grains some metres across, so its density is
of pictures, not of drops. Rain's landing frames are its splash's, each shown for the landing frame.

## Surface materials

The [material catalog](../content/materials/surface.json) holds each surface's grip factor (its scale on the tire
law's friction) and rolling resistance coefficient.

| Material    | Grip factor | Rolling resistance |
| ----------- | ----------- | ------------------ |
| ASPHALT     | 1           | 0.014              |
| PACKED_DIRT | 0.52        | 0.045              |
| KERB        | 0.9         | 0.014              |
| GRASS       | 0.43        | 0.065              |
| DIRT        | 0.42        | 0.08               |
| SAND        | 0.33        | 0.11               |
| WATER       | 0.6         | 0.06               |
| SNOW        | 0.25        | 0.025              |
| OIL         | 0.35        | 0.014              |

Materials a tire pushes aside where they lie as a tread also have a density ([Treads](#treads)).

PACKED_DIRT is a dirt road, packed and levelled for driving (ENDURO RACER's, CHASE H.Q.'s and BIG RUN's desert): the
loose dirt's earlier values, unchanged. KERB is a kerb outside a road's lanes ([Kerbs](original-road-data.md#kerbs)): a
provisional value, K to decide; K's only rule is that it grips less than asphalt, and its rolling resistance is
asphalt's. Of sources, one is read: a painted road marking's British pendulum number is 84–88 dry and 48–65 wet
(Nassiri et al., _Wet Pavement Markings_, WSDOT/TRAC), which says only that a dry painted surface is near the
pavement's. DIRT is loose rough earth off the road (slippier, more resistant and dustier than a dirt road): a
provisional value, K to decide, between PACKED_DIRT's and SAND's (grip 0.52 and 0.33, resistance 0.045 and 0.11).

WATER is shallow standing water (ENDURO RACER's fords and its sea's edge) over an unknown bed; no deep water exists,
and only course limits stop a vehicle. Its grip factor 0.6 lies between wet asphalt's low end (0.5) and a wet earth road (0.55)
over dry asphalt's 0.85 (Wong, Table 1.1): 0.59–0.65, taken as 0.6. Its rolling resistance 0.06 stands for the drag of
pushing water aside, `½ρv²·C·A`: a 0.2 m wide tire in 2 cm of water (A = 0.004 m², C ≈ 1) at 10 m/s meets about 200 N,
0.057 of a 3.5 kN wheel load, rounded to 0.06. A drag growing with speed is not modelled, so the coefficient is too
little at speed and too much when slow. Both are document values with no DEV control.

SNOW is snow lying thin on the ground (a few centimetres, a RALLY STAGE winter's "snow"; TURBO OUTRUN's snowy ground
by its color); packed snow is a later material.
Its grip factor 0.25 is packed snow's peak adhesion, 0.2, over dry asphalt's 0.85 (Wong, Table 1.1), 0.24, taken a
little higher, as the tire reaches the road through a thin layer. Its rolling resistance 0.025 is a passenger car tire's
in 2 inches (5 cm) of snow (T. D. Gillespie, _Fundamentals of Vehicle Dynamics_, 1992, Table 4.1), the snow compacted
under the tire. Both are document values with no DEV control.

## MIX settings

[Sound graph](../src/audio/sound-graph.ts) supplies the master compressor settings and the loudness the engines' gains
bring their compressed sound to (`MixSettings`). `engineDriveLufs`'s default, −24 LUFS, is the owner's (EX-10); each
vehicle's gain brings its [measured](audio.md#engine-loudness) compressed sound there, before the soft
clip of ceiling 2. An engine's sound exceeds 1, up to 2; the mix after it is K's to decide separately (2026-11-21).

| Key               | Meaning                     | Default  | Range / step      |
| ----------------- | --------------------------- | -------- | ----------------- |
| `thresholdDb`     | Compressor threshold        | -6 dB    | -40–0 dB / 1      |
| `kneeDb`          | Compressor knee             | 6 dB     | 0–40 dB / 1       |
| `ratio`           | Compressor ratio            | 12       | 1–20 / 0.5        |
| `attackSeconds`   | Compressor attack           | 0.003 s  | 0.001–0.1 / 0.001 |
| `releaseSeconds`  | Compressor release          | 0.12 s   | 0.02–1 / 0.01     |
| `engineDriveLufs` | Engine loudness, compressed | -24 LUFS | -40–0 LUFS / 0.1  |

## TIMING settings

[Audio control](../src/audio/audio-control-policy.ts) supplies the control time constants (`ControlSettings`);
each range is about a quarter to four times its default, with step 0.001 s (0.1 s for `musicFadeSeconds`, the
implementer's value, not chosen by listening).

| Key                  | Meaning                                   | Default | Range        |
| -------------------- | ----------------------------------------- | ------- | ------------ |
| `observationSeconds` | Kernel following of acoustic observations | 0.025 s | 0.006–0.1 s  |
| `gainSeconds`        | Voice output gain following               | 0.025 s | 0.006–0.1 s  |
| `mixSeconds`         | Bus and master gain following             | 0.015 s | 0.004–0.06 s |
| `panSeconds`         | Rival pan following                       | 0.06 s  | 0.015–0.24 s |
| `fadeSeconds`        | Linear fade to silence                    | 0.01 s  | 0.003–0.04 s |
| `componentSeconds`   | R/Q output switching in the tire kernel   | 0.005 s | 0.001–0.02 s |
| `transitionSeconds`  | Woken kernels follow before heard         | 0.09 s  | 0.023–0.36 s |
| `musicFadeSeconds`   | Run's track fade at GOAL and GAME OVER    | 2 s     | 0.5–8 s      |

## RIVAL settings

[Audio scene](../src/audio/audio-scene.ts) supplies the rival settings (`RivalSettings`). The gain is the derived
inverse-distance law `referenceMeters/max(referenceMeters, distance)`; the audible cutoff is game policy.

| Key                   | Meaning                        | Default | Range / step      |
| --------------------- | ------------------------------ | ------- | ----------------- |
| `audibleMeters`       | Farthest selectable rival      | 100 m   | 20–300 m / 5      |
| `referenceMeters`     | Distance of unity gain         | 3 m     | 1–20 m / 0.5      |
| `panMinimumMeters`    | Pan denominator floor          | 3 m     | 1–20 m / 0.5      |
| `reassignmentSeconds` | Wait before a new rival sounds | 0.09 s  | 0.02–0.5 s / 0.01 |

## Derived values

These values follow from physics under the stated [assumptions](audio.md#derived-values); DEV controls never
change them.

| Value              | Derivation                                        | Value       |
| ------------------ | ------------------------------------------------- | ----------- |
| Tubes' temperature | `c²/(gamma*R)` at 480 m/s, `gamma` 4/3            | about 602 K |
| Choked flow        | `(2/(gamma+1))^((gamma+1)/(2(gamma-1)))`          | 0.5830      |
| Mouth corner       | `ka = 1` at the bore's radius `a`                 | per vehicle |
| Wall loss          | Kirchhoff, four shelves at 20·8^k Hz              | per tube    |
| Swept volume       | displacement / cylinders                          | per vehicle |
| Rival gain         | Inverse distance, unity within `referenceMeters`  | —           |
| Rival pan          | Lateral displacement / `max(panMinimumMeters, d)` | —           |

## Mix levels

| Control | Default | Range / meaning                           |
| ------- | ------- | ----------------------------------------- |
| MASTER  | 35%     | 0–100%; complete audio output             |
| MUSIC   | 100%    | 0–100%; the `music` bus                   |
| EFFECTS | 100%    | 0–100%; the `effects` bus                 |
| ENG     | 100%    | 0–100%; player and selected rival engines |
| TIRE    | 100%    | 0–100%; player tire output                |
| R       | ON      | Rolling output tap for both axles         |
| Q       | ON      | Friction output tap for both axles        |
