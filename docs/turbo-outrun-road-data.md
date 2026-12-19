# TURBO OUTRUN road data

How TURBO OUTRUN's ROMs are read (its ROM set, programs, tables, dump and conversion). The rules every original is
raised by and the parts the originals share are [Original road data](original-road-data.md)'s.

TURBO OUTRUN's course is raised from MAME's `toutrun` (Turbo Out Run, the Out Run upgrade, FD1094 317-0118); the other
cabinets' sets are only compared. It runs on OUTRUN's hardware and its program is OUTRUN's remade: where its formats are
OUTRUN's, [OUTRUN's](outrun-road-data.md) sections describe them, and its own ROM set, programs and tables are described
here as the road data tool reads them. Its main CPU's program is encrypted for instruction fetches alone ([No
decryption](original-road-data.md#rules-of-the-originals)). What only the encrypted code holds was read from the program
decrypted locally (K, 2026-10-25) and is written into the tool with its reason.

## TURBO OUTRUN's ROM set

Each CPU's program is 128 KiB parts, each interleaved from a ROM of its even bytes and a ROM of its odd bytes, as
OUTRUN's are; the main CPU has three parts:

| CPU  | Addresses       | Even bytes      | Odd bytes       |
| ---- | --------------- | --------------- | --------------- |
| main | 0x00000–0x1FFFF | `epr-12513.133` | `epr-12512.118` |
| main | 0x20000–0x3FFFF | `epr-12515.132` | `epr-12514.117` |
| main | 0x40000–0x5FFFF | `epr-12293.131` | `epr-12292.116` |
| sub  | 0x00000–0x1FFFF | `opr-12295.76`  | `opr-12294.58`  |
| sub  | 0x20000–0x3FFFF | `opr-12297.75`  | `opr-12296.57`  |

Every ROM the conversion reads is found by the [rules of the originals](original-road-data.md#rules-of-the-originals)
(`turbo-outrun-rom.ts`, whose CRC-32s are their one record): `epr-12513.133`, `epr-12512.118`, `epr-12515.132`, `epr-12514.117`, `epr-12293.131`, `epr-12292.116`, `opr-12295.76`, `opr-12294.58`, `opr-12297.75`, `opr-12296.57`; the road ROM `epr-12298.11`
and its copy `epr-12299.47`, the same bytes, one file serving both (as OUTRUN's, 256 lines of 512 pixels, the second
bit plane at 0x4000); the tiles, one bit plane of 64 KiB each, the lowest first, `opr-12323.102`,
`opr-12324.103`, `opr-12325.104`; the sprites, two sets of four, each ROM one byte of a 32-bit
word, the least significant first, `mpr-12336.9`, `mpr-12337.10`, `mpr-12338.11`,
`mpr-12339.12`, then `mpr-12364.13`, `mpr-12365.14`, `mpr-12366.15`,
`mpr-12367.16`. The sound ROMs and the key (`317-0118.key`) are not read. The read's OUTRUN zip
(`--outrun-zip`) is a set of its own, OUTRUN's, found by OUTRUN's tables and never mixed with TURBO OUTRUN's ([TURBO
OUTRUN's sub CPU](#turbo-outruns-sub-cpu)).

## TURBO OUTRUN's programs

The main CPU's program is encrypted (FD1094) for instruction fetches alone ([No
decryption](original-road-data.md#rules-of-the-originals)); the [research notes](research/turbo-outrun.md) hold how
what this chapter says of its code was found. Both CPUs are 68000s; the main CPU's 0x26xxxx is the sub CPU's 0x06xxxx, as on OUTRUN's hardware.

- **Constants.** The road advances `speed × 0x12F / 65536` positions a tick (the long at 0x1DDEA), as OUTRUN's; the top
  speed without turbo or tune-up is 324 km/h (the word at 0x1DDE2); a right-side object stands by the left road past
  road width 280 (the word at 0x1DE04); scenery is brought out into the 108 objects from object 2 (the words at
  0x228D4).
- **Legs.** The 16 stages run in four legs of four: each leg's first four bytes of its eight at 0x1E018 number its
  stages, 0 to 15 in turn. A stage begins at road width 450 from its leg's start, 220 after a continue (the words at
  0x1DE14 + 2n).
- **Names.** The name records at 0x11578, {word text RAM offset, byte palette, byte count − 1, 14 characters}, read in
  turn by that format, a blank one passed over, spell the stages, each letter two tiles, its lower one a row below.
  Right after WASHINGTON's and ST LOUIS's the program draws a tile record, {long address in text RAM, word count − 1,
  word base 0x8100, the byte 0x2E}: the font's dot in the name's lower row, at its columns 12 and 4. A stage's name is
  as the original draws it, its record and the tile record after it together, the spaces centring it left out
  (`readNameRecords`): WASHINGTON D.C (the original draws no dot after C) and ST. LOUIS. A stage's ids' stem is its
  name's words in lower case joined by hyphens, a dot parting words as a space does (`stageSlug`).
- **Stage blocks.** Stage n's block is the long at 0x1E042 + 4n, nine longs as OUTRUN's: the sky word, the centre
  line's, lane lines', edges' and surface's four palette words each, the ground word, then the curves, widths and
  heights, and scenery, each in OUTRUN's format ([Main CPU](outrun-road-data.md#main-cpu)). The sky word numbers its
  ramp, the long at 0x232E0 + 4 × it (64 words); the ground word its 16 words, the long at 0x230A0 + 4 × it, the 15th
  and 16th its halves, the 14 before the far ground's ([The far ground's colors](original-road-data.md#the-far-grounds-colors)). Every stage has its gate at scenery point 1358: one CHECK POINT gate (type 3), the last stage's
  GOAL (type 68).
- **Scenery types.** Type t is the long at 0x39B16 + 4t: {signed word turn (negative turns the pattern's 32 bits, else
  its upper 16), long pattern, u8 items, u8 step}, then 8-byte items {u8 flags (bit 0 mirrors, bit 1 sets its depth to
  the word (b6, b7)), s8 x (× 16 road units), signed word y, word kind, u8 b6, u8 b7}.
- **The start.** Leg l's start objects: the long and word at 0x7B46 + 8l, items 0 to c of the list it names, each
  setting its depth; item c / 2 − 1 is written over and never shown. Its start figures are 24-byte records {word x, word height, word
  line, word 0x007F, word palette, long size list, long routine, long, word}, lying from the start table's end (leg 0)
  or the previous leg's start items' end to its own items, each checked by its word 0x007F (`readStartFigures`): 5, 9,
  4 and 25. The countdown's encrypted code (0x5446) moves them; each keeps its record's line and what the motion leaves,
  and takes the described values for what it changes by the countdown's last tick, at GO, with
  whether it is drawn mirrored and its pixel (`START_MOTION`). The signal and the signal lights are the exception: no
  tick with their lamps off is read, so they keep their record's own picture and palette, the countdown's first (K,
  2026-12-05).

## TURBO OUTRUN's sprites

- **Kinds.** Kind k's record is the 16 bytes at 0x28038 + 16k: {long size list, s8 hit left, s8 hit right, u8 flags (bit
  0 half scale, bit 1 casts the shadow picture, bit 2 its pixel 10 shades), u8 routine, word palette, word collision
  class (0xFFFF none), two words}. The routine byte indexes the longs at 0x9304. A size list holds sizes of 10 bytes
  {word width, word height, word words a row, u8, u8 bank, word first word}: five, the largest first, but nine for
  routines 0x0C–0x14 and 0x24 and sixteen for 0x18–0x20, the farthest first. Those strips choose a size by depth from
  128 entries {u8 place in the size list, u8 scale}: at 0x2B6E2 for 0x0C–0x14, at 0x2B5E2 for 0x24. The shadow picture
  is the size list at 0x2667A.
