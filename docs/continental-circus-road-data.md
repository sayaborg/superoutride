# CONTINENTAL CIRCUS road data

How CONTINENTAL CIRCUS's ROMs are read (its ROM set, hardware, tables and conversion). The rules every original is
raised by and the parts the originals share are [Original road data](original-road-data.md)'s; the programs' map and
what is open are its [research notes](research/continental-circus.md)'s.

CONTINENTAL CIRCUS's courses are raised from MAME's `contcirc` (Continental Circus (World), Taito, 1987), its parent
set, whose programs are not encrypted. Its hardware and ROM list are MAME's description of the Taito Z system's
`contcirc`.

## CONTINENTAL CIRCUS's ROM set

K's `contcirc.zip` matches MAME's `contcirc` by CRC-32. The conversion reads the main 68000's program pair (its even and
odd bytes from 0), the sub 68000's pair, and the TC0100SCN's tile ROM (`continental-circus-rom`); its things' pictures
the four OBJ ROMs and the spritemap ROM (`continental-circus-sprites`).

## CONTINENTAL CIRCUS's hardware

- **Its tile layers.** The Z system's TC0100SCN ([CHASE H.Q.'s hardware](chase-hq-road-data.md#chase-hqs-hardware)),
  its control word 6 0x28 (M 0x902), so that BG1 is drawn at the bottom, opaque, and BG0 over it, its pen 0
  transparent; each layer 64 × 64 tiles, 512 pixels across, a tile two words, its attribute (its palette line) and its
  code.
- **Its colors.** A palette word is xRGB555, red in bits 10 to 14 as this repository's RGB555 (`xrgb555Of`), where
  CHASE H.Q.'s board holds xBGR555: each board wires its palette chip, the TC0110PCR, its own way.

## Its courses

Eight courses, BRAZIL to JAPAN in the program's order (its names at M 0x46FA), each one lap of a circuit
(`continental-circus-road`).

- **Its streams.** A course is a stream of records in the sub program, the long at S 0x28774 by the course (S 0xC062):
  each record 8 bytes, a word added to a running position, a command and a long argument, acted on as the road passes
  its place through the jump table at S 0xC0C8: a curve, a hill, a thing, a pit lane, a zone of the road's lines, the
  finish, and the loop, which goes on after the record its argument names (S 0xC0D8), so that every lap after the
  first reads the same records.
- **Its lap** (`continentalCircusLap`) is the loop's records from its line, its first record, a zone painting a line
  across the road where the start gantry stands (kind 7, or 2 in MONACO and JAPAN), to the loop, whose running position
  is the lap's length: 1,076,536 positions (FRANCE) to 1,870,427 (BRAZIL).
- **Its curve table** (`curveTable`) is one interval a curve record, of its value and its own length, to the next curve
  record, as a curve holds until the next comes (S 0x2714 to 0x2746), read from the line: the lap's last curve, in
  which the line lies, cut there, its rest the first interval and its start the last. 18 (FRANCE) to 39 (MONACO)
  intervals, values from −200 to +233, a positive value bending the road right (MAME's description of the road chip's
  word 2 with M 0x4E48; not seen on a picture of the original).
- **Its clock.** The speedometer shows the frame's step itself as km/h (M 0x37F0, the sub program setting it to the
  speed word over 32 as it advances the road by it, S 0x670C to 0x6716), its tasks running once a frame (S 0x73E,
  0x538; that none overruns a frame is assumed): a position is 4.6253 mm (`POSITION_METRES`), a lap 4,979 to 8,651 m,
  0.81 to 2.16 times the circuit's length its names list (M 0x46DA).

### Its laps

