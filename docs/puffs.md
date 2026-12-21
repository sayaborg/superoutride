# Puffs

A puff is one cluster of particles a vehicle throws from its rear: tire smoke, spray, dust, a flame or sparks. This
document owns the puff document, which contacts and events throw puffs and where, the one flight every flying point
takes (a puff's and a knocked object's), the puffs' colors and pictures, and the limit on them (K, 2026-12-16).

## Puff document

`content/puffs/default.json` is the one `superoutride.puffs` version 5 document (manifest kind `puffs`, ID `default`):

```text
{format, version, groundTowardWhite,
 kinds:    {<kind>: {releaseDegrees, responseSeconds, riseMps, startDiameterMeters, growthMps, lifeSeconds,
                     particles, dotTexels, color?}, ...},
 surfaces: {<material ID>: null | {kind, joulesPerPuff, kilogramsPerPuff}, ...},
 sides:    {tire: {kind, joulesPerPuff}, body: {kind, joulesPerPuff}},
 events:   {exhaust: {kind}}}
```

The kinds are content data like material IDs (`smoke`, `spray`, `dust`, `flame` and `spark` today); code names none of
them. Six values say how its puffs move, grow and end: `releaseDegrees` in [0, 90), positive `responseSeconds`, finite `riseMps`, positive
`startDiameterMeters`, `growthMps` at least 0 and positive `lifeSeconds`. Two say how its pictures are baked
([Pictures](#pictures)): `particles` and `dotTexels`, positive integers. `color` (RGB555) is the kind's own color; a kind
the ground throws has none and takes the ground's ([Color](#color)).

Every surface material of the [material catalog](vehicle-physics.md#material-vehicle-and-driving-documents) has exactly
one surface record and no other material has one: null for hard ground, which nothing of flies, or, for soft ground, the
`kind` it throws, `joulesPerPuff`, the lost work per puff, and `kilogramsPerPuff`, the mass per puff of its layer a tire
pushes aside where it lies as a tread ([Treads](content-and-gameplay.md#treads)). Hard today: `ASPHALT` and `KERB`; soft: `GRASS`, `DIRT`,
`PACKED_DIRT`, `SAND` and `SNOW` throw dust and `WATER` and `OIL` spray. `sides` says what each touching side throws where the
ground is hard, as it wears: the `tire` (smoke) and the `body` (sparks), each with its work per puff. `events` says what
each event throws: the `exhaust`'s flame. A kind a surface names has no color of its own; a kind a side or an event names
has one. `groundTowardWhite`, in [0, 1], is how far flying ground's color goes toward white ([Color](#color)). One
function checks it, one a kind's six motion values, one its `particles` and `dotTexels`, one a work per puff and one a
mass per puff;
admission and DEV use them. An unknown kind or material is an `unresolved_reference`. The build delivers the document
as authored, and the game loads it and bakes every kind's pictures from it once, at startup ([Pictures](#pictures)).

## Throwing

A puff comes from a vehicle's rear alone (K, 2026-12-16), in one of two ways: from the work a rubbing contact loses, or
one per event. The vehicles that throw are the player, the rivals and the traffic whose route position lies within the
drawing depth of that step's camera (`RENDER_NEAR_DEPTH_METERS` to `RENDER_FAR_DEPTH_METERS` ahead of it); the others
throw nothing and carry nothing.

**What flies.** What flies is the rubbed face's (K, 2026-12-16). On hard ground the touching side wears: a tire throws
smoke, the body sparks, the `sides` records. On soft ground the ground flies, whatever touches it: its own surface
record. The ground is read at the contact's point on the Route (`locateLocal`, then the tread lying there, else the
Route's material there); a point with no material throws nothing. A wall has no material and is hard: the body rubbing it always wears and throws sparks,
whatever ground lies below.

**From lost work.** Every fixed step (`SIM_DT`) each throwing vehicle adds each rubbing contact's lost work over the
step, read from what the physics and the race already observe, over the work per puff of what flies there, to that
contact's carried fraction, and throws one puff each time the fraction reaches 1. The contacts:

| Contact                          | Lost work over the step                                                                                                                                                                       | Where the puff leaves, and how fast                                                                     |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| A rear tire and the ground       | Its share of `slidingPower * SIM_DT` ([Observations](vehicle-physics.md#observations)); on soft ground also of the rolling resistance's, `rollingResistance * load * \|wheelSpeed\| * SIM_DT` | Its patch, as below                                                                                     |
| The bottomed body and the ground | The kinetic energy the suspension bump stops took, either axle (`rubs.bottom`)                                                                                                                | The body's rear end, in its middle, at the road's height, as below                                      |
| The body and a wall              | The friction work of the solid walls that push it (`rubs.wall`, [Barrier lines](content-and-gameplay.md#barrier-lines))                                                                       | The body's rear end, at its corner on the wall's side (`rubs.wallSide`), at the road's height, as below |

The body rubs a solid wall alone (K, 2026-12-16): a wall is a thing in the course, while a course limit, a Route end or
a seam's step is a line of its rules and throws nothing. What the body throws leaves with the body's velocity over the
ground (its body-frame speeds `longitudinalSpeed` and `lateralSpeed`), turned up by the kind's `releaseDegrees` φ as the
tread's speed is: its horizontal part times `cos φ`, and the speed times `sin φ` up, so a spark from a fast bottoming
flies in an arc behind the vehicle. The front tires throw nothing. Hard
ground throws nothing for rolling: the work does not break it up. The body's rear end
takes its overhangs as equal: `(frontAxle - rearAxle)/2 - overallLength/2` along the body from its centre, and its
corner `overallWidth/2` to the side. Nothing draws randomness.

**The rear tires' patches.** Each rear tire reads its own ground ([Vehicle physics](vehicle-physics.md)): its patch
lies `rearAxle` behind the body's centre and half the rear track to its side, turned by the body's yaw, and it carries
its own fraction, its share of the rear's work (a half with a track). A two-wheeler's track is 0: its one tire throws
from the middle with the whole work. On a tread of soft ground a tire also adds the mass it pushes aside over the step,
`ρ w d v SIM_DT` ([Treads](content-and-gameplay.md#treads), `v` the rear tire's speed over the ground), over the
surface's `kilogramsPerPuff`, to its fraction. A puff leaves where the tread has turned `releaseDegrees` (φ) of its kind past the
patch: `-sign(wheelSpeed) * r * sin φ` along the body and `r * (1 - cos φ)` above the road's height there, `r` the rear
wheel's rolling radius. In the wheel's frame (forward, right, up) it leaves at

```text
(longitudinalVelocity - wheelSpeed * cos φ,  lateralVelocity,  |wheelSpeed| * sin φ)
```

turned by the body's yaw into the world and then along and across the Route's heading at its route position. At φ = 0 a
puff leaves with the patch's slip velocity (smoke); above 0 a faster wheel throws it higher (water, dirt).

**One per event.** An event throws one puff of its kind from a vehicle: the one entry takes the vehicle and the event,
in the step it happens. The exhaust's events are each afterfire the powertrain counts (`powertrain.afterfire` rising
by one) and the fuel cut coming in (`powertrain.fuelCut` turning true); a vehicle first seen throws none for what it did
before. Its puff leaves the body's rear end, in its middle, the rear wheel's rolling radius above the road, with the
body's velocity, so a flame goes on with the vehicle until the air leaves it behind.

## Flight

Every flying point, a puff and a knocked roadside object's piece ([Roadside objects](content-and-gameplay.md#roadside-objects))
alike, moves by one function (`fly`, `src/core/flight.ts`) on the Route: its route position (`s`, `l`), its height and
its speeds along, across and up. Still air catches it with the time constant τ, and a steady pull `a` (its weight less
its buoyancy, up positive) acts on it, so its velocity settles to `(0, 0, aτ)`:

```text
dv/dt = a * up - v / τ
```

Each fixed step solves this exactly, so it is stable however small τ is. With `x = SIM_DT / τ`:

```text
k = exp(-x)                                carry = SIM_DT * (1 - k) / x       drift = τ * (SIM_DT - carry)
s += speedS * carry                        speedS *= k
l += speedL * carry                        speedL *= k
y += speedY * carry + a * drift            speedY = speedY * k + a * carry
```

A point the air never catches (τ infinite, `x = 0`) takes their limits, `carry = SIM_DT` and `drift = SIM_DT²/2`: its
parabola under the pull alone. In the step its height reaches the road's height at its new route position it lands: it
lies on the road, at rest.

A puff's τ is its kind's `responseSeconds` and its pull `riseMps / responseSeconds`, so it settles to `riseMps`. A
knocked object's τ is infinite and its pull gravity, `-VEHICLE_GRAVITY`. A landed puff stays where it lies. A puff's
diameter is `startDiameterMeters + growthMps * age`; it ends when its age reaches `lifeSeconds` or when it leaves the
resident Route. At most `PUFF_LIMIT` (256, an author's value for performance to be judged on devices) are alive; a new
puff beyond it replaces the oldest. A step throws at most `PUFF_LIMIT` puffs in all, since more would only replace its
own; the whole puffs its work carries past that are let go and only the fraction of one is kept, so a step's work is
bounded whatever the records ask.

## Points

A roadside object that moves is a point of this one flight, and holds only what starts it and how fast
([Roadside objects](content-and-gameplay.md#roadside-objects)): a hit throws it whole or breaks it into pieces, each a
point given its share of the push, or a vehicle coming within its `near` distance before it sets it off whole at its
own speeds along, across and up. A point started upward flies under gravity and lands, as a knocked one; one started
level (`up` 0: a balloon, an animal or a person running, dust) is carried: it moves at its speeds and keeps its height
over the road, never landing, which is the one place the pull is 0. A carried point moving across may walk `between`
two laterals (TURBO OUTRUN's walkers and CHICAGO's bridges, Stage MO-4): past either it turns back, the overshoot
reflected and its speed across reversed, and while it moves right it is drawn mirrored, as its original draws it. A knocked point stays knocked for the run; a started
one is gone once its occurrence leaves the resident Route, and the Route's next occurrence of its Section (a lap on)
meets it standing again.

## Color

What flies takes the color of what wore (K, 2026-12-16). Flying ground, dust or spray, takes the ground's color where it
leaves, or a tread's where one lies (its picture's linear-light mean color, [Treads](content-and-gameplay.md#treads)),
taken toward white by the document's one `groundTowardWhite` `m` (K, 2026-12-17): fine flying grains scatter
light and look paler than the ground they leave, so dust over grass stays seen. Each RGB555 channel `c` (0–31) becomes
`round(c + (31 − c) m)`: the hue stays, the color grows lighter and paler. The ground's color is the one it is drawn in
there, read as the ground sampler reads its Strips at the camera's own depth, so a ground darkening far away gives its
near color; where the ground is transparent nothing is thrown. Smoke, sparks
and a flame take their kind's own `color`. A material comes from the ground's color ([The ground beside the road](original-road-data.md#the-ground-beside-the-road)), so a
color gives a material, which gives what flies and its color.

A picture has one color: its palette is the transparent slot and that color, and each picture is resolved in a color
once, as a course image is in a named palette.

## Drawing

A puff is drawn each frame as a board standing at its base point, with no shadow, ordered by depth among the
other pictures ([Architecture](architecture.md#sprites-and-painter)): the size of its kind whose diameter is nearest its
own by ratio (the smallest or largest beyond them), the shapes of that size taken in turn by the puff's birth order, in
its color. The rear's puffs leave behind the player's body and are drawn over it.

## Owners

The observer owns the puffs as it owns its vehicle pictures (`createPuffs` in `src/view/puffs.ts`); the race
knows nothing of them. A run advances them in each fixed step after the race's advance, from `race.observe()`'s player,
rivals and traffic, with the step's camera and scene (its Route readers and its ground's color), and draws their
pictures through the scene's `pictures`, beside the other vehicles' `vehicles`; each run assembly, a DEV rebuild's
included, starts with none. The attract demo runs through the same step. The driving scenarios advance them every fixed
step and draw them in the frames they render, checking the limit and that a replay draws the same.

## DEV

With `dev=1`, DEV's PUFFS group ([Browser](browser.md#dev-controls)) replaces the records new puffs are thrown with: how far
flying ground's color goes toward white, a kind's six motion values, its `particles` and `dotTexels` and its color, a surface's hard or soft ground and its kind, work per puff and mass per puff and its treads' depth (the physics'
`TREAD_DEPTH`, which DEV alone replaces), a side's kind
and work per puff and the exhaust's kind, under the same checks as admission. A changed kind's pictures are baked anew from it. A puff keeps its kind's values as they
were when it was thrown. The export saves the records as this document in the saved layout, to adopt as content.

## Pictures

A puff is a cluster of particles released at once (K, 2026-12-16): they neither multiply nor vanish, and the air's
turbulence spreads them in a bell, a normal distribution, so a puff twice as wide is a quarter as dense. No picture
is saved: when the game loads, one function (`puffPictures` in `src/image/puff-pictures.ts`) bakes each kind's pictures
from its values in this document, once per kind record, and a puff draws the baked pictures. The same values bake the
same pictures, texel for texel:

- Each kind draws, from a seed of its own name, `particles` points of a unit two-dimensional normal distribution.
- Its size of diameter `d` places the same points `σ = d/4` from the centre, so the same particles drift apart from size
  to size. The picture is `d × 40` texels square, standing on the middle of its bottom edge.
- Each particle is a square dot `dotTexels` wide; overlapping dots are one, so a small size has a solid core and a large
  one is sparse. Points beyond the picture's edge are not drawn. No outline, shading or shadow: a puff casts none.
- The sizes are the steps of one ladder, 0.25 m and every fourth root of 2 (about 1.19) above it, fine enough that a
  puff growing from one size to the next moves its dots by little, from the step nearest the kind's
  `startDiameterMeters` to the one nearest its last diameter, `startDiameterMeters + growthMps * lifeSeconds`; a kind
  that does not grow has one size. Each size has two shapes from two seeds, named `puff-<kind>-<step>-a` and `-b`.

A picture is an opaque course image, made in memory, with one color, slot 1 of its one palette, `dot`, which the game replaces with the
puff's color. No picture of an original is used: one set serves every course.

Opaque pictures follow the original hardware. In MAME's Out Run driver the sprite shadow pen (0xA with the shadow
flag, `(pix & 0x400f) == 0x400a` in `src/mame/sega/segaorun.cpp`) darkens or brightens what lies beneath according to
the top bit of that pixel's own palette entry (`newval & 0x8000` in `src/mame/sega/segaic16.cpp`), so a sprite cannot
brighten everything beneath it evenly: the hardware had no translucent smoke.
