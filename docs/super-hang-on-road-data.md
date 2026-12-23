# SUPER HANG-ON road data

How SUPER HANG-ON's ROMs are read (its ROM set, programs, tables, dump and conversion). The rules every original is
raised by and the parts the originals share are [Original road data](original-road-data.md)'s; its programs' routines,
RAM, checkpoints, other sets and what is open are its [research notes](research/super-hang-on.md)'.

SUPER HANG-ON's courses are raised from MAME's `shangon`, the export sitdown/upright set (unprotected): the cabinets'
courses differ, and K chose this one. Its ROM set, programs and tables are described here as
the road data tool reads them.

## SUPER HANG-ON's ROM set

Each CPU's program is two 128 KiB halves, each interleaved from a ROM of its even bytes and a ROM of its odd bytes, as
OUTRUN's are:

| CPU  | Addresses       | Even bytes      | Odd bytes       |
| ---- | --------------- | --------------- | --------------- |
| main | 0x00000–0x1FFFF | `epr-10886.133` | `epr-10884.118` |
| main | 0x20000–0x3FFFF | `epr-10887.132` | `epr-10885.117` |
| sub  | 0x00000–0x1FFFF | `epr-10792.76`  | `epr-10790.58`  |
| sub  | 0x20000–0x3FFFF | `epr-10793.75`  | `epr-10791.57`  |

The main CPU's 0x30000–0x3FFFF holds what its 0x10000–0x1FFFF holds; the tool checks that it does and reads the tables
at the latter. Each ROM is found by the [rules of the originals](original-road-data.md#rules-of-the-originals)
(`SUPER_HANG_ON_PROGRAM_ROMS`), whose CRC-32s are their one record.

The sprites are eight 128 KiB ROMs in four pairs, each pair the high and the low bytes of 16-bit words, eight banks of
0x10000 words in all (`SUPER_HANG_ON_SPRITE_ROMS`): `mpr-10798.16` over `mpr-10794.8`,
`mpr-10799.14` over `mpr-10795.6`, `mpr-10800.12` over `mpr-10796.4`,
`mpr-10801.10` over `mpr-10797.2`. The tiles are three 32 KiB ROMs, one bit plane each, the
lowest first: `epr-10652.54`, `epr-10651.55`, `epr-10650.56`
(`SUPER_HANG_ON_TILE_ROMS`). The road ROM is `epr-10642.47` (`SUPER_HANG_ON_ROAD_ROM`): 256 lines of 512
pixels, two bit planes of 64 bytes a line one after the other. Each is found as the programs are. The sound ROMs are
not read.

## SUPER HANG-ON's programs

Both CPUs are 68000s, as OUTRUN's are. Every amount below is read from its instruction after the instruction is checked,
but for three read where they lie: the road's advance, the long at 0x8848; the depth steps, the words at 0xC5EA, checked
to be the speed over a divisor rounded down at every speed to the top with the turbo, the divisor the first speed whose
step is 1, 2 (`sceneryRules`); the scenery counter's start, the byte at 0x6AB4 + 0x2E.

- **Time and distance.** A tick is 1/60 s: the clock counts 60 ticks a second (`moveq #$3C, d1` at 0x544E). The road
  position is the long at 0x260030, 16.16, the position its upper word; each tick it advances by the long at 0x8848
  (0x97) times the speed, the word at 0x260078, over 65536. The display shows speed v as v × 0x117 / 0xF0 km/h
  (`mulu.w #$117` and `divu.w #$F0` at 0x15DA), so a position is 0x117 × 65536 / (0xF0 × 3.6 × 60 × 0x97) =
  2.335835 m. The top speed is 0xF1 without the turbo (`cmpi.w #$F1, ($260078).l` at 0x64BC).
- **Sections.** A section is 2049 positions: past position 0x800 (`cmpi.w #$800, ($260030).l` at 0x676E) the next
  section begins at 0. At position 1930 the next section's background and ground come in (`cmpi.w #$78A, d0` at
  0x6678); a CHECK gate comes out at section position 0, from the second section on, and at 1024 (`cmpi.w #$400, d0` at
  0x6DA4); past goal position 35 the race ends (`cmpi.w #$23, ($260030).l` at 0x6342).
