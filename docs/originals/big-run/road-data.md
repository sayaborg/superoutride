# BIG RUN road data

How BIG RUN's ROMs are read (its ROM set, hardware, tables and conversion). The rules every original is raised by and
the parts the originals share are [Original road data](../README.md)'s; the programs' map and what is open are
its [research notes](research.md)'s.

BIG RUN's courses are raised from MAME's `bigrun` (Big Run (11th Rallye version, Europe?), JALECO, 1989), its parent
set (K, 2026-11-05). Its hardware and ROM list were read from MAME's drivers `src/mame/jaleco/cischeat.cpp`,
`jaleco_road.cpp`, `jaleco_zoomspr.cpp` and `ms1_tmap.cpp` at MAME commit `179cfab56339b66c056e42d128dfe4e132cf2616`.
Its six courses are raised with their objects.

## Its ROM set

K's `bigrun.zip` matches MAME's `bigrun` by CRC-32 but for the ten PROMs MAME's list has held since its 0.233, which its
driver reads and draws nothing by, and which no road needs. The main 68000's program is two pairs of ROMs, its even and
odd bytes from 0 and from 0x100000; each road 68000's is a pair from 0; each tile plane's two ROMs follow one another;
the two road layers read the same two road ROMs, 2,048 lines of 1,024 pixels (`big-run-rom`). The sound 68000's program,
which MAME decrypts, is not read, as no road needs it ([No decryption](../README.md#rules-of-the-originals));
the main's and the road CPUs' programs are plain.

## BIG RUN's hardware

- **Its screen.** 256 × 224 pixels shown of 256 × 256 (MAME's description), at 4:3 its pixel 7/6 as wide as high.
- **Its tile planes.** Three Mega System 1 tile generators: plane 0 (the back) and plane 1 (the front) draw the sky's
  pictures, plane 2 the text. A plane is of 16 × 16 tiles, each four tiles of 8 × 8 of its tile ROM at 4 bits a pixel,
  the left pixel of a byte its high nibble; a tile word holds its tile in bits 0–11 and its palette entry in 12–15, a
  tile past its ROM the one its address lines reach (the tile modulo the ROM's tiles); pen 15 is not drawn
  (`jaleco/ms1-tiles`). The board draws the road's far rows (their priority 4 to 7), then plane 0, plane
  1, the road's near rows and plane 2.
- **Its colors.** A palette word is RRRRGGGGBBBBRGBx, each channel's four high bits and then its low bit
  (`jaleco/palette`).
- **Its road layers.** Two, one a road CPU, each line of the screen one line of the road ROMs' pictures, scrolled and
  colored: so its road surface is drawn a line at a time and BIG RUN is inside the tool's boundary
  ([Rules](../raising-an-original.md#0-rules)). Above its road a road layer draws the sky's rows.

## Its skies

BIG RUN's sky is its two tile planes over its road layer's sky rows ([research notes](research.md#the-sky)), each
plane showing a scene of pictures that changes along the road: the JALECO board's skies (`jaleco/ms1-skies`), read where
BIG RUN's programs hold them (`big-run-backgrounds`).

- **The ramp.** Above the horizon each line of a road layer is one of the road ROM's lines 0 to 3, each four bands of 256
  pixels of one pen each (pens 4 × line to 4 × line + 3), scrolled to one band and colored by one entry of its road
  layer's palette: one color a row. The second road CPU takes each row up from the horizon from its table of them (R2
  0xEB8, a line, a scroll and an entry a row, 224 rows): one row, then a pen two rows each, entry 25 to 30. The colors
  are the sky's entries as the stage loads them ([its road across](#its-road-across)). The color below the horizon is
  its first row's.
- **The scenes.** Each plane's scenes, stage by stage, are its table's records (plane 0's from M 0x9274, 40 bytes a
  record; plane 1's from M 0x8E20, 38 bytes): a record's start along the road, its picture's tile columns (a ring from
  +4 to +16, +A bytes a column, +C + 1 tile words each), the plane's tile row they go to (+E), its row offset (+8) and its
  palette (+20, +24 entries, loaded to the plane's first entry). A plane shows no scene before its first record's start:
  STARTING RUN's plane 0 is cleared to a blank tile at its start (M 0x92B8), its pictures coming at 56,000 and 116,000.
- **Their pictures.** Plane 0's pictures are 64 columns (1,024 pixels), plane 1's 96 (1,536). The program writes a scene's
  first 18 columns as it loads it and the column moving in each time its plane turns 16 pixels (M 0x8F62, 0x917E,
  0x91DE), so a picture is its columns in turn, round.
- **Their turns.** The program scrolls each plane by the arcs of the road the car is on (M 0x7358, a record a road's
  arc: its +6 the front's pixels and its +8 the back's), 12 pixels a degree for the front and 8 for the back: the
  original's own rates, which a sky does not take. As every original's, each sky turns with the car's heading, each band
  a whole number of its pictures a turn ([Sky baking](../README.md#sky-baking)): plane 0's 1,024 pixels twice
  (`bandTurn` 2,048, scale 0.734), plane 1's 1,536 once (1,536, 0.979). Plane 0 faces the sky where it shows a picture,
  else plane 1. Each plane is loaded with its scroll 8 (M 0x8EDE, 0x930C), its pixel 136 at the screen's middle column
  (`SKY_MIDDLE`), each band's middle, facing the heading where its facing band's picture is shown (`pictureShown`,
  `boardSkyOrigin`), as CISCO HEAT's.
- **Their rows.** A plane's row offset is its scene's +8 plus the road's rows above its last line, which the road CPU
  gives (`$f6022`, M 0x8E88), so that a picture's bottom row lies its scene's offset below the horizon less the screen's
  240 rows, whatever the road's rows: 32 to 138 rows below it. Along a scene the program moves a plane up and down by its
  record's table of steps (+1A), following its road's horizon over hills; as CISCO HEAT's, each scene is laid at the
  row offset it is loaded at and its steps are not taken ([its skies](../cisco-heat/road-data.md#its-skies), K,
  2026-12-17; `boardSkies`, `jaleco/ms1-skies`), BIG RUN keeping only its tables' addresses. Its skies 25.

## Its course tables

Each stage's two roads are held by the road CPUs, road N by the Nth road CPU, which draws it (the board's tables,
`jaleco/road-tables`, where `big-run-road` says BIG RUN's lie): road 1 from the table the first road CPU reads at R1
0xA1E, road 2 from the second's at R2 0xA0E, 16 bytes a stage of four pointers; each CPU holds a copy of the other's to
place it ([research notes](research.md#its-roads)). The car is on road 2 where the main program's `$f047e` is 0,
on road 1 where it is 1.

### The road its car is on

The course takes the road the main program puts its car on, its car at its road's centre (K, 2026-12-12), as CISCO
HEAT's does (`bigRunCarRoads`):

- **At the start** the car is on its grid slot's road (M 0xF42 to 0xF96: the slot's +2, 0 road 2), the course's own car
  the grid's first slot: road 2 in every stage. In a race the main program takes the slot by `$f016c` (M 0xF6C), so a
  car started from another slot of SPECIAL STAGE 1's grid starts on road 1.
- **Each tick** the main program moves its lists of the roads' records on to those 0xC5 positions ahead of the car
  (M 0x3786 to 0x3846) and its road's rule runs (M 0x4B2E to 0x4C14): a record of road 1's profile copy (`$f0154`)
  whose +8 bit 1 is set puts it on road 1; else one of road 2's (`$f0158`) on road 2; else, where the record of its own
  road's plan next ahead (`$f0134` road 1's, `$f0138` road 2's, 12 bytes a record) has +0xA bit 15 set (`$f0152`), the
  road whose centre at the car's row is nearer the screen's middle (`$883be`, `$8c3be`, less 0x180), road 2 where they
  are as near; else it keeps its road. Changing road it moves the car's lateral by the two centres' difference.
- **So** a car at its road's centre changes road only by a hold, or onto road 2 where the two roads lie at one place
  where a record lets it; no stage has such a place. STARTING RUN, SPECIAL STAGE 1, 3 and 4 and VICTORY RUN are on road
  2 throughout; SPECIAL STAGE 2 on road 2 to 211,689 and on road 1 from there to its end, its hold's end leaving it
  there. The course's report lists them (`held`).

- **A plan record** (26 bytes, a table of starts beside it): its flag (+0), whose top bit turns its arc right on the
  screen; its radius (+2, 0 a straight); its position where it starts, +0xA along heading 0 and +6 a quarter turn to
  the right; its heading (+0xE, 16,384 a turn, turning right); its road's picture (+0x16, +0x18).
- **A profile record** (24 bytes, its own table of starts): its flag (+0), whose top bit makes its grade rise along
  it; its vertical radius (+2, 0 a straight); its height where it starts (+6); its grade's angle (+0xE, 16,384 a turn,
  up positive).
- **The ends.** A table of starts ends at 0xFFFFFFFF or at a start no later than the one before; a course reads its
  records up to its end.
- **A stage's goal, checkpoint and grid.** The main program holds each stage's goal (M 0x10A2: 215,000 positions in
  STARTING RUN and VICTORY RUN, 370,000 in the SPECIAL STAGES), its checkpoint (M 0x10B8: 185,000, 182,500 in SPECIAL
  STAGE 4; none in STARTING RUN and VICTORY RUN, at 999,999) and its grid (M 0xF54: eight slots of a lateral, a road and
  a position).
- **A road position, as its speed reads it,** is 13.23 mm: a speed unit shows 0xB6DB / 65,536 km/h (M 0x15DEA) and gains the road half a
  position a tick straight ahead (M 0x3248), at BIG RUN's tick of 1/30 s (K, 2026-11-08): its main loop waits for
  interrupt 4, which the board gives every second frame (MAME's description, taken as an assumption), and its waiting
  clock and last seconds' warning count 30 ticks a second, while its race clock counts a shown second in 24 to 28 ticks
  at Normal, the factory setting. Its world takes a position as a unit across, 34.3 mm ([one scale along and
  across](../README.md#length-and-time); K, 2026-12-17), 2.592 times its speed's reading.

## Its plan

Each road's table is laid by [the plan from a table's arcs](../README.md#plan-from-a-tables-arcs) (the board's,
`jaleco/road-plan`), its records taken record by record within 0.03° and 14 positions (K, 2026-11-09 and 2026-11-11):
road 2 as P, and road 1 [from its own table](../README.md#plan-from-a-tables-arcs) beside it. Its headings
turning right, a record's heading is its negative in the shared rule's plane, and its +6 its negative there. Every
stage's records keep within 0.026° and 6.3 positions to its goal; laid on from the first record, its plan departs from
the table's points by up to 0.041° and 72.7 positions (SPECIAL STAGE 4), and road 1 misses P by up to 4.4 positions
where they meet again (SPECIAL STAGE 2's goal). In VICTORY RUN road 1 parts from P at 162,831 and never meets it again:
P turns 90° right from 186,655 and road 1 goes straight on. BIG RUN's tables hold no jump.

## Its heights

A road's 3D road becomes a profile along its positions (`bigRunProfile`): each record's grade is its
height's rise a position, the sine of its grade's angle, as the table's heights rise; a vertical arc's grade changes
evenly to the next record's, a straight's at once where it ends. Laid on from the first record, it departs from the
table's heights by up to 25.8 positions where a record starts. Its factor f is its lens ratio, as every 3D road's
([Profile from the original's screen](../README.md#profile-from-the-originals-screen); K, 2026-12-16): its
focal length, the first entry of its road CPU's table at 0x1ADC whose word at 0x1B9A is at most 0x2000, z·s ÷ (0x4000 −
s), 599.4 rows, over its screen's 224 rows, 2.676. Its road then takes the [vertical curves'
rule](../README.md#vertical-curves) of a steep or off-road course, which holds its grades past 60 % at the
limit.

## Its road across

A row of a road layer draws one line of the road ROMs, picked by the plan record its road CPU is in and colored by an
entry of its layer's palette (`big-run-road-picture`, its lines the board's, `jaleco/road-lines`; [research
notes](research.md#its-road-across)).

- **A record's picture.** Its kind (+0x16) picks a picture of 184 lines, the farthest first, from its road CPU's table
  of line kinds (a word a kind's even byte offset, R1 0x193E, R2 0x1964); a row takes the line its depth gives, and the
  nearest row the picture's last, 187 on from the table's word. Kind 4 is one line all the way, by its variant
  (+0x18): 2 the line of pen 0, 6 the clear line, any other the town's line of pen 5 or the desert's of pen 7.
- **A line across.** At the nearest row a pixel is a unit: the line's centre lies at its pixel edge 512 and each pen's
  run across it reaches as many units from it. The run at the centre is the road's surface, as is every run of its pen;
  the runs between the outermost of them are lines on it; from them out to the runs that reach the line's ends, edges;
  those two runs the ground beside the road, or clear (pen 15), where the other layer or the planes show.
- **The town's paving** (lines 4 to 187): its nearest line's surface 318 units across, two lane lines 7 units wide whose
  middles lie 52.5 units either side of its centre, edges of 28 units and ground beyond. Its town is STARTING RUN's rows
  before 86,386 positions (R1 0x95E, R2 0x94E).
- **Its colors.** A row's entry is its kind's and variant's by its stripe, the stripe its position's of a period of 510
  positions (R1 0xD2C, R2 0xD00: eight stripes, 165, 45, 30 and 15 positions twice): a town's row its variant's four
  entries on (4 × variant + stripe); a desert's 31 on by its variant, and the next where its stripe's bit 2 is set; a
  river's (kind 2) its line's other half, in entry 40 where its variant is 0 and in 32 else.
- **Its palettes.** Each road layer's palette is the road layers' (M 0x176A, to both) as its stage loads it: its entries
  1 to 24 STARTING RUN's town's, 12 pens each, the first layer's, road 1's (its colors from 0x9E000, MAME's
  description), from M 0xB924, and the second's, road 2's (from 0x9D800), from M 0xB8FA; its entries 31 to 36, 14 pens
  each in both, its stage's first colour record's set's first six rows (M 0xB8DE); and the sky's entries 25 to 30 its
  stage's first set of 16 (M 0xB97E), which fade to its last as a position passes its stage's (M 0xBC66 to 0xBCD6):
  STARTING RUN's from dawn to day after 20,000 and SPECIAL STAGE 2's to dusk after 360,000.
- **Its colour changes.** Along its stage, a tick at a time, the main program lays rows of colors over both layers
  (`roadColourSteps`; [research notes](research.md#its-road-across)): each of its stage's colour records (M
  0xBA08), from the position it gives, its set's nine sets of entries 31 to 36 in turn, two rows a tick (the first
  record from its second set); in STARTING RUN from 15,000 the town's eight more sets of entries 1 to 24, two rows a tick,
  as its sky turns to day; and in STARTING RUN from 128,000, and again from 155,000, four rows of 8 pens over road 1's
  entry 31, one each eighth tick. So STARTING RUN's desert turns to its bridge's planks and water by 169,000 and SPECIAL
  STAGE 4's savanna is green from its start. The sprites' colors some stages turn by the clock are not the road's.

## Its camera

Its eye lies 600 units behind the plane a unit is a pixel at (R1's depths at 0x1ADC and scales at 0x1B9A: a row at depth
z has scale s, z + 600 = 600 × 16,384 ÷ s), so its focal length is 600 pixels, 2.68 of its 224 rows. Its level road's
nearest row lies 96.95 rows below the horizon (its scale 16,384, a unit a pixel), so its eye is 96.95 units over the road:
1.28 m at the plan's scale up (K, 2026-11-09). This game's camera is its own (`CAMERA_DEFINITION`).

## Its conversion

Its six courses (`big-run-course`, each laid as the board's, `jaleco/board-course`) are its stages,
`big-run-starting-run`, `big-run-special-stage-1` to `-4` and `big-run-victory-run` (K, 2026-11-09):

- **Its road.** From its start, laid on back for its grid and the camera, to its goal and on past it as far as the
  original draws its objects ahead of the car, 9,400 positions (M 0x9ED6, `drawnAhead`), so that what it shows past the
  goal from before it stands (K, 2026-12-18), each road's last record laid on to its end: road 2's plan as P ([its
  plan](#its-plan)), its heights road 2's 3D road times f, 2.676, and road 1's where the main program puts the car on road 1 (SPECIAL STAGE 2 from 211,689; [the
  road its car is on](#the-road-its-car-is-on)), within a steep or off-road course's least radii and grade limit
  ([Vertical curves](../README.md#vertical-curves)), the rule taking the course whole before it is cut into
  Sections.
- **Its lanes** are the town paving's ([its road across](#its-road-across)) over its two roads, each at its own centre
  ([two roads](../README.md#two-roads)), road 1 at its lateral from P wherever it meets P again. Where it never
  does (VICTORY RUN's from 162,831), the course's lanes are road 2's alone. Each Section's Link leaves by the course's
  road's lane, b on the left road and e on the right where the roads part, as CISCO HEAT's
  ([its lanes](../cisco-heat/road-data.md#its-conversion), CHF-9).
- **Its pictures.** Each road's picture across, its nearest line's runs, is laid at its centre, cut where either road's
  picture or its colors change: road 2's clear runs first, road 1's picture over them, then road 2's own, as MAME draws the second
  road layer over the first at one priority. Each run's colors are its stripes' over 510 positions, the most common laid
  over the whole and the others repeated, in its layer's palette as its colour changes leave it there, a step each round
  of the entries a change lays, where the car stands the tick after at `FADE_KMH`, 200 km/h (as its sky's fade); a
  part's ends are the next
  part's own, and what is left after a repeat lies on at its period as written, so that no two parts overlap. A picture's most common inner run
  across, its stripes and its ground, is laid beneath each stretch of its inner runs, and each other inner run over it
  only where it differs: its ground where that differs, and its stripes' parts that differ, or its own colors where those
  are no more, so that two pictures keep within the format's 64 active strips; they show as before. One road is driven
  and one height laid (K, 2026-12-11), by CISCO HEAT's rule and code (K, 2026-12-12). Where the two roads lie more than
  `PARTED`, 0.25 m (half `FACE_STEP`, where a picture between them rounds to more than nothing), apart in height,
  sampled every 8 positions (`PARTED_STEP`), the road the course does not take is not drawn: in its place its ground's
  color, its outer runs' on each side of its centre, lies beneath the course's road's picture with no material, and
  where its outer run is clear the far view shows. STARTING RUN parts from 139,232 to 156,264 and 190,216 to 193,512,
  SPECIAL STAGE 1 from 158,712 to 182,656, 195,496 to 238,952 and 260,600 to 280,464, SPECIAL STAGE 2 from 213,976 to
  228,616 and SPECIAL STAGE 4 from 341,928 to 348,440; its course's report lists each (`parted`). Where every road
  drawn has its outer run on a side clear (VICTORY RUN from 189,331 to 215,001 on its left), nothing is laid there and
  its far view shows below the horizon; its report lists them (`openEdges`). Elsewhere road 1
  is drawn at the course's height wherever the two share their plan (K, 2026-11-13): where road 2's side is clear, road
  1's picture shows beside it, a river's water at the road's own height. VICTORY RUN's road 1 is drawn as the road not
  taken as far as it heads within 60° of P, with no material.
- **Its materials.** The town's road `ASPHALT` with its edge bands ([Kerbs](../README.md#kerbs)), the desert's `PACKED_DIRT`; a river's (kind 2) and a one-line picture's, and
  the ground beside the road, by their colors ([The ground beside the road](../README.md#the-ground-beside-the-road)), a paved one-line picture, all road, `ASPHALT`, water only in a river, a ground the rule makes
  `WATER` elsewhere stopping the conversion for K; under a clear run and between the roads `SAND`, and the lanes keep
  the held road's surface's where a picture gives them none.
- **Its limits** lie 512 units, a line's half, beyond the outermost road's centre on each side.
- **Its objects** of kind 0 stand where their records put them, each a board of its descriptor's sprite in its stage's
  sprites' palette ([its objects](#its-objects)): its lateral its picture's left edge from its road's centre in units
  across; its height its picture's top edge over that road, its board's base its drawn height below it ([its
  objects](#its-objects), Their places), in units up, a unit up a screen pixel's height over its width of a unit across
  (6/7), as its pictures are drawn, at its own road's height: the course's, and the other road's height over or under
  the course's, f times its table's, where the course does not take it (K, 2026-12-11); past the road not taken's end
  none does. One across from the other road (flags' bit 14 on road 1) takes its lateral from road 2's centre; one of the
  program's own height rule (bit 15) stands as any other, its height all shrunk with the road's. Its flags' bit 9 sets
  its sprite's color word's bit 12 (M 0xB52A): its pen 0 is then a shadow and is not drawn, else it is its palette
  entry's color 0 (black in most), as in CISCO HEAT; a picture drawn both ways is two boards, the one of color named
  `-unshaded` (STARTING RUN's 0x13A4). The flags are the record's +C, loaded once (M 0xAB12, M 0xAB3E) and not changed
  after by its kind or its priority; neither bit 9 nor bit 10 is a hit.
- **Which objects stand** is how the program draws each (`objectDrawing`, [its objects](#its-objects)), CISCO HEAT's
  rule: what the program draws where its record puts it stands there. Placed: a record of +6 0 or
  without its flags' bit 11; a piece seen near (bit 6, +6 the zoom it is drawn nearer than); a picture its kind's
  routine picks by the clock (+6 0x24 to 0x3B), those it picks in turn (`bigRunTurn`, the placement's `cycle`); one that breaks where the car meets
  it (+6 0x4C to 0x77 but 0x5C and 0x60), as it stands until then; and +6 0x78 or more. One with bit 15 takes its
  lateral as the program draws it where the car meets it: +6, the part not shrunk by its distance, is a pixel a unit
  there, so the whole lateral (+8) is shrunk with the road's, as its height is. Not placed: the picture seen far in
  place of the pieces near at its place (bit 11, +6 below 0x24), a screen effect (`effect`), each paired with pieces
  placed. The kinds the program moves as the car nears (+6 0x3C to 0x4B, its dust; 0x5C, its ostriches; 0x60) are
  movable bodies as wide as their pictures that a vehicle starts (`bigRunStarts`,
  [Points](../../specifications/puffs.md#points)): from their distances 0x1F40, 0x2328 and 0x1B58 (M 0xAFF2, 0xAD6E,
  0xAE02), placed at their routines' starts across (their tables, indexed by their laterals, M 0xAFE6, 0xAD5A, 0xADF0,
  added to their laterals), level, across at their routines' speeds: their laterals' bits 0 to 4 plus 0x40, 0x18 or 0x10
  units a tick, less across (right to left), over the ground (a sum in memory for each lateral, no car speed in it), a
  tick 1/30 s (`TICK_SECONDS`; their routine is called once an object a pass of the objects, M 0x9EF2, whose call from
  the main loop is not traced). The ostriches run by the clock's four pictures; their hop is not taken; the dust, which the program
  sends back to cross again once 0x600 units across (M 0xB00A), crosses once.
- **What it shows in turn** (`bigRunTurn`), by the clock `$f6012`, one a main loop (M 0x9EB2), 1/30 s: the crowds 0x30
  and 0x34 two pictures, 8 ticks each (M 0xB050, 0xB02A), the second drawn 2 or 4 units left, a board of its own
  (`-left2`, `-left4`), its few units up not taken, as its feet stay on the ground; the man waving 0x38 three, there and
  back, 4 ticks each (M 0xACB8); the fire 0x2C four, 4 ticks each (M 0xAC8A); the ostriches 0x5C four, 2 ticks each (M
  0xADAA), of the run's pictures (M 0xADB6) from where they stand.
- **What the car meets** is its descriptor's, from the original's two tables (K, 2026-12-12;
  [research](research.md#what-the-car-meets)): its states (`$f0416`, M 0x420A to 0x42BE) and its box (M 0x4776 to
  0x493C). An object is fixed, with a body, where one of its six states stops the car (its routine clears its speed or
  hands it to one that does: states 1 to 6, 10, 11, 29, 32, 34 and 36). One whose states slow the car to a stop but none
  stops it (closing its throttle, its target speed 0: 9, 12, 19 to 21, 30, 31 and 33; its rocks, stone arches and
  cliffs) breaks where the car meets it, as what its program breaks does (K, 2026-12-19): a movable body on its lateral,
  as wide as its box across. The original breaks none of them: its car only slows to a stop, the picture whole; a solid
  body would close SPECIAL STAGE 2's road where its rocks 0x1E3C stand across it with gaps narrower than the car. One
  whose states only shake the car at its speed (7, 8, 13 to 18, 22, 23, 28 and 35) the original's car drives through: it
  is passable and has no body (K, 2026-11-13: an object is passable or fixed), as is one whose states are all 0 and a
  picture between the roads that only slows it. One that breaks where the car meets it (+6 0x4C to 0x77 but 0x5C and
  0x60) is a movable body on its lateral, as wide as its box across (its picture's where its box is 0 wide), whatever
  its states. What breaks flies as the pieces of its own picture, as everything broken on every course does ([Roadside
  objects](../../specifications/courses.md#roadside-objects), Stage MO-5, K 2026-12-19), not as the six
  pieces its program throws (M 0xAE3A to 0xAEE6), which are not read. A fixed object's body is its box across, picture
  pixels times its picture's scale across (the pixel its board's, `unitMetres` times its descriptor's zoom across ÷
  128): from its picture's left edge (its right edge's, mirrored) by the box's first word, its width the box's second.
  None has a body where its box is 0 wide, where its box down does not reach the car's point (its picture's top row 12
  screen pixels down, a screen pixel 2 units at the car's distance; met below the box's bottom and less than 0x24 screen
  pixels above its top, at the object's height), or where the program does not meet it on the road the course takes:
  descriptor 0xFA8, while the car is on road 2 (its priority 0x300 there, which no object always has, takes no body
  away). Its depth (0xA0 positions ahead of the car, every object's) is not part of its body. A picture between the
  roads (below) is met as its box across says. Fixed bodies: STARTING RUN 320, SPECIAL STAGE 1 372, SPECIAL STAGE 2 230,
  SPECIAL STAGE 3 229, SPECIAL STAGE 4 789, VICTORY RUN 441; what slows the car and breaks (`objects.slowing`): 309,
  511, 624, 1,118, 291 and 129; the conversion's report counts the others by why (`objects.unmet`).
- **Its pictures between the roads** (flags' bit 14 on road 2: STARTING RUN's 45, SPECIAL STAGE 1's 250 and SPECIAL
  STAGE 2's 80) stand where their records put them, each a board of its descriptor's sprite at its own scale across,
  stretched down to the two roads' height difference there (f times their tables'), without mixing colors, as chosen
  lines shrink a picture (K, 2026-12-11). The original draws one from road 2's row down to road 1's, its zoom down half
  their rows' difference ([its objects](#its-objects)); the course lays one from the height of the road it takes to the
  other's: hanging from it, its top there, where the other lies lower, and standing on it, its bottom there, where the
  other lies higher. Its height is rounded to `FACE_STEP`, 0.5 m, one board a descriptor, height and mirroring, named
  `bigrun-<descriptor>-face-<centimetres>cm`, and held at `FACE_MOST`, 4 times its picture's height at its own scale;
  none stands where it rounds to nothing. Its pen 0 follows its flags' bit 9 as any object's: STARTING RUN's and
  SPECIAL STAGE 1's are drawn with their shadow, SPECIAL STAGE 2's with color 0. Its +A is not taken; its body is as
  any object's, its box down reaching the car on either road.
- **Its scale across** is a public road's ([Length and time](../README.md#length-and-time); K,
  2026-12-16), one for its six stages, its road's and its things' alike: its town's picture, the same in its desert but
  for its colors, has its road's middle within its middle lane, between its lane lines' middles (105 units, its
  picture's), which is `LANE_METRES`, 3.6 m, a unit across 34.3 mm; its outer lanes, ending at its edge bands, are not
  measured; its road, 318 units, is 10.9 m. Up is the plan's own scale, its screen drawing a unit up as a unit across.
- **Its vehicles** standing beside its road (`VEHICLES`, by their pictures: a wrecked car and a wrecked truck, 0x1164
  and 0x1170, and its service trucks, 0x1308 to 0x132C) keep their size at its own car's scale, only their places
  across, their pictures' middles, laid at its scale across, as CISCO HEAT's: its own car's straight picture is as
  wide as a real car of its kind in 1989, the Peugeot 405 T16 Grand Raid's 1,760 mm ([Ultimatecarpage, its
  specifications](https://www.ultimatecarpage.com/spec/4960/Peugeot-405-T16-Grand-Raid.html), Dimensions): its frame
  0, 64 colored columns, drawn at the zoom its distance gives (M 0x12200, the table at 0x13B000: 102,000 ÷ (d + 600))
  over the road's pixels a unit there, 600 ÷ (d + 600), is 85.0 units at every distance, so a unit at its scale is
  1.76 m ÷ 85.0, 20.7 mm.
- **Its skies** are its planes' scenes in force with the sky's entries' first set, and their last from where its stage's
  sky changes, laid where a scene starts and over 1.6 s at 200 km/h where the sky changes; a sky's yaw is its back
  plane facing its middle column where its scene loads, turning 8 pixels a degree. Below the horizon its planes go on
  as their scenes lay them, each column where no band reaches its row above's color, as its road's clear pens show them
  (K, 2026-12-11; [the color below a sky's horizon](../README.md#the-color-below-a-skys-horizon)).

## Its objects

Its objects stand along its roads as each stage's table holds them (`big-run-objects`), drawn by the JALECO board's
zoomed sprites (`jaleco/zoom-sprites`), each picture a board of its sprite (`jaleco/zoom-boards`; [research
notes](research.md#its-objects)).

- **A record** (16 bytes, in the order of their positions, M 0x9874's table a stage): its position (+0), its picture's
  descriptor (+4, bytes into the descriptors' table at M 0xB07A), its +6 (by its flags a zoom, a kind or a part of its
  lateral: `objectDrawing`), its lateral from its road's centre (+8), its height over the road (+A) and
  its flags (+C), whose bit 7 puts it on road 1 and else on road 2, and whose bits 0 to 5 are its palette entry.
- **A descriptor** (12 bytes): its scales down and across (the high bytes of +0 and +2, 128 its own size), its sprite's
  tiles across and down (+4) from its first tile (+6), and its attribute (+0xA).
- **A sprite's tiles** are 16 × 16 pixels at 4 bits, a tile's left 8 columns, 4 bytes a row, before its right 8 (MAME's
  description untangles them so), the left pixel of a byte its high nibble; pen 15 is not drawn and pen 0 is a shadow
  where the attribute's bit 12 asks for one. A zoom of 128 draws a tile at its size.
- **Their size.** An object's zoom at distance d (M 0xAB28, the table at 0x11DE00) is 153,000 ÷ (d + 600), times its
  descriptor's scales over 128 (M 0xB254 to 0xB280: +0's down, +2's across), so a sprite's pixel at scale 128 spans
  1.992 units at every distance (255 ÷ 128 at 0, where the table's whole numbers round least), the road's pixels a unit
  there 600 ÷ (d + 600); its lateral (+8) and height (+A) are scaled as the road's units (M 0xB0F2 to 0xB1A4, the table
  at 0x122E00).
- **Their zoom by their flags** (M 0xAB9A to 0xAC2E, `objectZooms`). Before the descriptor's scales, a record's flags
  (+C) change the objects' zoom word, its across in its high byte and its down in its low: bits 12 and 13 00 halve both
  bytes (`asr.w #1`, `andi.w #$7f7f`), and with bit 15 add 0x80 to each half; with bit 15, 01 takes the word from the
  table at 0x110F00 by its down byte, 10 its down from the table at 0x111100, and 11 its across 0xF8; without bit 15,
  01, 10 and 11 leave it. A piece seen near (bit 6) and a kind of +6 0x24 or more (bit 11) come to these rules too (M
  0xAB54, M 0xAB66); only a picture seen far (bit 11, +6 below 0x24) takes its kind's zoom (M 0xAB6A to 0xAB96), and it
  is not placed.
  An object is drawn at that zoom over the objects' own at the nearest distance, 0 (255 both): the 1,086 records of
  bits 00 without bit 15 at 127, half their descriptor's size (the people at the roadside: STARTING RUN's spectators
  0x738, VICTORY RUN's 0x174C, SPECIAL STAGE 3's 0x17F4 of flags 0x1A and 0x9A), SPECIAL STAGE 1's 122 0x990 records
  of 11 with bit 15 at 0xF8 across, the rest at their descriptor's. Its board is its size (one a descriptor, zoom and
  mirroring, `-zoom<across>` or `-zoom<across>x<down>` where the zoom is not the objects' own), and its box is met at
  that zoom (M 0x4852 down, M 0x489C across), so its body is as wide as its box at its size.
- **Their places.** BIG RUN's sprites are drawn down from their top edge (MAME's description: its zoomed sprites' y
  their top edge, CISCO HEAT's their bottom edge, x the left edge of both), and the main program puts a sprite's y at
  240 less the road's row at its distance and (+A plus `$f604a`) times the road's pixels a unit (M 0xB1A4 to 0xB200): so
  +A is the height of its picture's top edge over its road, its foot its drawn height below, 16 × its tiles down × 1.992
  units × its scale down ÷ 128 at its zoom. `$f6048` and `$f604a` sway the pictures each frame (M 0xAC48 to 0xB06A)
  and are not taken into their places. Each course's objects' bottoms lie at a median of 0 m from the road; those more
  than 1 m above it (145, 138, 144, 285, 1,160 and 271, course by course) are the upper parts of objects
  drawn in pieces, as the original draws them, a tree's crowns over its trunk, a building's upper floors, a cliff's
  ledge; those more than 1 m below it (31 in STARTING RUN, 173 in SPECIAL STAGE 1, 9 in SPECIAL STAGE 4) the other
  road's objects at its own heights. A picture's +A is mostly a few units less than its drawn height, so its bottom edge lies below the road's
  row on the screen (up to 0.45 m; SPECIAL STAGE 1's 26 walls 0x564 across from road 2 1.23 m, VICTORY RUN's 19 0x1C5C
  and SPECIAL STAGE 1's 0x1464 and 0x1470 0.52 to 0.55 m, and the 100 of the 123 records of bits 12 and 13 10 without
  bit 15, at their descriptor's size, +A about three quarters of it, 0x1F08, 0x1F14, 0x1CC8 and the vehicles 0x1164
  and 0x1170, 0.43 to 0.69 m). The original's road hides no part of a picture there (MAME, 2026-12-20: STARTING RUN's
  cameraman 0x1CC8 stands whole to his shoes): its pictures stand whole a little lower on the screen. Nothing below the
  road is drawn here, so each picture's foot is where its drawn height puts it but its lowest colored row is never
  below its own road (Stage BX-9): one whose bottom would sink is raised until that row lies on the road, its box
  with it; one above the road (a tree's crown, an upper floor, a ledge) keeps its place. The pictures between the
  roads and the other road's height where an object stands at it are their own rules.
- **Their colors** are the sprites' palette as the stage loads it: its first 24 entries at boot (M 0x179C), then its
  stage's list from entry 25 (M 0xB884: an entry's words' offset, signed, into the table at M 0xB894 each).
