# CISCO HEAT research notes

Research behind CISCO HEAT's road data that the specification does not hold: the programs' map, routines and what is
open. Not a specification: the decisions are [Stage CS](../NEXT.md#stage-cs--cisco-heat-from-the-roms)'s and the rules
[Original road data](../original-road-data.md)'s. M is the main 68000's program, R1 and R2 the first and the second road
68000's; addresses are each program's. Read statically; MAME's driver (commit 179cfab5) for the hardware alone.

## Its board

- **No encryption** on M, R1 or R2: their reset vectors and first instructions read plainly. The sound 68000's program
  is encrypted by a Mega System 1 gate array (GS88000) and not read.
- **The tick.** M's interrupt 4 (its vector at 0x70, M 0x44C) takes 1 from `$f0000`; the main loop (M 0x800) waits until
  `$f0000` is no longer 0, sets it to 0 and runs a tick. MAME's description gives interrupt 4 on every second frame, at
  line 240; when the board gives it is not read from the program.
- **Open.** MAME's description shows 216 of the screen's rows (its rows 16 to 231), where the conversion takes 224 at
  4:3; and it takes a tile word's palette entry from its bits 11 to 15 on CISCO HEAT's planes, where the skies read
  bits 12 to 15 and take bit 11 as the tile's.

## Its camera

- **What M passes.** Each frame M copies 0x22 bytes from 0xF0202 to both road CPUs' shared RAM at 2 (M 0x2FA4; M sees
  R2's at 0x90000 and R1's at 0x98000, each road CPU its own at 0x40000), and each road CPU copies them to its RAM at
  0xC00A0 (R1 0x486). Among them: the car's position (0xF0210, the player's position plus 0xF0322, which M only clears),
  the yaw added to the road's heading (0xF0220) and the pitch taken from the road's angle (0xF0222).
- **No horizon from M.** The road CPUs start the frame's horizon shift from 0xF0216 (R1 0x1462), which M only clears;
  they add the difference between the two roads' heights at the car where the road drawn is not the one held (R1 0x144C,
  0x1892), and it moves only where the road drawn starts on the screen (R1 0x1900, the rows below filled at 0x18DA). So
  M moves no horizon of its own.
- **The pitch.** The road CPUs pitch the camera by the held road's angle at the car's position, its vertical record's
  angle plus its rate times the distance into it (R1 0x1FA0, its sine and cosine from 0x30BA), less 0xF0222. M adds to
  0xF0222 four times a record's word +0 (bits 0 to 13, bit 14 its sign) where the car passes the end of a record of its
  first road's list (player +0x58, 20 B, unless +8 bit 7), and takes it back to 0 by a sixteenth of its value then each
  frame (M 0x5E70, 0x63D2). 0xF0220 is the same for the yaw, from the list at +0x50 (12 B records, M 0x5E20).
- **The pinhole.** Each road CPU's row loop (R1 0x2A66 to 0x2ACC) takes a depth a row for 92 rows (the `moveq #$5B` at
  0x2A72) from R1 0x3232 (R2 0x3236), with a row's scale from 0x32EA (R2 0x32EE): the depths are 374.54 × k ÷ (92.70 −
  k) to within 0.57, a pinhole's; the scales fall by 165.5 a row from 16,384, not a pinhole's of the same depths.

## Its screen