- **Palettes.** Sprite palette p is the 14 palette words at 0x2470 + 28p, pixels 1 to 14.

## TURBO OUTRUN's backgrounds

- **Backgrounds.** Stage n's background number is the byte at 0x2ABF8 + 8 × its leg + its place in the leg (the same at
  0x1DA52). Its entry at 0x2AC18 + 12 × number is {u8 front rows, u8 back rows, long front data, long back data, word
  offset}, its layers in OUTRUN's format ([Backgrounds](outrun-road-data.md#backgrounds)) but for rows not written,
  which hold tile word 0x0020. A leg's start loads tile palettes 8 to 127, each the 8 words at 0x22A56 + 16 × its byte
  at 0x229DE; each stage then applies its patch (`PALETTE_PATCHES`, the encrypted code's as described), so a stage shows its leg's
  patches to it.
- **Skies.** A stage's sky is baked ([Sky baking](original-road-data.md#sky-baking), `stageBands`) from its background's
  two layers, page by page with the last page leftmost: the front its four pages (2048 pixels), the back its three
  (1536), each 32 rows of tiles. The tile ROMs `opr-12323.102`, `opr-12324.103` and `opr-12325.104` are three bit
  planes, the lowest first, 8 bytes a tile, bit 7 the leftmost pixel; a tile word's tile is its bits 0–12, tile 64p to
  64p + 63 in palette p; a pixel 0 is transparent, any other the stage's palette's word. Both layers' last row is the
  entry's offset − 1 rows below the horizon (the offset is 10: their last 10 rows lie under the road). At the road's
  heading h the front scrolls F = −h and the back ⌊3 (F & 0x7FF) / 4⌋ (M 0x1D0EE to 0x1D14A, encrypted, read from the
  program decrypted locally), both 0 at heading 0, so by the layers' middles ([Sky
  baking](original-road-data.md#sky-baking)) the screen's middle shows the front's pixel 1888 and the back's 1376, each
  band's middle. The ramp is the stage's sky ramp, laid as the hardware's road
  code lays it ([Sky baking](original-road-data.md#sky-baking), `rampRows`), the sub CPU's line list OUTRUN's bytes at
  0x1264.

## TURBO OUTRUN's sub CPU

- **Road paths.** Stage n's is the long at 0x1224 + 4n: 1496 heading vectors in OUTRUN's format, beginning and ending
  straight ahead (0, 4096), each turning 0° or ±360°.
- **Height tables** are the longs at 0x2156 + 4 × number, OUTRUN's 225 tables at addresses 0xB4 earlier.
- **Stripes** are the 32 phases of 512 words at 0x109EE, as OUTRUN's.
- **Lines.** The road's 512 lines, `move.w #$200, d3` at S 0x1E82 ([The programs'
  clock](original-road-data.md#the-programs-clock)).

Where the research notes say a table is OUTRUN's, the read checks it against OUTRUN's ROM set: the 225 height
tables, the stripes, the approach table (the main CPU's 0x48010, OUTRUN's 0x28000) and the sub CPU's road drawing
(0x1280–0x2155, OUTRUN's from 0x1334), which differs only where it addresses the height tables. Its tables, clock and
line distances being OUTRUN's, the [grades' pieces](original-road-data.md#profile-from-the-originals-screen) solved from
OUTRUN's serve it, checked from `toutrun.zip` alone.

## Placing TURBO OUTRUN's scenery

TURBO OUTRUN's objects are brought out and approach as OUTRUN's do ([Placing
scenery](outrun-road-data.md#placing-scenery): the tick's advance, the approach table, the road position the car's),
with its own values and control (`turboOutrunObjects`). Each leg runs from GO tick by tick in the limit of a speed
falling to 0, its waits at the top speed, 324 km/h, a tick 1.498 positions ([Time made into
position](original-road-data.md#time-made-into-position)):

- **The start.** The leg's first stage begins with its start objects in the objects, at their lines; one at line 0
  never moves and never shows.
- **Stage ends.** At T + 13, T the tick the gate's judging post (routine 0x28) reaches the car's line, the next stage
  begins at road position 0 with its points from the first. Its background comes in at T + 11. At a leg's last stage
  the car stops at T + 2 instead: its control stops, and the objects still coming stand where they would pass the car
  driven on.
- **Advance.** The road position gains `km/h × 0x12F / 65536` positions; the tick's advance is the phase's gain, in
  the limit a unit at a time from the leg's GO ([Time made into position](original-road-data.md#time-made-into-position)).
- **The control.** A point is taken when the road position reaches it (one a tick), its count times its items to bring
  out. While its cursor (its position, one more each tick) is not past the road position and items remain, the type's
  pattern turns step + 1 times, in the limit once each position (its 32 bits where its turn is negative, else its upper 16); each 1 turned out brings out
  the type's next item, in order, into the first free of the 108 objects, or none where all are taken.
- **Approach.** An object appears at line 1, or at the line its item's flags' bit 1 sets, and approaches by the table
  at 0x48010 (OUTRUN's 0x28000's contents) by each unit of advance, the far strip (routine 0x24) at half the rate. It
  stands where it first reaches the car's line, 0x180, and vanishes at 0x1FF, a strip (routines 0x0C to 0x24) at
  0x1F8.

`npm run road-data -- turbo-outrun-read` prints where the stages end and how many objects stand, with the 108 objects
and with no object wanting.

## TURBO OUTRUN's dump

`npm run road-data -- turbo-outrun-read` ([Development](development.md#road-data-commands)) checks and reads the ROM
zip and writes `superoutride.turbo-outrun-road-data` version 3, `turbo-outrun.json` in its dump directory: the ROMs'
names and CRCs; the constants; the legs; the name records; every stage (block, colors, sky ramp, ground, curves, widths
and heights, scenery, road path); the height tables its points name; the scenery types, the kinds their items and the
start objects name, the size lists, the shadow's largest size and the palettes; the start objects and figures; each background's layers and each stage's tile palettes with the patches; and
the comparison with OUTRUN's tables. It refuses a ROM set, order, name, path, gate or table that differs from the
values the tool holds.

## TURBO OUTRUN's courses

`npm run road-data -- turbo-outrun-course` ([Development](development.md#road-data-commands)) writes a LINEAR course for
each of the original's four legs, the stages between the stops where it halts the car and goes through another screen
(K, 2026-10-26): `turbo-outrun-section-1` (NEW YORK, WASHINGTON D.C, PITTSBURGH, INDIANAPOLIS),
`turbo-outrun-section-2` (CHICAGO, ST. LOUIS, MEMPHIS, ATLANTA), `turbo-outrun-section-3` (MIAMI, NEW ORLEANS, SAN
ANTONIO, DALLAS) and `turbo-outrun-section-4` (OKLAHOMA CITY, DENVER, GRAND CANYON, LOS ANGELES), named TURBO OUTRUN SEC.1
to SEC.4 (K's SECTION 1 to 4); at its conversion version (`TURBO_OUTRUN_CONVERSION_VERSION`), and the stages' skies; with `--check` it fails where one differs. Here a leg is the
original's, not a course's Section. Its amounts are the original's in the speed-0 limit, with its 108 objects
([Placing TURBO OUTRUN's scenery](#placing-turbo-outruns-scenery)); its objects stand as
[TURBO OUTRUN's objects](#turbo-outruns-objects) says. Every leg's course is made by one rule:

- **Stages.** A 174 m straight before GO, the camera's distance behind the car grid's sixteenth slot 168 m behind it,
  the leg's first stage's position 0 ([The road's plan](original-road-data.md#the-roads-plan)), then its stages in
  running order, each from its position 0: a stage before the leg's last to its end (T + 12, 1420.411, a leg's first
  1420.436), where the next begins; the leg's last to its road path's end, 1496, the original's road past its gate, its
  finish (the CHECK POINT gate at 1402.435, 93.6 positions before it; LOS ANGELES's GOAL gate at 1399.476, 96.5; K,
  2026-10-28).
- **Plan.** The road path P is the course's heading table: each stage's road path's headings at its positions on the
  course (a stage's start plus its own position, a position 2.002689 m), carried on straight ahead past 1495, with which
  every path ends, as it does before any stage's end (by 1411 at the latest), then the course's end. It becomes P by the
  [plan from a heading table](original-road-data.md#plan-from-a-heading-table), a turn tighter than its lanes keep
  widened over three positions. Its curves are only recorded in the dump: some turns are not among them (INDIANAPOLIS's
  from 882, its curves LOS ANGELES's), so nothing is checked against them. Which turns are widened, and how far P lies from its table's line, the
  conversion reports (`widened`, `positionDrift`).
- **Width.** The width points each stage runs (those before its end), by OUTRUN's rule ([Main
  CPU](outrun-road-data.md#main-cpu)), from the leg's start width at the entry (450, the word at 0x1DE14 for its first
  stage): a stage played on starts at the width the stage before it left, still approaching that stage's target. The
  width is laid straight between the points' corners, as [a lateral changed straight between
  points](original-road-data.md#a-lateral-changed-straight-between-points) is.
- **Cross-section.** The road ROM's nearest line, checked (`checkTurboOutrunRoadRom`), draws each road: the lane lines from 66 to 79 units (value 1); the edge band from 214 to
  250 in three parts, 214 to 223 (2), to 246 in the lines' color (1) and to 250 (2); neither a centre line nor outer
  lines. Road 0's centre lies w left of P, road 1's w right, drawn together as [two
  roads](original-road-data.md#two-roads). At w = 218, most of the course's width, they show six lanes, the
  lines at ±145.5 and ±290.5 and road 0's edge band 8 wide between the middle two. A road unit is `UNIT_METRES`
  (`turbo-outrun-cross-section`): its road is a public road whose middle lies within a lane, between its lane lines'
  middles, 145 units, a lane (`LANE_METRES`; [4. Length and time](original-road-data.md#4-length-and-time), K,
  2026-12-08), so a unit is 24.828 mm; its outer lanes, ending at its edge bands, are not measured.
- **Lanes.** The lanes over two roads' rule ([Two roads](original-road-data.md#two-roads)) from this road's picture:
  its lane lines' middle 72.5, its outer lanes' outer edge the edge band at 214 and its half width 250. a and f are
  141.5 units (3.513 m), b and e 145 (3.6 m) from w = 72.5, and the roads' outer edges lie at ∓(w + 214). So w = 218 has no median: the original's six lanes
  there are one road. The centre lane b's centre is road 0's (−w) where both its lines show (w ≥ 72.5), else
  −(w + 72.5) / 2: the Section's `centerLateral`, taken from the width at every point the lanes' widths are written
  at.
- **Stations.** A course position, a stage's start plus its position, is its station along P. GO is station 174 ([The
  road's plan](original-road-data.md#the-roads-plan)).
- **Colors and stripes.** Over each stage's stretch its ground's 15th and 16th words, then its surface over the
  asphalt, then its lane lines and edge bands as the roads' picture shows them, each in its pair's halves (road 1's are
  road 0's on every stage), by halves of OUTRUN's stripe period (6.320988 m) placed as OUTRUN's are ([its
  colors](outrun-road-data.md#course-documents)) from each course's GO along P, where the phase word is 0 again: the
  sub program reads OUTRUN's stripe table from S 0x1A08. The next stage's colors come in over its change (Skies, [Sky
  baking](original-road-data.md#sky-baking)), the leg's first stage's at the course's.
- **Materials.** ASPHALT under both roads (each centre ± 250 units, its edge bands among it),
  and between them where the ground there is narrow ([Two roads](original-road-data.md#two-roads)); the ground's material, each stage's by its ground's colors ([The ground beside the road](original-road-data.md#the-ground-beside-the-road);
  ATLANTA `SAND`, NEW YORK, CHICAGO and LOS ANGELES `ASPHALT` by K's table), beyond the
  outermost lanes to the car's [lateral limit](original-road-data.md#the-ground-beside-the-road), 500 units from its
  road's centre, 286 units (7.101 m) beyond the outermost lanes. The limit is OUTRUN's rule: 0x16266, called each tick
  from 0x157A4, holds the car's x (0x260050) within the word it adds at 0x16274, 0x1DDF6 (500), of its road's centre,
  with no narrower limit while the roads part. The instruction is encrypted, so the tool writes its address
  (`LATERAL_LIMIT`) and reads the word, a plain table entry, from the ROMs. The limit is K's decision (2026-10-25). An edge band
  beyond the lanes is `KERB` on the stages whose edge stripes are two colors, neither the surface's ([Kerbs](original-road-data.md#kerbs)).
- **Sections.** One a stage, joined by lane b, each from where the stage before it ends. Each is cut again where its
  road comes near itself ([the Sections' cuts](original-road-data.md#sections-cuts)); the cut ones are `<stage>-2` on. 5, 6, 6 and 7 Sections.
- **Gates.** The grids by [the grid's rule](original-road-data.md#the-grid), on lanes a and b: the car grid's first
  slot at GO at lane b's centre, the left road's, the start line there, where the car stands at GO (a game's start
  clears its x with the RAM, 0x10E84, sets the width to its stage's start width, 450 at 0x1063C, and the width's first
  change then carries the car from 0 to the left road's centre, 0x1623C, as OUTRUN's); the car grid's second the 959
  beside it, 128 units (3.18 m) to its left at its depth (0xC238 brings it onto the left road, 0xC28E, at the car's
  depth 0x180, 0xC27C and 0x11D28, its x −0x80 at 0xC294 and 0xC29C; the encrypted instructions' value is written into
  the tool, `RIVAL_X`); the general form behind them from lane b to the sixteenth 168 m behind; and the bike grid's
  from the line. A leg's start
  is a game's start for both: the race's set-up for the next leg (0x1034C) clears the car's x (0x10E84) and loads its
  first stage's start width (0x1062E, 450 for stages 0, 4, 8 and 12), and every set-up refills the objects' slots
  (0xFE78, from 0x1041C), the 959's among them, which stands at the car's depth unless the player continues (0x608FE,
  set at 0x1543E by the continue screen alone): the decrypted program's, read locally. Each stage's checkpoint but the
  leg's last's, `<stage>-CP`, where its CHECK POINT gate's post passes the car (1402.435, a leg's first 1402.46), and the finish `<stage>-GOAL`
  where the leg's last gate's does (INDIANAPOLIS's, ATLANTA's and DALLAS's CHECK POINT, LOS ANGELES's GOAL, as the
  original draws them).
- **Skies.** Stage n's is `toutrun-<stage>-sky`, its background baked ([TURBO OUTRUN's
  programs](#turbo-outruns-programs)): the leg's first stage's from the start; the next stage's, with its road's and
  ground's colors, over 288 m from where the stage's change begins (`stageChange`, T + 5), past the stage's Section's
  end into the next ([Sky baking](original-road-data.md#sky-baking)). At heading 0 the original's back layer's pixel
  1376 of 1536 is at the screen's middle, here 1376 × 1504 / 1536 of the sky's 1504: the course's yaw origin is 75.6°
  ([Sky baking](original-road-data.md#sky-baking)). The counts are the encrypted program's, as described,
  so named constants (`CHANGE_STATE`, `CHANGE_COLOR_FRAMES`, `CHANGE_SKY_STEPS`, `CHANGE_SKY_ROWS`),
  their addresses not checked here:
  - the stage's end's state 4 (M 0x10832) sets $60BDC bit 0, its states one a tick from T + 2 (`END_STEPS`), so T + 5;
  - the background routine (M 0x1CDCA) takes it (M 0x1CF00) and starts the colors ($60C5B, M 0x1CF68);
  - from the frame interrupt (M 0x103A) the road's 8 words and the ground's 16 fill in 2 frames and move in 128
    (M 0x108E → 0x1800): 131 frames;
  - from the main loop the sky's 64 colors take one a tick (M 0x157FA → 0x15A10) and the interrupt copies its 31 rows
    one every second frame (M 0x108A → 0x1758): 2 × 65 + 62 = 192 frames, the last to end, 288 m at 324 km/h;
  - the layers change at once by a page flip at T + 11 (`BACKGROUND_FLIP`, `backgroundChange`), within the change.
- **Profile.** The leg's height points, its stages' in turn, run their tables at 324 km/h along the leg, each table's
  piece laid as the [profile](original-road-data.md#profile) says, from 0 at the course's start; the dips. Each leg's heights and
  steepest grade are the conversion's report's.
- **Dips.** Collision class 2 throws the car (its handler at 0x742A, in the decrypted program alone): its boards
  (0x27034), 124 in 96 rows of one to three at a road position, are K's dip (`DIP`) across the road at each row's position
  ([Jumps and dips](original-road-data.md#profile)), not objects: its 2 m face straight at −5 % to its bottom 0.1 m
  deep, back up in 2 m; rows within 4 m join (29 runs of 59 rows). The boards
  are not painted (K).

## TURBO OUTRUN's objects

The course's objects (`turboOutrunPlacements`) stand where the scenery model stands them with the 108 objects ([Placing TURBO OUTRUN's scenery](#placing-turbo-outruns-scenery)), at the course position of their stage's
road position, the start's and the girls' as below; the strips as [TURBO OUTRUN's strips](#turbo-outruns-strips)
says. The items of kind 0 below the road (y −20822) lie wholly below the ground
([Rules](original-road-data.md#rules-of-the-originals)).

- **Across**, road units from P at the road width w where it stands: an item marked by b7 (its flags' bit 1 clear),
  the gates' parts among them, its x × 16; any other x × 16 from road 0's centre (−w) where x < 0, from road 1's (+w)
  where x ≥ 0, but from road 0's where the original's road width (straight between its points) was wider than 280
  (the word at 0x1DE04) as it came out.
- **Height.** Its y road units, half of them for a half-scale kind (its flags' bit 0), 15/14 of them up.
- **Picture.** Its kind's size list, but the walkers' (routines 0x34, 0x38) the first of their frame list (0x8A0E); a
  pixel of its largest size 2 road units, a half-scale kind's 1; mirrored by its flags' bit 0;
  in its kind's palette, a blinking kind's (0x2C, 0x30, 0x40, 0x44) as its record has it. A board stands on its
  routine's anchor by [the sprites' rules](original-road-data.md#pictures-from-the-extract), its pen 10 transparent
  where its kind shades and a color else, and across at the middle of its kind's hit extents.
- **Anchor.** Each routine sets its object's anchor (byte 9, which the sprite list's builder at 0x118D8 places at
  0x11A66), read from the program decrypted locally: the top edge for the on-road 0x08, 0x4C and 0x50 (0x6572,
  0x62A4, 0x63A8), the strips' as [TURBO OUTRUN's strips](#turbo-outruns-strips) says. The standing routines' anchors
  are not read from the decrypted program: those objects stand on their bottom edge (`STANDING_ANCHOR`), as before
  (K, 2026-12-11). What lies and what stands meet
  the ground by [the sprites' rules](original-road-data.md#pictures-from-the-extract) (K, 2026-10-26).
- **What walks.** Routines 0x34 and 0x38 (the walkers) run 0x61BC and 0x54 runs 0x6240 (the routines' table at
  0x9304, read from the ROMs; the routines, encrypted, read from the program decrypted locally, `WALKS`): each adds its
  step a tick to its x ($22, its item's x × 16 from P) and turns back past ±0x190, mirrored while it moves right
  whatever its item's flags, at its item's y (neither sets a height). The walkers step 7, right first; 0x54 steps 16
  to 23, drawn at random as it comes out, towards P first, here 19.5, the middle (K, 2026-12-18). The 19 walkers walk
  on the CHECK POINT gates' tops (MAME shows them on the boards' top edge), 6.65 m up; 0x54's 22, all in CHICAGO, are
  the cars on its bridges (0x105, 0x106) and the small yellow discs with them (0x156, 0x157), 3.2 to 4.5 m up, which stand
  apart from the bridges' things. Each walks `between` its ends (Stage MO-4; K, 2026-12-18: "turn back at the ends, as
  the original"): it stands where its item is, mirrored where it sets off right, and sets off at its step (5.21 m/s
  and 14.52 m/s) as a vehicle comes as far before it as it came out ahead of the car (line 1, 83.0 m), a movable body of
  its picture's colored columns at its height, which no vehicle reaches.
- **Lying on the ground.** What routines 0x08, 0x4C and 0x50 draw on the road lies on it about their anchor, its top
  edge (K, 2026-10-26), whatever its collision class: its shape is decided by the drawing routine, its hit by the ROM
  class (K, 2026-12-11). The puddles (0x274DA, 892), the patches (0x27872, 1,133), the pebbles (0x27840, 474) and the
  grass and stones (0x27570, 377) lie ([Lying boards](original-road-data.md#lying-boards)): under them is the road's
  `ASPHALT` or the ground's material.
- **Body.** What the original's car hits with a push (classes 0 and 1) has a body, standing or lying; what only makes
  an effect or a skid has none (K, 2026-10-26; K, 2026-12-11). A kind's collision class, its record's word at offset 10 (read from the ROMs), chooses its handler in
  the table at 0x728C for the player's car and at 0x7842 for the others' (in the decrypted program alone, read
  locally):

  | Class  | The original's player's car                                                                                                              | The object                                              | Here                          |
  | ------ | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ----------------------------- |
  | 0      | pushed aside and slowed, overturned as they overlap (0x7348; 0x608CE reaching 0x18 calls 0x1AEC6)                                        | stays                                                   | a body, standing or lying     |
  | 1      | as 0 (0x72E6 to 0x7348)                                                                                                                  | thrown (0x799E)                                         | a body, standing or lying     |
  | 2      | thrown up (0x742A)                                                                                                                       | —                                                       | a dip across the road (below) |
  | 3      | not pushed: a shake and a sound, the steering lost a while when fast (0x7778)                                                            | thrown                                                  | knocked: a movable body       |
  | 4–10   | not pushed: a splash or another effect and a sound, the steering lost a while when fast (0x77E8, 0x77F8); the others skid aside (0x791E) | stays                                                   | an effect or a skid alone     |
  | 11–17  | not pushed: an effect or a shake and a sound, the steering lost a while when fast (0x74D4 to 0x7708)                                     | thrown, or broken and gone (a puddle splashes and goes) | knocked: a movable body       |
  | 0xFFFF | no hit                                                                                                                                   | —                                                       | —                             |

  A body is a class 0 or 1 object's that is on the ground (y 0), standing or lying (the grass and stones' 377 lie with
  theirs), by its hit extents (2 road units a pixel, half
  scale 1; [Chosen lines](original-road-data.md#chosen-lines)). Thrown or
  broken objects (class 3's drums, flags and shrubs, and 11 to 17's fences, snow, stones, shrubs and puddles) that stand
  on the ground are knocked by a hit (Stage MO): a movable body as wide as its hit extents, thrown at the originals'
  elevation (`THROWN`, [Shared constants](original-road-data.md#shared-constants)), breaking into the pieces of its own
  picture as everything knocked on every course does (Stage MO-5).
  Class 12 is the snow, PITTSBURGH's and DENVER's alone (`SNOW`): it is passed over, as what lies on the road is
  (the puddles); thrown objects join no other. The rest pass through.

- **The start.** Each leg's start objects (330) stand by their approach or their line, the nearer ([Time made into
  position](original-road-data.md#time-made-into-position); `lineAhead` by TURBO OUTRUN's own stripes): 245 where they
  pass, 85 by their line (the four legs' 87 and 15, 51 and 43, 63 and 13, 44 and 14).
  Its start figures (`readStartFigures`, 43) stand the same way, x from road 0's centre, each at its own pixel's road
  units.
- **STAGE UP! and GOAL!** The girls (routine 0x64) and their signs (0x68), which the original draws over the screen,
  stand where an object drawn 1:1 stands as the leg's car stops: from line 254 to the car's line, 2.996 positions past
  the stop. A girl shows her frames' last (of the 16 at 0x8FCE), the READY pose she ends on and holds (0x27F8E), in her
  kind's palette, a pixel 2 units, her x × 32 units from P; her sign its kind's picture, its y × 2 units up, at her
  station, drawn after her so that it shows over her as the original draws it.
- **Shadows.** A kind's flags' bit 2 sets its object's byte 7 to 7, shadows allowed, or 3 (0x5F58), which the sprite
  list's builder puts in its entry's shadow bit (0x11A5A); 0x275A2, 0x26D82 and 0x26DB4 are shown by kinds that shade
  and kinds that do not, the latter's their `-unshaded` images. In the original, a kind whose flags' bit 1 is set casts
  the shadow picture (the size list at 0x2667A) on the road, at its scale and anchor (0x1170A); these are read from its
  program decrypted locally. The shadow picture is not drawn ([the sprites'
  rules](original-road-data.md#pictures-from-the-extract)). The shadow painted at one standing picture's feet is
  taken; 0x265D0's two darkest colors are as dark, and it loses nothing ([Shadows at the feet](original-road-data.md#shadows-at-the-feet)).
- **Boards** (`turboOutrunBoards`). `toutrun-<size list, five hex digits>`, with `-u<thousandths>` where a pixel is not
  2 road units, then `-mirrored` and `-unshaded` as shown (`pictureNames`): its largest size's pixels onto its texel grid by [chosen
  lines](original-road-data.md#chosen-lines), in every palette it is shown in (`p<palette>`, the lowest its default).
  Published with the strips' boards by the [rules of the originals](original-road-data.md#rules-of-the-originals).

### Weather

What falls is no object (K, 2026-12-16): the items of routines 0x58 (snow), 0x5C (what the wind drives across the road)
and 0x60 (rain) make stretches of [weather](content-and-gameplay.md#weather) (`turboOutrunPlacements`,
`turbo-outrun-weather`), placed in the [read account](#turbo-outruns-read-account) as stretches. Each kind's items,
where they come to the car as any object's do, make one stretch from the first to the last, two where they lie more
than 100 m apart (`WEATHER_GAP`); where two overlap, the shorter holds its positions and the longer is cut about it; where two lie
less than 100 m apart, the longer reaches to the shorter, so that no clear sky lies between; and a stretch is cut at
its Sections' ends. 0x58 is snow and 0x60 rain without wind; 0x5C's wind is across the road, and
whether it drives snow or sand is K's table's, the audit's reading of the palettes for K to confirm in DEV (kind 278,
palette 349: snow; kind 277, palette 239: sand). A particle
shows its kind's picture, the size list 0x260EE, in its kind's palette, standing on its bottom edge; rain, as a drop
lands, the four frames of its splash at 0x92E4 (a long each, a size: 0x25194, 0x2518A, 0x25180, 0x25176), which the
original shows within 0x20 of the ground. Where and what falls is the original's; how the particles move is the
weather's own ([Weather](content-and-gameplay.md#weather)).

| Stage                      | Stretch (m into the stage) | Falls | Wind   | Kind | Items |
| -------------------------- | -------------------------- | ----- | ------ | ---- | ----- |
| WASHINGTON D.C. (course 1) | 241.3–517.7                | rain  | none   | 279  | 105   |
| PITTSBURGH (course 1)      | 199.3–539.6                | snow  | none   | 276  | 233   |
| PITTSBURGH (course 1)      | 539.6–737.9                | snow  | across | 278  | 162   |
| PITTSBURGH (course 1)      | 737.9–1,058.3              | snow  | none   | 276  | 243   |
| ATLANTA (course 2)         | 1,701.3–2,079.8            | sand  | across | 277  | 262   |
| DENVER (course 4)          | 599.9–697.8                | snow  | none   | 276  | 72    |

### Things of several pieces

TURBO OUTRUN's things of several pieces ([Things of several pieces](original-road-data.md#things-of-several-pieces),
K, 2026-11-06) are baked into one picture each (`turbo-outrun-joined`) but where the original reuses a standing piece
or stands a floating one alone:

- **What it puts out at once.** A leg's start objects at one line, and what one tick's control brings out ([Placing
  TURBO OUTRUN's scenery](#placing-turbo-outruns-scenery)): the pattern's turns of a point in that tick. An item marked
  by its flags' bit 1 comes out at its own line and joins only where it stands within 0.25 m. What lies, the strips,
  what moves (the girls and their signs, the walkers) and the start figures, which stand in no object, join nothing.
  So the rock arches over the road (26EE0 with 26F12), the bridges (278FE or 26EE0 with 27962), the boards over
  buildings (26EAE with 2640E, 264D6, 264A4), the heaps of cars (24348, 2482A, 2469A, 249BA, 2450A) and the like are
  things; the buildings stacked a tick apart stay apart.
- **Baked or kept.** Planned over the four legs at once. The posts, buildings and cars these things stand on are
  reused (placed alone, in other arrangements, or twice in one, a mirrored piece another): the rock posts 26EE0, the
  bridges' posts 278FE, the buildings 26EAE, 26E7C, 26DE6 and 26D82, the cars 24348 and 2469A among them. So those
  things keep their pieces, each drawn by its own picture where it stands, and only their bands are baked, ten
  designs: the arch top (26F12 and its reflection, 242 places), the girders (27962 with its reflection, two or four,
  with 27930, 2523E, 275D4 or 27A84 and 27AB6 on them, 121 places), 26F76 twice with 26FA8 on 278FE (2 places), and
  the heaps' tops (249BA on 2450A, 24 places, and on 2482A, 23). The boards over buildings are each used apart
  elsewhere, so they stay pieces. SABAILAND's board 264D6, standing alone at 179 places, floats over BOZU's 2640E (13
  places), so that thing keeps its pieces too (K, 2026-12-12). Three designs stand on nothing reused and are baked
  whole: 260EE twice, 26F76 twice with 26FA8 where no post stands, and a girder pair alone (22 places). The joined
  pictures, 15, none has a body, so a thing's bodies are its kept pieces' own.
- **Its picture.** Laid at the original's own size, a half-scale piece's pixel 1 road unit and any other's 2, so that a
  piece's pixel is one or two of the finest; each piece's left edge its base point (its x, across at its hit extents'
  middle) less its anchor's pixels, its bottom its height less its anchor down, to the nearest pixel, half right and
  up, as the original's rounding lies in its encrypted program. Each piece's pen 10 is transparent where it is drawn
  with shadows allowed and a color else; a reflection of an
  arrangement named before is that picture mirrored (`-mirrored`).
- **Its drawing order.** The sprite list's builder (0x118D8) lies in the encrypted program alone, so the order is the
  rule [a drawing order the program hides](original-road-data.md#rules-of-the-originals) takes: TURBO OUTRUN's board,
  its objects' slots (108) and its line design are OUTRUN's, whose list runs from the farthest line to the nearest,
  within a line by slot, a later sprite over those before ([OUTRUN road
  data](outrun-road-data.md#things-of-several-pieces)). So a piece is drawn by its depth's line where it reaches the
  car's line, then by its object (slot, the first free as the scenery model fills them; a start object its record's),
  later over earlier (`drawOrder`). Objects standing at one station are written so too, the start figures after
  them; a band is written between its kept thing's pieces drawn under it and those drawn over it (`bandOrder`), each
  band of TURBO OUTRUN's having such a place. K checks the rule in the decrypted program.
- **Its place.** Where its first piece in the document stands, its outer edges' middle, on the ground where a piece
  stands, else at its lowest colored row's height; its pieces' bodies its parts, each at its piece's
  lateral. Its palette is named by the palettes of the pieces it shows. Named `toutrun-joined-<size list>` by its first
  drawn piece, an exact reflection of one named before its `-mirrored`, another arrangement of one name `-2` on. No
  thing crosses a Section (the conversion fails where one would).

## TURBO OUTRUN's strips

The strips beside the road and the far strip are brought out, approach and stand as the other objects do, with no body,
by the families OUTRUN's strips are ([Strips and patches](outrun-road-data.md#strips-and-patches)): each far size is the
nearest drawn again smaller, with its own dithering, so the families are read by their shape (where a crest, a tree or
the edge of what lies beyond falls) rather than pixel by pixel. 9,952 strip pieces stand and 513 far strips.
Each strip's board is made by [Strips](original-road-data.md#strips): the fog and the flower beds loop (K, 2026-10-24)
and the others do not; the scenery's reach is 48.31 m (974 pixels of 2 road units; GRAND CANYON's 0x26A30 reaches farthest). Each stands on its routine's anchor: the grass bank and the far strip on their bottom edge; the flower beds, the dunes
(1,924 pieces) and the waves (735) on their middle, their rows below it lying on the nearer ground ([Lying
boards](original-road-data.md#lying-boards)). Under what lies is the ground's material (the dunes on PITTSBURGH and
DENVER on `SNOW`).

TURBO OUTRUN's strips (K, 2026-10-24), each board in texels (and metres):

| Strip                 | Meets the ground     | Loops | Board                     |
| --------------------- | -------------------- | ----- | ------------------------- |
| 2603a fog (far strip) | stands (floats)      | yes   | unit 969 × 132 (24.23 m)  |
| 26fda grass bank      | stands               | no    | wide 1933 × 134 (48.33 m) |
| 2725a waves           | stands on its middle | no    | wide 1933 × 66 (48.33 m)  |
| 272fa dunes           | stands on its middle | no    | wide 1933 × 66 (48.33 m)  |
| 2743a flower beds     | stands on its middle | yes   | unit 437 × 64 (10.93 m)   |

- **Strip A** (routines 0x0C to 0x14, the grass bank and its flowers, 0x26FDA): VINEYARD's trees' family drawn the other
  way round, 9 sizes 224 wide and 3 to 63 rows, the nearest last; size k (1 to 7) is the nearest shrunk to k/8 with more
  beyond, size 0 too small to read (`stripFractions`, OUTRUN's families' rule). Its board is one wide picture of sizes 1
  to 8 (1933 × 134 texels).
- **Strip B** (routines 0x18 to 0x20: the waves 0x2725A, the dunes 0x272FA, the flower beds 0x2743A): OUTRUN's
  strips' family, 16 sizes, the nearest last, size k the nearest shrunk to (k + 1)/16 with more beyond. Their boards
  are made from their sizes (the waves' and the dunes' one wide picture, 1933 × 66; the flower beds' unit 437 × 64).
- **Across.** A strip's edge nearest the road stands at its item's x × 16 units from road 0's centre (x < 0, drawn
  mirrored on the left) or road 1's, whatever the road's width or b7; at its y. It is the anchor its routine sets
  (read from the program decrypted locally): its left edge where x ≥ 0, its right where x < 0 (0x6716, 0x6840 and
  0x685C, after `tst.w $22(a5)`; every item with x < 0 is mirrored), down its bottom edge for 0x0C and 0x18 and its
  middle for 0x1C (the waves, the dunes and the flower beds).
- **The far strip** (routine 0x24, the fog 0x2603A) is OUTRUN's clouds' family: 9 sizes 248 wide and 1 to 31 rows, the
  nearest squashed down, so the nearest repeats outward, a pixel 4 road units: one board of its nearest size's unit,
  969 × 132 texels, looping. It approaches at half the rate, so it stands where it passes the car at that rate, its edge
  32 of its pixels (128 units) from P, reaching across P (0x6D82: its bottom left edge at −0x20, or mirrored its bottom
  right edge at +0x20), its base point (2 × 151 + 72) × 15/14 road units (9.95 m)
  above the road ([The programs' clock](original-road-data.md#the-programs-clock)), its item's x unused.
- **Boards.** `toutrun-strip-<size list>` and `-mirrored`, by chosen lines as the other boards.

## TURBO OUTRUN's read account

The conversion's report holds TURBO OUTRUN's [read account](original-road-data.md#the-read-account)
(`turbo-outrun-account`), over its four legs, a row a table:

- **Scenery types' items** (M 0x5E6A, the spawn). The scenery is counted by its types' items, not its points: the spawn
  reads an item into each object it brings out, its kind and place, where a point names only its type, a count and a
  road position. Its records are the items the legs' runs bring out into an object ([Placing TURBO OUTRUN's
  scenery](#placing-turbo-outruns-scenery): each stage's points to its end), each once by its type and place, however
  many points bring it out. One is placed where it stands, a dip ([TURBO OUTRUN's courses](#turbo-outruns-courses))
  among them; off the course where it only lies wholly below the road; `unread` where it never reaches the car's line.
- **Start objects** (M 0xFE78), each leg's start list's items 0 to c ([TURBO OUTRUN's
  programs](#turbo-outruns-programs)): placed where it stands, off the course as an item is; `empty` for the item
  written over and one at line 0, which never moves and never shows (four of each).
- **Start figures** (M 0x5446), each leg's records, each placed where it stands.
- **Backgrounds** (M 0x1CDCA), **sky ramps** (M 0x15A10) and **tile palettes** (M 0x1D386), each stage's background
  entry, its ramp and its palettes with its patches ([TURBO OUTRUN's backgrounds](#turbo-outruns-backgrounds)), a
  record a stage, placed in its sky.
- **Stage changes** (M 0x10832), each stage after a leg's first, placed where its sky and colors come in.
- **Road colors** (M 0x1800), each stage's centre line's, lane lines', edges' and surface's four words: each color's
  first two are placed, and its next two, road 1's, where they are road 0's; the centre line's are `empty`, the road
  ROM's picture drawing no centre line; any other is `unread`.
- **Grounds** (M 0x1800), each stage's ground's 16 words: its 15th and 16th, and the 14 before them as the far ground's
  colors, are placed.

TURBO OUTRUN has no passages: its bridges and arches are scenery items.

## TURBO OUTRUN's constants

TURBO OUTRUN's own constants and fixed rules, which its ROMs do not hold or hold only in its encrypted main program
(read from it decrypted locally), are these (`turbo-outrun-constants`,
[Rules](original-road-data.md#rules-of-the-originals)); the constants the originals share are [Original road
data](original-road-data.md#shared-constants)'s.

| Constant                                                                     | Value                                | Why                                                                                                                                                                                                        |
| ---------------------------------------------------------------------------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `RIVAL_X`                                                                    | −0x80                                | the 959's x at GO, encrypted (0xC294)                                                                                                                                                                      |
| `DIP`, `DIP_CLASS`                                                           | 2 m face at 5 %; class 2             | K's dip (2026-10-26) where collision class 2 throws the car, encrypted (0x742A)                                                                                                                            |
| `LOOPING_STRIPS`                                                             | the fog, the flower beds             | K's (2026-10-24)                                                                                                                                                                                           |
| `FAR_UNITS`, `FAR_EDGE`                                                      | 4 units a pixel; 32 pixels           | the far strip approaching at half the rate                                                                                                                                                                 |
| `END_STEPS`, `STOP`                                                          | 11; 2                                | the stage end's states and the car's stop, encrypted                                                                                                                                                       |
| `BACKGROUND_FLIP`                                                            | T + 11                               | the layers' page flip within a stage's change, encrypted                                                                                                                                                   |
| `CHANGE_STATE`, `CHANGE_COLOR_FRAMES`, `CHANGE_SKY_STEPS`, `CHANGE_SKY_ROWS` | 4; 131 frames; 64; 31                | a stage's change: the end's state 4 (M 0x10832), the colors over 1 + 2 + 128 frames, the sky's 64 colors one a tick and its 31 rows, encrypted                                                             |
| `TICK_FRAMES`                                                                | 2                                    | a tick's frames, the main loop's wait (0xFE68), encrypted                                                                                                                                                  |
| `LATERAL_LIMIT`                                                              | 0x1DDF6                              | the car's lateral limit's word, added at 0x16274, encrypted; the word itself read from the ROMs                                                                                                            |
| `CAR_LINE`                                                                   | 0x180                                | the car's line (the word at 0x608BC): an object stands where its depth reaches it, the gates are judged there                                                                                              |
| `VANISHES`, `STRIP_VANISHES`                                                 | 0x1FF; 0x1F8                         | where an object and a strip vanish, freeing their slots                                                                                                                                                    |
| `STRIP_ROUTINES`, `FAR_STRIP`, `GATE_POST`                                   | 0x0C–0x24; 0x24; 0x28                | the strips' routines, the far strip's and the gate's judging post's                                                                                                                                        |
| `STRIP_A`, `STRIP_B`, `FAR`                                                  | 0x0C–0x14, 9 sizes; 0x18–0x20, 16; 9 | the strips' routines' size families, OUTRUN's ([Strips](#turbo-outruns-strips))                                                                                                                            |
| `STRIP_ANCHORS`                                                              | by routine                           | each strip routine's anchor as it sets it, encrypted (0x6716, 0x6840, 0x685C, 0x6D82)                                                                                                                      |
| `ON_ROAD`, `ON_ROAD_ROUTINES`, `ON_ROAD_ANCHOR`, `STANDING_ANCHOR`           | 0x08, 0x4C, 0x50; 4; 8               | the routines drawing on the road and their top edge's anchor, encrypted (0x6572, 0x62A4, 0x63A8; K, 2026-10-25), what stands on its bottom edge (K, 2026-10-26)                                            |
| `FRAME_LISTS`                                                                | 0x34, 0x38: 0x8A0E                   | the routines whose picture is a frame list's first                                                                                                                                                         |
| `ROUTINES`, `WALKS`                                                          | 0x9304; 0x61BC, 0x6240               | the object routines' table; what walks (0x34 and 0x38, 0x54), its step a tick and its turning edge, encrypted (0x61DA, 0x6210; 0x6246, 0x6278; Stage MO-4)                                                 |
| `WEATHER_ROUTINES`, `RAIN`, `RAIN_FRAMES`, `RAIN_FRAME_COUNT`, `WEATHER_GAP` | 0x58, 0x5C, 0x60; 0x92E4, 4; 100 m   | what falls ([Weather](#weather)): snow, what the wind drives, rain, encrypted (M 0x6C12, 0x6AAA, 0x6968); rain's splash; the gap that parts two stretches, K's (2026-12-16)                                |
| `GIRL`, `SIGN`, `GIRL_FRAMES`, `GIRL_FRAME_COUNT`, `ONE_TO_ONE`              | 0x64; 0x68; 0x8FCE, 16; line 254     | STAGE UP!'s and GOAL!'s girl and sign, drawn 1:1 from line 254                                                                                                                                             |
| `SOLID`, `THROWN`, `SNOW`                                                    | classes 0 and 1; 3 and 11–17; 12     | the collision classes whose objects on the ground have a body, those thrown or broken (a movable body), and the snow among them, passed over (handlers at 0x728C, 0x7348)                                  |
| `START_MOTION`                                                               | each leg's                           | what the countdown's motion (the routine at 0x5446) makes of the start figures' records by its last tick, mirroring and pixels (rounded as the run gave them), encrypted: the run's values (K, 2026-11-01) |
| `PALETTE_PATCHES`                                                            | each stage's                         | the palette patches the encrypted code applies as a stage's background is loaded, encrypted: the run's values (K, 2026-11-01)                                                                              |
| `ROAD_MATERIAL`                                                              | `ASPHALT`                            | the road's: the ROMs hold no material, so K's (2026-10-25); the ground's is read from its colors ([shared rule](original-road-data.md#the-ground-beside-the-road))                                         |