Each lap is its curve table's by the [plan from a curve table](original-road-data.md#plan-from-a-curve-table), a
circuit's lap: its curve table read from its line, each record an interval of its own length at the clock's position
(`POSITION_METRES`), none stretched, its values negated, as the original's positive value bends the road right where a
plan's turns left; each of its rings turned once round, so that its heading closes and its place need not. JAPAN is a
figure eight, two rings, the rest one (`RINGS`, K, 2026-12-16); its road a racing road's, 12.6 m wide ([Its scale
across](#its-road-across)), its lanes' least radius its two lanes'.

| Course  | Round     | Rings, turn scale (rad a value a metre)                         | Its lap's end from its line | Tightest arc | Pieces; Sections | Crossings within a lap, its passages' heights before the vertical curves |
| ------- | --------- | --------------------------------------------------------------- | --------------------------- | ------------ | ---------------- | ------------------------------------------------------------------------ |
| BRAZIL  | 8,651.3 m | one, 0.0001527                                                  | 1,703.2 m                   | 37.0 m       | 28; 3            | 3: 1.2 m, 40.9 m and 3.3 m apart                                         |
| AMERICA | 6,338.6 m | one, 0.0002958                                                  | 262.3 m                     | 34.1 m       | 25; 3            | none                                                                     |
| FRANCE  | 4,979.3 m | one, 0.0001980                                                  | 171.2 m                     | 37.1 m       | 18; 2            | none                                                                     |
| MONACO  | 6,558.1 m | one, 0.0001953                                                  | 976.8 m                     | 25.6 m       | 39; 2            | 1: 10.2 m apart                                                          |
| GERMANY | 5,502.1 m | one, 0.0002416                                                  | 539.5 m                     | 27.6 m       | 24; 2            | none                                                                     |
| SPAIN   | 7,348.9 m | one, 0.0002067                                                  | 663.2 m                     | 28.6 m       | 34; 3            | 2, at one height                                                         |
| MEXICO  | 5,251.4 m | one, 0.0003165                                                  | 844.0 m                     | 13.6 m       | 30; 5            | 6: one 7.0 m apart, five at one height                                   |
| JAPAN   | 6,274.8 m | left 1,569.8 to 5,301.6 m, 0.0002744; right the rest, 0.0002395 | 439.7 m                     | 23.5 m       | 29; 3            | 5: 20.4 m, none, 2.1 m, 10.9 m and 19.7 m apart                          |

A ring's metres are from its line. Its places are its table's, its tunnels' zones and mouths among them.

### Its heights

Its heights are the main program's 3D road (`continental-circus-heights`), whole hills along a lap: a hill record's shape,
0 to 21, from the table of longs at M 0x784A, its length the long before it and its samples longs, one every 32 positions
(M 0x77E8 to 0x7848, 0x7910 to 0x7988). A hill starts 0x40B positions before its record's place or where the hill
before it ends, the later, so hills queue (1 of MONACO's 8 to 24 of BRAZIL's 42 held back, none of JAPAN's 10); within
it the height is its sample there over its base, the height reached less its first sample, and after it that base less
its first sample again, each shape running from a to −a (`lapHills`, `lapHeight`). Up is the height's negative (M 0x5BC4
to 0x5BE2), a unit of it as many rows at a distance as a lateral unit is columns. Every lap closes, its last hill ending
before its line: they reach 0.99 to 2.38 million units above the line, SPAIN 40,000 below it, the steepest step 81.8
units a position (40.9 in MONACO and JAPAN).

### Its courses laid

`continental-circus-course` raises the eight (`continental-circus-brazil` to `continental-circus-japan`), each named by
its course's name (BRAZIL to JAPAN; the course format admits 21 characters a name, so CONTINENTAL CIRCUS BRAZIL is the
course texts'), each [its lap](#its-laps) laid by [a circuit laid out](original-road-data.md#a-circuit-laid-out) from
its line, cut at its checkpoints and where its road comes near itself. A lap's position lies at its
record's interval's place on the lap as laid ([Places and patterns](original-road-data.md#places-and-patterns)). Its
things stand there ([Its things placed](#its-things-placed)).

- **Its race.** One lap (`LAPS`): the lap's one thing of type 3 sets the goal flag (S 0x2B8A to 0x2BF8), on which the
  main program stops the time (M 0x1E7E). That thing stands where the car starts, 800 positions before the line; the
  course's finish is its line, as every circuit's is. Its checkpoints are its things of type 2 ([Its things
  placed](#its-things-placed)).
- **Its start.** The race stands its own car at running position 0: the stream task sets the pinhole to 0x7BD4 (S
  0xC098), the car 0x42B ahead of it, and lays a record 0x7FFF past its running position (S 0xC0F0). The line's record
  lies at running position 800 in every course (`continentalCircusLap`'s start), so the car stands on its road's centre
  800 positions before the line on the lap as laid, 1.65 m (BRAZIL) to 4.10 m (GERMANY), alone; by [the
  grid](original-road-data.md#the-grid) no nearer the line than 2.50 m (BRAZIL, MONACO, SPAIN and MEXICO moved back so),
  the general form behind it on lanes a and b, its bike grid the general form.
- **Its heights.** Each queue of hills one after another is a rise table ([Profile from a rise
  table](original-road-data.md#profile-from-a-rise-table)), the road level between queues (`lapRises`): the height read
  straight between its samples, a sample's at its first position, so that each sample's grade is its rise to the next
  over its 32 positions, at its middle, level at the queue's ends; each grade at its station on the lap as laid, over
  its positions at the lap's mean position (its length over its positions), so that its grades are the clock's times one
  factor a lap; its runs fitted to its own numbers, its rises in units over a sample, within a unit and a half (the one
  rule of every table fitted, `RUN_UNITS`, K, 2026-12-02), decided exactly on them, each queue level again at its end by
  a change of grade there; the lap not closed in height (K, 2026-12-16), though every lap's hills end before its line.
  One step is replaced (K,
  2026-11-10): in the shapes of 512, 896 and 1,792 samples that hold it (shapes 11 to 20), the step from sample 384, 704
  or 1,408 to the next is twice its neighbours' in the ROM, 81.8 units a position (61.4 in the shapes of 512 samples,
  40.9 in the lower two of each other length), and is laid as the mean of its two neighbours' steps, 40.9 (30.7, 20.5):
  one sample, 0.148 m long, halved all eight courses' heights by the grades' rule. A unit up is 15/14 of a lateral unit
  (`UP`), the road's half width over 0x40000: 25.75 µm. Then each times its factor, f = the lens ratio
  ([Profile from the original's screen](original-road-data.md#profile-from-the-originals-screen)): its eye's focal
  length, a position over a unit up, a position the clock's, its laps being the clock's, over its screen's 224 rows
  (`SCREEN_ROWS`, its 320 columns at 4:3), 0.802 for all eight (K, 2026-12-06). Each departs from its
  tables by at most 0.002 in grade and 0.02 m in height. The [vertical curves](original-road-data.md#vertical-curves)
  then bend its grade changes; the table gives the heights as laid.

| Course  | Runs | Steepest | Highest; lowest |
| ------- | ---- | -------- | --------------- |
| BRAZIL  | 671  | 18.3 %   | +40.9; 0 m      |
| AMERICA | 390  | 16.2 %   | +16.2; 0 m      |
| FRANCE  | 345  | 16.1 %   | +20.8; 0 m      |
| MONACO  | 142  | 9.2 %    | +30.7; 0 m      |
| GERMANY | 178  | 18.2 %   | +20.4; 0 m      |
| SPAIN   | 356  | 18.3 %   | +49.1; −0.8 m   |
| MEXICO  | 415  | 18.3 %   | +33.0; 0 m      |
| JAPAN   | 168  | 9.2 %    | +40.9; 0 m      |

- **Its road across.** Its picture's at its own car's line ([Its road across](#its-road-across)): two lanes, a and b,
  each 6.3 m, either side of P, its road's centre; its body, its two lines and each edge's three bands, each a band
  of `ASPHALT` but its edges' kerb bands, `KERB` ([Kerbs](original-road-data.md#kerbs)); beyond its edges' bands, 7.226 m from P, its ground, the color its edges' pixel 0 gives,
  as far as the course reaches, its material by its colors ([The ground beside the road](original-road-data.md#the-ground-beside-the-road)) to its limits: `GRASS` in BRAZIL, GERMANY
  and JAPAN, `DIRT` in AMERICA, FRANCE, SPAIN and MEXICO, and `ASPHALT` in MONACO by K's table. Its edges take group 0's colors,
  its body and lines group 1's.
- **Its stripes.** Each band and the ground take their bank's color by their place ([Its road's
  colors](#its-roads-colors)): the color most of the banks' period, 2048 positions, takes is the band's, the rest the
  road's surface's Strips, a period's parts repeated over the lap at the clock's position (9.47 m a period). A place's bank is that of its running position 0x7FFF on, the line's 0x831F, the race's first
  lap's (the original's lap is no whole number of periods, so each later lap
  shifts its stripes).
- **Its zones.** Each a place's colors over its stretch ([Its zones](#its-zones)).
- **Its pit lanes.** Each road B beside road A as two roads, not driven ([Its pit lanes](#its-pit-lanes)).
- **Its limits.** Its program's ([The ground beside the road](original-road-data.md#the-ground-beside-the-road)): the
  road task holds the car's x within ±0x3C000 (S 0x2856 to 0x287A, the bound on its pit lanes' side widened by the
  pit lane's word, 0 on open road, which is not laid, as a pit lane is not driven), x moving the road's k-th line from the screen's bottom by (0x86 − k) × x / 0x10000 pixels (S 0x26A8
  to 0x26EC, 0x2770 to 0x279C), its own car's line the first past the 40 near lines (`carLimit`): 0x10000 of x is 94
  pixels there, its own car's width, and its limits lie 352.5 pixels, 9.06 m, either side of P (that its car's line is
  the first far line is read from the lines' counts, not confirmed). Where an arc's inside is too tight for them, the
  format clips them at the plan's clearance: MONACO's c15 (10.85 m) its left one to 6.84 m, the least, and others in
  MONACO, SPAIN and MEXICO to 7.47 m to 8.83 m.
- **Its sky.** Its own ([Its skies](#its-skies)), at its pixels' aspect, 15/14.

## Its road across

Its road A as the TC0150ROD draws it at its own car's line (`continental-circus-road-picture`), CHASE H.Q.'s road chip
([Its road across](chase-hq-road-data.md#its-road-across)):

- **Its line.** The main program gives each line of the road its distance and its half width in pixels, the half width
  also its road ROM tile (the tables at M 0x53A6 and M 0xD1F0, read at M 0x4E06 to 0x4E96), their product 0x40000
  lateral units: at its own car's line, 0x42B positions ahead of the picture's pinhole (S 0x2C08), line 95, the half
  width is 245 pixels.
- **Its scale across** is a racing road's ([Length and time](original-road-data.md#4-length-and-time); K, 2026-12-08):
  its track, its road between its edges' kerbs there, its half width either side, 490 pixels, is 3.5 lanes, 12.6 m
  (`TRACK_LANES`), so a pixel there is 25.7 mm. Drawn there at zoom 0x7F, the road's own scale at that line (the
  things' zoom by S 0x7316), the car seen from behind at the start is 94 colored columns wide (the sub program's race
  record for a car not turning, S 0x4A78, sprite 0x2E; research), 2.42 m at this scale (the measurement taken where
  the line crosses the car's rear wheels' axle; not confirmed against the original's screen).
- **Its picture.** Tile 245's body line holds two lines of its pen 3, 0.21 m wide about ±2.14 m, three painted lanes;
  each edge's line holds bands of pens 3, 2 and 1 outward from the half width, 0.10, 0.13 and 0.69 m, 0.93 m in all,
  the ground beyond. Its three painted lanes are two lanes, each half the road, 6.3 m, its lines Strips (K,
  2026-11-05).

### Its road's colors

Its road's colors are the TC0150ROD's palette entries from 0xC00 (`continental-circus-road-colors`; MAME's description of
the chip for this board's road, its palette bank 3 by the byte the main program writes at 0x90001): a road pixel p of a
line's bank and a part's group B is entry 0xC00 + 0x40 × bank + 0x10 × B + 1 + ((p − 1) & 3), pixel 0 its fourth, the
ground beside an edge.

- **The banks' colors.** The palette task (M 0x6E4A) writes 12 banks, from 0xC01 by 0x40 (M 0x6EE8 to 0x6F46, its runs
  0x10 entries apart, M 0x74F6 to 0x7528): B 0, the edges and the ground, the course's own words (its 16 at M 0xC5A0 +
  16 × the course + 12) by the bank's offsets at M 0xD090; B 1, the body, and B 3 fixed words at M 0xD0F0, every
  course's; B 2 the course's words 0x10 bytes past B 0's, its dimmer kerbs. Open road draws its edges in B 0 and its
  body in B 1 (S 0x26EE to 0x26FA); a zone moves a part to B 2 or B 3 ([Its zones](#its-zones)). The colors are set once at a race's start; the
  rain's darker ones are not drawn, as its skies' are not.
- **The banks along the road.** A line's bank is the table of 512 words at M 0x4EC4 by its place over 4 (M 0x4E68 to
  0x4E74), fixed to the road, a period of 2048 positions (9.47 m): in each quarter 24 positions of a bank, 24 of the
  next and 464 of the third. So the kerb's three bands change color every 512 positions (2.37 m), each 24 positions
  (0.11 m) after the band inside it; the ground changes shade every 1024 (4.74 m); and the body's lines are dashes of
  1024 positions with gaps of 1024, the asphalt a shade lighter under the dashes.

### Its zones

A zone (command 5, S 0xC28A) gives a line's parts other words over its stretch (`continental-circus-zones`):

- **Its stretch.** Its argument's high word is its kind and its low word its length; it lies from its record's place, its
  running position + 0x7FFF as a thing's, its length on (S 0xC28E to 0xC2C4). One that starts within the last one, by
  its end, extends that one to its own end, its kind kept (S 0xC29E to 0xC2A8): MONACO's five zones of its tunnel are
  one, 0x8003's.
- **Its words.** The sub's task S 0x2E3C gives each line within a zone's stretch (from its end's line to its start's by
  the distance table at S 0x20000) the words its kind's handler sets: the handler is the word at S 0x3092 + twice the
  kind, from S 0x3092, the kind doubled as a word, so that its bit 15 drops (S 0x3088 to 0x308E; 0x8003 acts as 3 and
  0x8007 as 7, their side pieces [its bands](#its-bands)). Each handler, up to S 0x30EE, is `move.w` or `clr.w` of the line
  buffer's 0x1800, the left edge's word, 0x1802, the body's, or 0x1804, the right edge's (road A's words 0, 2 and 1, M
  0x4E5C, 0x4E80, 0x4E84); a part it does not set keeps open road's, 0x8000 at either edge and 0xA800 the body (S
  0x26EE to 0x26FA). A word's group is its bits 11 and 12, and an edge draws the ground beyond it only where its bit 15
  is set (MAME's description of the chip). So kind 0 changes nothing; 2 moves the body to B 3; 3 the body to B 3 and
  the right edge to B 2; 6 the body to B 3 and the left edge to B 2 (no course uses it); 7 the body to B 3 and both
  edges to B 2 (the left with its priority bit, not drawn here); and 1, 4 and 5 clear the right, the left and both
  edges' words, their kerbs in B 0 and no ground beyond them.
- **Its colors.** A place's colors ([Sky baking](original-road-data.md#sky-baking)), at once at its ends: from its
  start's station to its end's on the lap as laid ([Places and patterns](original-road-data.md#places-and-patterns)),
  each part whose word it changes in its word's group by its place, as open road's stripes are, the color most of its
  stretch takes over it and the rest over their parts: its bands, and beyond an edge the ground its pixel 0 gives
  (black in MONACO's and JAPAN's B 2). A part whose colors are open road's is not laid again. That kind 7's and
  0x8007's dark road is a shadow is not confirmed.
- **Where it draws no ground.** Beyond an edge whose word draws no ground (JAPAN's kind 5, both edges) lies BG0's
  fill's color, unstriped, as far as the course reaches (K, 2026-11-10). The road chip draws nothing there, so the tile
  layers behind it show (MAME's description of the board's order), and under its band BG0, drawn over BG1, is one tile
  of one pen: before BG0's band the sky's setup writes tile 0x257, all of its pen 1, in line 0xD1 over BG0's rows 13
  to 44 (M 0x76E4 to 0x770E; `continentalCircusFill`), so palette entry 0xD11, which the road's colors write: bank 4's
  B 1's first, that bank's asphalt, every course's, a grey of 18/31. On level road the fill lies from 4 rows below the
  road's first line to 219 below it, past the screen's last line, 105 below. Its material is the course's ground's:
  the zones' slots are read by the stream task's handler and the zone task alone (S 0xC28A, 0x2E3C, read statically),
  so the program treats its car there as on its open ground. BG0's band and BG1's pictures, which lie over a zone's
  far lines where a hill moves BG0's rows against the road's ([Its skies](#its-skies)), are not drawn there, nor the
  rain's darker grey. That the screen shows the fill there is read from the layers' order and rows; no picture of the
  original was compared (not confirmed).

| Course  | Its zones: kind, metres from the line (length)                         |
| ------- | ---------------------------------------------------------------------- |
| BRAZIL  | 7: 0 (0.20), 1,668.5 (0.24), 3,167.5 (0.24)                            |
| AMERICA | 7: 0 (0.37), 1,076.6 (0.37), 2,898.6 (0.38)                            |
| FRANCE  | 7: 0 (0.34), 1,415.1 (0.32)                                            |
| MONACO  | 2: 0 (0.21), 1,900.0 (0.24); 0x8003, its tunnel: 1,496.4 (371.2)       |
| GERMANY | 7: 0 (0.49), 2,613.6 (0.58)                                            |
| SPAIN   | 7: 0 (0.21), 1,975.7 (0.21)                                            |
| MEXICO  | 7: 0 (0.29), 1,720.3 (0.28)                                            |
| JAPAN   | 2: 0 (0.42), 2,078.1 (0.46); 0x8007: 2,431.9 (44.7); 5: 4,853.4 (72.9) |

Each lap's first, at 0, is its line; a line's 96 positions lie 0.20 to 0.58 m as laid, as its interval's place is laid.

### Its pit lanes

A pit lane (command 3, S 0xC25E) is road B, the TC0150ROD's second road, drawn beside road A as [two
roads](original-road-data.md#two-roads) where the original draws it and not driven, of no material, as this game has no
damage to mend there (K, 2026-11-06) (`continental-circus-pit-lanes`):

- **Its stretch.** Its record starts the task S 0x119CA, which starts its profile at the picture's pinhole + 0x7D02 (S
  0x119CE to 0x119D8), the pinhole at the record's running position, as in the limit of a slow car (a faster car starts
  it up to its frame's step later), so at its record's place less 0x2FD; it ends as the pinhole passes 0x14D03 past that
  (S 0x119E4), its nearest line (0x2FC, the distances at S 0x3102) then at the profile's last position. So it lies over
  0x15000 positions (86,016) from its start, from its start's station to its end's on the lap as laid. None crosses the
  line or holds a zone. Every line writes road B, which with no pit lane lies under road A's left half, its outer edge
  on road A's, and is not drawn.
- **Its place.** Each line's road B word (its line buffer's +4) is the long at S 0x11A98 by (the line's place − the
  start) over 32, of 2,688, over the line's distance, 0 outside them (S 0x119DC to 0x11A34): lateral units, 0 to
  550,000. The main program writes road B's word 2 as road A's with that word and w / 2 added and its half width w / 2,
  w road A's half width there (M 0x4E40 to 0x4E56, 0x4E9A to 0x4EA6): its centre lies its half width and its profile
  from road A's, under road A at its ends and 16.37 m from P at most, on the side whose word 2 is the greater, the left
  by MAME's description, as the curves' sign is, and the side on which the road
  task widens its car's bound (S 0x285C; not seen on a picture of the original). Its centre is a Boundary through every
  fourth sample at its first position, read straight between as its heights are (`KNOT_SAMPLES`: 673 knots, within the
  format's 1,024 a Boundary), departing from its samples read straight between by 0.8 mm at most; a lateral unit is the
  road's half width over 0x40000.
- **Its picture.** Its tile w + 0x200 (M 0x4EAA) at its own car's line, its pixels at its half width's share: its
  half width 3.15 m, its body pen 0 (a body draws its pen 0, MAME's description) with two lines of pen 2 from 0.648 to
  0.713 of its half width (2.04 to 2.25 m) either side of its centre; its edges' bands road A's, outward from its
  half width.
- **Its colors.** Its edges' words carry no attributes, B 0, and draw no ground beyond them; its body's 0x8800, B 1 (M
  0x4E60): each piece in its group's colors by its place as road A's, a place's colors over its stretch, at once at
  its ends, as [its zones](#its-zones) are.
- **Its order.** Road A's body word carries its priority bit (0xA800) and road B's words none, so that road A's body
  with its lines lies over road B, road B's edges over road A's edges, road A's at a tie (`tc0150rodLevels`, MAME's
  description; not seen on a picture of the original): each piece of road B's picture where it shows (`shownPieces`)
  is a Strip between its sides, on road A's edges or road B's Boundary, cut where the arrangement changes.

| Course  | Its pit lanes, metres from the line                    |
| ------- | ------------------------------------------------------ |
| BRAZIL  | 549.7 to 815.2, 1,957.3 to 2,171.4, 3,341.2 to 3,578.1 |
| AMERICA | 1,104.5 to 1,430.0, 3,768.3 to 4,098.5                 |
| FRANCE  | 577.0 to 887.1, 1,654.0 to 1,933.0                     |
| MONACO  | 1,939.9 to 2,152.0                                     |
| GERMANY | 1,806.4 to 2,324.8, 4,714.8 to 5,199.4                 |
| SPAIN   | 718.2 to 898.3, 2,516.9 to 2,699.7                     |
| MEXICO  | 1,444.3 to 1,673.8                                     |
| JAPAN   | 1,636.9 to 2,000.9                                     |

## Its skies

CONTINENTAL CIRCUS's sky is three bands on its two tile layers ([research notes](research/continental-circus.md#the-sky)),
each course its own, set once at the race's start and not changed along it (`continental-circus-backgrounds`):

- **The bands.** Each band is a picture of 32 columns of tiles, 256 pixels, its tile codes row by row, a code with bit
  15 set repeated (M 0x3E7C), drawn twice across its tilemap so that it repeats every 256 pixels; a course's three
  pictures from its 16 bytes at M 0xDE92 (M 0x7590 to 0x77D0). BG1's upper picture, the clouds, is 12 rows in palette
  line 0; BG1's lower picture, the landscape, 10 rows below it in line 1; BG0's band, towns and trees, 5 rows in line 2,
  over the lower picture's rows 8 to 47. A picture's run may pass its row's end: its copy at column 0 shows its codes in
  turn, row by row, as read here, and its copy at column 32 shows up to 19 tiles of the row below at its start, which
  are not drawn.
- **Their turns.** The original keeps no heading: a band turns its rate × the curve × the distance over 16,384 pixels
  (S 0x280E to 0x2916), its laps turning the sky 262 to 543 pixels. The upper picture's rows turn faster the higher they
  lie, 1/64 of the rate a row from its bottom row up, in strips whose bounds a course's table gives (S 0x2652): one row
  each in SPAIN, else 3 to 6 strips, from 1 to 2.5 times the bottom strip's turn. The lower picture turns 1.375 times as
  fast as the clouds' bottom strip and BG0's band 1.625 times. These rates are not laid (K, 2026-11-10): the sky turns
  exactly with the car's heading, every band alike. Each picture is a band, the clouds' not cut into strips, 256
  pixels, six copies a turn (1,536 pixels, `SKY_TURN`) at 0.979 its size across and down
  ([Sky baking](original-road-data.md#sky-baking)), its rows also at its pixels' aspect.
- **Their rows.** On level road the road's first line lies at BG1's row 142 and BG0's row 140 (M 0x52E6, 0x5316, the
  road from the TC0150ROD's line 116, which is not confirmed): the clouds' 96 rows from 142 to 47 rows above it, the
  lower picture from 46 above it to 33 rows below it and BG0's band from 36 above it to 3 below. Where no band lies
  above the horizon, above the clouds too, the cleared tile's color in line 0; below it the [farthest ground's
  color](original-road-data.md#the-color-below-a-skys-horizon).
- **Their colors.** A course's three lines from its 16 bytes at M 0xC5A0 (M 0x6E4A to 0x6ED6), its dry colors; the
  rain's and the lightning's, which the original fades in at random times, are not drawn.
- **Their facing.** Every band's middle, its column at the screen's middle at the start's heading, the line's, is its
  column 0 (`SKY_MIDDLE`; an estimate, not confirmed: where the road vanishes on the original's
  screen at the start is not read, nor BG0's scroll at a race's start, which a run of both programs to a race's start
  would confirm). A turn of whole pictures wraps; a picture's last column does not continue into its
  first as read (the clouds' differ in 32 to 71 of their 96 rows, neighbouring columns in 80 at most), so each layer
  shows its picture's edge every 256 pixels, six a turn, one at the camera's centre at the start. The original's screen
  shows that edge too: its tilemap holds a picture's copies side by side, at columns 0 and 32, and repeats after its 512
  pixels, and its screen's 320 columns are wider than a picture, so one edge or two always lie on it, in the clouds each
  strip's at its own scroll (not seen on a picture of the original; where the edges lie on its screen at the start is
  not read).

## Its things

A thing record (command 2, 4 or 7) names a description in the sub program. The stream task copies it into a slot of 32
bytes of the list at 0x82D6E, and its pieces into the sprite list from 0x822B8, 16 bytes a piece and 60 pieces at most
(S 0xC112 to 0xC19C); the slot task (S 0x2A1A) draws every slot each frame by its type and hits its own car as it
passes; S 0x2490 merges the lists into the sprites, nearest first ([research notes](research/continental-circus.md#things)).
Its pictures are read as follows (`continental-circus-sprites`, `continental-circus-things`, `continental-circus-boards`).

- **Its sprites.** The Z system's ([CHASE H.Q.'s hardware](chase-hq-road-data.md#chase-hqs-hardware)), on this board of
  chunks 16 × 8 pixels: a sprite is 8 × 16 chunks, 128 × 128 pixels at its full size, its chunks the 128 words of the
  spritemap ROM (b33-07.64) from 128 × its code, its tiles 64 bytes from the four OBJ ROMs, each a 16-bit word of every
  8 bytes, b33-06 the first (MAME's description). Its colors are the palette lines the main program loads at its start
  (entries 0 to 0xBFF from the table at M 0xAD70, M 0xEC8), the start's lamps' line 0x93 among them read as its lamps
  off: M 0x10D6 loads that line (entries 0x930 to 0x93F) again from its table at M 0x112A each time the lamps' word $5AE
  changes, which the sub program sets to 0 before the start (S 0x1BD6, S 0x1CA4) and then to 1, 2 and 3 a sound and some
  frames apart (S 0x9148 to 0x9180), the left, the middle and the right lamp lit; both programs start the race when it is
  3 (M 0x345E, S 0x934E). The line is held at state 0's, all three lamps off, the same as the palette's own line (K,
  2026-12-05: a start's signal stands with its lamps off). The other colors it writes after,
  its own car's wheels' among them (M 0x1052), are not taken, as colors that move are held at the start's.
- **A description** (S 0xC112 to 0xC184): a word, its type; four longs, its lateral and its height (lateral units, the
  road's half width 0x40000, up negative) and the upper and lower bounds of the car's x it hits; a word of flags, bit
  14 its sprites' flip across and, on a side face, bit 15 the road over it (S 0x6D6A); its columns and rows less one;
  its pieces' count, their product; and its pieces, two words each, its sprite (0 none, S 0x2508) and its palette line,
  the second word's high byte, row by row from its top left. A piece's pair goes to both of the sprite lists the frames
  alternate between (S 0xC174 to 0xC180); command 7's second pairs are not read in a race (S 0xC21A).
- **Its pieces at their full size.** A piece's zoom is its distance's line's (the bytes at S 0x20000, the words at S
  0x7316), 0x7F at its own car's line (`CAR_DISTANCE`) alone, where a lateral or a height over that distance is a
  pixel, 25.7 mm. A thing of type 1 or above is its grid scaled on both axes, its top left piece's middle at its
  lateral and height (half the zoom left and down, S 0x6C42 and 0x6B8C), its columns and rows the zoom and a pixel
  apart, a sprite's 128 pixels at its full size (S 0x6CBE, 0x6CCA); the half pixel by which the program's half of 0x7F
  falls short, and the chips' line offsets, are aside (not confirmed: MAME's offsets of 5 and −3 would draw each piece
  a row lower). A side face (type 0) is three columns 0x80 pixels apart on the screen whatever its distance, at their
  full width and their height scaled, from its lateral outward, on the left three columns less (S 0x6CE0 to 0x6DCC);
  a ceiling (type −1) is three columns so, at their full size on both axes, its top at its height (S 0x6DCE to
  0x6EAA). The sprite list's first entry is drawn over those after it, so a description's first piece over the rest
  and a station's first record's over those after it.
- **Its types.** Its hit is by the jump table at S 0x2B4A: 1 a thing; 2 a checkpoint, setting bit 0 of 0x84564, on
  which S 0x115C adds 0x12C to the word 0x8458A; 3 the goal ([Its race](#its-courses-laid)); 5 and 6 a tunnel's start
  and end, setting and clearing bit 3 of 0x845B0 with their sounds (S 0x2C1A, 0x2CB4); each of these then hit as 1; 0
  a side face, hit as 1; −1 a ceiling, not hit. No course places a type 4.
- **Its hit.** While a slot lies within 0x100 positions of the car (S 0x2B2A to 0x2B36), its own car hits it where its
  x lies above the lower bound and up to the upper (S 0x2D60 to 0x2D6A), once, both bounds then 0x1F4280 (S 0x2D84).
  The car's x moves the road right ([Its limits](#its-courses-laid)), so the car's lateral is its x's negative, 94
  pixels a 0x10000 at its line (`xPixels`): the range of the car's centre, as wide as the thing, not its car's width
  more (the goal's three barrels' 408 pixels, their cells' 384). A range wholly beyond the car's limits hits nothing.
- **Its pictures.** A description is one picture, its pieces drawn as one unit at one point, its base point its
  point. Of the descriptions a station puts out, the records of one running position read at once, a floating one
  and those it touches are one thing ([Things of several pieces](original-road-data.md#things-of-several-pieces);
  `stationThings`), its base point the middle of its outer edges; a side face and a ceiling are bands, not among them
  ([Its bands](#its-bands); `continentalCircusBoards`: `contcirc-<the description's address, five hex digits>`, and a joined thing
  `contcirc-joined-<the address of the description drawn first>`, `-2` and on from its second arrangement so named).

Its laps place 3,920 descriptions (3,853 of command 2, 59 of command 4 within the pit lanes and 8 of command 7) at 3,382
stations, 157 distinct: 142 of type 1, 7 side faces, 2 ceilings, 2 each of types 5 and 6 and one each of 2 and 3, of 6
pieces at most; 92 hit within the car's limits, 2,700 placements. The 7 side faces' placements and the 31 ceilings'
are bands, and JAPAN's bridge's 4 descriptions with them ([Its bands](#its-bands), [Its ceiling](#its-ceiling)); one description (JAPAN's tunnel's end, 0x312AA) draws nothing. A
description floats where its sprites' cells' lowest edge lies a pixel or more above the ground, not by its colored rows (K, 2026-12-12): 18 do, their cells 16 or 128 pixels up. Standing descriptions whose
colored pixels meet side by side or one above the other and lie on none of each other's are one thing its original
drew in parts (`meetAtEdges`, K, 2026-12-12): only the CHECK POINT's halves, 0x280BE and 0x280F8, meeting along 12
pixels. So 18 things join 52 placements, 8 of four descriptions, the start gantry, each course's own banner over its
line, and 10 of two, the CHECK POINT; its laps draw 140 pictures, 130 descriptions alone and 10 joined, of 22 colors at
most (`joinedColors`). A description whose cells stand on the ground stands on its lowest colored row (K, 2026-12-12).
The shadows painted at 34 standing pictures' feet are taken, and 30 kept, their bodies showing that color beside them
([Shadows at the feet](original-road-data.md#shadows-at-the-feet)).

### Its things placed

`continental-circus-course` places each lap's things but its bands, its side faces, ceilings and JAPAN's bridge, which
are [its bands](#its-bands), and the description that draws nothing (JAPAN's tunnel's
end, 0x312AA):

- **Its place.** Each station's descriptions, the records of one running position (commands 2, 4 and 7), at its
  station on the lap as laid ([Places and patterns](original-road-data.md#places-and-patterns)), the station's
  things each one picture (`stationThings`, `continentalCircusBoards`): a description alone at its lateral and height,
  a joined thing at its first description's and the middle of its outer edges from that description's point as laid at
  its full size. A lateral unit is the road's half width over 0x40000, 24.03 µm, right positive, and a unit of height
  15/14 of it, up negative, as its heights' (`UP`); its picture stands on the ground where a piece reaches it, else
  floats at its bottom edge's height.
- **Its pit lanes' things.** A record of command 4 lies within its lap's pit lanes ([Its pit lanes](#its-pit-lanes));
  the original puts its thing out only while the word 0x84590 is set (S 0xC27E), which the study reads as its car's
  damage (not confirmed). They are placed whatever that word (this game has no
  damage, so the other reading places none). Each stands 22.0 m left of P, beyond the pit lane's edge, and hits nothing
  the car can reach, so it has no body.
- **Its bodies.** A thing whose description hits its own car has a body ([Chosen
  lines](original-road-data.md#chosen-lines)): of each such description a part, the range of the car's centre it hits
  ([Its hit](#its-things)), which does not hold the car's width, at most that description's picture's colored columns
  (K, 2026-11-06), its middle from the picture's point. Every type but a ceiling hits so: a thing (1), a checkpoint (2),
  the goal (3) and a tunnel's start and end (5, 6), each then as a thing. None lies across the road: the checkpoint's
  parts are its posts (5.01 to 7.01 m either side of P), the innermost of any, the goal's its three barrels on the right
  (from 8.00 m), MONACO's tunnel's ends their mouths' left sides (from 6.56 m). Joined things have two parts at most.
  A thing hit while its car's slow crash is under way (bit 2 of 0x83572) is drawn no more (S 0x2DA6 to 0x2DC2); every
  thing otherwise stands where it is hit, so each keeps its body as a fixed thing.
- **Its checkpoints.** Each station holding a description of type 2 is a checkpoint gate at that station, its id the
  course's and `-CP1` and on in order, as [the rule](original-road-data.md#9-sections-gates-limits-of-admission) places
  an original's checkpoints (the original sets its flag once the thing lies within 0x100 positions, 1.2 m, of its car, S
  0x2B2A to 0x2B36 and 0x2D54, at any lateral). Each stands on a zone's line across the road (7, or 2 in MONACO and
  JAPAN, [Its zones](#its-zones)) under its banner. Its time is the course's time budgets'; the 0x12C the program then
  adds to the word 0x8458A (S 0x11CC), which the study reads as 30.0 s in tenths, is not taken (an estimate, not
  confirmed as time: a run of both programs past a checkpoint, the shown time read beside that word, would confirm it).
  The lap is cut at each ([A circuit laid out](original-road-data.md#a-circuit-laid-out)).

| Course  | Descriptions placed | Pictures placed (distinct) | With a body | Checkpoints, metres from the line |
| ------- | ------------------- | -------------------------- | ----------- | --------------------------------- |
| BRAZIL  | 520                 | 515 (38)                   | 375         | 1,668.5, 3,167.5                  |
| AMERICA | 528                 | 523 (39)                   | 380         | 1,076.6, 2,898.6                  |
| FRANCE  | 737                 | 733 (33)                   | 427         | 1,415.1                           |
| MONACO  | 415                 | 411 (45)                   | 387         | 1,900.0                           |
| GERMANY | 369                 | 365 (46)                   | 214         | 2,613.6                           |
| SPAIN   | 575                 | 571 (42)                   | 391         | 1,975.7                           |
| MEXICO  | 370                 | 366 (38)                   | 263         | 1,720.3                           |
| JAPAN   | 363                 | 359 (42)                   | 239         | 2,078.1                           |

So its laps place 3,877 descriptions, 59 of them its pit lanes', as 3,843 pictures, 52 descriptions joined into 18
things, of 140 pictures in all; 2,676 have a body, of 2,694 parts.

### Its bands

`continental-circus-course` lays the bands its original draws fixed on the screen as [the strips'
rule](original-road-data.md#strips) lays them (K, 2026-11-06), each its pieces drawn once at their full size as a
thing's are, its picture, and beyond its edges its band, the piece the original repeats, 128 pixels, a board extending
outward, all on one grid (`continentalCircusBands`, `bandBoards`), its base point and body a thing's ([Its
things](#its-things)), at its station on the lap as laid. A board stands where its bottom edge meets the ground,
else lies at that edge's height as the program holds it, below the ground where it reaches there, its part below standing
at its depth so that the nearer road hides it, as the original draws the road over a side face of flag bit 15 (S
0x6D6A). Each is one image, `contcirc-<address>`, continuing outward on its sides.

- **Side faces** (type 0, S 0x6CE0: three columns 0x80 pixels apart on the screen, at their full width and their height
  scaled, from their lateral outward, on the left 0x180 further left) are looping strips as they are (K, 2026-11-06):
  its picture its three columns from its lateral outward, its band beyond its outer edge alone, its outer column
  unmirrored. A side face hits as a thing (S 0x2B4A), so its picture has its body, its hit within its colored columns
  ([Chosen lines](original-road-data.md#chosen-lines)), where its car can reach it, within its own columns (its band
  beyond them, its continuation, has none).
- **A zone's side face.** For a zone of the kind its `cmpi.w` names, 0x8003 (S 0x2F28), the zone task (S 0x2E3C) draws a
  side face (S 0x6CE0) of its own sprite, palette line, lateral and height (S 0x2F3E to 0x2F78), with no flags and no
  hit, at the distance of its zone's end from the car, held at most a record's reach, and 0x3E8 positions nearer where
  that end lies within a nearer range (S 0x2EA2, 0x2EF6, 0x2F84 to 0x2F90). It is laid as a side face at each of the
  lap's thing stations within its zone before that range, where the original draws it at its farthest ahead of the car
  throughout its zone, and at its zone's end less 0x3E8 positions, where the original draws it over that nearer range,
  `contcirc-zone-8003` (K, 2026-12-21): MONACO's tunnel's inner wall, black from 7.39 m right of P outward, closed at
  every distance as the original's is (MAME, Stage WC).
- **No tunnel.** MONACO's tunnel and JAPAN's bridge keep the sky (K, 2026-12-05): the sub program sets bit 3 of
  0x845B0 at a tunnel's start (S 0x2C1A) and clears it at its end (S 0x2CB4), each with its sound, and the display reads
  it once, at S 0x5922 (`btst #3`), to leave out four sprites of code 0x42A while it is set; the main program, which
  writes the sky, never reads it. Neither is a [tunnel](original-road-data.md#tunnels): the sky is not changed, and
  each thing and band of either (its starts and ends, its side faces and ceilings) is laid once, at its station.
- **A tunnel's mouth's ceiling** (type −1, S 0x6DCE: three columns 0x80 pixels apart on the screen at their full size
  on both axes, its top at its height, never hit), the one at its tunnel's start (type 5), is its mouth's face, a band
  across the road at the original's height (K, 2026-11-06): its picture its three columns from its lateral rightward,
  its band beyond its right edge alone, its outer column unmirrored, with no body: the original draws its columns
  rightward whatever its side (S 0x6E28 to 0x6E92, x its lateral over its distance plus 0x9F, held at −0x7F at least,
  each column 0x80 to the right of the last), so nothing of it lies left of its lateral (K, 2026-12-05). It continues up
  beyond its top too, as every ceiling does ([Its ceiling](#its-ceiling)).
- **JAPAN's bridge** is no roof (K, 2026-11-06): the original draws its span, the zone 0x8007's side pieces (S 0x2FAA to
  0x307A, `zoneSidePieces`), as the full screen's width of its sprite 0x1BD in two rows, every pen 6, black in line
  0xA7, between the rows of its zone's ends, each the road's row there lifted twice its sprite's zoom (S 0x7316, at most
  0x7F) and 10 rows more. Those rows follow the road's from frame to frame and hold no height of their own, so its span
  is laid as a ceiling across the road (`contcirc-zone-8007`), its six sprites about P and its band beyond each edge,
  its bottom at the top of the walls at its tunnel's start (7.02 m), at the stations of its tunnel's start and end,
  where the mouth's walls stand (K, 2026-12-09). Its face, the descriptions of its tunnel's start's station (type 5)
  whose thing spans the road's centre, with that station's two side faces, is one band across the road
  (`contcirc-joined-31250`), its two edges and its span between them: its pieces drawn once, the side faces drawn over
  the face as the sprite list draws them, its bands the right side face's outer column and its mirror. It is laid once,
  at its station, as the ROM places it (K, 2026-12-05), with its body, its side faces' hits; its far edge is the side
  faces the original draws at its tunnel's end (type 6). The things under it (0x3126E, 0x3128C, their lamps, 8.2 m
  either side of P) stand within its walls, beyond its opening, with their bodies.

| Course | Band                                          | Metres from the line |
| ------ | --------------------------------------------- | -------------------- |
| MONACO | ceiling 0x29C1E, its tunnel's mouth           | 1,495.9              |
| MONACO | side face 0x29C44, its tunnel's mouth         | 1,495.9              |
| MONACO | zone 0x8003's side face, each of its stations | to 1,865.1           |
| JAPAN  | its bridge                                    | 2,428.9              |
| JAPAN  | zone 0x8007's side pieces, its span           | 2,428.9 and 2,468.6  |
| JAPAN  | side faces 0x312C8, 0x312FA, its far edge     | 2,468.6              |
| JAPAN  | side faces 0x3132C, 0x3135E                   | 4,934.4              |

The mouth's ceiling floats 5.27 m up, from 9.85 m left of P. The side faces stand 7.39 m from P, the bridge's far
edge's a pixel (0.04 m) lower, but JAPAN's on its crossing road (0x3132C, 0x3135E, flag bit 15), which reach from
0.2 m above the road to 6.83 m below it and hit nothing its car can reach; the others hit from 7.39 m, within the car's
limits (9.06 m). That the bands keep no width or period on the screen however near, as the original's do, is the replacement [the
rule](original-road-data.md#strips) names.

### Its ceiling

A ceiling (type −1) is a band at its station, as the mouth's is ([Its bands](#its-bands)), that continues up beyond its
top as well as rightward (K, 2026-12-21): the original draws its ceilings unscaled, one over the next, so its black
has no gap; a nearer board continuing up covers every farther one above its bottom edge, so no sky shows between them,
and their left edges step board by board as the original's do. MONACO lays 31, a record each 5,000 positions (23.1 m on
the lap as laid, the stations of its tunnel's posts 0x29C76 and lamps 0x29CBE): the mouth's grey face 0x29C1E at its
tunnel's start and 30 of 0x29C98, black, after it, all 9.85 m left of P, their bottom edges 5.27 m up. No other course
of this original lays a ceiling of type −1, a type of its own program; JAPAN's bridge's span (the zone 0x8007's side
pieces) is drawn by the zone task between its ends' rows and stays a band. The original's grey face shows the sky above
it from outside, as its pictures are unscaled; continuing up, ours shows its own grey there.

## Its read account

Its report's [read account](original-road-data.md#the-read-account) (`continental-circus-account`) holds these
tables, each a row summed over the eight courses:

- **Things** (S 0xC112): the thing records (commands 2, 4 and 7) of each lap and those its stream holds before its
  line, from its start to the record the loop names (S 0xC0D8), which the race's first lap alone reads. A station's
  record is placed where its course lays its description there, alone, joined or a band ([Its bands](#its-bands)); a
  description of no piece and no band is `empty`. A record before its line is placed where its course lays, at the
  place its running position less the line's falls on the lap, a description that draws each of its sprites.
- **Sky pictures** (M 0x7718): a course's three pictures at M 0xDE92, each placed as its sky's layer.
- **Sky colors** (M 0x6E58): a course's three lines' dry colors, placed in its sky; their rain colors and lines 0's and
  1's lightning's, which the palette task fades in while it rains (M 0x6F82, 0x71CA, 0x7156; research notes), `effect`,
  none in BRAZIL, where the weather task never rains (S 0xD892).
- **Banks along the road** (M 0x4E68): the 512 words at M 0x4EC4, each placed where its stripes read it.
- **Road's colors** (M 0x6E4A): each course's groups its lines' words take, open road's, its zones' kinds', its pit
  lanes' and BG0's fill's, each its 12 banks' colors, placed where its course reads them.
- **Zones** (S 0xC28A): the zone records of each lap and before its line, placed where they lie in a zone its course
  lays.
- **Pit lanes** (S 0xC25E): the pit lane records of each lap and before its line, each placed as its pit lane.
- **Zones' side pieces** (S 0x2F20): each zone as the handler keeps it whose kind has bit 15 set, its side face (S
  0x2F28) or its side pieces (S 0x2FA6 to 0x3076). The side face is placed where its course lays it as a band. The side
  pieces, a block of six sprites across the screen from the road's row at the zone's start to that at its end (JAPAN's
  0x8007, 2,431.9 m), are placed where its course lays them as a ceiling at its tunnel's start and end ([Its
  bands](#its-bands)). JAPAN's lap crosses itself at 2,428.6 m, 3.3 m before its zone, and the zone keeps its own place.

Each course's stream holds one thing record before its line, the start's signal as the race shows it on its first
lap (description 0x28000, a standing thing, sprites 506 and 507 at lateral −264, its pieces 224 units up), at running
position 100 from the stream's start, 700 before its line. Its lap's own record at that place (0x28022, the same
sprites over their post, sprite 505, at lateral −288) shows the signal from the second lap, 1.4 to 3.6 m before the
line. So the original shows the signal without its lower piece on the first lap and with it from the second; this
course lays the lap's record alone, the signal with its lower piece on every lap, its lamps off (`spriteColors`; K,
2026-12-05). The other records before a line are read by no part of the conversion. Its passages are its things' (its ceilings, its tunnels'
starts and ends) and its zones' side pieces. It has no sky changes: each course's sky is set once at the race's start.

## Its conversion

`continental-circus-course` writes the eight courses to `content/originals/courses/` (`continental-circus-brazil` to
`continental-circus-japan`) and their skies (`continental-circus-<course>-sky`) to
`content/originals/images/`, with its things' pictures (`contcirc-<address>`, `contcirc-joined-<address>`) and its
bands' (`contcirc-zone-8003` among them) (its conversion's version 24).

What was decided by default as its courses were raised is K's decision, accepted together (K, 2026-11-10): its stripes' phase the race's first lap's ([Its courses
laid](#its-courses-laid)); the rain's and the lightning's colors not drawn, on its road ([Its road's
colors](#its-roads-colors)) and in its skies, whose pictures' copy at column 32 is not drawn either ([Its
skies](#its-skies)); its pit lanes from their records' places less 0x2FD and their centres through every fourth sample
([Its pit lanes](#its-pit-lanes)); its pit lanes' things placed whatever the word 0x84590, with no body, its things'
bodies fixed, and its checkpoints at their things' stations ([Its things placed](#its-things-placed)); its side faces
hit, its zone's side face at its zone's stations and its end less 0x3E8 positions, and JAPAN's bridge's body at its station
([Its bands](#its-bands)). Three readings are closed as estimates, not confirmed, each with what would confirm it where
it is stated: its rises' resolution, 1.5 units a sample ([Its heights](#its-courses-laid)); its skies' facing at the
start ([Their facing](#its-skies)); and the 0x12C its program adds at a checkpoint read as time ([Its
checkpoints](#its-things-placed)).