- **The row loop.** R1 0x19F0 to 0x1B24 draws 91 rows up from the nearest, a depth a row from R1 0x3234: each row's
  position (its depth plus the car's, `$c00ae`) finds its plan record (0x1BC8) and its point across (0x1DF4, 0x1F6A),
  then its profile point (0x1FA0: on a straight its record's +6 and +0xA moved by the sine and cosine of its angle, +0x10
  and +0x12; on an arc by its angle's at the distance, 0x30BA), raised over the car's (0x2120) and placed (0x2174: the
  row's index added, its depth kept at `$c13b0` − 2 × row + 0x200, the rows held within ±0x1FF and below 216).
- **The car's point and pitch.** R1 0x1758 takes the profile point at the car's position (`$c0044` its run, `$c0040`
  its height); R1 0x15EA its angle less the main's `$c00c0` as the pitch, its sine and cosine (`$c0050`, `$c0052`).
- **The rise.** R1 0x2120: (height − `$c0040`) × cosine − (run − `$c0044`) × sine, shifted by 14, plus `$c0074` (the
  main's, 0 where it moves no horizon), times the row's scale (0xB8 bytes past its depth), shifted by 14 again.
- **Open.** The screen row its nearest road row lies on (taken as its last); how the road layer's rows below 216 and
  their priorities show; the main's `$c0074` and `$c00c0` as the car drives, which its screen is read without.

## Its objects

- **The routine.** M 0xDDFE takes the stage's list (`$c(a6)`, set at M 0xDAF2 from the table at 0xD720) and calls M
  0xDFE8 for each record up to 20,000 positions ahead; M 0xE0F0 takes its flags, M 0xE27E and 0xE288 its distance's
  scale and zoom (M 0xE234's table at 0x10FE12 instead where `$f025e` is set), M 0xE398 its descriptor (its +0 and +2 to
  `$a0(a6)`, +4 to `$10(a6)`, +6 the sprite's tile, +8 to `$a4(a6)`), M 0xE5E6 to 0xE654 its x and M 0xE746 to 0xE7B2
  its y, written to the sprite's words 3 and 4. Its flags' bit 11 lays a picture between the two roads' rows (its height
  the rows' difference, M 0xE6FC); bit 15 moves it by M 0x28A84 (`$f060c`, `$f060e`); kind 0x6D is special (M 0xE2EE).
- **Their kinds' routines** (M 0x28C2C). Read along the paths each runs: kinds 8, 0x12 to 0x15 and 0x1F return at once
  (`rts` after setting the record's +4; the code after it is no path of theirs); 0x20 and 0x21 (a jogging man and woman,
  0x5F7C and 0x5FA0, who bob in place) write up 0x30 and return; 0x41 (the toll booths 0x53D0, STAGE 1's 30,600 to
  30,604), 0x72, 0x6E, 0x6C and 0x1D wait for the car to meet their record (`$f0612`, M 0xE9BE): then 0x41 throws a roof
  (0x453DC) up and breaks the booth, 0x72 springs up and back, 0x6C and 0x1D run across. 0x38, 0x6A and 0x6B (the
  balloons 0x2874, 0x2880 and 0x288C) take their along offset down each frame, and 0x5A and 0x5B (a taxi's halves 0x56B8
  and 0x56C4) from 0x2000 positions before the car (`$f3190`) add 6 across a frame. In MAME (2026-12-17, STAGE 1) the
  booths stand across the bridge's lanes and the car stops on one at lateral 0 at 30,510; the cable car (0x0EF4, kind 0,
  no routine) stands at 242,000; the taxi crosses the street at 244,500; the balloons drift by from 306,500. Kinds 8,
  0x12 to 0x15, 0x1D, 0x6C, 0x6E and 0x72 were not told apart on its screen.
- **The bottom edge.** CISCO HEAT's sprite chip takes a sprite's y as its bottom edge and draws its scaled rows up from
  it (MAME's description). Its records' heights agree: 83 to 96 % of each stage's kind 0 lie at 0.
- **Their hits.** M 0xE8AE on, for an object nearer than the car's position (`$f0612`), of either road: M 0xE7EE
  takes every object on to M 0xE824 (its layer by its flags' bits 10 and 11 alone, `d7` left 0) but on STAGE 5
  (`$f011a` 4) from 421,908 to 492,700 (`$f0410` 0x67014 to 0x7849C), where its two roads lie apart in height; there
  M 0xE83C to 0xE87E meets only the car's road's (`$f3194` 0: road 2's, those without bits 7 and 11; set: road 1's,
  bit 7, and those of bits 10 or 11), the others `d7` 1. Its descriptor's +8 (`$a4(a6)`) not 0, its sprite's y between 0x50 and 0x100,
  its +0 and +2 apart and its record's height 0 (M 0xE900); its columns +0 and +2 times its zoom (`$2(a5)`, bit 12
  mirroring them) from its x. Flags' bit 9 sets its sprite's bit 12 (M 0xE882), its pen 0 a shadow.
- **Their colors.** The sprites' palette is 0xBD000 to 0xBDFFF, 128 entries. M 0xEBB0 loads the fixed entries below 48
  (0 to 5, 20 to 34, 36, 46 and 47; 30 and 31 by the car chosen, `$f0020`); M 0xED4A loads the stage's list (`$f011a`)
  from 48 on, and every object of kind 0 takes one of its entries.
- **The cars.** A car's frames' table is the player's +0x40 (M 0x5CDC the sedan's at 0x8B28, M 0x5D4C the other's at
  0x8CD0), a long a frame at twice its word of the angle's table at M 0xCEDC (0x1C its rear, to 0x38), each a descriptor
  in the objects' table at 0x40000; a car is drawn from up to seven sprites, placed by its +0x44, +0x48, +0x4C and +0x6C
  tables (M 0xCE6C to 0xD3B8). Its zoom is the objects' table's word w as (w / 2 & 127) + (w / 8 & 31) (M 0xCDB4 to
  0xCDD8, to `$f0508`), so a car's pixel at its own size spans 1.23 units near the camera, its rear frame 97.0 to 97.5
  units within 1,000 positions.
- **Road 1 across where the roads part.** Measured in MAME (2026-12-16), the car at road 2's centre: road 1's centre at
  the car's row (`$983ae`) less road 2's (`$903ae`), a unit across a unit there once the car has settled (`$903ae` is
  0x180 less `$f0208`): STAGE 4, 608 from 105,000 to 125,000, 760 at 128,148, 1,677 at 130,725 and 3,421 to 5,165
  from 135,000 to 141,000, where the conversion's road 1 lies 391 to 3,325 units off; 470 from 250,567 to 283,987 and
  1,452 at 289,087, where it lies 391 and about 1,197 off. Its first road CPU lays road 1 its plan's +6 apart, in
  positions taken as units across (R1 0x184C to 0x188C, [its two roads' gap on its
  screen](../cisco-heat-road-data.md#its-conversion)); the conversion laid them as its plan does, a position 0.639 of
  a unit across, so 608 positions apart were 391 units, until a position became a unit across (K, 2026-12-17; [one
  scale along and across](../original-road-data.md#4-length-and-time)).
- **The car's limits across** (M 0x6818 to 0x6A62). Its place across `$30(a6)` (`$f0208` negated, road 2's centre at the
  car's row 0x180 plus it) is held within 384 units (0x180) of its road's centre each side, widened by the two roads'
  centres' difference at the car's row where road 1 lies on that side, so that the ground between them is driven; from
  284 units (0x11C) on it scrapes; `$30(a6)` positive is the car left of its road. Where it is held nearer: STAGE 1
  before 33,875 (0x8453), 283 on its left on road 2, and on its right 282 on road 1 and 864 on road 2; STAGE 1 from
  299,928 (0x49398), 256 on its right; STAGE 5 from 421,900 (0x6700C) to 556,330 (0x87D2A), 282 or 283 on a side the
  other road does not widen (road 2 both sides; road 1 its own road's 384 on its right to 492,700 (0x7849C), and both
  sides from 506,830 (0x7BBCE)). A corner's turn has its own (M 0x66AA, 0x181).
- **Open.** How the program meets the car with an object (from M 0xE964); what bits 11 and 15 do for the hits.

## Its skies

- **The planes' ROMs.** Plane 0's tiles are `ch9071.a14`'s and plane 1's `ch9071.t74`'s, 2,048 tiles each, read by
  drawing the scenes with each ROM; the scenes' tile words reach 4,095, tile 2,048 the most used in several, and drawn
  modulo 2,048 the pictures are whole (San Francisco's bay, its skyline and Alcatraz in STAGE 1), tile 0 of each ROM
  blank.
- **The scenes' objects.** Plane 1's from M 0xA1A2 (its table by the stage, `$f011a`, at 0xA1A6), plane 0's from 0xA5EA
  (0xA600); each waits for the road position (`$f0410`) to reach a scene's start, loads its palette (to 0xBAC00 and
  0xB9C00) and writes its first 18 columns, then streams a column as its scroll crosses 16 pixels (0xA3C0 to 0xA3F6,
  0xA524, 0xA58A). Plane 0's record's +26 is a tile word it writes into its plane beside its picture (0xA6D6).
- **The slide.** Its routine (M 0xA454) runs while the game plays (`$f0024` 4); the curve is the main's list's record
  (`$f0330`: +0 its side by bit 15, +2 its radius, none on a straight; the lists at player +0x50 and +0x54, M 0x5E4C,
  0x5E60), the same records as the plan's. The front adds `$f034c` only past STAGE 1, the back always: the change of
  `$f021e` ÷ 64 (M 0xA502), the angle the objects are also turned by (M 0x63B6), not the road's heading.
- **Their rows.** A plane's vertical scroll (`$1a(a6)`, no less than −0x100) is its scene's +8, its steps' (M 0xA3F8
  to 0xA44E, plane 0's M 0xA804 to 0xA85A) and the road CPU's word at shared 0x500 (`$f0228`, M 0xA1EE: the first road
  CPU's, the second's in STAGE 4; its bits 9 and 10 cleared, set where it is negative). A step's record is 8 bytes:
  its start (+0), its rows (+4), its rate (+6). Each frame the program takes the next step where the position reaches
  its start, adding the step left's rows to `$26(a6)` (M 0xA40E, 0xA81A), and adds the rate times the position past the
  step's start by `mulu.w` (M 0xA42A, 0xA434, 0xA836, 0xA840), the high word of the product: the difference's low word
  alone, so that it falls back every 65,536 positions. Plane 1 adds `$f0228` as it is (M 0xA43C); plane 0 adds
  `$f0228 + ($f0228 − 0x58) / 4` (M 0xA848 to 0xA858: `subi.w #$58`, `asr.w #2`, `add.w`). The word's value on a
  level road is not read.
- **Open.** The steps along a scene, which a sky does not lay; the speed's other tops, by the player's +2C and +C8
  (0x676DB5, 0x5BFFFF and 0x9C9249, M 0x317A to 0x321C), lower than the one taken.

## Its roads

- **Its tables.** Laid by the shared plan within its limits (0.03°, 14 positions a record), road 2 lays in STAGES 1
  to 4 (its heading within 0.014°, its position within 13.6 positions). Road 1's five departures
  beyond them, the largest 6,025 positions in STAGE 4, are each where its record is road 2's again after it has headed
  away or run beside it, a jump back onto road 2 ([its plan](../cisco-heat-road-data.md#its-plan)); in STAGE 5 both
  roads' headings jump 20° at 351,908, after an arc of 65,000 positions, laid as a turn added to the arc's ([a jump
  beside an arc](../original-road-data.md#plan-from-a-tables-arcs)).
- **Its 3D road.** Read as a grade's sine a position, a vertical arc's grade changing evenly to the next record's, its
  heights depart from its records' by thousands of positions: each vertical arc's angle changes evenly along it (a
  record of radius 10,000 from −36° to level over 6,283 positions, 10,000 × 0.628), where that model changes its
  grade's sine evenly, near alike only at small grades; its heights need its arcs as they are, which keep
  within 1.5 positions of its records' heights record by record (`arcRoad`).
- **Held stretches.** As the study found, and past each goal, both roads, stretches its last records hold (not
  courses').

## The road its car is on

- **Its word.** The player's +0x14, 1 on road 1 and 0 on road 2, copied to `$f0218` each tick (M 0x706A, 0x7072) and so
  to both road CPUs with the bytes from 0xF0202 (their `$c00b6`; R1 flips it, R1 0x144C, so that each reads whether the
  car is on its own road). It is set at a race's start from the car's place on the stage's starting grid (M 0x5B94 to
  0x5BC8: `$f0504` from the table at M 0x954, 14 bytes a place, offsets at M 0x5DE8 by `$f01c0`, its +0xA, 1 where
  negative; place 0 is on road 2 in all five stages, STAGES 1 and 3 put places 2, 3, 6 and 7 and STAGE 2 its odd places
  on road 1), at the attract demo's start (M 0x5BF0: 0, but 1 in STAGE 5, `$f011a` 4, with `$f026e` 10), by the road's
  rule (M 0x7772, 0x77B6), where a corner is taken (M 0x6268: `move.w #1` to `$f3194`, the player's +0x14 by its
  address, the player at `$f3180`, M 0x5FB4), at a corner's turn's end (M 0x6382: 1) and where the car reaches the
  screen's edge within a turn (M 0x6782: 0, from M 0x66CC and 0x66FC). The main's other references to `$f3194` read it
  (M 0x32B6 `move.w` to d2; M 0x5E42, 0xCC5A, 0xCC86, 0xD60A, 0xE16E, 0xE47E, 0xE83C `tst.w`); `$f0218` is written only
  by the copy (M 0x7072) and the rule (M 0x7778, 0x77BA). M 0xB73E to 0xBEB6 write the other cars' +0x14, not the
  player's.
- **The tick's order.** M 0x5F50 moves the car's lists on (M 0x5DF8: +0x50 and +0x54, a record a tick, to the first
  starting after its position), M 0x5F54 runs the road's rule (M 0x76EE), M 0x5F58 the corner (M 0x619C), M 0x5F68
  copies the word (M 0x706A).
- **The road's rule** (M 0x76EE to 0x77E0). It runs only with `$f025e` 0 (no corner taken) and `$f0024` 4; while
  `$f026e` is not 0 it takes 1 from it and does no more. A hold of road 1 (+0x58's record, +8 bit 1) puts the car on
  road 1 (M 0x7718), else one of road 2 (+0x5C's) on road 2 (M 0x7728). Else it takes each road's centre at the car's
  row from its road CPU's shared word 0x3AE (`$903ae` the second road CPU's, `$983ae` the first's) less 0x180, as a
  distance from the screen's middle: road 2's as near as road 1's or nearer (`cmp.w`, `bcc`, unsigned) goes to M 0x77A2,
  which puts the car on road 2 where +0x54's record's +0xA is negative and the car is on road 1; else M 0x775E puts it
  on road 1 where +0x50's is negative and it is on road 2. Changing road it adds the difference of the two centres to
  `$f0208` and its negative to `$30(a6)`, the car's place across.
- **Open.** Where a corner's turn ends: it is made at a quarter turn of the player's steering ([the
  turn](#its-right-angles)), its place along the road past the corner not read. Which road the board shows where the
  two lie at one place: MAME's description draws the second layer over the first; the road CPUs branch on the car's
  road (R1 0x158C, 0x16B0, 0x19F8, 0x1A5E, 0x2A06, 0x2AFE), those read being the horizon's height and a corner's cross
  street, the rest not read.
- **The speedometer.** M 0x15CBA holds the speed (`$f319a`, 16.16) within 0 and 0xA00000 and takes four times its whole
  units (0 to 640) as its index into M 0x3B00, three words an index, each the offset of a digit's picture in M 0x15EBA's
  table (0 a blank, 4(k + 1) digit k); the speeds there are ⌊index × 7/16⌋ but at 24 multiples of 16, one less, 280 km/h
  at 640, so 1.75 km/h a unit. With `$f000a` bit 6 set it first takes the index times 0x9FC4 or 0xA08C ÷ 65,536 (by
  `$f31ac`), miles shown.
- **The goals and checkpoints.** M 0x222A to 0x2262 load a stage's from its tables by `$f011a`: its goal to `$f0234`
  (0x23D8) and its checkpoint to `$f0250` (0x23EC), and its `$f0230` (0x23C4, −7,680 to −4,096 positions) and `$f0504`
  (0x954). Each tick M 0x5FC0 sets `$f02c0` to the car's position (`$f0410`) plus 90; where it reaches the goal the
  stage ends (M 0x17B44, `$f0024` 7), and where it passes the checkpoint M 0x18010 sets `$f025c` bit 6 and a count of 90
  frames.

## Its right angles

- **The main's four lists.** M 0x2212 copies a stage's four longs from the table at M 0x900 (16 bytes a stage, by
  `$f011a`) to `$f0240` to `$f024c`; M 0x5D84 copies them to a car's +0x50 to +0x5C, and M 0x5DF8 (a car, by its +0x10)
  and M 0x619C (the player, by `$f0410`) step each on as the position passes its next record's start. The first two
  are 12 bytes a record (flags, radius, start long, length, last word): road 1's and road 2's plan tables, their
  records the road CPUs' with the same starts and radii, and on past the stage's end. The other two are 20 bytes a
  record (flags, radius, start long, a word whose bit 7 M 0x5E70 skips, a heading of 182 a degree, a long, two words of
  its sine and cosine as 0x4000 one): a second path, its arcs not the tables' where it eases out of some right angles
  (radii from 3,000 widening, 4° a record); M 0x5E70 adds four times a record's first word to `$f0222`, which M 0x63D2
  takes back by `$64(a6)` a tick. What `$f0222` moves is not read.
- **The mark.** A first list's record whose last word has bit 14 set is a right angle at its start, a cross street's
  record (kind 22); bit 11 set (0x78xx) turns it left, bit 10 (0x74xx) right. Bit 15 marks records 500 positions before
  some of the tables' heading jumps (STAGES 4 and 5): the road's rule lets the car onto that road where the next record
  of its plan has it ([the road its car is on](#the-road-its-car-is-on)).
- **The turn.** M 0x619C looks 20,000 positions ahead for a marked record (`$f025e`, its start to `$f0270`, its side to
  `$f0276`) and puts the car on road 1 at once (M 0x6268, `$f3194`). From 0x180 positions before its start the player's steering (`$26(a6)`, at least 0x24 a tick) adds four
  times itself to an angle (`$f021e`), whose sine and cosine (M 0x2DC0) go to `$f0262` and `$f0264`; at a quarter turn
  (0x4000 of 65,536) the turn is made (`$14(a6)` set, `$c4(a6)` the corner, `$f026e` 3) and the angle cleared. Until
  then M 0x6650 swaps the car's moves along and across, and M 0x66A6 holds its lateral within ±0x181; once made, its
  lateral is how far it has passed the corner (M 0x6302). Past 3,500 positions beyond the corner unturned, M 0x62B4
  leaves for M 0x708E (not read).
- **What turns with it.** The other cars (M 0xCC50 to 0xCDA0) and the objects (M 0xE1C4 to 0xE210) are placed by their
  distances along and across from the corner, turned by `$f0262` and `$f0264`; the sky planes' scroll takes the angle's
  change in 256ths of a turn (`$f034c`, M 0xA508), the back plane's (M 0xA3B0) but in STAGE 1, the front's (M 0xA7BC).
  The road CPUs' tables run straight through it: a right angle is the main's alone.

## Its road across

- **Its colours.** The row word (R1 0x19DE, `$c1fae`, the row 0 slot of the rows' words at `$c1dae` + 0x200) is the
  stripe's word plus the variant's low byte; variants 0x42 and 0x43 (kind 14) set its bit 6, read neither by the entry
  nor otherwise. A6 is 0xF4C80 in the stage's palette object: its +0x20 (`$f4ca0`) steps through its list (M 0xDC7E),
  its +0x2A (`$f4caa`) is M 0xDB3E's list of changes the stage's records make on along it (M 0xF00A to 0xF1A0, from
  `$f025e`; not read), its +0x50 (`$f4cd0`) the sky's next set and its +0x5A the fade's start. A fade's tick queues a
  copy of four longs (M 0x2E0A, run at M 0x2E22), its destination wrapping from 0xBBFE0 to 0xBBF20.

- **Its nearest lines.** R1 0x198C to 0x19A6 (R2 the same, its table 4 bytes on): kinds 0 and 2 line 294, then 291 a
  kind step to kind 14's 2,040; kinds 20, 22 and 24 lines 2,041 (pen 0), 2,042 (pen 6) and 2,043 (clear); the record's
  +0x18 its entry and +0x1A its stripes' table (from R1 0x1018E by `$c0084`, 0x19AC to 0x19DE).
- **Its pictures.** Line 294: ground pen 0 beyond 408 units, sidewalk 1 to 312, kerbs 2 to 5 and 9 to 13 to 252, then
  pen 6 with lane lines of pen 8 at 0 and ±142 (12 units wide); 585 its left side clear to −312, 876 its right, 1,167
  both; 1,749 a patterned road (pens 7 to 13); 2,040 a striped deck (pens 8 and 14). The run at a line's centre is a
  lane line, so its surface is the pen its runs cover most ([its road
  across](../cisco-heat-road-data.md#its-road-across)).
