# BIG RUN research notes

Research behind BIG RUN's road data that the specification does not hold: the programs' map, routines and what is open.
Not a specification: the tables, formats, conversion rules and decisions are its chapter's and [Original road
data](../original-road-data.md)'s. M is the main 68000's program, R1 and R2 the first and the second road 68000's;
addresses are each program's. Read statically, and the road CPUs' frame routines run on `cpu-68000` where one CPU's
routine sufficed; MAME's driver (commit 179cfab5) for the hardware alone.

## Sets

- K's `bigrun.zip` matches MAME's `bigrun` by CRC-32, its ten PROMs aside (in MAME's list since 0.233, read and unused by
  its driver). The clone `bigrunu` (US?) has another main program pair and the same road CPUs' ROMs, so the same roads.
- No encryption on M, R1 or R2: their reset vectors and first instructions read plainly. The sound 68000's program is
  encrypted by a Mega System 1 gate array (D65006) and not read.
- M is a pair of 256 KiB ROMs from 0 and a pair of 128 KiB ROMs from 0x100000; R1 and R2 a pair of 128 KiB ROMs each, the
  upper half of each 0xFF; the planes' tiles two 128 KiB ROMs each; the road two 512 KiB ROMs.

## The sky

- The road layers draw the sky's rows: R2's frame routine writes, above the road's top row, a row of its table (0xEB8:
  0x56BA, R1's 0x5694 the same bytes) each, offset by the road's rows above its last line (0xEEC); the rows' priority
  is 0x400 or 0x500 by the profile record's flag (0xF12 to 0xF22). Running R2's frame (0x19F0 and 0x806) on a level road
  gave 93 road rows (its `$c1304`, which M reads as `$f6022`) and the sky's rows from line 146 up as the table has them.
- Each plane has a background object: plane 1's from M 0x8E20, plane 0's from M 0x9274. Each takes its stage's scenes,
  waits for the road position to reach a scene's start (0x8EB4, 0x92E2), loads its palette (0x8FC6 on, to 0x9D600 and
  0x9CE00) and writes its first 18 columns a frame each (0x8F62), then streams a column as its scroll crosses 16 pixels
  (0x9054 to 0x90AA, 0x917E, 0x91DE), the picture a ring.
- The turn: each frame each object adds, over its road's current arc record (0x7358: two tables a stage, the road the car
  is on choosing by `$f047e`, 10 bytes a record: its start, its length, the front's and the back's pixels), the record's
  pixels eased over its length by the table at 0x11DA00 (0x903A to 0x9070). Over every arc the pixels are 12 and 8 a
  degree of the arc's angle (its length over its radius); a record spanning arcs one after another holds their sum.
- Plane 1's vertical scroll is its scene's +8, its step table's (+1A: 8 bytes a record, a start, a step, a rate eased by
  0x11DA00) and the road's rows above its last line (0x90AC to 0x9100); plane 0's alike.
- Open: the scenes' change seen on the screen (its 18 frames of columns and its palette's), and the vertical steps
  along a scene, which a sky does not lay.

## Its roads

- Each road CPU draws the road whose tables it loads into `$c0008` (R1 0xA1E: 0x8D4; R2 0xA0E: 0x864) and reads the
  plan record's picture (+0x16, +0x18) from it (R1 0x0CAC); the other table (R1 0x85E: 0x874; R2 0x84E: 0x8C4, into
  `$c002c`) is a copy of the other road's, which it takes to place its own. So road 1 is 0x8D4 in R1 (0x8C4 in R2) and
  road 2 0x864 in R2 (0x874 in R1). The first road CPU inverts `$c00b0`, the main's `$f047e`, as it takes it (R1
  0x81E). The study had taken each CPU's own road for the copy, and so read road 1's records as road 2's.
