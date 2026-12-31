# Next task checkpoint

The open work, in the order it is taken up. What the game is now is each specification's ([index](README.md)); rationale
and evidence are the PRs'; how work is done and released is [AGENTS](../AGENTS.md)'. Each stage first consolidates the
structure its later PRs consume.

## Order

Awaiting K's DEV check: [Stage WR](#stage-wr--everything-by-the-one-straightened-world),
[Stage HP](#stage-hp--drawing-by-runs), [Stage HR](#stage-hr--the-display-resolution-mode),
[Stage VR](#stage-vr--vertical-radii-and-grade-limits-in-three-groups),
[Stage WX](#stage-wx--weather-a-state-of-a-stretch-of-the-course),
[Stage BS](#stage-bs--board-shadows-by-one-light),
[Stage JX-5](#stage-jx-5--the-jaleco-skies-at-their-scenes-own-rows),
[Stage JX-7](#stage-jx-7--the-jaleco-roads-past-the-goal-as-far-as-their-objects-are-drawn),
[Stage FX](#stage-fx--what-flies-from-a-vehicles-rear), [Stage MO](#stage-mo--what-moves-beside-the-road-points-or-vehicles),
[Stage BX-4](#stage-bx-4--big-run-back-on-one-road), [Stage SR](#stage-sr--the-flattest-road-a-screen-shows) and
[the vehicles](#vehicles-what-k-has-yet-to-see-or-decide).

Awaiting K's decision: [Stage FS](#stage-fs--the-shadows-at-the-pictures-feet) on main,
[passing in traffic](#stage-ap--passing-and-braking-in-traffic), [Stage GR](#stage-gr--ghost-riders),
[Stage TF](#stage-tf--traffic-in-two-kinds), [Stage OS](#stage-os--the-games-own-series-named-by-their-way-of-playing),
[the card UI](#card-ui) and the [pending product decisions](#pending-product-decisions).

To do, in order:

1. [Stage WE](#stage-we--wec-le-mans-24)'s WE-7, then K's DEV check of it and of
   [Stage LB](#stage-lb--every-circuit-closes)'s courses.
2. [The treads](#treads-things-lying-on-the-ground-that-a-tire-treads) on the originals' courses, then K's DEV check.
3. [Stage RV](#stage-rv--rendezvous)'s RV-5, measured again.
4. [The brush tire](#stage-tr--the-brush-tire)'s motorcycles' tuning.
5. [Stage CS](#stage-cs--cisco-heat-from-the-roms)'s close, once K has confirmed its defaults.
6. [RD-6e](#courses-of-the-originals), once K's recordings come.
7. [Stage 16](#stage-16--produce-product-courses).

## Stage WR — Everything by the one straightened world

K's decision (2026-12-19): everything the frame shows follows the one world the projection draws truly, `(s − s_c, x_r,
Y + h)` ([Height and projection](specifications/architecture.md#height-and-projection)); the deliberate departures stay
(depth is the road's distance, the view ends where the road turns 90°, pitch turns the numerator alone, the sky a
cylinder, the player never hidden, the vehicles' light straight down).

- VS (K, 2026-12-20): a shadow is made with its picture and drawn as its picture is placed; a vehicle's is the shadow
  its drawn picture has, beneath its base point on the ground, and every board's, a flying object's too, lies on the
  road's grid moved by the light as far as it is raised.

What remains is K's DEV check of the shadows so drawn (Stage VS).

## Stage HR — The display resolution mode

K's decisions (2026-12-17): pictures keep their pixels and are point-read; where they stand and the road's ground are
drawn up to the display's resolution, with no smoothing; a setting chooses it. Coordinates stay logical; a scene frame
has one fineness `k` ([Scene fineness](specifications/architecture.md#scene-fineness)).

What remains is K's DEV check: SETTINGS' RESOLUTION above 320x240, the road's edges and stripes finer, the pictures their
own pixels drawn larger, the HUD as before; and how fast each step runs on K's devices.

## Stage HP — Drawing by runs

K's decisions (2026-12-17): DISPLAY is too heavy, and the drawing is made fast for every fineness, `k = 1` on the
same way; no pixel changes at any `k` ([Scene fineness](specifications/architecture.md#scene-fineness)).

What remains is K's DEV check of DISPLAY's speed.

## Stage VR — Vertical radii and grade limits in three groups

K's decisions (2026-12-16): every original's least vertical radii and grade limit are its group's, three rows in one
table ([Vertical curves](originals/README.md#vertical-curves)): a public road's 500 m and 100 m, 30 %; a circuit's
700 m and 140 m, 30 %; a steep or off-road course's 100 m and 20 m, 60 %, BIG RUN's among them. A dip's radius is a
fifth of a crest's. No downforce is added; a car may bottom out and may jump.

For K to look at in DEV:

- CONTINENTAL CIRCUS GERMANY about 2,600 m, OUTRUN A's COCONUT BEACH's end about 3,950 m, ENDURO RACER's slopes now within 60 %, BIG RUN SPECIAL STAGE 4's crest that was 74 m. (VR-3)

## Stage WX — Weather, a state of a stretch of the course

K's decisions (2026-12-16): weather is a state of a stretch of the course, what falls (rain, snow, sand) and the wind
(none, across); an original gives where and what falls and its particle's pictures and colors, and the particles move by
physics, not by the original ([Weather](specifications/courses.md#weather)). K's decision (2026-12-18,
Stage WX-2): how many particles, how near the car and how fast the wind drives them are TURBO OUTRUN's; only their fall
is physics ([Calibration](specifications/calibration.md#weather)). A stretch of rain is wet (`isWet`); the grip, sound
and puffs of a wet road are the surface materials' review (`WET_ASPHALT` left the materials in Stage MT-2). CONTINENTAL
CIRCUS's rain, by time and chance, is not carried over.

For K to look at in DEV: WASHINGTON D.C.'s rain, PITTSBURGH's snow and blizzard, ATLANTA's sand and DENVER's snow
([TURBO OUTRUN's weather](originals/turbo-outrun/road-data.md#weather)); the particles as many and as near as the
original's ([Calibration](specifications/calibration.md#weather)); how a stretch looks as the car comes into it and
leaves it; whether ATLANTA's particles are sand and PITTSBURGH's wind-driven ones snow (the audit's reading of their
palettes, in K's table).

## Stage LB — Every circuit closes

K's decision (2026-12-23), revising Stage OL's of 2026-12-14 and 2026-12-16: every CIRCUIT's lap closes in place,
heading and height ([Cut lines, Links and order](specifications/courses.md#cut-lines-links-and-order)),
POLE POSITION II's, FINAL LAP 2's and CONTINENTAL CIRCUS's on their models again ([Plan from a curve
table](originals/README.md#plan-from-a-curve-table)). WEC LE MANS 24 stays as it is, a LINEAR course.

For K to look at in DEV:

- the sixteen courses' shapes, and FINAL LAP 2's JAPAN's underpass where its road passes under itself.

## Stage WE — WEC LE MANS 24

K's decisions (2026-12-11 to 2026-12-16):

1. WEC LE MANS 24 returns to ARCADE TRIBUTE, revising its leaving out of 2026-11-08
   ([Reference games](specifications/product.md#arcade-tribute)).
2. Its set is `weclemana`, version 2.00. Its graphics ROMs' swapped address lines and data bits are keyless wiring, read
   as the ROMs' arrangement, not as encryption ([Rules of the originals](originals/README.md#rules-of-the-originals)).
3. Its course is LE MANS, its original's race as it runs it, laid end to end and not closed: its curve table's arcs at
   its own metres and angles over its three laps from its place at GO (0x1F00 positions before the line) to the line's
   fourth crossing, its heights at factor 1 with no mean taken off. The course closed on K's model `sarthe_1986`
   (LA SARTHE) is discarded (K, 2026-12-16).
4. Its rivals are not mapped to the course; the series' rule places them. The original's condition at position 0x70000
   is written in its chapter as a fact alone.
5. Its kerbs are flat Strips: kerbs are paving. Its paving is 3.5 lanes wide (K, 2026-12-16).
6. Its times of day change from gate to gate (K, 2026-12-14; kept 2026-12-16): a changing step over the whole stretch
   and a holding one keeping its time; all five times show.
7. Its grade, rising lap by lap, is a separate matter (K, 2026-12-16).

Its series runs its product course with a stand-in for each part, the MP4/4 the player's (K, 2026-12-31; [its
series](specifications/series-and-races.md#series-documents)). To come:

- its Group C cars, once K's car model exists: the player's, its rivals' and its traffic's, each named in the series'
  document;
- its title and race music, once K has chosen from the original's;
- the product course's grid in K's pattern (2026-12-31): a pair on either side and one in the middle by turns, the player
  third.

- WE-7: its chapter, research note and measured products; this section removed (by K's word).

For K to look at in DEV:

- the laps rising one over another, the turns at their original angles, the objects at the start, at the finish and in C12 and C13, the five times of day, the road's width. (WE-8)

## Stage BX-4 — BIG RUN back on one road

K's decision (2026-12-11): BIG RUN comes back with nothing added to the engine. One road is driven (the one its program puts its car on) and one
height laid; where its two roads part in height, the road not driven is not drawn and its ground's color lies in its place; road 1's
objects stand at its own height; the pictures between the roads stand where the original places them, boards baked
to the heights apart. Its heights' factor is its lens ratio, 2.676 (K, 2026-12-16, [Stage
VR](#stage-vr--vertical-radii-and-grade-limits-in-three-groups)).

What remains is K's DEV check: STARTING RUN's bridge about 2.6 km from its start and SPECIAL STAGE 4's green start
(BX-6); STARTING RUN's left of the road about 200 m and 950 m from its start (BX-5); STARTING RUN's town's banners and gate (41,800 to 46,000) and SPECIAL STAGE 1's row
of 0x990 from 291,400; the people at STARTING RUN's start and goal, VICTORY RUN's 0x174C and SPECIAL STAGE 3's
0x17F4 standing on the road at half their former size; the faces' facing; pictures filled where they were clear (STARTING RUN's 0x2118, 0x2370
and 0x23B8 to 66,000; the crowds 0x0744 and 0x0750 at every stage's start and goal); no new dark blocks (STARTING RUN's
0x13A4 from 174,500 to 187,600, and 0x0750's crowd, whose color 0 lies under their feet like a shadow).

## Stage BS — Board shadows by one light

K's decisions (2026-12-11 to 2026-12-19): every standing course picture casts a shadow the game makes from it by one
light fixed to the road, and what lies below its base point lies on the road ([Board
shadows](specifications/architecture.md#board-shadows), [Pictures on the
road](specifications/architecture.md#pictures-on-the-road)).

For K to look at in DEV:

- the shadows: OUT RUN's START, CHECK, GATEWAY arch and desert gate; SUPER HANG-ON's START and trees; TURBO OUTRUN's
  Washington D.C. and Miami; CONTINENTAL CIRCUS's boards; POLE POSITION II's FUJI, SUZUKA and SEASIDE, on ground now
  drawn; WEC LE MANS 24's, BIG RUN's and CISCO HEAT's standing, raised and face scenes; a band of TOP SPEED or
  CHASE H.Q.;
- raised and sunk pictures' shadows: OUT RUN's desert CHECK, SUPER HANG-ON's START, TOP SPEED's beams;
- lying parts, turned and beside the road: OUT RUN's COCONUT BEACH and desert, TURBO OUTRUN's water and roads;
- looking back: the attract demo's FRONT, FRONT QUARTER and APPROACH shots on OUT RUN.

## Stage JX-5 — The JALECO skies at their scenes' own rows

K's decision (2026-12-17): each scene's sky at the row offset it is loaded at, its plane's moves up and down not
taken (replacing CHF-7's and BX-4l's levels a plane rests at, 2026-12-16).

What remains is K's DEV check. For K to look at in DEV: CISCO HEAT's STAGE 5 at about 4.1 km and BIG RUN's SPECIAL
STAGE 1 at about 1.5 km (the city and the hills on the horizon, as the original shows them).

## Stage JX-7 — The JALECO roads past the goal as far as their objects are drawn

K's decision (2026-12-18): what the original draws past the goal from before it stands on its course too, its road laid
on past the goal as far.

What remains is K's DEV check: BIG RUN's SPECIAL STAGE 2 and CISCO HEAT's STAGE 3 looking ahead from 300 m and 100 m
before the goal.

## Stage FS — The shadows at the pictures' feet

K's decision of 2026-12-12: a shadow painted at a standing picture's feet is taken where the picture is raised, by one
rule over every original, leaving one rather than taking too much ([Shadows at the
feet](originals/README.md#shadows-at-the-feet)). K's table may keep one or take one the rule leaves; it keeps SUPER
HANG-ON 062's, the black at its pillar's sides its body (Stage FS-b).

For K to look at in DEV: the pictures it takes standing on the ground, with no dark band at their feet; those it keeps.

## Stage FX — What flies from a vehicle's rear

K's decisions (2026-12-16): what flies from a vehicle is one flight, two ways to throw and dots
([Puffs](specifications/puffs.md)). Every flying point, a puff and a knocked object, takes one flight under gravity and
still air; a puff is thrown from the work a contact loses (the rear tire on the ground, the body bottoming) or one per
event (the exhaust's afterfire and fuel cut); on hard ground the touching side wears (smoke, sparks), on soft ground the
ground flies in its own color; all from the vehicle's rear; the pictures are clusters of dots, one set for every course.
The exhaust has no position of its own per vehicle (K to consider later). Stepped-on pictures' and wet stretches' puffs
come later, through the same event entry and color.

For K to look at in DEV: launch and spin smoke (the dots coming apart and fading); dust off the road in the ground's
color (OUT RUN's GATEWAY, COCONUT BEACH); ENDURO RACER's fords; bottoming sparks at CONTINENTAL CIRCUS GERMANY and
COCONUT BEACH's end; the flames at the rev limit and throttle off; flames and sparks on night stages.

## Treads: things lying on the ground that a tire treads

A puddle, a drift of sand or snow, stones or mud is a thing with a material and a depth ([K's
rule](specifications/courses.md#treads), 2026-12-18). Its mechanism is made; every value is provisional
([Calibration](specifications/calibration.md#treads)). Left: the treads on the originals' courses.

## Stage MO — What moves beside the road: points or vehicles

K's decisions (2026-12-17): what moves beside the road, in every original, is of two kinds alone. A vehicle (a car
parked, a taxi crossing) meets vehicles as a vehicle does; everything else is a point: what a hit throws whole, what a
hit breaks into pieces, and what moves by itself (balloons, ostriches, dust, people running), each one flight
([Flight](specifications/puffs.md#flight)) that a hit or a vehicle coming near starts. CISCO HEAT's cable car stands, as
its original's does. The rules are not to grow.

- The cars parked are left for CISCO HEAT's series (K, 2026-12-17); how they are placed is not designed.

For K to look at in DEV: CHASE H.Q. STAGE 1's dustbins, TURBO OUTRUN's flags, BIG RUN's breaking fences, BIG RUN's
ostriches (STARTING RUN, about 1,300 m), CISCO HEAT STAGE 1's balloons and its taxi (244,500, about 4 km), TURBO
OUTRUN's walker on NEW YORK's CHECK POINT gate.

## Vehicles: what K has yet to see or decide

Physics beyond vehicle content and the contact response needs K's word first.

[Each vehicle's page](vehicles/README.md) owns its sources, its estimates, its pictures' notes and what was not read.
What K has not chosen (the IDs and set names, the colors, their base colors and order, the default, the estimates, an
exhaust's form) is the stage auditor's and stands until K changes it.

Across vehicles, for K:

- **Wheel radii.** TESTAROSSA, the RX-7 Turbo II and the F40 drive on their tyres' nominal radii; the 959, the 928 S4,
  the 911 Turbo 3.3, the GTO, the Turbo Esprit and the Countach on the [road cars'
  conventions](vehicles/README.md#road-cars), 2 to 7 % under, while their pictures draw the nominal. Whether to make one
  rule.
- **Two-wheelers' center of gravity.** 0.30 of the wheelbase high for now (K, 2026-11-18). The NSR500 of 1984 with its
  rider is estimated at 0.66 m (0.48 of the wheelbase), where a lifted wheel holds at 15° and the bike brakes and
  launches at about half the planned rate; to be settled for every two-wheeler together (the estimate and its
  measurements on `claude/nsr-6-cg-0.66-record`).
- **The greys' steps.** Amber indicators, side markers and red reflectors are drawn in the greys (the 911 Turbo 3.3's
  rear band, the GTO's outer tail lamps, the Beetle's, the F-150's and the Stingray's lamps, the F-700's corner lamps);
  their own colors need the baking to split the greys' steps, or K's key colors on a repainted model.
- **Bodies' waves.** Only windows (and a few faces K named) are made flat; how to smooth a body's other faces is not
  decided.
- **Spacing and tyres when every set is baked again** (K, 2026-11-25): the baker chooses the spacing from a texel's size
  at the nearest point (now 0.004 m in 21 recipes and 0.008 m in 23), and every model's tyres are round, the centre
  one radius up and the lowest point on the road (the models before the F-150's float a few millimetres).
- **Base colors** are provisional, not measured from paint samples, and metallics are flat colors; which colors each
  car was offered in is mostly not checked against the maker.
- **Engine sounds** ([Calibration](specifications/calibration.md#exhaust-topologies)): every real tube's length and
  diameter is an estimate from parts diagrams and photographs (about ±20 %), each sound's note naming its sources, to be
  replaced where measured dimensions are found; the turbines' room is set by ear; the 959's cross tube and the F40's
  pipe between the manifolds are in the cars and not written. The engine sound's load on real devices is not yet seen.
- **CHASE H.Q.'s cars** (the 928 S4, the Turbo Esprit, the Countach, the 911 Turbo 3.3, the GTO): its turbo and beacon,
  the cars' own tire values and their steering pictures. TURBO OUTRUN's turbo button is likewise the series'.
  The unidentified box truck of the two games' vehicle report is deferred.

To look at in DEV, by vehicle (each with its SELECT VEHICLE colors and default, its sound revving and driving, and how
it reads small and far away):

- **NSR500 of 1984**: the back seen riding (the leathers' shading, the V, the tail, the four outlets, the black knees),
  the spun wheels, the eight liveries, cornering on the default tire. Not decided: the tire's real values, the
  liveries' values, a source for the six ratios, the 1984 machine's wheelbase and front tire, the description (195
  characters, over 190), and SUPER HANG-ON AFRICA's second stage, where the reference run runs wide into the limit twice.
- **XR600R of 1985**: the back seen riding (the yellow suit, the tail's brake lamp, the right-hand silencer, the thin
  front wheel), the liveries WHITE/RED and ORANGE/BLACK, its attitude on dirt and hills, hitting rocks and logs, the
  single's sound as a rival. Not decided: the static front share, the redline and torque curve (no source), its top
  speed (141 km/h against a 1985 test's 133.6 km/h), the tire's real values, the liveries and the rivals', the light,
  the description, the sound's values, the 1985 front tire and caster.
- **TESTAROSSA** (closed by K, 2026-11-19, no change asked): BIANCO and ARGENTO close in the pictures, the red's steps
  grainy, the roughness and finish values, little glare from the front; second gear, compression and mass not checked
  in primary sources.
- **959 of 1987**: the gears G to 5 on the HUD and card and the `G`'s form; G's shortness, fifth's pull, the pull below
  2,500 rpm; the white's bright faces and the dark grey; the rival in TURBO OUTRUN, its ▼ RIVAL mark's height and pace.
- **928 S4 of 1987**: the black body read through its reflections; the bright panel between the tail lamps; the eight
  colors told apart far away; the banks meeting at the rear, the 675 rpm idle; first's shortness, fourth's and fifth's
  pull.
- **911 Turbo 3.3 of 1986**: CLUBMAN's 911 CUP's sixteen colors; the windows against the matt black; the wing's rim, the
  grey band, the brake lamps and bumper guards; the white rims. Not decided: the rear track (1,501 mm, some sources
  1,492 mm).
- **GTO of 1984**: the windows against their matt frames; the upright rear window and its black well; the tail lamps
  and how they light; the white rims; the tyres under the arches.
- **Beetle 1500 of 1968**: the exhaust's picture (four primaries, two tails); the windows against the matt black.
- **F-150 of 1975**: the box's inside in the body's color, the smooth tailgate and bumpers, the rear step; its size in
  the lanes.
- **Corvette Stingray of 1970**: the fenders' gaps (13 and 20 mm); the outer two lamps alone lighting under the brake.
- **F-700 of 1980** and **Cargo CF6000 of 1986**: the back whole to the top, without speckle; the eight boxes told
  apart; the logo in each color (its width, the rear's lower band and the logo's blue are the stage auditor's); the
  brake lamps (the Cargo's two low on the box); how they sit in the lanes.
- **Nova of 1975 and its police car**: the V8 through one crossover; the doors' star, a few pixels. K's plans not built:
  the police car as CISCO HEAT's own car and TURBO OUTRUN's police, the Nova in CHASE H.Q.'s traffic.
- **325i Convertible of 1986, 240D of 1977 and 928 S4 of 1987**: they wear the US cars' bumpers and lamps until K's
  models of the European cars ([Markets](vehicles/README.md#markets)).
- **325i Convertible of 1986**: its pictures' set is named for the 1987 car until K's model of the 1986 one; on the
  present pictures, the two blues told apart; the rear indicators' amber, barely shown; the brake lamps.
- **Econoline E-150 of 1983**: the chrome in the greys; its length with the guard and spare (5.488 m against the
  definition's 5.253 m); the rack's top at 2.085 m.
- **Morris 850 of 1960**: idling at 500 rpm; the three colors' order; the wipers' posts, bumps of about 3 cm; the amber
  lenses above the rear lamps.
- **SJ 410 Pick-up of 1983**: the roof bump's trace above the windscreen; the red sliver inside each rear lamp's frame;
  the bed's inside in the body colour. Not decided: OUT RUN's traffic as the original's six vehicles at the ROM's
  weights.
- **240D of 1977**: the bonnet's star and the boot's lettering (kept, K); the rear lamps' outer ends, amber and reddish.
- **Wrangler of 1987**: the eight colors (K has not seen them); the driver and seats, greyish on every color; the glass,
  the windscreen's front face alone; the matte black top, roll bar, flares and bumpers.
- **LTD Country Squire of 1979**: the woodgrain, one brown of two steps; the window rings; the silver rack among the
  greys. Not decided: the traffic it joins and its weight.
- **Supra Turbo of 1987**: the brake lamps (outside the dividers, and the wing's lamp); the panes ringed in matte black.
- **300ZX Turbo of 1987 and its police car**: both still wear pictures of the 1984 car. When K's 1987 models are baked, the
  sets, their names and their colors become 1987's (HOT RED, SUPER WHITE, THUNDER BLACK, DARK GREY METALLIC, RED PEARL
  METALLIC and others, [xenonzcar.com's chart](https://www.xenonzcar.com/z31/colorchart.php)), and the 1984 sets go. Its
  weight has no source of Nissan's. On the present pictures: the brake lamps (the upper row); the police car's star, `JALECO` and roof
  lamp, drawn by the stage auditor after the original's pictures, not copied.
- **Sedan deVille of 1980 and its police car**: the eight colors of body and roof; the fenders over the tyres; the
  police car's white doors, roof and pillars, star, `JALECO` and roof lamp.
- **Firebird Trans Am of 1979**: the bird and TRANS AM in gold; the brake lamps, a red band under the black rear lamps;
  the black's brightest step near white.
- **M3 of 1987**: the brake lamps; the tyres' upper halves inside the fenders; the windows ringed in matte black.
- **V8 Vantage of 1987**: the brake lamps and fog lamps; the lettering made body colour and silver; the bright trim.
- **Corvette C4 of 1984**: the brake lamps inside the four round rear lamps; the rear plate's trace; the sound at the
  5,000 rpm redline; the overdrive `o`.
- **F40 of 1988**: acceleration, top speed and fifth's pull in TURBO OUTRUN; the back (four lamps, the mesh panel), the
  engine cover's reflection, the front tyres about 3 cm in.
- **Turbo Esprit of 1984**: the wedge's edges on white and black; the louvre's dark grey, not crushed to black; the
  flat rear bumper and its brake lamps; how low and wide beside the 928 S4.
- **Countach 5000 QV of 1985**: the yellow's brightness and shaded side; the wing, badge and brake lamps; the airbox
  and the NACA ducts.

## Stage OS — The game's own series named by their way of playing

The game's own series are one series a way of playing (K, 2026-12-19;
[Product](specifications/product.md#the-games-own-series)). What remains is K's: CANNONBALL's and SIDEWAYS' own
pictures, now copies of TURBO OUTRUN's and CLUBMAN's.

## Stage RV — RENDEZVOUS

RENDEZVOUS is made ([series](specifications/series-and-races.md#series-documents)). What remains:

- RV-5's report: with traffic the player's run driver ran out of time in COCONUT BEACH's fork piece on OUTRUN's roads
  too (9 of 40 runs over seeds 1 to 10 on B to E, main of 2026-12-02), more often with the rivals. To be measured again
  on OUTRUN's roads with the rivals.
- Provisional, and kept so (K, 2026-12-16): the name; stage 5's order; the motorcycles in its traffic and their share
  (PX 200 E, R 80 G/S and CB900F, weight 1 each against the cars' 3); the rivals' pace (their power to mass against the
  TESTAROSSA's: Esprit 0.68, 911 Turbo 0.88, Countach 1.21, GTO 1.24, the auditor's arithmetic, not timed runs), which K
  considers with the drivers' AI; its picture and music, OUTRUN's.
- Not made: a win or loss shown.

## Stage TF — Traffic in two kinds

A series' traffic is of two kinds, the ordinary in its lanes and cars driven hard on the racing line (K, 2026-11-30 and
2026-12-01; [Traffic](specifications/driving-and-contact.md#traffic),
[series](specifications/series-and-races.md#series-documents)). Left:

- For K to set by driving: how dense and how fast the traffic on the line is, 150 km/h for now.
- TURBO OUTRUN: the police Nova of 1975 (`CHEVROLET_NOVA_POLICE_1975`) chases the player. No vehicle chases the player,
  and the rules of a chasing car are not designed.
- CISCO HEAT, whose series is not made: the player drives `NISSAN_300ZX_TURBO_POLICE_1987` or
  `CADILLAC_SEDAN_DEVILLE_POLICE_1980`; its rivals are police cars of the same two, and so is its traffic on the line;
  no traffic drives its lanes. Parked cars stand on its streets: `PONTIAC_FIREBIRD_TRANS_AM_1979`,
  `FORD_LTD_COUNTRY_SQUIRE_1979`, `FORD_ECONOLINE_E_150_1983`, `FORD_F_700_1980`, `MERCEDES_BENZ_240D_1977` and
  `CADILLAC_SEDAN_DEVILLE_1980`. Nothing places a parked car yet, and its rules are not designed.

## Stage AP — Passing and braking in traffic

How a driver passes and avoids is [The way](specifications/driving-and-contact.md#the-way)'s and
[Drivers](specifications/driving-and-contact.md#drivers)'. Seen and left for K:

- In a curve that traffic takes slower than its speed cap, short brake touches may remain. Rivals' and the player's run
  driver's brake onsets come 5 m apart (RENDEZVOUS `a`, the run driver 0.86 a second); the cause is not looked into, the
  estimate the plan's cells. K looks in DEV.
- Vehicles alone on TURBO OUTRUN's and OUTRUN's courses still recover (the F40 of 1988 twice on SECTION 1, at 1,010 m
  and 4,950 m, and once on SECTION 4, at 1,320 m; the TESTAROSSA once on OUTRUN B, at 7,000 m: they leave the ground
  over crests in or just before a corner and slide or have no road left when they land, as AW-1's rest below). On OUTRUN
  C-RIGHT and E the TESTAROSSA, its wheels on the ground, stops against something at about 11,290 m, not looked at yet,
  and on RENDEZVOUS B's GATEWAY 2 (about 8,710 m) a racing line driver slid off the line into the wall, not looked at
  again since. On SUPER HANG-ON's courses motorcycles recovered because they ran wide on full throttle with the front
  wheel off the ground and braked with the rear wheel off it, not from their grades; Stage AW-4 ended both.

## Stage AW — The AI drivers, rethought

K's decision of 2026-12-22/23: the AI drivers' algorithm is rethought from its base, drift vehicles included, in steps
from the choice of the way.

- AW-1: a driver of the racing line goes the soonest way among the others, over one speed plan
  ([The way](specifications/driving-and-contact.md#the-way)).
  - Left: on TURBO OUTRUN SECTION 1 (about 1,630–1,780 m) rivals land off the road from a jump and touch what stands
    there. The speed plan must hold the speed a landing allows.
- AW-2: every driver, traffic that keeps its lanes included, goes its way along its line by the same computation.
- AW-3: the drift driver solves the same two equations every step, without phases
  ([Drift style](specifications/driving-and-contact.md#drift-style)).
- AW-4: a grip driver keeps within what its vehicle gives: no force that lifts a wheel, and none its steering's lateral
  leaves no room for ([Drivers](specifications/driving-and-contact.md#drivers)).
  - To look at again first: SUNDAY DRIVERS' drift drivers. Over 24 runs of 80 s their object contacts went from 97 to
    118 and their recoveries from 19 to 27, their spins from 59 to 49.
- AW-5: a driver's way ends where its plan stops, so the others go round one that has stopped there.
  - Left: at the limit of its tires a vehicle comes up to 0.7 m short of the offset its way takes. In TSUKUBA's scenario
    of the takeover, in 2 of 49 runs with the look-ahead shifted by up to 16 ms, a rival at 25 m/s so clips the stopped
    player (about 2,330 m), pushes it 16 m on and comes to rest against it, until the safety net puts it back.

## Stage GR — GHOST RIDERS

GHOST RIDERS is made ([series](specifications/series-and-races.md#series-documents)); its name, its bikes and their
numbers, its traffic's density and its classes' titles are for now. Left for K:

- Load on a device: sixteen bikes in traffic of 20 a kilometre took 11 to 13 ms an update on average and 21 to 23 ms at
  worst on the implementer's machine, against 16.7 ms a frame.
- The VMAX1200 of 1985 stops on TURBO OUTRUN's roads even without traffic (SECTION 2 at 6,190 m, SECTION 1 at 4,966 m,
  SECTION 4 at 8,180 m); the cause is not looked into. It stays in no series.
- Bikes push traffic out of its lanes: up to 35 vehicles a run more than 1 m from their lane's centre, at most 10.1 m.

## Stage PS — Product pictures and courses

POLE POSITION II's product is made (K, 2026-12-30): its four [product
courses](specifications/courses.md#pole-position-iis-product-courses), with their product pictures and skies, are what
every series runs. WEC LE MANS 24's is started too (K, 2026-12-30): its [product
course](specifications/courses.md#wec-le-mans-24s-product-course) is what its series runs. ENDURO RACER's is made (K, 2026-12-30): its [product
course](specifications/courses.md#enduro-racers-product-course) is what its series runs. SUPER HANG-ON's are made (K,
2026-12-30): its four [product courses](specifications/courses.md#super-hang-ons-product-courses) are what its series
runs. TOP SPEED's are made (K, 2026-12-31): its four [product
courses](specifications/courses.md#top-speeds-product-courses) are what its ARCADE TRIBUTE series runs; to come are its
skies, drawn again, the rejoined courses, and GHOST RIDERS' move to the products. FINAL LAP 2's are made (K, 2026-12-31): its four [product
courses](specifications/courses.md#final-lap-2s-product-courses) are what its series runs; to come are the second drawings of
its three gate banners and of its Agip stairs, and its flag woman's. OUTRUN's are made (K, 2026-12-31): its six [product
courses](specifications/courses.md#outruns-product-courses) are what its ARCADE TRIBUTE series runs; to come are its flag
waver's pictures and its skies, drawn again, and the other series' move to the products. TURBO OUTRUN's are made (K, 2026-12-31): its four [product
courses](specifications/courses.md#turbo-outruns-product-courses) are what its ARCADE TRIBUTE series runs; to come are the
pictures of its three boards that flash, nine of its lit windows and lamps drawn for the night, its skies, drawn again, and
the other series' move to the products. No other original's is made until K starts it (K, 2026-11-06). The browser tools that made them are gone (K, 2026-12-23: the course viewer alone stays); how a product is made next is
decided when K starts it, from files and commands. This stage keeps what a product is, its names and its picture rules.
Far scenery is outside it.

### Words

The courses and pictures of the originals and their products are of two kinds alone (K, 2026-10-29):

- An **original course** or **original picture** is one the road data tool raises uniquely from the ROMs, in
  `content/originals/`. It is never edited by hand; only road data's rules change it. It is played in DEV alone and is
  in no series, to the end, but for one exception: until an original's product courses are made and a series moves to
  them, the series runs its original courses, so that K can try its play for the card UI (K, 2026-11-09 and 2026-11-10). Hand-made courses and pictures stay in `content/courses/`, `content/images/` and
  `content/sprite-sources/`, never mixed with them.
- A **product course** or **product picture** is an original's pictures, course and placements mended by hand; the
  game ships these. Write the two words: alone, `product` keeps the compile's meaning (its products). A product course
  is `<original id>-product`, a product picture `product-<original picture name>`. A product course is in DEV alone
  until K puts it in a series.

No other word (public, canonical, provisional, a copy of the original) is used. Nothing copies originals at will, and
the build and the products read no original: one is read only by the start of a product course and the making of a
product picture from it. In the end the repository holds the game, the product courses and pictures (K's PNGs, recipes
and saved images) and the course viewer.

K generates every picture; the implementer generates none and calls no image-generation API. K decides each picture's
scale, anchor (across and the ground row), collision width and dither.

### Rules

- The originals and road data's conversion and `--check` are not touched. The course command writes nothing in the
  originals' place.
- A start gate's lamps are drawn dark in every game: the game lights them itself (K, 2026-12-30).
- Sign lettering is redrawn with the rest. People and gates keep their scale; K corrects the others, whose scales the
  original itself does not keep consistent.
- The anchor row is the ground, height 0; what is drawn below it lies on the nearer ground. Trees collide at their
  trunks, not their crowns.
- Dither is none by default. A picture with alternate palettes gets them made again for its new colors, written as named
  palettes in its recipe, so importing again reads no original; ENDURO RACER has one, `enduror-10456` (`p028`, `p086`).
- A product course is started from its original course's content when K decides, and is then only mended. A placement
  shows the original picture until its product picture is made; in the end a product course uses no original picture.
  A changed product course has its racing lines measured again (`npm run measure`).
- A product picture is a sprite source: `content/sprite-sources/product-<original name>.png` and `.json` ([Sprite
  operations](specifications/image-assets.md#sprite-operations)), saved as `content/images/product-<original name>.json`
  (and `-mirrored` where the course mirrors it). An original picture the course uses only mirrored is made a product in
  that orientation, named by the rule (`product-enduror-111f8-mirrored`), without `mirror`, so its shadow is cast the
  right way.
- Large PNGs are not committed: a source keeps twice its master's width at most. ROM zips, dumps and extracts stay out of
  Git, PRs and Pages.
- A PR that raises a format's version moves the documents people hold (TSUKUBA, and the product courses and pictures)
  in the same PR.
- When road data's rules change an original (K, 2026-11-01), K decides each time whether its product takes the change;
  until then the product stays as it is. A product taking it keeps its mending and gets only what changed in the
  original, and the PR names both.

### Waiting for K

None starts before K decides:

1. **An original's products**, when K starts that original, made as K and the auditor then decide. OUTRUN's six courses
   hold the same stages in separate files (about 32 MB, about 65 MB with RENDEZVOUS's six), so how stages are held is
   decided first; check whether TURBO OUTRUN and the others do the same. An original's things at one distance are drawn
   in the order its conversion writes them, and the originals change only by their V (GR-5), so where a sign lies under
   a pole or building written after it (135 groups in TURBO OUTRUN, 1 in ENDURO RACER, not all wrong), how a product
   course mends it is decided before that original's products begin.
2. **The very end**, after every product: the originals' courses, pictures and racing lines, road data and the other ROM
   tools with their documents, the originals' place (whole) and the refusal of it leave the repository, kept by K (under
   `reference-media/originals/`, say, as local originals are). First check that no product course uses an original
   picture and that no product picture still holds original pixels. K decides then what becomes of far scenery (an
   original too) and whether names drop `product`.
3. **The HUD pictures' colors**: whether they take the sprite sources' color rule in place of their own k-means.
4. **Picture rules a new course needs**, added here when they arise.

## Originals with a sprite road surface

The road data tool raises an original whose road layer draws its road surface line by line (K, 2026-11-03). An original
whose road surface is drawn with sprites waits for a future model of its own, provisionally SUPER OUTRIDE 2: its
boundary, SUPER MONACO GP frozen at `8beb28f7` (conversion version 36), what was learned, the candidates, what the
model needs and how to start it are in [The sprite-road model](originals/sprite-road-model.md).

## Stage VT — Vehicle values by kind

VT-1 (K, 2026-11-29): the four-wheel racing vehicles share one tire and one suspension, and the two-wheelers the road
cars' suspension and the default tire ([Racing vehicles](vehicles/README.md#racing-vehicles)); K tunes them while
playing.

## Stage TR — The brush tire

The tire law and its default values are [K's](specifications/vehicle-physics.md#tire-law); G, C, SR, LS and BAL are
DEV's. Not decided, for K in DEV:

- The motorcycles' tuning (K, 2026-12-16).
- The DRIFT SPEC vehicles' tires (G, C, SR) and grip balance
  ([Calibration](specifications/calibration.md#vehicle-values)).
- The tires of the four F1 cars and the two GP motorcycles, each vehicle's own values (for now the F1 cars share one
  tire and the GP motorcycles run on the default, K, 2026-11-29, [Racing vehicles](vehicles/README.md#racing-vehicles)),
  their grip balance and how downforce is treated.
- Each production vehicle's grip balance; BAL stays in DEV until the motorcycles' tuning ends, when K decides it. At
  balance 0 the rear steps out when the throttle is lifted at full steering input (TESTAROSSA at 160 km/h: a body slip
  angle of 8.4°) and settles without weaving; at 0.10 it reaches 4.8°.
- A vehicle whose drive reaches its tires' limit is held by TCS at the peak slip, so its engine turns faster than its
  road speed by that slip; a tire whose peak slip passes 5 % reaches the fuel cut (1.05) before the shift.

## Stage CS — CISCO HEAT from the ROMs

CISCO HEAT's courses are raised, their rules [its chapter](originals/cisco-heat/road-data.md)'s. MAME calls its pictures
imperfect, so how it looks is compared with K's videos or a cabinet's records.

Defaults for K to confirm before the stage closes, each as its chapter gives it:

- its lanes, its most common picture's wherever its roads go, and its scale across, the lane beside its centre line 3.6 m
  ([its road across](originals/cisco-heat/road-data.md#its-road-across), [its
  conversion](originals/cisco-heat/road-data.md#its-conversion));
- its colors as a stage loads them at its start, the changes its records make along it not read ([its
  colours](originals/cisco-heat/road-data.md#its-colours));
- its skies, each plane at its own scale and at the row offset its scene is loaded at ([its
  skies](originals/cisco-heat/road-data.md#its-skies));
- its objects' places, those marked as moved by the program or between the roads read as the others, and how a hit meets
  them ([its objects](originals/cisco-heat/road-data.md#its-objects));
- what its clear pictures (kinds 6, 8 and 24) show, and STAGE 5's bridge at 9.0 to 9.3 km, where the original's other
  road covers the road overhead (K, 2026-12-04).

For K to look at in DEV: STAGE 1's three crossings (167,384, 218,983 and 299,928) and STAGE 3's at 379,173, where of the
1,479 buildings within 160 m of its 29 crossings 121 stand on a street's carriageway, 26 of them arrow boards and 55 the
sign gantry; STAGE 1's toll booths at about 680 m.

Not every goal is reached (K, 2026-12-16: its course itself is at fault): the run driver, alone, stalls where the racing
line takes gaps either side of a body at one sample and the next (STAGE 4's PORSCHE at 2,300 m and SQUIRE at 4,870 to
5,040 m, on the ground between the parted roads; STAGE 5's PORSCHE at 971 m, by road 1's vans), and SQUIRE rolls back up
grades of 44 % (STAGE 1 from 186 m), 60 % (STAGE 2 at 1,688 to 1,706 m; STAGE 5 from 195 to 600 m) and 54 % (STAGE 4
from 7,914 m).

- **CS-5** closes the stage: this section goes, what is left goes to [Courses of the
  originals](#courses-of-the-originals), and CISCO HEAT's class goes into [the
  product](specifications/product.md#arcade-tribute).

## Stage SR — The flattest road a screen shows

The originals' screens are read by one rule ([Profile from the original's
screen](originals/README.md#profile-from-the-originals-screen)).

- **K in DEV** drives the places whose heights moved most (SR-6's, SR-8's, SR-9's and SR-7's PRs list them).
- **Not decided** (K, 2026-12-04): OUTRUN's car's picture. Its nose up, level or down picture follows the window's rise
  from its 16th to its 24th line before the car (M 0x9E4E: word 488 less word 496; under 0x12 down, 0x12 level, 0x13 or
  more up, M 0x9EC6), so under kind 4's raised base (0x1B) the nose-up picture would show the whole way between 131 and 125. The smoothing (S 0x13B8) moves those words too: run on every table the courses name at the top speed, it changes
  the picture on 514 of 6,892 ticks. Not read: the other way (M 0x9DD8–0x9E4A) taken where $60B18 is not 0.
- **Not now:** the `.mjs` tests are not type checked, so a changed export's shape is found only when they run.

## Card UI

The selection is rows of cards ([product](specifications/product.md#6-flow-and-screens)). GD-5 laid down their skeleton
(K, 2026-11-09): the rows and their order, the main picture's world and the series' worlds, the zoom and line thinning,
the menu input and the music, with SELECT SERIES showing the series pictures and every other card its name and one line
until the cards are designed. What follows goes to K first:

- **Records within RACE (GD-6).** Records are to be taken within RACE (K, 2026-11-09); the game keeps none until then. To decide: what a course without laps records (its time to the goal), whether a race whose rivals,
  traffic or clock may end it records as it runs, and how a record is kept (by class with its vehicle) and
  shown (on READY and RESULT; K, 2026-11-19: no card shows a record).
- **The cards' design** (K, 2026-11-12): packed with what a card is about, no boxes drawn round its parts, and a
  course's and a vehicle's card the same in every series and in FREE PLAY; no decorated part, as much as the card
  holds (K, 2026-11-20; chosen, 2026-12-23). The small print is to become a text-tile font. To follow in this design: SERIES (its description, researched and rewritten as K asked),
  each vehicle's description (the same), RULES, SETTINGS and CONTROLS. For K: as K's
  prototype offered, a course without laps drawn as its stages' heights rather than from above.
- **The main picture:** K's 40×30 picture, whose clear parts show the attract demo; until it comes the title logo
  stands for it. Each series' picture is converted as K delivers it, named by its series' ID, and its series joins
  SELECT SERIES then.
- **The changes outside the rows:** the PRE-RACE card, READY and the ways into and out of a run, which still go
  through black (K, 2026-11-08: line thinning alone).
- **PAUSE's QUIT,** which takes a RACE to TITLE, and where within the rows it should lead.
- **Defaults K is to confirm** (GD-5): a gamepad's RT confirms and LT goes back in menus, as the accelerator and
  brake. The card's y 32 is K's (2026-11-11), balanced by the path's row.

## Stage 16 — Produce product courses

Create the selected courses using the Strip schema and file/CLI authoring workflow. Review appearance, driving
experience and time margins on real devices. The first product series is CLUBMAN: the TSUKUBA circuit and its three
classes ([Series](specifications/product.md#5-series)). ARCADE TRIBUTE's ten series follow, one at a time in the order K
decides, and the game's own series after them (K, 2026-11-05; [Series](specifications/product.md#5-series)). The
following production and authoring goals are collected from the topic specifications; their order within this stage is
not yet scheduled.

- TSUKUBA's remaining work: the bike's driving at the limit. At the reference driver's 0.9 utilization VFR750R weaved at
  full steering input from the final corner's entry and overturned on its exit, recovering 16 times in 30 laps; with the
  five-point torque curves (PT-1) its reference run completes without recovery. Bike handling at the limit is reviewed
  again once bike handling or the AI driving changes. Bikes slide 20–55° at the limit (VFR750R 28° on TSUKUBA, up to 55°
  on OUTRUN TEST); turning in while braking hard unloads the rear tire and saturates it: with Stage DV's steering on
  RL-1's lines, FXRT SPORT GLIDE's rear load fell to 480–820 N at TSUKUBA's first corner and hairpin, and it and R80 G/S
  PARIS DAKAR spun there; on RL-2's lines neither spins. The GSX-R750 joins the class once it is in the catalog. Solid
  barriers in place of the course limits at the verges; review of the scenery on real devices; signboard walls, which
  today are sprites standing in a row.

### Course format follow-ups

- Circuit closure: a circuit written in round lengths does not close. Before the first product circuit, decide how
  the tool solves the closing elements (the last arc's length and the last two straights' lengths) so that authors do
  not write the residual.
- One construct of the format no course uses, part of a rule every course follows: the environments' `repeat`, the one
  repeat every element list takes.
- Oncoming lanes: a lane direction, when oncoming traffic is decided.
- Bike grids: every course has one (K, 2026-11-05), so `bikeGrid` could become required; that changes every course's
  identity and TSUKUBA's measured products, so it waits for a format change that does so anyway.

### Placeholder recordings

The impact recordings and the two placeholder tracks delivered today are placeholders (electronic tones) for building
Stage 14; the effects but `explosion` are K's provisional two-operator FM recordings (Stage FE). Before the product, K's files
replace them under the same names, with no code change
([Audio](specifications/audio.md#recordings-and-music-documents)):

- Music (`content/music/`): `placeholder-one.m4a` and `placeholder-two.m4a`, each with its music document; the product
  tracks bring their own names and documents. CLUBMAN's title track is `placeholder-one` until K delivers one. An ARCADE
  TRIBUTE series' title track is named by its series' ID. Those K has delivered, and ENDURO RACER's own, stand in until
  the game's internal sound source plays the series' music (K, 2026-11-09); each other series the [front end
  selection](specifications/series-and-races.md#front-end-selection-document) lists without a document yet has
  `placeholder-two` until K delivers its track.
- Impacts (`content/impacts/`): `vehicle`, `wall`, `object` and `movable` (`.m4a`).

### Music and jingles with the course

K's decision (2026-10-31): physical sound is the game's, and a course's music and jingles go with the course ([Music and
sound effects](specifications/product.md#13-music-and-sound-effects)). Its race tracks are its [course
sounds](specifications/courses.md#course-sounds)' (K, 2026-11-11), and a run plays the first. What remains:

- Which of a course's race tracks plays when it has several.
- The local originals of an original's voices (`outrun-sounds`) become that original's jingles instead of the game's
  effects; the original's impacts are physical sound and are no longer replaced.
- The other ARCADE TRIBUTE courses' race tracks, as K delivers them.

### Course names and descriptions

K's decisions (2026-11-07 and 2026-11-08): every course has an official display name and an English description, kept
as data in `content/course-texts.json`, outside the course document, so that changing them changes no course identity,
record or measured product. A name begins with its reference game's title and uses no mark but that title's own (POLE
POSITION II's courses are written POLE POSITION II FUJI, as the title is written (K, 2026-11-09), CHASE H.Q.'s CHASE
H.Q. STAGE 1 and so on), at most 40 characters. A description tells of the course alone, never of how a mode is played, true to the reference game's own
material and in natural English of the period; a real course's says which years' layout it is and what changed before
and after. The file lists all 66 courses in the reference games' order, TSUKUBA last, those not yet raised among them: a
stage that raises one uses its id and its entry, and a product course takes its original's entry. Descriptions are kept
unwrapped; the course card's design sets the box they wrap into and the check that they fit.

### Reference and remaster goals

Record exact edition, cabinet/region or circuit layout, supporting material, deliberate approximations
and remaster departures. Preserve topology, characteristic turn order, elevation sequence and visual
identity within the pseudo-projection and mechanics. Checkpoints and sprites/music changes may be
independent of Section boundaries. Use schematic route maps rather than require one geographic embedding.
Suzuka's overpass is represented as a tunnel under it, with one road surface drawn at a time.

### Series values

Each class sets its rule values from playtests on the produced course: ahead distances,
pace ratios, time margin, grid spacing and entry colors.

A class whose player starts from another slot than its grid's last, as an ARCADE TRIBUTE's own field may (OUTRUN's
player alone, POLE POSITION II's eight), is to have its reference run start from its player's slot (K, 2026-11-05),
the slot then entering the reference times' and pace schedules' identities; until then it shares the measurement from
the last slot.

### Series production starting points

Candidates and reference observations gathered while specifying the product. They are starting points for
production, not decisions: the [product specification](specifications/product.md#5-series) owns what is decided, and
series documents and authoring project data replace these rows as each series is produced. Exact vehicle
specifications follow [Era](specifications/product.md#era): one consistent model year, market and grade per vehicle.

| Series        | Starting points                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SUPER HANG-ON | The reference courses have 6, 10, 14 and 18 stages (AFRICA, ASIA, AMERICA, EUROPE), the export sitdown/upright cabinet's (MAME's `shangon`, K's decision; [SUPER HANG-ON](originals/super-hang-on/road-data.md)). VFR750R keeps the existing 1988 full-power definition; GSX-R750 is the 1988 standard export model, not the 1989 GSX-R750R; 851 is a 1988 road model.                                                                                                                                                                                                                                                                                               |
| OUTRUN        | TESTAROSSA is the 1984 European coupé (K, 2026-11-19).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| TURBO OUTRUN  | Stage order: New York, Washington D.C., Pittsburgh, Indianapolis, Chicago, St. Louis, Memphis, Atlanta, Miami, New Orleans, San Antonio, Dallas, Oklahoma City, Denver, Grand Canyon, Los Angeles. The reference course is raised from the ROMs of MAME's `toutrun` (K's decision; [TURBO OUTRUN](originals/turbo-outrun/road-data.md)). F40 and 959 are period road specifications.                                                                                                                                                                                                                                                                                 |
| FINAL LAP 2   | The reference game is of 1990; the tribute's cars are of 1989 or before ([Era](specifications/product.md#era)). The catalog has `FERRARI_640` (1989) and `MCLAREN_MP4_4` (1988).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| CHASE H.Q.    | The 928 is the S4 of 1987, Europe, five-speed manual (K, 2026-11-20 and 2026-12-25). The rival's car is the Turbo Esprit of 1984, Europe, Type 82 (K, 2026-11-22). The car chased on the second stage is the Countach 5000 QV of 1985, Europe (K, 2026-11-23). The car chased in the third stage is the 911 Turbo 3.3 of 1986, Europe, 4MT, the existing definition (K, 2026-11-23). The car chased in the fourth stage is the GTO of 1984, Europe, 5MT, the existing definition (K, 2026-11-23). Starting point for the tribute: catching a stage's rival becomes passing it before the stage end, with no arrest ([Concept](specifications/product.md#1-concept)). |
| BIG RUN       | Reference route toward Dakar: Tunis, Tozeur, Tumu, Agadez, Bamako, Saint-Louis; the mapping to stages is unverified. A rally-raid 959 is a different vehicle from the road 959; 205 T16 is not the 205 GTI; PAJERO generation is open.                                                                                                                                                                                                                                                                                                                                                                                                                               |
| CISCO HEAT    | Reference stages: Golden Gate Bridge → Fisherman's Wharf, Fisherman's Wharf → Union Square, Union Square → Moscone Center, Moscone Center → Twin Peaks, Twin Peaks → Treasure Island; internal forks are unverified. BROUGHAM TUNED starts from the 1989 Brougham. 300ZX candidate: 1989–early 1990 Z32 Twin Turbo, without mixing US and Japanese outputs or two-seat and 2+2 data. Ordinary road appearances, without police livery or lights; BROUGHAM TUNED is one explicit finished specification, used unchanged on every course.                                                                                                                              |

### Courses of the originals

The courses raised are [the originals'](originals/README.md#the-originals), and no other original is raised from
its ROMs: what is kept is raising these twelve again and `npm run road-data -- originals --check`. RACING HERO is not made (K,
2026-10-22).
Their time limits come from reference driving, as for every course.

Left by the stages that raised them, beside what follows:

- Every original, K's plan (2026-12-03): shadows become one with the sprites' extraction looked at again: the
  originals' own (those in a picture and the shadow pictures an original draws apart) go, every shadow is made by one
  rule, and a sprite holds its thing alone. What flies or breaks when hit is [Stage MO](#stage-mo--what-moves-beside-the-road-points-or-vehicles)'s. After that, every course's fork has a row of barriers across its road not taken's entrance;
  RENDEZVOUS's rivals go into the road not taken (RV-3), so how they meet the barriers is K's to decide then.
- Every original: what a vehicle passing over a lying picture shows, of the same kind as a movable object's knocked
  picture and never a material, is not decided (K, 2026-10-25): OUTRUN's drawings 1 (grass), 3 (sea and lakes) and 13
  (patches) set the road's surface effect for 12 frames while the car is on them, which draws a spray at the car and
  changes no driving ([Effect](originals/outrun/road-data.md#strips-and-patches)); the other originals' are read when
  one is made.

- OUTRUN: K's video taking the left road every time is not awaited; when it comes, kinds 3 and 4 and the forks' sides
  are checked again. RD-6e: music, local originals of the tracks from K's four MAME recordings once they come. The
  planner's driver overturns near COCONUT BEACH's fork, outrun-a's at about tick 6710, and outrun-e's is blocked and
  recovers; EX-7's one-off drive found it, and it predates Stage EX. FREE PLAY's rivals on OUTRUN's courses drive with
  the same driver. Its ARCADE TRIBUTE series runs its originals for now (K, 2026-11-10): the TESTAROSSA's reference
  runs recover 0 to 5 times a road (none on A, B and E; measured again for Stage RS on main of 2026-12-03). Not
  decided: whether A's race gets the others' clock, a run that crosses its GOAL off the pavement being counted now. Then
  its product courses, its vehicles and the original's traffic. Its six roads run 18 of the map's 20 fork pieces (K,
  2026-12-02; [its roads](originals/outrun/road-data.md#outruns-roads)), and RENDEZVOUS's with them.
- TOP SPEED: its ARCADE TRIBUTE series runs the RX-7 Turbo II of 1987 alone, without its nitro, which is not made (K,
  2026-11-27), through four traffic vehicles for now; the Econoline E-150 of 1983 joins its traffic in its van's place
  in the van's own stage. Not decided: the RX-7's own tire values and steering picture ([its
  page](vehicles/RX_7_TURBO_II_1987.md)). Not drawn as the original draws them: its cloud banks' rows and size by their
  distance (each is a band across the road of one height and one size; the original lays it on the screen by its own
  curve, behind the ground), which needs a picture laid on the screen by its distance to a station ([Its cloud
  banks](originals/top-speed/road-data.md#its-things)); the things of the branch not taken beyond the 30.7 m its road
  not taken is drawn over, which the original shows until its slide ends ([Beside a road not
  taken](originals/top-speed/road-data.md#its-things)); and the fifth stage's gate's and the GOAL gate's right posts'
  hits, whose boxes lie wholly beyond their pictures, which needs a body outside its picture ([Its
  hit](originals/top-speed/road-data.md#its-things)). Estimates, not confirmed: its tunnels' road and sky dark over
  their walls and, under an overpass, the road alone dark; a run of both programs through a tunnel and under an overpass
  would confirm them ([its chapter](originals/top-speed/road-data.md#top-speeds-conversion)). K adjusts its scale (a
  lane of 3.6 m) by driving in DEV; its grades are its original's (−21 % to +30 %), a rise table having no grade limit.
- SUPER HANG-ON: its clock, a margin of 1.35, is back, since its reference runs no longer recover (Stage AW-4). Nobody
  has driven against its time limits yet; K may take it out again. To come are its other vehicles, the turbo, sounds and
  race music, the mini ride-on cabinets' courses (their programs are encrypted), and the ending's motion (its last frame
  alone stands; when the motion is made, `ENDING` is read again from the program's run).
- TURBO OUTRUN: to come in its ARCADE TRIBUTE series are the original's time extensions, turbo, tune-ups and traffic tables, the ending's picture as a screen picture, sounds and music, and the other cabinets' courses (`toutrun2` among them). Whether a
  reference run hits the finish gates' posts over lanes a and f is not checked. A run through all 16 stages, if made, belongs to the game's own
  series of joined roads, as one course joining the four (K, 2026-10-31). At a leg's start the original adds figures
  beside the 959 by the leg before's result (0xC2B0, 0xC318, by 0x60B72 and 0x60B76); they are not made.
- ENDURO RACER: its ARCADE TRIBUTE series runs without a clock, since no driver avoids the rocks
  and logs on its road and the reference run did not reach the GOAL (K, 2026-11-10); on the XR600R of 1985 it reaches
  the GOAL after recoveries (XR-3). Its clock (the original's own start time and extensions, or that reference run),
  its sounds and race music, the motion of what moves, and the ending's text.
- POLE POSITION II: its sounds and race music. Its track, kerb to kerb, is four lanes, 14.4 m, its kerbs `ASPHALT`
  (Stage RW; K, 2026-12-08 and 2026-12-09), which K feels in DEV. K decides in DEV the airship's and plane's height
  (`CRAFT_HEIGHT`, 30 m, provisional) and how their banner's sprites meet, whose hardware stretch is not read ([Its
  craft](originals/pole-position-ii/road-data.md#its-craft)).
- FINAL LAP 2: the player's car in its ARCADE TRIBUTE series is to be decided; its sounds and race music. Its track, at USA's widest, is 4.5
  lanes, 16.2 m (Stage RW; K, 2026-12-08). K sees JAPAN's underpass in DEV ([FINAL LAP 2's
  objects](originals/final-lap-2/road-data.md#final-lap-2s-objects)). Its cells stay as they are (K, 2026-11-10).
- CHASE H.Q.: its ARCADE TRIBUTE series is made for now, provisional (Stage HQ; K, 2026-11-27 and 2026-11-28), of CHASE
  classes alone: a stage is won by passing its car before its end ([its
  courses](originals/chase-hq/road-data.md#chase-hqs-courses)). Each class's seconds from the car's pass to GO are K's
  to set from Stage HQ's measurements (3 in every class for now); its traffic is the F-150 and the Nova of 1975 for now.
  Stage HQ's runs, measured again for Stage RS on its 10 km goals and stage 5 right (the player's standard driver, n =
  3, with traffic, main of 2026-12-03): each car leads by 185 to 221 m at GO, at most by 2.6 to 4.8 km; it stops within
  10 s of GO on stage 4 alone (at 381 m), and finishes 71 s (stage 5) to 134 s (stage 2) ahead; the player catches it
  once, on stage 4, where it stopped. The player's driver keeps about 125 to 140 km/h where the car keeps about 200
  (stage 1); on the courses before Stage RS it finished 86 to 160 s behind, and three runs held behind traffic had not
  finished by 700 s. The cars recover 0 to 2 times a run. Not made: the original's clock and time extensions, turbo, the
  beacon and siren, and stopping the car by ramming. Not drawn as the original draws them: event 2's banks of cloud
  (kind 0x681), bands across the road at their records' own distances ([its
  objects](originals/chase-hq/road-data.md#chase-hqs-objects)); drawing them as the original does, as though 0x400 +
  0.75 d² / 65,536 positions away at a distance d, needs a rule by which a board is drawn at a depth other than its
  station's. Estimates, not confirmed: its tunnels dark over their records, which a run of both programs through a
  tunnel would confirm, and its lines' colors in banks 3 and 7 set by no program after the palette's start, which a run
  of the main program through a stage would confirm ([its
  chapter](originals/chase-hq/road-data.md#chase-hqs-conversion)). K adjusts its scale (its picture's lane nearest its
  middle 3.6 m) by driving in DEV, where K also sees what its chapter names: the grey green ground, the lanes and limits
  at its forks and merges, the limits on stage 4 and 5's tight bends, and the nearer sky bands' proportions; its grades
  are its original's (−34 % to +54 %), a rise table having no grade limit.
- CONTINENTAL CIRCUS: its ARCADE TRIBUTE series, of the classes [the product](specifications/product.md#arcade-tribute)
  names, is not made. Estimates, not confirmed ([its
  chapter](originals/continental-circus/road-data.md#its-conversion)): its rises' resolution (1.5 units a sample), which
  counting its laps' runs at 1, 1.5 and 2 units would confirm; its skies' facing at the start, which a run of both
  programs to a race's start would confirm; and the 0x12C its program adds at a checkpoint read as time, which a run of
  both programs past a checkpoint would confirm. The other readings its chapter marks not confirmed stay so. Not drawn
  as the original draws them: JAPAN's bridge's span, the format having no surface over the road, and its tile layers'
  bands over a zone's far lines where it draws no ground ([Its
  bands](originals/continental-circus/road-data.md#its-bands), [Its
  zones](originals/continental-circus/road-data.md#its-zones)). Its pit lanes are not driven, as this game has no damage
  to mend there (K, 2026-11-06). That an F1 car is not slowed on grass, as POLE POSITION II shows, is mended on the
  vehicles' and materials' side. Its track is 3.5 lanes, 12.6 m (Stage RW; K, 2026-12-08). K adjusts its grade limit
  (`VERTICAL_RULES`, its heights' factors 0.371 to 0.989) by driving in DEV, its courses with a model then solved again;
  MEXICO's lap stays as the procedure gives it (K, 2026-11-10).
- BIG RUN: its ARCADE TRIBUTE series, of the classes [the product](specifications/product.md#arcade-tribute) names, is
  not made. One road is driven and one height laid (K, 2026-12-11): where its two roads part in height its road 1's
  picture is not drawn, its pictures between the roads are boards baked to the heights apart, and its heights' factor is
  its lens ratio, 2.676 ([Stage BX-4](#stage-bx-4--big-run-back-on-one-road)). Not drawn as the original draws them
  ([its chapter](originals/big-run/road-data.md#its-conversion)): a scene's steps up and down along it (21 of its 26
  scenes, 2 to 80 rows each), a sky laying its scene at its own row offset; and its sky's color below the horizon, its
  ramp's first row's. Not read into the course: the rows' and objects' priorities, its objects' unshrunk heights (bit
  15), the program's own limit to the car's lateral, and how the program meets its hits. Its objects of kinds other than
  0, which the program moves or picks, are not placed. Its scale across is a public road's, a unit 34.3 mm (K,
  2026-12-16).

When the product's pictures are drawn again, a picture's shadow is cast from its shape, by one rule as a vehicle's is
cast from its own (K, 2026-10-28): an original's pen 10 and the shadow pictures it draws apart serve only a course
raised from its original, and the light's direction and the shadow's density are decided then.

How the vehicles land from ENDURO RACER's jumps K decides later; until then no scenario drives ENDURO RACER.

### Distant views

- Decided (K, 2026-11-02): below the horizon K paints the distant view (COCONUT BEACH's sea, the cliff courses to
  come); the ground is not extended to the horizon. The picture's rows are the screen's rows, shifted up and down by
  the pitch alone, not projected by their angle. A course's introduction and the like may swing the camera's pitch
  down a long way.
- Decided (K, 2026-12-04): until then, below the horizon a sky picture is the farthest ground's color where it first
  shows ([The color below a sky's horizon](originals/README.md#the-color-below-a-skys-horizon)).
- Decided (K, 2026-12-04, 2026-12-05): a sky the original draws column by column comes in as the heading turns, over
  the stretch its program's columns take where they are read (ENDURO RACER), else a screen's width of the layer
  ([Skies that come in as the road turns](originals/README.md#skies-that-come-in-as-the-road-turns)).
- K decides: the picture's height (720 rows, 90 tiles, proposed) and how it is made (by hand in a thread with small commands).

### Inspection and art

The course viewer is the human inspection view over the file/CLI workflow. Show anchor displacement after geometry changes if producing courses needs it. Before master-course
production, document/compiler versions can advance without migration readers; replace development inputs with the
corresponding version.

`course render --section` serves only a course's start Section and the one after: the route window is refreshed at the
grid and does not go back, so a frame farther along a course of many Sections is not served.

Develop production sprites, BG and tunnel artwork. Inspect distant sprites, source-camera/variant
sampling, palettes and braking lamps on real devices. Preserve the authoring goals of dimensioned
markings, boundary treatments and seeded visual variation through the Strip model; ground
appearance and physical bindings stay independent. Saved generated artwork and recipes are inputs,
with descriptive provenance and reproducible builds; an embedded image-generation service is optional.

### Calibration and time margins

Tune physical parameters, tire sound and driver difficulty, including vehicle-specific tire settings: a vehicle's
mechanics document may give its own tire and `wheelSlip`; introduce per-axle tire parameters only when
this tuning needs them. Add asymmetric
(rebound-only) suspension damping only if landings bounce.
Use continuous tool reference runs that complete reproducibly and use different vehicles' capabilities
comparably; review proposed checkpoint margins against the resulting driving experience. FREE PLAY has
no time limit. Reference driving stays outside builds. Review the complete 32-vehicle
scene (sixteen competitors and sixteen traffic vehicles) with graphics and audio on named devices. Establish device capacity/performance budgets from the whole
application, including loading the longest Section (TURBO OUTRUN's DENVER, 687 plan elements).

Add surface materials to the one game-wide material catalog as product courses need them (courses reference material IDs; there are no per-course material documents), with physical and sound values tuned on those courses: gravel traps, gravel roads (the mixed-surface real courses), packed snow and mud (off-road), and cobblestones; shallow water is `WATER` (Stage PG's PG-4) and snow lying thin on the road `SNOW` (PG-4b, RALLY STAGE's WINTER "snow"; packed snow stays a later material), their values to tune on those courses. Cobblestones rely on sound for their vibration unless a material roughness is added later.

Engine sound lagged and stayed late on some devices; on the owner's device it no longer does (2026-10-14), its cause
not identified. Review it on the named devices with `dev=1`'s audio timing line, which measures the AudioContext's
latency, clock and worklet overruns ([Browser](specifications/browser.md#performance-hud)).

Section lighting for vehicles: lighting is an attribute of environment intervals, so Sections may switch vehicle
palettes (for example a night section), adding a lighting axis beside color in the set's palettes, each recoloring
slots 1–14 of every picture, lit headlamps included, with the brake lamp's off and on colors per lighting. Each vehicle uses the lighting at its own chainage,
and switching is a cut.

### Pending product decisions

- Racing line objective: the lines minimise `Σ m κ² + λ Σ len`, `λ` chosen by the reference driver's planned lap time
  (Stage RL, K's decision 2026-10-14; [Racing lines](specifications/series-and-races.md#racing-lines)). Two
  follow-ups remain:
  - The minimum-lap-time line itself, an optimal control problem over path and speed, which needs a limits model with
    continuous gradients beside the planned driver's.
  - The gap between plan and drive: on TSUKUBA the chosen `λ` plans lap 2 at 54.43 s (911 TURBO 3.3), 58.26 s (GOLF GTI
    16V) and 52.82 s (VFR750R), and the reference driver drives it in 54.45 s, 58.33 s and 53.10 s: within 0.03–0.28 s,
    the most on VFR750R.

- The wet state (K, 2026-12-16: wetness is a state of a stretch, not a material; `isWet`). Not decided: what it changes
  to grip, sound and puffs; until then a wet stretch drives as a dry one. A starting point: grip × 0.7, the wet-road
  friction ratio from the typical peak adhesion of asphalt dry (0.8–0.9) and wet (0.5–0.7) (J. Y. Wong, _Theory of
  Ground Vehicles_, 4th ed., 2008, Table 1.1), the ratio of the ranges' midpoints (0.6 / 0.85 ≈ 0.71) rounded, rolling
  resistance unchanged; its sound the high band doubled (a water film adds spray and drainage noise above about 1 kHz,
  Sandberg and Ejsmont, _Tyre/Road Noise Reference Book_, 2002, taken as 6 dB) and the friction susceptibility × 0.7,
  the texture unchanged; its puffs spray every 3 m rolling.

- The McLaren M23 ARCADE SPEC (Stage M23, K, 2026-11-16): its tires, with the other F1 cars'
  ([Stage TR](#stage-tr--the-brush-tire)); it is every car of ARCADE TRIBUTE - POLE POSITION II (K, 2026-11-16);
  its own engine sound (it borrows the Lotus's DFV).

- Vehicle sprite resolution: generated picture sets have 64 yaw images (5.625° apart; the provisional ones 48); the
  two-wheeler bank count (VFR750R's provisional set has 7) is still to decide before producing final bike art. The sprite set format
  declares both as data.

| Area             | Decision or future capability                                                                                                                                                                                                                                                                            |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| References       | Exact editions/layout evidence, tolerances and remaster departures                                                                                                                                                                                                                                       |
| Series values    | Ahead distances, pace ratios, laps, grid spacing, colors and margins per class (Stage 16 playtests)                                                                                                                                                                                                      |
| Series values    | CLUBMAN's pace ratios (1.02 at the pole to 0.88), margin 1.35 and 5 laps on real devices; a rival reaches its 95% ceiling at about 1.02, so the pole has no room above it                                                                                                                                |
| Rivals           | Whether one-make rivals' pace ratios are shuffled each run (today each slot keeps its own)                                                                                                                                                                                                               |
| Series content   | ARCADE TRIBUTE: each series' vehicles, field, traffic and clock, decided when it is produced, in the order K decides                                                                                                                                                                                     |
| Own series       | One series a way of playing (K, 2026-12-19; [Stage OS](#stage-os--the-games-own-series-named-by-their-way-of-playing)). Candidates K has not taken: CROSS COUNTRY (joined roads alone, against rivals; K, 2026-10-31) and RALLY STAGE, an original game and not a tribute                                |
| Authoring        | Joining two product courses into one, for CROSS COUNTRY: a course across two originals (ENDURO RACER and SUPER HANG-ON's AFRICA, say) or TURBO OUTRUN's four sections                                                                                                                                    |
| Vehicles         | Exact specifications of adopted vehicles (year, market, grade); BROUGHAM TUNED values                                                                                                                                                                                                                    |
| Real courses     | Series or FREE PLAY placement of the selected real courses below, and which of them run bike classes, car classes or both; the third circuit, C02 or C07; M04 and M05 as the whole stage, its last part or an invented course                                                                            |
| Rivals           | Whether an ahead entry's lane is checked where it appears rather than against the course's fewest lanes (Stage 16)                                                                                                                                                                                       |
| Drivers          | Whether steering lookahead and response change: a lane change at about 47 m/s overshoots by about 1.7 m (with the rival racing line)                                                                                                                                                                     |
| Traffic          | Whether traffic speeds vary or density changes: one speed lets it fill both lanes of a two-lane road; lane drivers never pass                                                                                                                                                                            |
| Interaction      | Whether a slight front-face overlap with a solid object deflects the vehicle instead of stopping it (real devices)                                                                                                                                                                                       |
| Interaction      | How far a vehicle rebounds from a solid object (about 7 m/s back from 40 m/s today; real devices)                                                                                                                                                                                                        |
| Interaction      | Whether a vehicle stopped against a course limit recovers as one held by a fixed object does: a spun DRIFT SPEC car (S13's, since removed) came to rest nose-in against TSUKUBA's course limit, its rear wheels spinning on the grass, and no input moved it (no reverse gear; manual recovery is DEV's) |
| Grade separation | Occurrence/neighborhood/height selection of surfaces, landmarks and contacts at nearby overpasses                                                                                                                                                                                                        |
| Front end        | Stage FE "Decisions for K" ([below](#stage-fe-decisions-for-k))                                                                                                                                                                                                                                          |
| HUD              | Whether the steering picture's ratio to the front wheel's angle is per vehicle (one per form today)                                                                                                                                                                                                      |
| HUD              | Whether the top bridge picture follows each bike's own, and a steering wheel picture for formula cars                                                                                                                                                                                                    |
| HUD              | Whether the upper rows (TIME, POS, LAP) take the lower row's look                                                                                                                                                                                                                                        |
| HUD              | Whether HUD text has a backing (none today)                                                                                                                                                                                                                                                              |
| Steering         | Whether the default steering rule keeps a 7 m lane change at 240 km/h from overshooting: the cone-row scenario approaching from 120 m knocks 7 of its 10 objects, so it approaches from 160 m (real devices)                                                                                             |
| Steering         | Which one front tire use at full steering the product keeps (real devices); SETTINGS then drops the choice. Until then the three choices move a player's cornering speed by about ±2.6% against the AI                                                                                                   |
| Steering         | Whether the steering lever takes other lengths (such as the wheelbase, a rear-wheel reference) or is fixed at one design value                                                                                                                                                                           |
| Steering         | Future, not built now: series-level rules for scoring, steering and camera, if a drift series is ever scored; SIDEWAYS is not (K, 2026-12-19), and SETTINGS alone owns them                                                                                                                              |
| Camera           | The horizon row (DEV 60–120 rows; 120 today)                                                                                                                                                                                                                                                             |
| Bank             | How the displayed vehicle bank follows lean (real-device evaluation)                                                                                                                                                                                                                                     |
| Art              | Production assets, new physical materials and tunnel/background content                                                                                                                                                                                                                                  |
| Vehicle art      | Whether cones and barricades are also generated from solids                                                                                                                                                                                                                                              |
| Vehicle art      | Pictures of a stopped vehicle's wheels (generated pictures always show them turning)                                                                                                                                                                                                                     |
| Vehicle art      | Whether mirroring halves the direction pictures a set stores                                                                                                                                                                                                                                             |
| Vehicle art      | VFR750R's four colors on real devices: the real tricolour and three provisional fictional schemes                                                                                                                                                                                                        |
| Weather          | Whether a wet road (`isWet`, a stretch of rain) changes the grip, the tire sound and the puffs: the surface materials' review ([Stage WX](#stage-wx--weather-a-state-of-a-stretch-of-the-course))                                                                                                        |
| Audio            | Whether a decoded track (about 63 MB for three minutes of stereo at 44.1 kHz) fits the devices' memory budget                                                                                                                                                                                            |
| Audio            | Whether the music, passing the master compressor with the engines, pumps with them (real devices)                                                                                                                                                                                                        |
| Audio            | The mix after the engines' chain (effects, music, the final bound): an engine's sound now reaches 2 (K decides separately, 2026-11-21)                                                                                                                                                                   |
| Audio            | The afterfire's provisional condition and rate (K, 2026-11-21)                                                                                                                                                                                                                                           |
| Audio            | The engine kernel's cost on devices: MID is about three times main's before Stage ES (K's estimate); no WASM or other optimisation yet                                                                                                                                                                   |
| Audio            | Whether impacts need finer recordings than one per counterpart (by kind of wall, by object or by strength)                                                                                                                                                                                               |
| Audio            | Whether other vehicles' contacts sound, and how many other vehicles have voices (after measuring the 32-vehicle scene on devices)                                                                                                                                                                        |

### Stage FE decisions for K

Choices made where Stage FE left them open, each recorded in its PR:

- Pictures: the area filter weights color by alpha; median cut runs on RGB555 channels; the course image recipe keeps
  its version (skies unchanged, no re-measure).
- Menus: PAUSE, RESULT and LOAD FAILED are carousels; a single item draws no arrows; no screen advances during a
  black transition (READY's countdown starts fully bright).
- Color display names (24 characters at most, the card drawing a name too long for its COLOR line's normal font in
  the small print): 911 TURBO 3.3 SILVER METALLIC, BLACK, GUARDS RED, GRAND PRIX WHITE (Porsche's names, Stage P930);
  TESTAROSSA ROSSO CORSA, GIALLO, BIANCO, NERO,
  ARGENTO METALLIZZATO, BLU SERA METALLIZZATO, AZZURRO METALLIZZATO, VERDE SCURO METALLIZZATO; GOLF GTI 16V TORNADO RED, ALPINE
  WHITE, BLACK, SILVER; FXRT SPORT
  GLIDE VIVID BLACK; every other color its plain name. To confirm or replace.
- PRE-RACE: the start bar stands at the entry Section's origin; FREE PLAY has
  no BEST line; RETRY passes the card too; the course format change changed every course identity, so records saved
  in browsers no longer count (reference times were re-measured, unchanged).
- Attract demo (FE-8b; filmed since 2026-11-12, [browser](specifications/browser.md#card-rows)): the classes of one
  course share one compiled course; the demo holds only the shown and the next class's runs. To confirm on a device: the
  shots' distances, heights and speeds, the 15 s turns, the ticker's speed and row, and a turn's 300 s.

### Selected real courses

K's decisions (2026-11-08 and 2026-11-09): the real courses are fewer, and beside the circuits come mixed-surface
courses, where tarmac, gravel and jumps follow one another as an ENDURO RACER sequel or a rally might have them. A real
course is made where that is easier than inventing one, and an invented course may take its place; for now the real
ones below are to be made. A circuit keeps its 1989 layout; a mixed-surface course may take its current one, remastered
into the late-1980s world ([Era](specifications/product.md#era)). Series courses are listed in the
[product specification](specifications/product.md#5-series).

| ID  | Course                    | Form    | Reference / identifying note                                                                                                  |
| --- | ------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------- |
| C01 | Nürburgring Nordschleife  | CIRCUIT | Germany, 1989                                                                                                                 |
| C16 | Tsukuba Circuit           | CIRCUIT | Japan, 1989; four-wheel layout, 2,045 m, without the motorcycle chicane added in 1990; made (`tsukuba`)                       |
| C02 | Spa-Francorchamps         | CIRCUIT | Belgium, 1989; 1983–93 layout; the third circuit, this or C07                                                                 |
| C07 | Mount Panorama / Bathurst | CIRCUIT | Australia, 1989; the third circuit, this or C02                                                                               |
| M01 | Höljes                    | CIRCUIT | Sweden, current layout; rallycross, about 1.2 km, 60% tarmac and 40% gravel, its longest jump about 38 m                      |
| M02 | Lohéac                    | CIRCUIT | France, current layout; rallycross, 1.07 km, 60% gravel and 40% tarmac                                                        |
| M03 | Le Touquet                | CIRCUIT | France, current layout; the Enduropale's loop of 13 to 15 km on the beaches of Le Touquet and Stella-Plage, without the dunes |
| M04 | Fafe                      | LINEAR  | Portugal, current layout; the rally stage of 11.18 km on gravel, the Pedra Sentada jump near its end                          |
| M05 | Erzberg                   | LINEAR  | Austria, current layout; the Iron Road Prolog, 13 to 15 km of gravel road up the iron-ore mine                                |

The left-out circuits' IDs are not used again: Monza (C04), Monaco (C09) and Suzuka (C15) are courses of the originals
already (FINAL LAP 2's ITALY, MONACO and JAPAN, CONTINENTAL CIRCUS's MONACO and JAPAN, POLE POSITION II's SUZUKA), and
Silverstone (C05), Laguna Seca (C06), Interlagos (C08), Phillip Island (C10), Mugello (C11), Assen (C12), Road America
(C13) and Brands Hatch (C14) are left out to keep the list short (K, 2026-11-09). The Circuit de la Sarthe (C03) is not
made apart: WEC LE MANS 24's course lies on its real plane, so the Sarthe is one course (K, 2026-12-11).

The mixed-surface courses are made in the order of their IDs, the rallycross circuits first; whether M04 and M05 are
the whole stage, its last part or an invented course is decided when they are made. A rallycross circuit's joker lap is
not driven, as BRANCH was removed (K, 2026-10-22); its lap is the main route. The
jumps wait, as ENDURO RACER's do, for how vehicles land ([Courses of the originals](#courses-of-the-originals)), and the
gravel for a material of its own. Which of these courses run bike classes, car classes or both is decided with their
series.

#### Reference data

A real course's plan is traced over its own drawing where it has one, as TSUKUBA's, or else over an open orthophoto or
the shading of an open elevation model; its heights come from an open elevation model,
as TSUKUBA's were scaled against the Geospatial Information Authority of Japan's; its widths, lengths and surfaces
come from its own documents. The data below may be used (K, 2026-11-09); each licence is confirmed on its provider's
page when the course is made, and the course's chapter names what it used, with its licence and attribution. Google's
imagery is not traced, as its terms forbid it, and OpenStreetMap's lines are not copied, as its licence would bind
the course data to the ODbL; either may only show where a road is. Others' videos and photographs only show how a
place looks: no curve is taken from them and nothing is cut from them.

| Country   | Courses  | Heights                                                                                   | Imagery to trace                                                                                                          |
| --------- | -------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Sweden    | M01      | Lantmäteriet's terrain model (Markhöjdmodell Nedladdning, grid 1+), 1 m, CC0              | Lantmäteriet's historical orthophotos, CC0, the latest from 2005; current ones need an application and terms of their own |
| France    | M02, M03 | IGN's LiDAR HD terrain model, 0.5 m, where flown, else RGE ALTI, 1 m; Licence Ouverte 2.0 | BD ORTHO; Licence Ouverte 2.0                                                                                             |
| Portugal  | M04      | DGT's terrain model from its 2024 LiDAR survey, 0.5 m and 2 m, CC BY 4.0                  | DGT's orthophotos (25 cm, 2018) and OrtoSat (30 cm, 2023)                                                                 |
| Austria   | M05      | BEV's ALS terrain model and Styria's, 1 m, CC BY 4.0                                      | basemap.at's orthophoto, CC BY 4.0                                                                                        |
| Germany   | C01      | LVermGeo Rheinland-Pfalz's DGM1, 1 m, dl-de/by-2-0                                        | LVermGeo Rheinland-Pfalz's DOP20 (20 cm), dl-de/by-2-0                                                                    |
| Belgium   | C02      | SPW's terrain model of 2021–2022, 0.5 m                                                   | SPW's orthophotos of 2021 (25 cm), CC BY 4.0                                                                              |
| Australia | C07      | NSW Spatial Services' 1 m DEM, through ELVIS, CC BY 3.0 AU                                | —                                                                                                                         |

The courses' own documents: Euro RX's supplementary regulations (Part 1) give a rallycross circuit's length, widths,
shares of gravel and tarmac and direction, as FIA's gave Höljes's in 2014 (1,210 m, 10 to 16 m wide, 40% gravel and 60%
tarmac, anticlockwise); Rally de Portugal's stage maps give where M04 runs, and Erzbergrodeo's course of the year where
M05 runs, which changes as the mine is worked; the Enduropale's regulations and press kit give M03's loop of the year.
