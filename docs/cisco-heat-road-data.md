# CISCO HEAT road data

How CISCO HEAT's ROMs are read (its ROM set, hardware, tables and conversion). The rules every original is raised by and
the parts the originals share are [Original road data](original-road-data.md)'s; the programs' map and what is open are
its [research notes](research/cisco-heat.md)'s.

CISCO HEAT's courses are raised from MAME's `cischeat` (JALECO, 1990) ([Stage
CS](NEXT.md#stage-cs--cisco-heat-from-the-roms)). Its hardware was read from MAME's drivers
`src/mame/jaleco/cischeat.cpp`, `jaleco_road.cpp`, `jaleco_zoomspr.cpp` and `ms1_tmap.cpp` at MAME commit
`179cfab56339b66c056e42d128dfe4e132cf2616`; the layer that reads its board is `jaleco/`.

## Its ROM set

The main 68000's program is two pairs of 256 KiB ROMs, its even and odd bytes from 0 and from 0x100000; each road
68000's is a pair from 0; each tile plane is one ROM of 2,048 tiles, plane 0's `ch9071.a14` and plane 1's `ch9071.t74`
(`cisco-heat-rom`), its scenes' tiles 2,048 to 4,095 those its address lines reach. The sound 68000's program is not
read, as no road needs it ([No decryption](original-road-data.md#rules-of-the-originals)); the main's and the road CPUs'
programs are plain.

## Its board

- **Its screen.** 256 × 224 pixels, taken as shown at 4:3, its pixel 7/6 as wide as high (`PIXEL_ASPECT`).
- **Its tile planes.** Three Mega System 1 tile generators: plane 0 (the back) and plane 1 (the front) draw the sky's
  pictures, plane 2 the text. A plane is of 16 × 16 tiles, each four tiles of 8 × 8 of its tile ROM at 4 bits a pixel
  (its code times 4: the left column's upper and lower, then the right's), the left pixel of a byte its high nibble; a
  sky plane's tile word holds its tile in bits 0–11 and its palette entry in 11–15, bit 11 in both (every scene loads
  as many entries as its words' five bits name, and no more), a tile past its ROM the one its address lines
  reach (the tile modulo the ROM's tiles); pen 15 is not drawn (`jaleco/ms1-tiles`). The board draws the road's far
  rows (their priority 5 to 7), then plane 0, plane 1, the road's near rows and plane 2 (MAME's description).
- **Its colors.** A palette word is RRRRGGGGBBBBRGBx, each channel's four high bits and then its low bit
  (`jaleco/palette`).
- **Its road layers.** Two, one a road CPU, each line of the screen one line of the road ROMs' pictures, scrolled and
  colored: so its road surface is drawn a line at a time and CISCO HEAT is inside the tool's boundary
  ([Rules](original-road-data.md#0-rules)). The road ROMs hold 2,048 lines of 1,024 pixels at 4 bits, the left pixel of
  a byte its high nibble (`jaleco/road-lines`). Above its road a road layer draws the sky's rows.
- **Its tick** is 1/30 s (`TICK_SECONDS`): the main 68000's interrupt 4 (its vector at 0x70, M 0x44C) takes 1 from
  `$f0000`, and its main loop (M 0x800) waits until `$f0000` is no longer 0, sets it to 0 again and runs a tick, so a
  tick is interrupt 4's interval, which the board gives every second frame of 60 a second (MAME's description, taken
  as an assumption).

## Its course tables

Each stage's two roads are held by the road CPUs, road N by the Nth road CPU, which draws it (the board's tables,
`jaleco/road-tables`, where `cisco-heat-road` says CISCO HEAT's lie): road 1 from the table the first road CPU reads at
R1 0x1652, road 2 from the second's at R2 0x1642, 16 bytes a stage of four pointers (a plan's starts and records, a
profile's starts and records). A plan's position is one road position along and across.

- **A plan record** (28 bytes, a table of starts beside it): its flag (+0), whose top bit turns its arc right on the
  screen; its radius (+2, 0 a straight); its position where it starts, +0xA along heading 0 and +6 a quarter turn to
  the right; its heading (+0xE, 65,536 a turn, turning right); its road's picture (+0x16, +0x18) and its stripes' word
  (+0x1A).
- **A profile record** (24 bytes, its own table of starts): its flag (+0), whose top bit makes it rise along it; its
  vertical radius (+2, 0 a straight); its height where it starts (+6); its angle (+0xE, 65,536 a turn, up positive).
- **The ends.** A table of starts ends at 0xFFFFFFFF or at a start no later than the one before; a course reads its
  records up to its end.

The main program holds the car on a road where its lists of the roads' records say (M
0x220E: four lists a stage, road 1's the third, read as the player's +0x58, road 2's the fourth, +0x5C; 20 bytes a
record, its end at +4 and its flags at +8), a record whose flags' bit 1 is set holding the car on its road from the end
of the record before to its own end; each list's first record ends at 0, before the road.

### The road its car is on

The main program keeps the road its car is on (`ciscoHeatCarRoads`) in the player's +0x14, copied each tick to `$f0218`
(M 0x706A): 1 road 1, 0 road 2. At a race's start (`$f0022` not 0, M 0x5B8A) it is the car's place's on the stage's
starting grid (M 0x5B94 to 0x5BC8): the grid (`$f0504`, a long a stage from the table at M 0x954, M 0x222A to 0x2238)
holds a 14-byte record a place, its position at +0, its place across at +8 and its road at +0xA (0 road 2, negative road
1, M 0x5BB8 to 0x5BC2); the places' offsets are at M 0x5DE8, by the car's place (`$f01c0`). The player's place is its
cabinet's (`$f0020`, M 0x4FC, 0x2D74), in the order earlier results make (M 0x2536 to 0x25C4); neither is read from the
ROM, so the course starts from the grid's first place, on road 2 in all five stages. The attract demo's start (`$f0022`
0, M 0x5BCC to 0x5C06) sets 0, but 1 in STAGE 5 with a wait of 10 ticks; the course does not take it. Each tick (M
0x5F50 to 0x5F68), after the car's lists move on (M 0x5DF8: +0x50 and +0x54 to the records of road 1's and road 2's
plans, the main's first two lists, 12 bytes a record, starting next), its rule (M 0x76EE to 0x77E0) runs where no corner
is taken (`$f025e` 0), the game runs (`$f0024` 4) and its wait (`$f026e`) is past:

1. a hold of road 1 (+0x58, its flags' bit 1) puts it on road 1 (M 0x7718);
2. else a hold of road 2 (+0x5C) on road 2 (M 0x7728);
3. else road 2's centre at the car's row (`$903ae`, the second road CPU's) as near the screen's middle (0x180) as road
   1's (`$983ae`) or nearer and +0x54's flags (+0xA) negative put it on road 2 (M 0x77A2), or road 1's nearer and
   +0x50's negative on road 1 (M 0x775E).

Changing road it adds the two roads' centres' difference to the car's place across (`$f0208`, M 0x7780, 0x77C0), so
that the car stays where it is on the screen. A corner (M 0x619C to 0x63B4) is taken from 20,000 positions before a
record of road 1's plan marked a right angle (+0xA bit 14, M 0x61F6 to 0x6260, `$f025e` set), which puts the car on
road 1 there (M 0x6268: the player's +0x14 by its address, `$f3194`, the player at `$f3180`, M 0x5FB4); its turn ends
with the car on road 1, `$f025e` cleared and the rule waiting 3 ticks (M 0x6382 to 0x6396); it changes road besides
only where the car reaches the screen's edge within its turn (M 0x66AA, 0x6782). No other routine writes the
player's +0x14 but its restart (M 0x5BB8): the main's other references to `$f3194` read it (M 0x32B6, 0x5E42, 0xCC5A,
0xCC86, 0xD60A, 0xE16E, 0xE47E, 0xE83C), and only the copy and the rule write `$f0218` (M 0x7072, 0x7778, 0x77BA).

The course takes this road ([its road](#its-conversion)): its car at its road's centre at its top speed, where the
two roads lie at one place where road 1's record is one with road 2's (`roadsTogether`). Such a car leaves road 1 for
road 2 only where the two lie at one place, and road 2 for road 1 only by a hold or a corner, from 20,000 positions
before its mark; a corner's turn is taken to end at its corner, where it ends past it as the car turns being open. Each
stage's road:

| Stage | Road 2                                                             | Road 1                                                                |
| ----- | ------------------------------------------------------------------ | --------------------------------------------------------------------- |
| 1     | 0 to 147,384                                                       | from 147,384 (the corner at 167,384)                                  |
| 2     | 0 to 72,476                                                        | from 72,476 (the corner at 92,476)                                    |
| 3     | 0 to 6,418                                                         | from 6,418 (the corner at 26,418)                                     |
| 4     | 0 to 11,248, 120,000 to 153,744 (a hold) and from 188,496 (a hold) | 11,248 to 120,000 and 153,744 to 188,496, by corners                  |
| 5     | 0 to 144,732, and 201,356 (one place) to 507,330                   | 144,732 (the corner at 164,732) to 201,356, and from 507,330 (a hold) |

Its main program holds each stage's goal (M 0x224E: 350,000 positions in STAGE 1, 600,000 in the others), which ends the
stage where the car's position plus 90 reaches it (M 0x17B44), and its checkpoint (M 0x225C: 356,136, 312,237, 251,000
and 336,000 in STAGES 2 to 5; STAGE 1's, at 800,000, past its goal, none). A road position, as its speed reads it, is 16.2 mm (1.75 / 108
m, `positionMetres`): its speedometer shows a unit of the car's speed as 1.75 km/h (M 0x15CBA: the speed held within 0 and
160 units, four times its whole units the index of its digits at M 0x3B00, 280 km/h at its top), and the unit gains the
road a position a tick ([its tick](#its-board)). Its world takes a position as a unit across, 25.4 mm ([one scale
along and across](original-road-data.md#4-length-and-time); K, 2026-12-17), 1.565 times its speed's reading.

## Its plan

Each road's table is laid by [the plan from a table's arcs](original-road-data.md#plan-from-a-tables-arcs) (the
board's, `jaleco/road-plan`), its records taken record by record within 0.03° and 14 positions (`PLAN_LIMITS`, K,
2026-11-09 and 2026-11-11): road 2 as P, and road 1 [from its own table](original-road-data.md#plan-from-a-tables-arcs)
beside it. Its headings turning right, a record's heading is its negative in the shared rule's plane, and its +6 its
negative there. The most a record departs is 0.01° and 13.6 positions. Its headings jump by 4° to
20° between straights in STAGES 1, 3, 4 and 5, and in STAGE 5 by 20° on both roads at 351,908, after an arc of 65,000
positions, each laid as a turn. Five times its first road meets P again by a jump back onto it, its record there P's: in
STAGE 4 at 143,120, 215,368 and 299,616 (by 20° and 6,025, 3,821 and 5,469 positions), in STAGE 5 at 78,497 (8°, 4,209)
and 236,980 (1,743 positions), each after it heads 8° to 20° away from P or runs beside it; each parting keeps its own
arcs and ends at a Section's cut. In STAGE 5 road 1 leaves P at 340,872 and never meets it again.

## Its 3D road

A road's profile records (+0 its flag, the top bit rising; +2 its radius; +6 its height; +0xE its angle) give the angle
where each starts (`arcRoad`, `jaleco/road-heights`, K, 2026-12-09). Its angle is continuous but at its kinks: along a
record it changes evenly from the record's own angle to the angle the next starts at. Where the next starts a kink
away from the angle the record's radius reaches there, the record bends at its own radius, up where it rises, and the
road kinks there (by up to 44°); the last record bends at its own radius. Its heights and level runs are laid from
these angles.

Its angles are whole units of 2π/65,536, and an arc's end angle is not, so the next record's angle departs from it by
its tables' rounding, at most 0.0145°, which is no kink of the road. Its kinks are 10° or more. Any bound between the
two parts them alike: the differences are parted at 0.1°, and one between 0.02° and 3° stops the conversion, up or
down, under its level marks or not. It is a [rise table's](original-road-data.md#profile-from-a-rise-table) form:
values at positions joined by curves changing evenly, a difference within a table's rounding counted as no change.
Its angles pass 90° (STAGES 1, 2 and 5). Laid so from each stage's first record, its heights depart from the table's
where each record starts by at most 13, 80, 28, 9 and 10 positions in STAGES 1 to 5.

## Its heights

Its heights are read from its tables, each stage's two roads alike, by one rule (`cisco-heat-course`, K, 2026-12-07):

- **Its grade.** A position along its [3D road](#its-3d-road), its grade is its angle's sine times 2, along a vertical
  arc changing evenly over each cell or less of it: 2 is the number K chose by driving (K, 2026-12-06 and 2026-12-08)
  within the span measured for it, 1.6 by its angles and 3.6 by its screen's fraction (Stage FK).
- **Under its level marks.** Where its records are [marked level](#its-rows-run-on-its-code), its angles are taken as
  they are. STAGE 4 lies wholly under them.
- **Elsewhere, levelled.** Each run of records not marked level is cut where its [3D road](#its-3d-road) kinks up,
  its ends cut too; each piece's angles are taken less its angles' length-weighted median, its grade
  2 sin(angle − median), its bends within it as they are. The conversion stops where a piece's median is not one
  angle. Road 2 has 5, 16, 12, 0 and 1 pieces in STAGES 1 to 5; road 1 the same, and in STAGE 2 two more and in STAGE
  5 one more, each levelled by 0°.
- **Its limit and radii.** Its grade limit and its vertical radii are a steep or off-road course's, 60 %, a crest's
  100 m and a dip's 20 m (`VERTICAL_RULES`, K, 2026-12-16). Each stage's course takes the
  [vertical curves' rule](original-road-data.md#vertical-curves) whole before it is cut into Sections: it holds the
  course at the limit and rounds its kinks.
- **Its start.** Each stage's road is at height 0 at position 0. The course laid back before it for its grid and
  camera, which its tables do not hold, is level (K, 2026-12-08), its road's grade at position 0 a kink there.

## Its road across

A row of a road layer draws one line of the road ROMs ([its board](#its-board), `jaleco/road-lines`), picked by the plan
record its road CPU is in and colored by an entry of its layer's palette ([its colours](#its-colours)).

- **A line across.** At the nearest row a pixel is a unit: the line's centre lies at its pixel edge 512 and each pen's
  run across it reaches as many units from it. Its surface is the pen its runs cover most of it with between its two
  end runs (`widestSurface`), the run at its centre a lane line (the centre's pen where none lie between); every run
  of that pen is the road's surface, the runs between the outermost of them are lines on it, from them out to the runs
  that reach the line's ends, edges, and those two runs the ground beside the road, or clear (pen 15), where the other
  layer or the planes show. A line of one run is all surface.

A plan record's picture
(+0x16, its kind) is picked as its road CPU picks it (`cisco-heat-road-picture`, R1 and R2 0x198C to 0x19A6): its
nearest line the word its line-kind table gives the kind (R1 0x2848, R2 0x284C), 294 more below kind 0x14, a picture of
291 lines; from 0x14 on, one line. Its stages take kinds 0 to 14 (lines 294 to 2,040) and 20 to 24 (lines 2,041 to
2,043). A line's runs are painted so (`ciscoHeatPaints`): its surface is pen 6 in its pictures of kinds 0 to 8 and 12
and pen 8 in kind 14's, striped with pen 14. Its lanes are taken by [the lanes over two
roads](original-road-data.md#two-roads) from its most common picture, kind 2's nearest line (`ciscoHeatLanePicture`):
lane lines at 0 and ±142 units, edge lines at ±258 and its kerbs and verges out to ±408, so four lanes of 116, 142, 142
and 116 units, the ground beyond 408; kinds 0 to 8 draw the same lanes, kind 12's and 14's lines are patterned, and
kinds 20 to 24 are one line each, blank, all surface or clear.

## Its colours

A row's colours are an entry of its road layer's palette (`cisco-heat-road-colours`): road 1's layer's the first road
CPU's, road 2's the second's, alike but for their sky's fade.

- **A row's entry.** The word of its road CPU's stripes' table (R1 0x1018E, R2 0x10192; R1 and R2 0x19AC to 0x19DE) at
  its plan record's stripes' word (+0x1A) plus its position's phase, the position modulo 510 (R1 0x161E, R2 0x160E), to
  an even byte, plus its record's variant's low byte (+0x18): its bits 0 to 5 (`rowEntry`). Its records' stripes' words
  are 0, 20,000, 40,000 and 60,000, each a table of a stripe's 255 words; road 1's rows take entries 1 to 28, road 2's 1
  to 15 and 29 to 42, and the patterned road (kind 12) 43 to 55 and 63. Its rows past its nearest take the same, but a
  record whose variant's low byte is 0x3F or more takes that byte's bits 0 to 5 alone, its stripes not read (R1 0x243A,
  R2 0x243E; `drawnEntry`): kind 12's variant 0x3F entry 63, kind 14's 0x42 and 0x43 entries 2 and 3.
- **Its palettes.** Each layer's 64 entries of 16 pens (0xBB800, 0xBC800) are the main program's palette (M 0x2730: from
  M 0x1A27C to both) with its stage's colors at its start (M 0xEDCE, `stagePalettes`): the first address of its list (M
  0xDC7E, a long a stage), 14 entries of 14 pens, made into entries 1 to 14 as they are, 15 to 28 with pens 9 to 13
  their pen 6, and 29 to 42 with pens 2 to 5 and 7 their pen 6, pens 14 and 15 the palette's; STAGE 3 lays them as
  entries 43 to 56 and makes entries 1 to 42 from M 0x13EF94's. So both layers are alike but for the sky's entries.
- **Its sky's entries** 57 to 62 are its first set of 16 pens each (M 0xED9C, from M 0xDB2A's table, a long a stage);
  from its stage's position (M 0xEFF6, a long a stage: 310,000 in STAGE 1, 560,000 in the others) its fade (M 0xEF62)
  lays the eight sets after it over them 16 bytes a tick, 96 ticks, over layer 0, and in STAGE 5 over both (`skyFade`).
  The screen shows layer 1's sky, the second layer drawn over the first with pen 15 clear (Its two layers, below;
  `SHOWN_SKY_LAYER`): MAME shows STAGE 1's sky keeping its first set past 310,000 while layer 0's fades. So the fade of
  STAGES 1 to 4, over layer 0 alone, changes no sky the screen shows, as the original draws it; STAGE 5's alone does
  (`shownSkyFade`).
- **Its colour changes** (M 0xF00A, `colourChanges`): two lists a stage of 10-byte records, a word its kind, a long its
  position and a long its colours' address. Its position list (M 0xF21C, M 0xDC7E's from its second long) takes each
  record once the car's position reaches its own; its corners' list (M 0xDB3E, a long a stage) one a right angle, in
  its order. A record lays its colours, 28 bytes a colour, one entry after another, round its entries 1 to 14 or 43 to
  56: the position list's kind 0 and 2 an entry every second tick, the colour over both layers' entry e and, the tick
  after, made over layer 1's e + 14 and layer 0's e + 28 (as entries 15 to 28 and 29 to 42 are), kind 0's 84 colours in
  168 ticks and kind 2's 14 in 28; any other kind's 84 one a tick over both layers' entries 43 to 56. A corner's record
  lays its first 14 over layer 0's entries 1 to 14, one a tick from its turn's fourteenth tick (M 0xF070), its turn
  beginning where its mark lies 0x4E20 positions ahead (M 0x61F6, M 0x6260); once its turn ends, the rest two a tick
  over both layers' entries 1 to 14, kind 1's over 43 to 56 (M 0xF12E), kind 2's 14 colours and every other kind's 84;
  its next record waits for it to end (M 0xF214). Each list passes STAGE 3 over (M 0xF01C, M 0xF226: `cmpi.w #2`) only
  while `$f0022` is 0 (M 0xF012, M 0xF21C: `tst.w`, `bne`). It is 0 in the attract demo and never in a race, so that
  a race takes both lists in every stage, STAGE 3's too.
- **Its colour steps** (`colourSteps`, K, 2026-12-09). Each round of a record's entries is one change at once, to the
  colours that round leaves. It is placed where the record's position, its turn's start or its mark lies, plus its ticks
  at the car's top speed (`topSpeed`: 160 positions a tick, M 0x15CCA), the tick that lays its last colour included. A
  position record of kind 0 makes six rounds of 28 ticks, kind 2 one, and any other kind six of 14. A corner makes one
  round at its turn's start (layer 0 only, as the original lays it) and, from its mark, six of seven ticks, or one for
  kind 2. The original's turn ends where its car turns it; the conversion ends it at the mark. A round that leaves every
  colour as it was is no step. Every record changes some colour, so all of them are placed. A road's pictures change at
  each step, as they change at a record's start (`colorChanges`), and so the colour below a sky's horizon follows them.

## Its rows run on its code

`row-ticks` runs each road CPU's frame on its own code ([running an original's
code](original-road-data.md#rules-of-the-originals)): its main loop's copy of the main program's words (R1 0x486) and
its two routines (R1 0x3102 and 0x141E; R2 0x3106 and 0x141E, its start at R2 0x29B6, its later routines 4 bytes on),
the car at the original's top speed from each stage's start, the main program's words all 0 but the car's position,
lateral, stage and its road shown: no yaw, pitch, horizon or right angle's turn of the main's, which are not run.

- **Its rows' words.** A row of the 224 from the screen's row 16 is three words (R1 0x622, copied to the layer's RAM
  each frame): its line (`$c2000`), its scroll (`$c1c00`), the screen's pixel x showing the line's pixel x + scroll
  modulo 1,024, and its entry and priority (`$c1e00`, bits 0 to 5 and 8 to 10).
- **Its lines by depth.** A row draws a line of its record's picture chosen by its depth: its kind's first line (R1
  0x2848) plus the word of the table at R1 0x23A0E at its depth (a word each two positions), 294 at the nearest row and
  26 at its farthest, within 2.2 of 294 × its pinhole's scale there. So each picture is its nearest line drawn smaller
  line by line, and its nearest line is its road across.
- **Its entries.** The nearest row's (R1 0x19AC to 0x19DE) is `rowEntry`'s. Every other row's takes its stripes'
  table at its record's stripes' word plus the car's phase plus its depth modulo 1,024 (R1 0x317A, a word a row; R1
  0x2688 between two rows' depths), so that past 1,024 positions its stripes lie 4 positions behind each 1,024; and a
  record whose variant is 0x3F or more takes its variant's bits 0 to 5 alone, its stripes not read (R1 0x243A, 0x26D2):
  kind 12's variant 0x3F entry 63, kind 14's 0x42 and 0x43 entries 2 and 3.
- **Its two layers.** The board draws the first layer's rows of priority 5 to 7 with every pen, then the second's with
  pen 15 clear, then the tile planes, then both layers' rows of priority 1 to 4 and of priority 0 with pen 15 clear, the
  second over the first (MAME's description). Its rows' priorities are 0 near, 1 where a sprite stands behind them, and
  5 far and above its road (the sky's rows, and a picture of kind 24, line 2,043 with priority 5): so the second road
  covers the first wherever its pens are not 15, and the first road's far rows lie under the tile planes.
- **What it confirms.** The layers' palettes as the main program loads them (M 0x2730 to 0x2752, M 0xED4A to 0xEDCC)
  are `stagePalettes`'s, and each nearest row's line and entry are `nearestLine`'s and `rowEntry`'s, in every stage.
  The second road's rows it shows lie within a row of `rowsAt`'s, its camera level where the car's profile record is
  marked level, in 91 to 97 % of them, a stage, the main's pitch, yaw and horizon 0, and 4 rows or more from them in
  0.3 % at most (`row-ticks` names where), the rest chiefly where its records' heights step (below).
- **Its level marks.** A profile record whose +0x16 has its top bit set is one under which neither road CPU tilts its
  camera by the road's angle (R2 0x17D8 and R1 0x17E8: `tst.w $16(a5)`, `bmi`): its rows are raised by the road's
  height ahead alone (R1 0x2126, `$c009a` set), its camera level. The second road's records so marked hold 20, 48, 74,
  100 and 80 % of its positions in STAGES 1 to 5. `rowsAt` keeps its camera level where the car's record
  is marked (`levelMarks`).
- **Its records' heights.** Where a profile record starts, its program takes the table's height (+6, R1 0x1FCA), where
  `arcRoad` lays its arcs on from the first record's ([its 3D road](#its-3d-road)): so its road steps by their
  difference there, by up to 0.4 m near STAGE 2's goal (its near rows 19 rows lower at 599,360).

## Its camera

Each road CPU draws its road's 92 rows up from the nearest at depths from its table (R1 0x3232, R2 0x3236; the `lea` at
R1 0x2A66), each added to the car's position: the depth of the row k above the nearest is a pinhole's, behind × k ÷
(rows − k), every one within its rounding (`depthPinhole`): its nearest row 92.70 rows below the horizon, the eye 374.5
positions behind it. Its screen is read by a camera at this game's focal length where that pinhole lies, tilting with
the road (`cisco-heat-camera`, [Cameras](original-road-data.md#profile-from-the-originals-screen)): 6.07 m behind the
car and 2.51 m above the road, at 16.2 mm a position.

## Its skies

CISCO HEAT's sky is its two tile planes over its road layer's sky rows, each plane showing a scene of pictures that
changes along the road: the JALECO board's skies (`jaleco/ms1-skies`), read where its programs hold them
(`cisco-heat-backgrounds`).

- **The ramp.** Above the horizon each line of a road layer is one of the road ROMs' lines 0 to 3, each four bands of
  256 pixels of one pen each (pens 4 × line to 4 × line + 3), scrolled to one band and colored by one entry of its road
  layer's palette: one color a row. The second road CPU takes each row up from the horizon from its table of them (R2
  0x1B80, the first's 0x1B7C the same; a line, a scroll and an entry a row, 224 rows): a pen two rows each, entry 57 to
  62, then entry 62's pen 13 every row above. The colors are the sky's entries as the stage loads them ([its
  colours](#its-colours)). Below the horizon is the [farthest ground's color](original-road-data.md#the-color-below-a-skys-horizon).
- **The scenes.** Each plane's scenes, stage by stage, are its table's records (plane 0's from M 0xA600, 40 bytes a
  record, its size at 0xA62E; plane 1's from 0xA1A6, 38 bytes, 0xA230): a record's start along the road, its picture's
  tile columns (a ring from +4 to +16, +A bytes a column, +C + 1 tile words each), the plane's tile row they go to (+E,
  the planes' tile words at 0xA0000 and 0xA8000), its row offset (+8) and its palette (+20, +24 entries, loaded to the
  plane's first entry). A record whose columns are 0xFFFFFFFF clears its plane with tile 0 (M 0xA2E6), so it shows no
  picture.
- **Their pictures** are 32 to 96 columns (512 to 1,536 pixels). The program writes a scene's first 18 columns as it
  loads it and the column moving in each time its plane turns 16 pixels (M 0xA3C0 to 0xA3F6, 0xA524, 0xA58A), so a
  picture is its columns in turn, round, a band of its width ([Sky baking](original-road-data.md#sky-baking)); a plane
  whose record shows no picture is no band. Plane 0 faces the sky where it shows a picture, else plane 1. Each plane is
  loaded with its scroll 8 (M 0xA246, 0xA644), its pixel 136 at the screen's middle column (`SKY_MIDDLE`), each band's
  middle: a sky faces so where its facing band's picture, that plane's scene, is shown, and the other plane's scene, a
  set or a fade changes no facing (`facingScene`, `boardSkyOrigin`, `pictureShown`; [Sky
  baking](original-road-data.md#sky-baking)'s rule 4).
- **Their slide.** The program does not turn a plane with the road's heading: it slides each plane only through a curve
  and back on a straight (M 0xA454). Through a curve it moves a slide toward a limit of the car's speed by a rate of it
  (its table at M 0xA9B2, 8 bytes an index, the rate and then the limit, 16.16 pixels a frame; the index twice the
  speed's whole units, at most 220), its sign the curve's side (`$f0330`); on a straight it moves it back to 0 at the
  same rate. Each frame it scrolls the front plane by the slide's whole pixels and the back by half of them (M 0xA39C,
  0xA7B4). As this game turns its sky with the car's heading, its skies do not read the slide: each band is laid at its
  own scale ([Sky baking](original-road-data.md#sky-baking)).
- **Their rows.** A plane's row offset is its scene's +8 plus the road's rows above its last line, which the road CPU
  gives (its shared word 0x500, M 0xA1EE), so that a picture's bottom row lies its scene's offset below the horizon less
  the screen's 240 rows, whatever the road's rows. Along a scene the program moves a plane up and down by its record's
  table of steps (+1A, 8 bytes a step: its start, its rows and its rate; loaded at M 0xA650 and 0xA252, taken at 0xA804
  and 0xA3F8), each frame by the step's rate times the low word of the position past its start over 65,536 rows
  (`mulu.w`, M 0xA42A, 0xA836), adding its rows to the plane's offset where the next step begins: it follows its
  road's horizon as it rises and falls over hills, which this game draws in 3D. So each scene is laid at the row offset
  it is loaded at, its +8, and its steps are not taken (K, 2026-12-17, replacing the levels a plane rests at of
  2026-12-16; `boardSkies`, `jaleco/ms1-skies`): a sky for each pair of scenes, changing at once where a scene starts.
  Plane 0's 1.25 times the road's rows (M 0xA848 to 0xA858) is not taken: both planes move with the horizon alike, the
  camera's alone. Changes that overlap are joined (`joinedChanges`).

## Its conversion

Its five courses (`cisco-heat-course`, each laid as the board's, `jaleco/board-course`) are its stages,
`cisco-heat-stage-1` to `-5` (K, 2026-11-09):

- **Its road.** From its start to its goal and on past it as far as the original draws its objects ahead of the car,
  20,000 positions (M 0xDE0A, `drawnAhead`), so that what it shows past the goal from before it stands (K, 2026-12-18),
  each road's last record laid on to its end:
  road 2's plan as P and road 1 beside it ([its plan](#its-plan)), no arc nor turn of it tighter than the course reaches
  on its inside there: both sides' limits (21 m), or its limit beyond road 1's centre where road 1 lies on that side, so
  that no limit folds past a turn's centre; its 10° to 20° jumps turn over 3.6 to 7.3 m where road 1 lies with P, and
  over more where it lies on their inside. The plan is laid again until its turns keep, road 1 lying as P turns. Where
  road 1 jumps back onto P, or is the road not taken from its Section's end, its centre jumps at a Section's cut: its
  picture and the course's limits are held at its own centre to the cut and at P's from it, so that neither sweeps
  across. The course takes [the road its car is on](#the-road-its-car-is-on), its heights that road's from its tables
  ([its heights](#its-heights)), a kink where it changes road by the two grades' difference there. In STAGE 5 road 1
  leaves road 2 at 340,872 and never meets it again, and the car is on road 2 to 507,330 and on road 1 from there past
  the goal: road 1 is the road not taken from 340,872, drawn as far as it heads within 60° of road 2, and P is road 1
  from 507,330, where road 1 lies 220 positions (3.6 m) beside road 2; each plan goes on there from where it reaches,
  its jump reported (`plan.jumpsBack`), and road 2 is the road not taken from there. As a rule of the board's: where
  the course is on road 1 after it has left P for good, P is road 1 from the first of its records there, and the other
  road is not taken from where the course is on P after it has left.
- **Its right angles** ([Stage CS](NEXT.md#stage-cs--cisco-heat-from-the-roms), K, 2026-11-15, 2026-11-27 and
  2026-11-28). Its main program's first plan list marks them (`ciscoHeatRightAngles`,
  [research](research/cisco-heat.md#its-right-angles)): a record whose last word has bit 14 set is a turn of 90° about
  its start, left with bit 11 and right with bit 10, where its road tables run straight. Its two roads' records from
  that record on are turned 45° about its start, so that the plan lays the corner as one turn, its middle at the
  record's start, and the road on from it as its tables run; each is where two straight streets cross at 45° ([streets
  crossing at a turn](original-road-data.md#plan-from-a-tables-arcs)). P rounds the corner on their inside at 100 m, or
  where its table's straight either side, with one heading, or a Section's cut (where the roads part or meet, a hold
  changes or another corner lies) comes nearer at the largest radius whose turn reaches no nearer. Within the turn the
  course's road lies along the street it comes on to the corner and along the one it takes from it: its lanes,
  `centerLateral`, limits, pictures and objects at their places on that street taken across P, a unit across it
  spanning the secant of its angle to P, their corners sharp and its limits widened nowhere; its tables' pictures of a
  street across (kind 22) and of a patterned surface (kind 14) are not drawn there, the course's road in its picture
  before the turn to the corner and in its picture after it from there, and road 1 is not drawn. The halves of the two
  streets the course does not take, the one it leaves on ahead of the corner in its picture before the turn and the one
  it takes back from it in its picture after, run straight on from the corner 1 km along themselves, so that seen from
  above each crossing is two whole streets (K, 2026-12-19: "where 90° became 45°, the plan seen from above should read naturally as a crossing; now it is cut oddly"),
  as far as each heads within 60° of P and within the course's tables, with no material. Each is drawn in its picture
  out to 200 m along the course (the screen's farthest) or halfway to the next corner, so that no two corners' pictures
  meet at a station within the format's active strips, and plain beyond, where the screen never shows it: its sides on
  each hand and its carriageway between them, each one band of its widest run's most common color. Where two streets
  cross, they are drawn alike, as at a corner. None comes back within the course's limits within its reach (the
  conversion holds to it), so none ends at the course's road. Within the turn the two streets are drawn alike (K, 2026-11-28), each straight through in its own picture:
  a picture's runs outside its carriageway and its edges, with its outermost line on each side where it has lines on
  both (its edge lines), are its sides; its other lines (lane lines, rails) its paint within its edges; the rest its
  carriageway's surface. Both streets' sides are drawn first, then both carriageways' surfaces, then both streets'
  paint within their edges, so that each one's lines run on across the other's carriageway and its sides stop at it, the
  four blocks' corners; where both streets' lines lie at one place, the half the course is not on there is drawn
  last. At a T the street the course comes on ends at the corner, its surface and paint drawn before the other's
  surface, so that its lines stop at the other's near edge. Each Section within the turn reads its pictures from lines
  within 2 cm of their true places and each edge within 2 cm of its own, the turn cut evenly into as many Sections as
  keep their lines within the format's Boundaries; road 1 is not drawn either where a half is and it lies with P, so
  that the Sections' active strips keep within the format's. What the original stands across the street ahead, past
  the corner and before the next, stands beyond the course's limit: its arrow boards (descriptor 0x0FF0, at 26 of the
  29; the first, and any within 100 positions of it), and every object before them whose picture spans the road's
  middle, on the street ahead, each at its own lateral from that street's centre, where its picture first lies wholly
  beyond the limit, its hit kept, and none where that street ends first; where it stands no board, the first
  position's objects of which more than one stand within the road's picture on both sides of its middle, and those
  within 100 positions of them, are a row across it (STAGE 1's 16 posts at 299,928, STAGE 4's 8 posts and 18 hedges at
  173,744), the corner a T, no street drawn ahead of it. Each of a T's objects stands as far from the corner as it
  stands from the road's middle, along the course's road past the corner on the side it turns to and along the street
  back on the other, across as the next object of its picture past it stands, and none stands within the course's
  limits. Where neither stands (STAGE 5's 185,732), the corner is a cross with nothing moved. Its objects stand at their
  stations, its sky turns with the road; but around a crossing its objects keep the original's blocks (CHF-11b). The
  original crosses its streets at 90°, its crossing street a band of kind 22 records across its road, the last starting
  at the corner (624 positions, 10.1 m, where a record before it is one; 312 at STAGE 1's three corners and STAGE 2's
  92,476); we cross at 45°. Each object before the corner keeps how far along its street it stands from the band's near
  edge, set as far from the near edge of the street taken's carriageway (its lanes' outer edges) where the line of its
  picture's middle meets it; each after the corner, as far from the band's far edge and the far edge of the street
  left's carriageway. One block, one mapping, for every object, buildings and small alike: the blocks of 45° open and
  those of 135° close up, as the 45° draws them; one set past the corner on its own street's line stands on that line.
  It moves those within its street's halves where they are drawn in their pictures (to 200 m, or halfway to the next
  corner), so where those end the shift stops (14.6 m at the median). Its arrow boards and a T's row stand as above, and nothing after a T moves.
  2,682 objects are moved: STAGE 1's 242, STAGE 2's 707, STAGE 3's 1,218, STAGE 4's 358 and STAGE 5's 157. Its tables' own jumps, STAGE 1's two of 10° at 147,760 and 155,760 among
  them, are laid as its tables give them. All 29 are laid: STAGE 1's 3, STAGE 2's 8, STAGE 3's 12, STAGE 4's 4 and
  STAGE 5's 2.
- **Its lanes** are its most common picture's ([its road across](#its-road-across)) over its two roads, each at its
  own centre ([two roads](original-road-data.md#two-roads)), the ground between them where they lie apart a lane,
  as its program lets the car drive it (M 0x6818 to 0x6A62, [its research](research/cisco-heat.md#its-objects)). Each
  Section's Link leaves by the course's road's lane (CHF-9, BIG RUN's alike): b on the left road, e on the right,
  where the roads part (`courseLane`, road 1's side there the side it lies farthest from P); each Section's centre
  lane is the lane the Link before it leaves by.
- **Its pictures.** Each road's picture across, its nearest line's runs, is laid at its centre, road 2's over road 1's,
  as MAME draws the second road layer over the first at one priority, its pen 15 clear: road 1's runs are left out
  only where road 2's picture paints them at every station of a stretch of strips, each road's centre taken at the
  stretch's ends and at road 1's centre's knots between as its Boundary lays it, and road 2's runs, laid after, cover
  road 1's wherever they paint, so that no clear wedge opens between them where road 1 moves along a stretch. A
  picture's neighbouring runs of one paint, one color along its stripe and one material are one, so that its runs are
  laid as they are, its rails among them; a picture of more runs than half the format's active strips (kind 12's rails, 49) takes each run's most common color along its stripe alone. Along a crossing's line, and beside a street's half
  drawn by a corner, a picture's neighbouring runs of one paint are one, its colors and material its widest run's, so
  that the lines it is read from and the strips at a station keep within the format's. Each run's
  colors are its rows' past the nearest over 510 positions (`drawnEntry`) in its layer's palette as its stage loads it
  ([its colours](#its-colours)). Its Sections are cut where its roads part and meet and its car changes road, and where its pictures
  change only as often as keeps each Section's strips within the format's, its pictures changing within a Section.
- **Its two heights.** One road is driven and one height laid (K, 2026-12-11, BIG RUN's rule). Where its two roads lie
  more than `PARTED`, 0.25 m (half `FACE_STEP`, where a picture between them rounds to more than nothing), apart in
  height ([its heights](#its-heights), as levelled), sampled every 8 positions (`PARTED_STEP`), the road the course
  does not take, beside it or the road not taken, is not drawn: in its place its ground's color, its outer runs' on
  each side of its centre, lies beneath the course's road's picture with no material, and where its
  outer run is clear the far view shows. STAGE 4 parts from 512,848 to 568,240, road 1 lying with road 2 up to 16.9 m
  below it; STAGE 5 from 422,304 to 492,312, road 1 up to 8.4 m below road 2, which the course takes, from 507,728 to
  563,248 and 577,576 to 602,000, road 2 up to 58.6 and 8.4 m above road 1, which it takes, and from 563,296 to 577,520
  up to 20.5 m below it. Its course's report lists each stretch
  (`parted`): the road taken, how far above it the other lies, least and most, and how far apart their centres lie
  across.
- **Its open edges.** Where every road drawn has its outer run on a side clear (STAGE 4 from 565,701 to its end, where
  its pictures' kinds change, road 2 from 6 to 8 and road 1 from 20 to 24; STAGE 5 from 495,294 to 556,330; STAGE 1
  from 0 to 33,988 on both sides, 209,982 to 210,606 and 302,352 to its end on its left), nothing is laid there and
  its far view shows below the horizon, its sky's planes going on below it ([its skies](#its-skies)); its report
  lists them (`openEdges`).
- **Its materials.** Its road `ASPHALT`, its edges' runs among it but the thin steps of two colors
  neither the surface's, `KERB` ([Kerbs](original-road-data.md#kerbs)), read in the stage's first palette; a one-line picture's and the ground beside the road by their colors ([The ground beside the road](original-road-data.md#the-ground-beside-the-road));
  under a clear run, between its roads and beyond its limits the city's `ASPHALT`, which draws no color.
- **Its limits** lie 512 units, a line's half, beyond the outermost road's centre on each side.
- **Its grid** is its own car alone at its start on the road it is on there (road 1 in STAGE 5, road 2 in the others),
  at the centre of the lane right of its middle (71 units).
- **Its scale across** is a public road's ([Length and time](original-road-data.md#4-length-and-time); K, 2026-12-02 and
  2026-12-08): its road's middle lies on its centre line, so the lane beside it, from that line's middle to its lane
  line's (142 units, its lane picture's), the lane nearest its middle, is `LANE_METRES`, 3.6 m, a unit across 25.4 mm;
  its outer lane, to its yellow line's middle (116 units), is 2.94 m (K, 2026-12-09: its things no larger than they
  are), its road between its yellow lines 13.1 m. Its two roads lie apart as its plan lays them, a position a unit
  across, as its screen draws them (K, 2026-12-17).
- **Its two roads' gap on its screen.** With `$c00b6` set its first road CPU also walks road 2's tables (R1 0x14B8:
  the second's own stage tables, R2 0x14A8's, as its program lies 4 bytes lower) and lays road 1 beside it by their
  plans' difference along +6 alone, not turned by the road's heading: road 2's point at the car (R1 0x1596, by R1
  0x1DF4) keeps its +6 at `$c0028`, road 1's (R1 0x1682, 0x16C8) at `$c0000`, and their difference, a word, is added
  to the car's lateral as road 1's place across (`$c0034`, R1 0x184C to 0x188C). R1 0x1F6A turns road 1's points ahead
  by its own heading (`$c0010`, `$c0012`, R1 0x1712): its curve, not the other road's place. So, run on its code,
  where its two roads run side by side its screen lays them their +6's difference apart, not their distance across:
  608 units on STAGE 1 (heading 0°, 608 across), 470 on STAGE 4 from 239,000 to 248,000 (heading 40°, 613 across) and
  613 on STAGE 5 at 354,000 (heading 20°, 571 across). The course lays them as its plan does.
- **Its vehicles** standing beside its road (`VEHICLES`, by their pictures: cars, vans, pickups, trucks, buses, a
  motorcycle and a cable car) keep their size at its own car's scale, only their places across, their pictures'
  middles, laid at its scale across: its own car's picture (`carUnits`) is the sedan's width, 1.969 m, the sedan's
  rear frame (the first frame the cars take by their angle, M 0xCE52; its frames' table at M 0x5CDC) 79 colored
  columns; a car's zoom is its objects' table's word w as (w / 2 & 127) + (w / 8 & 31) (M 0xCDB4), 128 its own size,
  at 92 to 96 positions, where its road shows 0.809 to 0.815 pixels a unit; so it is 97.3 units, a unit 20.2 mm.
- **Its skies** are its planes' scenes in force, each at the row offset it is loaded at, with the shown layer's sky's
  entries' first set, and their last from where a fade the screen shows begins (STAGE 5's), laid over its 96 ticks at
  200 km/h; a scene's start is a change at
  once ([its skies](#its-skies), Their rows), and changes that overlap are joined; a sky's yaw is its facing band's middle column where its scene
  loads, of its band's pixels a turn ([its skies](#its-skies)). Below the horizon its planes go on as their scenes lay
  them, each column where no band reaches its row above's color, as its road's clear pens show them (K, 2026-12-11; [the
  color below a sky's horizon](original-road-data.md#the-color-below-a-skys-horizon)).
- **Its objects** that stay ([its objects](#its-objects), Their kinds) stand where their records put
  them, at their first frame, each a board of its descriptor's sprite at its record's
  scale and mirroring, in its stage's sprites' palette ([its objects](#its-objects)): its lateral its picture's left
  edge from its road's centre in units across; its height its picture's bottom edge over that road, in units up, a
  unit up a screen pixel's height over its width of a unit across (6/7), each at its own road's centre and height: the
  course's where the course takes it and the other road's where it lies apart from it (K, 2026-12-11 and 2026-12-12;
  STAGE 5's 22 more than `PARTED` from the course's, outside where its heights wait); past the road not taken's end
  none does. Its course's report counts those on the road the course does not take (`otherRoad`) and lists those
  standing within the course's road's limits where their road lies apart from it, across or in height (`onCourse`:
  STAGE 1's 33, 2's 8, 4's 39 and 5's 158). A hit has a
  body between the columns its program meets the car between ([its objects](#its-objects), Their hits), within its
  picture's, as the course format holds a solid part: where they reach past its picture (two of STAGE 2's), its body is
  the part within it. As the original meets the car with an object where it draws it, of either road, each has its
  body where it stands, but one of the road the course does not take where that road lies more than `PARTED` apart from
  the course's in height, which the original meets only on the car's road (STAGE 5's 421,908 to 492,700). A standing object of any kind stands so at its first frame, its record's
  descriptor; one its kind's routine moves over the ground is not placed ([its objects](#its-objects), Their kinds).
- **Its pictures between the roads** (flags' bit 11, M 0xE6FC: STAGE 4's 47 of descriptor 0x4464 at road 2's +250
  from 513,816 to 559,816; STAGE 5's 12 of 0x441C from 422,000 to 479,000) stand where their records put them
  as BIG RUN's do ([its pictures between the roads](big-run-road-data.md#its-conversion)), each a
  board of its descriptor's sprite at its record's scale across, stretched down to the two roads' height difference
  there without mixing colors: hanging from the course's road where the other lies lower (STAGE 4's, 1 to 17 m;
  STAGE 5's, 4 to 16.6 m, two at their own size at 422,000),
  standing on it where higher; its height rounded to `FACE_STEP`, 0.5 m, one board a descriptor, scale, height and
  mirroring, named `ciscoheat-<descriptor>-<scale>-face-<centimetres>cm`, and held at `FACE_MOST`, 4 times its
  picture's height at its own scale (none is). Where the two lie at one height it stands at its own size, as the
  original draws it where the two roads' rows meet. It has no body.

## Its objects

Each stage's objects are its main program's records beside its roads (`cisco-heat-objects`), drawn by the board's
zoomed sprites (`jaleco/zoom-sprites`) from four pairs of sprite ROMs (`ch9072.r15` to `.r20`, `.r25` and `.r26`,
4 MiB), each picture a board of its sprite (`jaleco/zoom-boards`):

- **A sprite's tiles** are 16 × 16 pixels at 4 bits, a tile's left 8 columns, 4 bytes a row, before its right 8 (MAME's
  description untangles them so), the left pixel of a byte its high nibble; pen 15 is never drawn, and pen 0 is a
  shadow where the sprite's attribute's bit 12 is set and its palette entry's color 0 where it is not. A zoom of 128
  draws a tile at its size.

- **Their records.** A stage's list (M 0xDAF2: a pointer a stage; M 0xDDFE walks it, drawing those up to 20,000
  positions ahead) holds 16 bytes a record in the order of their positions: position (+0), descriptor (+4, its offset
  into the table at 0x40000), kind (+6's low byte, 0 a picture standing where it is put), lateral (+8), height (+A) and
  flags (+C): road 1 where bit 7 is set, its picture mirrored by bit 8, its pen 0 a shadow by bit 9, its height below
  its road by bit 10, its palette entry bits 0 to 6 and its scale bits 12 to 14.
- **Their pictures.** A descriptor (10 bytes) gives its sprite's size (+4: tiles across less 1 in bits 0 to 3, down in
  bits 4 to 7) and first tile (+6). A sprite is drawn at its distance's zoom (the table at M 0x122272, a word a
  position, its low byte, 128 a tile's own size) times its scale, which its flags pick of 1/2, 5/8, 3/4, 1, 5/4, 3/2,
  7/4 and 15/8 (M 0xE296, the table at 0xE358); the road's pixels a unit at that distance are the table at M 0x109C68's
  word over 32,768, so a sprite's pixel at its own size is 1.992 units at the nearest distance.
- **Their colors.** Each stage loads its sprites' palette from entry 48 on (M 0xED4A to 0xED8E: its list, the table at M
  0xD738's pointer a stage, a count less 1 and an entry's 16 words' offset into the table at M 0x1AB3C for each), 72 to
  79 entries, and its objects of kind 0 take no entry outside them; the entries below, the cars' and the screen's, are
  not read.
- **Their places.** Its sprite's x is its road's centre plus its lateral at the road's scale there, its left edge; its y
  is the road's row less its height at that scale (M 0xE5E6 to 0xE7B2: 0xE8 less their sum), from which the board draws
  its sprites up (MAME's description: its zoomed sprites' y their bottom edge, x their left edge): its height is its
  picture's bottom edge over its road. Read so, the pictures of kind 0 stand on their roads, 83 to 96 % of them in each
  stage at 0, where read from their top edges they would sink 2 to 6 m. Its flags' bit 8 mirrors its picture (M 0xE2D4).
- **Their shadows.** A record's flags' bit 9 sets its sprite's attribute's bit 12 (M 0xE882: `btst #9`, `ori.w #$1000`
  to its color's word, which M 0xE89C writes with its palette entry): its pen 0 a shadow, and where the bit is clear its
  palette entry's color 0. A kind's routine rewrites only the record's bit 8 (M 0x28C0C: `andi.w #$feff`), so the bit
  is each record's own. Where the road covers a sprite the program draws it behind the road with no shadow (M 0xE7CE),
  which a board, standing in front, does not take. Of the standing objects before each stage's end, 663 of 1,351 set
  the bit in STAGE 1, 1,082 of 2,318 in STAGE 2, 1,152 of 2,518 in STAGE 3, 1,430 of 2,302 in STAGE 4 and 948 of
  2,045 in STAGE 5; no picture is drawn both ways. Each picture is a board with pen 0 transparent where its objects
  shade and its palette's color 0 where they do not (`jaleco/zoom-boards`), two boards, the latter's `-unshaded`,
  where they did both (`shadingNames`).
- **Their kinds.** An object whose flags' bit 15 is set runs its kind's routine each frame (M 0xE110 calls M
  0x28A84; the routines' table at M 0x28C2C, a long a kind, `objectMotion`). A routine picks the object's frame, its
  record's descriptor or one 12 bytes on (M 0x28BB6), and may write offsets across, up and along ($f6024, $f6026,
  $f6028), which the draw adds to its place (M 0xE130; across M 0xE5FA, up M 0xE754, along M 0xE216). An object stays
  where its record puts it unless it moves over the ground: its routine, read along the paths it can run, writes its
  offset across or along from other than a table by its frame (M 0x28DF8 and its like: 16 units across on a frame, to
  keep the frame's picture in place), and does not wait for the car to meet it (it reads no `$f0612`, the position of
the record the car last met, M 0xE9BE). So an object that only rises or sinks, one whose routine returns before its
writes, and one that stands until the car meets it stay; each is placed at its first frame. An object whose bit 15 is
clear runs none and stays. Of the records with bit 15 before each stage's end, those moving are the balloons of kinds
0x38, 0x6A and 0x6B (along) and the taxis crossing of kinds 0x5A and 0x5B (across, from 0x2000 positions before the
car): 29 in STAGE 1 and 10 in STAGE 3 ([research](research/cisco-heat.md#its-objects)). What sets off by itself
(`ciscoHeatStarts`) is a movable body as wide as its picture that a vehicle starts ([Points](puffs.md#points)): the
balloons, from where the program draws them (20,000 positions ahead, M 0xDE0A), level towards the car at their
routine's speed, their zoom's low byte over 4 positions a tick (M 0x2978A) taken at the zoom that draws them their
own size, 128: 32 positions a tick; the runners (kinds 0x1C and 0x1D, M 0x296F4), as the car meets their record,
2 units a tick away from the road's centre (M 0x29748), their frames not taken. A tick is 1/30 s (`TICK_SECONDS`). A
  speed along is taken at its speed's reading of a position, 16.2 mm, as its car's own, not at its one scale; where they
  start, at it.
- **Its taxis.** A taxi's two records, kinds 0x5A and 0x5B at one position (its front and back halves, descriptors
  0x56B8 and 0x56C4), are one [crossing car](content-and-gameplay.md#crossing-cars) (`ciscoHeatTaxi`, Stage MO-3): K's
  1975 Nova in GM's Bright Yellow (`CHEVROLET_NOVA_1975`, `bright-yellow`; K, 2026-12-17: the Nova as a yellow taxi,
  no model of its own), standing about the middle of its two halves' pictures. Its routine (M 0x295BA) waits until the
  car's position passes its record's less 0x2000 (`subi.l`, `cmp.l $f3190`), then adds 6 to its offset a tick, kept
  within 0x3FF, drawn across towards the road's centre (less where its record's lateral is not negative): so it
  starts 0x2000 positions before the car, crosses at 6 units a tick and is gone 0x3FF units across, where the
  original's offset wraps back to where it set off. Three: STAGE 1's at 244,500 and STAGE 3's at 243,500 and 263,000.
- **Their hits.** The program meets the car with an object at height 0, of either road where it draws it, between its
  descriptor's columns +0 and +2 at its drawn size, mirrored with its picture, unless its descriptor's +8 is 0 or its
  +0 is its +2 (M 0xE8AE to 0xE964); only the car's road's where STAGE 5's two roads lie apart in height (M 0xE7EE, M
  0xE83C: [research](research/cisco-heat.md#its-objects)): 83 to 96 % of each stage's objects of kind 0. How it meets them is not read.
- **Its puddles.** Descriptors 0x55B0 and 0x55BC, puddles on the road of STAGES 1, 4 and 5, stand on their bottom
  edge and meet the car in the original; by K's table they lie on the ground where the original puts them, with no
  body, so that the car passes over them (K, 2026-12-11; [Pictures from the
  extract](original-road-data.md#pictures-from-the-extract)). They are treads ([Treads](content-and-gameplay.md#treads),
  Stage TR): STAGES 1's and 4's pale ones (p122) WATER, STAGE 5's dark olive ones (p103) OIL. The original meets both
  alike (M 0x70C6, the table at 0x1305CC + 0x19C0, the car's state $28 = 0x20, M 0x18E48): the tire's squeal (0x300) and
  0x30E, the car drawn sliding, and a push of 32 units over 4 frames toward the road's middle, its speed unchanged. The
  push is a script, not copied; the slide comes of the oil's low grip.
- **Shadows at their feet.** The shadows painted at 2 standing pictures' feet are kept, their bodies showing that
  color beside them ([Shadows at the feet](original-road-data.md#shadows-at-the-feet)).

## Its read account

Its report holds its [read account](original-road-data.md#the-read-account) (`account`, `cisco-heat-course`), the sky's
rows' table once and then each table a stage reads, a row a stage (`STAGE n` in its name), its range from the stage's
start to its end ([its conversion](#its-conversion)):

- **The sky's rows** (R2 0x1B80): its 224 rows, each placed in every sky's ramp ([its skies](#its-skies)).
- **Objects** (M 0xDDFE): the stage's records before its end ([its objects](#its-objects)). One of kind 0 is placed
  where its sprite stands on the course; on the street ahead of a right angle where no place beyond the course's limit
  is, or past the road not taken's end, `off-course`; a sprite of nothing but its shadow, `empty`. Those its kind's routine
  moves over the ground are `moving`, but for those that set off by themselves and the taxis, placed (a taxi's two
  records one crossing car).
- **Plane 0's scenes** (M 0xA600) and **plane 1's scenes** (M 0xA1A6): the scenes to the table's end, each placed where
  it starts before the stage's end, `empty` where it clears its plane (its columns 0xFFFFFFFF), `off-course` past the
  end.
- **Plane 0's scenes' steps** (M 0xA804) and **plane 1's** (M 0xA3F8): a scene's steps from its +1A, 8 bytes each (its
  start, rows and rate), its first and each one after starting before the next scene's start or the stage's end. Each
  is placed in its sky, its rises and its rows its plane's moves ([its skies](#its-skies)).
- **The sky's sets** (M 0xED9C, M 0xEF62): its first set and the eight its fade lays, the first and the last placed
  where the screen shows the fade ([its colours](#its-colours): STAGE 5), those between `effect`: the fade's steps, the
  original moving its palette over time, where this game changes its sky by its change; all but the first `effect`
  where the fade lays over layer 0 alone, which the screen does not show (STAGES 1 to 4), and `off-course` where it
  begins past the end.
- **The sky's fade** (M 0xEFF6): where its fade begins, placed where the screen shows it before the end, as its skies'
  change; else `effect` or `off-course`, as its sets.
- **The colour changes** (M 0xF00A): its two lists' records ([its colours](#its-colours)), placed where the car takes
  them before the end, as its colour steps; `off-course` past the end.

Its road colors and its passages are not yet in its account: what draws a deck's ceiling over its road is not yet
found.