- Seen running R2's frame on a level road with `$f047e` 0, the second road CPU's layer is centred on the car (its
  scroll 384 on every row, the road's line centred at 512): the car is on road 2 there. Where both tables turn on an
  arc whose flag's top bit is set (SPECIAL STAGE 1, 26,000), the far rows' scroll falls, their road lying right of the
  screen's middle: the flag turns the road right. MAME draws BIG RUN unflipped (`ROT0`).
- The main sets `$f047e` to 1 where the first road CPU's road is nearer the car (M 0x4B5E: each road CPU's centre at
  the car's row less 0x180, the second road CPU's kept on a tie), only where `$f0152` is set: the record of its road's
  plan list (`$f0134` road 1's, `$f0138` road 2's, M 0xEEA, 0xEF2; 12 bytes, its start at +4) first starting 0xC5 or
  more ahead of the car has +0xA bit 15 (M 0x37E2 to 0x3846; SPECIAL STAGE 1's records at 64,884 and 260,001, SPECIAL
  STAGE 2's at 259,114 and 348,287, VICTORY RUN's at 183,655, each 500 positions after the one before); and from its
  lists of stretches (`$f0154` sets it to
  1, `$f0158` to 0, M 0x4B2E to 0x4BEE): each points into the main's copy of a road's profile records (M 0xA4C, 16
  bytes a stage: `$f0154` road 1's, `$f0158` road 2's, 10 bytes a record), a record's +8 bit 1 holding the car on that
  road from where it starts, read 0xC5 positions ahead of the car (M 0x3786 to 0x37DC; `$f3066`, the position
  `$f2a26` taken a tick on by the speed, M 0x4596). At the start it is 1 where the grid slot's +2 is not 0 (M 0xF42 to
  0xF96: the table at M 0x1186, 64 bytes a stage, 8 a slot, its slot `$f016c` in a race); SPECIAL STAGE 1's odd slots
  lie on road 1 at −63, its even ones on road 2 at 61. In STARTING RUN (138,756 to 163,731 and from 189,612) and SPECIAL STAGE 1 the car is held
  on road 2, above road 1; in SPECIAL STAGE 2 (213,346 to 229,233) on road 1, below road 2; in VICTORY RUN from 200,867
  on road 2, which turns 90° from 186,655 while road 1 goes straight on.
- A profile record's height rises by the sine of its grade's angle a position (SPECIAL STAGE 1's straight at −20° from
  83,198: 1,025 down over 3,000). SPECIAL STAGE 1's last records fall from 0° at 364,936 to −30° at 370,172 and on to
  −150°, past its goal; VICTORY RUN's road 1 in the first road CPU's program holds no end after 275,264 (its copy in the
  second's does).
- **Its two roads apart on its screen (MAME, 2026-12-17).** With the car held on road 2 through SPECIAL STAGE 1
  (`$f047e`, `$f0f18` and `$f0f38` written 0 for the stage's first 200 frames), road 1's centre at the car's row
  (`$8c3be`) less road 2's (`$883be`), every 500 positions, is the plans' difference in positions taken as units
  across, up to 1,777 units: 2.592 times the conversion's road 1 when it laid a position at its speed's 13.23 mm and a
  unit at 34.3 mm. Its rows lie at their depths plus the car's position (R1 0x19F0 to 0x1B24), so its screen draws a
  position as a unit across, as CISCO HEAT's does; its course takes a position as a unit (K, 2026-12-17; [one scale along
  and across](../original-road-data.md#length-and-time)).

## Its road across

- A row's line (R1 0xCA8 to 0xCF4 for the nearest row, 0x14FC to 0x159A for the others) and its color (R1 0xCFA to
  0xD72, 0x15A4 on): a river's row (kind 2) is scrolled to a fixed half of its line (0x100 or 0x200) whatever the
  lateral, so the screen is one pen across.
- A row's priority (its attribute's bits 8 to 10) is set from flags of its records and of the other road (R1 0x15D6 to
  0x1614 and on) and is not read: where the two layers overlap, a conversion takes an order of them.
