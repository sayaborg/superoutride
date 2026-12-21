# Next task checkpoint

## Current state

Each line is one area as it stands, with the document that owns it.

- **Scene and runs.** One compiled graph scene serves TSUKUBA and the courses raised from the originals' ROMs with RACE,
  TIME ATTACK and FREE PLAY's classes. Without DEV, FREE PLAY offers the courses a series runs (TSUKUBA, and for now the
  originals of the ARCADE TRIBUTE series delivered and RENDEZVOUS's roads); the other originals' courses, in no series, are DEV's
  ([Architecture](architecture.md), [Run setup](content-and-gameplay.md#run-setup)).
- **Vehicles.** Fifty-nine catalog vehicles, each its definition, listing, engine sound and picture recipe
  ([Vehicle physics](vehicle-physics.md), [Audio](audio.md), [Image assets](image-assets.md#vehicle-sprite-sets)); the
  ledgers hold their sources and estimates ([Racing vehicles](racing-vehicles.md), [Road motorcycles](road-bikes.md),
  [Arcade car selections](chase-turbo-vehicles.md)), and DRIFT SPEC's derivatives are
  [Calibration](calibration.md)'s. Physics beyond vehicle content and the contact response needs K's prior
  confirmation. What K has yet to see or decide is [below](#vehicles-what-k-has-yet-to-see-or-decide).
- **Product.** TSUKUBA, the first product course, is timed by CLUBMAN, the first product series, with its
  PRODUCTION 750, GTI CUP and 911 CUP classes; the [product specification](product.md) is Stage 16's target
  ([Product courses](content-and-gameplay.md#product-courses),
  [Series documents](content-and-gameplay.md#series-documents)).
- **Courses of the originals.** OUTRUN's six roads (and RENDEZVOUS's six, raised from its stages), SUPER
  HANG-ON's four courses, TURBO OUTRUN's, ENDURO RACER's, POLE POSITION II's four, FINAL LAP 2's four, CHASE H.Q.'s
  five, TOP SPEED's four, CONTINENTAL CIRCUS's eight, BIG RUN's six and CISCO HEAT's five courses are raised from the ROMs by the road
  data tool ([Original road data](original-road-data.md), [Courses of the originals](#courses-of-the-originals)). Stage
  EX has put them on their road path P: their plans raised from the ROMs' heading tables, their widths unrounded and
  straight between the originals' points, their material ended at the plan's clearance and their ground at each
  original's own limit beside the road; OUTRUN's forks and goals are the original's, with parting gates, and the
  lying pictures have no material. What remains is [Courses of the originals](#courses-of-the-originals)' list.
- **Features no course uses.** BRANCH (forks, seam joins and signs shown by a fork's choice), solid walls (TSUKUBA's
  walls are looks alone) and a grid longer than 16 slots (`startGridSlots` 32) stay
  in the engine ([Content and gameplay](content-and-gameplay.md), [Stage RM](#stage-rm--branch-tsukuba-and-the-walls)).
  So do three of the format's general constructs, each part of a rule every course follows: `text` Strips, the road's
  lettering, for the product courses to write; a Strip's `"transparent"` color, the colour rule's eraser of earlier
  color; and the environments' `repeat`, the one repeat every element list takes.
- **Course format.** Plans of straights and arcs, positions measured from joints, lanes, Lateral values, Strips, gates
  and images named by file; circuits are cycles of two or more Sections, closed or not ([Stage OL](#stage-ol--a-circuit-as-a-ring-that-need-not-close))
  ([CourseDocument](content-and-gameplay.md#coursedocument)).
- **Drawing.** Strips author surface color and material; every pixel of the ground, walls and pictures shows the
  point its centre meets ([Strip rendering](architecture.md#strip-rendering),
  [Sprite read contract](architecture.md#sprite-read-contract)); sprites are indexed;
  every picture folds at its anchor, every picture with a shadow casts it, and shadows and lying images lie on the
  ground that faces the camera about their anchors; BG is one infinite tiled
  plane; the camera stands 6 m behind and 2 m above the player's base point
  ([Architecture](architecture.md#sprites-and-painter), [Camera](architecture.md#camera-and-fixed-metric),
  [Image assets](image-assets.md)).
- **Pictures.** Each vehicle's set is made from its recipe by one command: GOLF GTI 16V's from four views, K's models
  baked, nine from shapes; VFR750R's and the code-drawn sets are provisional
  ([Vehicle sprite sets](image-assets.md#vehicle-sprite-sets)).
- **Content and measured products.** One manifest verifies all delivered content; the build compiles it in one pass and
  admits the measured racing lines, reference times and pace schedules, which `npm run measure` saves under `content/`
  ([Build outputs](development.md#build-outputs), [Measured products](development.md#measured-products)).
- **Race, drivers and traffic.** The race owns competitor mechanics in fixed steps and publishes facts; one planned
  driver drives rivals, traffic, reference runs, the attract demo and the takeover; footprints contact vehicles, walls,
  limits and objects through one external force ([Drivers](content-and-gameplay.md#drivers),
  [Traffic](content-and-gameplay.md#traffic), [Body contact](content-and-gameplay.md#body-contact)).
- **Vehicle physics.** Five-point torque curves, fuel cut, the brush tire law (a tire's grip and stiffness, one
  friction circle, the game-wide load sensitivity, a vehicle's grip balance between its axles), protection, steering
  and recovery ([Vehicle physics](vehicle-physics.md)); the motorcycles' tuning remains
  ([Stage TR](#stage-tr--the-brush-tire)).
- **Audio.** The audio scene and sound graph, engine sounds by one exhaust kernel reading each vehicle's tubes and
  spaces, its afterfires the powertrain's, a compressor before each vehicle's measured gain
  ([The exhaust kernel](audio.md#the-exhaust-kernel)), tire audio (UNIFIED),
  recordings and music, effects and contact sound; the recordings are placeholders until K's files replace them
  ([Audio](audio.md), [Tire audio](tire-audio.md), [placeholder recordings](#placeholder-recordings)).
- **Puffs.** From the rear alone: tire smoke, spray and dust, sparks and the exhaust's flame, by the work a contact loses
  or one per event, of dots in the color of what wore ([Puffs](puffs.md)).
- **Weather.** A state of a stretch of a Section, what falls and the wind; its particles drawn about the camera
  ([Weather](content-and-gameplay.md#weather)). TURBO OUTRUN's rain, snow, blizzard and sand are its stretches.
- **Front end and HUD.** TITLE to RESULT inside the frame, the selection's rows of cards ([Card UI](#card-ui)), the
  HUD's fonts, the player record and `dev=1` ([Browser](browser.md),
  [HUD design sources](image-assets.md#hud-design-sources)).
- **Authoring.** One authoring core serves the build, the CLI and the workbench with its course editor; loading compiles
  in slices ([Workbench](development.md#workbench),
  [Course authoring operations](content-and-gameplay.md#course-authoring-operations),
  [Course loading](architecture.md#course-loading)).

Next PR: [Stage WR](#stage-wr--everything-by-the-one-straightened-world)'s WR-1 to WR-4 in review; [Stage HP](#stage-hp--drawing-by-runs) awaits K's DEV check; [Stage HR](#stage-hr--the-display-resolution-mode) awaits K's DEV check; [Stage VR](#stage-vr--vertical-radii-and-grade-limits-in-three-groups) awaits K's DEV check; [Stage WX](#stage-wx--weather-a-state-of-a-stretch-of-the-course) awaits K's DEV check; [Stage BS](#stage-bs--board-shadows-by-one-light)'s BS-f, then K's DEV check; [Stage JX-5](#stage-jx-5--the-jaleco-skies-at-their-scenes-own-rows) awaits K's DEV check; [Stage JX-7](#stage-jx-7--the-jaleco-roads-past-the-goal-as-far-as-their-objects-are-drawn) awaits K's DEV check; [Stage OL](#stage-ol--a-circuit-as-a-ring-that-need-not-close)'s OL-6, then K's DEV check; [Stage FS](#stage-fs--the-shadows-at-the-pictures-feet) awaits K's decision on main; [Stage FX](#stage-fx--what-flies-from-a-vehicles-rear) awaits K's DEV check; [Stage TR](#stage-tr--treads-things-lying-on-the-ground-that-a-tire-treads)'s TR-2, then K's DEV check;
[Stage WE](#stage-we--wec-le-mans-24)'s WE-7, with Stage OL; [Stage BX-4](#stage-bx-4--big-run-back-on-one-road) awaits K's DEV check;
[Stage AP](#stage-ap--passing-and-braking-in-traffic)'s points left after AP-2 await K; [Stage RV](#stage-rv--rendezvous)'s RV-5 measured again;
[Stage TR](#stage-tr--the-brush-tire)'s motorcycles' tuning; in [Stage RM](#stage-rm--branch-tsukuba-and-the-walls), and beside it [Stage
CS](#stage-cs--cisco-heat-from-the-roms)'s raising; [RD-6e](#courses-of-the-originals) once K's recordings come; then
[Stage 16](#stage-16--produce-product-courses).

Implement the stages in order. Each PR's restart instructions supply its detailed requirements.
Topic contracts belong to the topic specifications; development and release procedure belongs to AGENTS.
PRs hold rationale and verification evidence. Each stage first consolidates the structure its later PRs consume.

## Stage WC — No walls, no ceilings: the ground and boards alone

K (2026-12-21): a Section's `walls` and `ceilings` are features being removed; no new work uses them. The world drawn
is the ground (Strips) and boards (images at a station, standing across the road), nothing else; what stops a car is
the course's limits, as a tunnel's walls already are (K, 2026-12-20). This carries out
[Stage RM](#stage-rm--branch-tsukuba-and-the-walls)'s removal of the walls and drops
[Stage TW](#stage-tw--tunnels-through-windows)'s ceiling with it. An image may continue `up` as it continues sideways
([Image assets](image-assets.md#completed-sprite-images)); nothing else is added.

- WC-1, done: `extend` continues `up` too.
- WC-2, done: CONTINENTAL CIRCUS MONACO's tunnel laid as boards: every ceiling record, its mouth's included, a board
  continuing right and up; its zone's side face, the inner wall, at each of its zone's stations.
- WC-3, done: TSUKUBA's 12 walls as rows of boards along their Boundaries: a board every 2 m, 2 m wide outward from
  its Boundary (gap-free on a straight while a board is at least two thirds of the spacing wide), a short post (under
  0.5 m along) a narrow board as wide as it is long; a board solid from the ground to its top continues outward to the
  frame's edge, so a rail stays whole in a hairpin. 28 images, 3,509 boards and 1,761 posts.
- WC-4: FINAL LAP 2 JAPAN's underpass's two solid walls as the course's limits over their stretch.
- WC-5, the cleanup: `walls` and `ceilings` removed from the course format, its compiler, renderer, contacts, editor,
  viewer and documents; this section and Stage RM's and Stage TW's notes of them with it.
- WC-6: TOP SPEED's overpasses as one flat face each, as the original draws them.

## Stage WR — Everything by the one straightened world

K's decision (2026-12-19): everything the frame shows follows the one world the projection draws truly, `(s − s_c, x_r,
Y + h)` ([Height and projection](architecture.md#height-and-projection)); the deliberate departures stay (depth is the
road's distance, the view ends where the road turns 90°, pitch turns the numerator alone, the sky a cylinder, the player
never hidden, the vehicles' light straight down).

- WR-1, #2426: a nearer picture on the road stands only to its anchor's row; the picture camera's one definition gives the
  ground's 3; the unreachable shadow branches go.
- WR-2, #2427: a vehicle's yaw image is chosen by its body's direction in the straightened world.
- WR-3, #2428: every shadow lies on the road; what the picture camera drew (a vehicle's shadow, a picture's lying rows,
  an image that all lies, a tread) lies where that camera saw it, a board's shadow on the road's grid; the shadow placed
  on screen goes.
- WR-4, #2430: the ground rows solve the authoritative profile; the render polyline goes.
- WR-5a, #2436: a standing picture's height is drawn at `f·cos φ / d`, as a wall's and the ground's (K, 2026-12-19).
- WR-5b, #2437: a shadow is a grid of metres on the ground in its owner's frame; a vehicle's is its body seen from
  above, made once from its set, lying in its body's frame in the world, and a knocked object's in its camera's.
- VS (K, 2026-12-20): a shadow is made with its picture and drawn as its picture is placed; a vehicle's is the shadow
  its drawn picture has, beneath its base point on the ground, and every board's, a flying object's too, lies on the
  road's grid moved by the light as far as it is raised. WR-5b's body shadow and shadows in the world go.

## Stage HR — The display resolution mode

K's decisions (2026-12-17): pictures keep their pixels and are point-read; where they stand and the road's ground are
drawn up to the display's resolution, with no smoothing; a setting chooses it. Coordinates stay logical; a scene frame
has one fineness `k` ([Scene fineness](architecture.md#scene-fineness)).

- HR-1, done: the scene's drawing follows the frame's fineness; `k = 1` draws every pixel as before.
- HR-2, done: the RESOLUTION setting (`ARCADE`, `DISPLAY`), the canvas at the display's pixels, the scene and logical
  layers composed per display pixel ([Display and scheduling](browser.md#display-and-scheduling)).
- HR-3, done: RESOLUTION in steps (`320x240`, `640x480`, `960x720`, `1280x960`, `MAX`), each no finer than the display (K,
  2026-12-18).

What remains is K's DEV check: SETTINGS' RESOLUTION above 320x240, the road's edges and stripes finer, the pictures their
own pixels drawn larger, the HUD as before; and how fast each step runs on K's devices.

## Stage HP — Drawing by runs

K's decisions (2026-12-17): DISPLAY is too heavy, and the drawing is made fast for every fineness, `k = 1` on the
same way; no pixel changes at any `k` ([Scene fineness](architecture.md#scene-fineness)).

- HP-1, done: the sky paints runs of one image column and copies a row that shows the row above's image row.
- HP-2, done: pictures and shadows read each texel once a run of pixels.
- HP-3, done: the ground fills the runs between its Strips' edges.
- HP-4, done: presenting writes the display's RGBA in one pass.
- HP-5, done: each picture row's opaque runs made once with the picture; pictures and shadows draw those alone.

What remains is K's DEV check of DISPLAY's speed.

## Stage VR — Vertical radii and grade limits in three groups

K's decisions (2026-12-16): every original's least vertical radii and grade limit are its group's, three rows in one
table ([Vertical curves](original-road-data.md#vertical-curves)): a public road's 500 m and 100 m, 30 %; a circuit's
700 m and 140 m, 30 %; a steep or off-road course's 100 m and 20 m, 60 %, BIG RUN's among them. A dip's radius is a
fifth of a crest's. No downforce is added; a car may bottom out and may jump.

- VR-1, done: the table (`VERTICAL_RULES`), the screen's solve and the pieces' admission within each original's own limit,
  CISCO HEAT's own limit and BIG RUN's road without the rule gone; BIG RUN's heights' factor its lens ratio, 2.676, as
  every 3D road's (K, 2026-12-16; its BX-2 factor, 0.537, gone).
- VR-2, done: the screen's pieces solved again (`screen-pieces --starts`).
- VR-3, done: every original raised again and its racing lines and reference times measured again. DEV: CONTINENTAL CIRCUS
  GERMANY about 2,600 m, OUTRUN A's COCONUT BEACH's end about 3,950 m, ENDURO RACER's slopes now within 60 %, BIG RUN
  SPECIAL STAGE 4's crest that was 74 m.

## Stage LW — The live window

K's decision of 2026-12-16: rivals and traffic drive as vehicles only within 300 m of the player either way
(`RUN_RULE_LIMITS.liveWindow`), which holds all a view shows; traffic is a ring in the window, each vehicle that leaves at one
end coming again at the other; rivals outside run as points by their plans and enter as traffic appears. The
traffic limit 32 is gone ([Traffic](content-and-gameplay.md#traffic)).

- LW-2, done (K, 2026-12-16: keep the look of before): each class's traffic group's density is the traffic it
  showed within 200 m ahead of the player before the live window over 0.2 km (the run driver, 120 s, seeds 1 to 3),
  as a flow shows density × 0.2 km there, to one decimal place, at most 40. At 40: GHOST RIDERS' sections 2 to 4
  (their former look asks 43 to 54); the ceiling stays, for the step's weight (GHOST RIDERS' 16.2 ms an update on
  average against 16.7 ms a frame).
- LW-2 again for the ring (2026-12-21): a group's places are its density times the window, so each group's density is
  taken again by LW-2's rule from what it showed within 200 m ahead of the player on the main before the ring (the run
  driver, 120 s, seeds 1 to 3, no clock; FREE PLAY's on OUTRUN A), over 0.2 km, at most 40; a group that showed none
  keeps its number. GHOST RIDERS falls from 40 to 6.5 to 20.9 a kilometre and keeps its look and its step's weight.
  SUNDAY DRIVERS, which showed no traffic ahead before the ring, keeps its 11 to 12.6.

## Stage WX — Weather, a state of a stretch of the course

K's decisions (2026-12-16): weather is a state of a stretch of the course, what falls (rain, snow, sand) and the wind
(none, across); an original gives where and what falls and its particle's pictures and colors, and the particles move
by physics, not by the original ([Weather](content-and-gameplay.md#weather)). K's decision (2026-12-18, Stage WX-2):
how many particles, how near the car and how fast the wind drives them are TURBO OUTRUN's; only their fall is physics
([Calibration](calibration.md#weather)). A stretch of rain is wet (`isWet`); the
grip, sound and puffs of a wet road are the surface materials' review (`WET_ASPHALT` left the materials in Stage MT-2).
CONTINENTAL CIRCUS's rain, by time and chance, is not carried over. (TURBO OUTRUN conversion version 71; the course
format's version 64.)

For K to look at in DEV: WASHINGTON D.C.'s rain, PITTSBURGH's snow and blizzard, ATLANTA's sand and DENVER's snow
([TURBO OUTRUN's weather](turbo-outrun-road-data.md#weather)); the particles as many and as near as the original's
([Calibration](calibration.md#weather)); how a stretch looks as the car comes into it and leaves it; whether ATLANTA's particles are sand and PITTSBURGH's
wind-driven ones snow (the audit's reading of their palettes, in K's table).

## Stage OL — A circuit as a ring that need not close

K's decisions (2026-12-14, 2026-12-16): the originals read their road tables to the end and start again, never asking
whether the shape closes; so does this game.

1. A circuit is a ring of Sections; its Links carry a car to the next Section as now. A lap need not return to its
   start's place, heading or height. A closed circuit is a ring whose lap carries it nowhere: the engine does not branch
   on closed or open.
2. A lap is one round of the ring; laps stay free (`maxLaps`, FREE PLAY).
3. A road's shape: a ROM's own road shape first; else its sky's turn; but a circuit closes in heading, each of its
   rings turned once round, a figure eight's two rings each once ([Plan from a curve
   table](original-road-data.md#plan-from-a-curve-table)). Its place and height need not close. A circuit closed by
   force is discarded (K, 2026-12-16: WEC LE MANS 24's LA SARTHE).
4. A Link carries heights as it carries the plan (`rise`, an occurrence's `heightOrigin`); grades still agree. The
   sky's rule (`repeatTurn`) stays. Knocked objects stay gone on later laps. Route coordinates have no bound.
5. The course viewer draws the occurrences around its car, closed or not.
6. Apart from OL: the drivers' lane choice reads another vehicle by its route station's difference, as contact and
   drawing do, not that difference modulo the lap.

- OL-1 to OL-5, done: what relied on a closed ring reported; Links carry heights; `cycle_not_closed` removed; the trial
  courses named " OPEN" and FUJI SKY compared in DEV.
- OL-6, done: POLE POSITION II's, FINAL LAP 2's and CONTINENTAL CIRCUS's courses each turn each of their rings once
  round under their own names; the trial courses, the models (`model-laps.json`, `solveLap`, the course sources and
  the position map) and LA SARTHE removed. FINAL LAP 2's JAPAN was held back, its first Section's strips past
  the format's 2,048 entries. DEV: the courses' new shapes and the FINAL LAP 2 underpass at its table's place.
- OL-6t, done: POLE POSITION II's TEST from its table as it is, its straights no longer evened (revising K's
  2026-11-04); its lap ends 93.9 m from its line. DEV: TEST's straights and its lap's end.
- OL-6j: FINAL LAP 2's JAPAN raised: a repeat's time within half a unit of its stretch's end counted, not cut off as
  a sliver; its Sections take 1,058, 147 and 321 Strips. DEV: JAPAN, and its underpass at its table's place.
- OL-L: the drivers' lane choice by route station alone, its changed driving reported.

## Stage WE — WEC LE MANS 24

K's decisions (2026-12-11 to 2026-12-16):

1. WEC LE MANS 24 returns to ARCADE TRIBUTE, revising its leaving out of 2026-11-08
   ([Reference games](product.md#arcade-tribute)).
2. Its set is `weclemana`, version 2.00. Its graphics ROMs' swapped address lines and data bits are keyless wiring,
   read as the ROMs' arrangement, not as encryption ([Rules of the originals](original-road-data.md#rules-of-the-originals)).
3. Its course is LE MANS, its original's race as it runs it, laid end to end and not closed: its curve table's arcs at
   its own metres and angles over its three laps from its place at GO (0x1F00 positions before the line) to the line's
   fourth crossing, its heights at factor 1 with no mean taken off. The course closed on K's model `sarthe_1986`
   (LA SARTHE) is discarded (K, 2026-12-16): a circuit closed by force is not kept.
4. Its rivals are not mapped to the course; the series' rule places them. The original's condition at position 0x70000
   is written in its chapter as a fact alone.
5. Its kerbs are flat Strips: kerbs are paving. Its paving is 3.5 lanes wide (K, 2026-12-16).
6. Its times of day change from gate to gate (K, 2026-12-14; kept 2026-12-16): a changing step over the whole stretch
   and a holding one keeping its time; all five times show.
7. Its grade, rising lap by lap, is a separate matter (K, 2026-12-16).

Its cars and its series are made once K's car model exists, not in this stage.

- WE-1 to WE-6, done: its pictures read and coloured as its main program does, on the KONAMI board's layer
  (`konami/`); its tile layers and sky by today's rule ([its chapter](wec-le-mans-24-road-data.md)).
- WE-8, done: LE MANS's road, heights, checkpoints, grids and racing lines (`wec-le-mans-24-race`, [its
  chapter](wec-le-mans-24-road-data.md#its-race)): 29,898.2 m, thirteen Sections, nine checkpoints, its end 876.9 m
  above its start; every object record put out lap by lap; its colours, skies and objects by the shared rule's changes
  from gate to gate. DEV: the laps rising one over another, the turns at their original angles, the objects at the
  start, at the finish and in C12 and C13, the five times of day, the road's width.
- WE-9, done in OL-6: LA SARTHE, its model, its position map and the pictures and palettes it alone used removed.
- WS-1, done: its series image, K's picture, as `arcade-tribute-wec-le-mans-24` ([Screen
  pictures](image-assets.md#screen-pictures)). Its card on SELECT SERIES, after OUTRUN's, waits for K's title music.
- WE-7: its chapter, research note and measured products; this section removed (by K's word).

## Stage BX-4 — BIG RUN back on one road

K's decision (2026-12-11): BIG RUN comes back with nothing added to the engine. One road is driven (the one its program puts its car on) and one
height laid; where its two roads part in height, the road not driven is not drawn and its ground's color lies in its place; road 1's
objects stand at its own height; the pictures between the roads stand where the original places them, boards baked
to the heights apart. Its heights' factor is its lens ratio, 2.676 (K, 2026-12-16, [Stage
VR](#stage-vr--vertical-radii-and-grade-limits-in-three-groups)).

- BX-4a to BX-4d, done: its conversion, outputs, series and documents restored on today's parts; the road the course
  does not take not drawn where the two roads part in height, each object at its own road's height; the pictures
  between the roads baked to the heights apart (`FACE_STEP` 0.5 m), their facing as the program's object routine draws
  them run on the research CPU.
- BX-4e, done: each object's pen 0 a shadow only where its record's flags' bit 9 asks (M 0xB52A), else its palette
  entry's color 0, as CHP-1 does for CISCO HEAT; 0x13A4 drawn both ways, two boards. Conversion version 8.
- BX-4f, done: [CISCO HEAT's rules](cisco-heat-road-data.md#its-conversion), one for both originals
  (K, 2026-12-12): its roads part more than `PARTED`, 0.25 m, apart; the road not driven there drawn as its ground's
  color; its skies' far view below the horizon, VICTORY RUN's left open from 189,331 to 215,001. Conversion version 11.
- BX-4g, done: the 81 hits the conversion gave where a record's flags' bits 9 and 10 are both set are gone: bit 9 is
  the shadow, bit 10 its drawing order (M 0xB538 to 0xB540, M 0xAB16). Conversion version 9.
- BX-4h, done: hits come from the ROM's two tables (K, 2026-12-12): an object whose descriptor's states stop the car
  is fixed, its body its box across from its picture's edge; one that only slows or shakes it is passable, without a
  body, until objects knocked, broken or slowing are made ([BIG RUN road data](big-run-road-data.md), What the car
  meets). Conversion version 10.
- BX-4i, done: the road the course takes is the one the original's program puts its car on, its car at its road's
  centre (`$f047e`, M 0x4B2E to 0x4C14, read 0xC5 ahead; its start the grid's first slot's, M 0xF42), as CHF-3 does for
  CISCO HEAT: SPECIAL STAGE 2 on road 1 from 211,689 to its end. Conversion version 12.
- BX-4k, done: its scale across a public road's (K, 2026-12-16), as CISCO HEAT's and by its code (`metresAcross`):
  its middle lane, 105 units between its lane lines' middles, 3.6 m, a unit 34.3 mm (20.7 mm before); its vehicles
  (two wrecks and its service trucks) at its own car's scale, laid at its scale across. Conversion version 13; racing
  lines solved again.
- BX-4m, done: each object drawn at the zoom its record's flags give it (M 0xAB9A to 0xAC2E, `objectZoom`): bits 12
  and 13 00 without bit 15 half its descriptor's size, so the roadside people (STARTING RUN's spectators 0x738,
  VICTORY RUN's 0x174C, SPECIAL STAGE 3's 0x17F4) stand on the road instead of sinking half into it; its body and box
  at that size. Conversion version 16; racing lines solved again.
- BX-4n, done: every object the program draws where its record puts it is placed, by how its +6 is read
  (`objectDrawing`, [research](research/big-run.md#its-objects)): the pieces seen near (flags' bit 6), the pictures a
  kind's routine picks by the clock (as their first) or that break where the car meets them (as they stand), +6 0x78 or
  more and the records without bit 11; the pictures seen far in place of the pieces near (`effect`) and the kinds the
  program moves (`moving`) are not. About 1,840 more objects. Conversion version 17; racing lines solved again.
- BX-5, done: each road layer takes its own palette: road 1's (the first road CPU's) from M 0xB924 and road 2's from
  M 0xB8FA, as the main program loads them, which the conversion had the other way round; STARTING RUN's ground
  beyond road 1 is its sand, not black, and its kerbs lie on the sides the original draws them. Conversion version 18.
- BX-6, done: its road colors change along each stage as the main program lays them
  ([its colour changes](big-run-road-data.md#its-road-across)): its 19 colour records' sets over entries 31 to 36,
  STARTING RUN's town's entries 1 to 24 to day from 15,000 and its shimmer over road 1's entry 31, each a step a round
  at 200 km/h; each stage's entries 31 to 36 loaded whole (14 pens, six entries) where entry 31's 12 pens alone were.
  Conversion version 21.
- BX-8, done: an object that slows the car to a stop but does not stop it (its rocks, stone arches and cliffs) breaks
  where the car meets it as what the program breaks does (K, 2026-12-19); what breaks weighs as its box's face, at the
  density at which the median of what the program breaks weighs `THROWN`'s 40 kg. Conversion version 28; racing lines
  solved again.
- BX-9, done: no picture's lowest colored row lies below its own road (K, 2026-12-20: some objects sank into the
  ground): one whose drawn height takes its foot below it is raised until that row lies on the road, as the original's
  road hides no part of it there ([Their places](big-run-road-data.md#its-objects)); the faces and the other road's
  heights are their own rules. Conversion version 30; racing lines solved again.

What remains is K's DEV check: STARTING RUN's bridge about 2.6 km from its start and SPECIAL STAGE 4's green start
(BX-6); STARTING RUN's left of the road about 200 m and 950 m from its start (BX-5); STARTING RUN's town's banners and gate (41,800 to 46,000) and SPECIAL STAGE 1's row
of 0x990 from 291,400; the people at STARTING RUN's start and goal, VICTORY RUN's 0x174C and SPECIAL STAGE 3's
0x17F4 standing on the road at half their former size; the faces' facing; pictures filled where they were clear (STARTING RUN's 0x2118, 0x2370
and 0x23B8 to 66,000; the crowds 0x0744 and 0x0750 at every stage's start and goal); no new dark blocks (STARTING RUN's
0x13A4 from 174,500 to 187,600, and 0x0750's crowd, whose color 0 lies under their feet like a shadow).

## Stage BS — Board shadows by one light

K's decisions (2026-12-11 to 2026-12-16): every standing course picture casts a shadow the game makes from it by one
light, fixed to the road from the upper left of a camera looking along it, 45° high (75° until BS-d, 60° until BS-i) and 45° across, parallel with no perspective, the ground's
depth at a third ([Board shadows](architecture.md#board-shadows)). One rule for every original and product course, with
no exception for night, tunnels or a board extending sideways; a picture's own painted shadow stays; a face between two
roads and a window cast none; a vehicle's shadow stays straight down, and a moving object's stays beneath it until the
stage of breaking things.

- BS-a, done: shadows cast from the pictures where they are admitted and drawn parallel: raised, sunk and repeating boards,
  flipped pictures on the reversed ruler; BIG RUN's and CISCO HEAT's faces marked `terrain` (conversion versions 14 and
  18). DEV: OUT RUN's START, CHECK and the GATEWAY arch; WEC LE MANS 24's, BIG RUN's and CISCO HEAT's standing, raised
  and face scenes; a band of TOP SPEED or CHASE H.Q.; a camera looking back.
- BS-b, done: the old casting removed, the stage's cleanup: the image document's `shadow`, the recipe's `shadow: "board"`,
  the perspective baking (`tools/graphics/board-shadow.ts`) and the tools reading them.
- BS-c, done: POLE POSITION II draws its ground (K, 2026-12-16): the picture's edge's color out from the road's picture as
  far as the course reaches, color alone, as FINAL LAP 2's, so the boards beyond its limits stand on drawn ground and
  their shadows fall on it; it looks as before; the shadows still darken only ground that is drawn. Conversion version 27.
  DEV: FUJI's, SUZUKA's and SEASIDE's boards.
- BS-d, done: the light 60° high, 45° across as before (K, 2026-12-16, from scenes at 60°, 65°, 70° and 75°; at 75° SUPER
  HANG-ON's, CONTINENTAL CIRCUS's and POLE POSITION II's shadows hardly showed). One number changes, the rule stays. DEV:
  OUT RUN's CHECK and GATEWAY arch, SUPER HANG-ON's trees, CONTINENTAL CIRCUS's boards, WEC LE MANS 24, BIG RUN and
  CISCO HEAT.
- BS-e, done: a board's lying parts sheared with the camera's yaw (K, 2026-12-17): its rows below its base point, an image that
  all lies and its shadow take the ground's shear `(D_cam / H)·sin θ` per row ([Sprites and
  Painter](architecture.md#sprites-and-painter)); standing rows, vehicles and their shadows do not; turned 0 nothing
  changes. DEV: OUT RUN's GATEWAY arch and a course's bushes or crowd, turned 15° and 30° each way.
- BS-f: the lean taken where each picture stands (K, 2026-12-17): the lying parts lie parallel to the camera's line
  through the player's base point, its lean measured at the picture's station ([Sprites and
  Painter](architecture.md#sprites-and-painter)), so they follow the road round bends and over hills; on a straight,
  level road as BS-e. DEV: a curve lined with pictures in each original, turned 0° and 30°.
- BS-g: a raised or sunk picture's shadow keeps its raise on the route (K, 2026-12-18): the route's readers moved the
  shadow's ground by the occurrence's height and dropped its raise, so every raised shadow lay straight beneath its base
  point and every sunk one drew whole. DEV: OUT RUN's desert CHECK, SUPER HANG-ON's START, TOP SPEED's beams.
- BS-h: a picture's lying parts drawn as the road (K, 2026-12-18): its rows below its base point, an image that all lies
  and its shadow lie on the road where they lie, a texel 1/40 m across and 3/40 m along it, whatever the camera's yaw,
  lateral or distance ([Pictures on the road](architecture.md#pictures-on-the-road)); a camera looking back reads the
  rule on its reversed ruler; vehicles and flying objects as before. BS-e's and BS-f's lean removed. DEV: OUT RUN's
  COCONUT BEACH and desert, TURBO OUTRUN's water and roads, turned and beside the road.
- BS-i: the light 45° high, 45° across as before (K, 2026-12-19): a point 1 m high casts 0.71 m right and 0.71 m along
  the road (0.41 m each at 60°), so the shadows lying on the road read thicker. One number changes, the rule stays; a
  raised picture's shadow moves along the road by `cos(a)·cot(e)`. DEV: OUT RUN's START and desert gate, TURBO
  OUTRUN's Washington D.C. and Miami, SUPER HANG-ON's START.
- BS-j: a shadow stays on its ground looking back (K, 2026-12-19): the attract demo's shots looking back showed every
  shadow on the other side of its picture, the light kept at the screen's upper left. On the reversed ruler a picture's
  shadow is its own frame turned half round, moved by the light read the other way, so it lies where it lies whichever
  way the camera looks and the light comes from behind the camera's right ([Board shadows](architecture.md#board-shadows)).
  Looking ahead nothing changes. DEV: the attract demo's FRONT, FRONT QUARTER and APPROACH shots on OUT RUN.

## Stage JX-5 — The JALECO skies at their scenes' own rows

K's decision (2026-12-17): each scene's sky at the row offset it is loaded at, its plane's moves up and down not
taken (replacing CHF-7's and BX-4l's levels a plane rests at, 2026-12-16).

- JX-5, done: each plane's scene at its own +8, its steps not read (`boardSkies`, the JALECO board's; [its
  skies](cisco-heat-road-data.md#its-skies), [their rows](big-run-road-data.md#its-skies)). CISCO HEAT's skies 26 to
  18, its conversion version 25; BIG RUN's 23 to 25, version 23.

What remains is K's DEV check. For K to look at in DEV: CISCO HEAT's STAGE 5 at about 4.1 km and BIG RUN's SPECIAL
STAGE 1 at about 1.5 km (the city and the hills on the horizon, as the original shows them).

## Stage JX-7 — The JALECO roads past the goal as far as their objects are drawn

K's decision (2026-12-18): what the original draws past the goal from before it stands on its course too, its road laid
on past the goal as far.

- JX-7, done: each stage's end its goal and the distance its objects are drawn ahead of the car, read from its program
  (`drawnAhead`: BIG RUN's 9,400 positions, M 0x9ED6; CISCO HEAT's 20,000, M 0xDE0A), replacing the 2,000 positions past
  the goal and CISCO HEAT's end at the next record ([BIG RUN's road](big-run-road-data.md#its-conversion), [CISCO
  HEAT's](cisco-heat-road-data.md#its-conversion)). BIG RUN's 454 records and CISCO HEAT's 277 past the old ends are
  laid by the rules as before. BIG RUN conversion version 27, CISCO HEAT's 30.

What remains is K's DEV check: BIG RUN's SPECIAL STAGE 2 and CISCO HEAT's STAGE 3 looking ahead from 300 m and 100 m
before the goal.

## Stage FS — The shadows at the pictures' feet

K's decision of 2026-12-12: a shadow painted at a standing picture's feet is taken where the picture is raised, by one
rule over every original, leaving one rather than taking too much ([Shadows at the
feet](original-road-data.md#shadows-at-the-feet)). K's table may keep one or take one the rule leaves; it keeps SUPER HANG-ON 062's, the black at its pillar's sides its body (Stage FS-b).
(CHASE H.Q. conversion version 25, CONTINENTAL CIRCUS's 17, SUPER HANG-ON's 53, TURBO OUTRUN's 70, TOP SPEED's 30.)
WEC LE MANS 24's pictures, raised from its `weclemana` set, pass the same rule (it takes weclemana-146's).

For K to look at in DEV: the pictures it takes standing on the ground, with no dark band at their feet; those it keeps.

## Stage FX — What flies from a vehicle's rear

K's decisions (2026-12-16): what flies from a vehicle is one flight, two ways to throw and dots ([Puffs](puffs.md)).
Every flying point, a puff and a knocked object, takes one flight under gravity and still air; a puff is thrown from
the work a contact loses (the rear tire on the ground, the body bottoming, the body on a wall) or one per event (the
exhaust's afterfire and fuel cut); on hard ground the touching side wears (smoke, sparks), on soft ground the ground
flies in its own color; all from the vehicle's rear; the pictures are clusters of dots, one set for every course. The
exhaust has no position of its own per vehicle (K to consider later). Stepped-on pictures' and wet stretches' puffs come
later, through the same event entry and color.

- FX-1, done: the one flight (`fly`), the throwing, the version 2 puff document and its dot pictures, the bump stops'
  energy and the walls' friction work as observations, DEV's PUFFS group. Every value is provisional
  ([Calibration](calibration.md#puffs)).
- FX-2a, done: the dot pictures baked when the game loads from the version 3 puff document (no picture files), and
  DEV's PUFFS changing a kind's particles and dot size.
- FX-2b, done: the puffs' module and document named `puffs`, names only.
- FX-3, done: the body rubs solid walls alone (course limits, Route ends and seams' steps throw nothing), and what it
  throws leaves with its velocity turned `releaseDegrees` up; the sparks' provisional values (K, 2026-12-16).
- FX-4, done: flying ground's color taken toward white by one `groundTowardWhite`, provisional 0.5 (K, 2026-12-17).

For K to look at in DEV: launch and spin smoke (the dots coming apart and fading); dust off the road in the ground's
color (OUT RUN's GATEWAY, COCONUT BEACH); ENDURO RACER's fords; bottoming sparks at CONTINENTAL CIRCUS GERMANY and
COCONUT BEACH's end; wall scrapes; the flames at the rev limit and throttle off; flames and sparks on night stages.

## Stage TR — Treads: things lying on the ground that a tire treads

K's decisions (2026-12-18): a puddle, a drift of sand or snow, stones or mud is a thing, a lying picture, never baked
into the ground; it has a material and a depth, and a tire pushing its layer aside meets `½ρv²wd` and throws `ρwdv` a
second, more than the ground's own; no shaking, no physics untrue ([Treads](content-and-gameplay.md#treads)). Each tire
reads its own ground (the audit, 2026-12-18).

- TR-1: the mechanism: a sprite's optional `tread`, its shape and color, each tire's ground, the push and its puffs, the
  materials' densities, `TREAD_DEPTH` and its DEV field. Every value is provisional ([Calibration](calibration.md#treads)).
- TR-2: the treads on the originals' courses.

## Stage MO — What moves beside the road: points or vehicles

K's decisions (2026-12-17): what moves beside the road, in every original, is of two kinds alone. A vehicle (a car
parked, a taxi crossing) meets vehicles as a vehicle does; everything else is a point: what a hit throws whole, what a
hit breaks into pieces, and what moves by itself (balloons, ostriches, dust, people running), each one flight
([Flight](puffs.md#flight)) that a hit or a vehicle coming near starts. CISCO HEAT's cable car stands, as its original's
does. The rules are not to grow.

- MO-1, done: a movable body's `knocked` is its pieces (one thrown whole, more broken; piece k of n with (k + 1)/n of
  the push), course format version 65. CHASE H.Q.'s dustbins and their like, TURBO OUTRUN's standing objects of
  classes 3, 11 and 13 to 17 (its snow, class 12, and what lies on the road are passed over) and BIG RUN's objects
  that break (+6 0x4C to 0x77 but 0x5C and 0x60, its six pieces' pictures read from the ROM) are movable, of the
  originals' one mass and elevation (`THROWN`).
- MO-2, done: a movable body's `near` (from how far a vehicle before it starts it, and its speeds along, across and
  up), course format version 66 ([Points](puffs.md#points)). BIG RUN's +6 0x3C to 0x4B (dust), 0x5C (ostriches) and
  0x60, 128, set off across the road from their routines' starts at their routines' speeds, a tick 1/30 s (the routine
  is called once an object a pass of its objects, M 0x9EF2; the call from its main loop is not traced); its dust
  crosses once, where its program sends it back to cross again. CISCO HEAT's balloons (0x38, 0x6A, 0x6B, 33) drift
  towards the car from where it draws them at their routine's speed at the zoom that draws them their own size; its
  runner (0x1C, 0x1D, one) runs off the road as the car meets its record. Started ones stand again each lap. Not moved
  (standing at their first frames, as before): CISCO HEAT's toll booths (0x41: a roof thrown up, a picture of its own
  not on its course, and the booth broken by frames), 0x72 (springing up and back), 0x6C (frames) and 0x6E (a spout
  in place).
- MO-3, done: a Section's `crossings`, each a car that crosses the road by itself, course format version 67
  ([Crossing cars](content-and-gameplay.md#crossing-cars)): it stands until a vehicle comes near, crosses at its speed
  and is gone past its end, meeting vehicles as a vehicle does. CISCO HEAT's taxis (0x5A and 0x5B, three) are K's 1975
  Nova in GM's Bright Yellow (K, 2026-12-17). Racing lines do not avoid them.
- MO-4, done: a level point may walk `between` two laterals, turning back at each and mirrored while it moves right
  (course format version 68; K, 2026-12-18: "turn back at the ends, as the original"). TURBO OUTRUN's walkers
  (routines 0x34 and 0x38, 19, on the CHECK POINT gates' tops) walk from where they stand, right first, at 7 units a
  tick; CHICAGO's routine 0x54 (22: its bridges' cars and the small yellow discs with them) towards P at 19.5 units a tick,
  the middle of its random 16 to 23, standing apart from the bridges they were baked into. Each turns back at ±0x190
  units from P and sets off as a vehicle comes as near as it came out ([TURBO OUTRUN's
  objects](turbo-outrun-road-data.md#turbo-outruns-objects)).
- MO-5a, done: everything knocked breaks from its own picture on every course (K, 2026-12-19): cut when the course
  compiles into 1 to 8 pieces by its size (one, whole, for a small one), each piece its share of the mass, parting from
  the others by its centre's place with their momenta summing to the object's; a movable body's mass its face at one
  density (`MOVABLE_DENSITY`, 1.5 kg/m²); `movable` is `{launchDegrees, near}`, course format version 69; BIG RUN's six
  pieces' pictures are gone, and a walker walks as its own picture, mirrored while it walks back.
- MO-5b, done: each piece a plate a texel thick (its edge its darkest colour, its back its face upside down), seen at 8
  baked steps from face to back; the object turns as one body hit a bumper's height (0.5 m) over its foot (`12 · (0.5 −
c) · v / H²`), each piece moving with it (`PIECE_SPREAD` is gone), lying face up once landed; the view picks the
  step by its turn less the camera's elevation (K, 2026-12-19).
- The cars parked are left for CISCO HEAT's series (K, 2026-12-17); how they are placed is not designed.

For K to look at in DEV: CHASE H.Q. STAGE 1's dustbins, TURBO OUTRUN's flags, BIG RUN's breaking fences, BIG RUN's
ostriches (STARTING RUN, about 1,300 m), CISCO HEAT STAGE 1's balloons and its taxi (244,500, about 4 km), TURBO
OUTRUN's walker on NEW YORK's CHECK POINT gate.

## Stage TW — Tunnels through windows

Finished. K (2026-12-04) settled the tunnels' rule: an environment may have a window, through which alone it is seen
from before its knot ([Tunnels](content-and-gameplay.md#tunnels)), and the renderer draws no tunnel sides; a ceiling is
the ground turned over at its height ([Ceilings](content-and-gameplay.md#ceilings), MONACO's, K 2026-12-20).
CHASE H.Q.'s and TOP SPEED's tunnels are laid so ([Tunnels](original-road-data.md#tunnels)). CONTINENTAL CIRCUS keeps
its sky in its tunnel, so it has none: its tunnel's and JAPAN's bridge's things are laid once each at their stations.
FINAL LAP 2 JAPAN's underpass is laid once where its lap passes under itself, its walls' stretch with it. The passages
(K, 2026-11-06) are gone.

## Vehicles: what K has yet to see or decide

Each vehicle's ledger section owns its sources, its estimates and what was not read
([Racing vehicles](racing-vehicles.md), [Road motorcycles](road-bikes.md),
[Arcade car selections](chase-turbo-vehicles.md)); its pictures' notes are its [Model solids](image-assets.md#model-solids)
paragraph. What K has not chosen (the IDs and set names, the colors, their base colors and order, the default, the
estimates, an exhaust's form) is the stage auditor's and stands until K changes it.

Across vehicles, for K:

- **Wheel radii.** TESTAROSSA, the RX-7 Turbo II and the F40 drive on their tyres' nominal radii; the 959, the 928 S4,
  the 911 Turbo 3.3, the GTO, the Turbo Esprit and the Countach on the ledger's, 2 to 7 % under, while their pictures
  draw the nominal. Whether to make one rule.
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
- **Engine sounds** ([Calibration](calibration.md#exhaust-topologies)): every real tube's length and diameter is an
  estimate from parts diagrams and photographs (about ±20 %), each sound's note naming its sources, to be replaced
  where measured dimensions are found; the turbines' room is set by ear; the 959's cross tube and the F40's pipe
  between the manifolds are in the cars and not written. The engine sound's load on real devices is not yet seen.
- **CHASE H.Q.'s cars** (the 928 S4, the Turbo Esprit, the Countach, the 911 Turbo 3.3, the GTO): its turbo and beacon,
  the cars' own tire values and their steering pictures. TURBO OUTRUN's turbo button is likewise the series'.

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
- **325i Convertible of 1987**: the two blues told apart; the rear indicators' amber, barely shown; the brake lamps.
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
- **300ZX Turbo of 1984 and its police car**: the brake lamps (the upper row); the police car's star, `JALECO` and roof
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

K's decisions of 2026-12-19: the game's own series are one series a way of playing, a class is a set of rules, and its
courses may be roads of several originals ([Product](product.md#the-games-own-series)). OS-1a renamed RENDEZVOUS,
GHOST RIDERS, CLUBMAN and SIDEWAYS (IDs `rendezvous`, `ghost-riders`, `clubman`, `sideways`; their pictures
renamed with them, unchanged). OS-1b put GHOST RIDERS on four originals' roads and SIDEWAYS on POLE POSITION II's, and
OS-1c made SUNDAY DRIVERS, and OS-1d took GHOST RIDERS' clock away (K, 2026-12-20). OS-2 made CANNONBALL and offered
CANNONBALL, SUNDAY DRIVERS and SIDEWAYS without DEV on provisional pictures (K, 2026-12-20). What remains is K's:

- The new series' own pictures: CANNONBALL's and SIDEWAYS' are copies of TURBO OUTRUN's and CLUBMAN's (SUNDAY
  DRIVERS' is K's own, 2026-12-21).

## Stage RV — RENDEZVOUS

K's decisions of 2026-12-01, 2026-12-02 and 2026-12-07: RENDEZVOUS in OUTRUN (a provisional name; RENDEZVOUS IN
OUTRUN as shown, in capitals) is an original series on OUTRUN's own roads, no ARCADE TRIBUTE, after the
manner of a series with one rival a stage. Its series and its rivals, stages 1 to 4's, each turning into its fork's
road not taken (RV-3, K, 2026-12-02: seen to go along the road not taken's picture, no road there to drive), and all
four at stage 5, are made ([series](content-and-gameplay.md#series-documents)). What remains:

- RV-5's report: with traffic the player's run driver ran out of time in COCONUT BEACH's fork piece on OUTRUN's roads
  too (9 of 40 runs over seeds 1 to 10 on B to E, main of 2026-12-02, before AP-1 and Stage RS), more often with the
  rivals. To be measured again on OUTRUN's roads with the rivals, now that AP-2 is in main.
- Provisional, and kept so (K, 2026-12-16): the name; stage 5's order; the motorcycles in its traffic and their share
  (PX 200 E, R 80 G/S and CB900F, weight 1 each against the cars' 3); the rivals' pace (their power to mass against the
  TESTAROSSA's: Esprit 0.68, 911 Turbo 0.88, Countach 1.21, GTO 1.24, the auditor's arithmetic, not timed runs), which K
  considers with the drivers' AI; its picture and music, OUTRUN's.
- Not in this stage: a win or loss shown, and GHOST RIDERS in TURBO OUTRUN (sixteen motorcycles in dense traffic on
  TURBO OUTRUN's roads).

## Stage TF — Traffic in two kinds

K's decisions of 2026-11-30 and 2026-12-01: a series' traffic is of two kinds, the ordinary traffic keeping its lanes
(`path: lane`) and cars driven hard on the racing line, which the player laps and which never pass it (`path: line`),
as SUPER HANG-ON's NSR500s already are; a class runs one group of each kind at most. Where the two kinds' places meet,
a car that appeared before in the same update holds its place ([Traffic](content-and-gameplay.md#traffic)). The cars
driven hard are OUTRUN's European sports car, TOP SPEED's Japanese and TURBO OUTRUN's US ones, ENDURO RACER's XR600Rs
and SUPER HANG-ON's NSR500s; OUTRUN's traffic follows the original's more closely, TOP SPEED's lanes hold US vehicles
alone, the Sedan deVille of 1980 joins TOP SPEED's and CHASE H.Q.'s lanes, and the four-wheeled series' densities are
half again the former (K, 2026-12-01; [series](content-and-gameplay.md#series-documents)). Vehicles no series runs any
longer go, but for the F1 cars and the motorcycles.

- TF-1: the series document's version 22: a class's `traffic` is null or one or two traffic groups of different paths,
  each the former traffic settings; every series is written again with its traffic one group, its vehicles unchanged.
  Each group draws its own positions, vehicles, colors and lanes, the first from the run seed as before, the second
  from a mix of it (`trafficGroupSeed`), and names its vehicles apart (`TRAFFIC_0001`, …; `TRAFFIC_2_0001`, …); the 16
  present at once count both groups. SHEET writes one TRAFFIC row per group, a group of the line `ON THE LINE`.
- In every class of one group, run 60 s from GO with seeds 7 and 3141592653, the traffic appears as before TF-1: the
  same vehicles, colors, lanes, places and speeds, and the same state at every step (38 classes, 233 and 242
  appearances).
- TF-2: the six series' traffic in its final form, the auditor's assignment to the lanes and the line and order:

  | Series (classes)  | In the lanes (`lane`)                                                                                                                      | On the line (`line`)                                  |
  | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
  | OUTRUN (6)        | 6/km, 90 km/h: Beetle 1500 1968, Corvette Stingray 1970, Cargo CF6000 1986, 325i Convertible 1987, SJ 410 1983, 240D 1977, Morris 850 1960 | 1.5/km, 150 km/h: 911 Turbo 3.3 1986                  |
  | TOP SPEED (7)     | 6/km, 90 km/h: Nova 1975, F-150 1975, Wrangler 1987, LTD Country Squire 1979, Econoline E-150 1983, F-700 1980, Sedan deVille 1980         | 1.5/km, 150 km/h: 300ZX Turbo, Supra Turbo            |
  | TURBO OUTRUN (4)  | 6/km, 90 km/h: Nova 1975, Morris 850 1960, Wrangler 1987, 911 Turbo 3.3 1986, Cargo CF6000 1986, F-150 1975, Beetle 1500 1968              | 1.5/km, 150 km/h: C4 Corvette, Firebird Trans Am 1979 |
  | CHASE H.Q. (5)    | 6/km, 90 km/h: F-150 1975, Nova 1975, LTD Country Squire 1979, Econoline E-150 1983, F-700 1980, Sedan deVille 1980                        | none                                                  |
  | ENDURO RACER (1)  | 0.5/km, 100 km/h: Wrangler 1987                                                                                                            | 1.5/km, 100 km/h: XR600R                              |
  | SUPER HANG-ON (4) | none                                                                                                                                       | 2/km, 150 km/h: NSR500 (as before)                    |

  Every weight is 1. The lanes' 6 a kilometre is the former 4 half again, at the former 90 km/h; the line's 1.5 a
  kilometre and 150 km/h, SUPER HANG-ON's speed, are for now, K to set them by driving (K, 2026-12-01). ENDURO RACER's
  former 2 a kilometre, XR600Rs and Wranglers weighing 3 and 1, is split into its two groups in the same shares.

- K's decisions of 2026-12-01 not made in this stage:
  - TURBO OUTRUN: the police Nova of 1975 (`CHEVROLET_NOVA_POLICE_1975`) chases the player. No vehicle chases the player
    in main, and the rules of a chasing car are not designed.
  - CISCO HEAT, whose series is not made: the player drives `NISSAN_300ZX_TURBO_POLICE_1984` or
    `CADILLAC_SEDAN_DEVILLE_POLICE_1980`; its rivals are police cars of the same two, and so is its traffic on the line;
    no traffic drives its lanes. Parked cars stand on its streets: `PONTIAC_FIREBIRD_TRANS_AM_1979`,
    `FORD_LTD_COUNTRY_SQUIRE_1979`, `FORD_ECONOLINE_E_150_1983`, `FORD_F_700_1980`, `MERCEDES_BENZ_240D_1977` and
    `CADILLAC_SEDAN_DEVILLE_1980`. Nothing places a parked car yet, and its rules are not designed.
- TF-3a: S13 DRIFT SPEC's engine sound, the DELTA HF INTEGRALE's, which it named, is renamed `S13_DRIFT_TUNED`,
  unchanged, so that it stays when the DELTA HF INTEGRALE goes; both listings name it until then.
- TF-3b: the 928 S of 1984 and the DELTA HF INTEGRALE removed, as the Toyota pickup of 1980 in ZT-4 (their
  definitions, the 928 S's sound, listings, sets and loudness entries, the 928 S's place in the ledger's validation,
  scenario and procedural shapes, and the DELTA HF INTEGRALE's rows in [Calibration](calibration.md) and its colors'
  names), the ledger's generated documents made again by their tools; the ledger's selections are ten, its one
  remaining procedural set, the C4 of 1984's, rebakes byte-identical, and its picture review has no CHASE H.Q. sheet
  any more. The test series' traffic takes the Morris 850 of 1960 in the DELTA HF INTEGRALE's place.

## Stage AP — Passing and braking in traffic

K's observation of 2026-12-02: with traffic, rivals stay behind a slow vehicle and seldom pass it, cars and bikes
alike (GHOST RIDERS, RENDEZVOUS), and traffic keeps its speed by braking in short, frequent
touches (its brake lights flicker).

- AP (measurement only, never main; branch `codex/ap-overtaking-brake-measure`): GHOST RIDERS `section-1` (16 bikes,
  traffic 20 a kilometre) and RENDEZVOUS `a` (traffic 6 a kilometre), seed 7, no clock, 300 s from GO, with a read-only
  recorder. Rivals were held below 90 % of their free plan 12.6 % of the time on `section-1` and the player's run
  driver 25.6 %. By the reason each held plan took, the most time went to a pass in progress whose path another vehicle
  blocks (the pass holds its side while the vehicle it passes is ahead), to a standing object on the line with no
  clearing side open, and to neither side of the vehicle ahead allowing more speed, mostly because that same vehicle
  stays ahead on either side's path. Traffic braked about three times a second, each onset 5 m (one plan cell) after
  the last, while no vehicle ahead held its plan: the plan's speed now was the one point of the plan the driver's speed
  cap did not bound. AP's trial held it within its cell's cornering speed instead, which took that to 0.04–0.3 a
  second but asked for a step of braking at every cell where a curve tightens; AP-1 holds it within the speed cap.
- AP-1 (K, 2026-12-02): a driver's rules are two, the driving rule (how a vehicle drives by itself; `PLANNED_DRIVER`,
  alone in measured identity) and the rules among vehicles (following, passing and path offsets, yielding, giving room,
  merging; their values `CONDUCT`, without a version and in no measured identity), which read a driver only through
  its terms and hand it the vehicle ahead as an end of its plan ([Calibration](calibration.md#vehicle-settings),
  [Drivers](content-and-gameplay.md#drivers)). The plan's speed now keeps within the driver's speed cap, as every node
  does; a cell's cornering speed bounds the node at its end (K, 2026-12-02). `PLANNED_DRIVER.version` 10; the measured
  products made again once: every racing line and every reference time is that of main, only their procedure identity
  new, and the engine loudness is unchanged. Against AP's runs (seed 7, no clock, 300 s): traffic brakes 0–0.21
  times a second where no vehicle ahead holds its plan (from 0.3–3.6), with 1–9 % of the time on the brake (from
  2–15 %); on `section-1` rivals were held 8.9 % of the time (from 12.6 %) and the player's run driver 21.3 % (from
  25.6 %); on RENDEZVOUS `a` rivals 31 s (from 30 s) and the run driver 30 s (from 27 s). Before it, the measurement
  tool keeps only what it measures (each worker compiles its own courses; the plan's writes read plain values), since a
  full measurement exceeded about 13.7 GB; regenerating everything now peaks at 11.7 GB in 18 minutes, the allocator
  keeping what the compiled content freed.
- The driving rule is the vehicle's (K, 2026-12-02): a DRIFT SPEC vehicle is driven only by the drift driver, every
  other vehicle only by the planned driver; the player may choose either. A DRIFT SPEC vehicle runs in its drift
  series and also as one of the traffic of a racing-line series. DRIFT SPEC vehicles are kept out of every AI-driven
  measurement (racing line timing, reference runs), so `PLANNED_DRIVER` stays the one driving rule in measured identity.
  The vehicles' mark and the drift driver come in a later stage; the rules among vehicles apply to it unchanged.
- Left for K after AP-1:
  - In a curve that traffic takes slower than its speed cap, short brake touches may remain. In AP-1's two runs
    traffic spent a few seconds in such curves and began 5 of its 259 brake onsets there (where no vehicle ahead held its
    plan); where the other onsets (up to 0.21 a second) begin is not looked into.
  - Rivals' and the player's run driver's brake onsets still come 5 m apart (RENDEZVOUS `a`, the run driver 0.86 a
    second, median 5.1 m). The cause is not looked into; the estimate is the plan's cells (the pedals reading the node
    half a cell ahead, and the racing line's curvature taken cell by cell from chord differences). K looks in DEV and
    decides.
  - Runs of one vehicle alone on SUPER HANG-ON's and TURBO OUTRUN's courses recover many times, on main too (SUPER
    HANG-ON EUROPE with the NSR500 of 1984: 33 recoveries): the grades, which the stage that mends them takes on (K).
- AP-2 (K, 2026-12-02/03): passing and clearing standing objects are one avoiding rule, and the pass memory is gone
  ([Path offsets](content-and-gameplay.md#path-offsets)). Yielding and giving room come first and give the original
  path, else the line. While nothing blocks the original path the driver takes it; else it weighs the original path,
  the current one and each side of whatever blocks a path it weighs, in turn, and takes, of those within
  `passingMargin` of the fastest, the one nearest its target. Three mends after the first runs: it goes back to the
  original path only once its move is over (or when its target is the original path), since a move lowers its free
  plan and made it go to and fro; it moves beside a vehicle over its usual blend length, beside a standing object
  ending half the two lengths before it; and a side a standing object blocks is no choice, since there it would only
  stop. `PLANNED_DRIVER` and every measured product are unchanged. Against AP-1's runs (seed 7, no clock, 300 s from
  GO; records `ap1b/`, `ap2/`, `ap2b/`, `ap2c/` on the measurement branch): on GHOST RIDERS `section-1` rivals were
  held 283 s (from 399 s; the first form 349 s, the second 356 s) and the player's run driver 41 s (from 64 s); 10
  rivals reached GOAL within 300 s (from 6) and the run driver went 10,010 m (from 8,260 m); on RENDEZVOUS `a` rivals
  were held 16 s (from 31 s) and the run driver 27 s (from 30 s). Targets going back to the one before within 2 s
  stayed as before (rivals 4.4 a minute on `section-1`, from 4.6; the first form 31.5); an update took 14 % and 22 %
  less on average, the avoiding rule 1.3 ms and 0.19 ms of it. RV-3's road not taken test now places the player behind
  the rival rather than relying on a 240 s race to bring them together.
- Left for K after AP-2:
  - The largest hold: a standing object off the road blocking a racing line driver. On `section-1` rivals were held so
    77 s while outside the road's edge margin and 19 s within it (`ap2c/`). The auditor's estimate: where the racing
    line runs close beside objects off the road. K decides it in the next step.
  - On RENDEZVOUS B's GATEWAY 2 (about 8,710 m) a racing line driver slides off the line into the wall (on main a rival
    recovers there twice), perhaps from the grades (estimate). It is looked at again after GG-4.
  - RENDEZVOUS' running out of time (RV-5) is looked at again, now that AP-2 is in main (since 2026-12-02; K,
    2026-12-16). GHOST RIDERS has no clock (K, 2026-12-20).

## Stage GR — GHOST RIDERS in TURBO OUTRUN

K's decision of 2026-12-01: an original series, not an ARCADE TRIBUTE, GHOST RIDERS in TURBO OUTRUN (provisional; its
ID `ghost-riders`): sixteen road motorcycles race through very dense lane traffic on TURBO OUTRUN's four
sections, as riders filter through the cars of an open road. Its name is an original title in the original it is set in.
TURBO OUTRUN's roads and series are not touched.

- GR-1: `RUN_RULE_LIMITS.traffic` 32, from 16, so that 20 a kilometre is not cut short. Sixteen bikes behind the
  player's run driver on the four sections, three seeds each and no limit, held up to 24 traffic vehicles at once (12
  to 24 a run): the appearance line moves with the player, so traffic in view is denser than its positions while the
  player gains on it slowly ([Traffic](content-and-gameplay.md#traffic)). No other class reaches 16: every class with
  traffic, run to its end or 600 s from GO with seeds 7 and 3141592653, held at most 12, and its traffic is the same at
  every step with either limit. The value is for now.
- GR-3: K's decision of 2026-12-02: a course's racing lines are timed by the vehicles of its own series alone; a series
  set on another's courses borrows their lines and never moves their lines, reference times or clocks. The series
  document's version 23 says so in `racingLines` (`own` or `borrowed`; [Series
  documents](content-and-gameplay.md#series-documents), [Racing lines](content-and-gameplay.md#racing-lines)). Every
  series delivered is `own` but FREE PLAY, whose classes of any course timed nothing before either; no racing line,
  reference time or clock changes.
- GR-2: the series `ghost-riders`, as [the product](product.md#the-games-own-series) and [its series
  paragraph](content-and-gameplay.md#series-documents) describe it (K, 2026-12-02: four bikes, four of each, the
  VMAX1200 of 1985 left out), on TURBO OUTRUN's borrowed lines, with its picture, TURBO OUTRUN's drawn again under its
  name. TURBO OUTRUN's roads, series, racing lines and F40's reference times are those of main.
- Left for K after Stage GR (the values are for now: the name, the bikes and their numbers, 39.5 to 40 a kilometre and the
  classes' titles; Stage LW removed the traffic limit 32):
  - Load: sixteen bikes and 20 a kilometre take 11 to 13 ms an update on average and 21 to 23 ms at worst on the
    implementer's machine, against 16.7 ms a frame; not seen on a device. K sets the density or the limit by a device.
  - The VMAX1200 of 1985 stops on TURBO OUTRUN's roads even without traffic (SECTION 2 at 6,190 m, SECTION 1 at
    4,966 m, SECTION 4 at 8,180 m); the cause is not looked into. It stays in no series.
  - Bikes push traffic out of its lanes: up to 35 vehicles a run more than 1 m from their lane's centre, at most
    10.1 m (51 and 8.1 m in GR-2's runs).

## Stage PS — Product pictures and courses (ENDURO RACER first)

K's decision of 2026-11-06: ENDURO RACER's product course (`enduro-racer-product`) was removed (NM-14), and no product
course or picture is made until K starts them again. The tools (the sprite editor, the course editor and baking) and
the product's words, rules and procedures stay as they are.

K's instruction, 2026-10-29, replacing the public-picture trial that ChatGPT Work made in PS-0 to PS-5 (#1346, #1348,
#1352 to #1356). This stage makes the place where product courses and pictures are made, and tries it on ENDURO RACER:
its 50 unmirrored object pictures redrawn by K with generative AI, and its course mended by K. Far scenery is outside
this stage. K's decision of 2026-10-30: the stage stays open, with no end such as "the product course uses no
original picture", since other originals are redrawn after ENDURO RACER. It holds the product tools, procedures and
picture rules; a picture rule a new course needs is added here as an item, and done items leave as now. Applying
K's archives is ordinary work ([Product pictures, step by step](development.md#product-pictures-step-by-step)), not an
item. It runs alongside the other stages, with the EX auditor's terms (2026-10-29):

- Stages TR and AU7 have closed (AU7 on 2026-11-02). The originals lie in `content/originals/` (with `courses/` and
  `images/`); every PS read finds a name's path through `tools/authoring/content-places.ts` (`coursePathIn`,
  `imagePathIn` and the rest), and writes (product pictures to `images/`) stay where they are. Road data's ROM reading
  (`readZip`, `RomSet`, each original's `-rom` module, ENDURO RACER's `-sprites`) takes bytes and reaches no Node
  module, which the dependency check keeps; the sprite editor's ROM extract imports it. Conversion outputs no command
  writes are removed by the set of files the conversions write, so nothing of this stage's goes.
- The vertical curves' rule applies to the original courses alone ([Courses of the
  originals](#courses-of-the-originals)). This stage touches nothing of the originals' canon.
- A PR that raises a format's version moves the documents people hold (TSUKUBA, and the product courses and pictures)
  in the same PR, as TR-1 did TSUKUBA; this is the main line's rule, and this stage does not write it again.
- A PS PR that newly imports something of road data, or deletes a file that imports it, tells K. Nothing is added
  inside road data except as agreed with the main line's auditor.

K's decisions of 2026-10-29 on the first PRs: an original picture used only mirrored (`enduror-10bc2`, `111f8`,
`1154a`) becomes a product picture in the course's orientation (PS-10a); while AU7 is awaited, the other groups
below go first. K's decision of 2026-10-30: the review page (`review.ts`, `public-pictures.html`) went with the trial's
parts in PS-10c; comparing came back in the sprite editor (PS-17b). K's decision of 2026-10-30: pictures the original
splits into pieces (the gate banners and the like) can be baked into one product picture in the sprite editor, its
pieces without bodies alone (Baking below).

### Words

The stage's courses and pictures are of two kinds alone (K, 2026-10-29):

- An **original course** or **original picture** is one the road data tool raises uniquely from the ROMs: today's
  courses of the originals (`enduro-racer.course.json` and the rest) and their pictures (`enduror-*` and the rest). It
  is never edited by hand; only road data's rules change it. It is played in DEV alone and is in no series, to the end,
  but for one exception: until POLE POSITION II's, ENDURO RACER's, SUPER HANG-ON's, OUTRUN's, TURBO OUTRUN's and FINAL
  LAP 2's product courses are made, their ARCADE TRIBUTE
  series run their original courses, so that K can try an ARCADE TRIBUTE's play for the card UI (K, 2026-11-09 and
  2026-11-10); their classes move to the product courses when they are made.
  AU7 moves the originals to a place of their own; product courses and pictures, and the other hand-made ones (TSUKUBA,
  the signs), stay in `content/courses/`, `content/images/` and `content/sprite-sources/`, never mixed with them.
- A **product course** or **product picture** is an original's pictures, course and placements mended by hand; the
  game ships these. Write the two words: alone, `product` keeps the compile's meaning (its products). A product course
  is `<original id>-product`, a product picture `product-<original picture name>`. A product course is in DEV alone
  until K puts it in a series.

No other word (public, canonical, provisional, a copy of the original) is used; the trial's `public` names mean
product and are renamed below. Nothing copies originals at will. The build and the products read no original: an
original is read only by a product course's start K decides (none now: ENDURO RACER's, started by PS-10b, PS-24, PS-28
and NM-13, was removed by NM-14), the sprite editor's comparisons (pictures 1 to 3)
and the making of a product picture from it. In the end the repository holds the game,
the product courses and pictures (K's PNGs, recipes and saved images) and four browser tools.

K generates every picture; the implementer generates none and calls no image-generation API. K decides each
picture's scale, anchor (across and the ground row), collision width, shadow and dither in the sprite editor, and
mends the course itself in the course editor. K's archive comes to the implementer or the auditor, who applies it as
[Product pictures, step by step](development.md#product-pictures-step-by-step) says.

### K's decisions kept from the trial

- The originals (`enduror-*`, `enduro-racer.course.json`, road data's conversion and `--check`) are not touched.
- Sign lettering is redrawn with the rest. People and gates keep their scale; K corrects the others, whose scales the
  original itself does not keep consistent.
- The anchor row is the ground, height 0; what is drawn below it lies on the nearer ground. Trees collide at their
  trunks, not their crowns.
- A shadow is the picture taken as a zero-thickness board standing vertical at its anchor, cast on flat ground by one
  game-wide light from the camera's upper left at elevation 45° and azimuth 45°. A picture has a shadow when its
  original has one, unless K changes it. A mirrored picture reflects its picture and shadow together; the shadow's
  reversed side is accepted.
- Dither is none by default. A picture with alternate palettes gets them made again for its new colors; ENDURO RACER
  has one, `enduror-10456` (`p028`, `p086`).

### Product courses

- No product course is in the repository now. PS-10b started `enduro-racer-product` (shown as
  `ENDURO RACER PRODUCT`) with the original course's content, PS-28 and NM-13 made it again from the original
  (versions 46 and 47), and NM-14 removed it (K, 2026-11-06). A product course is started from its original course's content when K decides,
  and is then only mended: a later change of the original reaches it only when K takes it. DEV lists courses in the
  order AU7 reads the two places in; this stage adds no ordering.
- The course itself is mended in the course editor and by the course command. When the sprite editor first makes a
  product picture, the same edit renames, at every placement of the chosen product course, the original picture it
  replaces (with its `-mirrored` and a movable object's `knocked` pictures) to the product picture. A collision width K
  sets in the sprite editor is written at every placement of that picture; a placement without a body gets none.
  Widths per placement are the course editor's; where they differ the sprite editor says so, and a width K enters
  there sets them all.
- A changed product course has its racing lines measured again (`npm run measure`).

### Product pictures

- No product file is made before AU7 has moved the originals (PS-10a on).
- K's first edit of an original picture in the sprite editor makes its product picture, looking as the original
  does; until then the product course shows the original picture. Making all of an original's pictures products at
  once would add about 200 MB. In the end a product course uses no original picture.
- A product picture is a sprite source: `content/sprite-sources/product-<original name>.png` and `.json`, saved as
  `content/images/product-<original name>.json` (and `-mirrored` where the course mirrors it). Sources not based on an
  original (the signs and the rest) stay as they are, unmarked.
- An original picture the course uses only mirrored is made a product in that orientation, named by the rule
  (`product-enduror-111f8-mirrored`), without `mirror`; its piece's `image` is the `-mirrored` original, so its shadow
  is cast the right way (its `transform` holds no reflection).
- The recipe (version 6) and import are described in [Sprite operations](image-assets.md#sprite-operations). A picture with
  alternate palettes has them made once by `alternateSpritePalettes` and written as named palettes, so importing again
  reads no original. The build admits saved images as now and makes none.

### Picture rules

The rules are `tools/graphics`'s, which the editor and `apply-changes` call
([Candidate palettes](image-assets.md#candidate-palettes), [Sprite operations](image-assets.md#sprite-operations),
[board shadows](architecture.md#board-shadows)). The existing sources are imported by the color rule at their
next import. The editor registers K's PNG to picture 3 (`registerSpriteSource`, never in the build, clipping nothing),
saves it at `reduceSpriteSource`'s size, and asks for the original PNG again when K enlarges a picture beyond what its
saved PNG holds (`sourceLowResolution`). The color rule is the sprite sources' alone: the HUD pictures keep their own
k-means (PS-9d records it), and whether they share the rule is K's later decision.

### Guarding the originals

A file is an original by its place: the editing pages, the course command and `apply-changes` write nothing in the
originals' place. This stage keeps no list of originals. The editors read courses and pictures through the reader AU7
fits to the two places (which finds a name's place), never building a place themselves.

### Four browser tools

K's division, 2026-10-29. Each page has a root entry that, like `workbench.html` today, opens the current build's page;
all four are on Pages and in `verify-published-site.ts`'s check (entries, pages and scripts delivered; the compile
checked once as now); the game's DEV panel links to each. UI text is English; PC Chrome is the target; a page holding
the PNG codec carries its license.

| Page          | Entry                | Place                  | Holds                                                                    |
| ------------- | -------------------- | ---------------------- | ------------------------------------------------------------------------ |
| Course editor | `course-editor.html` | `tools/course-editor/` | the workbench's Course module and course-\* screens; a Run of its course |
| Sprite editor | `sprite-editor.html` | `tools/sprite-editor/` | product pictures and everything the Sprites module does                  |
| Course viewer | `course-viewer.html` | `tools/course-viewer/` | as now: it reads the current build                                       |
| Workbench     | `workbench.html`     | `tools/workbench/`     | Documents, Changes, Measure, Run and Music                               |

**Shared parts.** What two or more pages use is in `tools/browser-shared/` once; each page holds only its screens:
`published-store.ts`; the editing pages' frame (the part of `workbench.ts` that does not depend on a screen: the
working state, the compile worker and its queries, saving and opening archives, the conflict prompt, undo and redo,
the header, the diagnostics list, and the HTML and CSS of those shared screens), which a page starts with its modules
and which shows no tabs for one module; `editor-context.ts` (`EditorContext`, `EditorModule`);
`change-archive.ts`, `zip.ts`, `history.ts`, `pending-edit.ts`, `dom.ts`, `compile-worker.ts`, `compile-protocol.ts`,
`worker-store.ts`; and the Run part that opens a game tab and hands it the compile. The measure worker and preview
measurements stay the workbench's, and previews stay out of the working state. Worker URLs come from the build root,
not `import.meta.url`, since a shared chunk need not lie beside its page. The archive format
(`superoutride.workbench-changes` v1, `workbench-changes.json`) and the game's `workbench=<commit>` keep their names.

**One working state per build** is [Workbench](development.md#workbench)'s, which every editing page shares.

**Course editor.** The Course module and its screens move as they are; their layout is K's to change after use. Its
Run is the workbench's Run part (FREE PLAY, and RACE and TIME ATTACK when the course is in a class and measured). A
diagnostic or finding opens its document in the workbench's Documents module, in an open workbench or a new tab. A link
opens the course in the current build's course viewer (`course-viewer.html?course=<id>`), noting that the viewer
shows no working state. An original course is shown read-only.

**Sprite editor.** It reads every picture and course from the working state. A chosen product course (a `-product`
course, remembered by the browser; none now) heads it. One list shows the pictures that course
uses (placements, `-mirrored`, a movable object's `knocked`; a mirror pair as one), another every other sprite source.
A picture's kind is the data's, never its name's: an original is a course image in the originals' place, a product
picture a sprite source with `basedOn`, any other sprite source general.

- A general sprite source has everything the Sprites module does (new source; crop, hide, show and anchor tools;
  width; Generate palette; Palette from each import; Clear mask; Write course image; the checks), through the moved
  `sprite-source-view.ts` and `sprite-preview.ts`, and shows pictures 4 and 5.
- An original or product picture shows five pictures at one scale with their anchors aligned: (1) the ROM extract, only
  after K drops the ROM zips on the page (ENDURO RACER's `enduror` and `endurobl`), raised in the browser by road data's
  ROM reading functions with the ROM's own pixels (pen 10 included) at the original's pixel size in the default palette,
  sent nowhere and kept out of the working state;
  (2) the original course image and its shadow; (3) the original body placed by the product recipe's scale and anchor
  through `basedOn.transform`, with the collision lines and shadow, which is the product picture until it is redrawn;
  (4) K's saved PNG; (5) the product master (15 colors, dither, board shadow).
- The list shows a thumbnail, the name and `ORIGINAL` (the product course still uses the original) or `PRODUCT`
  (`REDRAWN` too when the PNG's digest differs from `bodySha256`), marked `CHANGED` (differs from the build in the
  working state), `STALE` (`bodySha256` differs from the current original), `LOW-RES` (the saved PNG is less than
  twice the master) or `OUTLINE` (IoU of 3's and 5's outlines below 0.9); above it, how many placements still use an
  original picture.
- The first edit of an `ORIGINAL` picture first makes its product picture in the same edit: the original body as a PNG,
  a recipe with the original's scale, anchor, palettes (named), `shadow: "board"` where the original has a shadow,
  `mirror` where the course mirrors it and `basedOn`, and the course's renaming.
- The middle shows the five side by side, and two chosen of them overlaid or toggled by click or Space, at whole-number
  zoom over a checkerboard or the road's color, with the anchor, the ground line, the collision lines (two, symmetric
  about the anchor) and the original's outline drawn over them.
- The controls: height above the ground (m, with texels); the anchor's across and ground row (drag and number);
  collision width (m, by dragging either line, and back to the original's ratio); shadow, dither and the palette shown;
  make alternate palettes; register again; import the PNG again; arrow keys move the chosen line or point one texel.
  Each change draws 3 and 5 again at once. Beside them: the picture on the road at sizes 0 to 3 with its shadow, drawn
  as the build does, and the palettes and three dithers side by side.
- K corrects 3 first, exports it as generation input, and imports the generated PNG. Export, one picture or all as a
  zip, names files from the original's name: `<name>-input.png` (3's body enlarged by nearest neighbour to about 1024
  px on its long side, transparent), `<name>-guide.png` (the input with the ground line, anchor and collision lines)
  and `<name>-prompt.txt` (the prompt template and K's note). The template is today's `GENERATION_PROMPT` corrected:
  it keeps every part already there, thin ones (flags, poles) included, changes no pose, draws no background, ground or
  shadow, keeps the whole picture in frame on a transparent background, and says nothing that drops an existing part
  ("add no hanging parts" goes). K may edit it on the page, and the browser keeps it.
- PNGs, one or many, may be dropped on the page or on a list picture. A file name starting with the original's name
  (`enduror-10398…` or `product-enduror-10398…`) chooses the picture; exported input and guide files are not taken.
  The import registers the PNG to 3, writes the recipe's crop, `widthMeters` and anchor and `basedOn.transform`, and
  keeps the PNG at the saved size.
- Save is the frame's Save changes (the whole working state, the course editor's changes included). "Revert picture"
  returns a picture's files to the build's (removing a product picture this working state made, and renaming the
  course's placements back to the original, its collision widths left as they are and said so).
- Every picture rule is a `tools/graphics` function and the ROM extract is AU7's ROM reading; the editor implements
  none of them.

### Baking

K's rule, 2026-10-30. The original places some single things (a gate's banner) as several pieces, for the hardware's
sake. The sprite editor bakes such pieces into one product picture placed once. Since K's decision of 2026-11-06 the
originals' conversions bake such things themselves from the ROMs ([Things of several
pieces](original-road-data.md#things-of-several-pieces)): an original course comes with them as one picture, or, where
the original reuses a standing piece of them, as their pieces with one band baked of their banner or girder (NM-15c);
baking stays for product pictures.

- **A group** (first step alone): in the chosen product course, two or more pieces without a body (`body: null`) at the
  same `at`, the same `unselectedLink` and the same kind of `lateral` (the same boundary or lane), siblings in one
  element list (the same `repeat`'s). A piece with a body (a pole) is in no group and stays a picture of its own. In
  ENDURO RACER's course, before NM-15b joined them: the start banner and the goal banner (3 pieces each, 3.37 m high,
  their middle pieces differing) and the four checkpoints' banners (3 pieces, 2.74 to 2.84 m); SUPER HANG-ON's gates,
  whose poles have no body either, were whole groups. Since NM-15c the gates' corners and banner come as one band over
  their legs, and ENDURO RACER's banners and boards as one band over their posts.
- **One entry per arrangement.** Groups with the same pieces at the same offsets (within 0.1 mm), wherever they lie,
  are one entry with their count (ENDURO's checkpoints, ×4); groups whose pieces differ only in palette join it as
  color variants.
- **Before baking**, the entry draws the pieces together as they look now (each piece's current picture, original or
  product, with its palette, offset and height), overlapping in the order the game draws things at one depth. Each
  piece can be left in or out and moved by texels (dragging and arrow keys). The baked picture's anchor defaults to
  the middle of the pieces' outer edges across and the lowest piece's anchor row (its height becomes the new
  placement's `groundOffset`); its name to `product-<leftmost piece's original>-baked`. K may move the anchor and
  change the name (starting `product-`, unused elsewhere).
- **Baking** writes in one edit:
  - A product picture (a sprite source) whose PNG is the composite's master pixels (40 texels/m, each piece's offset
    rounded to a texel). Its recipe holds `widthMeters` and the anchor; palettes chosen once by the color rule and
    written named, with a color variant for each combination of the pieces' palettes found, made by the alternate
    palette rule extended to pieces and named from the combination (`p045+p046`); `shadow: "board"` when a piece
    standing on the ground (`groundOffset` 0) has a shadow, else none, as K may change; and `basedOn` listing each
    piece's original (a product piece's own original), `bodySha256` and `transform` from this PNG's pixels to that
    original's body, with what restores the piece's placement (picture name, palette, offsets across and up from the
    anchor, and K's move).
  - The product course: at every site of the entry, the pieces' placements give way to one placement of the baked
    picture, with the site's color variant as `palette`, the pieces' `at` and `unselectedLink`, the anchor's `lateral`
    and `groundOffset`, and `body: null`.
- A baked picture is listed, exported, imported and redrawn as any product picture (`PRODUCT` until redrawn). Its
  pictures 2 and 3 are the pieces' originals composed through their `transform`s; it is `STALE` when any piece's
  original changes.
- **Revert picture** of a baked picture deletes its files and puts the pieces' placements back at every site from what
  `basedOn` holds, after K confirms when the picture has been redrawn and the redrawing would go.
- **Format and rules.** `basedOn` becomes a list of pieces (recipe version 6); a picture from one original lists one.
  Composing pieces at their offsets and the alternate palettes of pieces are one `tools/graphics` function each, which
  the editor alone calls: the build and `apply-changes` import the saved PNG as any other.
- ENDURO RACER's banner pieces (`enduror-106e0`, `10712`, `10744`, `1170c`, `110a4`, `110d6` and `11108`) are gone:
  NM-15c bakes its start's, goal's and checkpoints' banners and boards into one band each over their posts, which are
  pieces again.

### Order

Each item is one PR with one purpose, released by AGENTS; the game stays playable after each. Topic documents describe
what is implemented, so each PR updates what it changes there; the vocabulary entries for original course and picture,
product course and product picture come with the PR that introduces each name. Each PR reports the repository's growth; a product
picture or course PR lists the pictures and courses it changes. Large PNGs are not committed (the saved size above), no
original picture is made a product before it is used, and the 23 MB already pushed stays in the history, which is not
rewritten. ROM zips, dumps and extracts stay out of Git, PRs and Pages, the editor's extract in the browser alone. No
test is added: checks run once, in admission and `apply-changes`.

The groups go in this order, each when its condition holds; while none can start, ask K (K, 2026-10-30):

1. Done: PS-6 to PS-10c, PS-11, PS-11b, PS-12, PS-12b, PS-13 to PS-14d, PS-15a to c, PS-16a to d, PS-17a to d,
   PS-18a and b, PS-19, PS-19b, PS-21, PS-22a to d, PS-23a to d, PS-24, PS-25a1 to a3, PS-25b, PS-26a, b and d,
   PS-26c1 to c5, PS-26e, PS-26f1 to f3, PS-26g, PS-26h, PS-28, PS-29, PS-30, PS-31a, PS-31b, PS-32a and PS-32b.
2. Now: none, until K starts product courses and pictures again (K, 2026-11-06).

A PR that leaves part of its item undone names what it left in the PR, the report and here.

### Stops

Stop for K: when `apply-changes` stops on a digest, an original, or an import or compile that fails;
when the next group's condition does not hold and work would wait; before another original's products; before any
waiting item below.

### Waiting for K

None starts before K decides:

1. **Another original's products**, when K starts that original, made as K and the auditor then decide. OUTRUN's
   six courses hold the same stages in separate files (about 32 MB, about 65 MB with RENDEZVOUS's six), so
   how stages are held is decided first; check whether TURBO OUTRUN and the others do the same. An original whose ROM
   extract the editor shows has its `-sprites` module added to the dependency check of ROM reading (no Node module), as agreed with the main line's auditor.
   An original's things at one distance are drawn in the order its conversion writes them, and the originals change
   only by their V (GR-5), so where a sign lies under a pole or building written after it (135 groups in TURBO
   OUTRUN, 1 in ENDURO RACER, not all wrong; OUTRUN's 16, a board without a body written before a solid one it overlaps
   at one station, are now in its sprite list's order, and ENDURO RACER's, its start's and checkpoints' right banners
   before their poles, are now bands written in its draw list's order among their posts, NM-15c), how a product course
   mends it (reordering in the course editor, an order baking chooses) is decided before that original's products
   begin.
   The course editor's findings take over 5 minutes on eleven OUTRUN and TURBO OUTRUN originals (`outrun-e` the
   longest) after PS-31b and PS-32b; K's decision of 2026-11-03 stops the work towards a minute a course there, since
   K mends the game's courses (TSUKUBA, about 20 s in the browser) and never the originals. How fast
   they need to be is decided when that original's products begin: going on means following, for each candidate,
   which Boundaries an element's reading looked at, and reusing the readings of the Boundaries it leaves.
2. **The very end**, after every product: the originals' courses, pictures and racing lines, road data and the other ROM
   tools with their documents, the originals' place (whole), the recipes' `basedOn`, the sprite editor's pictures 1 to 3
   and the refusal of the originals' place leave the repository, kept by K (under `reference-media/originals/`, say, as local originals are). First check that
   no product course uses an original picture and that no product picture still holds original pixels. K decides then
   what becomes of far scenery (an original too) and whether names drop `product`.
3. **The working state in the course viewer**, as K decides after using the four tools.
4. **Baking pieces with bodies**, if K decides it is wanted. A placement's body may now hold several parts (NM-15a, K,
   2026-11-06), so a baked picture's placement can keep its pieces' bodies as its parts; no placement without a picture
   is needed.
5. **The HUD pictures' colors**: whether they take the sprite sources' color rule in place of their own k-means, as K
   decides.
6. **The compile worker's memory**: it keeps one compile's result (about 2.8 GB) and adds about 0.8 GB while the next
   compiles (the course editor alone peaks at 4.4 GB, beside the sprite editor 7.8 GB). It is no leak; if K's PC
   suffers (a tab lost), K and the auditor decide the mending.
7. **Picture rules a new course needs**, added here when they arise.

## Originals with a sprite road surface

The road data tool raises an original whose road layer draws its road surface line by line (K, 2026-11-03). An original
whose road surface is drawn with sprites waits for a future model of its own, provisionally SUPER OUTRIDE 2: its
boundary, SUPER MONACO GP frozen at `8beb28f7` (conversion version 36), what was learned, the candidates, what the
model needs and how to start it are in [The sprite-road model](sprite-road-model.md).

## Stage VT — Vehicle values by kind

VT-1 (K, 2026-11-29): the four-wheel racing vehicles share one tire and one suspension, and the two-wheelers the
road cars' suspension and the default tire ([Racing vehicles](racing-vehicles.md)); K tunes them while playing.
Four driving checks are provisional until K's tuning ends, and return to their former bounds or are decided again
then: MP4/4's and Ferrari 640's stops against the braking plan (`tests/race/model-check.test.mjs`, 7 % and 16 % for
5 %), the Lotus's top speed (`tests/race/racing-vehicles.test.mjs`, 350 to 360 km/h for 345 to 355) and the fastest
vehicle's recovery before the road's end (`tests/race/terminal.test.mjs`, 0.05 m past the 8 m backtrack).

## Stage TR — The brush tire

K's decisions (2026-11-16): the tire law is a brush, the same along the wheel and across it, with no knee; a tire's
values are its grip (2.5) and its stiffness (40), its peak slip their result, and its sliding ratio (1); the load
sensitivity (0.15) is the game's, not a tire's; a vehicle's grip balance gives its front tires `grip*(1-b)` and its
rear `grip*(1+b)`, 0 by default; the HUD's tire gauge shows the part of the contact that slides. G, C, SR, LS and BAL
are DEV's ([Tire law](vehicle-physics.md#tire-law)).

- TR-1, the law and its values, and TR-2, the grip balance, are on main (K's word, 2026-11-16), every vehicle at
  grip balance 0.
- TR-3, the steering input asks the front tire for a force at its static load (K, 2026-11-16), is on main (K's word,
  2026-11-17). The default stiffness, 40, is K's (2026-12-16).
- TR-4, a planned driver reads the steering rule's definition backwards, the loads no part of it (K, 2026-11-17), is
  on main. The limits model's front lateral bound is unchanged (the auditor withdrew that change).

Not decided, for K in DEV after the stage:

- The motorcycles' tuning (K, 2026-12-16).
- The tires of the four F1 cars and the two GP motorcycles, each vehicle's own values (for now the F1 cars share one
  tire and the GP motorcycles run on the default, K, 2026-11-29, [Racing vehicles](racing-vehicles.md)), their grip
  balance and how downforce is treated.
- Each production vehicle's grip balance; BAL stays in DEV until the motorcycles' tuning ends, when K decides it.
- At grip balance 0, since TR-3, the rear steps out about as far as before Stage TR when the throttle is lifted at full
  steering input (TESTAROSSA at 160 km/h: the body slip angle reaches 8.4°, against 7.9° before Stage TR and 13.0°
  before TR-3) and settles without weaving; at 0.10 it reaches 4.8°. Whether BAL is still needed is K's to judge; the
  default stays 0 (K, 2026-11-16).
- A vehicle whose drive reaches its tires' limit is held by TCS at the peak slip, so its engine turns faster than its
  road speed by that slip; a tire whose peak slip passes 5 % reaches the fuel cut (1.05) before the shift.

## Stage RM — BRANCH, TSUKUBA and the walls

Stage RM makes what Stage PG left to later stages in [Courses of the originals](#courses-of-the-originals). BRANCH
and the walls go, so their follow-ups (forks' transfer, a fork's conditional bodies, wall Strips and the walls'
open decisions) are not kept.

## Stage CS — CISCO HEAT from the ROMs

Stage CS raises JALECO's CISCO HEAT (1990) from its ROMs ([Raising an original from its
ROMs](original-road-data.md#raising-an-original-from-its-roms)).

Its board, tables and tick are [its chapter](cisco-heat-road-data.md)'s, the JALECO board's layer (`jaleco/`) reading
them, its headings 65,536 a turn. MAME calls CISCO HEAT's pictures imperfect, so how it looks is compared with K's
videos or a cabinet's records.

K's decisions (2026-11-09):

- **Its courses** are its five stages, one a course, as the [course texts](#course-names-and-descriptions) name them
  (`cisco-heat-stage-1` to `cisco-heat-stage-5`); its two roads are [its chapter](cisco-heat-road-data.md#its-plan)'s,
  the one that leaves at STAGE 5's end the road not taken. In STAGE 5 they change their order across eight times, its
  first road on one side of its second where they run side by side and on the other where they part widest, as its
  other stages' never do; [the lanes over two roads](original-road-data.md#two-roads) take either order.
- **Its heading's jumps** between straights (4° to 20°) are laid as turns by [the plan from a table's
  arcs](original-road-data.md#plan-from-a-tables-arcs), and where its first road jumps back onto its second at the end
  of their parting, a Section is cut.
- **Its heights** are no 3D road times f: its grades pass −90° and its stages fall by up to a fifth of their length,
  which its camera, tilting with the road, never shows. They are read back from its screen as [Profile from the
  original's screen](original-road-data.md#profile-from-the-originals-screen) reads a screen alone, the rule extended to
  a camera that tilts with the road. Its 59 places steeper than −40°, in STAGES 1, 2, 3 and 5, show as crests the road
  falls away beyond and as climbs ahead, never as walls, as the study saw its road CPU draw them.
- **Its scale along** is its program's: its car gains a position a tick for each whole unit of its speed, which its
  speedometer shows times 1.75 km/h, so a position is 16.2 mm (1.75 / 108 m). Its program scales the gain on an arc
  by the car's lateral and pushes on a car that falls behind; both are its handling, not its course, and change no
  length.
- **Its scale across** is its own car's: the sedan, one of the two cars a player chooses from, as wide as the Ford LTD
  Crown Victoria of 1990, 1.969 m, its chapter citing Edmunds. Its straight picture, 79 pixels wide, is
  drawn at its own size where its road shows 0.81 to 0.82 pixels a unit, so it is 97 units wide, as wide as the same car
  drawn as a rival near the camera, and a unit across is 20.3 mm, 1.25 times a unit along; K adjusts it at the end, as
  every original's scale across. The other car, of the Nissan 300ZX's kind, is 77 units wide.

K decided (2026-11-12):

- **Its two roads' heights** ([its conversion](cisco-heat-road-data.md#its-conversion), K, 2026-11-11): the course
  takes the heights of the road the original holds the car on, and where the two lie apart both are drawn at the
  course's heights. Both roads' heights are read back from its screen by one rule, so that where one lies more than
  1 m below the other is taken between two readings alike.
- **Its skies** turn with the road at one rate, as every course's do: its program shifts its planes only through a
  curve, by its speed and up to a limit, and back on a straight, so its sky is baked as one turning a fixed number of
  pixels a degree, the rate at which its planes shift through its curves at its default speed, its chapter giving how.
- **One road layer.** The board takes no second road layer: its courses are raised on one road layer and one height,
  the road not driven not drawn where its two roads part in height ([as CISCO
  HEAT's](cisco-heat-road-data.md#its-conversion)).
- **STAGE 5's end.** Its course follows road 1 there, as its main program puts the car on it from 507,330 past its
  goal; road 2 is the road not taken from there.
- **Its right-angle turns.** The main program's first plan list marks them: a record whose last word has bit 14 set is a
  turn of 90° about that record's start, left with bit 11 and right with bit 10, 29 over its five stages, which its road
  tables run straight through. Each is laid as two straight streets crossing at 45° at that start (K, 2026-11-27,
  having driven them at 45°, 60° and 90°: a wider angle does not read on this screen), each running on through, made
  for the eye as OUTRUN's forks are and not read from its road's pictures there: the course comes on one and leaves on
  the other, their centre lines, edges and limits straight and their corners sharp, while the Section's centreline
  rounds the corner at 100 m, or at the widest radius its neighbours leave it, the road lying off it by its
  `centerLateral`. The two streets are drawn alike, neither as the one the course takes (K, 2026-11-28): each runs
  straight through in its own picture at its true width, and where their carriageways cross, over one surface, each
  one's paint within its edges, its lane lines and its rails, runs on across the other's, so that seen from above the
  two cross, while each one's edge lines, kerbs and pavements stop at the other's carriageway and stand as the four
  blocks' corners. The halves the course does not take have no material and run on 1 km, in their pictures as far as a
  road not taken is drawn and plain beyond (CHF-13), and its tables' rows of a street across and of a patterned surface are not drawn there. What the original stands
  across the street ahead stands beyond the course's limit: its arrow board on the street ahead where it first clears
  that limit, and where a row of objects crosses it instead (STAGE 1's wharf, STAGE 4's hedge) the corner is a T, no
  street drawn ahead, the row along the far side of the street taken. Its tables' own jumps, STAGE 1's two of 10° among
  them, stay as the tables give them (K, 2026-11-15).

The stage starts by reading how its screen draws its two roads where their order changes, which one's paint shows over
the other's, and its courses' PR measures its own car's width again.

Defaults for K to confirm before the stage closes, each its PR's:

- **The rule's words** (CS-1). [Profile from the original's
  screen](original-road-data.md#profile-from-the-originals-screen)'s cameras are one reading camera, its focal length,
  pinhole and behind, level or tilting with the grade under the player as the original's is, each original's camera one
  of it; CISCO HEAT's tilts, at this game's focal length where its pinhole lies. No other original's reading changes.
- **Its camera's pitch** (CS-1). Its road CPUs pitch the camera by the held road's angle under the car, and its main
  program adds a pitch where a record of its first road's list gives one, gone within 16 frames
  ([research](research/cisco-heat.md#its-camera)); its screen is read at the road's angle alone.
- **Its skies' scale** (CS-2, CS-3f, replaced by SB). Each of its planes' pictures is laid at its own scale, the
  whole number of copies a turn nearest its size ([Sky baking](original-road-data.md#sky-baking)); the radius its
  planes once turned through is gone.
- **A jump beside an arc** (CS-3g). [The plan from a table's arcs](original-road-data.md#plan-from-a-tables-arcs)
  lays a heading's jump as a turn added to the records either side, straight or arc, over the fewest whole positions
  alike either side at which the curvature they add up to keeps the lanes' least radius; a jump between straights is
  the case of it the rule laid before. It lays STAGE 5's 20° jump of both roads at 351,908, after an arc of 65,000
  positions; no other original's reading changes.
- **Its lanes** (CS-3k). Its two roads keep the lanes of its most common picture, kind 2's, wherever they go: four
  lanes of 116, 142, 142 and 116 units, its lines' surface the pen they cover most, as the run at their centre is a
  lane line ([its road across](cisco-heat-road-data.md#its-road-across)).
- **Its colours** (CS-3m). A row's entry its word's bits 0 to 5, its bit 6 (the striped deck's variants) not read; each
  layer's palette as its stage loads it at its start, the changes its records make on along it not read; its sky's
  entries their first set, then their last from where its fade begins ([its
  colours](cisco-heat-road-data.md#its-colours)).
- **Its courses** (CS-3). Its own car alone at its start on road 2, at the centre of the lane right of the road's
  middle; the ground where its pictures give none the city's `ASPHALT`; a picture's neighbouring runs of one paint one
  run, its widest run's colors and material, for the course format's 64 strips at a station; its Sections cut at its
  pictures' changes only as often as keeps their strips within the format's 2,048; no turn of its plan tighter than it
  reaches on its inside there (21 m, or its limit beyond road 1's centre where road 1 lies on that side), the least
  radius it gives the plan from a table's arcs (its rule's `leastLaneRadius`); its scale
  across its own car's rear frame's 97.3 units where it is drawn at its own size, the study's 97 measured again ([its
  conversion](cisco-heat-road-data.md#its-conversion)).
- **Its objects around a crossing** (CHF-11b). Each keeps the original's distance along from its 90° crossing street's
  band (kind 22) and its distance across, from the 45° street's carriageway on the same block (conversion version
  23), so the 45° blocks open and the 135° ones close up. Of the 1,479 buildings within 160 m of its 29 crossings,
  those on a crossing street's carriageway: 188 before CHF-10, 67 after it, 121 now: 26 arrow boards across the street
  ahead, 55 of the sign gantry over the course's road (its beam and arrow signs), 11 standing within the band in the
  original, and 29 others, mostly a picture whose middle clears the 45° edge but whose end, within half its width of
  the band in the original, crosses it. For K to look at in DEV: STAGE 1's three crossings (167,384, 218,983,
  299,928) and STAGE 3's 379,173.
- **Its objects' places** (CS-4a). An object's lateral is its picture's left edge from its road's centre and its height
  its picture's bottom edge over its road, as its sprites are drawn up from their y; its scale its flags' bits 12 to 14;
  those of its flags' bits 11 (between the two roads) and 15 (moved by the program) read as the others; a hit where its
  program meets the car with it, between its descriptor's columns +0 and +2 within its picture's, the program's own
  meeting not read; none of the road not taken where it lies apart in height (CHF-8).
- **Its lanes where its roads part** (CHF-9). Each Link leaves by the course's road's lane, b or e, BIG RUN's alike
  (conversion versions 21 and 20). Not driven to every goal (K, 2026-12-16: its course itself is at fault): the run
  driver, no rivals or traffic, stalls where the racing line takes, at one sample and the next, gaps either side of a
  body, each sample's widest (STAGE 4's PORSCHE at 2,300 m and SQUIRE at 4,870 to 5,040 m, where the ground between
  the parted roads, which the original lets the car drive, splits them; STAGE 5's PORSCHE at 971 m, road 1's vans
  0x56DC and 0x56E8 on the course's road where road 1 lies 4.7 m off); and SQUIRE rolls back up grades of 44 % (STAGE
  1 from 186 m), 60 % (STAGE 2 at 1,688 to 1,706 m; STAGE 5 from 195 to 600 m, 251 m up) and 54 % (STAGE 4 from
  7,914 m).
- **Its objects** (CS-4, CHF-12). A board a descriptor, scale and mirroring, in its stage's sprites'
  palette; at the course's height as their road is drawn, none past the road not taken; one its kind's routine moves
  over the ground (the balloons and the crossing taxis, 39 records) placed by Stage MO (points and crossing cars), every other at its first frame (69
  more from conversion version 24: the toll booths, the jogging people, crowds and others) ([its
  objects](cisco-heat-road-data.md#its-objects), Their kinds). For K to look at in DEV: STAGE 1's toll booths at
  about 680 m.
- **Each way's slide** (CS-2). A plane slides by its slide's whole pixels, a pixel more one way than the other (the
  front 15 and 16, the back 7 and 8): their mean.
- **The steps along a scene** (CS-2). Not laid: a sky lays its scene's own row offset.

The PRs, in order:

- **CS-5** The stage closes, its scale across left for K to adjust at the end: this section goes, what is left goes to
  [Courses of the originals](#courses-of-the-originals), and CISCO HEAT's class goes into [the
  product](product.md#arcade-tribute).

## Stage SR — The flattest road a screen shows

Stage SR reads the originals' screens by one rule (K, 2026-12-03): of the roads this game allows, the flattest within
its width of the road that looks nearest the original, the original's row step (K, 2026-12-04 and 2026-12-05),
OUTRUN's and TURBO OUTRUN's read from the screen their window smoothed shows ([Profile from the original's
screen](original-road-data.md#profile-from-the-originals-screen)).

- **K in DEV** drives the places whose heights moved most (SR-6's, SR-8's, SR-9's and SR-7's PRs list them).
- **One measure for L\* and the bound** (SR-3, K 2026-12-04: kept as it is). Tried locally: L\* as the least look of the
  roads allowed, by the hill frames' look (A) or every frame's (B). A stops short of the least on OUTRUN's table 134
  (5.825 rows from every start, its cost's best road 5.800); B solved every piece, but whether it reaches the least
  from that road is not checked.
- **Tests outside the type check** (not now): the `.mjs` tests are not type checked, so a changed export's shape is
  found only when they run (SR-1's `VERTICAL_RULES` table).

Not decided (K, 2026-12-04), OUTRUN's:

- **The car's picture.** Its nose up, level or down picture follows the window's rise from its 16th to its 24th line
  before the car (M 0x9E4E: word 488 less word 496; under 0x12 down, 0x12 level, 0x13 or more up, M 0x9EC6), so
  under kind 4's raised base (0x1B) the nose-up picture would show the whole way between 131 and 125. The smoothing
  (S 0x13B8) moves those words too: run on every table the courses name at the top speed, it changes the picture on 514
  of 6,892 ticks. Not read: the other way (M 0x9DD8–0x9E4A) taken where $60B18 is not 0.

## Stage CR — CISCO HEAT's road read again

Stage CR reads CISCO HEAT's road across and its colours again against its road CPUs' own code (K, 2026-12-02): its
lane lines, crossings, rails and two roads do not look as the original's.

K's decisions (2026-12-02):

- **Before a fix** the original's road, drawn from its code, and this game's at the same place are shown to K side by
  side, and K decides what is fixed.
- **Its yellow lines** are the lines of its outer lanes.
- **Its scale across** is a public road's (Stage RW, K, 2026-12-08): its lane nearest its middle, beside its centre
  line, is 3.6 m; its outer lanes 2.94 m.

K's decisions (2026-12-03), from CR-1's list of what differs:

- **Fixed (CR-2)** as CR-1 proposed: its rails (kind 12) laid as its picture's runs are, no thin rail merged away; a
  record whose variant is 0x3F or more (its rails' 0x3F, its crossings' 0x42 and 0x43, kind 14) takes its variant's
  entry alone, its stripes not read (R1 0x243A, 0x26D2); where its two roads overlap, the second road's picture alone,
  the first road's only where the second's is clear (pen 15).
- **Kept:** its dashed lane lines (the original's), its corners at 45° (CS-12) and its horizon's row (its camera's).
- **K's to look at:** what its clear pictures (kinds 6, 8 and 24) show, in DEV and the videos.
- **Read (CR-2a):** its far rows leave `rowsAt`'s where the car's profile record is marked level (+0x16's top bit),
  under which its road CPUs do not tilt their camera; and where a profile record starts its program takes the table's
  height, where `arcRoad` lays its arcs on ([its chapter](cisco-heat-road-data.md#its-rows-run-on-its-code)).

K's decisions (2026-12-03), from CR-2a's reading: every difference is fixed, its heights still read from its screen;
its heights made from its tables by a formula (CR-2b's three trials) are not taken. CR-9 (K, 2026-12-06 to
2026-12-09) replaces the last: its heights are made from its tables ([its chapter](cisco-heat-road-data.md#its-heights)).

Its work:

- **CR-2** fixes its rails, its fixed entries and its overlapping roads (in its PR).
- **STAGE 5's bridge** (K, 2026-12-04, passed on by Stage RU): at 9.0 to 9.3 km on STAGE 5 the original's upper
  deck, its other road, covers the road overhead; this is how its two roads' heights are drawn, not a tunnel, and is
  read with them.

CISCO HEAT's courses are laid on the fix of its cut (Stage GG's GG-1).

## Stage DT — DRIFT SPEC vehicles and the drifting AI

Resumed (K, 2026-12-18) to make the drifting AI. Its vehicles come first: S13's and AE86's DRIFT SPEC are removed
(DT-9a), with the FC3S DRIFT SPEC's plan (DT-3), and two are derived from vehicles in the catalog, the 300ZX Turbo of
1984 (Z31) and the Supra Turbo of 1987 (A70) (DT-9b). What every vehicle has stays: each vehicle's tire and wheel slip
protection, TCS and MSR apart from ABS, the shifts' rule and the tires' sliding ratio. DT-7, the drifting AI as a
planned driver's driving style, was closed unmerged; its branch `claude/busy-ritchie-lvtbpo` is brought up to main
when the AI is made, and DT-8 (where the drift style is used) follows it.

DT-9b's vehicles ([Calibration](calibration.md#vehicle-values) owns their values): `Z31_DRIFT_TUNED` and
`A70_DRIFT_TUNED`, in the selection's places 6 and 7 that S13 and AE86 had, are their bases with the drift tire, TCS
and MSR off and ABS on, and about twice the power and torque (K, 2026-12-18), both 460 hp (K, 2026-12-19). K tries them in FREE PLAY and tunes G, C, SR
and the grip balance in DEV. The drift tire is the same on both axles (grip balance 0): power slides the rear, not a lesser rear tire (K, 2026-12-19).
DT-9d adds `FC3S_DRIFT_TUNED` (K, 2026-12-19), in the selection's place 5, from the RX-7 Turbo II of 1987: the same
drift tire and wheel slip protection, and 400 hp from a T04E turbocharger kit on the 13B-T.

A series, scoring and series rules for the camera or steering are not made in this stage (the Steering row of [Pending
product decisions](#pending-product-decisions)).

K's decisions for the stage:

- A vehicle may give its own tire and `wheelSlip` (wheel slip protection); a vehicle that does not uses the driving
  definition's game-wide defaults, which stay there while the game-wide tuning is unfinished. Neither is a difficulty
  or player choice ([Vehicle identity](product.md#vehicle-identity)).
- A DRIFT SPEC vehicle is a vehicle of its own (another specification of the same model): its pictures are the real
  car's, its tires and engine need not be. DRIFT SPEC vehicles have TCS and MSR off and ABS on (DT-6b).
- Wheel slip protection has two sides, each its own switch: the drive side, TCS and MSR (both bound the engine's
  effective opening), and the brake side, ABS (it bounds the pedal brake). A drift series too keeps ABS and drops TCS
  (DT-6b, in place of one switch for all three).
- Drifting needs a tire of its own, its force falling past the peak (a sliding ratio below 1), which K tunes in DEV.
- Planned drivers always drive with wheel slip protection on both sides (TCS, MSR and ABS act on the engine's
  effective opening and the pedal brake alone, so they are an input-side aid like the steering rule); a vehicle's
  `wheelSlip` holds while the player's input reaches it (DT-2b). Physics is the same for the player and the AI.
- A drifting driver will need to hold its gear, so that the gearbox does not shift up on its own (K, 2026-12-18); it
  is designed with the drifting AI.
- The handbrake is the rear brake's full torque on the rear wheels alone, which ABS does not limit; it opens the
  clutch while pulled. DT-11 makes it in the driving input and the physics, for planned drivers first: at OUT RUN's
  speeds in third gear a 460 hp drift car's drive alone does not spin the rear wheels loose (the load it moves onto the
  rear raises their grip), and a pull of the handbrake starts the drift (2026-12-19). A handbrake that stopped the rear
  wheels at once spun the drift driver more. DT-11b gives it to the player: Space and the gamepad's X, the CONTROLS
  text, and the HUD's gear red while it opens the clutch; touch has none.
- DT-12 brings DT-7's drift style up to main: a planned driver's style, evaluated alone with DRIFT EVALUATION. It drifts
  in every gear, holding it (DT-10), and opens each drift with the handbrake (DT-11). DT-8, where the style drives, is
  next: DRIFT SPEC vehicles now and then among the traffic, or a series that only drift drivers run, such as on OUT RUN
  (K, 2026-12-19); its use is play, a wink, with no score and no reference time (K, 2026-12-19).
- DT-8a, for evaluating the drift style (K, 2026-12-19): a driver's style is its vehicle's, so every DRIFT SPEC
  vehicle a planned driver drives (a rival, traffic, the standard driver) drifts. SIDEWAYS, a DEV series, puts
  eight DRIFT SPEC cars (FC3S, Z31 and A70) on TSUKUBA's grid for three laps without a clock; it borrows TSUKUBA's
  racing line. It is a test bench, not the series DT-8 decides.
- Shifts are one rule for every vehicle: they decide by the vehicle's speed, the driven wheels' speed rolling without
  slip, so wheels that spin, in a jump too, move no shift and the engine follows them to the fuel cut (DT-4).
- A tire has a sliding ratio, its force sliding far past the peak over the peak's force, held by the driving
  definition's tire and by every vehicle's own tire: 1 (the force holds the peak, as today) on all but the DRIFT SPEC
  tires. The wheel solve takes the force's fall past the peak at the substep's starting wheel speed, so it keeps one
  root at any sliding ratio (K's choice of the DT-5 report's options; DT-5).
- Planned drivers sometimes spin the DRIFT SPEC cars despite wheel slip protection, which K accepts until the drifting
  AI, designed to catch a slide past a falling tire's peak: a planned driver catches none, and with the drift tire
  braking at the limit in a corner takes a wheel past it (K's choice of the DT-6 report's options; DT-6).

## Card UI

The selection is rows of cards ([product](product.md#6-flow-and-screens)). GD-5 laid down their skeleton (K,
2026-11-09): the rows and their order, the main picture's world and the series' worlds, the zoom and line thinning,
the menu input and the music, with SELECT SERIES showing the series pictures and every other card its name and one
line until the cards are designed. What follows goes to K first:

- **Records within RACE (GD-6).** TIME ATTACK has left the menus and records are to be taken within RACE (K,
  2026-11-09). To decide: what a course without laps records (its time to the goal), whether a race whose rivals,
  traffic or clock may end it records as it runs, and how a record is kept (by class with its vehicle, as now) and
  shown (on READY and RESULT; K, 2026-11-19: no card shows a record). Until then TIME ATTACK runs only from a URL.
- **The cards' design** (K, 2026-11-12): packed with what a card is about, no boxes drawn round its parts, and a
  course's and a vehicle's card the same in every series and in FREE PLAY. Four styles are built to choose among ([card
  styles](browser.md#card-styles)), SHEET first (K, 2026-11-20: no decorated part, as much as the card holds): when K
  has chosen, the others, SETTINGS' CARD DESIGN and the C key go, the small
  print becomes a text-tile font. To follow in the chosen design: SERIES (its description, researched and rewritten as K asked),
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

## Audit 2 leftovers

Requirements left from the second design audit, by when they are taken up:

- **Not addressed, with reasons:**
  - P7a-01 (content digest): `contentDigest` and `SHA256_TEXT` stay in core. The course layer, below content, derives
    the course build identity and verifies its image digests while compiling; moving the digest to content needs those
    two duties moved to content or the digest passed into the course compiler.
  - D8e-05: the surface sounds and the material catalog must match exactly at startup too, as the documented contract
    says.
  - S12-02: pitch protection guarantees what its documentation states, excluding the road line's own acceleration,
    bump-stop impulses and discretization error.

## Stage 16 — Produce product courses

Create the selected courses using the Strip schema and file/CLI authoring workflow. Review appearance, driving
experience and time margins on real devices. The first product series is CLUBMAN: the TSUKUBA circuit and its
three classes ([Series](product.md#5-series)). ARCADE TRIBUTE's ten series follow, one at a time in the order K
decides, and the game's own series after them (K, 2026-11-05; [Series](product.md#5-series)). The following production
and authoring goals are collected from the topic specifications; their order within this stage is not yet scheduled.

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
- Oncoming lanes: a lane direction, when oncoming traffic is decided.
- Bike grids: every course has one (K, 2026-11-05), so `bikeGrid` could become required; that changes every course's
  identity and TSUKUBA's measured products, so it waits for a format change that does so anyway.

### Placeholder recordings

The impact recordings and the two placeholder tracks delivered today are placeholders (electronic tones) for building
Stage 14; the 17 effects are K's provisional two-operator FM recordings (Stage FE). Before the product, K's files
replace them under the same names, with no code change ([Audio](audio.md#recordings-and-music-documents)):

- Music (`content/music/`): `placeholder-one.m4a` and `placeholder-two.m4a`, each with its music document; the product
  tracks bring their own names and documents. CLUBMAN's title track is `placeholder-one` until K delivers one.
  An ARCADE TRIBUTE series' title track is named by its series' ID. Those K has delivered are K's recordings, which
  stand in until the game's internal sound source plays the series' music (K, 2026-11-09); each other series the
  [front end selection](content-and-gameplay.md#front-end-selection-document) lists without a document yet has
  `placeholder-two` until K delivers its track.
- Impacts (`content/impacts/`): `vehicle`, `wall`, `object` and `movable` (`.m4a`).

### Music and jingles with the course

K's decision (2026-10-31): physical sound is the game's, and a course's music and jingles go with the course
([Music and sound effects](product.md#13-music-and-sound-effects)). Its race tracks are its
[course sounds](content-and-gameplay.md#course-sounds)' (K, 2026-11-11), and a run plays the first. What remains:

- Each jingle (signal lamp, GO, checkpoint, extension, lap, final lap, GOAL, GAME OVER, new record) in the course sounds,
  a recording or none, the game's own then; until then the jingles are the game's effects.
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

Provenance lives in authoring project data (observations), not in the runtime course document.

Record exact edition, cabinet/region or circuit layout, supporting material, deliberate approximations
and remaster departures. Preserve topology, characteristic turn order, elevation sequence and visual
identity within the pseudo-projection and mechanics. Checkpoints and sprites/music changes may be
independent of Section boundaries. Use schematic route maps rather than require one geographic embedding.
Suzuka's overpass is represented as a tunnel under it, with one road surface drawn at a time.

### Series values

Each class sets its rule values from playtests on the produced course: rank limits, ahead distances,
pace ratios, time margin, grid spacing and entry colors.

A class whose player starts from another slot than its grid's last, as an ARCADE TRIBUTE's own field may (OUTRUN's
player alone, POLE POSITION II's eight), is to have its reference run start from its player's slot (K, 2026-11-05),
the slot then entering the reference times' and pace schedules' identities; until then it shares the measurement from
the last slot.

### Series production starting points

Candidates and reference observations gathered while specifying the product. They are starting points for
production, not decisions: the [product specification](product.md#5-series) owns what is decided, and
series documents and authoring project data replace these rows as each series is produced. Exact vehicle
specifications follow [Era](product.md#era): one consistent model year, market and grade per vehicle.

| Series        | Starting points                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SUPER HANG-ON | The reference courses have 6, 10, 14 and 18 stages (AFRICA, ASIA, AMERICA, EUROPE), the export sitdown/upright cabinet's (MAME's `shangon`, K's decision; [SUPER HANG-ON](super-hang-on-road-data.md)). VFR750R keeps the existing 1988 full-power definition; GSX-R750 is the 1988 standard export model, not the 1989 GSX-R750R; 851 is a 1988 road model.                                                                                                                                                                                                                                                                   |
| OUTRUN        | TESTAROSSA is the 1984 European coupé (K, 2026-11-19).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| TURBO OUTRUN  | Stage order: New York, Washington D.C., Pittsburgh, Indianapolis, Chicago, St. Louis, Memphis, Atlanta, Miami, New Orleans, San Antonio, Dallas, Oklahoma City, Denver, Grand Canyon, Los Angeles. The reference course is raised from the ROMs of MAME's `toutrun` (K's decision; [TURBO OUTRUN](turbo-outrun-road-data.md)). F40 and 959 are period road specifications.                                                                                                                                                                                                                                                     |
| FINAL LAP 2   | The reference game is of 1990; the tribute's cars are of 1989 or before ([Era](product.md#era)). The catalog has `FERRARI_640` (1989) and `MCLAREN_MP4_4` (1988).                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| CHASE H.Q.    | The 928 is the S4 of 1987, US, five-speed manual (K, 2026-11-20). The rival's car is the Turbo Esprit of 1984, UK, Type 82 (K, 2026-11-22). The car chased on the second stage is the Countach 5000 QV of 1985, Europe (K, 2026-11-23). The car chased in the third stage is the 911 Turbo 3.3 of 1986, Europe, 4MT, the existing definition (K, 2026-11-23). The car chased in the fourth stage is the GTO of 1984, Europe, 5MT, the existing definition (K, 2026-11-23). Starting point for the tribute: catching a stage's rival becomes passing it before the stage end, with no arrest ([Concept](product.md#1-concept)). |
| BIG RUN       | Reference route toward Dakar: Tunis, Tozeur, Tumu, Agadez, Bamako, Saint-Louis; the mapping to stages is unverified. A rally-raid 959 is a different vehicle from the road 959; 205 T16 is not the 205 GTI; PAJERO generation is open.                                                                                                                                                                                                                                                                                                                                                                                         |
| CISCO HEAT    | Reference stages: Golden Gate Bridge → Fisherman's Wharf, Fisherman's Wharf → Union Square, Union Square → Moscone Center, Moscone Center → Twin Peaks, Twin Peaks → Treasure Island; internal forks are unverified. BROUGHAM TUNED starts from the 1989 Brougham. 300ZX candidate: 1989–early 1990 Z32 Twin Turbo, without mixing US and Japanese outputs or two-seat and 2+2 data. Ordinary road appearances, without police livery or lights; BROUGHAM TUNED is one explicit finished specification, used unchanged on every course.                                                                                        |

### Courses of the originals

OUTRUN's, SUPER HANG-ON's, TURBO OUTRUN's, ENDURO RACER's, POLE POSITION II's, FINAL LAP 2's, CHASE H.Q.'s, TOP
SPEED's, CONTINENTAL CIRCUS's, BIG RUN's and CISCO HEAT's courses are raised from their ROMs' road data ([Original road
data](original-road-data.md));
WEC LE MANS 24's is raised by [Stage WE](#stage-we--wec-le-mans-24);
RACING HERO is not made (K, 2026-10-22). Their time limits come from reference driving, as for every course.

Left by the stages that raised them, beside what follows:

- Every original, K's plan (2026-12-03): shadows become one with the sprites' extraction looked at again: the
  originals' own (those in a picture and the shadow pictures an original draws apart) go, every shadow is made by one
  rule, and a sprite holds its thing alone. What flies or breaks when hit is [Stage MO](#stage-mo--what-moves-beside-the-road-points-or-vehicles)'s. After that, every course's fork has a row of barriers across its road not taken's entrance;
  RENDEZVOUS's rivals go into the road not taken (RV-3), so how they meet the barriers is K's to decide then.
- Every original: what a vehicle passing over a lying picture shows, of the same kind as a movable object's knocked
  picture and never a material, is not decided (K, 2026-10-25): OUTRUN's drawings 1 (grass), 3 (sea and lakes) and 13
  (patches) set the road's surface effect for 12 frames while the car is on them, which draws a spray at the car and
  changes no driving ([Effect](outrun-road-data.md#strips-and-patches)); the other originals' are read when one is made.

- OUTRUN: K's video taking the left road every time is not awaited; when it comes, kinds 3 and 4 and the forks' sides
  are checked again. RD-6e: music, local originals of the tracks from K's four MAME recordings once they come. The
  planner's driver overturns near COCONUT BEACH's fork, outrun-a's at about tick 6710, and outrun-e's is blocked and
  recovers; EX-7's one-off drive found it, and it predates Stage EX. FREE PLAY's rivals on OUTRUN's courses drive with
  the same driver. Its ARCADE TRIBUTE series runs its originals for now (K, 2026-11-10): the TESTAROSSA's reference
  runs recover 0 to 5 times a road (none on A, B and E; measured again for Stage RS on main of 2026-12-03), and
  outrun-a's ends off the pavement past its GOAL, so its class has no clock until the driver is mended; then its
  product courses, its vehicles and the original's traffic. Its six roads run 18 of the map's 20 fork pieces (K,
  2026-12-02; [its roads](outrun-road-data.md#outruns-roads)), and RENDEZVOUS's with them.
- TOP SPEED: its ARCADE TRIBUTE series runs the RX-7 Turbo II of 1987 alone, without its nitro, which is not made (K,
  2026-11-27), through four traffic vehicles for now; the Econoline E-150 of 1983 joins its traffic in its van's place
  in the van's own stage. Not decided: the RX-7's own tire values and steering picture
  ([its section](chase-turbo-vehicles.md#mazda-rx-7-turbo-ii-of-1987-sources-versus-authored)). Not
  drawn as the original draws them: its cloud banks' rows and size by their distance (each is a band across the road
  of one height and one size; the original lays it on the screen by its own curve, behind the ground), which needs a
  picture laid on the screen by its distance to a station ([Its cloud banks](top-speed-road-data.md#its-things)); the
  things of the branch not taken beyond the 30.7 m its road not taken is drawn over, which the original shows until
  its slide ends ([Beside a road not taken](top-speed-road-data.md#its-things)); and the fifth stage's gate's and the
  GOAL gate's right posts' hits, whose boxes lie wholly beyond their pictures, which needs a body outside its picture
  ([Its hit](top-speed-road-data.md#its-things)). Estimates, not confirmed: its tunnels' road and sky dark over their
  walls and, under an overpass, the road alone dark; a run of both programs through a tunnel and under an overpass
  would confirm them ([its chapter](top-speed-road-data.md#top-speeds-conversion)). K adjusts its scale (a lane of
  3.6 m) by driving in DEV; its grades are its original's (−21 % to +30 %), a rise table having no grade limit.
- SUPER HANG-ON: its ARCADE TRIBUTE series runs its originals for now, with VFR750Rs until the GP machines are made
  (K, 2026-11-10); its product courses, its vehicles, the turbo, sounds and race music, the mini ride-on cabinets'
  courses (their programs are encrypted), the ending's motion (its last frame alone stands; when the motion is made,
  `ENDING` is read again from the program's run), and the product's pictures drawn again.
- TURBO OUTRUN: its ARCADE TRIBUTE series runs its originals for now (K, 2026-11-10); then the original's time
  extensions, turbo, tune-ups and traffic tables, the ending's picture as a screen picture, sounds and music, the other cabinets' courses (`toutrun2` among them), and the
  product's pictures drawn again. Until its class is made the finish gates' posts over lanes a and f are shown in
  drawings; whether a reference run hits them is checked then. A run through all 16 stages, if made, belongs to the game's own
  series of joined roads, as one course joining the four (K, 2026-10-31). At a leg's start the original adds figures
  beside the 959 by the leg before's result (0xC2B0, 0xC318, by 0x60B72 and 0x60B76); they are not made.
- ENDURO RACER: its ARCADE TRIBUTE series runs its original for now, without a clock, since no driver avoids the rocks
  and logs on its road and the reference run did not reach the GOAL (K, 2026-11-10); on the XR600R of 1985 it reaches
  the GOAL after recoveries (XR-3). Its clock (the original's own start time and extensions, or that reference run),
  its product course, sounds and race music, the motion of what moves, the ending's text, and the product's pictures
  drawn again.
- POLE POSITION II: its ARCADE TRIBUTE series runs its originals for now (below); its product courses, sounds and race
  music, and the product's pictures drawn again. Its track, kerb to kerb, is four lanes, 14.4 m, its kerbs `ASPHALT`
  (Stage RW; K, 2026-12-08 and 2026-12-09), which K feels in DEV. K decides in DEV the airship's and plane's height
  (`CRAFT_HEIGHT`, 30 m, provisional) and how their banner's sprites meet, whose hardware stretch is not read ([Its
  craft](pole-position-ii-road-data.md#its-craft)).
- FINAL LAP 2: its ARCADE TRIBUTE series runs its originals for now (K, 2026-11-10), the player's car to be decided; its
  product courses, sounds and race music, and the product's pictures drawn again. Its track, at USA's widest, is 4.5
  lanes, 16.2 m (Stage RW; K, 2026-12-08). K sees JAPAN's underpass in DEV ([FINAL LAP 2's
  objects](final-lap-2-road-data.md#final-lap-2s-objects)). Its cells stay as they are (K, 2026-11-10).
- CHASE H.Q.: its ARCADE TRIBUTE series is made for now, provisional (Stage HQ; K, 2026-11-27 and 2026-11-28), of
  CHASE classes alone: a stage is won by passing its car before its end
  ([its courses](chase-hq-road-data.md#chase-hqs-courses)). Each class's seconds from the car's pass to GO are K's to
  set from Stage HQ's measurements (3 in every class for now); its traffic is the F-150 and the Nova of 1975 for now.
  Stage HQ's runs, measured again for Stage RS on its 10 km goals and stage 5 right (the player's standard driver, n =
  3, with traffic, main of 2026-12-03): each car leads by 185 to 221 m at GO, at most by 2.6 to 4.8 km; it stops within
  10 s of GO on stage 4 alone (at 381 m), and finishes 71 s (stage 5) to 134 s (stage 2) ahead; the player catches it
  once, on stage 4, where it stopped. The player's driver keeps about 125 to 140 km/h where the car keeps about 200
  (stage 1); on the courses before Stage RS it finished 86 to 160 s behind, and three runs held behind traffic had not
  finished by 700 s. The cars recover 0 to 2 times a run.
  Not made: the original's clock and time extensions, turbo, the beacon and siren, and stopping the car by ramming. Not
  drawn as the original draws them: event 2's banks of cloud (kind 0x681), bands across the road at their records' own
  distances ([its objects](chase-hq-road-data.md#chase-hqs-objects)); drawing them as the original does, as though
  0x400 + 0.75 d² / 65,536 positions away at a distance d, needs a rule by which a board is drawn at a depth other
  than its station's. Estimates, not confirmed: its tunnels dark over their records, which a run of both programs
  through a tunnel would confirm, and its lines' colors in banks 3 and 7 set by no program after the palette's start,
  which a run of the main program through a stage would confirm ([its
  chapter](chase-hq-road-data.md#chase-hqs-conversion)). K adjusts its scale (its picture's lane nearest its middle
  3.6 m) by driving in DEV, where K also sees what its chapter names: the grey green ground, the lanes and limits at its
  forks and merges, the limits on stage 4 and 5's tight bends, and the nearer sky bands' proportions; its grades are
  its original's (−34 % to +54 %), a rise table having no grade limit.
- CONTINENTAL CIRCUS: its ARCADE TRIBUTE series, of the classes [the product](product.md#arcade-tribute) names, is not
  made. Estimates, not confirmed ([its chapter](continental-circus-road-data.md#its-conversion)): its rises' resolution
  (1.5 units a sample), which counting its laps' runs at 1, 1.5 and 2 units would confirm; its skies' facing at the
  start, which a run of both programs to a race's start would confirm; and the 0x12C its program adds at a checkpoint
  read as time, which a run of both programs past a checkpoint would confirm. The other readings its chapter marks not
  confirmed stay so. Not drawn as the original draws them: JAPAN's bridge's span, the format having no surface over
  the road, and its tile layers' bands over a zone's far lines where it draws no ground ([Its
  bands](continental-circus-road-data.md#its-bands), [Its zones](continental-circus-road-data.md#its-zones)). Its pit
  lanes are not driven, as this game has no damage to mend there (K, 2026-11-06). That an F1 car is not slowed on
  grass, as POLE POSITION II shows, is mended on the vehicles' and materials' side. Its track is 3.5 lanes, 12.6 m
  (Stage RW; K, 2026-12-08). K adjusts its grade limit (`VERTICAL_RULES`, its heights' factors 0.371 to 0.989) by
  driving in DEV, its courses with a model then solved again; MEXICO's lap stays as the procedure gives it (K, 2026-11-10).
- BIG RUN: its ARCADE TRIBUTE series, of the classes [the product](product.md#arcade-tribute) names, is not made. One
  road is driven and one height laid (K, 2026-12-11): where its two roads part in height its road 1's picture is not
  drawn, its pictures between the roads are boards baked to the heights apart, and its heights' factor is its lens ratio, 2.676
  ([Stage BX-4](#stage-bx-4--big-run-back-on-one-road)). Not drawn as
  the original draws them ([its chapter](big-run-road-data.md#its-conversion)): a scene's steps up and down along it (21
  of its 26 scenes, 2 to 80 rows each), a sky laying its scene at its own row offset; and its sky's color below the
  horizon, its ramp's first row's. Not read into the course: the rows' and objects' priorities, its objects' unshrunk
  heights (bit 15), the program's own limit to the car's lateral, and how the program meets its hits. Its objects of
  kinds other than 0, which the program moves or picks, are not placed. Its scale across is a public road's, a unit
  34.3 mm (K, 2026-12-16).

When the product's pictures are drawn again, a picture's shadow is cast from its shape, by one rule as a vehicle's is
cast from its own (K, 2026-10-28): an original's pen 10 and the shadow pictures it draws apart serve only a course
raised from its original, and the light's direction and the shadow's density are decided then.

As read, the cars flew at most crests at the top speed (EX-G2: TURBO OUTRUN's 130 flights, the longest 180 m). Every
original's road is now laid within the [vertical curves](original-road-data.md#vertical-curves)' least radii, its
group's (K, 2026-12-07), after the pieces and before the mounds.

How the vehicles land from ENDURO RACER's jumps K decides later; until then no scenario drives ENDURO RACER.

Left to [Stage RM](#stage-rm--branch-tsukuba-and-the-walls) (K, 2026-10-22): BRANCH removed from the engine; TSUKUBA
made again; then the walls' feature removed, replaced by rows of boards.

### Distant views

- Decided (K, 2026-11-02): below the horizon K paints the distant view (COCONUT BEACH's sea, the cliff courses to
  come); the ground is not extended to the horizon. The picture's rows are the screen's rows, shifted up and down by
  the pitch alone, not projected by their angle. A course's introduction and the like may swing the camera's pitch
  down a long way.
- Decided (K, 2026-12-04): until then, below the horizon a sky picture is the farthest ground's color where it first
  shows ([The color below a sky's horizon](original-road-data.md#the-color-below-a-skys-horizon)).
- Decided (K, 2026-12-04, 2026-12-05): a sky the original draws column by column comes in as the heading turns, over
  the stretch its program's columns take where they are read (ENDURO RACER), else a screen's width of the layer
  ([Skies that come in as the road turns](original-road-data.md#skies-that-come-in-as-the-road-turns)).
- K decides: the picture's height (720 rows, 90 tiles, proposed) and how it is made (a distant-view editor, or by hand
  in a thread with small commands).

### Inspection and art

The course editor is the human inspection and adjustment view over the file/CLI workflow. Decide the default rounding
steps and joining tolerances of its cleaning operations while producing the first product courses, and which findings
become build rules once those defaults hold. The findings are worked out after every change, so their time is the
author's wait (one worker, the default amounts): TSUKUBA 39 s (digits 0.2 s, unneeded knots 13 s, near and referable 27
s, merge kinds 0.3 s). Show anchor displacement after geometry changes if producing courses needs it. It shows both a
Section's edges as its document writes them and as the format clips them (the course limits). Before master-course
production, document/compiler versions can advance without migration readers; replace development inputs with the
corresponding version.

`course render --section` serves only a course's start Section and the one after: the route window is refreshed at the
grid and does not go back, so a frame farther along a course of many Sections is not served.

Develop production sprites, BG and tunnel artwork. Inspect distant sprites, source-camera/variant
sampling, palettes and braking lamps on real devices. Preserve the authoring goals of dimensioned
markings, boundary treatments and seeded visual variation through the Strip model; ground
appearance and physical bindings stay independent. Saved generated artwork and recipes are inputs,
with descriptive provenance and reproducible builds; an embedded image-generation service is optional.

The workbench opens and saves a local checkout's `content/` folder directly where the browser allows it, once an author
works from a checkout; until then its changes leave as an archive.

### Calibration and time margins

Tune physical parameters, tire sound and driver difficulty, including vehicle-specific tire settings: a vehicle's
mechanics document may give its own tire and `wheelSlip` (Stage DT); introduce per-axle tire parameters only when
this tuning needs them. Add asymmetric
(rebound-only) suspension damping only if landings bounce.
Use continuous tool reference runs that complete reproducibly and use different vehicles' capabilities
comparably; review proposed checkpoint margins against the resulting driving experience. FREE PLAY and
TIME ATTACK have no time limit. Reference driving stays outside builds. Review the complete 32-vehicle
scene (sixteen competitors and sixteen traffic vehicles) with graphics and audio on named devices. Establish device capacity/performance budgets from the whole
application, including loading the longest Section (TURBO OUTRUN's DENVER, 687 plan elements).

Add surface materials to the one game-wide material catalog as product courses need them (courses reference material IDs; there are no per-course material documents), with physical and sound values tuned on those courses: gravel traps, gravel roads (the mixed-surface real courses), concrete (streets, run-offs, pits), packed snow and mud (off-road), and cobblestones; shallow water is `WATER` (Stage PG's PG-4) and snow lying thin on the road `SNOW` (PG-4b, RALLY STAGE's WINTER "snow"; packed snow stays a later material), their values to tune on those courses. Kerbs (`KERB`, the originals' since K's 2026-12-16 decision) and cobblestones rely on sound for their vibration unless a material roughness is added later.

Engine sound lagged and stayed late on some devices; on the owner's device it no longer does (2026-10-14), its cause
not identified. Review it on the named devices with `dev=1`'s audio timing line, which measures the AudioContext's
latency, clock and worklet overruns ([Browser](browser.md#performance-hud)).

Section lighting for vehicles: lighting is an attribute of environment intervals, so Sections may switch vehicle
palettes (for example a night section), adding a lighting axis beside color in the set's palettes, each recoloring
slots 1–14 of every picture, lit headlamps included, with the brake lamp's off and on colors per lighting. Each vehicle uses the lighting at its own chainage,
and switching is a cut.

### Pending product decisions

- Racing line objective: the lines minimise `Σ m κ² + λ Σ len`, `λ` chosen by the reference driver's planned lap time
  (Stage RL, K's decision 2026-10-14; [Racing lines](content-and-gameplay.md#racing-lines)). Two follow-ups remain:
  - The minimum-lap-time line itself, an optimal control problem over path and speed, which needs a limits model with
    continuous gradients beside the planned driver's.
  - The gap between plan and drive: on TSUKUBA the chosen `λ` plans lap 2 at 54.43 s (911 TURBO 3.3), 58.26 s (GOLF GTI
    16V) and 52.82 s (VFR750R), and the reference driver drives it in 54.45 s, 58.33 s and 53.10 s: within 0.03–0.28 s,
    the most on VFR750R.

- Choices made in Stage OT and kept after OUTRUN TEST went (each recorded in its PR):
  - Tests (OT-1, OT-2): the TSUKUBA scenarios' player is 911 TURBO 3.3 against GOLF GTI 16V rivals at pace 1; the
    scenarios are split in two files, neither over about 30 s.
  - The wet state (K, 2026-12-16: wetness is a state of a stretch, not a material; Stage WX answers whether a place is
    wet; `isWet`). Not yet implemented: what it changes to grip, sound and puffs. The earlier `WET_ASPHALT` (OT-4) is its
    starting point: grip × 0.7, the wet-road friction ratio from the typical peak adhesion of asphalt dry (0.8–0.9) and
    wet (0.5–0.7) (J. Y. Wong, _Theory of Ground Vehicles_, 4th ed., 2008, Table 1.1), the ratio of the ranges'
    midpoints (0.6 / 0.85 ≈ 0.71) rounded, rolling resistance unchanged; its sound the high band doubled (a water film
    adds spray and drainage noise above about 1 kHz, Sandberg and Ejsmont, _Tyre/Road Noise Reference Book_, 2002, taken
    as 6 dB) and the friction susceptibility × 0.7, the texture unchanged; its puffs spray every 3 m rolling. Until then
    a wet stretch drives as a dry one.

- The McLaren M23 ARCADE SPEC (Stage M23, K, 2026-11-16): its tires, with the other F1 cars'
  ([Stage TR](#stage-tr--the-brush-tire)); it is every car of ARCADE TRIBUTE - POLE POSITION II (K, 2026-11-16);
  its own engine sound (it borrows the Lotus's DFV).

- `npm run measure -- generate` runs out of memory in a 16 GB session: each of its workers compiles the whole content
  again (about 6 GB). Not changed in Stage M23.

- Vehicle sprite resolution: generated picture sets have 64 yaw images (5.625° apart; the provisional ones 48); the
  two-wheeler bank count (VFR750R's provisional set has 7) is still to decide before producing final bike art. The sprite set format
  declares both as data.

| Area             | Decision or future capability                                                                                                                                                                                                                                                                                                                                                            |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| References       | Exact editions/layout evidence, tolerances and remaster departures                                                                                                                                                                                                                                                                                                                       |
| Series values    | Rank limits, ahead distances, pace ratios, laps, grid spacing, colors and margins per class (Stage 16 playtests)                                                                                                                                                                                                                                                                         |
| Series values    | CLUBMAN's pace ratios (1.02 at the pole to 0.88), margin 1.35 and 5 laps on real devices; a rival reaches its 95% ceiling at about 1.02, so the pole has no room above it                                                                                                                                                                                                                |
| Rivals           | Whether one-make rivals' pace ratios are shuffled each run (today each slot keeps its own)                                                                                                                                                                                                                                                                                               |
| Series content   | ARCADE TRIBUTE: each series' vehicles, field, traffic and clock, decided when it is produced, in the order K decides                                                                                                                                                                                                                                                                     |
| Own series       | One series a way of playing (K, 2026-12-19; [Stage OS](#stage-os--the-games-own-series-named-by-their-way-of-playing)). Candidates K has not taken: CROSS COUNTRY (joined roads alone, against rivals; K, 2026-10-31) and RALLY STAGE, an original game and not a tribute                                                                                                                |
| Authoring        | Joining two product courses into one, for CROSS COUNTRY: a course across two originals (ENDURO RACER and SUPER HANG-ON's AFRICA, say) or TURBO OUTRUN's four sections                                                                                                                                                                                                                    |
| Vehicles         | Exact specifications of adopted vehicles (year, market, grade); BROUGHAM TUNED values                                                                                                                                                                                                                                                                                                    |
| Real courses     | Series or FREE PLAY placement of the selected real courses below, and which of them run bike classes, car classes or both; the third circuit, C02 or C07; M04 and M05 as the whole stage, its last part or an invented course                                                                                                                                                            |
| Rivals           | Whether rivals follow closer than traffic (in dense traffic they keep the 1.5 s following time and queue)                                                                                                                                                                                                                                                                                |
| Rivals           | Whether an ahead entry's lane is checked where it appears rather than against the course's fewest lanes (Stage 16)                                                                                                                                                                                                                                                                       |
| Drivers          | Whether steering lookahead and response change: a lane change at about 47 m/s overshoots by about 1.7 m (with the rival racing line)                                                                                                                                                                                                                                                     |
| Traffic          | Whether traffic speeds vary or density changes: one speed lets it fill both lanes of a two-lane road; lane drivers never pass                                                                                                                                                                                                                                                            |
| Interaction      | Whether a slight front-face overlap with a solid object deflects the vehicle instead of stopping it (real devices)                                                                                                                                                                                                                                                                       |
| Interaction      | How far a vehicle rebounds from a solid object (about 7 m/s back from 40 m/s today; real devices)                                                                                                                                                                                                                                                                                        |
| Interaction      | Whether a vehicle stopped against a wall or course limit recovers as one held by a fixed object does: a spun DRIFT SPEC car (S13's, since removed) came to rest nose-in against TSUKUBA's course limit, its rear wheels spinning on the grass, and no input moved it (no reverse gear; manual recovery is DEV's)                                                                         |
| Grade separation | Occurrence/neighborhood/height selection of surfaces, landmarks and contacts at nearby overpasses                                                                                                                                                                                                                                                                                        |
| Front end        | Stage FE "Decisions for K" ([below](#stage-fe-decisions-for-k))                                                                                                                                                                                                                                                                                                                          |
| HUD              | Whether the steering picture's ratio to the front wheel's angle is per vehicle (one per form today)                                                                                                                                                                                                                                                                                      |
| HUD              | Whether the top bridge picture follows each bike's own, and a steering wheel picture for formula cars                                                                                                                                                                                                                                                                                    |
| HUD              | Whether the upper rows (TIME, POS, LAP) take the lower row's look                                                                                                                                                                                                                                                                                                                        |
| HUD              | Whether HUD text has a backing (none today)                                                                                                                                                                                                                                                                                                                                              |
| Steering         | Whether the default steering rule keeps a 7 m lane change at 240 km/h from overshooting: the cone-row scenario approaching from 120 m knocks 7 of its 10 objects, so it approaches from 160 m (real devices)                                                                                                                                                                             |
| Steering         | Which one front tire use at full steering the product keeps (real devices); SETTINGS then drops the choice. Until then the three choices move a player's cornering speed by about ±2.6% against the AI                                                                                                                                                                                   |
| Steering         | Whether the steering lever takes other lengths (such as the wheelbase, a rear-wheel reference) or is fixed at one design value                                                                                                                                                                                                                                                           |
| Steering         | Future, not built now: if a DRIFT series is made, series-level rules for scoring, steering and camera open then, by which the series guarantees its experience; until then SETTINGS alone owns them. A drifting AI is designed with the series' scoring as one stage: a driver whose target sideslip angle and throttle follow from steady-drift equilibrium, steering by the FRONT rule |
| Camera           | The horizon row (DEV 60–120 rows; 120 today)                                                                                                                                                                                                                                                                                                                                             |
| Bank             | How the displayed vehicle bank follows lean (real-device evaluation)                                                                                                                                                                                                                                                                                                                     |
| Art              | Production assets, new physical materials and tunnel/background content                                                                                                                                                                                                                                                                                                                  |
| Vehicle art      | Whether cones and barricades are also generated from solids                                                                                                                                                                                                                                                                                                                              |
| Vehicle art      | Pictures of a stopped vehicle's wheels (generated pictures always show them turning)                                                                                                                                                                                                                                                                                                     |
| Vehicle art      | Whether mirroring halves the direction pictures a set stores                                                                                                                                                                                                                                                                                                                             |
| Vehicle art      | VFR750R's four colors on real devices: the real tricolour and three provisional fictional schemes                                                                                                                                                                                                                                                                                        |
| Weather          | Whether a wet road (`isWet`, a stretch of rain) changes the grip, the tire sound and the puffs: the surface materials' review ([Stage WX](#stage-wx--weather-a-state-of-a-stretch-of-the-course))                                                                                                                                                                                        |
| Audio            | Whether a decoded track (about 63 MB for three minutes of stereo at 44.1 kHz) fits the devices' memory budget                                                                                                                                                                                                                                                                            |
| Audio            | Whether the music, passing the master compressor with the engines, pumps with them (real devices)                                                                                                                                                                                                                                                                                        |
| Audio            | The mix after the engines' chain (effects, music, the final bound): an engine's sound now reaches 2 (K decides separately, 2026-11-21)                                                                                                                                                                                                                                                   |
| Audio            | The afterfire's provisional condition and rate (K, 2026-11-21)                                                                                                                                                                                                                                                                                                                           |
| Audio            | The engine kernel's cost on devices: MID is about three times main's before Stage ES (K's estimate); no WASM or other optimisation yet                                                                                                                                                                                                                                                   |
| Audio            | Whether impacts need finer recordings than one per counterpart (by kind of wall, by object or by strength)                                                                                                                                                                                                                                                                               |
| Audio            | Whether other vehicles' contacts sound, and how many other vehicles have voices (after measuring the 32-vehicle scene on devices)                                                                                                                                                                                                                                                        |

### Stage FE decisions for K

Choices made where Stage FE left them open, each recorded in its PR:

- Pictures: the area filter weights color by alpha; median cut runs on RGB555 channels; the course image recipe keeps
  its version (skies unchanged, no re-measure).
- Effects: `new-record` sounds as RESULT appears (after the 1.3 s outcome effect at the default delay; DEV delays of 0
  and 1 s overlap them).
- Menus: PAUSE, RESULT and LOAD FAILED are carousels; a single item draws no arrows; no screen advances during a
  black transition (READY's countdown starts fully bright).
- Color display names (24 characters at most, the card drawing a name too long for its COLOR line's normal font in
  the small print): 911 TURBO 3.3 SILVER METALLIC, BLACK, GUARDS RED, GRAND PRIX WHITE (Porsche's names, Stage P930);
  TESTAROSSA ROSSO CORSA, GIALLO, BIANCO, NERO,
  ARGENTO METALLIZZATO, BLU SERA METALLIZZATO, AZZURRO METALLIZZATO, VERDE SCURO METALLIZZATO; GOLF GTI 16V TORNADO RED, ALPINE
  WHITE, BLACK, SILVER; FXRT SPORT
  GLIDE VIVID BLACK; every other color its plain name. To confirm or replace.
- PRE-RACE: the start bar stands at the entry Section's origin; a BRANCH map takes each fork's first exit; FREE PLAY has
  no BEST line; RETRY passes the card too; the course format change changed every course identity, so records saved
  in browsers no longer count (reference times were re-measured, unchanged).
- Attract demo (FE-8b; filmed since 2026-11-12, [browser](browser.md#card-rows)): the classes of one course share one
  compiled course; the demo holds only the shown and the next class's runs. To confirm on a device: the shots'
  distances, heights and speeds, the 15 s turns, the ticker's speed and row, and a turn's 300 s.
- FE-10 (decided in Stage OT): a wallpaper change asked for while a black transition runs still finishes through black;
  only a steady screen cuts.

### Selected real courses

K's decisions (2026-11-08 and 2026-11-09): the real courses are fewer, and beside the circuits come mixed-surface
courses, where tarmac, gravel and jumps follow one another as an ENDURO RACER sequel or a rally might have them. A real
course is made where that is easier than inventing one, and an invented course may take its place; for now the real
ones below are to be made. A circuit keeps its 1989 layout; a mixed-surface course may take its current one, remastered
into the late-1980s world ([Era](product.md#era)). Series courses are listed in the
[product specification](product.md#5-series).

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
not driven, as BRANCH was removed ([Stage RM](#stage-rm--branch-tsukuba-and-the-walls)); its lap is the main route. The
jumps wait, as ENDURO RACER's do, for how vehicles land ([Courses of the originals](#courses-of-the-originals)), and the
gravel for a material of its own. Which of these courses run bike classes, car classes or both is decided with their
series.

#### Reference data

A real course's plan is traced over its own drawing where it has one, as TSUKUBA's, or else over an open orthophoto or
the shading of an open elevation model, laid under the course editor; its heights come from an open elevation model,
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
