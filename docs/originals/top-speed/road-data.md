# TOP SPEED road data

How TOP SPEED's ROMs are read (its ROM set, hardware, tables and conversion). The rules every original is raised by and
the parts the originals share are [Original road data](../README.md)'s; the programs' map and what is open are
its [research notes](research.md)'s.

TOP SPEED's courses are raised from MAME's `topspeed` (Top Speed (World), Taito, 1987; FULL THROTTLE in Japan), its
parent set, whose programs are not encrypted. Its hardware and ROM list were read from MAME's drivers
`src/mame/taito/topspeed.cpp` and `pc080sn.cpp` at MAME commit `9c0b6db110cd4e1f1560e96f331d072b5abed446`.

## TOP SPEED's ROM set

K's `topspeed.zip` matches MAME's `topspeed` by CRC-32. The conversion reads the main 68000's program pair (its even
and odd bytes from 0) and its two pairs of data ROMs (from 0x80000), the sub 68000's pair, and the PC080SNs' tile ROMs,
a pair of even and odd bytes (`top-speed-rom`); and the sixteen OBJ ROMs of its sprites' tiles (`top-speed-sprites`).

## TOP SPEED's hardware

- **Its screen.** 320 × 240 pixels at 60.0532 frames a second, as MAME's description has it, measured on the hardware.
- **Its tile layers.** Two PC080SNs, each two layers of 64 × 64 tiles of 8 × 8 pixels at 4 bits a pixel (the tile ROMs'
  format the TC0100SCN's, `tilePen`), each tile two words, its attribute (its palette line, 9 bits, and its flips) and
  its code, each row of a layer moved across by its own scroll word. The second chip's layer 1 is drawn at the bottom,
  opaque, then its layer 0 and the first chip's layer 1, the road, each line colored by its raster word, then the first
  chip's layer 0, the text, then the sprites. A row of the road's layers is one depth of its road, moved by the row's
  scroll and colored by the row's color word, so its road layer draws its road surface a line at a time and TOP SPEED is
  inside the tool's boundary ([Rules](../raising-an-original.md#0-rules)); that the cross-section's pictures sit in tiles is
  how they are held (K, 2026-11-05).
- **Its colors.** A palette word is xBGR555, as the Z system's (`rgb555Of`).
- **Its tick and a position.** The sub program's race step runs once a frame (S 0x151DE, its frame interrupt), so a tick
  is a frame, 1/60.0532 s, as MAME's description has it (`FRAMES_A_SECOND`, `top-speed-road`); that no program overruns
  a frame is assumed. A unit of the speed shows 0xA6 / 256 km/h (S 0x5F66) and gains a position a tick straight ahead
  (S 0x638E): a position is 2.9994 mm (`POSITION_METRES`), a record of 0x2000 positions 24.57 m, a section 786.3 m.
- **Across.** Its road is a public road ([Length and time](../README.md#length-and-time); K,
  2026-12-08): its middle lies on its middle line, P, and the lane beside it, from P to its next line's middle, 148
  pixels at its nearest line ([Its road picture](#its-road-picture)), is a lane, 3.6 m (`LANE_METRES`), its lines a
  lane apart, as its program's lane step is; a lane is the mask's slot of 0x4A0 laterals (S 0x5988), P at 0x8000
  between lanes c and d.

## Its course tables

The sub program holds the courses (`top-speed-road`), in the form CHASE H.Q.'s are held (`taito/course-records`): 32
records of 8 bytes a section, each section its next for the left and for the right.

- **The stages.** A stage's start copies its sections 0 to 14 from S 0xDB9A, 0x1000 bytes a stage and 0x100 a section
  (S 0x528C, 0x528E). A car crossing a section's end takes its next from S 0x9BBC, 32 bytes a stage (S 0x584C): the
  right where its lateral is P or more (S 0x5868 to 0x5886), at a fork. A stage's paths, numbered from 0 left before
  right, are 1, 2, 3, 7 and 5, each four sections before its goal section.
- **The goal sections.** Section 15 is no section of the tables: as the camera enters a path's last section (7 to 14),
  the sub program copies that path's goal section into it from S 0x9CF4, 0x100 bytes an index, its index from S 0x9C7C
  by the stage and the last section (S 0x5692 to 0x56AC, 0x5790 to 0x57A6), 20 of them used; the placeholder at
  S 0xAFF4 no path drives. Its end ends the stage, and the run goes on into the next stage's section 0; the fifth's end
  ends the run (S 0x5B02, 0x5B32). A course is five stages of five sections, 800 records, 19,656.6 m.
- **A record.** Byte 0 is the curve's class, signed; byte 1 the grade, signed, the height rising 8 × it every 0x100
  positions (S 0x5942); byte 2 its event (bits 7 to 5, S 0x69DE), its palettes' and sky's field (bits 4 to 2, read by
  the main program alone) and its join (bits 1 and 0: 3 a fork, at a section's record 31; 1 and 2 a road merging in a
  goal section); byte 3 its lane mask (bits 6 to 1 lanes a to f); bytes 4 and 5 the things beside the road, left and
  right (S 0x6812); byte 7 a thing in the middle, or a tunnel's walls' parameter (S 0x58F2). Byte 6 is read by neither
  program.
- **The courses.** Each course has a word of three letters, L or R (`TOP_SPEED_ROUTES`): in every stage, where the
  road splits at the end of its k-th section (k = 0 to 2), it takes the side of the word's k-th letter, and else its
  one next section (`courseSections`). The words are the 2 × 2 of their first and second letters, the third the
  second's: A LLL, B LRR, C RLL and D RRR (K, 2026-12-03). The road of one section (786 m) past a stage's last fork
  is run on one side alone, as CHASE H.Q.'s untaken sides are left: no course runs stage 4's section 13 or stage 5's
  section 12 and its goal section, each the middle road of its stage's right half. So the fourth and fifth stages
  run two roads on each side, no course changes its side within a stage, and swapping L and R swaps A and D, B and
  C. The third stage's left half does not split, so A and B run one road there; its last fork leads to roads of two
  sections, and C and D run both.
- **The start.** The game stands the car 0xC000 positions (147.4 m) into section 0 facing back, drives it back toward
  the camera, turns it round and stands it at 0x260 (1.82 m), lane d (S 0x5344, 0x7C7E to 0x7D58, 0x7CF2), before the
  count to GO (S 0x7BE0).

## TOP SPEED's courses

Four courses, TOP SPEED A to D (`top-speed-a` to `top-speed-d`), each its road from its start through its five
stages' paths to its goal, the fifth stage's end (`courseSections`): 800 records, 19,654.8 m from GO. Each is laid by
`road-layout` ([A road laid out](../README.md#a-road-laid-out)), its road laid on back 186 m straight before
its start for its grid and the camera behind it (`cameraDistance`), as CHASE H.Q.'s are, and laid on past its goal
98.3 m as the original's records give it ([Past its goal](#top-speeds-courses)): 67 to 79 Sections a course,
19,940.9 m. A checkpoint stands at each of the first four stages' ends, where the original adds time (S 0x5B1C to
0x5B8E); the finish is the goal, where its run ends (S 0x5B32), 19,842.6 m from the course's start.

- **Its start.** The own car stands alone at GO 1.82 m into its first section in lane d ([The
  start](#its-course-tables)), the general form behind it on that lane and lane c ([The
  grid](../README.md#the-grid)).
- **Past its goal.** As the camera is in a goal section the sub program copies the next stage's sections in, the
  stage and 1 by 0x1000 bytes from the stages' records whatever the stage (S 0x57C0 to 0x57E6), so past the fifth
  stage's end the camera is shown the block after the five stages', its section 0 (`recordsPastGoal`): straight and
  level records of the goal's three lanes, the first holding the GOAL gate ([Where it stands](#its-things)). The run
  ends at the goal, so they are seen and not driven. A course lays them on past its goal as far as the original draws
  a thing from it, 0x8000 positions (S 0x165D2, `thingSight`), four records, 98.3 m, in its last Section: the goal's
  line stays where the run ends, and the road past it is shown in the colors, sky and stripes in force at the goal,
  the camera's record staying the run's last. Their things are put out by the stage after the fifth and its section 0
  (S 0x67EE to 0x67F8, `stagePast`): the GOAL gate alone. After the
  run's end the original drives on to 33 m past the goal, 0.8 s, slowing from 200 to 108 km/h and steering to the road's middle,
  and stands there: the car turns 135° to the right on the spot in 0.5 s, in smoke, the camera looking along the road.
  Its driver stands up 1.2 s later and waves for 8 s, its headlights open, and the camera goes on
  without it (seen in MAME).
- **Its heights.** Laid as its sub program adds them ([Its heights](#its-heights)). Where a course crosses itself
  (`crossings`: its line's steps 200 m or more apart that meet), its passages move with the vertical curves (K,
  2026-12-03). Up to their goals the courses cross themselves 23 to 60 times, the road laid on back once more each and
  the road laid on past the goal twice in B and once in C.
- **Its skies and colors** change together ([Sky baking](../README.md#sky-baking), `lookChanges`): from
  each record whose sky (its pictures or its color set) or road's and ground's colors in force differ from those before,
  over the longer of the bands' wipe where its pictures change, a column a tick over 0x2C columns (M 0x8E5C, 0x8EE0 to
  0x907C), and the colors' fade, two ticks a step of their largest channel's change (M 0x4830, 0x45F8, 0x4604), at top
  speed without the nitro, 494 positions a tick, 1.48 m (`TOP_SPEED`: its gear table's 0x1F3 flat out in high gear,
  S 0x5D1A, 1/128 less on level road, S 0x5D98, the speed settling a unit below it, S 0x5EB2); the sky's color lines
  are copied at once ([Its skies](#its-skies)). On a sky change's record and the one after it the colors hold those
  in force (`fieldsInForce`, M 0x4752 to 0x482E), and the ground's material with them. Changes that overlap are one (`joinedChanges`). Each Section takes the sky in force at
  its start and each change within it, the road's bands and the ground taking each change's colors in pairs over it
  (`colorStretches`, `placedStretches`). The courses change 21 to 26 times, over 5.9 to 65.2 m, the longest the
  bands' wipe. A change within a tunnel is no knot: the tunnel's far mouth's knot takes the sky in force there
  ([Its tunnels](#top-speeds-courses)).
- **Its forks.** While the camera's record or one of the five after it in its section is a fork's (its join 3,
  M 0x5B0A to 0x5B62), and on until the road not taken is gone (M 0x5A08 to 0x5A54, 0x5FF0), the main program draws
  each half by a fork picture (M 0x3FAC, 0x4198; `topSpeedForkPicture`): the half as it is, but at its P, in place of
  the line there, a band of the outer band's pen 0.316 m wide outward from P, the left half's picture clear beyond P
  and the right half's, the layer beneath it (M 0x3EEE, 0x4122), the ground's pen there. While the camera is in the
  last four records of the fork's section it moves each half outward by pixels on every line (M 0x5A80 to 0x5B08,
  added to the halves' slides at M 0x3B64 to 0x3B78), the left by 1 to 5 and the right by 2 to 4, so that a gap of 3,
  7, 8 and 9 pixels opens at P, the ground's pen in it. A course lays them as its road's Strips where the camera is
  when the original draws them, as its hills' stripes are laid: over a fork's section's last six records (147.4 m)
  each half's band at P, striped as the outer band, and no line at P; over its last four the ground's color between
  the two bands, striped as the ground, 0.073, 0.170, 0.195 and 0.219 m wide, a pixel taken at the nearest line as the
  slide's is; and over the road not taken's 30.7 m the course's own half's band at P. The gap is color alone, the
  road's material under it: the sub program slows a car by its lateral from its outermost lanes' centres alone
  (S 0x5DFE) and reads neither the gap's pixels nor the flag of the fork's approach. The halves' lanes and edges are
  not moved by the gap's 1 to 5 pixels (24 to 122 mm).
- **Its roads not taken.** At each of its 7 to 9 forks, from its branch's start, the other branch's half of the road is
  drawn beside its own over 30.7 m and no further, as the main program draws it ([Two roads](../README.md#two-roads),
  `roadsNotTaken`): its lanes on its side by its first record's mask, out from its own P, its body, lines and edge as
  the course's, at its P the fork picture's band ([Its forks](#top-speeds-courses)), striped as the course's, drawn over
  it, of no material, as the original slows a car by its lateral alone, its P and its outer side two of its Section's
  Boundaries, the Section beginning with it. That Section begins
  at a `parting`, those two its `roadNotTaken` and the side the one the course's road takes, which the HUD shows, whose
  [barricades](../../specifications/courses.md#barricades) close the road not taken (K, 2026-12-31) and where a rival of
  REJOINED leaves by it ([Race time and events](../../specifications/series-and-races.md#race-time-and-events)). Its P lies where the other branch's line lies from the course's, the two leaving the fork's end on one
  heading, each turned by its own records (M 0x5B64, 0x5C34), plus the program's slide outward, the camera's advance
  since the branch's start over 32 pixels on every line (M 0x5F46 to 0x5F8A) up to 0x2800 positions (M 0x5F62), a pixel
  taken at the nearest line, 24.3 mm, 7.8 m in all (the original slides it the same pixels on every line, more laterals
  the farther the line): 18.0 to 20.4 m out at its end. The course's own lanes on the side not taken narrow a lane over
  28.4 m from the branch's start, as every change of its lanes does, where the original's half there is the road not
  taken: a replacement that cannot be avoided, as the format's Link joins roads of the same lanes alone (K, 2026-11-08).
  The things of the branch not taken stand beside it ([Beside a road not taken](#its-things)).
- **Its tunnels.** A tunnel is two knots with windows ([Tunnels](../README.md#tunnels)): its near mouth (its
  record's parameter below 0x48, its walls its second half) and the far mouth after it (0x48 to 0x4F, its walls its
  first half), each a left and a right thing placed once ([Where it stands](#its-things)). Its mouth is one face
  across the road ([Tunnels](../README.md#tunnels)): its left and right descriptors' pieces laid as one, the
  right's point as many pixels right of the left's as they stand apart, its fixed-width pieces (type 1) its walls
  continued outward and its pieces across the view (type 5) its ceiling across all of it, cut to the opening and one
  type 1 width each side and continuing both ways by it (`topSpeedMouthFaces`, `topspeed-<left>-<right>-<pixels
apart>`), placed once at the middle between
  them. The inside's color is the sky's color set 0, to which the sub program's flags turn the sky's lines in a tunnel
  (M 0x85F8 to 0x864A): every pen of its band lines black, 0 (M 0xB9BC0, `topSpeedInsideColor`). Course A's tunnels lie
  at 8,650.6 to 8,773.5 m, 9,068.3 to 9,314.1, 9,780.9 to 10,124.9, 15,972.7 to 16,071.0, 17,348.7 to 17,447.0 and
  18,847.5 to 19,044.1; B has A's first five; C and D eleven and ten, from 8,650.6 to 18,135.0 and to 19,019.5 m. Where a
  tunnel's walls hold the car ([Its road across](#its-road-across)), the road is dark (an estimate, not confirmed: the
  dark is taken over the walls, which a run of both programs through a tunnel would confirm), at once at their ends as
  a place's colors are ([Sky baking](../README.md#sky-baking)): the original darkens the road's lines between
  its tunnel mouths' sprites' lines on the screen (M 0x3A0C, the sub program listing them, S 0x1689E), ORing 0xFFE0
  into their raster words, which MAME's description reads as each pen's tunnel pen, 10 on, with no other shades (a
  dark surface, a black ground, an orange inner band, grey lines and outer band, the dashes kept).
- **Its bands.** As the road picture draws them ([Its road picture](#its-road-picture)): its body over its lanes, each
  edge's inner band from 0.073 m within the lanes to 0.219 m beyond them and its outer band on to 0.535 m, the ground
  beyond, and its lines 0.146 m wide about its lanes' sides within; at P the right half's line, its right half where
  three lanes lie right of P and both where one or two do, none where a side has none, its edge's inner band then at P,
  and none at a fork ([Its forks](#top-speeds-courses)).
  Its road is `ASPHALT`.
- **Its stripes.** Each line of the road takes a raster word by its place, the position's bits 11 and 10 adding a word
  each to a base, four parts of 0x400 positions (3.07 m) each 0x1000 (12.29 m), counted from the run's start (M 0x38D6
  to 0x39A6); on and before a hill, where the camera's record or one of the next four up to a fork has a grade (M 0x6DDE
  to 0x6E76), a hill's words and the palette lines without lines (`hills`). A word's bits are read as MAME's
  description has them: 0x10 the surface's other shade, 0x02 the ground's, 0x08
  the lines and the inner band drawn as the surface and 0x04 the outer band. So on the flat the surface and the ground
  are light and dark over 6.14 m each and the lines and both edge bands dashed, 3.07 m on and off; on a hill no lines or
  inner band show and the outer band is dashed. A shade is each component 3 more (M 0x46CC); the lines and the edge
  bands are their palette line's pens as the program loads them at its start, white. The colors change with the sky
  ([Its skies and colors](#top-speeds-courses)).

## TOP SPEED REJOINED

Four more courses, TOP SPEED A REJOINED to D REJOINED (`top-speed-a-rejoined` to `top-speed-d-rejoined`,
`TOP_SPEED_REJOINED_ROUTES`), not the original's but composed of it, are A to D's words over the stages with the least
change that makes every road of a stage one that a course runs and merges back (K, 2026-12-20): in the original a
stage's roads split and no road is drawn coming back, though their records do come together ("Each merge the
original's" below), and the next stage starts from the one section 0. The conversion has three steps. A course is read from the original's tables as a run (`readRun`,
`top-speed-run`): its records, the roads leaving at its forks and its forks' pictures. REJOINED's runs are composed of
such runs, read over its own stages (`rejoinedRuns`, `top-speed-rejoined`), by the changes below, from their values
alone. Every run is then laid alike ([TOP SPEED's courses](#top-speeds-courses)), by what it holds: its roads merging,
and whether cars drive a road beside it. REJOINED is composed of runs and not of A to D's documents, as C runs stage 5's
section 12, which none of them holds.

- **Links removed** (`rejoinedStages`): stage 4's crossings from section 3 to 8 and from 4 to 7, its fork from 6 to 13
  and stage 5's from 5 to 11, each the link no course takes or the plainer of a stage's two middle roads (14 has the
  sharpest bend, 12 water and a tunnel). Each such section goes on to its other next alone and its fork's record joins
  nothing: no fork picture, no road not taken and none of its things. C now runs stage 5's section 12 (a node of one way
  takes no letter of the word).
- **Each fork its road split in two** (`split`, K 2026-12-31): in the original the course's own road goes on six lanes
  wide at a fork and the road not taken slides out over its half, a world for one car alone. REJOINED's four roads are
  one map: at a fork the six lanes part at P, three to each road (two at stage 4's second fork), and each road goes on
  by its own records' curves alone, the ROM's, the left's turning left and the right's right. The road not taken
  stands off the course's by their two plans, laid from the fork's end on one heading and taken where each
  cross-section of the course's road meets it (`partingOffsets`), with none of the original's slide, until it is 40 m
  across, past the side of all the view but its farthest rows: 35 to 43 m on, 62 to 74 m at two forks. The lanes not
  taken end at the fork, over one of the heights' steps a lane, as the format's Link joins roads of the same lanes.
- **Each merge the original's** (`mergesOf`, K 2027-01-01): a stage's goal sections bring its roads together. From one
  record on, two roads hold the same records to the stage's end, curves, grades, masks and things alike, each having
  turned in toward the other before it, and the record before it is marked by its side (its join, 1 the left road's and
  2 the right's; stage 5's section 12's path alone unmarked). There they merge (`meets`), nothing placed by hand, all
  but one at a quarter of the goal section: in stage 2 A and B's road with C and D's 8 records into it; in stage 3 C
  with D at 8 and A and B's with theirs at 16; in stage 4 C with D at 8, A with B at 14 and the two at 24; in stage 5 A
  with B at 8, D with theirs at 16 and C at 24. So the courses are one map: past a merge they are one road, and no
  tunnel lies over one or over the four records before it. Nothing in the program is known to draw them.
- **Each merge's road** (`merged`, K 2026-12-21, 2027-01-01): over the four records before a
  merge (`MERGE`, as many as a fork's halves part over) the course's road is its own three lanes on its side of P, over
  the four after it both roads' six, and every other record keeps its own mask. The line at P after it is a line like the
  others (K, 2027-01-02): the original draws no picture at a merge, its mask alone changing. The other road comes in beside it, its P where the two roads' own plans put it, laid back from the merge on one
  heading (`partingOffsets`), from 40 m out or from the four records' start where nearer: C's at stage 5's last merge,
  which runs beside the others' 6 m off; drawn as a road not taken is, its edges the `joining-*` Boundaries, the Section
  beginning where it begins. Its lanes are the course's own from the merge, opened beneath it over one of the heights' steps a lane before.
  It is drawn on the course's own heights, which the two roads share but at stage 2's merge, where the original's stand
  about 7 m apart. The side a road merges from is open, so that it is seen coming in: no thing of the course's own
  whose middle lies on that side stands along the road merging as it is drawn or over the record before it (the report's
  `merging`).
- **Its things beside the road as drawn** (`outward`, K 2027-01-01): a merge's six lanes and a fork's three close a lane
  over 28.4 m, where the original's records place their things by the lanes they set at once. A roadside thing beside a
  lane yet to close stands further out by what its side has left to close, so that each keeps its distance from the
  road's edge and none stands in a lane. A to D's stand where the original puts them.
- **Its line at P whole** (K, 2027-01-02): the original draws its road in two halves, and where three lanes lie right of
  P the line at P is its right half alone, half as wide as the others. REJOINED's is as wide as the others everywhere, so
  that each lane shows the same width of road, 3.45 m between its lines; and where its road or one beside it ends at P,
  parted or not yet merged, its side there is an edge as its other side is, not the fork's picture's band alone.
- **Its overpasses' road lit** (K, 2027-01-02): the original shows the road under an overpass in its tunnels' colors, a
  black ground, a dark surface and an orange inner band. REJOINED's keeps its place's colors, the overpass's own shadow
  lying on it.
- **Its lines end with their lanes**: a line lies where the lanes on both its sides are open. A lane closed has the
  road's edge in its place, as the original's mask has it, and no line over that edge.
- **Its rows even and whole** (K, 2027-01-01): the original's patterns part a record into 1, 2, 3, 4 or 6 alike, written
  to a 32nd of it, so that its thirds and sixths are uneven. REJOINED takes each pattern's first offset and lays the
  others an equal part of the record on. Its two walls, the rocks (descriptor 38) and the tall trees (102), which the
  original thins on some records, keep their densest pattern all along, a sixth of a record (4.1 m, the rocks' 4.2 m
  wide) and a quarter. Record 5's things, which the original never puts out as its camera starts in record 0, stand
  like any other's. Its ground patches lie as far from the road on the left as on the right, where the original's left
  sand and grass stand a piece (3.0 m) further out.
- **Its start, stage 4's goal section** (`gathered`, K 2026-12-21): the player starts alone and the four roads meet just
  after GO, not in the original. Stage 4's merges lie at stage 1's start too, as many records from it as they lie into
  stage 4's goal section, each road coming in as it does there: C with D at 8, A with B at 14, the two at 24.
- **Its joinings** (K, 2026-12-21): each road merging is a [`joining`
  gate](../../specifications/courses.md#section-gates-and-run-settings) on its lane one out from P's
  nearest on the side it comes in by, e or b, from where that lane opens at the merge; its `courses` those whose road it
  is, and its `parting` the Section of the first fork of the stage they took the other side at, a start's none. Courses
  that left at two forks and come in as one road are two joinings at one place (on C, A and B with D at stage 5's).
  RENDEZVOUS's SPORTS CARS read them.

## Its plan

A course turns as its horizon band turns ([Plan from a curve table](../README.md#plan-from-a-curve-table)):
each record (128 − |c|) / 2 pixels of the band's 1,024 a turn, c its curve's class, none for a class of 0
(`coursePieces`, `skyTurnPlan`): the road's sharpness, one picture a turn, not the sky's two ([Sky
baking](../README.md#sky-baking), rule 5). The main program's turn a frame is the class's complement to 0x8000
times the camera's advance over 2 (M 0x6156 to 0x6168), the band keeping 21 bits of its fraction (M 0x8A9E), and a
record is 0x2000 of the advance ([research notes](research.md#the-sky)). A positive class turns right: it
moves the band left, as the scenery moves as the road turns right. The courses' classes run from 4 to 60, to 90 in D,
their radii from 64.6 m to 117.8 m and 210.8 m. Each line's shift across in the road's picture is a replacement that
cannot be avoided: the curves look otherwise.

## Its road across

Its lanes are lanes a to f by its records' masks (`maskLanes`, [Lanes by a
mask](../README.md#lanes-by-a-mask)), bits 6 to 1, P between c and d, a lane's slot 0x4A0 laterals (S 0x5988)
of 3.6 m. The main program draws each side's edge moving toward its record's mask a lane at a time, 0x128 of its units a
lane by the camera's advance over 32 a frame (M 0x7FC0, 0x8044 to 0x805E), from the record's start: a lane over 28.4 m,
and over 14.2 m in a goal section (M 0x6276 to 0x629E, 0x8060 to 0x8068), a newer mask taking over an edge still
moving from where it stands (`maskChanges`). A side may hold no lane, its edge then at P.

Its limits are its sub program's (`limitStretches`): the car held within its record's mask's outermost lanes' centres
0xDE0 laterals out (S 0x6354), 9.0 m beyond the lanes, and where a tunnel's walls are 0x1E0 out (S 0x75EE), 0.34 m
within them, changing at once, each change a Section's cut. A tunnel's record (its event 3) walls all of itself where
its parameter is 0 or 0x50 or more, its first half where it is 0x48 to 0x4F and its second half otherwise (S 0x58F2
to 0x5934), so that a tunnel runs from the middle of its first record to the middle of its last.

Its ground is one material each side by its ground color and the color's alternate shade, each component 3 more
(M 0x470C), by the shared rule ([The ground beside the road](../README.md#the-ground-beside-the-road)): the
color the table at M 0xBA6C0's, 8 bytes a color set from set 1 and a word by the low two bits of the record's field in
force ([Its skies and colors](#top-speeds-courses)) (M 0x47D6 to 0x47F2), its two shades read as one (`groundAlong`). A
field so names one of four grounds, `GRASS`, `DIRT`, `CONCRETE` and `SAND`, none reading as `WATER`; the day's color set is
the first stage's, the later ones the same four as the day ends. The color set is the sky's (`colorSets`, [Its skies](#its-skies)).

## Its road picture

The main program draws its road as two halves, each a tile layer holding one side's picture from P outward, the left's
mirrored ([research notes](research.md#the-road-across)): the road at its nearest line, the screen's last (its
80th from the road's first at the screen's row 160), is the right half's picture in steady driving (M 0x4190), of three
lanes, a lane there 0x128 of the edge offsets' units times the line's number over 0xA0 pixels (M 0x7FC0, 0x7F30), 148
pixels, P where its lane lines lie a lane and two from it (`topSpeedRoadPicture`). Its lines (pen 1) are 0.146 m wide
about each lane's side within the lanes, the line at P its right half; its edge is its inner band (pen 2) from 0.073 m
within the lanes to 0.219 m beyond and its outer band (pen 3) on to 0.535 m beyond them, where the ground (pen 5)
begins; its surface is pen 4. Its two bands are its road's material, `ASPHALT` ([Kerbs](../README.md#kerbs)), the ground's material beginning beyond them. The conversion stops where the picture's lines are not a lane apart.

## Its heights

A course's heights are laid as its sub program adds them (`top-speed-heights`, K, 2026-12-02), fitting nothing: the
sub program gives a car its record's base, each record before it adding its grade × 0x100 height units, and the
record's grade × 8 at each step of 0x100 positions into it (S 0x5942 to 0x595E), with no limit on the grade and no
blending between records. So each record's grade is held straight over its record and changes where the next starts,
a kink of no length (`recordKinks`), 8 height units a step a unit of grade, a height unit 2.884 mm (the main program's
pitch at M 0x75C8 read back through its eye, whose focal length is 266 rows of its 240), a step 0.768 m: 3.0 % a unit
of grade. Its heights are a 3D road's ([Profile from the original's
screen](../README.md#profile-from-the-originals-screen)): times one factor, f = its lens ratio 266 ÷ 240 =
1.108 (K, 2026-12-06; it was 0.998, the limit over 10 units' 30.05 %). The [vertical
curves](../README.md#vertical-curves) then bend its records' ends; courses C's and D's 33.3 % (10 units) at
16,894 m, 74 m long, comes out of them at 27.2 %, so the limit moves none of its heights. Where a course
crosses itself (`crossings`) its report gives each crossing's passages' heights apart before the curves, the
original's (the program's sum of a grade a step) times f, and how far the curves move each passage.

## Its skies

TOP SPEED's sky is the second PC080SN's bottom layer ([research notes](research.md#the-sky)), its x scroll
never set, so that it turns by its rows' scrolls alone: two bands of pictures over a flat color (`top-speed-backgrounds`).

- **The bands.** Each band is a picture of 128 columns of tiles, 1,024 pixels, column by column, its tile codes words, a
  band's palette line its descriptor's (the table at M 0x90AE, read through M 0x8E62: 16 bytes an entry, the picture,
  its place, its attribute and its rows). The horizon band (band A, pictures 0 to 3) is 4 rows high, the city's (3) 8;
  the cloud band (band B, pictures 0 to 3) is 13 rows over it, one strip where its picture's index is odd, else three of
  6, 4 and 3 rows. Above them the layer holds a tile all of pen 1 in the cloud band's line: the sky's flat color. Below the
  horizon is the [farthest ground's color](../README.md#the-color-below-a-skys-horizon).
- **Their turns.** The horizon band turns by 128 less the curve's class as the car goes (M 0x6116 to 0x6178), a turn of
  its 1,024 pixels, and faces the sky. A cloud strip turns at its share of the horizon band's (M 0x8A6A to 0x8B66): a
  whole cloud band 1/2, three strips 3/4, 1/2 and 1/4 from the top; the sky turns them all with the horizon band, as one
  picture. Every band is laid with its picture's pixel 432 at the screen's middle as it is loaded (M 0x8DEE: its columns
  from its column 32, the layer shown from its 16th pixel by MAME's description), at a stage's start and wherever its
  picture changes: each band's middle. The sky faces so there, from the start of each change of its horizon band's
  picture, the facing band's, the cloud band's and the color set's changes aside ([Sky
  baking](../README.md#sky-baking), rule 4). Each band and strip, 1,024 pixels, is laid two copies a turn at
  0.734 its size ([Sky baking](../README.md#sky-baking)), a strip's rows and its place below the horizon alike.
- **Their rows.** In steady driving the horizon band's last row lies one row below the road's first line (M 0x76B6 to
  0x777A), the cloud band's strips over it.
- **Their colors.** A color set (1 to 10; set 0 is black, in tunnels) gives each band's four lines (M 0x86F4, 0x872A):
  the cloud band's from 0xBA140 and the horizon band's from 0xB9BC0, 128 bytes a set. One pen of the cloud band's line
  colors the horizon band's background (M 0x85FC to 0x8638), so that the two meet in one color. The set is twice the
  stage plus 1, one more from the camera's section 7 on, a path's last and its goal (M 0x4898, `colorSets`).
- **Their changes.** The pictures start at the city and the white clouds (3 and 2) and carry over from stage to stage;
  a record whose word at 2 masked by 0x1C00 is 0x1000 or 0x1800 changes them by the next record's byte 2 (M 0x88BE, the
  table at M 0x8A2A), the horizon band always and the cloud band only in a tunnel, which the sub program's flags tell
  the main program as the run goes; a course takes the cloud band's change where its change record is a tunnel's (its
  event 3), as the records give it (`skyChanges`). Every change record but the
  goal sections' lies in a tunnel; the goal sections' change the horizon band alone. Along the four courses the sky
  changes 14 to 17 times, of 27 skies.

## Its things

A thing is drawn by its sub program's sprite builder (S 0x164EA), the main program copying the list to the sprites
([research notes](research.md#things)); its pictures are read as follows (`top-speed-sprites`,
`top-speed-things`, `top-speed-boards`).

- **Its sprites.** A big sprite is 8 × 16 tiles of 16 × 8 pixels at 4 bits a pixel, pen 0 not drawn, 128 × 128 pixels
  at its full size, laid by the sprite map: RAM the main program fills at its start from a run-length code (M 0x13AC)
  and overlays as a thing's load record names (a descriptor's long at 0xA, S 0x6CA4; M 0x91F4, M 0x1370). Its tiles
  are the sixteen OBJ ROMs, each a byte of every 8 in its half of them, a tile 64 bytes, its four bit planes 16 bits
  apart in a row, as MAME's description lays them. A thing's palette lines are the 256 the main program copies at its
  start and those its list sets after (M 0x568, M 0x59A).
- **Its descriptor.** A thing's code names its descriptor through two tables, a byte by the code's low 12 bits and a
  long by it (S 0x165A6, 0x1662A): a head of 14 bytes, its pieces' count, its sprite and palette, its anchor, its flips,
  its size curve and its load record, and its parts of 12 bytes after it. Each piece is a big sprite at its full size:
  the head's cell its anchor's pixels left of the thing's point and its bottom on the ground, each part's cell whole
  big sprites from the head's, up and right, by its offsets (S 0x168D0 to 0x168EC, the table at S 0x1B44A). A part
  whose zoom is fixed on an axis (its type, bits 4 to 2 of its byte 6, other than 0) is a band, laid apart.
- **Its pixel.** A sprite's pixel at its full size is its size curve's row's that draws it so, its zoom 0x7F, a
  lateral × its factor / 65536 a screen pixel (S 0x1664E to 0x16672): 10.84 laterals, 32.9 mm, for the standing
  things' curve; 23.6 mm for the flat things'.
- **Its picture.** Each descriptor's pieces of their own zoom, the head over its parts as the list is drawn from its
  first entry, one picture by [Things of several pieces](../README.md#things-of-several-pieces), its base
  point the thing's point on the ground (`topSpeedBoards`, `topspeed-<index>`); 92 descriptors draw one. The shadows
  painted at 20 standing pictures' feet are taken, and 1 kept ([Shadows at the feet](../README.md#shadows-at-the-feet)).

- **Where it stands.** As the sub program spawns a record's things five records ahead of the camera (S 0x65BA), each
  at its pattern's offsets along the record, 0x100 positions each (the table at S 0x9CB4, a row of 8 a pattern, 0xFF
  its end; `topSpeedPlacements`). Its table has 80 places (0x402C00 to 0x404000, 0x40 each), and what finds none is not set out
  (S 0x68EE to 0x6924); on two runs in MAME, all left and all right, at most 43 were in use, and 83 of the screen's 238 sprites:
  - its roadside things by its bytes 5 and 4, right and left: a code 0x100 plus 0x200 the stage, 0x20 the section and
    the byte's low 5 bits, its pattern its top 3 (S 0x6812 to 0x6886); right at the mask's rightmost lane's centre
    0x940 out and left at its leftmost's, each pushed out by its descriptor's word at S 0xC132 (S 0x68A6 to 0x68CE).
    The START gate, the CHECK POINT gates at the next stages' starts and the GOAL gate are roadside things. A
    roadside thing of type 0x1F is flat on the ground: its code's bit 15 is set (S 0x685E), which draws it beneath the
    others (S 0x15202);
  - a tunnel's mouths by its parameter below 0x50, the code and the code 0x40 on, 0xB0 beyond its mask's outermost
    lanes' centres, at the record's middle (S 0x6A60 to 0x6AA8); and its lamps by its parameter from 0x50, 0x600 left
    of the leftmost lane's centre and 0x160 right of the rightmost's (S 0x6AAA to 0x6AE2);
  - a gantry by its event 6 at the lanes' middle, its code by the camera's section, odd or even (S 0x6B78).
  - water by its event 1 or 2, right or left, its code 0x61 and the camera's color set, 0x1190 beyond the rightmost
    lane's centre or 0xCF0 beyond the leftmost's (S 0x6A18 to 0x6A5E), bumping a car alone. Its descriptor is two
    pieces of a fixed width on the screen, flat on the ground outward from its head's point, its shore and its water;
    the point is its lateral, and left of P, where its picture is the next descriptor, whose anchor is a piece's
    width, a piece beyond it, the anchor taken by the thing's zoom (S 0x16786). Each is its pictures (K, 2026-12-11),
    as a ground patch's are made (`topSpeedFlatBoards`): its shore, its pieces but the outermost, drawn once
    (`topspeed-<index>-right-shore` or `-left-shore`), standing on its bottom edge at its inner edge, its point; and its
    water, its outermost piece (`-water`), from the shore's outer edge repeating outward as a board extending sideways
    (`extend`), each with no body and placed where its record puts it out. Its descriptors (154 and 158 right, 155 left)
    are two pieces each, the shore the nearer to the road. Near, the shore and its water are as wide as the original's;
    far, the water reaches on outward where the original's picture, of a fixed width on the screen, ends: a replacement
    that cannot be avoided. The shore is drawn once and its water alone repeats. Beneath them the ground's Strips keep
    its colors, with no material of their own (the ground's beneath), from that point outward over its records, its shore a piece wide at the flat
    things' full size (3.0 m) and its water beyond, each its piece's most frequent color, so that the ground showing
    between its pictures and nearest reads as water. A roadside byte of type 0x1F places water's descriptor too, where its record's event is a
    gantry's within a stretch of water (four records each, twice in A and once in B), 0xDC0 beyond the
    leftmost lane's centre; it is laid as water.
  - its ground patches, the other roadside things of type 0x1F: sand grains, grass and dunes, flat things as water is,
    of one piece of a fixed width on the screen outward from their head's point, the dunes of two, placed one to four
    a record 0x920 beyond the outermost lane's centre (5.3 m beyond the lanes; the left grass and dunes, whose
    anchor is a piece's width, a piece farther). The original draws a piece 128 pixels wide at every distance, its
    rows alone shrinking, its bottom row on the ground. Each is its picture (K, 2026-12-11): its descriptor's pieces
    laid at their full size as one picture (`topSpeedFlatBoards`, `topspeed-<index>-right` or `-left`), a piece
    3.0 m wide (the flat things' full size), standing on its bottom edge at its inner edge, its point, with no body,
    and continuing outward by its outermost piece (`extend`: right of P right, left of P left), placed where its
    record puts it out. Near, it is as wide as the original's; far, it reaches on outward where the original's
    picture ends at its 128 pixels: a replacement that cannot be avoided, as a picture of this game narrows with its
    distance. The ground beneath it keeps its color and the ground's material: a picture lays none of its own
    ([The ground beside the road](../README.md#the-ground-beside-the-road)).
    The sub program treats a car over one as over water: within its box it sets the car's flag a tunnel's wall sets
    and no more (S 0x7772 to 0x7790, 0x7AEE), with no crash and no change of speed; the flag is read where the words
    of the board's outputs are made (S 0x146AC), what they drive not confirmed. That each record's patches are one
    stretch of one material is a replacement that cannot be avoided, as water's colors. The courses lay 7 to 22 such
    stretches, 442 to 1,179 m a course, of 61 to 169 patches.
  - an overpass by its event 4: its near face at the record's middle and its far face 0xE80 positions (11.1 m) beyond,
    each a deck at P, the codes 0x58 and 0x98 and twice the stage, and six posts a position nearer from 0x800 every
    0x3000 laterals (S 0x6AE4 to 0x6B6A), the two nearest P met each from its side and the others by none (the table at
    S 0x6B6C). The two are an overpass ([Overpasses](../README.md#overpasses)), a deck its pieces across the view, a band floating at their height; its piece's second copy (its byte
    6 bit 6) its byte 0xB's palette, its bottom half its height less a pixel lower (S 0x1696A to 0x1699C), the deck's
    darker face. Under it the road is dark, from the near deck, whose head's tunnel line (byte 6 bits 1 and 0, S
    0x1689E) begins the road's dark lines (M 0x3A0C), to the far deck, whose line ends them; the sky stays (an estimate,
    not confirmed: the road alone is taken as dark there, which a run of both programs under an overpass would confirm).

  The start puts out the things of the camera's record and the four ahead of it at once (S 0x666A to 0x66BC); from
  then on a record's are put out as the camera enters the record five behind it (S 0x6596 to 0x65D0), so the camera,
  starting in record 0, never puts out record 5's. A thing's color set is the word the main program writes from its
  section (M 0x48DE to 0x48EA), which on the frame the camera enters a section still holds the section before's: the
  things the camera's first record of a section puts out take the record before's color set.

  A thing left of P whose head's byte 6 bit 7 is set shows the next descriptor (S 0x16634). A thing's pieces of a
  fixed width (type 1: its wall continued outward, a negative offset its pixels and any other its step of 0, 0x80,
  0x100 or 0x180 pixels, S 0x16A30 to 0x16A44) are drawn once in its picture at their full size, as a tunnel's mouth is
  ([Strips](../README.md#strips)); its pieces across the view (type 5, at screen columns 0, 112 and 240: a
  tunnel's ceiling above its right mouth, which is its mouth's face's) are a band across the road at its lateral,
  floating at their height, continuing outward each way by its last column: every piece at its outermost screen column,
  so every row it draws continues, and an overpass's deck is one flat face from edge to edge (`topSpeedBands`, `topspeed-<index>-across`). A descriptor with no
  piece places no picture: a gate's right half, which holds its right post's hit alone ([Its hit](#its-things)). The
  GOAL gate stands where the original stands it (K, 2026-11-10): 0x1000 positions (12.3 m) past the goal, on the
  first record [past it](#top-speeds-courses), its point 5.40 m left of P, its picture reaching from 7.51 m left of P
  to 9.37 m right of it.

- **Its cloud banks** (K, 2026-11-10). A record's byte 7, on every record but a tunnel's, puts out a thing at P at its
  pattern's offsets, its code 0xBF and the byte's low 5 bits and the camera's color set, with the bit that draws it
  under every other thing (S 0x6BB0 to 0x6BDE): the courses' byte 0x80 a bank every 0x1000 positions (12.3 m), each in
  its color set's colors (descriptors 132 to 141; the courses' 134, 138, 140 and 141), over the 23 records (565.1 m)
  from the second stage's tenth record on every course and 6 to 40 records more in the fourth and fifth stages of every
  course: 80, 126, 86 and 58 banks on A to D. A bank is tied to the road and is no part of the sky: four
  pieces of a fixed width side by side, 512 pixels across the screen about the road's place at its distance (S 0x166BA
  to 0x166CA, 0x16A30), from 0x8000 positions (98.3 m) ahead. A course lays each as a band across the road at its
  station, at P, with no body ([Strips](../README.md#strips)): its picture its four pieces, and beyond each edge its outer piece, its
  ragged edges' clear texels kept (`topSpeedBands`, `topspeed-<index>-across`), in the descriptor of the camera's
  color set as it is put out, at a [ceiling](../README.md#a-ceiling-of-cloud)'s height and size. Two replacements cannot
  be avoided. The original's bank changes its rows and its size with its distance by its own curve, where a board keeps
  one height and one size. And the original draws it behind the road's layers, over the sky alone (its
  pieces' byte 7 bit 7, as MAME's description reads it; not confirmed), and under every other thing, where a board is
  drawn at its depth.

- **Beside a road not taken.** From the camera's record 27 of a section the record five ahead of it is the next
  section's, at a fork each of its two next sections' (S 0x65DC, 0x675C to 0x6784): the original puts out both
  branches' first five records' things, and frees every thing whose section is not the camera's as the road not
  taken's slide ends, the main program then setting its word at 0x4010E4 (M 0x5FCA; S 0x65EC to 0x6612). A course
  places the things of the branch it does not take that lie on its road not taken as it is drawn, within 0x2800
  positions (30.7 m) of the branch's start ([Its roads not taken](#top-speeds-courses); K, 2026-11-10), the camera
  five records behind in the fork's section: each at its lateral from that road's P as it slides away, its picture
  with no body, water as its pictures over the ground's Strips of its colors, from its point outward of that P over its
  records there, and a ground patch as its picture. The car,
  held within its limits, reaches none of them: the nearest's box lies 1.17 m beyond the limits, and the conversion
  reports any whose box or water would lie within them (`notTaken.reached`) and gives it no body. The courses place 6
  to 15 such things at their 7 or 8 forks, 44 in all, water at two forks (one of B's, one of C's) and a ground
  patch at one of B's. The things the
  original shows farther along that branch until the slide ends are not placed, as the road not taken is not drawn
  there.

- **Its hit.** A car meets a thing within its box, the long at S 0xBC32 by its descriptor with 0x100 added to each
  word, its low word the half width and its high word the depth ahead of it (S 0x7738 to 0x7746): a roadside thing
  only from its side of P (S 0x772C), a gantry at its two posts 0xC00 either side from both (S 0x77F0 to 0x7830), a
  tunnel's lamps never; a thing whose byte at S 0xC032 is set only bumps a car and has no body. A body is its hit's
  parts as wide as they are, at most the picture's colored columns, on its side of P alone where only that side meets
  it, as CHASE H.Q.'s ([Its objects](../chase-hq/road-data.md#chase-hqs-objects)). A gate's right post is hit as the
  original hits it: the roadside thing of no piece its record stands right of P at the gate's station, the START gate's
  10.17 m right of P and a CHECK POINT gate's 5.01 m (8.61 m at the fifth stage's, of four lanes), a box 1.95 m either
  side of it met from the right of P. Its hit is a second part of the gate's body, as CONTINENTAL CIRCUS's things of
  two parts hold theirs ([Its bodies](../continental-circus/road-data.md#its-things)), within the gate's picture's colored
  columns ([Chosen lines](../README.md#chosen-lines)), which end before the box does: 1.92 m of the START
  gate's, from 8.22 m right of P, and 0.96 m of a CHECK POINT gate's, from 3.07 m. Each course's five gates so hold
  two parts but the fifth stage's, whose box lies wholly beyond its picture (from 6.66 m, the picture's last colored
  column 4.03 m right of P) and adds none: the original draws that gate's right post in its fourth lane, 2.6 m short
  of its box. The GOAL gate's body is its left post's hit, 3.89 m about its point; its right post's box, from 11.09 m
  right of P, lies wholly beyond its picture too, 1.7 m past its last colored column, and adds none.

## TOP SPEED's read account

Its report's [read account](../README.md#the-read-account) holds a row a table, each summed over A to D's
records (REJOINED's are not counted), from GO to the records laid on past its goal, and the first records of each branch not taken whose
things the original puts out (`branchRecords`):

- **Its roadside things** (S 0x6812), **its events' things** (S 0x69DE: a tunnel's mouths and lamps, an overpass, water,
  a gantry) and **its cloud banks** (S 0x6BB0): each thing its records put out ([Where it stands](#its-things)). Beside
  its own road a thing is placed where it stands on its course (water as its pictures over the ground's Strips, a gate's
  right post as a part of the gate's body, a bank as its band), `off-course` past its end, and `empty` where its
  descriptor has no piece and no hit, or a gate's right post's box lies wholly beyond the gate's picture and adds no
  part to its body ([Its hit](#its-things)). Beside a road not taken it is placed where it lies on the road as drawn
  ([Beside a road not taken](#its-things)), `off-course` beyond it, `empty` where its descriptor has no piece, and
  `unread` where it is a bank.
- **Its bands' pictures** (M 0x8E62) and **bands' colors** (M 0x86F4): the horizon and cloud pictures and the color
  sets its courses' records take; placed where one of its skies shows it ([Its skies](#its-skies)).
- **Its sky changes** (M 0x890C): its courses' change records, each placed.
- **Its road's and ground's colors** (M 0x47D6): the surface and ground colors its records' color sets and fields
  give, but on a change record and the one after it, which hold those before; placed where a change's colors are
  theirs.
- **Its tunnels** (S 0x6A60): its near mouths, placed where a near mouth and the far mouth after it are a tunnel's two
  knots; and **the tunnel's inside color** (M 0xB9BC0), color set 0's 128 words, placed where a course has a tunnel.
  The mouths are its events' things, each placed.
- **Its overpasses' dark road** (M 0x3A0C): its records of event 4, placed where a near and a far deck bound the dark
  road.

Its sky changes and tunnels are its records' own bytes; it has a table of every kind.

## TOP SPEED's conversion

`top-speed-course` writes the eight courses to `content/originals/courses/` (`top-speed-a` to `top-speed-d` and
their REJOINED, [TOP SPEED REJOINED](#top-speed-rejoined)), their
27 skies (`top-speed-sky-<horizon>-<clouds>-<set>`), their things' pictures and bands (`topspeed-<index>`,
`topspeed-<index>-across`) and their mouths' faces to `content/originals/images/` (`top-speed-course`).

What was decided by default as its courses were raised is K's decision, accepted together (K, 2026-11-10): GO 1.82 m
(0x260) into its first section ([The start](#its-course-tables)); its plan by the turn the instructions give, its
radii 64.6 to 210.8 m ([Its plan](#its-plan)); a raster word's bits as MAME's description has them, and its road not
taken's slide and its fork's gap each a pixel taken at the nearest line ([its stripes, its forks and its roads not
taken](#top-speeds-courses)); and its cloud picture changed where a change record is a tunnel's ([Its
skies](#its-skies)). Two readings are closed as estimates, not confirmed, each with the run that would confirm it
where it is stated: its tunnels' road dark over their walls ([Its tunnels](#top-speeds-courses)), and under an
overpass the road alone dark ([Where it stands](#its-things)).
