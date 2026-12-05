# OUTRUN road data

How OUTRUN's ROMs are read (the ROM set, its programs, the tables' format and addresses, the dump the road data tool
writes, and how the tables become course documents). The rules every original is raised by and the parts the originals
share are [Original road data](original-road-data.md)'s.

## ROM set

MAME's `outrun` (Rev. B). Each CPU's program is two 128 KiB halves, each half interleaved from a ROM of its even bytes
and a ROM of its odd bytes, 64 KiB each:

| CPU  | Addresses       | Even bytes       | Odd bytes        |
| ---- | --------------- | ---------------- | ---------------- |
| main | 0x00000–0x1FFFF | `epr-10380b.133` | `epr-10382b.118` |
| main | 0x20000–0x3FFFF | `epr-10381b.132` | `epr-10383b.117` |
| sub  | 0x00000–0x1FFFF | `epr-10327a.76`  | `epr-10329a.58`  |
| sub  | 0x20000–0x3FFFF | `epr-10328a.75`  | `epr-10330a.57`  |

Each ROM is found by the [rules of the originals](original-road-data.md#rules-of-the-originals) (`OUTRUN_PROGRAM_ROMS`), whose
CRC-32s are their one record.

The sprites are eight 128 KiB ROMs in two sets of four, each ROM one byte of a 32-bit word, the least significant
first (`.12` and `.16` give the most significant byte): `mpr-10371.9`, `mpr-10373.10`, `mpr-10375.11`, `mpr-10377.12`, then
`mpr-10372.13`, `mpr-10374.14`, `mpr-10376.15`, `mpr-10378.16`
(`OUTRUN_SPRITE_ROMS`), found as the programs are.

The tiles are six 32 KiB ROMs, three bit planes of two ROMs each ([Backgrounds](#backgrounds)): `opr-10268.99`, `opr-10232.102`, `opr-10267.100`, `opr-10231.103`, `opr-10266.101`, `opr-10230.104` (`OUTRUN_TILE_ROMS`), found as the programs are.

The sound program is `epr-10187.88`, and the PCM samples six 32 KiB ROMs, banks 0–5
([Voices and effects](#voices-and-effects)): `opr-10193.66`, `opr-10192.67`, `opr-10191.68`, `opr-10190.69`, `opr-10189.70`, `opr-10188.71` (`OUTRUN_SOUND_ROMS`),
found as the programs are.

## Programs

Both CPUs are 68000s: words and longs are big-endian, and an address is an offset in the CPU's assembled program.

Every stage is 1948 positions long: not a table's value but a constant of the main CPU's program, the
`cmpi.w #$079C, ($260006).l` at 0x870A that compares the road position with it, read from there after its instruction
is checked (`stageLength`), into each stage read, whose pieces end there.

Stage numbers (world edition), stage 1 to 5: 1: 0x3C; 2: 0x1E, 0x3B; 3: 0x20, 0x2F, 0x2A; 4: 0x2D, 0x35, 0x33, 0x21;
5: 0x32, 0x23, 0x38, 0x22, 0x26, each row listed from its right fork's side: counted from the left, the left road at a
fork leads to the next row's stage at the same place and the right road to the one after it
([OUTRUN's stages](#outruns-stages)).

### Main CPU

- **Stage blocks.** The long at 0xE528 + number × 4 is a stage's block: nine longs, the addresses of its sky's word,
  centre line's, lane lines', edges', surface's colors and ground's word, then of its curves, widths and heights, and
  scenery. The centre line, lane lines, edges and surface are four palette words each; the sky's word numbers its ramp
  ([the sky](#backgrounds)) and the ground's its ground (0 and 1 in stage 0x3C).
- **Curves.** {signed word position, word R, word kind}, ending at position −1. Kind 1 is straight, 2 right, 3 left; R
  is a radius in positions. Each entry begins a segment that runs to the next, the last to the stage's end. A stage's
  points lie before its end, but for one height point of stage 0x2A at 2000, which the road position never reaches.
- **Widths and heights.** {word position, word kind, word value, signed word speed}, ending at position 0x7FFF. Kind 0
  is a height point, its value a height table's number; any other kind is a width point, its value the target road
  width, which the road width approaches by `speed × 16 / 303` units a position from 0x1C2 (450). The program reads the
  table by one pointer in its order (`movea.l $60A04.l, a0` at M 0xB862), an entry a tick once the road position
  reaches its position, so an entry is taken at its position or, where that lies behind, where the one before it was
  (`takenAt`): a height point starts its table unless one is running, when it is dropped (the word at 0x260066 holds
  the running table's number); a width point acts unless the width is its target.
- **Scenery.** {word position, u8 count, u8 type}, ending at position 0x7FFF.
- **Scenery types.** The long at 0x1A43C + type × 4 is a type: {word frequency, word last entry's offset}, then 8-byte
  entries up to that offset, {u8 flags, s8 x, signed word y, u8 unknown, u8 sprite, u8 unknown, u8 palette}. Flags bit 0
  mirrors, bit 1 casts a shadow, bits 4–7 choose the drawing ([Sprites](#sprites)); x is in 16 road units, y in road
  units above the road.
- **Fork stretch.** Three longs at 0x1DFA4: its curves', widths and heights', and scenery's addresses.
- **Grounds.** The long at 0x17350 + 4 × a stage's ground word (its block's sixth long points at it) addresses 16
  palette words: the 15th and 16th are the ground's two colors, half 0 and half 1; the 14 before are the far ground's
  ([The far ground's colors](original-road-data.md#the-far-grounds-colors)).
- **Goal numbers.** The byte at 0xE4EC + a stage's place in the stage table (row r from 8r) numbers the goal stretch it
  ends in.
- **Goal stretches.** Five longs at 0xE514, each a block of three longs: a goal stretch's curves', widths and heights',
  and scenery's addresses. Each goal has three curve segments, the last from 312.
- **Top speed.** 293 km/h, the speed word the speedometer shows (0xBA24) at full throttle in the high gear
  (`readTopKmh`). The throttle is (its input held to 0x30–0x90, less 0x30) × 256 / 0x61, at most 253 (0x7584). Each tick
  the revs, a 16.16 long, are brought down to a multiple of the gear's ratio (0x6352, 0x6392), the high gear's word 31
  of the ratios at 0x6C4E (0x6A02), 0x66C; below the throttle they rise by the byte of the table at 0x30C80 at their
  whole part × the ratio² >> 12, doubled in the race ($60BA2, 1 from the race's start at 0x61F2; 0x679C). So they stop
  at the first whole part whose rise is less than the ratio, 252, where the speed long is ⌊⌊revs⌋ × 0x1A90 / 256⌋ × 4096
  / the ratio × 0x480, held to the long at 0xE2E4 (294 km/h, 0x6904): 293.1 km/h.

### Sub CPU

- **Road paths.** The long at 0x1224 + number × 4 is a stage's path: positions of {signed word x, signed word y}, a
  heading vector of length 4096 at each position, as many as the word before the path holds bytes (four a position;
  the programs do not read it): 2280 to 2316 a stage, its 1948 and those ahead into the fork. Vectors at segment joins
  differ in length, so only their directions are used. The fork stretch's path is at 0x3A33E, 592 positions, of which
  a fork piece uses 63 to 431.5; the goal stretches' at 0x3ACA0, 624 positions shared by all five.
- **Paths against curves.** Over each curve the path turns by 1/R a position, left where kind 3 says, right where 2
  says (the measured radius within 2.3 % of R in every stage). Every stage's path turns 0° or ±360° over its 1948
  positions and lines up with its curves (`pathOffset`), but for stage 0x38's, which runs 48 positions ahead of them
  (0x2A's by 1). At a join the path turns over a position or two by more than its curves' rates (up to 5° on 0x2A,
  most of whose join vectors also differ in length), a turn the original draws. The plan follows the path alone, the
  road the original draws; the read (`outrun-read`) prints the path's offset against the curves and their radii, and
  nothing else uses the curves. Widths, heights and scenery keep their positions: the original draws them at the
  same road positions as the path. The original's curves push the car outward, so on stage 0x38 the curves the player
  sees and the curves that push the car lie 48 positions apart.
- **Height tables.** The long at 0x220A + number × 4 is a height table: {u8 kind, u8 step}, then by kind:
  - 0: u8 descent factor, u8 ascent factor;
  - 1 and 2: word wait;
  - 3: a word;
  - 4: word horizon, and no entries.

  The entries, signed words, follow from the table's fifth byte and end at −1. A table of another kind is refused. Of
  kind 4's, table 131 raises the horizon's base and table 125 brings it back: the raised base is a long climb
  ([Hills](original-road-data.md#hills), K 2026-12-05). Table 125's screen shows no hill, so its piece is level, and
  table 131 draws a slope while its base moves, so it has its piece ([Profile from the original's
  screen](original-road-data.md#profile-from-the-originals-screen)).

## Sprites

A sprite is drawn from the sprite ROMs' words ([ROM set](#rom-set), [Sprite
pixels](original-road-data.md#sprite-pixels): so COCONUT BEACH's signs read "DIVING SCHOOL", "OUTRUN" and "Vulture St. /
Dalton Bayside"), set 1's after set 0's, in banks of 0x10000 words:

- **Sizes.** The long at 0x11ED2 + sprite × 4 addresses its five sizes, the largest first, each {word width, word height,
  word words a row, word bank (its low byte), word first word in the bank}.
- **Palettes.** Palette p is the 16 palette words ([Palette words](original-road-data.md#palette-words)) at 0x14ED8 + p
  × 32, slot 0 transparent.
- **Hit extents.** The signed words at 0x1212A + sprite × 4: how far left and right of its object, in road units, the
  car hits it.
- **Shadow.** A shadowed object casts the size list at 0xFF56 (192 × 7 pixels at its largest), drawn at the object's
  scale and anchor.
- **Objects.** A scenery entry's drawing chooses its routine, which sets its anchor, its scale and whether the car hits
  it; a routine also draws the sprite's size its scale selects. The objects standing at the game's start are the
  16-byte records counted by the word at 0x2B6E, {u8 flags, u8 anchor, u8 priority, u8 palette, word sprite × 4, signed
  word x in road units, word y × 128, word depth, long routine}, and the flag waver ([Banners and the flag
  waver](#banners-and-the-flag-waver)); the figures after each goal stand before the stopped camera ([The figures after
  the goals](#the-figures-after-the-goals)).

An object's x is from the left road's centre, but a right-side one's (x ≥ 0) is from the right road's centre, unless the
roads were apart as it appeared (the original's road width, straight between its points, over the word at 0xE308, 280,
`cmp.w $E308.l, d0` at 0x3D7A: the spawn sets its flag) and its routine keeps it by the left road then: it tests the
flag (`btst.b #2, (a5)`) on some path from its entry (`keepsLeftWhenApart`, the routine's paths walked by its
instructions' encodings, `routineInstructions`). Its anchor byte: bits 0–1 put its sprite's left edge (1), right edge
(2) or middle (0, 3) at the object, bits 2–3 its top (4), bottom (8) or middle (0, 12). A pixel of the largest size
spans 4/2^k road units where the routine writes its line's zoom shifted right by k (`asr.w #k, dn`, or `asr.w dm, dn`
after `moveq #k, dm`, the last before `move.b dn, $8(a5)` on every path, `routineSetsBefore`; `routinePixelUnits`),
twice that where it approaches at half the rate (`halvesApproach`, the clouds'); a zoom of a value the routine
shifts left for its line (`asl.w #j, dm` before `move.w dm, $1c(a5)`, the goal's figures' table byte) shifts it j more. The drawings read so far:

| Drawing | Routine               | Anchor (mirrored)   | Pixel | The car hits it               | Kept left when apart |
| ------- | --------------------- | ------------------- | ----- | ----------------------------- | -------------------- |
| 0       | 0x4048, raised 0x4042 | bottom middle       | 2     | by its extents, on the ground | yes                  |
| 4       | 0x4658                | bottom middle       | 2     | by its extents                | no                   |
| 7       | 0x4828                | bottom right (left) | 2     | by its extents                | yes                  |
| 8       | 0x3FE2                | bottom middle       | 1     | by its extents                | yes                  |
| 9       | 0x492A                | bottom middle       | 2     | by its extents                | yes                  |
| 1       | 0x4416                | middle left (right) | 2     | never                         | no                   |
| 3       | 0x4408                | middle left (right) | 2     | never                         | no                   |
| 10      | 0x443C                | middle left (right) | 2     | never                         | no                   |
| 11      | 0x4432                | middle left (right) | 2     | never                         | no                   |
| 13      | 0x3FE8                | middle              | 1     | never                         | yes                  |
| 2       | 0x4144                | bottom left (right) | 4     | never                         | (by the middle)      |
| 12      | 0x428A                | bottom left (right) | 2     | never                         | no                   |
| 14      | 0x4380                | middle left (right) | 2     | never                         | yes                  |
| 5, 6    | 0x46D6, 0x4774        | bottom middle       | 2     | never                         | no                   |

A hit sets the crash (the word at 0x60C24): a routine hits where it can so set it (`move.w $E318.l, $60C24.l`,
`routineHits`); drawing 8's (0x3FE2) sets its zoom and joins drawing 0's test (0x404A), so the start's spectators hit
too (K, 2026-10-31). The spawn dispatches the drawings by the jump table its `lea.l` at 0x3D98 loads (0x3DA2), one
`bra.w` a drawing up to the first handler, drawings 0 to 14 (`readDrawings`); each handler sets its object's routine
(`move.l #routine, $2(a0)`; drawing 0's by y, `tst.w $38(a0)`), its byte 7 (`move.b #byte, $7(a0)`) and its anchor
(`ori.b #anchor, $9(a0)`; the mirrored one where it tests flags bit 0, `btst #0, (a0)`), and returns. Drawings 1, 3, 10
and 11 draw a strip beside the road, its edge nearest the road at x, and drawing 13 a patch on it ([Strips and
patches](#strips-and-patches)), drawing 14 DESOLATION HILL's sand again. Drawing 2 draws a cloud ([Clouds](#clouds)) and
drawing 12 VINEYARD's trees ([VINEYARD's trees](#vineyards-trees)); drawings 5 and 6 are the checkpoint banner's halves
([Banners and the flag waver](#banners-and-the-flag-waver)).

## Boards

`npm run road-data -- outrun-course` also writes a board for each sprite OUTRUN's stages
(to their length), the fork and goal stretches and the objects standing at the start (of the first stage) show,
mirrored and shadowed as shown, and the figures after each goal, each a course image named by [the sprites'
rules](original-road-data.md#pictures-from-the-extract); with `--check` it rebuilds them and fails where one differs. Each is made from the largest
size's pixels on its texel grid at 40 texels/m (`sceneryBoards`):

- **Scale.** A road unit is `UNIT_METRES` ([Course documents](#course-documents), Across). A pixel spans
  its routine's road units across and 15/14 of them down (`PIXEL_ASPECT`, [The hardware's
  constants](original-road-data.md#the-hardwares-constants)). A pixel of 2 units is 2.0377 texels across and 2.1833 down; one of 1 unit half that.
- **Sampling.** By [chosen lines](original-road-data.md#chosen-lines) (`chosenLines`), each axis at its pixel's texels:
  a pixel of 2 units is two texels across and down, one more where a window's chosen line repeats, so a line a texel
  wider stands where the picture is flat. Every board keeps
  the size the scale rounds to.
- **Picture.** The board's indices are the largest size's own pixels (a strip's, cloud's or trees' its nearest size's,
  [Strips and patches](#strips-and-patches)), and each palette the sprite is shown in is a
  palette of the board (`p<palette>`, the lowest its default) in that palette's own colors. The pictures are the
  ROMs', published by the [rules of the originals](original-road-data.md#rules-of-the-originals).
- **Flags.** The sprite list's builder (0x94EC) puts its object's byte 7 in its entry's shadow bit (`or.b d1, $6(a6)`
  at 0x9676). The scenery's spawn, by its drawing's handler (`readDrawings`), sets it to 7, shadows allowed, for
  drawings 0, 1, 4 to 9, 11 and 12 (the trees, rocks, signs and people, the grass, the stones, VINEYARD's trees, the
  banners) and to 3 for drawings 2, 3, 10, 13 and 14 (the clouds, the sea, the sand, the patches); a start object's
  comes from its record's third byte (0x3B7C) and the flag waver's from its template (0x582E); the goal's figures' as
  [the figures after the goals](#the-figures-after-the-goals) say. Drawing 0 raised takes routine 0x4042
  (`y ? 0x4042 : 0x4048`), but the bushes and dead trees one unit up (129, 132 and 133), lifted less than their
  routine's pixel of 2 units, stand.
- **Base point.** On its base by [the sprites' rules](original-road-data.md#pictures-from-the-extract), drawn with
  shadows allowed as its drawing allows them (Flags, above), a
  strip as [Strips](original-road-data.md#strips) says; what its original draws on the road (drawing 13) lies about the
  bottom or middle its anchor gives ([Lying boards](original-road-data.md#lying-boards)). K's table
  stands the goal's grass frames 0x11AA4 and 0x11DB0 above the grass painted at their feet, keeps pen 10 a color in
  021 (a crowd, its shadow painted in pen 10 at its feet), 027, 119 and 135, and paints the shadows of 020, 077 and
  084 to 087 in pen 9 and of the figures 0x11A86 and 0x11DBA in pen 10. Across, an object anchored by an edge that has no body (its routine
  never hits: the strips) stands by that edge (`standsByEdge`), and its base point is there; any other's is at the
  middle of the sprite's hit extents, so a solid object's body stands there; a [thing of several
  pieces](#things-of-several-pieces)' at its outer edges' middle.
- **Shadow.** A board's shadow frame is its own shadow and, where shadowed (a scenery entry's bit 1, a start object's
  flags' 0x10), the original's shadow (a figure's at 3/8
  of the board's scale), by [the sprites' rules](original-road-data.md#pictures-from-the-extract).

## Placing scenery

A road's objects stand where the car passes them, as the main CPU runs them tick by tick from GO (`roadObjects`), in
the limit of a speed falling to 0 ([Time made into position](original-road-data.md#time-made-into-position)). The road
position is the car's (0 at GO); each tick, in the order the program runs its slots:

- **Stretches.** Before the road position advances, where it is past a stretch's end the next stretch begins: the
  program resets its road position at a stage's 1948 (0x870A) and where a fork stretch's roads have closed (0x89A2),
  dropping the fraction, and reads the next stretch's tables. The scenery control keeps its state, so the point it was
  running brings out nothing more: the last points of a stage of row 5 (VINEYARD's 167 left, DEATH VALLEY's 40,
  DESOLATION HILL's 163, AUTOBAHN's and LAKESIDE's 187) show nothing in the goal stretch. Here the road position runs
  on: the next stretch begins where its piece does (the fraction the original drops, up to 2.35 positions, is not
  made).
- **Advance.** The road position gains `km/h × 0x12F / 65536` positions, 1.354660 at the top speed. The phase word
  (0x26053C) gains as [the programs' clock](original-road-data.md#the-programs-clock) says, its remainder shared (in
  the frame interrupt, 0x7D26, and in object 0, 0xB9D8), and the tick's advance is that gain, in the limit a unit at a time from GO ([Time
  made into position](original-road-data.md#time-made-into-position)). The stripes count the same word.
- **Points.** A scenery point is taken, in its table's order by the program's pointer (`movea.l $60A00.l, a0` at M
  0x3C04), when the road position reaches it (one a tick, by its stretch's position) and replaces the one before. While
  its count lasts and its cursor (its position, one more each tick) is not past the road position, its type's frequency
  word turns left twice, in the limit once each position; each turn that carries out a 1 brings out its next entry, from
  the last back: the first turn's at line 0x104 (0x3C76 spawns it at 0x10400), the second's at 0x100. An object takes
  the first free of the scenery's 79 slots (3 to 81, the word at 0xF204, `move.w $F204.l, d1` at 0x3CC2); with none free
  it is not brought out, its count spent.
- **Approach.** Every object, one brought out this tick too, then comes nearer by each unit of advance: its depth gains
  the table at 0x28000's step for its line and an advance of 1 (half for drawing 2, the clouds). An object reaching line
  512 vanishes, passing the car, and stands there: 438 units (43.2 positions) after it appeared at line 0x104, a cloud
  873 (86.1). An object finding no free slot is not brought out (the report's `placing`).
- **The start.** The 69 objects standing at the game's start take slots from 3 at their lines from GO, but the flag
  waver, an object of its own outside the scenery's slots (the original's slot 95), and approach as any other. The original draws an object at line L at the road's line L's scale, L / 512 px a road unit; a line's
  distance ahead of the car at GO (`lineAhead`) is 0.03 m at line 510, 3.40 m at 400, 15.87 m at 160, 42.37 m at 16.
  Each stands by its line or its approach, the nearer ([Time made into
  position](original-road-data.md#time-made-into-position)): 56 of them by their approach, 13 by their line. `k1`'s start gate
  (line 160) stands by its line, 7.92 positions ahead of the car; by its approach it would pass the car 9.5 positions
  after GO.
- **Across.** An object's x is from the road its drawing gives ([Sprites](#sprites); the spawn at 0x3D74 sets the
  flag of roads apart, and a routine keeping objects left adds 2w to a right-side x only without it). Its point is
  that x across from the roads' middle at the road width where it stands, measured on the plan beside it ([OUTRUN's roads](#outruns-roads)). An object standing by its edge stands at its x; any other
  anchored by an edge stands half its width aside, its board's base point its hit extents' middle. Its height is
  y road units, 15/14 of them.
- **Solid.** An object whose routine tests its extents and which stands on the ground gets a body by its extents
  ([Chosen lines](original-road-data.md#chosen-lines)); the others pass through (K's rule: the original's hit routines are the mark).

### Things of several pieces

OUTRUN's things of several pieces ([Things of several pieces](original-road-data.md#things-of-several-pieces), K,
2026-11-06) are baked into one picture each (`outrun-joined`) but where the original reuses a standing piece:

- **What it puts out at once.** The start's objects at one line (their records, 0x2B6E), and one tick's two turns of a
  scenery point (Points, above: line 0x104's and 0x100's, which stand 0.198 m apart). A goal's figures each stand alone,
  as they move in the original. The pieces of a tick a floating one touches at the original's own size are one thing:
  the start gate (013, 119, 112 and 113, standing on two legs), GATEWAY's arch top (047 and its reflection; its posts,
  a tick later, stay apart), a checkpoint's half (010 on its post 016; its two halves do not touch), a fork's sign (046
  on its post 022), the goal's banner (134 and 135), the board over two boards 052, and the SEGA board (097 over 096).
- **Baked or kept.** A checkpoint's post 016 stands in both halves, two arrangements, and a fork's post 022 stands alone
  at three places: a checkpoint's halves (42 places each) and the forks' signs (30) keep their pieces, 010 on 016 and
  046 on 022, each drawn by its own picture where it stands. Neither post is drawn lower than the original (no painted
  shadow), so neither sign is lowered, and each is one floating piece, no band. The start gate's legs 013 and 119 and
  the SEGA board's stand 097 are used nowhere else; the arch top, the goal's banner and 052 have no standing piece: all
  are baked, six pictures.
- **Its picture.** Laid at the original's own size, a pixel of 2 road units, each piece where its board's base point
  puts its edge (a piece's left edge its base point less its anchor's or its hit extents' middle's pixels, its bottom
  its height less its anchor byte's rows), to the nearest pixel, half right and up, as the original's rounding is not
  read. Its pieces are drawn in the sprite list's order, a later one over those before: each frame the program runs the
  objects' slots from 0x61800 up (0x7BE2 to 0x7C02), each routine writing its object's line in `$14` (the scenery's at
  0x40D0, a start record's at 0x3426); each object adds its number to the box at 0x64000 its line `$14 & 0x1FF` gives
  (0x77A8), the boxes are copied from 0 up into the list at 0x61200 (0x78DA), and each object in that order takes the
  next sprite (0x7902, written by 0x94EC at 0x63800 + 16 × its number). So the list runs from the farthest line to the
  nearest, within a line by slot: a tick's second turn's piece (line 0x100) under its first's (0x104, the nearer), the
  start's in their records' order (slots from 3, the flag waver's 95). Objects standing at one station are written by
  their slots too, so that this game, drawing pictures at one distance in the order they are written, draws them as
  the sprite list does; a thing is written where its first piece in that order is. Each piece's pen 10 is a shadow where it is drawn with shadows allowed, and each shadowed piece's own shadow
  picture (0xFF56) is laid at its base point.
- **Its place.** At its nearest piece's station (a tick's second piece comes 0.198 m nearer), its outer edges' middle;
  its pieces' bodies its parts. Named `outrun-joined-<sprite>` by its first drawn piece; one placed where rounding lays
  its pieces otherwise is `-2`.

### Strips and patches

A strip or patch is brought out, approaches and stands as an object does (`roadObjects`), with no body:

- **Strips.** Drawings 1, 3, 10 and 11 draw, whatever sprite their entry names, the sprite of 16 sizes the longs at
  0x4548, 0x4608, 0x4588 and 0x45C8 point at (`objectSize`), a size for each depth, the nearest last (232 or 248 by 31
  px). Each family is read from its routine (`routineFamily`): the long it selects (`move.l (a6, d6.w), $18(a5)`) of
  those its `lea.l` sets, by its line masked (`andi.w #$3C, d6`: 16 sizes) or, for VINEYARD's trees and the clouds, by
  a byte of a table by its line (`move.b (a0, d6.w), d0`: the largest byte / 4 + 1 sizes), and its nearest the long it
  takes nearer. Its edge nearest the road stands at the entry's x, from the road's centre as an object's; it reaches outward,
  drawn mirrored on the left, a pixel 2 road units. Drawing 1 draws flowered grass (GATEWAY, ALPS, WHEAT FIELD, VINEYARD
  and others), 3 the sea's or a lake's edge (COCONUT BEACH, ALPS, SEASIDE TOWN, LAKESIDE), 10 DESERT's sand and 11 DEATH
  VALLEY's stones. Drawing 14 (0x4380) is the sand strip again, kept by the left road where the roads were apart and
  setting no surface effect: DESOLATION HILL's sand before its goal (types 206 and 207 of the goal stretch), 99 on a
  road through it. Its board, `outrun-strip-<family>`, is made by [Strips](original-road-data.md#strips): the grass
  and the stones loop (K, 2026-10-24) and the sea's or a lake's edge and the sand do not; the scenery's reach is
  58.08 m (1140 pixels of 2 road units; COCONUT BEACH's sea reaches farthest, its edge 45.54 m beyond the lanes and its
  nearest picture 12.53 m). By K's table the grass stands on its base, the sand stands out
  nearer on its original's middle, its rows below it lying on the nearer ground, and the sea's or a lake's edge and the
  stones lie on the ground ([Lying boards](original-road-data.md#lying-boards)).
- **Depth.** From line 256 on (half its approach) the nearest size is drawn at the objects' scale; before it, the size
  its line chooses (one each 16 lines) at line 256's scale, as wide but fewer rows, so a far strip lies flatter
  than a near one and no narrower. A board is one picture at every depth, reduced as the camera draws it: a far strip
  stands as tall for its width as a near one, and narrows. The original shrinks the stones' far sizes outward, which
  their looping board does not ([Strips](original-road-data.md#strips)). Standing on its base at the original's middle anchor's place, the grass stands half its
  height higher (K, 2026-10-22).
- **Far sizes.** The far sizes of the sea, sand and stones are the nearest shrunk, (k + 1)/16 across and their own rows'
  share of the nearest's down, with what lies beyond it: size k covers 16/(k + 1) times the nearest's width. The grass's
  far sizes are not shrunk across, so its nearest size repeats outward. The sea's and the sand's boards are made from
  them, by the families' one rule (`stripFractions`, VINEYARD's trees' k/8 the other)
  ([Strips](original-road-data.md#strips)).
- **Patches.** Drawing 13 draws its entry's sprite on the road, its middle at x, a pixel 1 road unit: DESERT's and
  DESOLATION HILL's drifts of sand, 248 by 31 px. Each lies on the road ([Lying
  boards](original-road-data.md#lying-boards)), with no material (K, 2026-10-25).
- **Effect.** Drawings 1, 3 and 13 set the road's surface effect (the words at 0x60C20 and 0x60C22) where the car is
  on them, near the camera: for 12 frames a spray from the table at 0xAD06 is drawn at the car, by the effect's kind
  (sea 0, grass 4 or 8, sand 12). Nothing else reads it: they change no driving. Drawings 10 and 11 set nothing. The
  spray is not converted.

### OUTRUN's strips' boards

OUTRUN's strips (K, 2026-10-24), each board in texels (and metres):

| Strip                         | Meets the ground               | Loops | Board                    |
| ----------------------------- | ------------------------------ | ----- | ------------------------ |
| 4246 CLOUDY MOUNTAIN's clouds | stands (floats)                | yes   | unit 994 × 135 (24.85 m) |
| 435c VINEYARD's trees         | stands                         | yes   | unit 448 × 138 (11.20 m) |
| 4548 grass                    | stands                         | yes   | unit 465 × 68 (11.63 m)  |
| 45c8 stones                   | lies                           | yes   | unit 493 × 33 (12.33 m)  |
| 4588 sand                     | stands out nearer (its anchor) | no    | wide 2323 × 68 (58.08 m) |
| 4608 sea and lakes            | lies                           | no    | wide 2323 × 68 (58.08 m) |

### OUTRUN's lying boards

On OUTRUN's roads the sea and lakes (drawing 3, `outrun-strip-4608`, on COCONUT BEACH, ALPS, SEASIDE TOWN and LAKESIDE),
the sand strips' rows below their middle (drawings 10 and 14, `outrun-strip-4588`), DEATH VALLEY's stones (drawing 11,
`outrun-strip-45c8`) and the patches of sand (drawing 13, `outrun-001`, a lying
image) lie ([Lying boards](original-road-data.md#lying-boards)): under them is the road's `ASPHALT` or the ground's `SAND` (K, 2026-10-25). ALPS's grass strip at the original's lowest
height (−32768, 894 m below the road) lies wholly below the ground
([Rules](original-road-data.md#rules-of-the-originals)).

### Clouds

Drawing 2 (0x4144), on CLOUDY MOUNTAIN alone (its points' types 10, 117 and 119; 7 and 120 have cloud entries no
point uses), is a cloud: 352 on a road through it. The original approaches it at half the rate (0x28000's step shifted
right once; `sceneryWords` reads which drawings do: each drawing's routine on the ground (`readDrawings`), whose first `add.l d0, $24(a5)` adds the step `move.l (a0, d0.w), d0` reads, only drawing 2's
shifted between by `asr.l #1, d0`) and draws it at screen row horizon × (1 − z/512) (the horizon row at 0x260510, the flat road's top, 151),
its palette the byte at 0x426A by its depth (205 at every depth, whatever its entry's; `move.b (a0, d0.w), $a(a5)`,
read at its nearest line, `routinePalette`), its x not its entry's: the spawn (0x3EFC) anchors it by its bottom left
edge 32 pixels left of the screen's middle, or mirrored by its bottom right edge 32 pixels right (a pair overlaps 64;
`moveq #$20, d0` to its word at 0x1E, which the routine adds, `middleEdge`), and the road's bends scroll it across. Its sizes are the 9 the longs at 0x4246
point at (0x11BD0 to 0x11C20, 248 wide, 31 to 1 rows, the nearest first): nearer than line 256 the size and zoom the
table at 0x30900 gives, from it the nearest at the line's scale. A far size is the nearest squashed down, the same
across, drawn 1:1, so far off a cloud covers 16 times the nearest's width.

Something approaching at half the rate looks as something standing still twice as far and twice as large does, so a
cloud stands still:

- **Scale.** A pixel spans 4 road units (4.0755 texels across, 4.3666 down).
- **Place.** It stands where it passes the car at half the rate (`roadObjects`), its edge 32 of its pixels (128 road
  units) from the roads' middle as the original's is from the screen's, reaching away from it: right from its left
  edge, left mirrored.
- **Height.** Its base point is (2 × 151 + 72) × 15/14 road units (10.2 m) above the road ([The programs'
  clock](original-road-data.md#the-programs-clock)), the original's eye 72 (row 223 to 151).
- **Picture.** Its nearest size's unit, 994 × 135 texels, looping away from the roads' middle (right, or left
  mirrored) to the frame's edge ([Strips](original-road-data.md#strips)), standing on its base: `outrun-strip-4246` and `-mirrored`, named by the
  family's address as the strips are. No body.

### Banners and the flag waver

The fork stretch's point at 398 (type 60, count 4) brings out the checkpoint: two posts (drawing 4, sprite 16, palette
221, x ±20) and the banner's halves, drawing 5 at x 8 and drawing 6 at x −8, each sprite 10 (CHECK, 224 × 45 pixels) in
palette 42 at y 222. Their routines (0x46D6, 0x4774) draw a raised object as 0x4042 does, its x from the left road's
centre or a right-side one's from the right's, and test no hit; passing the car, 0x4774 sets the word at 0x60B62 to −1
(0x4812), the checkpoint's time, where 0x46D6 only vanishes (0x481A); a routine that can so set it grants the time
(`grantsTime`). The type's entries come out from the last, so drawing 6 appears on the point's first tick and passes the
car first: there the checkpoint's gate stands ([OUTRUN's roads](#outruns-roads)). Each half stands as a raised object
does, with no body.

The start's flag waver's object (0x582E) names its setup (0x5E94), which sets its start line, 400 (0x5E98), and
its routine, 0x5EA8 (0x5E9E). The routine draws it from state 9 to 12 (the word at 0x6080C), each state's lists the
two longs at 0x12382 + 8 × (state − 9) point at (0x5EF0), of 8-byte blocks {u8 palette, u8 bit 7 x negative and
bits 0–3 the frame's high bits, word the frame's low bits, u8 x, s8 y, u8 depth, u8 bit 7 the list's last, bit 6
mirrored, bits 0–5 ticks}. It stands as the countdown's (state 10) first block shows it, holding up its flag: sprite
98 (its frame, 0x10BAE, is sprite 98's size list), 40 × 96 pixels, palette 12, mirrored, 70 road units left of the
left road's centre. It starts at its start line whatever its block's depth and approaches as the start's objects
do, drawn at a quarter of its line's scale, a pixel 1 road unit; its object stands on its bottom middle and
casts no shadow. It stands as the start's objects do: where its line lies, 3.40 m ahead of the car at GO, nearer
than where it passes the car.

### VINEYARD's trees

Drawing 12 (0x428A), VINEYARD's trees (type 199's entries, x ±21 by its grass at ±19; 197 and 198 hold the same but no
point uses them), approaches as an object does and stands on the ground by its bottom left edge, or mirrored its right
(0x3E34), its x from the left road's centre or a right-side one's from the right's. It draws, whatever sprite its entry
names, the 9 sizes the longs at 0x435C point at (0x10410 to 0x10460, 224 wide, 63 to 3 rows, the nearest first):
nearer than line 256 the size and zoom the table at 0x30A00 gives, from it the nearest at half the line's scale (a
pixel 2 road units), in its entry's palette, 228. It tests no hit, so it has no body.

A far size k (to 7) is the nearest shrunk to (8 − k)/8 across and down with more trees beyond, covering 8/(8 − k)
times the nearest's width; size 8, 3 rows, is too small to read. Its board, `outrun-strip-435c`, is its nearest size's
unit, 448 × 138 texels, standing on its base and looping away from the road as the grass does. 1645 trees
stand on a road through VINEYARD.

### The figures after the goals

After its goal the original stops the camera at the goal stretch's 0x191 = 401 (0xA15E to 0xA1EA: from 0x163 it lets off
the accelerator and brakes, from 0x18E it enters the scene, at 0x191 it stops the car) and plays the goal's scene before
it, the goal's number g the byte at 0xE4EC for the stage: 0 LAKESIDE, 1 AUTOBAHN, 2 DESOLATION HILL, 3 DEATH VALLEY, 4
VINEYARD. The set-up at 0x588A makes its objects, slot by slot, each one's routine, number, anchor, shadow's frame and
lists read from its instructions: the car, its door and its inside (its own object and its first slot's, 0x124B0,
0x124D8, 0x12500), not figures, and by the program at 0x5B42 the man (object 4, its lists at 0x12528), the woman (6,
0x12550), the third's first half (8, 0x12578), the effect's first half (10, 0x125A0) and at goal 4 alone (0x5A62) a
ninth figure (9, 0x12618), each on its bottom middle and with two longs at its table + 8g (its lists now and next) of
8-byte blocks {u8 palette, u8 bit 7 x negative, bits 4–6 the order drawn and bits 0–3 the frame's high bits, word the
frame's low bits, u8 x, s8 y up, u8 depth (its line twice it, drawn at a quarter of the line's scale), u8 bit 7 the
list's last, bit 6 mirrored, bits 0–5 ticks}. Objects 5, 7 and, but at goal 4, 9 are shadows (0x5C48): the size list their set-up
names (`move.l #$103B6, $18`, 80 × 15 at its largest) under the object before them, at 3/8 of its scale
(`shadowScale`: a shadow not the car's, `cmpi.b #3, $6(a5)`, zooms its figure's line / 8 less a quarter of that,
`move.w #3, d4` and `asr.w #2, d4`, against the figure's line / 4).

Each object runs from its first tick to its last, {word, word} at 0x123A2 + 20 × object + 4g (0x5CC4), by the scene's
clock (the word at 0x60BCC), showing its block and counting down the block's ticks, then the next block, or after a
list's last the next list's first. At its last tick object 8 becomes 11 (0x125C8) and 10 becomes 12 (0x125F0) (0x5DB4,
each test of an object followed by the next's), each running its own lists from its own first tick. The scene lasts
the word at 0x124A6 + 2g ticks (0x5D0A: 580, 580, 580, 400 and 600).

What stands is what the scene's last tick shows (`goalFigures`), the car, its door and its inside not among it, nor the
dust and smoke gone before it (the first halves, goal 2's object 12, goal 3's 11 and 12):

| Goal              | Figure           | Frame   | Size    | Palette | x   | y   | Line | Shadow |
| ----------------- | ---------------- | ------- | ------- | ------- | --- | --- | ---- | ------ |
| E LAKESIDE        | man              | 0x1186A | 40 × 57 | 11      | −2  | 0   | 510  | yes    |
|                   | woman            | 0x1166C | 16 × 54 | 8       | 18  | 0   | 510  | yes    |
|                   | trophy (11)      | 0x11752 | 24 × 55 | 9       | −32 | 0   | 508  | yes    |
| D AUTOBAHN        | man              | 0x113D8 | 24 × 56 | 10      | −8  | 0   | 510  | yes    |
|                   | woman            | 0x1145A | 32 × 54 | 8       | 68  | 0   | 510  | yes    |
|                   | trophy (11)      | 0x1170C | 24 × 55 | 9       | 26  | 0   | 508  | yes    |
| C DESOLATION HILL | man              | 0x11EAA | 32 × 57 | 11      | −6  | 0   | 500  | yes    |
|                   | woman            | 0x119FA | 32 × 55 | 8       | 44  | 0   | 494  | yes    |
|                   | dancers (11)     | 0x11DBA | 96 × 57 | 187     | −6  | 0   | 510  | no     |
| B DEATH VALLEY    | man              | 0x11A4A | 48 × 58 | 10      | 6   | 0   | 480  | yes    |
|                   | woman            | 0x11A0E | 32 × 55 | 8       | 22  | 0   | 400  | yes    |
| A VINEYARD        | man, lying       | 0x11AE0 | 72 × 15 | 10      | 30  | 2   | 500  | yes    |
|                   | woman            | 0x11A0E | 32 × 55 | 8       | 58  | 0   | 490  | yes    |
|                   | ninth figure (9) | 0x11DB0 | 24 × 56 | 234     | −84 | 0   | 498  | no     |
|                   | three (11)       | 0x11A86 | 72 × 70 | 232     | 0   | 0   | 510  | no     |
|                   | three (12)       | 0x11AA4 | 72 × 70 | 233     | −16 | 0   | 490  | no     |

None is mirrored. A figure casts its shadow where its shadow's object runs at the last tick: goal 2's third's (9) never
runs (its ticks 800 to 800), and at goal 4 object 9 is a figure, so the third there casts none. At goals 2 to 4 the
second halves (11, 12) are drawn with shadows allowed: as each becomes its second half its test sets its byte 7 to 7
(0x5DEC, 0x5E4C), where the set-up leaves every figure's clear (0x58B4 to 0x5B3A; K, 2026-10-31); VINEYARD's three (12) shows so.

Each stands, at its road's goal, as the start's objects do
(`goalFigurePlacements`): ahead of where the car stops (the goal stretch's 401) by its line's distance (`lineAhead`,
0.03 m at line 510, 3.40 m at 400), across from
the left road's centre there (the goal's driver keeps to the road taken's centre on the straight) by its x road units,
up by its y × 15/14, a pixel 1 road unit, on its bottom middle, with no body. Its board is its frame's pixels in its
palette, `outrun-frame-<address>`, shadowed by the original's shadow at its anchor.

This game's driver after GOAL stops the car at the finish plus its runout (`speedCap² / (2a)`), short of the figures.
No car passes where the original stops it, so the objects that pass the car beyond the goal stretch's 401 stand with no
body, as the figures do (K, 2026-10-26).

## Backgrounds

`npm run road-data -- outrun-course` also writes each stage's sky, `outrun-<stage>-sky`, baked from its background ([sky
baking](original-road-data.md#sky-baking)) out of the tile ROMs as its program places it (`stageSky`), published by the
[rules of the originals](original-road-data.md#rules-of-the-originals):

- **Tiles.** The tile ROMs are three bit planes, each two ROMs (`opr-10268.99` and `opr-10232.102` the lowest bit,
  `opr-10267.100` and `opr-10231.103` the next, `opr-10266.101` and `opr-10230.104` the highest), 8 bytes a tile, a byte
  a row, its bit 7 the leftmost pixel: 8192 tiles of 8 colors, 0 transparent.
- **Palettes.** Palette RAM's tile palettes, 8 words each: palettes 0–7 from 0x16ED8, 8–127 each the 8 words at
  0x17050 + 16 × its byte at 0x16FD8, then the stage's patch: the byte at 0xDDB4 + the stage's place in the stage table
  chooses a branch at 0xDDDC + 4 × it, whose `lea source, a0` and `lea palette, a1; moveq n, d0; bsr` steps copy one
  source's 8 words into n + 1 palettes.
- **Layers.** The byte at 0x17E84 + the stage's place numbers its entry at 0x17EAC, 12 bytes: {u8 front rows, u8 back
  rows, long front data, long back data, word offset}. The front layer is four pages of 64 × 32 tiles (2048 px), the
  back three (1536 px); each page's rows are written from its bottom row up, each row's 64 tile words a word each, or
  0 then {word tile word, word count − 1} for a run. A tile word holds its tile in bits 0–12 and its palette in bits
  6–12. The page selects at 0x17E4C and 0x17E5C show each page's predecessor to its right, so a layer reads its last
  page first.
- **Placement.** At the road's heading h the front scrolls F = −h and the back ⌊3 (F & 0x7FF) / 4⌋, no offset added
  (M 0xDB26 to 0xDB82, the code of TURBO OUTRUN's), both 0 where a stage's scroll starts, at its GO; so by the layers'
  middles ([Sky baking](original-road-data.md#sky-baking)) the screen's middle shows the front's pixel 1888 and the
  back's 1376, each band's middle. Both stand with their bottom `offset` rows (10
  on every stage) below the road's top, so their bottom row's place is offset − 1.
- **Sky.** The stage block's first word numbers its ramp, the long at 0x17590 + 4 × it: 64 palette words, laid as the
  hardware's road code lays them ([Sky baking](original-road-data.md#sky-baking), `rampRows`; its line list at sub
  0x1318 to 0x13B6). Eight stages'
  ramps hold one color 64 times (COCONUT BEACH, DEVIL'S CANYON, ALPS, SEASIDE TOWN, WHEAT FIELD, WILDERNESS, DEATH
  VALLEY, VINEYARD), so their skies are flat.

Each course's backgrounds keep their image, horizon row (320, the sky picture's) and yaw origin, so no course changes.

## Voices and effects

`npm run road-data -- outrun-sounds` writes the original's PCM voices and effects as the
[local originals](development.md#local-originals) of this game's recordings (AAC-LC, 44.1 kHz, mono, by ffmpeg,
bit-exact):

- **Commands.** The main program sends sound commands through 0x56D4. A command from 0x81 starts the sequence its
  handler names, the word at 0xBC7 + 2 × (command − 0x81) (`ld a, track; ld hl, sequence`). A sequence's byte 8 counts
  its channels, whose headers' words follow; a header's word at 7 is its data. A PCM channel's data sets its step
  (opcode 0x93), its left and right volumes (0x82) and plays notes; a note from 0xD0 plays the sample at
  0xDDD + 4 × (note − 0xD0): {start low, start high, end high, control}, its bank control bits 4–6
  (`commandSample`).
- **Samples.** The PCM ROMs are banks 0–5 (`opr-10193.66` to `opr-10188.71`), each 32 KiB filling its bank twice. A
  sample's bytes, unsigned about 0x80, run from its start through its end page. The chip outputs 31,250 Hz (a 4 MHz
  clock over 128), each output taking the byte its position has reached, the position advancing `step / 256` an
  output (`samplePcm`).
- **Which.** The main program's places name them: 0x9D after a checkpoint's time bonus (0x8FFC, after the extend
  jingle 0x86), 0x9E at the goal (0x5B30), 0x9F at the race's start (0xB418), 0x92 where a hit takes the car's speed
  (0x13EC), 0x8F and 0x90 when the car crashes fast or slow (0x1B12, 0x19EE). The voices play at step 0x48
  (8,789 Hz): "Checkpoint!" 0.64 s, "Congratulations!" 1.11 s, "Get ready!" 0.50 s.

| Recording              | Command | Sample (bank, start, end page) | Step |
| ---------------------- | ------- | ------------------------------ | ---- |
| `effects/checkpoint`   | 0x9D    | 0, 0x6700, 0x7C                | 0x48 |
| `effects/goal`         | 0x9E    | 3, 0x0000, 0x25                | 0x48 |
| `effects/countdown-go` | 0x9F    | 0, 0x5600, 0x66                | 0x48 |
| `impacts/vehicle`      | 0x92    | 2, 0x3C00, 0x5B                | 0x80 |
| `impacts/movable`      | 0x92    | 2, 0x3C00, 0x5B                | 0x80 |
| `impacts/object`       | 0x8F    | 2, 0x0900, 0x1F                | 0x40 |
| `impacts/wall`         | 0x90    | 2, 0x2000, 0x3B                | 0xA0 |

Each recording is its command's first sample played once at its step; a crash's sequence goes on to play it again
softer, which is left out. The other effects (the jingles, menus and lamps) are the FM chip's, not PCM, and stay this
game's.

## Dump

`npm run road-data -- outrun-read` ([Development](development.md#road-data-commands)) checks and reads the ROM zip and
writes `superoutride.outrun-road-data` version 3, `outrun.json` in the dump directory: the ROMs' names and CRCs; every
stage (number, block, colors as words and RGB555, its sky's and ground's numbers, curves, widths and heights, scenery,
road path); the fork stretch and the goal stretches with their paths; the height tables and scenery types their points
name. It refuses a stage whose path does not turn 0° or ±360° over its length, and prints each stage's counts, points
past its end, its path's offset against its curves, and each curve's radius against the one its aligned path measures,
positions over its heading change two positions in from either end (a join spreads its turn over a position or two).
`npm run road-data -- outrun-hills` writes each stage's road top by the [hills](original-road-data.md#hills) at every
quarter position, `hills-<stage>.json` beside the dump, the holds counted at `--kmh` (the top speed unless told), and
prints each height point's highest and lowest top: under kind 4's raised base some of stage 0x3B's tables put the
road's top at or above the screen's top. It is OUTRUN's alone: TURBO OUTRUN draws its hills by the same
procedure, which its conversion runs from its ROMs as OUTRUN's does, without a dump.

## Course documents

`npm run road-data -- outrun-course` ([Development](development.md#road-data-commands)) reads the ROM set above and writes
[OUTRUN's roads](#outruns-roads), RENDEZVOUS in OUTRUN's among them, to `content/originals/courses/`; with `--check` it rebuilds them and fails where one differs from
the committed document. CI holds no ROM, so the documents are committed; edit the conversion, not the documents.

The conversion (its version `CONVERSION_VERSION`) fits nothing to footage. A lane is K's 3.6 m over the original's lane
spacing, and the [profile](original-road-data.md#profile) is the original's hills read back from its screen by the
[grades' rule](original-road-data.md#profile-from-the-originals-screen):

- **Length.** A position is 65536 / (3.6 × 30 × 303) = 2.0027 m
  ([the programs' clock](original-road-data.md#the-programs-clock): its step the long at 0xE2EC, its frames the main
  loop's wait, `move.w #1, $60800` at 0x7DF4, and its lines at S 0x1F36). Position 0 is GO, the car's station (the original's
  road position is the car's); the road's entry is 186 m before it, the camera's distance behind the car grid's last
  slot ([The road's plan](original-road-data.md#the-roads-plan)).
- **Across.** A road unit is `UNIT_METRES` ([The hardware's constants](original-road-data.md#the-hardwares-constants)):
  the road ROM's lines lie 424/3 units apart.
  An amount the ROMs give down (a sprite's height, an object's height y) is 15/14 of its units across
  (`PIXEL_ASPECT`).
- **Road width.** From 0x1C2 (450) at the game's GO, else 0xD4 (212), each width point approaches its target from where
  it is taken by |speed| × 16 / 303 units a position until it is reached or the next point begins, straight between its
  corners, joined as [a lateral changed straight between
  points](original-road-data.md#a-lateral-changed-straight-between-points) is.
- **Plan.** Each span's plan is its road path P: S's path table's headings at the span's positions (a goal piece's
  after its stage's, turning on from the heading the stage reaches; a fork's R side the table's mirror; a fractional end
  at the last position's heading), raised by the [plan from a heading
  table](original-road-data.md#plan-from-a-heading-table), no turn tighter than its lanes keep; none is. A position is 2.0027 m along P, so a Section's
  stations are along P, and its `centerLateral` is its centre lane's centre from P.
- **Colors.** The surface, lane lines, edges and centre line are each two palette words repeated, half 0 and half 1;
  the conversion takes the first two of each, checking neither the repeat nor that the centre line is the surface's.
  The ground's two colors are the stage's (`groundStripes`, [Main CPU](#main-cpu)). Each half is half a period of
  32 × 303 / 3072 positions, 2048 / 324 = 6.320988 m (the road's fine position gains km/h / 64 three times a tick, 32
  of it a period), counted from GO along P.

### Cross-section

One road's lines and edges, units from its centre, each side alike, are the road ROM's nearest line (`opr-10185.11`, the
same bytes as its copy `opr-10186.47`, so either file serves; 256 lines of 512 pixels, two bit planes of
64 bytes a line), which `road-data outrun-course` checks (`checkRoadRom`, [Two
roads](original-road-data.md#two-roads)): the inner lines 66.67 to 74.67 (pixel value 1), the outer lines 206 to 218 (1), the shoulder to
228 the surface (0), the edge band 228 to 250 (2). The centre line, 8 wide at 0, is the surface's color on all 15 stages
and is not drawn. Lines and edge bands are drawn at their exact units (the original's 7/11 unit and pixel rounding are
not).

Two roads drawn together ([Two roads](original-road-data.md#two-roads)) show between them, at road width w (centres
±w), at w = 0 three lanes, at 72 four (the middle line 5.33 wide, the next 7.33), at 162 five (an edge band 0.67 wide of
road 0 at 87.33), at 212 six equal ones (the outer lines one line 12 wide), between 228 and 250 an edge band 2(w − 228)
wide, beyond 250 the ground 2(w − 250) wide. A road's centre lies 212 units inside its outer lane's outer edge, or its
inner lane's inner edge. ASPHALT lies under each road from its centre ∓ 250 within the ground, and between the roads
where the ground there is narrow ([Two roads](original-road-data.md#two-roads)), SAND beneath all to the
[ground's width](original-road-data.md#the-ground-beside-the-road).

The lanes driven (`drivenLanes`) are the lanes over two roads' rule ([Two roads](original-road-data.md#two-roads))
from this road's picture: its lane lines' middle 212/3, its outer lanes' outer edge the outer lines' middle at 212 and
its half width 250. a and f are always one lane, 424/3 units (3.6 m). So at 212 the lanes are the two roads' own, and
at w = 72, where four lanes show for kilometres (SEASIDE TOWN, OLD CAPITAL), c and d are 1.33 units (3.4 cm) wide,
between the middle line's sides, as every lane is measured between its lines' middles; a lane narrower than a vehicle
is not there for it ([Lanes and the racing line](content-and-gameplay.md#lanes-and-the-racing-line)). The visible lines
come from the two roads' picture, not the lanes. A lane or median 0
throughout a Section is
left out. Each width, and the centre lane's centre, is written at every position the joined width is, as its rule
gives it, knots in line dropped.

### Pieces

The roads are made of pieces, each one shape whatever comes before or after it (`outrun-pieces.ts`):

- **Stage pieces.** A stage of rows 1 to 4 runs from GO to its fork stretch's 63, where the roads part, at the width
  it ends at, w₀ (the original parts its roads from 63 at that width). A stage of row 5 runs to 1948 and its goal piece
  follows in the same span. COCONUT BEACH starts at 450 with its grid and start objects, after the road's entry ([The
  road's plan](original-road-data.md#the-roads-plan)): 186 m of straight before GO at its start's width, lanes and
  colors, level, the camera's distance behind the car grid's sixteenth slot, 180 m behind GO.
- **Fork pieces** (`forkSpan`), the fork stretch's 63 to 431.5, where its roads have closed, L (left taken) and R its
  mirror, as the original's (K, 2026-10-24). As the main CPU's program runs the stretch (0x8780 to 0x89B6, read by
  `readForkStretch`): from 63 the roads part by 8 a position (`cmpi.w #$3F, $260006` at 0x87CA, then `subi.w #$3F, d0`
  and `asl.w #3, d0` at 0x87E4); past 0x168 (360) the route is chosen and the next stage's background comes in
  (`cmpi.w #$168, d0` at 0x8832); past 0x300 (768) the road not taken is no longer drawn and the width holds
  (`cmpi.w #$300, $260314` at 0x8898); from 362, the second curve's end (its curves' last entry), the car is carried 2w
  across and the roads close by 8 a position to 212, the width the stretch's end sets (`move.w #$D4, $260314` at
  0x8994), the next stage beginning at about 432 at that width. Here the width parts from w₀
  to 768, holds, and closes from 362 to 212 at 431.5 (joined as the road's width is). The roads lie w either side of P
  to 362, and w either side of the V's middle, 1536 on the side taken, from there, left and right alike: the road taken
  from where the stage left it, the road coming in appearing at 362 2w beyond it. The road not taken leaves on its own
  curvature, the original's mirror of P: each edge of its picture where it passes in the world, its centre w out from
  the mirror of P across P's tangent at 63, taken on the road taken's cross-section at each position, drawn until the
  original stops (768) or until any edge no longer passes once across (its foot along P stops moving on): its outer edge
  first, 25 or 26 positions on (50 to 52 m, its centre 46 to 64 m out). The piece is two Sections, cut at 362. L's lanes
  to 362 are a, b, c (taken, centre lane b) | d, e, f: at 63 the stage's (`drivenLanes(w₀)`), a, b, c widening to one
  lane each and d, e, f narrowing to nothing one after another from the outside; from 362 g, h, i (the road coming in) |
  m0 | a, b, c, g, h, i widening one after another from the inside from nothing beyond the median 2(w − 212), with a, b,
  c the next stage's six lanes at 431.5; each lane by 8 a position, each change joined as a width is. R mirrors all: a,
  b, c | d, e, f (taken, centre lane e), and from 362 d, e, f | m0 | j, k, l (coming in). The ground reaches from each
  Section's outermost lanes, so it opens outward at 362's Link and closes with d, e, f on the side not taken, its edge
  the course limit that closes the road not taken; the road not taken's ASPHALT lies within it, cut where its edges
  cross the ground's edge, and beyond it the road is its colors alone. The fork piece's sky begins to change to the
  next stage's where the original's width passes 360 (from w₀ = 0 at 108, from 212 at 81.5), and its road's and
  ground's colors with it, over the change's 260.44 m (Skies, [Sky baking](original-road-data.md#sky-baking)). Entering a fork piece L leaves the stage by lane b, R by e; leaving, L by b and R by e, the road
  taken's middle lane, so the side taken enters the next stage's d, e, f (L), its centre lane e, or a, b, c (R), its
  centre lane b.
- **Starts** (`routeSpans`, K, 2026-10-24 and 2026-12-01). A RENDEZVOUS in OUTRUN road starts on the road from beyond
  the map into the first row's one stage, COCONUT BEACH (`fromBeyond`): a fork piece from w₀ = 0 as its right side takes
  it, so that its road is the left one and the road coming in at 362 the right (K, 2026-12-01). Its GO is where the fork
  stretch's first curve ends, 160, where its curve table returns to straight; 208 m of straight follow before its second
  curve. Its own road reaches 6 m behind GO, and 180 m of straight, level, behind that ([The road's
  plan](original-road-data.md#the-roads-plan)); the fork stretch reaches 314.4 m farther back, to its start, which the
  course does not take. The road not taken has ended before GO. It is level (the fork stretch's height table 0 is), in
  the entered stage's colors and sky, and cut at 362 as a fork piece. Its grid and start objects are COCONUT BEACH's on
  its road, not mirrored: the grids on its centre lane and the lane left of it, the objects across from its road as from
  COCONUT BEACH's left road at 450. The entered stage has its checkpoint as from a fork, and starts, as every stage
  entered from a fork, at the fork stretch's closed width, 212: COCONUT BEACH so entered has no road's entry and none of
  its game's start's width, 450.
- **Goal pieces** (`stageSpan` with a goal), the goal stretch (S's path at 0x3ACA0) from 0 to its path's end, 624, after
  its stage in one span: the original's road past its GOAL to where its table ends (K, 2026-10-28). Each stage of row 5
  ends in the goal its place in the stage table numbers (the byte at 0xE4EC + its place, 0x8A04's `move.b (a0, d0.w)`):
  VINEYARD A (4), DEATH VALLEY B (3), DESOLATION HILL C (2), AUTOBAHN D (1), LAKESIDE E (0). The stage's last width w₀
  holds to 182; from there the roads part by 8 a position to 768 (the roads' parting, `s_r` the position r of it; 0x8A7A, 0x8AA6 and 0x8AF6, as the fork's), the
  left road taken w left of P with its lanes a, b, c widening to one lane each and d, e, f narrowing to nothing from the
  outside as at a fork's L, the right road, not taken, leaving on its own curvature as at a fork (drawn 34 or 35
  positions on, 68 to 70 m); where the goal's width point acts, taken after its height points (A, B, D and E, whose
  second height point is at 182, from there), the width then closes at 256 × 16 / 303 units a position to 0, the road
  taken coming back to P with its three lanes; at C (taken at 162, where the width is still DESOLATION HILL's 0, its
  target, so no change) it stays 768 to 624. The goal's height points run their tables; its scenery stands.

### OUTRUN's roads

Each road (`outrunRoad`) is a LINEAR course of pieces: the first row's stage, or a road's start and the stage it enters
(a RENDEZVOUS in OUTRUN road's, COCONUT BEACH), each fork's side taken (left to the next row's stage at the same place
counted from the left, right to the one after it), and the last stage with its goal. Each span is laid in the world
after the one before, the next's centre lane's centre on the Link's lane's centre:

- **Sections.** A fork piece is two Sections, cut at 362, where the original carries the car 2w (the centre lane changes
  at its ends). A last stage entered from the left is two: its finish stands at the stage's end, 1948, and the cut at
  the last position more than `GATE_ROOM` (2 m) before it ([Sections' cuts](original-road-data.md#sections-cuts)), 1947
  (2.0027 m before); its
  centre lane e before and b after, since the goal's road taken is the left one; they join by lane b. A span is
  otherwise one Section but where its road comes near itself: then it is cut by [the Sections'
  cuts](original-road-data.md#sections-cuts), where the road is one (w ≤ 250, `ROAD_HALF`: no median between its lanes),
  joined by its centre lane.
- **Profile.** The road's height points, in its order (a stage's before its end, a fork's before the fork's piece at
  its start, the goal straight's), run their tables at the top speed along the whole road, each table's piece laid as
  the [profile](original-road-data.md#profile) says; a table runs on into the fork, as in the original.
- **Objects.** The scenery points of the whole road are [placed](#placing-scenery) along it by road position, each
  stretch's points within its stretch: a stage's destination signs (its point at 1878, count 2) stand at about 1924, 24
  positions before the stage's end, and the fork's banner about 11 positions into the next stage. Each stands at the
  world point the original's x gives from its middle there (the V's middle from a fork's 362), measured on the plan
  it stands beside.
- **Guidance** is not the road's (K, 2026-10-24): the road is the original's, and each fork's `parting` gate tells the
  HUD the side taken.
- **Gates.** The grids on COCONUT BEACH (a road with a start's on its start, as there) by [the grid's
  rule](original-road-data.md#the-grid), on lanes a and b, with no rival of the original's: the car grid's first slot at
  GO at lane b's centre, the start line there, where the original's car stands (a game's start clears its x, 0x8564,
  and sets the width to 450, 0xB4E4; the width's first change then carries the car from 0 to the left road's centre,
  0xC286), the general form behind it to the sixteenth 180 m behind, and the bike grid's from the line; a
  checkpoint `<STAGE>-CP` in each stage after a fork where the fork's banner's left half (the entry of drawing 6 of type
  60, its point at 398, the first brought out) passes the car, 10.8 positions into the stage, just after the roads have
  closed to six lanes (the original grants its time there, 0x4812); the finish `<STAGE>-GOAL` at each stage of row 5's
  1948; and a `parting` at the start of each fork piece, where the roads part, with the side its road takes, which the
  HUD shows.
- **Skies.** Each stage's Sections show its sky. Every sky faces at the course's GO as the hardware shows its scroll's
  start there (the front's pixel 1888 at the middle, 75.6°), its yaw origin there ([Sky
  baking](original-road-data.md#sky-baking); K, 2026-10-29). A stage's sky, road and ground change in a fork piece from where the car reaches
  the original's width 360 (`cmpi.w #$168` at M 0x8832; M 0x8874 sets $60BDC bit 0 in the player's tick) over
  260.44 m, the original's 192 frames at its top speed, 293 km/h (`readStageChangeFrames`,
  [Sky baking](original-road-data.md#sky-baking)). The frame interrupt (the level 4 vector, M 0x7CBA) runs the
  background (M 0xD812), the sky's copy (M 0x8E20) and the colors (M 0x91F8) every frame, the main loop's objects every
  tick, two frames:
  - the background takes the flag in the next frame and starts the sky (M 0xD93C → 0x8D06), and sets $60C5B in the
    frame after (M 0xD994);
  - the road's 8 words and the ground's 16 fill in two frames (M 0x9270) and then take `move.w #$80, $60C5C`
    (M 0x935C) frames' steps: 131 frames;
  - the player's tick works out the sky's 64 colors one a tick (`cmpi.w #$40, $26054E` at M 0xBA84), the 65th marking
    them ready, and the copy writes the 31 rows below `cmpi.w #$20, d0` (M 0x8E52) one every second frame: 2 × 65 + 62
    = 192 frames, the last to end;
  - the layers come in by scroll, both stages' at once: it draws the next stage's layers into the pages not shown
    (M 0xD9C6, 0xDC02) and selects the pages (M 0xDA54, 0xDA78), and through the fork its scroll's target, by road
    position from the table at 0x30B00 (M 0xDAA8), moves from 0x7FF to 0x600 over the fork's positions 110 to 161, the
    scroll following an eighth of the way a tick: in by position 161, within the change.

The roads are K's six (2026-12-02), each from COCONUT BEACH through a fork at each of the four rows after it
(`LAST_ROW`): A and E keep one side, B is RLLL, C's two LLRR and RRLL, and D LRRR. Together they run 18 of the map's
20 fork pieces, the most six roads can; the two not run are WILDERNESS's right (to DEATH VALLEY) and SEASIDE TOWN's
left (to AUTOBAHN). Each stage of the third row is run by two roads, and no road changes sides more than once; L and R
swapped, A and E, B and D, and C's two change places. A road's name (`routeName`, K, 2026-10-24) is OUTRUN and its
goal's letter; C's two, the only two roads to one goal, add the side of the first fork at which they differ, LEFT or
RIGHT. Names write no marks. A course's id is its name in lower case, joined by hyphens.

| Course           | Name           | Forks | Stages                                                                           |
| ---------------- | -------------- | ----- | -------------------------------------------------------------------------------- |
| `outrun-a`       | OUTRUN A       | LLLL  | COCONUT BEACH, GATEWAY, DESERT, WILDERNESS, VINEYARD (A)                         |
| `outrun-b`       | OUTRUN B       | RLLL  | COCONUT BEACH, DEVIL'S CANYON, ALPS, OLD CAPITAL, DEATH VALLEY (B)               |
| `outrun-c-left`  | OUTRUN C LEFT  | LLRR  | COCONUT BEACH, GATEWAY, DESERT, OLD CAPITAL, DESOLATION HILL (C)                 |
| `outrun-c-right` | OUTRUN C RIGHT | RRLL  | COCONUT BEACH, DEVIL'S CANYON, CLOUDY MOUNTAIN, WHEAT FIELD, DESOLATION HILL (C) |
| `outrun-d`       | OUTRUN D       | LRRR  | COCONUT BEACH, GATEWAY, ALPS, WHEAT FIELD, AUTOBAHN (D)                          |
| `outrun-e`       | OUTRUN E       | RRRR  | COCONUT BEACH, DEVIL'S CANYON, CLOUDY MOUNTAIN, SEASIDE TOWN, LAKESIDE (E)       |

RENDEZVOUS in OUTRUN's roads (K, 2026-12-01; [its series](content-and-gameplay.md#series-documents)) are OUTRUN's six
roads, made from them (`RENDEZVOUS_ROUTES`: the same forks, their ids OUTRUN's with `rendezvous-in-` before them), so
that they change with them, each started on the road into COCONUT BEACH (Starts, [Pieces](#pieces)): the player's road
the left one, the road coming in the right, so that all five stages begin where two roads join, the first too. They are
raised by the same conversion from the same stages and pieces, after OUTRUN's own six, which they leave byte for byte as
they were (their things of several pieces are planned over all twelve, and plan OUTRUN's as before); they have no edits
of their own. Their document names are RENDEZVOUS and the letter by the same rule (within a document name's 21 code
units); their display names, RENDEZVOUS IN OUTRUN A to E (in capitals, which the cards' small print draws alone), and
their ids, `rendezvous-in-outrun-` and the letter, are the [course texts'](content-and-gameplay.md#course-texts).

| Course                         | Name               | Forks | Stages                |
| ------------------------------ | ------------------ | ----- | --------------------- |
| `rendezvous-in-outrun-a`       | RENDEZVOUS A       | LLLL  | as `outrun-a`'s       |
| `rendezvous-in-outrun-b`       | RENDEZVOUS B       | RLLL  | as `outrun-b`'s       |
| `rendezvous-in-outrun-c-left`  | RENDEZVOUS C LEFT  | LLRR  | as `outrun-c-left`'s  |
| `rendezvous-in-outrun-c-right` | RENDEZVOUS C RIGHT | RRLL  | as `outrun-c-right`'s |
| `rendezvous-in-outrun-d`       | RENDEZVOUS D       | LRRR  | as `outrun-d`'s       |
| `rendezvous-in-outrun-e`       | RENDEZVOUS E       | RRRR  | as `outrun-e`'s       |

SAND reaches the car's [lateral
limit](original-road-data.md#the-ground-beside-the-road), 500 units from its road's centre (the word at 0xE2F4, which
0xC2B0 adds), 288 beyond the road's three lanes. While its roads part (0x260310 = 4, from where the width passes 255 to
where it passes 768), the program holds the car within 320 of its road's centre; the ground keeps 500 there too, and
320 is not used (K, 2026-10-25). The road is `ASPHALT` and
the ground `SAND`, K's decision (2026-10-25). In each goal stretch the GOAL gate (type 210: pillars of sprite 25, the
banner 134 and 135) stands before where the original's car stops (401) and drives under it; the stands (types 209, 208
and 204) and DESOLATION HILL's ending crowd (type 206) stand about it, and the second gate (types 208, 206 and 204)
beyond 401. The roads' lengths, Sections, objects and heights are the conversion's report's.

## OUTRUN's stages

The stages are named as the original's map names them, matched to the stage table (0xE49C, row r from 8r, its first r + 1 bytes; `readStages`, by the copy at 0xE4CA) by
their
scenery (K accepted the match): row 1 0x3C COCONUT BEACH; row 2 0x1E DEVIL'S CANYON, 0x3B GATEWAY; row 3 0x20 CLOUDY
MOUNTAIN, 0x2F ALPS, 0x2A DESERT; row 4 0x2D SEASIDE TOWN, 0x35 WHEAT FIELD, 0x33 OLD CAPITAL, 0x21 WILDERNESS; row 5
0x32 LAKESIDE, 0x23 AUTOBAHN, 0x38 DESOLATION HILL, 0x22 DEATH VALLEY, 0x26 VINEYARD (`OUTRUN_NAMES`). On the map,
from the left fork's side: COCONUT BEACH; GATEWAY, DEVIL'S CANYON; DESERT, ALPS, CLOUDY MOUNTAIN; WILDERNESS, OLD
CAPITAL, WHEAT FIELD, SEASIDE TOWN; VINEYARD (A), DEATH VALLEY (B), DESOLATION HILL (C), AUTOBAHN (D), LAKESIDE (E).

Each stage has its own sky, `outrun-<stage>-sky` (`skyName`), horizon row 320, baked from its background
([Backgrounds](#backgrounds)).

## COCONUT BEACH's profile

By the [grades' rule](original-road-data.md#profile-from-the-originals-screen), COCONUT BEACH's five tables are these
pieces (the looks rows of the original's 224 over their hill frames, both ways; the level road's for comparison):

| Table at | Table | Kind | Look | Level road's look | Rise    | Steepest |
| -------- | ----- | ---- | ---- | ----------------- | ------- | -------- |
| 1        | 211   | 0    | 7.3  | 12.0              | +20.8 m | 22.1 %   |
| 360      | 134   | 0    | 5.5  | 9.1               | −39.2 m | 30.0 %   |
| 1044     | 213   | 0    | 7.2  | 13.5              | +27.4 m | 30.0 %   |
| 1600     | 32    | 1    | 3.7  | 4.9               | +10.4 m | 7.2 %    |
| 1824     | 198   | 0    | 6.0  | 11.0              | +20.2 m | 21.5 %   |

Their rises sum to +39.6 m over the stage, which the road carries on into the fork.

## Checks on `k1`

`k1` checks COCONUT BEACH against the ROM's events, using only time × the displayed speed and ratios within a row. Its
position is the displayed speed's integral from GO, re-timed monotonically through the events matched below. The
analysis and its side-by-sides, `k1`'s frame beside this game's drawing every 50 positions, lie in `reference-media/`
and are not committed.

- **Curves.** The background stands still on a straight. The still stretches matched to the ROM's straights in turn
  give 16 joins of a curve and a straight. The integral's lag behind the ROM grows from 0 to about −55 positions over
  the stage. Through the others, a join is predicted within 0.6 to 17 positions (median 9; the last, 30), not 2: the
  original advances its position by `(R + car_x/40) / R` on a curve, which the integral does not follow.
- **Hills.** `k1`'s road top, climbed from the bottom, against the [hills](original-road-data.md#hills)' extremes over
  each table's span, as `outrun-hills` gives them (no fit; `k1`'s position is the displayed speed's integral, which lags
  the original's later in the stage):

  | Table at | Kind | Rule's top   | `k1`'s   |
  | -------- | ---- | ------------ | -------- |
  | 1        | 0    | 112.5, 191.6 | 107, 199 |
  | 360      | 0    | 116.9, 179.9 | 120, 181 |
  | 1044     | 0    | 101.4, 187.1 | 100, 187 |
  | 1600     | 1    | 172.1        | 163      |

  Four of the seven extremes are within 3 rows. `k1` ends before table 1824. The rule's tops were measured again by
  the tool as it stands (2026-10-26): kind 1's, every segment taking its entry since its window is the original's, is
  172.1, as the original's procedure run on that table alone gives, 9 rows from `k1`'s; the others are
  unchanged. `k1`'s were read once from its footage, which is not at hand
  to read again; an earlier reading of the kind 1 table's hold, the rows its top took while held (166 to 173), measured
  another thing than this extreme.

- **Width.** The road's edges lie off the screen on the car's row: the road there is 10.3 m, about 410 px. The lane
  lines either side of the car stand `k1`'s median 136.0 px apart there, this game's lane 137.6 px at its 40 px/m.
- **Start.** The start line's place is checked with the scenery, which places the start gantry.

## OUTRUN's read account

The conversion's report holds OUTRUN's [read account](original-road-data.md#the-read-account) (`outrun-account`),
over the roads raised, a row a table:

- **Scenery types' entries** (M 0x3CB2, the spawn). The scenery is counted by its types' entries, not its points: the
  spawn reads an entry into each object it brings out, its drawing, sprite, palette and place, where a point names
  only its type, a count and a road position. Its records are the entries the roads' runs bring out into a slot
  ([Placing scenery](#placing-scenery): the stages' points to their length, the fork and goal stretches' points), each
  once by its type and place, however many points and roads bring it out. One is placed where a road places it; off
  the course where it only passes the car past its road's end or lies wholly below the ground; `unread` where its
  drawing has no handler read ([Sprites](#sprites)).
- **Start objects** (M 0x3B48), the records the word at 0x2B6E counts, and **the flag waver** (M 0x5E94), its one
  object: each placed where it stands at the game's start, off the course as an entry is.
- **The figures after the goals** (M 0x588A), each object its set-up makes at each goal raised ([The figures after the
  goals](#the-figures-after-the-goals)), counted by object, not by its lists' blocks: placed where it is a figure the
  scene's last tick shows or the shadow it casts then; `moving` for the car's door, inside and shadow (the shadow its
  routine tests as the car's); `effect` for one that ran and ended before the last tick, the dust and smoke and their
  shadows; `empty` for one that never runs in the scene, its ticks leaving it (two goals each set one up), which
  draws nothing there.
- **Backgrounds' layers** (M 0xD9C6), **sky ramps** (M 0x8D06) and **tile palettes** (M 0xDD94), each stage's layers'
  entry, its ramp and its palettes with its patch ([Backgrounds](#backgrounds)), a record a stage, placed in its sky.
- **The forks' stage changes** (M 0x8874), each side of each fork of rows 1 to 4: placed where a road raised takes it,
  off the course (the road not taken) where none does.
- **The fork's scroll targets** (M 0xDAA8), the words by road position at the table the `lea.l` at 0xDABC loads, to the
  revs' table at 0x30C80: while the fork's flag is set ($60BDC bit 0) the background's scroll eases toward the word at
  its road position (into $24(a6), then $0E(a6)) in place of the one the road's curve gives. This game turns its sky
  with the car's heading ([Sky baking](original-road-data.md#sky-baking)), so they are `effect`.
- **Road colors** (M 0x91F8), each stage's centre line's, lane lines', edges' and surface's four words: the first two
  of each color but the centre line's are placed; the next two where they repeat them, and the centre line's where
  they are the surface's halves, in which the road is drawn; any other is `unread`.
- **Grounds** (M 0x91F8), each stage's ground's 16 words: its 15th and 16th, and the 14 before them as the far ground's
  colors, are placed.

OUTRUN has no passages.

## OUTRUN's constants

OUTRUN's own constants and fixed rules are these (`outrun-constants`), the conversion's choices ([Rules](original-road-data.md#rules-of-the-originals)): what
the ROMs hold is read with its instructions checked, and the constants the originals share are Original road
data's ([Shared constants](original-road-data.md#shared-constants), [The hardware's
constants](original-road-data.md#the-hardwares-constants)).

| Constant                           | Value                                            | Why                                                                                                                                         |
| ---------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `OUTRUN_NAMES`                     | the 15 stages'                                   | the original's map's, a picture: no program holds a stage's name as text ([OUTRUN's stages](#outruns-stages))                               |
| `OUTRUN_ROUTES`                    | six, C's LLRR and RRLL                           | K's (2026-12-02, [OUTRUN's roads](#outruns-roads))                                                                                          |
| `RENDEZVOUS_ROUTES`                | `OUTRUN_ROUTES`' forks, each from beyond the map | K's (2026-12-01, [OUTRUN's roads](#outruns-roads))                                                                                          |
| `OUTRUN_ROAD_SETS`                 | OUTRUN; RENDEZVOUS                               | the roads raised, each set with the title its document names begin by                                                                       |
| `LAST_ROW`                         | 4                                                | the original's map's last row, the fifth: a road's forks are as many, checked against the stage table and each road                         |
| `OUTRUN_ROAD`, `CENTRE_LINE`       | its lines and edges across; 4 units              | the road ROM's nearest line (`opr-10185`, row 255), checked against it (`checkRoadRom`); its centre line, in the surface's color, not drawn |
| `ROAD_MATERIAL`, `GROUND_MATERIAL` | `ASPHALT`; `SAND`                                | the road's and the ground's beyond: the ROMs hold no material, so K's (2026-10-25)                                                          |