- **Courses.** Course c of four: its name the seven characters at 0x586E + 9c, its sections the first of the words at
  0x8B4C + 18c, as many as its byte at 0x8870 + c, its stages its byte at 0x8874 + c less one. Each of the 24 sections
  runs in one course:

  | Course  | Sections, in running order                           | Stages |
  | ------- | ---------------------------------------------------- | ------ |
  | AFRICA  | 0x0A, 0x01, 0x02                                     | 6      |
  | ASIA    | 0x13, 0x14, 0x15, 0x16, 0x17                         | 10     |
  | AMERICA | 0x11, 0x00, 0x09, 0x12, 0x10, 0x0B, 0x06             | 14     |
  | EUROPE  | 0x03, 0x0D, 0x0C, 0x0E, 0x0F, 0x08, 0x07, 0x05, 0x04 | 18     |

- **A section's block.** Section n's block is the long at 0x8AEC + 4n: nine longs, the addresses of its sky (32 palette
  words), its road's four color pairs (+4 to +10, which follow the sky's words in the ROM: the program copies all 40 to
  the palette at once), its ground's pair (+14), its curves (+18), heights (+1C) and scenery (+20). A pair is two
  [palette words](original-road-data.md#palette-words), half 0 then half 1. The road hardware draws a pixel of value p
  in the pair at `0x7F6 ^ 2p`: the surface (pixel 0) is +10, the lines (1) +C, the edge bands (2) +8, and the centre
  line (a 3 among the middle eight columns) +4, the other way round from OUTRUN's names; the other 3s are the ground.
- **Curves.** {signed word position, word radius in positions, word kind: 1 straight, 2 right, 3 left}, ending at
  position −1. They follow the road path only roughly ([SUPER HANG-ON's plan](#super-hang-ons-plan)).
- **Heights.** {word position, word height table (1 from), word 0, word 0}, ending at position 0x7FFF. Height table t is
  the long at 0x1A48 + 4(t − 1) on the sub CPU: vertical heading vectors {signed word x, signed word y}, (0, 4096)
  level, ending at (0, 0): the hills ([SUPER HANG-ON's profile](#super-hang-ons-profile)).
- **Scenery points.** {word position, u8 count, u8 type}, ending at a negative position
  ([Placing SUPER HANG-ON's scenery](#placing-super-hang-ons-scenery)).
- **Road paths.** Section n's is the long at 0x19E8 + 4n on the sub CPU: a heading vector {signed word x, signed word y},
  about 4096 long, for each of its 2049 positions. Every section's starts and ends with (0, 4096).
- **The goal.** The last section runs into the goal: the longs at 0x1801A are its curves' and heights' addresses, then
  course c's scenery's at 0x18022 + 4c; its road path is the one the sub CPU's `move.l #path, ($604F0).l` at 0x11B2
  loads, straight ahead (0, 4096) from its first entry to the first that is not: 200 positions.
- **Stripes.** 32 tables at 0xEA6A, one a phase, of a word for each of the road's 192 lines, which the program copies to
  the road's line colors (`stripeCopy`: at 0x16EA `andi.w #$1F` takes the phase, `lea.l $EA6A, a0` the table, and
  `asl.w #6` with its adds a phase's 192 words). The phase is the low five bits of the word at 0x260090, which gains
  v / 34 a tick (`moveq #$22, d2` at 0x6594), cleared only at power-on (0x259C from 0x10C2), so a race's GO finds it
  wherever the runs since left it. Bits 0, 1, 3 and 8 (surface, lines, centre line, ground) choose half 1 and switch
  together; bit 2 (the edge bands) switches twice as often: on the bike's line each runs half 0 from phase 0, for 16
  phases or the edge bands' 8 (`stripeRates`).
- **A section's change.** At position 1930 (M 0x66E6) the original clears its background and begins to draw the next
  section's, one of eight parts a tick; each next tick M 0x697E mixes the sky's word 0 and the ground's pair by a factor
  gaining `addi.w #$80, $261028` (M 0x69BC) until its high byte passes `cmpi.b #$1F` (M 0x69C4) after 64 ticks, and the
  frame interrupt (the level 4 vector, M 0x12C4) then writes all 40 next words (M 0x18B6 from M 0x134C). The mixing runs
  in the section's task (M 0x6664, the task table at 0x51A8), once a main loop's pass, which waits for the frame
  interrupt (M 0x149C): a tick a frame, 1/60 s. So a change takes 1 + 64 ticks, 36.09 positions at the top speed 0xF1,
  84.31 m (`stageChangeTicks`).

## SUPER HANG-ON's sprites

A sprite is drawn from the sprite ROMs' words, in banks of 0x10000 words:

- **Sizes.** Sprite i's size list is the long at 0x11A6A + 4i (90 sprites, before the hit widths): five sizes, the
  largest first, each half the one before, of 10 bytes {word height, word words a row, word (height − 1) × words a row,
  word bank (its low four bits), word first word in the bank}.
- **Pixels.** Each word holds four 4-bit pixels, the most significant first; every row is its words a row long and its
  last pixel is 15, its end, so a size is 4 × words a row − 1 pixels wide. 0 and 15 are transparent. Drawn mirrored, a
  row is read from its end.
- **Palettes.** Palette p is the 16 palette words at 0xD7F0 + 32p, slot 0 transparent.
- **Shadows.** Its sprite entries (built at 0x2A80 to 0x2C4E) have no shadow bit: its sprite hardware shades no pen.
  It draws a sprite of palette 0x3F (`SHADOW_PALETTE`) as shadow alone, every pixel it draws darkening what lies
  beneath, and any other sprite in its palette's colors, pixel 10 among them, though black in most palettes.
- **Hit widths.** Sprite i's is the word at 0x11BD2 + 2i: pixels either side of the object at the bike's line where the
  bike hits it.
- **Scenery types.** Type t is the long at 0x13F04 + 4t: {word pattern}, then 6-byte items {u8 flags (bit 0 mirrors),
  u8 0, signed word x (units from the road's centre, right positive), u8 sprite, u8 palette}, ending at a flags byte
  whose bit 7 is set.
- **Gates.** A gate is six parts, objects 27 to 32, from templates of 0x30 bytes at 0x7274: {u8 flags (bit 0 mirrors) …
  +0x16 u8 palette … +0x1A long size list … +0x26 word depth, +0x28 signed word x, +0x2C signed word lift}, the left and
  right legs, the signal, the left and right corners and the banner. Its parts are drawn at x × line / 191 + 0x160
  (`divs.w #$BF` at 0x74F2) and lift × line / 192 (`divu.w #$C0` at 0x7448) pixels on a road line, an object's x at x ×
  line / 224 (`divs.w #$E0` at 0x7262): a part's x is a pixel on the bike's line, 191, where an object's largest size is
  drawn 1:1, a pixel 224/191 units (`drawScales`). Each gate comes out (`readGateBringOuts`) at START (0x6E48), CHECK
  (0x6E06) and GOAL (0x6DC2): from object 27 it turns on the parts it shows (`bset.b #7, (a0, d0.w)`), START all six,
  CHECK and GOAL all but the signal, and sets the last's palette, the banner's (`move.b #palette, ($16, a0, d0.w)`:
  0x2E, 0x2F, 0x30). The signal, the part START alone shows, is lit by its routine (0x7406): its own palette ($1E, its
  template's +0x1E, the same as its +0x16, 0x29) on by the lamps lit, at most 3 (`moveq #3, d1`); with none lit it is
  its template's, its lamps off.
- **Grids.** The rivals' places at GO on course c: seven {word depth, signed word x} at 0x86C0 + 28c.

## SUPER HANG-ON's backgrounds

Course c's section k (0 from) shows background number the byte at 0x9EB4 + 9c + k. Background b's palettes: the long
at 0x1E06 + 4b addresses {word count − 1, then byte pairs {palette, source}}, palette taking the 8 words at
0x21F2 + 16 × source. Its tile map, 256 columns (four pages of 64) of 32 rows, is drawn in eight steps, the longs at
0x9ED8 + 4(base + 8k + s), base course c's byte at 0x9EA0; a step is {word parts − 1, then parts {word column, word row,
long content}}, a content {word width − 1, word height − 1, then its tile words row by row}, columns wrapping at 256.

Its sky is baked ([Sky baking](original-road-data.md#sky-baking), `sectionBands`) from two bands of the map, its columns
in screen order:

- **Tiles.** The tile ROMs `epr-10652.54`, `epr-10651.55` and `epr-10650.56` are three bit planes, the lowest first, 8
  bytes a tile, a byte a row, bit 7 the leftmost pixel. A tile word's tile is its bits 0–11 and its palette its bits
  5–11; a pixel 0 is transparent, any other the palette's word (its 8 words those the background loads).
- **Bands.** The front layer is the map's rows 0–3, all 256 columns (2048 × 32 pixels), the back its rows 20–31,
  columns 64–255 (1536 × 96); the other rows are not shown. They are the bands the program clears before it draws a
  background (M 0x9D3C: four rows from a page's row 0, twelve from its row 20, `lea.l $A00(a0), a1`), the back's 1536
  pixels the map's last (`readBands`). Both bands' bottom row is the road's first, the first
  below the horizon, so the front reaches 31 rows above it and the back 95.
- **Scroll.** At the road's heading h (the sub program's, 0x800 a turn, 0 straight on) the front layer scrolls
  F = (8 − h) & 0x7FF (`addi.w #-8, d0`, `neg.w d0` and `andi.w #$7FF, d0` at 0x9DD6) and the back ⌊3F / 4⌋
  (`move.w d0, d1`, `add.w d1, d1`, `add.w d0, d1` and `asr.w #2, d1` at 0x9DE0; [Sky
  baking](original-road-data.md#sky-baking)). At heading 0 the
  middle shows the front's pixel 1880 and the back band's 1370 (the map's 1882, the band from its pixel 512), each
  band's middle (`backgroundScroll`).
- **Ramp.** The section's 32 sky words, word 31 the two rows just above the horizon, word 30 the next two, up to word 0,
  which also fills every row above; below the horizon the [farthest ground's color](original-road-data.md#the-color-below-a-skys-horizon). The main CPU copies the road layer's 64 line colors
  above the horizon to the sub CPU (0x8568, from 0x87C0: 0x8D0 to 0x8EF, each twice), which lays them up from the
  horizon and fills the rows above with 0x8D0 (S 0x14BA to 0x151A; `readRampRows`).

## SUPER HANG-ON's dump

`npm run research -- super-hang-on-read` ([Development](development.md#road-data-commands)) checks and reads the ROM
zip and writes `superoutride.super-hang-on-road-data`, `super-hang-on.json` in its dump directory (or
`--out`): the ROMs'
names and CRCs; the sections' positions; the courses; every section (number, block, sky, colors as words and RGB555,
curves, heights, scenery, road path); the goal; the height tables and scenery types the points name; the stripes; the
sprites the scenery shows (size list, sizes, hit width); the gates' parts with their sizes and how each comes out; the
palettes these use; the grids; and each section's background (number, palettes, tile map). It refuses a section that
runs in more than one course and a sprite past the table.

## SUPER HANG-ON's plan

The road is the road path P itself: one road, no width points. A course's heading table is its sections' road paths'
headings (each its vector's direction) in running order, section k's position p at 2049k + p, then the goal's, straight
ahead, the original's 200 positions past the finish. It becomes P by the [plan from a heading
table](original-road-data.md#plan-from-a-heading-table), its lanes a lane either side (8.97 m); no turn is widened.
The curves are only recorded in the dump: they follow the path roughly (radii 0.79 to 1.56 times the
path's, their joints up to 13 positions off), so nothing is checked against them.

How far each course's plan lies from its table's line, each position a step along its ends' mean heading, the
conversion reports (`positionDrift`).

A course's P is a straight of 183.0 m (AFRICA, EUROPE) or 183.4 m (AMERICA, ASIA) before GO ([The road's
plan](original-road-data.md#the-roads-plan)), then its table's plan.

## SUPER HANG-ON's profile

A course's rise table is its height tables' grades along it, section k's position p at 2049k + p, then the goal's,
level; it becomes the profile by the [profile from a rise table](original-road-data.md#profile-from-a-rise-table), the
straight before GO level.

- **Tables along the road.** A height point starts its table where the road reaches it (the main CPU passes the
  table's number to the sub CPU when its position passes the point's, 0x657E), its vectors one a position (the sub CPU
  advances it by the road's advance, the long at 0x260074), the table running on into the next section. The sub CPU
  takes a table only when it has none: one runs until its projection, 33 steps of two vectors ahead (`moveq #$20, d6`
  at 0x16BA), meets its end, 64 positions before it, and a point the road reaches meanwhile is passed by. Five are, each
  reached while a longer table runs: AFRICA's third section's at 1000 (table 2), ASIA's second's at 1400 (14) and
  third's at 900 (12), AMERICA's fourth's at 900 (17) and EUROPE's sixth's at 1000 (7).
- **Grades.** A vector (x up, y along) is a direction of the road: a position along it rises by its sine, x / √(x² +
  y²), as the stripes and objects stand at positions. The sub CPU sums a table's vectors two a step ahead of the camera,
  turns each sum (X up, Y along) by the camera's pitch at 2^14 (`moveq #$E, d1` at 0x1682) and raises the step's lines
  by it over its depth, shifted down 4 bits into a line's height (0x14AC) and 4 again to a scanline (0x154C): a pinhole
  of focal length 2^(14 − 4 − 4) = 64 scanlines (`hillsFocalLength`), 6 positions behind, on a screen of 224, so a lens
  ratio of 64/224. By the [grades' rule](original-road-data.md#profile-from-the-originals-screen) the grade is f ×
  sine, one factor for the four courses, the lens ratio 64/224 = 0.285714 (K, 2026-12-06); the steepest grade its
  courses' profiles reach at f = 1 is 0.932012 (by table 2's (−3818, 1484), whose sine is 0.932069), so its steepest
  grade is 26.6 %. It depends on the positions and 4096
  alone, not on the lateral scale. K's researcher measured both ways on this game's screen: the sine fits best at 0.277 to 0.287
  times (1.13 to 1.27 rows), f within 0.04 to 0.08 rows of it.
- **Resolution.** The vectors' heading resolution times f, 1.5 / 4096 × f ([plan from a heading
  table](original-road-data.md#plan-from-a-heading-table)); the profile's grade lies within it of the table's at every
  position.

Its top speed is the turbo's (0x117, `cmpi.w #$117` at 0x64A2, shown as 0x117 × 0x117 / 0xF0 = 324.34 km/h); the
courses' runs, heights and steepest grades are the conversion's report's.

## Placing SUPER HANG-ON's scenery

A course's scenery stands where the main CPU's program brings it out and it passes the bike, the program run tick by
tick from the course's start in the limit of a speed falling to 0 ([Time made into
position](original-road-data.md#time-made-into-position)), its objects in their order (`courseScenery`):

- **Object 7.** Past the section's last position, the next section begins at 0 with its points.
- **Object 8.** The road advances 0x97 × speed / 65536 positions, at the top speed (0xF1) 0.555: below a position a
  tick, so the cursor steps every position at any speed.
- **Object 11.** A scenery point is taken when the position reaches it: a cursor at it, its count, its type's pattern
  and first item. While its count lasts and the cursor is at most the position, a step: the cursor moves on a position,
  the pattern turns left once and a counter from 15 counts down, a count spent each time it passes 0; a 1 turned out
  brings out the next item (after the last, the first) into the first free of the eight scenery objects, none if all
  are taken.
- **Objects 12 to 19.** Each object's depth gains the step its speed gives (the word at 0xC5EA + 2 × speed, half the
  speed rounded down), and at 0x1FF0 (`cmpi.w #$1FF, d0` at 0x71A0 on the depth's top 12 bits) it passes the bike and
  stands at the road's position: in the limit through the speeds the divisor divides, the even ones ([Time made into
  position](original-road-data.md#time-made-into-position)), half a depth unit for each 0x97 / 65536 positions, 0x1FF0 ×
  0x97 / 32768 positions (37.68) after it comes out.

Objects still coming when the last section ends stand in the goal's positions; none does. AFRICA brings out 1018
objects (160 found no free object), ASIA 1619 (346), AMERICA 2253 (329) and EUROPE 2908 (347).

## SUPER HANG-ON's courses

`npm run road-data -- super-hang-on-course` ([Development](development.md#road-data-commands)) writes the four LINEAR
courses, `super-hang-on-africa` (AFRICA), `super-hang-on-asia` (ASIA), `super-hang-on-america` (AMERICA) and
`super-hang-on-europe` (EUROPE), at its conversion version (`SUPER_HANG_ON_CONVERSION_VERSION`), the pictures their
objects show and their skies, or with `--check` fails where one differs; it reports the metres a position and a unit
(`metresAPosition`, `metresAUnit`) and each course's Sections, length, objects, runs, elements, its plan's distance from
its table's line (`positionDrift`) and its grades:

- **Stations.** A course position (section k's position p is 2049k + p, the goal's after the last section's) is its
  station along P. GO, the bike at the first section's position 0, is station 183.0 on AFRICA and
  EUROPE and 183.4 on AMERICA and ASIA, the camera's distance behind the car grid's sixteenth slot, 180 m behind the
  frontmost rival (3.01 m and 2.58 m ahead of the bike; [The road's plan](original-road-data.md#the-roads-plan)).
- **Lanes.** a and b, 4.96 m each, either side of P, each to its lines' inner edges; the centre lane a, its centre half
  a lane left of P (`centerLateral` −2.48). Its road is a racing road whose track, from its edge bands' inner edges, is
  three lanes, 10.8 m (`TRACK_LANES`; K, 2026-12-08; [Length and time](original-road-data.md#length-and-time)), the
  one measure of SUPER HANG-ON's sizes across and up; its lines and its centre line lie on its track and set no scale.
  Its edge bands are `KERB` on the sections whose edge stripes are two colors,
  neither the surface's ([Kerbs](original-road-data.md#kerbs)), and its track's `ASPHALT` elsewhere. The camera stays the same for every vehicle (changing it per
  series would mean baking the vehicles' pictures again); the original's camera, higher and nearer, still shows the road
  and objects at the bike 1/0.847 times as large as this game does.
- **Cross-section.** The road ROM draws one road at a size proportional to its line, a feature's edge u units from the
  centre at u × line / 224 pixels (as an object's x, the `divs.w #$E0` at 0x7262): each edge's u is 224 times its
  pixels' slope against the line over every line on which each edge is drawn on both sides (17, 18 and 20 to 189), the
  left's and right's mean, each edge found outward from the line's centre (`ROAD_LINE_CENTRE`). The centre line is ±4.58
  units, the lines 238.13 to 249.79, the shoulder the surface's, the edge bands 259.20 to 293.80. Its track, between the
  edge bands' inner edges, 518.40 units, is 10.8 m, so a unit is 0.0208330 m, and a lane, the road's half to its lines'
  inner edges, 238.13 units, 4.96 m: the road, objects' x, pictures, bodies, gates, the crowd and the figures, and the
  grids' spacing across are all in it. The ground reaches the bike's [lateral
  limit](original-road-data.md#the-ground-beside-the-road), 500 units (10.416 m) from P (the word at 0x8850, which
  0x812C reads), 5.455 m beyond the lanes. The road is `ASPHALT`; each section's ground its colors' material
  ([The ground beside the road](original-road-data.md#the-ground-beside-the-road); AMERICA's fifth `SAND`, EUROPE's sixth `GRASS` and seventh
  `ASPHALT` by K's table).
- **Colors and stripes.** Over each section's stretch its ground, then its surface over the asphalt (to the edge bands'
  outer edges), then its lines, edge bands and centre line over that, each pair's halves as the bike's line shows them
  over the phases (`stripeRates`): half 0 over the first half of each period and half 1 over the second, 32 × 34 × 0x97
  / 65536 positions (5.8556 m), the edge bands' half of it, counted from GO along P at phase 0, the conversion's
  choice where the original's is whatever its runs left. Each section's colors run from where its sky comes in (position 1930 of the section before; the
  first's from the course's start) to where the next's does, changing over the change's 84.31 m ([A section's
  change](#super-hang-ons-programs), [Sky baking](original-road-data.md#sky-baking)).
- **Sections.** One a section, from its position 0 to the next's (the first from the course's start), and one the
  goal's, each cut again where its road comes near itself ([the Sections' cuts](original-road-data.md#sections-cuts)). They join by lane a.
- **Objects.** Each scenery item stands at its station, its x units right of P, showing its sprite's picture as the
  original shows it (mirrored or not, in its palette), with a body its hit width wide (pixels at the bike's line,
  224/191 units each, either side) or its colored pixels' width ([Chosen lines](original-road-data.md#chosen-lines))
  where narrower. A picture is its sprite's largest size on its
  texel grid by [chosen lines](original-road-data.md#chosen-lines), a pixel 224/191 units across and 224/191 × the pixel
  aspect down, by [the sprites' rules](original-road-data.md#pictures-from-the-extract) (its pen 10 a
  color), its base point the middle of its bottom edge, in every palette it is shown in; the goal's
  pictures are `shangon-frame-<address>`. A use in palette 0x3F, a shadow alone, is not placed (K, 2026-12-11): the
  12 placements of sprite 059 (112 × 142 pixels) on ASIA and EUROPE, the conversion's report's `shadowOnly`. The
  shadows painted at 21 standing pictures' feet are taken, and 10 kept: 8 by the rule, and 062 and its mirror image by K's table, the black at its pillar's sides its body ([Shadows at the feet](original-road-data.md#shadows-at-the-feet)). The pictures are published by the [rules of the
  originals](original-road-data.md#rules-of-the-originals).
- **Gates.** START, all six parts, its signal's lamps off (K, 2026-12-05: a start's signal stands with its lamps off; the
  original lights them in the countdown), stands where it passes the bike, 1.70 positions past GO;
  each CHECK, five parts, where it passes the bike, 37.68 positions after it comes out (as the objects above); GOAL,
  five parts, at goal position 37.68. Each is its legs and a band ([Things of several
  pieces](#things-of-several-pieces)), with no body, as its parts have none. The checkpoints `<course>-CP<n>` are at the CHECK gates and the finish
  `<course>-GOAL` at GOAL.
- **Grids.** By [the grid's rule](original-road-data.md#the-grid), on lanes a and b: the bike grid's the original's
  bike at GO on P (a game's start clears its x, 0x85B0) and its seven rivals (`readGrid`), each where the scenery the original draws on its line stands (K, 2026-10-25; `rivalAhead`): its depth
  reads its line in 0xCE40 (0x7990), the scenery's depth on that line is the middle between the last of 0xD240's depths
  drawn above it and the first below, and stands as far ahead as a gate part at that depth; the start line at the
  frontmost rival, the general form's two rows 3 m behind the original's bike and 6 m, and the car grid's from the line
  in lane a to the sixteenth 180 m behind it. AFRICA and ASIA keep their places as they are; on AMERICA and EUROPE
  bodies would overlap (on EUROPE the rival straight ahead, x −6, 1.72 m ahead of the original's bike; on AMERICA two
  rivals 0.21 m apart across, 1.72 m along), so their places spread from the frontmost by 1.382, that pair a bike's
  length apart.
- **The goal's crowd and the ending.** The ending's figures, as its last frame shows them (their frames, palettes, x
  and height above the road: K's reading of the original's run), and the goal's scenery points' items stand where their
  depths on the ending's last tick put them, as far beyond the bike as any object at that depth (`ahead`; K,
  2026-10-28; `endingPlaces`). Time made position as the scenery's: the race ends on the first tick from goal position
  36 (above 0x23), its advance going to 0, and the speed is cleared (`clr.l ($260078).l` at 0x804A). The ending's
  depth, 0x1ED0 from the goal (`move.w #$1ED0, ($2600EA).l` at 0x67B6), falls 0x40 a tick (`subi.w #$40` at 0xB736)
  until below 0xFA0 (`cmpi.w #$FA0` at 0xB634), to 0xF90; then the speed is 0x53 (`move.w #$53, ($260078).l` at
  0xB7AC), the crowd's depth is the ending's less 0x60 (`subi.w #$60, d2` at 0xB7CC), and each tick the depth gains
  the speed's step, 41, until it reaches 0x1FF0 (`cmpi.w #$1FF0, ($26, a5)` at 0xB82A): 103 ticks, each 0x97 × 0x53 /
  65536 positions, the bike at goal position 55.6976. There the ending's depth is 0x200F and the crowd's 0x1FAF: the
  figures stand at 55.5547, 0.1429 behind the bike, and the crowd at 55.9971, 0.2995 beyond it.
- **Skies.** Section k's (0 from) is `shangon-<course>-<k + 1>-sky`, its background baked ([SUPER HANG-ON's
  backgrounds](#super-hang-ons-backgrounds)): from its first Section's start, the next section's from position 1930,
  where the original redraws the background, over the change's 84.31 m ([Sky baking](original-road-data.md#sky-baking)):
  there (M 0x6678) M 0x66F2 to 0x6716 clears both bands of its four pages at once and M 0x673C → 0x9CF4 draws its eight
  parts, one a tick, as its set-up draws all eight at once (M 0x9E0E, from M 0x10E2 and 0x120C); the goal's Section
  shows the last section's. At heading 0 the original's back band's pixel 1370 of 1536 is at the screen's middle, here
  1370 × 1504 / 1536 of the sky's 1504: the course's yaw origin is 77.0° ([Sky
  baking](original-road-data.md#sky-baking)).
- **Profile.** The [hills](#super-hang-ons-profile) ([Profile](original-road-data.md#profile)).

### Things of several pieces

SUPER HANG-ON's gates ([Things of several pieces](original-road-data.md#things-of-several-pieces), K, 2026-11-06)
keep their legs and signal as pieces, and their corners and banner are one band (`super-hang-on-joined`):

- **What it puts out at once.** A gate as it comes out (START 0x6E48, CHECK 0x6E06, GOAL 0x6DC2; [SUPER HANG-ON's
  sprites](#super-hang-ons-sprites)): the parts it turns on, at one station. The corners float on the legs and the banner
  on the corners, the signal touches the left leg, so START's six parts are one thing and CHECK's and GOAL's five another.
- **Kept, and the band.** The legs (076 and its reflection) stand in START's thing and in CHECK's and GOAL's, two
  arrangements, so every gate keeps its pieces: the legs and START's signal stand as their own pictures. The corners
  (075 and its reflection) and the banner (0x13702) touch one another and are placed apart nowhere: one band, the same
  in every gate but for the banner's palette. Every one, the gates' other placements counted with it (the scenery, the
  crowd and the ending's figures), is planned before the courses are laid.
- **Its picture.** Laid at the original's own size, its parts' largest sizes, a pixel 224/191 units, as the program
  draws them on the bike's line, 191, where a largest size is drawn 1:1: a part's middle x × 191 / 191 pixels right of
  the gate's (`divs.w #$BF` at 0x74F2) and its bottom lift × 191 / 192 pixels up (`divu.w #$C0` at 0x7448), each cut
  toward 0 as the divides cut: the corners' lift 112 is drawn 111 pixels up, the banner's 145 144. Its pieces are drawn
  in the sprite list's order, a later one over those before: each frame the program runs the objects from 0x63800 up
  (0x1264), each routine writing its line in `$14` (a gate part's from its depth, 0x748E) and adding its number to the
  box at 0x61C00 its line less 0x80 gives (0x7C90); the boxes are read from 0 up (0xA6A4), each object in that order
  numbered in `$6` and writing its sprite at 0x61400 + 12 × that number (0x2C3C), and the list is copied in that order
  to the sprites (0x184C). A gate's parts have one depth (0x1E80 as they come out), so one line: they are drawn in
  their objects' order, 27 to 32, the legs, the signal, the corners and the banner last. Each part's pen 10 is a
  color, the corners' black braces among them.
- **Its place.** The band stands at the gate's station, its outer edges' middle, at its lowest colored row's height.
  Named `shangon-joined-075` by its first drawn part, drawn in the banner's three palettes 0x2E, 0x2F and 0x30
  (`p045+p046`, `p045+p047`, `p045+p048`); 52 placements. A gate's pieces and band are written together at their
  middle across, in their objects' order, the band after the legs and the signal, as the original draws it over them.

## SUPER HANG-ON's read account

The conversion's report holds its [read account](original-road-data.md#the-read-account) (`super-hang-on-account`), a
row a table summed over the four courses' sections, each record counted where the course table runs it:

- **Scenery points** (M 0x6AF0, object 11): each section's points to their end. A point is placed when an item it
  brings out stands ([Placing SUPER HANG-ON's scenery](#placing-super-hang-ons-scenery)); one object 11 never takes
  lies past its section's last position (M 0x676E), `off-course`; one taken that brings out its items with no object
  free, the original dropping them so none stands, draws nothing: `empty` (three, each bringing out one item).
- **The goal's scenery points** (M 0x6816, the longs at 0x1801A): each course's points to their end, placed as the
  goal's crowd; a point whose type has no items is `empty`.
- **Gates' parts** (M 0x6E48): the six templates at 0x7274, each placed when a gate shows it.
- **Skies** (M 0x6900): each section's 32 sky words, placed as its sky's ramp.
- **Backgrounds' palettes** (M 0x1DCC): each section's background's list entries. An entry is placed when a tile word
  of its bands names its palette. One a later entry of the list loads again is `empty`, and so is one no tile of its
  background names: the 124 of these are palettes 12 to 124, each named by another section's background and by no tile
  of this one's, its pages included, and above the text's palettes (0 to 7), so nothing draws with it while the
  section shows.
- **Backgrounds' tile maps** (M 0x9CFA): each section's eight steps' parts, a part placed when it draws in a band
  ([SUPER HANG-ON's backgrounds](#super-hang-ons-backgrounds)), `empty` when it draws only in rows not shown.
- **Background numbers** (M 0x671E): each section's byte at 0x9EB4, placed as its sky's change.
- **Road and ground colors** (M 0x6900): each section's four road pairs and its ground's, placed in its stretch.
- **Stripes** (M 0x16EA): the 32 phases' tables, each placed in the stripes' rates.

SUPER HANG-ON has no passages.

## SUPER HANG-ON's constants

SUPER HANG-ON's own constants and fixed rules, which its ROMs do not hold, are these (`super-hang-on-constants`,
[Rules](original-road-data.md#rules-of-the-originals)); the constants the originals share are [Original road
data](original-road-data.md#shared-constants)'s.

| Constant        | Value                                                       | Why                                                                                                                                                                |
| --------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ENDING`        | the ending's figures by course: frames, palettes, x, height | K's reading of the original's last frame of its ending (K, 2026-11-01): the program holds it as running objects, not a table                                       |
| `ROAD_MATERIAL` | `ASPHALT`                                                   | the road's: the ROMs hold no material, so K's (2026-10-25); the ground's is read from its colors ([shared rule](original-road-data.md#the-ground-beside-the-road)) |