- The road layers' palettes: the second layer's town entries mirror the first's pens (pen k of one the other's 11 − k).
- The sky's fade: an object (from M 0x985C) takes its stage's record at M 0xBA20 (a position and the sets' address) and,
  once the position `$f2a26` reaches it, copies the next 64 bytes of the sets each call over two of the entries 25 to 30
  in turn (M 0xBC66 to 0xBCD6), 48 calls through the 16 sets. SPECIAL STAGES 3 and VICTORY RUN's positions, 500,000,
  are never reached; SPECIAL STAGES 1 and 4's sets are alike.
- The road's colour changes (Stage BX-6), each tick from the same object (M 0xBA84 to 0xBD48), each a job of longs
  (M 0x20C0: its destination, its source, its longs less 1) the frame's end copies (M 0x4DC):
  - Its colour records (M 0xBBDC to 0xBC58): a list a stage (M 0xBA08, taken at M 0x98C2 into `$20(a6)`), 10 bytes a
    record (+0 its position, +4 a word always 0, +6 its set's address), ended by position 0x00FFFFFF. From the tick
    `$f2a26` reaches its position, two rows of 14 pens (`moveq #6`) over the next two of entries 31 to 36 (`$26(a6)`,
    wrapping at 0x9DCA0 to 0x9DBE0, M 0xBA58) in both layers (+0x800), until 0x5E8 bytes (M 0xBA52) are laid: 54
    rows, nine sets of the six entries, a fade. A stage loads its first record's first set (M 0xB8DE to 0xB97A,
    STARTING RUN's by its own `lea` at M 0xB93E, the same address) and starts that record at its second (`$24(a6)` 0xA8,
    M 0x9902). Records: STARTING RUN 3, SPECIAL STAGE 1 4, SPECIAL STAGE 2 5, SPECIAL STAGE 3 1, SPECIAL STAGE 4 5,
    VICTORY RUN 1 (19).
  - The town's (M 0xBA84 to 0xBB1E), STARTING RUN's alone (`$f012a` 0): from position 15,000, two rows of 12 pens a
    tick over entries 1 to 24 in turn, road 2's from 0x73240 and road 1's 0x1440 on, to 0x1200 bytes: eight sets of 24
    after the set the stage loads (0x73000 and 0x74440), 96 ticks.
  - STARTING RUN's shimmer (M 0xBCD8 to 0xBD48): from 128,000 its count (`$34(a6)`) climbs a tick to 32 and from
    155,000 falls a tick to 0, and at each eighth it copies row (count & 0x18) of four rows of 8 pens at M 0xBD4E over
    road 1's entry 31: rows 1, 2, 3, 0 coming in and 3, 2, 1, 0 going out, row 0 left each way. It runs only on a tick
    the sky's fade does not lay (M 0xBCD6), and reads `d0` as the position only where no record is laying (else the
    record's destination, which is past 155,000): STARTING RUN's sky and records lie apart from its stretch.
  - The sprites' colors turned by the clock (M 0xBB26 to 0xBBD6), every fourth frame (`$f6012`): SPECIAL STAGE 1 from
    133,088 to 137,088 and 2 from 60,416 to 64,416 over the sprites' entry 45 (0x9EDA0), 4 from 102,096 to 106,096 over
    entry 55 (0x9EEE0). Not the road's, and not by position.
  - Measured in MAME (every fourth frame, the palette RAM at 0x9D800 and 0x9E000): every entry 1 to 24 and 31 to 36 of
    both layers as each change leaves it matches this reading, in all six stages; the town's from 15,169 to 25,858, a
    tick every second frame.

## Its objects

- The spawner (M 0x9ECE) puts out each record whose position lies within 0x24B8 positions ahead of `$f2a26`, and its
  routine (M 0xAAF8) places it: its distance's zoom by the tables at 0x11DE00 and 0x122E00, its road's centre at its
  row from that road's CPU (`$883BE` and on for road 2, `$8C3BE` for road 1, by its flags' bit 7; bit 14 takes road
  2's), its height (+A) times its zoom over the road, its descriptor's scales times its zoom (M 0xB25A to 0xB27E), its
  palette entry its flags' bits 0 to 5 (M 0xB284), and its record's +E its width for the screen's edges (M 0xB110).
- **A record's +6 (BX-4n).** The routine reads it by the flags (`objectDrawing`), each branch then drawing as a
  record of +6 0 (M 0xB076: its descriptor's picture where its record puts it) unless named:
  - Bit 6: +6 is a zoom; drawn only where its distance's zoom (`2(a5)`) is more (M 0xAB40 to 0xAB50): a piece seen
    near. Bit 6 is taken before bit 11 (M 0xAC56).
  - Bit 11, +6 below 0x24: the table at 0x965A's +6th two words, a scale and a zoom; drawn only where its distance's
    zoom is that zoom or less, its zoom then the scale times the road's (M 0xAB60 to 0xAB96): a picture seen far in
    place of the pieces near at its place. Every one has pieces at its position and road, and every piece one (STARTING
    RUN's 41,800: 0x1278, +6 0x14, zoom 0x2828, with 0x498, 0x4A4, 0x4B0 and 0x4BC, each +6 0x2828).
  - Bit 11, +6 0x24 to 0x3B: a picture its kind's routine picks by the clock (`$f6012`): 0x2C one of four (the table at
    M 0xB6AC), 0x38 one of four (M 0xACD0), 0x30 and 0x34 one of two, the second moved by a few pixels (M 0xB024 to
    0xB072); 0x24 and 0x28 one picture each (M 0xAC70 to 0xAC7E; no record takes them). The record's descriptor is the
    first in every record.
  - Bit 11, +6 0x3C to 0x4B: moved from its distance's 0x1F40 on, its lateral an index into the routine's tables (M
    0xAFCA to 0xB020); 0x5C and 0x60 from 0x2328 and 0x1B58 (M 0xAD4C to 0xAE36).
  - Bit 11, +6 0x4C to 0x77 but 0x5C and 0x60: its kind's picture (the table at M 0xACE0, the record's descriptor in
    every record) until the car meets it, the object met (`$f0a60`, set from `$f047a` at M 0x9844); then its frames
    and six pieces thrown (M 0xAE3A to 0xAEE6): each piece's record at `$f0aa6` on (10 bytes: across, up, its speeds
    across and up from the table at 0xAEEA's row the clock picks, `$f6012` & 0x38, and its distance), moved by M
    0x111F6 to 0x11398 each frame: piece k (`d7`, 5 down to 0) 4k units nearer a frame, across by its speed while it
    flies, its up speed 2 less a frame and halved and turned at the ground until it is 1 or less; drawn by the table at
    0x113B4's word k while it lies, by the clock's (`$f6012` & 0xE) while it flies, bytes into the descriptors at
    0x129798, in its object's palette entry with bit 12 set (M 0x1136E to 0x1137C); gone once the car passes them.
  - Bit 11, +6 0x78 or more: its distance taken 0x50 further, for its drawing order only (M 0xAD2E to 0xAD3C).
  - Without bit 11, +6 is no kind; with bit 15 the screen's x is the lateral less +6 times the road's pixels a unit at
    its distance (the table at 0x122E00, 0x8000 a pixel a unit at distance 0), then +6 (M 0xB0F2 to 0xB10A): +6 is
    drawn the same at every distance, the whole lateral where the car meets it.

  Records of +6 other than 0, to each stage's end and over the whole table: near pieces 144, 218, 124, 0, 62 and 304;
  far pictures 50, 109, 62, 0, 31 and 142; 0x78 or more 0, 464, 191, 0, 0, 0; bit 15 without bit 11 0, 122, 31, 0, 0,
  0; without bit 11 or 15 0, 0, 26, 0, 0, 0; 0x24 to 0x77 66, 63, 101, 25, 56 and 66 (moved: 37, 20, 46, 3, 22, 0).

- A descriptor's word +0 is its sprite's scale down and +2 its scale across (M 0xB254 to 0xB280, as MAME's description
  has a sprite's zoom word: its high byte down, its low byte across); 225 of the 304 descriptors used differ in them.
- **Faces between the roads (flags' bit 14, bit 7 clear: road 2's objects).** The routine takes the difference of road
  2's row word at the object's row and road 1's, 0x4000 bytes on (M 0xB208 to 0xB212: `(a2)` less `-$4000(a2)`), capped
  at 0x1FF by an unsigned compare (M 0xB218), so a negative difference also gives 0x1FF; its half is the zoom down (M
  0xB21E). Where that half is 0x80 or more, the size word's rows of tiles are cut by the rows below the screen's bottom,
  in multiples of 0x10 (M 0xB230 to 0xB250). The two descriptors so used, 0xFA8 (3 tiles across, 16 down) and 0x1E30
  (4 across, 16 down), are 256 pixels down at their own scale, so at that zoom the picture spans exactly the rows
  between the two roads. STARTING RUN has 45 (0xFA8, lateral −232, 138,400 to 156,000); SPECIAL STAGE 1 250
  (0xFA8, −232 and 140, 158,400 to 280,900; 112 of them to 183,000); SPECIAL STAGE 2 80 (0x1E30, 200 and −323, 213,400
  to 229,000); the other stages none. CISCO HEAT draws its faces by its flags' bit 11 (M 0xE6FC to 0xE742) the same way.
- **A face's top and its sign.** Its sprite's y, its top edge, is road 2's row at its distance (M 0xB196 to 0xB1A2, the
  row word at `(a2)` and the one before) and its height, taken from 0xF0 (M 0xB1DE); the difference is road 2's row word
  less road 1's (M 0xB21A, `$4000(a2)`), a row word growing up the screen. So a face hangs from road 2's row down to road
  1's where road 2's row lies above road 1's; where it lies below, the difference is negative, read as 0x1FF, and the face
  is drawn from road 2's row down to the screen's bottom, its priority 0x400, behind the near road rows. By the tables'
  heights road 1 lies lower than road 2 at every face of the three stages (STARTING RUN up to 62.5 units, SPECIAL STAGE 1
  up to 563, SPECIAL STAGE 2 up to 5.4), so no face takes 0x1FF there: each hangs from road 2. Where the course takes
  road 1 (SPECIAL STAGE 2, 211,885 to 229,233), the faces stand on it, up to road 2.
- **Faces run on the research CPU (BX-4d).** Each road CPU's frame (R2 0x19F0 and 0x806, R1 0x19CA and 0x806, from
  the main's words at `$f0f00` and `$f0f20`, M 0x2302) and then the object routine (M 0xAAF8) run on `cpu-68000` give
  the original's row words, so the routine's sprites can be read without the board. A road CPU adds each row's line to
  the one before, a line counted up from the screen's bottom, and stops at 0xDF, the screen's top (R2 0x1484 to
  0x14A8): a row word grows up the screen, and a road lower than the car's lies below the screen's bottom (negative
  words). `$f047e` is 1 where the car is on road 1: road 1's profile record's bit 1 or road 1's centre nearer the car
  sets it and road 2's record's bit 1 or road 2's centre clears it (M 0x4B2E to 0x4C14), the car's lateral moved by the
  centres' difference. Every face's sprite runs from road 2's row (its top) down to road 1's, unflipped (its y word's
  bit 12 never set, M 0xB1FC): STARTING RUN's hang on the car's left, SPECIAL STAGE 1's on both sides; in SPECIAL STAGE
  2, where the car is on road 1 below road 2, the same sprites stand on both sides up to road 2. The wall standing on
  STARTING RUN's right to the screen's top is descriptor 0x558 (a column of layered rock, 13 records from 143,200 to
  151,600, lateral 180, height 301, flags 0x3220: no face), with 0x16D4 and 0x87C before it; near SPECIAL STAGE 1's
  159,000 the standing walls are road 1's 0x564 objects across from road 2 (below).
- **Across from the other road (bit 14 with bit 7: road 1's objects).** Only the lateral's centre is taken from road
  2's row table, 0x883BE (M 0xB0C6 to 0xB0CE); the zoom is road 1's. SPECIAL STAGE 1 has 26 (descriptor 0x564,
  laterals 170 and −323, 157,000 to 163,000).
- **A height not shrunk (bit 15, bits 12 and 13).** Part of the height (+A plus `$f604a`) is added without the road's
  shrink (M 0xB1A4 to 0xB1DC): its half where the bits are 00, none where 11, an eighth else. SPECIAL STAGE 1 has 244
  (descriptor 0x990, bits 11: none, 291,400 to 339,800), SPECIAL STAGE 2 31 (bits 00: half, 264,500 to 313,000).
- **A zoom by the flags (M 0xAB9A to 0xAC2E).** The zoom word from 0x11DE00 (`2(a5)`, its across in its high byte and
  its down in its low before M 0xB254 multiplies the descriptor's scales into it) is changed by the record's flags,
  `d3` from +C (M 0xAB12, unchanged to here) and `d6` its copy (M 0xAB3E): `andi.w #$3000, d3` 0 → `tst.w d6`: bit 15
  set, each byte halved and 0x80 added (M 0xABA8: `asr.w #1`, `andi.w #$7f7f`, `addi.w #$8080`), clear, each byte
  halved (M 0xABBE); else `tst.w d6` clear leaves it (M 0xABD2); 0x1000 takes the word at 0x110F00 + 2 × its low
  byte (M 0xABDE: 0x4040 at 0 to 0xFFFF at 255), 0x2000 keeps its high byte and adds the word at 0x111100 + 2 × its
  low byte (M 0xAC00: 0x40 to 0xFF), 0x3000 keeps its low byte with 0xF8 high (M 0xAC22: `addi.w #$f800`). Bits 6 and
  11 branch before it (M 0xAB40 to 0xAB96: bit 6 compares the kind with the zoom; bit 11 below kind 0x24 takes the
  zoom from the table at 0x965A times the road's scale), set only by records of other kinds; a piece seen near, once
  drawn, and bit 11 of +6 0x24 or more come on to it (M 0xAB54 `bra.b $ab9a`, M 0xAB66 `bcc.b $ab9a`). Of the kind 0 records
  that are not faces: 1,086 of bits 00 without bit 15 (half), 123 of 10 and 10,700 of 11 without it (unchanged), 122 of
  11 with it (across 0xF8); the box a car meets is scaled by the sprite's final zoom word (M 0x4852 its down byte, M
  0x489C its across), so by this zoom too.
- **Priority against the road (M 0xB284 to 0xB51E).** The sprite's attribute word is the palette entry (flags' bits 0
  to 5), a priority 0x100 to 0x500, and the shadow (flags' bit 9 to 0x1000, M 0xB52A, after the priority is added: its pen 0 not drawn, else drawn
  in color 0); bit 10, read only with bit 9 (M 0xB538), orders its drawing: the sprite is listed by M 0x12CB6
  (`jsr $12cb6`, M 0xB540) instead of the program's usual listing, and one with bit 10 0x1800 positions or more ahead
  is not drawn (M 0xAB16 to 0xAB22). Neither bit is read as a hit ([what the car meets](#what-the-car-meets)). The priority is chosen by: road 2's row
  word at the object's row (table 0x887BE), whether it is 0 or no nearer than the object, its words +2 and +C; the
  object's road (bit 7), bit 14 and its word +16; the own car's lateral (`$f0488`, ±0xC0) and the sign of the object's;
  `$f047e` and `$f0416`; the stage (`$f012a`) and position (`$f2a26`) in windows: stage 0 below 0x186A0 (kept), 0x21A48
  to 0x21FD4, 0x24C48 to 0x26160, 0x24DD8 on; stage 1 0x1A518 to 0x1BF30, 0x322BC to 0x38E28, 0x3EFD0 to 0x3FA16,
  0x29BF8 to 0x2A3C8; stage 2 0x20B00 to 0x21900, where 0x500 is taken when the record position is 0x22500 or more. A
  face of road 2 takes 0x400 where its zoom down is 0xFF (the face cut at the screen's bottom), else 0x200 where
  `$f0416` is 0x25, else 0x300. Road 1's objects across from road 2 take 0x200 or 0x100 by which side of ±0xC0 the car
  is and the object's side, from 0x24DD8 on in stage 0. So no object's priority is 0x300 whatever the
  car does: a face of road 2 is 0x400 cut at the screen's bottom, and any other can take 0x200, 0x400 or 0x500.
- **A picture's foot below the road's row.** A picture's y is its top edge, +A plus `$f604a` (0 for kind 0, M 0xAC48)
  units over the road's row (M 0xB1A4 to 0xB200), so one whose +A is less than its drawn height reaches below the row.
  MAME (2026-12-20, STARTING RUN about 1,500, PROMs zero-filled) shows that part over the road: the cameraman 0x1CC8
  (record 1,550, lateral 140) stands whole to his shoes. CISCO HEAT differs: it draws an object behind the road where
  the road covers it (M 0xE7CE).
- **Priority and the layers.** By MAME's description of BIG RUN's screen, the layers are drawn road rows of priority 7
  to 4 (road 1's after road 2's), sprites of priority 4 to 7, planes 0 and 1, road rows of priority 3 to 0 with the
  sprites between, and plane 2 last; a sprite's priority p is drawn after the road rows of priority p − 1. So 0x100 lies
  over every road row and planes 0 and 1, under plane 2; 0x200 under road rows of priority 0; 0x300 under 1 and 0; 0x400
  under 2 to 0, over planes 0 and 1; 0x500 over road rows of priority 7 to 4 only, under planes 0 and 1. Which priority the road CPUs give their rows (R1
  0x15D6 on) is not read, and MAME marks the priority bits to be verified.

## What the car meets

- **Which object (M 0x4776 to 0x493C).** Each frame the program takes the ten sprites the object routine listed last
  (`$f1350`, 16 bytes each from `$f0044`): +0 the descriptor's size word, +2 its zooms (down in the high byte, across in
  the low), +4 its screen column (bit 12: mirrored), +6 its row, +8 its descriptor ÷ 6, +A its position, +E its
  priority (bits 8 to 11). It skips one of priority 0x300 while the car is on road 2 (`$f047e` 0, M 0x47DE to 0x47F4),
  the one it met last (`$f047a`, M 0x47F8 to 0x480A), and any not within 0xA0 positions ahead (M 0x4824 to 0x483A).
- **Its box (0x10DD00 + its descriptor ÷ 6 × 4, four words, picture pixels).** Down (M 0x483E to 0x4898): the car's
  point is its own sprite's row (`$f2a34`'s +6) plus 12; the box's top is the object's row plus word +4 times its zoom
  down ÷ 128; the car is met down where its point lies less than 0x24 pixels above the box's top or within word +6
  (times the zoom) below it. Across (M 0x48A6 to 0x4924): the box's left edge is the object's column plus word +0
  times its zoom across ÷ 128, or, mirrored, plus (its tiles across × 16 − word +0 − word +2) times it; each of the
  car's three parts (M 0x493E: column 101 reaching 14 to its left, 117 reaching 26, 141 reaching 14) is met where it
  lies within word +2 (times the zoom) right of the edge, or less than its reach left of it, and sets its bit of
  `$f04cc` (2, 1, 0 for 101, 117, 141). The first object met ends the search; its descriptor ÷ 6 is kept in `$f04ce`.
- **Its states (M 0x420A to 0x42BE).** Not while `$f045e` bit 11 is set, nor outside a race (`$f0024` 4), nor while
  `$f0428` counts down; after the other cars (M 0x4432). Descriptor 0xFA8 (0x29C) does nothing while the car is on road
  2 (M 0x4252). Its word in the table at 0x109900 (+ its descriptor ÷ 6) is 0 for none, else an offset into 0x60000 of six
  state words: speed (`$f3056`) 200 or more, then below (+6); within each, the car's right part alone (`$f04cc` 1, +4),
  its left part alone (4, +0) or another (+2). A state not 0 is written to `$f0416` (M 0x42BE).
- **Each state's routine (the table at M 0x4CAC, a long a state from 1; M 0x4CA0).** Stops, clearing the car's speed:
  1 and 34 (M 0x4D54, `clr.l $f3056` at 0x4D78), 2, 10 and 32 (M 0x4F22, at 0x4F7A), 3 (M 0x4FFC, `clr.w` at 0x5058),
  4 and 5 (M 0x51DA, `clr.w` at 0x5268), 29 (M 0x5968, at 0x5984), 36 (M 0x5B90, at 0x5BCC once its count ends); 11
  (M 0x55A2) hands the car to state 3 (0x5602); 6 (M 0x538E) is the crash, entered at M 0x535A where its speed is
  cleared, and holds it (`$f045e` 0x9FF and 0x197F: the speed routine M 0x23DC skipped by bit 1). Slows, closing the
  throttle (`$f04d0` set: the target speed `$1a(a6)` then 0, M 0x26BC to 0x26CE, and the speed falls each frame by M
  0x2564): 19 and 20 (M 0x51DA, 0x51F8), 9, 12 and 33 (M 0x5444, 0x548A; 9 and 33 crash, state 6, once `$f0502` is
  not 0), 21 (M 0x57CE, 0x57EC, at speed 0x8C or more), 30 and 31 (M 0x59EA, 0x5A12). Shakes, its speed kept: 7, 8,
  13 to 15 and 18 (M 0x5618), 16 and 17 (M 0x56E4: a bounce, `$f3048`), 22 (M 0x582A: a sway, `$f0458`), 23 (M 0x58C2),
  28 and 35 (M 0x5ADC). 24 to 27 have no routine. The bits `$f045e` sets skip routines (bit 0 M 0x494A, 1 M 0x23DC, 2 M
  0x2B90, 3 M 0x306A, 5 M 0x39A8, 6 M 0x4B1E, 7 M 0x3D06, 8 M 0x3E12, 9 M 0x417A, 10 M 0x121EC, 11 M 0x420A, 12 M
  0x1681A); none of those a shake sets closes the throttle.
- **The other cars** (M 0x4432) are not read.
- **Counted (every kind 0 record, past the course's end too):** of 12,406, 2,044 have no state (their word 0, or 223
  their six states 0), 3,948 only shake, 3,284 slow, 751 stop at each of their states and 2,379 stop by how and how fast
  they are met. STARTING RUN's column 0x558 (box 3, 72, 0, 156; states 20, 20, 20, 19, 19, 19) slows the car, and
  SPECIAL STAGE 2's rocks 0x1E3C (box 12, 96, 8, 36; the same states), across its road from 229,200 with gaps
  narrower than the car, slow it as it drives through them. None of what slows the car breaks: its picture stays whole
  and no piece is thrown (here it breaks, K 2026-12-19, [What the car meets](../big-run-road-data.md#its-conversion)).
