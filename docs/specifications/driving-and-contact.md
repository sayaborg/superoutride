# Driving and contact

This document owns what vehicles do on the road: the lines they drive, the drivers and their roles, traffic, contact
between bodies and with the course, and recovery. [Vehicle physics](vehicle-physics.md) owns the forces;
[Series and races](series-and-races.md) owns who drives in a run.

## Lanes and the racing line

Courses do not branch (K, 2026-11-12): each Section leaves by its exit for the next, and the Route extends through it.

A driver drives along its **line** (`DrivingLine`): the racing line, or a lane line, the centre of a lane it keeps. A
line is a function of the Route alone, so a driver keeps one until it takes another (`takeLine`), its way starting at
its lateral's offset from it ([The way](#the-way)).

The racing line is the course's; it never ends. A grid rival takes it from its slot, and the player's run driver (the
attract demo and the takeover) from where the player is.

A lane line (`laneLine`) begins in a lane, an index of the Section's lanes left to right (medians not counted). Across a
seam a lane continues as the lanes do: the Link's named lane as the next Section's centre lane, and the lanes beside it
in order. A lane is there for a vehicle where it is no narrower than that (one of zero width for none), and ends for it
where it narrows below that, where it is closed ([Barricades](courses.md#barricades)), or at a seam it does not continue across. There the line moves onto the nearest of the
lanes that run on there for the vehicle: at a narrowing those of its road, and only where its road has none those beyond
a median. A lane of zero width there is none, so it changes nothing. The line arrives where the lane ends, by a cosine
blend of the two lanes' centres over the length one at the driver's speed cap moves so far in (`laneMoveLength`): at
least 30 m and 1.5 s, and as long as keeps its lateral acceleration within the driver's lateral limit at its
utilization. No driver decides a merge: the way along the line does the rest, going behind whoever has the place first.
Traffic of `path: lane` drives along a lane line; a rival does on a road coming in, until that lane is a lane of the
road drivers drive, and before the parting it leaves at, toward the lane where the road not taken begins, held to the
parting (its end beyond is not the line's concern, nor is a lane closed to it). Traffic appears, and a vehicle
recovers, in open lanes alone.

The recovery lane (`recoveryL`) keeps its own rule
([Recovery](#recovery)). Reference runs drive along the racing line (the reference line).
Scenarios drive the player by its run driver.

## Driver roles

Every planned driver drives in one of three roles (K, 2026-11-12), whose utilizations the driving definition's
`roles` holds:

| Role     | Path                        | Passes | Utilization                                                        | Speed cap                                          |
| -------- | --------------------------- | ------ | ------------------------------------------------------------------ | -------------------------------------------------- |
| Rival    | Racing line plus its offset | Yes    | Level 0.85, 0.70 to 0.98 ([Rival utilization](#rival-utilization)) | Its vehicle's whole speed                          |
| Standard | Racing line plus its offset | Yes    | 0.90                                                               | Its vehicle's whole speed                          |
| Traffic  | Its lane's centre           | No     | 0.75                                                               | The series' traffic speed (its vehicle's below it) |

The standard driver, at 0.90, drives the reference runs, the attract demo's player vehicle and the takeover after
GOAL (K, 2026-11-12), and the player's vehicle whenever a run advances without the player's input: it is the player's
run driver. Traffic of a series whose path is the racing line (SUPER HANG-ON's riders) drives the line instead of its
lane, as before. A role's path and passing follow from the role itself, in the race's composition; the table holds
only the utilizations. Run resolution compiles each entry vehicle's standard driver (the standard utilization at the
vehicle's speed cap) and each traffic candidate's driver once.

## Rival utilization

A rival drives at a utilization that follows the player: 0.85 level with the player, down to 0.70 as far ahead as
200 m and up to 0.98 as far behind, following that target with a time constant of 6 s; it drives its vehicle's whole
speed on a straight. RACE and FREE PLAY rivals drive alike, and no rival follows a schedule (K, 2026-11-12; the 200 m
and 6 s are provisional).

A rival's lead is its progress along the Route less the player's, the progress the standing ranks by, laps included:
positive ahead of the player. Its target utilization (`rivalTargetUtilization`) is the driving definition's
`roles.rival.utilization` at a lead of 0, `leastUtilization` at `spanMeters` ahead or farther and `mostUtilization` at
`spanMeters` behind or farther, linear between. Its utilization starts at `utilization`, on the grid and where it
appears on the road alike, and each running fixed step follows the target as a first-order lag with time constant
`responseSeconds`; after the run ends it holds. It reads the player's progress alone: nothing of the player's vehicle,
speed or input. Its speed cap is its own vehicle's whole speed cap, whatever its utilization. Each rival drives its own
driver, whose utilization the race sets each step; the plan reads it in steps of 0.01.

## Drivers

Every driver — rivals, traffic, reference runs, the attract demo and the player's run driver — is the planned driver
(`src/race/planned-driver.ts`): it plans its speed with its vehicle's limits ([Vehicle limits and planned
control](#vehicle-limits-and-planned-control)) and drives by the planned control. A driver is its vehicle's model and
limits, a utilization, a speed cap and its driving style, grip or drift; the utilization may change from one step to the
next. Its style is its vehicle's (`vehicleDrivingStyle`): the drift style ([Drift style](#drift-style)) on a DRIFT SPEC
vehicle, the one whose own `wheelSlip` leaves its drive side (TCS and MSR) off, and the grip style on every other, so
a drift driver drives only DRIFT SPEC vehicles and a grip driver none (K, 2026-12-02). DRIFT EVALUATION
([Development](../guide/development.md#commands)) may drive either style on any vehicle. A grip driver steers by one rule,
`PLANNED_DRIVER.steering`: the centre reference with full input reaching the front tire's whole lateral force bound
(CENTER, 100 %). It also drives with wheel slip protection on both sides (TCS and MSR, and ABS), whatever its vehicle's
`wheelSlip`, which holds only while the player's input reaches the vehicle. A steering rule and wheel slip protection
are a driver's aids, not physics; the player and the planned drivers share the physics, and the utilization plans speed
alone. A grip driver catches no slide past the tire's peak: on a tire whose force falls there (a sliding ratio below 1),
braking at the limit in a corner, which protection bounds at the peak slip along the wheel alone, can take a wheel past
it and spin the vehicle. Its path is its line ([Lanes and the racing line](#lanes-and-the-racing-line)): rivals and the
player's run driver (the attract demo and the takeover after GOAL) drive along the racing line, and traffic along its
lane's (traffic of `path: line` along the racing line). A driver goes its way among the others along it ([The
way](#the-way)), which starts at its lateral's offset from the line where it takes the line (its grid slot, the lane an
entry appearing on the road appears in, or where the player's run driver takes over). [Calibration](calibration.md)
lists utilization values and states the utilization's meaning.

The speed plan reads a contiguous 5 m lattice ahead along the path, within the planning domain, up to the lookahead
(`lookahead`, 480 m), whoever reads it. Each cell reads the path's signed curvature: on a line, a smooth path, its own (its
chord's heading change from the cell before over their mean length); on a constant lateral or a scripted path (SLOW
DOWN's and the scenarios'), the road's heading change along the cell over the path's chord. Each also reads the
profile's grade angle `θ` and vertical curvature `kv` (positive in a sag) over the cell, and the grip factor and rolling
resistance of the material under the path at the cell's start (no material: no grip). While the vehicle is more than
`offPathMetres` (1 m) off its path, the cells within `offPathSeconds` (3 s) of its speed, at least `offPathLeast` (30
m), are planned on the lesser grip of that surface and the surface at the path plus its offset, where it actually
drives. Its cornering speed is the fastest speed whose lateral demand lies within the lateral limit at the planned
utilization (the driver's utilization, read in steps of `utilizationResolution`, 0.01, at least one) and below the speed
cap; the drive and braking limits keep each axle's lateral the cell asks for. A driver's utilization is the fraction of
its tires' limits it plans to use, with no other factor: at 1 the plan corners at the limit itself (K, 2026-11-12). The
steering rule's full input reaches the front tire's whole bound (100 %), so the utilization's remaining share of the
limit is left for closing the path-following error. The load factor `n(v) = cos θ + v²·kv/g` enters every limit. The
workspace caches a cell's geometry by road, path and interval (a path whose content changes is a new path), and a plan's
cornering speeds cache a cell's cornering speed by everything it is computed from: the driver's limits, planned
utilization, speed cap and drift values, and the cell's corner inputs (curvature, grade, vertical curvature, planned
grip and rolling resistance), written by one function for the key and the computation alike, so a plan's speed at a
place never depends on what its workspace read before, and plans of several utilizations over one workspace's cells keep
their own ([SLOW DOWN](browser.md#slow-down)). Each plan runs two passes over the cells' end nodes from the vehicle's
station:

- Forward, from the vehicle's speed: each node the previous node's speed driven over the segment at the drive limit
  less drag, grade, rolling resistance and cornering drag, within the cell's cornering speed. Where the load factor at
  the speed reached falls to 0 the vehicle leaves the ground: a segment crossed in flight carries speed.
- Backward, from the plan's end constraints: each node the next node's speed braked back over the segment at the
  braking limit plus drag, grade, rolling and cornering drag, within the forward speeds; flight segments carry speed
  back, so a take-off is no faster than what follows the flight allows; a segment over which even braking speeds
  the vehicle up allows no more than standstill at its start. The terminal is a stop
  `terminalClearance` plus the response distance (`responseSeconds` times the speed) before it; whom the driver's way
  waits for is an end of the plan, which the way hands it (below): a station, the half lengths and the gap to keep
  short of it, and a speed, with the response distance before that. A terminal is such an end at standstill. An end
  inside a segment brakes from its own station, by the same rule: where even braking speeds the vehicle up, it allows
  no more than standstill at the segment's start.

The plan's speed now is the backward bound at the vehicle's station, with the terminal only (free) and also with its
end (target), each within the driver's speed cap: the speed now, like every node of the plan, keeps within the speed
cap, and a cell's cornering speed bounds the node at that cell's end, not the speed now (K, 2026-12-02). Without the
cap the speed now rose at a cell's entry to what braking could still shed by the next node and fell back at its exit,
so a driver at its speed cap (traffic at its speed) was asked to speed up and slow down by turns, cell by cell (Stage
AP: traffic braked about three times a second).

The pedals ask the acceleration `(v_next² − v²)/(2Δs) + (v_plan − v)/speedSeconds` toward the plan's node at least half
a cell ahead, `speedSeconds` 0.5 s. They ask it within what the vehicle gives at the planned utilization, in
either style: a drift driver then breaks its tires loose only by its own law ([Drift style](#drift-style)). Drive is at most the drive limit that leaves the tires the lateral acceleration the steering asks of them now, so
a vehicle whose steering asks everything of them coasts; that lateral is no more than full steering input reaches, which
is none at standstill, so a stopped vehicle gets away whatever its steering asks. While a slipping clutch lifts the
engine to its launch speed no drive reaches the tires, and nothing bounds the throttle. Braking is at most the braking
limit without a lateral, since slowing is what lowers it. A plan within the speed deadzone of standstill is a stop and
the brake holds.

The steering follows the path. It reads the path's curvature ahead by the distance driven in half the time the steering
takes from straight to its full input (0.15 s at the game's 0.3 s), so that such a turn of the steering is centred on
the change of curvature it follows; its lateral error (read at most `pathErrorLimit`, 2 m, so a larger step closes at a
bounded rate) and heading error are those at the vehicle's station. It is neutral while neither tire is loaded. A planned driver's steering input is the yaw rate its path
asks over the yaw rate full input asks (`fullSteeringYawRate`), within ±1: the steering rule's own definition read
backwards, the loads no part of it (K, 2026-11-17).

A driver plans once in `replanSteps` (3) of its steps (K, 2026-11-13: the largest of 2, 3 and 4 steps at which every
reference run then finished on the pavement): its speed plan and its way among the others, at its phase, the step in
each three at which it plans. Phases go in a fixed order, so a run repeats: the player's run driver and the takeover at
0, each rival at its place on the entry list (the first at 1), each traffic vehicle at its Route position's index k, and
a reference run's driver at 0, each its remainder modulo 3 in 0 to 2, a negative index's too. Between its plans it
drives its held plan every step: the pedals and the steering read the plan from where the vehicle is along it then, its
target speed the held plan's (behind the vehicle ahead as it stood) interpolated in speed² along the path, and the
steering closes its path error every step. It plans again early when the held plan no longer serves: none yet, another
path (a line taken, or its lane line moving over where road newly laid shows its lane ending), or the vehicle outside
its nodes. A recovery ends the held plan: the vehicle's next step plans from
where it was placed.

No driver lowers its own utilization; a driver past the limit spins, as the player does (K, 2026-11-12).

The driver always treats the end of a Section with no exit as a zero-speed planning point.
The Route exposes that terminal station only when its tail is such a Section; loaded tails
with an exit, including circuit continuations, do not request a stop.
The speed plan is bounded by `sqrt(2*a*d)`, with d reduced by the driver's response distance and a
2 m terminal clearance (`terminalClearance`, the distance left before a terminal). The
driver holds the brake when its target speed is within the speed deadzone of zero (a stopped vehicle ahead keeps a
residual speed), using ordinary vehicle physics. It does not inspect finish status or introduce a finished-driving
state. Thus a finished LINEAR rival decelerates and stops on the runout while the run
continues; a finished CIRCUIT rival drives on until it leaves the live window, and the run
with it. The player's takeover after GOAL is the same driver with a stop
station as its terminal, or none at a finish that sees the player off.

At a finish with a `handbrake` ([Courses](courses.md)) the end of that stop is a turn (`createHandbrakeTurn`; K,
2026-12-31): once slower than 12 m/s, the driver pulls the handbrake and steers fully to the side with more road, and once
the vehicle faces back along the road it brakes every wheel, steering straight. The vehicle's own mechanics do the rest: every
vehicle, whichever wheels its engine drives and on two or four, comes to rest 100 to 180° round, most near 130°, at most
14 m on and 5.6 m aside of where the driver pulled it. Much faster, a vehicle slides off its road.

A driver's rules are two ([Calibration](calibration.md#vehicle-settings)): the driving rule, how its vehicle drives by
itself (the planned driver above: plan, pedals, steering, stopping, safety net, replanning; `PLANNED_DRIVER`), and its
way, how it drives with the others ([The way](#the-way), `WAY`), the same for every driver. The way gives the driver an
end of its plan, and reads of the driver only the speed its plan allows now before one (`endSpeedSquared`, below).

Drivers keep clear of other vehicles. Each step the race gives every driver (rivals and the player's takeover after
GOAL) a read-only list of the vehicles present in the run as they stand at the step's start: route position, route speed
(its velocity along the road's tangent at its station, negative while it moves backward), travel direction relative to
the road, dimensions, the path it heads along (its driver's way along its line; its own lateral while the player drives
it) and its driver's way, its timetable, the player's vehicle included; drivers write no vehicle state. The list also
holds the fixed standing roadside objects ([Roadside objects](courses.md#roadside-objects)) from the nearest station at which one
could touch the rearmost present vehicle's footprint to the foremost one's station plus the driver lookahead
(`PLANNED_DRIVER.lookahead`), and none behind every driver, each read from its Section's station-ordered list: an object
is at rest in line with the road, its depth long and its width across. A driver sees a roadside object only where it is
fixed: a movable object it drives through, and the physics does the rest (K, 2026-11-13); it lies in no way. A driver
goes beside a fixed object, over the whole ground inside the course limits; its plan is held for one only while no side
is open (K, 2026-11-13, 2026-12-02); a driver held so long that its vehicle stands 2 s asks for the manual recovery
([Recovery](#recovery)). Knocked objects and barrier lines are not in it.

Drivers decide in turn before anyone moves, from the front of the road to the back by their route stations (two at one
station in the order of the vehicles present), so drivers deciding later in the same step see the ways chosen before
theirs, while positions and speeds stay as at the step's start.

An end of a plan is a station `s`, the half lengths `(F₁ + F₂)/2` and the gap `gap` to keep short of it, and a speed
`v_a` (0 for one that moves backward), braked back like a curve speed: with the distance Δs to it, the driver's speed
`v` and planning braking `a`,

```text
has    = max(0, Δs − (F₁ + F₂)/2 − v × responseSeconds)
behind = v_a × has / gap   while has < gap, else v_a
margin = max(0, has − gap)
target² ≤ behind² + 2 × a × margin
```

Nearer than its gap, a driver plans below the leader's speed in proportion to the gap it has (`behind`), so it falls
back to its gap rather than holding a closer one at the leader's speed (a margin cut at 0 alone would leave such a
driver following too close). The gap is the way's, the response distance and the braking the driver's, so a driver
following at the leader's speed keeps the footprint gap `gap + v × responseSeconds`. Drivers read each vehicle's
footprint `F` and each standing object's footprint (its depth along the road, its width across) as contacts do. Every
driver's `a` is its planning braking: its braking limit at its utilization on level ground of unit grip, over its
inertia. The reference line plans without the others and meets none.

### Drift style

A drift driver drifts the corners it can drift and grips elsewhere (`src/race/drift-driving.ts`, its values
`DRIFT_DRIVER`). It drives only DRIFT SPEC vehicles, and the grip style drives none of them (K, 2026-12-02); no
reference time or measured product reads it (K, 2026-12-19). It steers by its own rule, `DRIFT_DRIVER.steering`: the
front reference with full input reaching 95 % of the front tire's lateral bound (FRONT, 95 %), so no input aligns the
front wheels with their own travel and the input is the front tire's share of its bound. It drives with ABS but without
TCS and MSR (`DRIFT_DRIVER.wheelSlip`), so its driven wheels can spin, and controls their spin itself. Its other values
follow from its vehicle's model (`compileDriftDriving`): for every gear, its band speed, its rolling speed midway between the engine's peak power and its redline, and the
speeds it drifts in: above the lower gear's top (0 for first gear) up to its own top, the speed at which its wheels,
spinning at the band, hold a steady drift of `bandAngle` (40°) on a straight, so that every engine, a diesel's or a
racing engine's, has the engine speed to spin its wheels from there to the band; no drift runs faster than `mostSpeed`
(36 m/s, 130 km/h), and a gear whose range that leaves empty does not drift; the least lateral force a steady drift holds, the rear tire's sliding
force less the front tire's most countersteer, both at their static loads; and the engine speeds between which its
throttle closes.

It plans as a grip driver does but over the corners it drifts. Each cell also has a drift speed: the cornering speed at
the tires' sliding force (the lateral limit times the tire's sliding ratio at its planned utilization), since a steady
drift's lateral acceleration is its sliding rear tire's, times `entryOver` (1.15): it comes into its corners faster than
a steady drift holds, so the rear steps out on entry and the angle scrubs the speed. A corner is a run of segments curving one way tightly enough
that a steady drift holds there below the fastest gear's top. The driver drifts a corner whose slowest drift speed,
within the fastest gear's top, reaches the least speed a steady drift holds at its tightest segment, and whose grade's
pull at that speed is no more than the drag and rolling resistance, where a drift driving its rear wheels holds its
speed. Over a drifted corner the plan's cornering speed is the drift
speed, no faster than the corner's slowest drift up to that segment, in the gear that drifts at that speed: often above the
gear the automatic keeps there, so it holds that gear, once reached, through the braking before the corner, below the
redline.

Driving, it has no phases: every step solves the same two equations for the forces of its two axles, across the body, `F`
in front and `R` behind, with the drive's (or the handbrake's) `D` along it (Stage AW-3). At sideslip `b`, positive with
the body pointing right of the travel, they give the path its lateral acceleration `a` and the body its turn `M`:

    m·a = (F + R)·cos b + D·sin b        M = l_f·F − l_r·R

- **The angle** it asks is that of the corner `lookSeconds` (0.8 s) ahead of it in the plan: the steady drift's at its
  speed `v` whose driven wheels roll at the gear's band speed, where, with the rear tire's sliding force across the travel,
  the wheels roll at `v(1/cos b + l_r·κ·tan b)` (`l_r` the rear axle's distance behind the centre of mass, `κ` the
  curvature). It asks none where the plan grips there, below the least speed a drift holds there, and at `tooFast` (1.25)
  times the plan's speed or more, where it slows first. One place in the plan asks it, so corners following each other
  cannot pull it to and fro, and a drift starts, holds, swings over and ends as that place enters, stays in, changes and
  leaves its corners.
- **The turn** `M` closes the angle to the asked one as a damped spring, `frequency` 3.5 rad/s and `damping` 1.4, the error
  read at most `mostError` (15°). The path's `a` is where its way goes `aimSeconds` (0.4 s) ahead, half the other drivers',
  within what the two tires give together.
- **The rear** comes first. The front force that answers both equations, within its bound, leaves the rear a lateral force;
  the rear wheels slip as far as brings the tire's lateral force down to it (`slip`, 0 to 1). The throttle gives that
  slip, its drive and the wheels' own spin-up within `wheelSeconds` (0.05 s), closing from the redline to the speed at which the fuel cut clears;
  where the vehicle is faster than its plan and the slip is past the tire's peak, the handbrake gives it instead, its force
  backward, with the throttle open against the open clutch. A vehicle with no drive to the rear has the handbrake alone
  and drives its front at the plan's pedal.
- **The front** then answers the force the rear gives at that slip. One force cannot hold two equations: it takes the path's
  answer and the turn's by `turnShare` (0.3 to the turn).

It holds its gear throughout (`holdGear`, [Vehicle physics](vehicle-physics.md#wheel-and-powertrain)). Asking no angle,
it slides on back to straight, slipping nothing while its plan brakes, when the brake closes as the angle goes from
`mostError` to twice it, until the angle `settleSeconds` (0.3 s) on at its rate lies within `gripAngle` (10°). Then it
grips: it drives the grip input, its pedal closing the same way with the angle and as the rear wheels slip past their
tire's peak (over `spinSlip`, 0.2), and holds the gear the plan drifts the corner ahead in once it has it, short of the
redline. In flight, on ground without grip and slower than `slipSpeed` (3 m/s), it grips too. It remembers only the
sideslip of the step before, for its rate; a recovery forgets it.

One lap alone, as DRIFT EVALUATION drives it (2026-12-29, utilization 0.9, RX-7, 300ZX and SUPRA DRIFT SPEC):
TSUKUBA 81 to 90 s, 375 to 538 m drifted past 15° of sideslip, one spin, SUPRA's; OUTRUN TRIAL A 669 to 681 s, 4,174 to
5,373 m, one spin and recovery, the 300ZX's; else at most 57°. SUNDAY DRIVERS' traffic, at 11 to 12.6 a kilometre, slides 8 % of
its time, and nearly every spin there follows a contact.

### The way

A driver, except a reference run, chooses its way among the others along its line: where to be side to side, and when,
over the next 7 seconds (`src/race/way.ts`, its values `WAY`). It is the way that comes soonest to where the driver
looks, of those the choice below keeps. Following, passing on either side, going round a standing object, making room,
letting a faster vehicle by, going into a lane where its own ends and starting past a stopped one are all that one
choice; no other rule says when to do them (Stage AW, K, 2026-12-23).

**One speed plan.** The driver plans its speed along the line itself, never along a way: first without the others, then,
where its way waits for someone, once more back from that one as the plan's end, within the first plan's speeds: an end
never lets a driver go faster. A way takes the first plan's speeds wherever it lies. Its stations lie a `stage` (1/3 s) apart at those speeds, at least `stageLeast` (5 m), `stages`
(21) at most and as far as the plan goes, for a vehicle about to appear as for one driving. At each it takes one of the offsets from the line `column` (0.5 m) apart,
up to `reach` (40) of them either side.

**The others.** Whoever is in the way covers a place for a time. A vehicle covers the offsets between its lateral at a
stage's start and at its end, widened by half the two widths plus `clearance` (0.4 m), from when its front comes to
the stage until `headway` (0.5 s) after its rear has left. Where it goes along is its path: its
driver's way along its line, its lateral now for one no driver steers. When it is there is read from its own way as far
as that goes, else from its speed now: a driver's way is its **timetable**, kept in its sighting. Where a driver's plan
stops its way ends: it never comes there, so it covers nothing beyond. Drivers decide from the
front of the road to the back, so a driver reads the way one ahead has just chosen, and that of one behind from the step
before. A standing object, or a vehicle at rest without
a way on, stays: it covers its place for good, at the stations either side of it, since a way goes across between them; a
standing object is widened by `objectClearance` (0.2 m), since the racing line passes objects that close. A vehicle wholly behind is
in the way only when it is faster and not already behind in the driver's own way: it then has the place from `headway`
before it comes.

**The choice.** From station to station a way goes across by at most `across` (1.5 m/s) and `slope` (0.3 m a metre),
at least one column; it starts from the column the vehicle comes to over its first stage, stopping going across as it
does now. It comes to a place its stage's
time after it left the last one, `offLine` longer (0.5 % for each metre off the line) and half as long again off the
road (`offRoad`); a place covered then it comes to once it is left, so waiting behind a vehicle is part of a way's time.
It keeps `edgeClearance` (0.3 m) inside the road's edges, or takes the
ground inside the course limits as off the road; a driver farther out than that comes back from where it is.

The way taken is the one that costs least, and every cost is in seconds: its time, and what it pays besides, for going
across (`crossing`, 0.02 a metre), for ending off the line (`ending`, 0.004 a metre), for each one that stays that it
runs into, station by station (`striking`), and, for a driver that keeps a lane, for being off its line (`leaving`, a
metre off it over a metre of road). `striking` is more than any `leaving` and both are more than any wait. So a way that
runs into none is always taken before one that does; and a driver that keeps a lane leaves it only for one that stays,
no sooner, no farther and no longer than it must, and behind any that moves, however slowly, it waits (K: traffic keeps
its lane and need not pass). That one cost is the whole difference between the two kinds of driver. Dynamic programming
over the stations and
offsets keeps the best way to each place, in one pass: since waiting depends on when a way comes to a place and only one
way is kept to each, the way found is a good one, not provably the soonest. The times others read hold what it takes,
not what it pays.

**Driving it.** Each of those that hold the way somewhere (whom it runs into, and who is there while it waits) makes an
end of the driver's plan (`PlanEnd`). Behind one ahead the driver comes no nearer than `stopGap` (2 m) and `headway` of
its speed, or, behind one that stays, than it takes to go aside at `slope`; for one alongside or from behind it comes to
that station no sooner than the way does. The plan keeps the strictest: the end before which the driver may drive slowest
now, of equals the one whose rear is nearest. So nothing farther loosens what a nearer one asks. The driver steers for its way's offset `aimSeconds` (0.8 s, at least `aimLeast`, 4 m) of its
speed ahead, by the arc there from where it is and heads, on top of the line's own curvature. A new way each plan is no
new path to the driver: its plan's path stays the line.

### Vehicle limits and planned control

Every driver plans with one model of its vehicle's limits, `createVehicleLimits` in `src/vehicle/vehicle-limits.ts`,
built from the vehicle model alone: a point mass on two axles, per unit mass. Each axle's tire is a friction circle of
radius `mu·g` times the surface grip, with `mu` the axle's grip (the vehicle's grip balance divides it), the axle's
static share of the weight and its effective load factor: the axle's load over its static load read through the
game-wide load sensitivity, `n/(1+r(n-1))`, as the wheel solve reads loads. Both axles share the vehicle's load factor
`n = cos θ + v²·kv/g`, which the tires' longitudinal force moves between them by its moment at the centre of mass's
height, amplified by the suspension's pitch compliance (the pitch the moved load sets moves the contacts under the
centre of mass). From it:

- Lateral limit: each axle carries the lateral acceleration in proportion to its static share, so the lateral limit is
  the lesser axle's circle at utilization `u` under the longitudinal force the tires carry.
- Drive: the best full-throttle wheel force over the gears at the speed (each gear's engine speed is its rolling RPM,
  the driven wheels rolling without slip, as the shifts read it
  ([Vehicle physics](vehicle-physics.md#wheel-and-powertrain)); a gear whose engine speed would pass redline
  is unavailable but the top gear's, up to fuel cut; below the clutch lock first gear's slipping clutch holds the
  engine at its maximum-torque speed), bounded by the driven axles' circles under the parts of the force the axles take, each its
  share of the torque over its rolling radius, of which each axle's lateral fraction `f` leaves `sqrt(1 − f²)`; a force whose load transfer leaves either axle less
  than the lateral is not available. The forces available are one range, whose largest is the limit; where the lateral
  overloads at rest the axle the force loads, it begins above 0.
- Braking: each axle's brake torque at `u` at its rolling radius, bounded by its circle alike.
- Lift: neither is more than `u` of the force whose load transfer takes the axle it unloads off the ground, the front
  under drive and the rear under braking: a motorcycle plans to keep the wheel it steers by and the one that holds it
  straight.
- Resistances: drag `quadraticDrag·v²`, grade `g·sin θ`, rolling `Cr·g·n`, and the cornering drag of the tires'
  lateral slip, the lateral acceleration times the pure-lateral slip each axle's tire needs for its share of it, by the
  axles' static shares.
- Inertia: the wheels' rotational inertia at their rolling radii adds to the mass along the travel.
- Steady speed: the fastest speed whose lateral demand on a path of curvature `κ` lies within the lateral limit and
  whose drive covers drag, grade, rolling and cornering drag; the speed cap is its value on a level straight at full
  utilization. Where `n` reaches 0 the vehicle is airborne and its tires carry no force: on a straight path any speed
  holds, on a curved one none does, so over a crest the cornering and steady speeds are at most the speed at which `n`
  falls to 0, the lesser of it and the grip's limit. Lateral demand only grows with speed, so bisection finds
  the limit; the drive may fall short below it, so a steady speed's slower speeds are tried in 256 even steps, and it is
  the one below the first that does not hold (a dip between two steps is not seen).

The control inverts the mechanics' own relations. The pedals ask the tires' force of one pedal, never both: the
throttle opening that delivers the force for the target acceleration, drag and the resistances by inverting the affine opening-to-wheel-torque
map at the current gear and engine speed; below a closed opening's engine braking, the brake as a part of the full brake
force. The steering asks the yaw rate `r* = a*/V` of the lateral acceleration
`a* = V²·κ − ω²·e − 2ζω·V·sin ψ` (`κ` the path's signed curvature, `e` and `ψ` the lateral and heading errors to it,
`ω` 1.2 rad/s and `ζ` 0.8, `PLANNED_DRIVER`; `e` read within ±2 m), as the part `r*/w` of the yaw rate `w` full input
asks under the driver's steering rule ([Vehicle physics](vehicle-physics.md#actuators-and-steering)).

The model agrees with the mechanics for each catalog vehicle on a flat
surface of unit grip and no rolling resistance, with wheel slip protection on both sides, as planned drivers drive:
driven by this control at utilization 0.9 on a 100 m circle at the model's steady speed, the vehicle's mean radius and
lateral acceleration lie within 5 % of the circle's and the model's;
from 30 m/s at full brake, its stopping distance from full application lies within 5 % of the model's at full
utilization.

The same driver serves reference runs and live rivals. Generated runs contain precise landmark times
and optional 10 Hz position/speed/utilization traces. The browser loads generated racing lines and compact
integer-millisecond budgets. [Development](../guide/development.md#build-outputs) owns generated file locations.

## Traffic

Traffic vehicles are not competitors: they have no rank, progress, events, record or pace, and the HUD does
not count them. Each is an ordinary vehicle (its own mechanics, recovery and the same driver as rivals, except that it
keeps its lane: behind a slower vehicle it follows at that vehicle's speed) whose role in the run is traffic; no vehicle
document marks it. Traffic of `path: line` (K, 2026-11-10: SUPER HANG-ON's riders) instead takes the racing line from
its lane's centre where it appears, as an appearing rival does, and passes slower vehicles as every driver of the line
does ([The way](#the-way)). Each traffic group has its own places and draws, and appears, drives and leaves by the same
rules. A group is a ring in the live window (K, 2026-12-20: the same density of traffic around the player whatever it
drives): when the run begins its places stand `1000/density` metres apart from `offset` past the window's rear end to
its front end, the offset in [0, spacing) drawn from the group's seed (`trafficOffset`), and the group keeps that many
places for the whole run. Each appearance is a new position k = 0, 1, … of the group, in the order its places appear or
wait; its vehicle, color and lane (a lane there for its vehicle of the road it drives at that station: the centre
lane's) derive from the group's seed and k through 32-bit integer avalanche steps (`mix`: `Math.imul`, shifts and xor,
so every runtime computes the same draws): the vehicle's draw falls in [0, the sum of the weights), each candidate
taking as many values as its weight in order, so a vehicle comes in proportion to its weight (FREE PLAY's candidates
weigh 1 each, the draw then the candidate's index). The first group's seed is the run seed, the second's a mix of it
(`trafficGroupSeed`), so the two groups' offsets differ; the first group's vehicles are `TRAFFIC_0001`, `TRAFFIC_0002`,
… by k = 0, 1, …, the second's `TRAFFIC_2_0001`, ….

The live window is the Route within `RUN_RULE_LIMITS.liveWindow` (300 m) of the player's route station either way; it
holds everything a view shows ([Course loading](architecture.md#course-loading)). Traffic exists as vehicles only inside
it. At GO each place appears at its station, behind the player as ahead wherever there is road: a circuit's goes on
behind its start onto the lap before, a LINEAR course's begins at its first Section; then a traffic vehicle leaves once
its own route station is outside the window, and its place waits to appear as a new position at the window's other end:
at the front end once its vehicle was left behind, at the rear end once it went ahead. A waiting place tries every step,
every group's in Route order, at its lane's centre and its driver's planned speed on its way there, the same appearance
as a later stage's entry; one the run began with that could not appear at its station waits at the front end. A place
waits on when the resident Route does not reach its station, when its road there has one lane there for it (traffic
appears only on roads of two or more lanes there for it), when its place is not clear by the one rule of a vehicle's
place ([Recovery](#recovery): a fixed object stands in its column within 32 m ahead) or overlaps another vehicle's
footprint ([Body contact](#body-contact)), a vehicle present, one that appeared before it in the same step included, or
when a driver behind could not keep behind it (the appearance rule, [Race time and
events](series-and-races.md#race-time-and-events)). Traffic slower than the player so comes again and again from the
front end and leaves at the rear end; faster traffic, or any traffic passing a stopped player, comes from the rear end
and leaves at the front end, and rivals behind the player meet it as those ahead do. A group's places are its density
times the window's length (GHOST RIDERS' 20.9 a kilometre on OUTRUN B, 13), however fast the player drives, and no other
count bounds the traffic present. A series' densities keep the look its traffic had before the live window (K,
2026-12-16): the traffic each group showed within 200 m ahead of the player then, driven for 120 s by the run driver on
seeds 1 to 3, over 0.2 km. The race publishes traffic observations in their own list. Records do not depend on traffic
settings.

## Body contact

The race computes body contact once per fixed step, from the state at the step's start, over the vehicles present
in the run (the competitors in competitor order, then the traffic in order of appearance); the force on each holds through that step and enters its vehicle mechanics as
the external force ([Vehicle physics](vehicle-physics.md#body-contact)). There is no contact during READY,
no explosion, and no crossing car moves: they meet the field from GO. What a vehicle standing near sets off by itself
([Points](puffs.md#points)) goes through READY too. A
vehicle's contact shape is its footprint, the square of its overall width (`footprint`), laid along the road at its
route position (s, l): it does not turn with the vehicle's yaw, since a long side would collide unintuitively once the
vehicle is yawed. Its height range runs from its bottom, its world centre-of-mass height less `desiredCgHeight`, to its
bottom plus `overallHeight`. For two vehicles with route-coordinate differences Δs and Δl and bottoms B₁ and B₂:

```text
overlapS = (F₁ + F₂)/2 − |Δs|     overlapL = (F₁ + F₂)/2 − |Δl|
overlapH = min(B₁ + H₁, B₂ + H₂) − max(B₁, B₂)
```

with footprints F and overall heights H. A contact is held from when all three are positive, so a vehicle in the air
passes over one below it. It is also held when the height overlap is positive and the relative position, moving
linearly from (Δs⁻, Δl⁻) to (Δs, Δl), entered the overlap box during the step although the footprints are apart at
both its ends: thin footprints closing fast pass through each other within one step (two motorcycles' overlap lasts
about 1.4 m of relative travel, one step at 84 m/s), and they meet as if they had touched. A vehicle, competitor or
traffic, that a recovery (its step's or a manual recovery) or an appearance placed since the previous step moved from
where it was placed, so it sweeps nothing on its way there. Its face, an axis and a side, is decided once, as it is
first held, from the pair's route positions at the start of the previous step (Δs⁻, Δl⁻): the axis is ahead-behind
when the vehicles were apart ahead-behind (`(F₁ + F₂)/2 − |Δs⁻| ≤ 0`) while overlapping side to side, and side to side
in the opposite case. When they were apart on both axes, the axis is the one that began to overlap later within the
step, moving each relative position linearly from Δ⁻ to Δ; ahead-behind when both began together. The side is the sign
of that axis's relative position Δ⁻. A contact is first held with both axes already overlapping when two footprints
overlapped while their heights did not — a vehicle in the air above another vehicle or a standing object — and their
heights come to overlap; recovery and appearance never place a vehicle on another's footprint or a standing object's,
so no other is first held overlapped. Such a contact's axis is the one with the smaller overlap in that step, and its
side the current relative position. The race keeps each pair's face, keyed by the two vehicles' ids, until the two
separate: until the overlap along the face, `(F₁ + F₂)/2 − side × Δs` (or the lateral form), the other axis's overlap or
the height overlap is no longer positive. The overlap along the face grows on even if a vehicle passes the other's
centre. Pairs no longer in contact, and those of vehicles gone from the run, are forgotten: of two that touched, one
that jumps the other and lands beyond it has left it behind. A contact begins
with its first push: two vehicles already parting faster than their overlap pushes, or whose heights come to overlap
as their footprints part, have not met. The force acts along the horizontal world direction of the face's axis, the
road's tangent or its right, read at the pair's midpoint, with equal magnitude and opposite sign on the two vehicles,
on the overlap along the face; its approach speed is how fast that overlap grows, from the rates of the two route
positions. A vehicle's lateral moves at its speed to the road's right, and its station at its speed along the road over
the offset metric there, `1 − κl`: on the inside of a bend the stations lie closer together. The
spring-damper is the run's one `bodyContact`, read at run resolution from the run's driving definition (the player's),
for every contact, course limit and object in the run.

A standing object meets every vehicle present by the same rule, as a party of its footprint at its route position —
a movable object's the square of its width, a fixed object's its width with no depth — with its height range, at rest: its position one step earlier is its position. A fixed object never moves, so
the reduced mass is the vehicle's and only the vehicle receives the force. The fixed objects at one station that stand in
the vehicle's height range, any two closer than its footprint is wide, are one obstacle to it, from the leftmost's left
edge to the rightmost's right: it cannot pass between them, and it is pushed once, however many objects make the obstacle. A movable one's reduced mass comes from the
two masses, and the push knocks it ([Roadside objects](courses.md#roadside-objects)). Each step a vehicle meets every standing
object whose footprint its own could have reached over the step, from its route station one step earlier to its station
now widened by half its footprint and half the widest resident object, across seams, so an object just past a seam is met
before the vehicle's centre crosses it and one passed within the step is met too; the pair is keyed by the vehicle's id and the object's identity, and the contact faces alone
hold which pairs are in contact.

### Barrier lines

Course limits act on every vehicle present, in every step after READY, from the state at the step's start; the race
adds their force to the body contact force. A course limit acts on a vehicle whose centre's Section station lies within
it. Its overlap is half the vehicle's footprint (its overall width) less the centre's lateral distance from the line,
measured toward its material side, which it keeps vehicles on. While the overlap is positive the line pushes along the
road's horizontal right, away from the line, with the same spring-damper on the vehicle's own mass (the line does not
move), `F = max(0, m(ω²x + 2ζωv))`; `v` is how fast the overlap grows: the vehicle's lateral speed toward the line plus
the line's slope times the rate of its route station, since a slanted line closes on a vehicle driving along it.
Friction along the road's horizontal tangent opposes the vehicle's speed along the road with magnitude
`min(barrierFriction × F, m × |v_along| / step)`, never reversing that speed within the step. No vertical force or moment
arises and height is not compared. A course limit, the Route's ends and a seam's steps are lines of the course's
rules, which nothing rubs.

The Route's ends are course limits across the road too (K, 2026-11-12): its start keeps vehicles after it and its
terminal, the end of a Section no Link leaves, before it (a circuit has none). Each acts as a side limit does, turned
across the road: its overlap is half the footprint less the centre's route distance from the end, it pushes along the
road's horizontal tangent with the same spring-damper and approach speed, friction opposes the speed across the road,
and its contacts are recorded, sounded and explode an exploding vehicle as a side limit's do (the auditor's choice).
They are not compiled lines: the race reads them from the Route (`createBarrierContacts`' `ends`), the one owner of
where it starts and ends. Every grid slot lies within them.

A seam's limit steps are course limits across the road as well (K, 2026-11-16). The compiler finds them from the
course's shape alone, writing nothing in the course document: at each Link, a side whose course limit lies at
laterals in the two Sections that differ by more than the seam's edge tolerance (`COURSE_LINK_RECIPE`'s
`edgeToleranceMeters`, 10⁻⁷ m, which also matches the Sections' lanes there) has a step, from the narrower Section's
limit to the wider's (`CompiledLink.limitSteps`), the road narrowing or widening alike. A step stands across the road
at its seam alone: it acts on a vehicle whose centre's lateral lies between its two limits, beyond the narrower and
within the wider, and whose centre lies within half its footprint of the seam, either side, as a Route end does across
the road at the seam's station: it keeps the vehicle in the wider Section, pushing along the road's tangent
away from the seam, with the same spring-damper, friction, contact records, sound and explosion. A vehicle reads the
steps of the seams at its occurrence's start and end. Within the narrower limit, nothing stands at the seam: a vehicle
there passes into the narrower Section, whose side limit then holds it, so the step's inner end, where it meets that
side limit, holds no vehicle against a corner (the implementer's choice: a Route end's rule at each seam, rather than
side limit lines joined across it).

The contact faces record every line a vehicle touches (overlap positive), course limits included, so a line's contact
begins as a pair's does: with its first push since the vehicle last did not touch it. The left limit is one line all the
road's length, and the right one another, whichever Sections write them: a vehicle rubbing along one over a seam goes on
in the same contact. A seam's step is a line of its own.

### Player contact observations

The race publishes the contacts of the player's vehicle at the end of each fixed step (`race.playerContacts`): read-only,
the last step's only, with no sound values, and none of other vehicles' contacts with each other, with course limits or
with objects. It changes no mechanics; it reports quantities the contacts already compute.

- **Starts:** each contact of the player that began this step: its counterpart (`vehicle`; `wall` for a course limit;
  `object` for a fixed object; `movable` for a movable one) and the work the spring-damper's damper term dissipated
  over the step, `m × 2ζω × v² × step` (J, never negative; `m` the mass the push acts on, the reduced mass for two
  vehicles, `v` the approach speed). The spring term stores energy and is not included. Every contact, a pair's or a
  line's, begins with its first push, which knocks a movable object.

Recovery and appearance place no vehicle on another present vehicle's footprint. The present vehicles are one list,
which every placement updates at once, where it is made: a rival's appearance, a point's entering the live window and
traffic's appearance alike, so a vehicle placed is present for every placement after it in the same step. Of two due
at one place in one step, the later waits. Recovery places no vehicle where the
resident Route does not hold it whole either: its target lies at least the vehicle's reach after the resident Route's
start, so a recovered vehicle's centre is always inside the coordinate domain. A
vehicle behind that, which recoveries backing 8 m each can walk back to after the Route behind it has been let go, is
placed there. A recovery's place keeps the one rule of a vehicle's place, a grid slot's
([Section gates](courses.md#section-gates-and-run-settings)): the vehicle's square footprint lies whole on the road,
no fixed object stands across its column from its rear to `PLACE_CLEAR_AHEAD` (32 m) ahead, and it overlaps no
present vehicle or standing object. Recovery takes the nearest such lateral, by centimetres, to the centre of its
recovery lane; where none is clear, the same a `backtrackDistance` behind, and so on. A recovery that reaches that first place without a free place, like an appearance
whose place is occupied, waits: the vehicle does not recover that step, and the next step judges it again. A manual recovery without a free place does nothing. These choose where a vehicle is placed; they move no vehicle.

### Authored contact response

A vehicle listing may add `contactResponse: "explode"`. With the field absent, contacts keep their existing physical
response. Only this authored policy enables the game sequence; vehicle identifiers do not choose it. It applies equally
to the player, rivals and traffic. Two listings give it, the [LOTUS 79 ARCADE SPEC](../vehicles/LOTUS_79_SPECIAL.md)'s and
the [McLaren M23 ARCADE SPEC](../vehicles/MCLAREN_M23_PP_SPEC.md)'s; both have two gears, which the M23's listing names `L`
and `H` (`gearNames`, [Vehicle physics](vehicle-physics.md#material-vehicle-and-driving-documents)), so the HUD shows
its gear by that letter.

A new contact with another vehicle, a course limit, a fixed collision object or a movable collision
object starts the sequence at any speed, including rest. Tire support, painted lines, visual scenery and timing gates
do not report solid contacts and cannot start it. Contact detection finishes before the race applies responses.

- `driving` → `exploding`: increment the event sequence once and let go of the controls: the vehicle keeps its motion
  from the contact and slides on with its brake applied, steering straight and no throttle, by its ordinary physics, its
  own tires on the road, against course limits, vehicles and objects as ever (K, 2026-11-08); a new contact starts nothing.
- The explosion lasts POLE POSITION II's 162 frames, its debris' life, at its screen's 60.606 frames a second
  (`CONTACT_EXPLOSION`, 2.673 s). Then the phase is `recovering`; the vehicle slides on braked and input cannot drive
  it. Manual recovery and the wrong-route recovery cannot bypass this interval.
- From its frame 174, 2.871 s, try the existing safe placement behind the vehicle, avoiding other vehicles and standing
  objects. If no place is free, keep waiting without another event. Successful recovery reconstructs the ordinary
  vehicle state at **0 m/s** and marks the step recovered, so route observers grant no gate or lap credit for the
  relocation.
- `protected` lasts 1 s after recovery. Driving resumes, but new contacts cannot start another explosion during this
  interval. Continuous contact never restarts a sequence: contact detection emits a start only after separation.
  After protection the response returns to `driving`.

Race time continues during the sequence; pausing the run pauses it with every other fixed-step activity. Each actor
owns its phase, elapsed time and event sequence, copied into its borrowed observation for effects. A fresh run starts
at sequence zero. Explosion affects no other vehicle beyond the ordinary contact force: there is no blast damage.
These durations, the braked slide and protection are game design, not claims about a real vehicle's fuel or safety.

From the contact the explosion draws by POLE POSITION II's player's car's script ([its
explosion](../originals/pole-position-ii/road-data.md#its-explosion)), its frame the seconds since contact times the frames
a second: on the frames the original draws its own car breaking up (pictures 0 to 2) the vehicle itself, sliding (K,
2026-11-08), and on its pictures 3 to 7 the fireball at their size, at its common base point as it moves, in place of
the vehicle, the two taking turns from frame 20 to 33; from frame 128 neither. Its debris, eight pieces, two thrown at
each of frames 8, 13, 22 and 27, is drawn until frame 162, moved once a frame by the original's rule in its 16-bit
integers from the vehicle's base point as it moves, right and forward as the vehicle faced at the contact (the auditor's
choice: the debris does not turn as the vehicle turns) and up, at the units its script gives; each explosion's random
words come from the run's seed, the vehicle and its sequence, so the same explosion of a run is the same. Every vehicle
that explodes plays the player's car's explosion, its own debris with it, as the original's rivals' (its kind 3, a
fireball alone) do not (K, 2026-11-08: the player's and the AI's vehicles move by the same physics, so they explode
alike). Fireball and debris cast no shadow and enter the scene's ordinary depth order; they touch nothing. During
`recovering` neither the vehicle nor a blast is drawn; recovery makes the vehicle visible again. The player's sequence
increment sounds one `explosion` recording and suppresses the ordinary impact recordings while stopped. Leaving or
replacing the run stops the recording; other vehicles' explosions are visual only, like their ordinary contacts. `npm
run contact-explosion` makes the script (`content/explosions/`) and the pictures (`content/images/`) from POLE POSITION
II's ROMs, with no course of an original's, and its `--check` compares them. The sound is POLE POSITION II's too, a
recording of 2.2 s ([Sound effects](audio.md#sound-effects)).

## Recovery

Airborne driving is ordinary; recovery applies only when driving cannot continue: an inverted
landing, a fall 3 m below the ground, not moving while drive reaches the wheels (stuck) or a manual request. The
authored contact response above also requests recovery after
its stopped interval. [Vehicle physics](vehicle-physics.md#airborne-state-and-recovery) owns the ordinary conditions. Recovery reconstructs
pose, velocities, wheels, actuators, powertrain and observations at known supported coordinates while
preserving steering/tire calibration and earned gates, locks and laps. Manual recovery is a race operation on the
player: the ordinary recovery toward the centre of its road, a progress baseline reset that awards
no progress, then a fresh player observation.

A driver asks for the player's manual recovery too (K, 2026-11-13 and 2026-11-15): a safety net that asks no cause,
and a driver's rule, not a recovery condition (`countSafetyNet`). A driver (a rival's, traffic's, the player's run
driver, the takeover or the reference run's) asks for it in the step either of two counts fills (reason `manual`, the
one recovery method); with no free place it asks again the next step.

- **Standing:** its vehicle has stood, `hypot(longitudinalSpeed, lateralSpeed)` below the speed deadzone (0.15 m/s),
  for `PLANNED_DRIVER.standingSeconds` (2 s, 120 fixed steps).
- **No progress:** its vehicle has gone `PLANNED_DRIVER.progressSeconds` (10 s; K, 2026-12-16) of
  steps without passing the farthest route station it has reached on this drive, laps included. A recovery sets that
  station again where it places the vehicle. Moving backwards is free within the count: one that gets past its
  farthest station before it fills asks for nothing.

Only running steps count: not READY, not after the run ends, not a step that recovered the vehicle, and not while it
explodes until its explosion's recovery (its no-progress count holds). Neither counts while it stands at its plan's
terminal (within `terminalClearance` and a cell of it: the road's end, the
takeover's stop), where it waits by design. The player's own input is no driver's and asks for nothing.

The fixed recovery policy is one immutable record (`RECOVERY_POLICY`) shared by every competitor; it holds
rules only, no live state or target resolution:

| Policy value        | Value    | Meaning                                                                                         |
| ------------------- | -------- | ----------------------------------------------------------------------------------------------- |
| `holdSteps`         | 44       | Consecutive fixed steps a condition holds before recovery (44 × 1/60 s ≈ 0.733 s)               |
| `stuckSpeed`        | 0.15 m/s | Speed below which a vehicle whose wheels drive counts as not moving                             |
| `fallDepth`         | 3 m      | Depth of the CG below the ground at which a vehicle has fallen                                  |
| `backtrackDistance` | 8 m      | Route distance recovery backs off, and a recovery's place steps back; loading coverage reads it |

The policy values are author values, neither derived from a model nor DEV settings: the wait (`holdSteps`), the stuck
speed and the fall depth among them (the fall depth K's, 2026-11-12). Recovery is not a run rule.

Every recovery is one: at rest, at the centre of the lane nearest the vehicle among those that run on across the next
seam, 8 m behind the farther of where it is and where it was last safe (K, 2026-11-12; the lanes that run on,
2026-11-17). Its reason (a condition, the contact response, wrong course or a manual request) changes neither its
speed nor its place.

Route recovery backs off from the farther of causal current chainage and last-safe chainage
([Vehicle physics](vehicle-physics.md#airborne-state-and-recovery)). The race owns target resolution: its
recovery placement (`recoveryPlace`: its target lateral from the lane field's `recoveryL`, behind any vehicle or
standing object in the way, see [Body contact](#body-contact)) is passed to recovery separately from the policy. Every
vehicle, driven or not, recovers to the centre of the lane nearest it (`recoveryLane`) of every lane there for its
vehicle (every lane wider than zero where none is) that runs on across the next seam: the lane the seam's lane order
hands across it (`carryAcross`'s reading) returns a lane beyond. At the Route's end every such lane is a candidate.
Where none runs on, which should not happen, the nearest of them all is taken and the lane field counts it
(`recoveriesNotRunningOn`, a development record). A driver whose vehicle a recovery placed drives on from there in
its next step: a driver that keeps a lane (traffic) takes the line of the lane it was placed in, and a racing line
driver (a rival, racing line traffic, the player's run driver or the takeover) takes the line from that lane's centre,
as on the grid.
Every spawn and recovery target, route-derived or explicit, passes one check (`standSupported`): its l
lies within the coordinate domain (`lateralAt`) and its surface has a material. Targets are race-made, so a
violation is an internal invariant failure (`Error`).
Known recovery coordinates use the shared route. Observers resynchronize once, suppress reset
crossing credit and update the player
camera before rendering. Unrelated internal faults propagate.

A vehicle put at a place stands over it, on a slope as on the level: its centre of gravity over `(s, l)` of the plan, its
ride height from the ground there along the ground's normal (`standAt`). What asked whether the place is free, where its
step begins and how far it has come thus read the one place.
