# WEC LE MANS 24 road data

How WEC LE MANS 24's ROMs are read (its ROM set, hardware, tables and conversion). The rules every original is raised by
and the parts the originals share are [Original road data](original-road-data.md)'s; its course lies on its model's
plane ([A course laid on its model's plane](original-road-data.md#a-course-laid-on-its-models-plane)).

WEC LE MANS 24's course is raised from MAME's `weclemana` (KONAMI, 1986), its version 2.00, a clone of `wecleman`
([Stage WE](NEXT.md#stage-we--wec-le-mans-24)). Its hardware was read from MAME's driver `src/mame/konami/wecleman.cpp`
and `wecleman_v.cpp` at MAME commit `148ff819fe7d13dde7a208f65566f4e747b5f3c5`; the layer that reads its board is
`konami/`.

## Its ROM set

The main 68000's program is two pairs of 64 KiB ROMs, its even and odd bytes from 0 and from 0x20000, 256 KiB in all;
the sub 68000's is a pair of 32 KiB ROMs from 0 (`wec-le-mans-24-rom`). Its sixteen 128 KiB sprite ROMs make its sprite
space, and its two road ROMs, 32 KiB and 16 KiB, its road picture ([Its road](#its-road)). Its programs are plain. Its graphics ROMs' address lines and data bits are wired in another order, with no key:
they are read as the ROMs' arrangement, not as encryption (K, 2026-12-11;
[Rules of the originals](original-road-data.md#rules-of-the-originals)). Its sound program and samples are not read.

## Its sprites

- **Its sprite space.** The sixteen sprite ROMs answer 2 MiB of pixel bytes, each two pens of 4 bits, the high one
  first; pens 0 and 15 are not drawn. Laid one after the other in the order `WEC_LE_MANS_24_SPRITE_ROMS` names (bits
  17–20 of a place the ROM, bits 0–16 its byte), a pixel byte's address line k drives the place's bit 20, 19, 0, 1, 10,
  3, 11, 9, 8, 13, 6, 5, 2, 4, 14, 7, 12, 15, 16, 17, 18 for k = 0 to 20, and the byte's bits 0–6 come reversed, its bit
  7 kept (`konami/gx602-sprites`, MAME's description). Drawn so, every picture the program names is whole: its rows
  meet, and its colours are the program's own.
- **A sprite's address** is its first pixel's index over 8: a bank's low four bits over 15 address bits, bit 15 of the
  address word the board's mirror across (MAME's description).
- **Its pictures.** The main program draws pictures 0 to 0x1B4 (M 0x8320), from the table its long at 0x30000 points
  to: picture n's entry lies the signed word at the table's 2n past the table, its first word the count of its sizes
  less one, its second its width at its scale's unit, then each size in 8 bytes, its width and height in pens, its
  bank and its address (`picture`). The program draws one size, picked by the sprite's zoom (M 0x837E): the board
  shrinks it no further than half. Not every list runs from its largest size to its smallest; every
  size of every picture lies within the sprite space (`wec-le-mans-24-pictures`).

## Its colours

- **A palette word** is xxxxBBBBGGGGRRRR, four bits a channel (`konami/gx602-palette`): each channel is made five bits
  by repeating its highest bit.
- **A sprite's colours.** Each of the 63 sprites a frame draws has a palette of its own, its 16 words at 0x110800 plus
  32 bytes a sprite, which the main program copies from its work RAM (M 0x22A6). It fills a sprite's pens 1 to 14 from
  its object's colour code, the object's byte 0x0A (M 0x46A8, M 0x46CA): the code's offsets lie at the long at 0xD010, 8 words a
  code, one a time of day, and the code's pens 14 words from the long at 0xD014 plus 2 plus that offset (`colours`).
  The program writes the two times' words it changes between, and how far between, to the board's device at 0x60000
  and takes its answer as the pen (M 0x472E); what that device answers between them is not read, so a picture is
  coloured at one time of day.

## Its road tables

- **Its lap and clock.** Its lap is 0x9F7ED road positions (M 0x8722), its line at 0x9F6ED (M 0x27AC), the player at
  0x9D7ED at GO, 0x1F00 positions (117.6 m) before the line: the race's setting up puts it at 0x997ED (M 0x80E2) and
  moves it on 0x4000 positions as it puts out the objects ahead, 128 ticks at 0x80 positions (M 0x80EA, M 0x80F0,
  M 0x8716), and nothing puts it back. The race ends at the line's fourth crossing (M 0x27C6),
  the first its start's: three laps. A tick is every second frame of the video's 60 (the frame interrupt's work, M
  0x124C, while $1CA's bit 7 is set): 30 ticks a second. The speed word over 2^7 is the positions a tick (M 0x89BA);
  its km/h shown are the word over 2^3 to its first three digits (M 0x209E). A road position is so 1/67.5 m
  (0.0148148 m), and its lap 9,678.4 m (`wec-le-mans-24-course`).
- **Its curve and height tables.** The sub program reads both from its road position (S 0x493A), as it sets them (S
  0x12B4): the curve table's positions are longs at S 0x793C and its records 22 bytes at S 0x7D08, the height table's at
  S 0x7428 and S 0x74F0 (`roadTable`). A record's first word is its flags, 0x8000 its side (the road turns right, its
  grade falls), its second its radius in positions (0 straight), its third its angle in 16,384ths of a turn, and its
  word at 14 its heading there. A table ends at a word 0xFFFF or a position past the lap.
- **Its curve table** has 242 records and 19 corners, each a run of records turning one way
  ([Plan from a curve table](original-road-data.md#plan-from-a-curve-table)), numbered from the line C1 to C19
  (`corners`): 950° to the right and 660° to the left, −290° net. It is stylized in steps of 60°, so the course is not
  made from it ([A course laid on its model's plane](original-road-data.md#a-course-laid-on-its-models-plane)); its
  corners are the position map's anchors. Its corners C12 and C13 have no counterpart on the model.
- **Its height table** has 47 records. Its grade's angle at a position is its record's heading turned along its arc,
  the radius in positions, up or down by its side (`gradeAngle`).

## Its road

- **Its road picture** is two road ROMs, 32 KiB and 16 KiB, of 256 lines of 512 pixels, each pixel a pen of 3 bits in
  three planes of 16 KiB, bit 2 the last, bit 0 the first; a line is 64 bytes a plane, a byte's pixels its bits 7, 0, 1,
  2, 3, 4, 5 and 6 from the left (`konami/gx602-road`, MAME's description). Its address lines are wired in another
  order, with no key: a byte's place's bit 15 − k is its address's bit 15, 14, 7, 12, 4, 2, 5, 6, 13, 8, 9, 11, 3, 10, 1,
  0 for k = 0 to 15.
- **Its pens' colours.** A row's colour word's bit 0 picks one of two sets, each of the pens' palette entries: pens 0
  to 7 take 0x3F1, 0x3F3, 0x3F5, 0x3FD, 0x3FD, 0x3FB, 0x3FD and 0x7FF in the first, 0x3F0, 0x3F2, 0x3F4, 0x3FC, 0x3FC,
  0x3FB, 0x3FC and 0x7FE in the second; outside its 512 pixels a row is pen 7. Pens 3 and 4 are drawn again raised, a
  kerb that stands: pen 3 twice, its middle 0x3F9 and 0x3F8 and its top 0x3F7 and 0x3F6, pen 4 once, its middle (MAME's
  description). The course lays the kerb flat (K, 2026-12-11): each pen takes its highest drawing's entries.
- **Its race's colours.** The main program sets a colour code a palette's stretch at a race's start, the road's the
  127th (M 0x4502, $97C, code 0x81), and the sky's without clouds (M 0x44A4, $9FE, code 0x80). A code's words at a time
  of day lie at the long at 0xD00C plus its offset, the offset the long at 0xD008's word at 16 bytes a code plus 2 a
  time (M 0x4596): the road's 15 to the palette's 0x3F0 on, the sky's 16 to 0x7F0 on (`raceColours`). The course is
  coloured by the times at its lines ([its colours along the lap](#its-course)).
- **Its road across** is its nearest line's (255), each run of one pen a band, the two sets' colours its stripe's two
  halves, runs of the same colours one band: its kerbs, pens 3, 4 and 6, black and white by turns, an edge line of pen
  5 the asphalt's grey in both, its body of pen 0, two lane lines of pen 2 white every other half, and its middle of pen
  1 in the body's colours. Its track, from its kerbs' inner edges, 422 pixels, is three and a half lanes
  (`TRACK_LANES`; K, 2026-12-14), so a pixel is 0.029858 m, the road's middle at the line's. Kerbs and track are
  asphalt; the ground beyond its edges is pen 7's colour, and `GRASS` by its colour (`groundMaterial`) until K
  decides its material.
- **Its stripes.** A row's colours are the second set where its road position's bit 9 is set (S 0x50F0): its stripes'
  period is 1,024 positions, 15.17 m, counted from the course's line.
- **Its car's limit.** The main program holds the player's lateral within ±0x180 (M 0x91A2) and gives the sub program
  0x120/256 of it (M 0x91D8); the sub program moves its rows' road by the lateral times 512/65,536 a row, adding up from
  the horizon over its 112 rows (S 0x1530), so its nearest row, line 255, by 378 pixels at the limit: 11.286 m either
  side of the road's middle (`wecLeMans24RoadPicture`).

## Its sky

- **Its ramp** is the road layer's rows above the road, each one of the sky's 16 colours (palette 0x7F0 on): from the
  screen's top, 0x56 rows of its first colour, two rows each of the next twelve, and the 14th down to the horizon, two
  rows on its level road (S 0x17B2, `skyRows`), at its pixels' aspect, 15/14 (its 320 × 224 pixels at 4:3,
  `konami/gx602-display`).
- **Its tile layers.** Its three layer ROMs of 32 KiB answer tiles of 8 × 8 pixels, each a pen of 3 bits in three
  planes, the first ROM its bit 2; pen 0 is not drawn. A plane's byte at address a lies at the place whose bit 16 − k is
  a's bit 16, 15, 12, 7, 14, 4, 2, 5, 6, 13, 8, 9, 11, 3, 10, 1, 0 for k = 0 to 16, its pixels its bits 7, 0, 1, …, 6
  from the left (`konami/gx602-tiles`, MAME's description). A tile word's tile is its bits 0–11 and its colours a group
  of 8 palette entries, its bits 12–15 plus 8 times its bits 8–11. Four pages of 64 × 32 tile words at 0x100000 make the
  back layer (its page register at 0x108EFE) and the front layer (0x108EFC); the board scrolls each 8 rows of a layer
  across on their own (0x108F80 on), and shows a layer's pixel its scroll plus 0xB0 at the screen's left (MAME's
  description). Its main program colours group k by colour code k (M 0x4502), the code's words after its first (M
  0x462A).
- **Its clouds**, the back layer's page 2 in a race, are 10 rows of 128 tiles from 0x2ABC0, 0x100 bytes a row, laid
  from the page's row 2 (M 0x4AD4) and drawn behind the front layer: 1024 pixels across, their last row 17 above the
  horizon (its vertical scroll 0, M 0x4900). The race starts them scrolled 327 pixels (each row's speed, 0x7FFF, times
  its start's turn, 0x2900, M 0x4888, over 65,536 and 16, M 0x4B36), its middle column 487 (`cloudBand`). At every time
  but the overcast the course lays them as its sky's one band, facing it at its start: 2 copies a turn at scale 0.734
  ([Sky baking](original-road-data.md#sky-baking)). In a race its rows scroll at speeds of their own (M 0x4AE8), which
  the sky does not keep.
- **What turns its background** is not its heading: a table of 34 road positions (the long at 0x400E0, from 0x50B4)
  and values (0x400DC, from 0x513C), 0 to 52,992, eased between by the curve at 0x4EB2 (M 0x4A12). Its clouds move a
  64th of a change of value in pixels, its front layer a 16th. Its course, laid on its model's plane, turns its sky by its
  road's heading as every original's does; the table is not used.
- **Its front layer**, page 1, is a strip of the lap's scenery, 6 rows of tiles from 0x2B5C0, 12 bytes a column, laid
  from the page's row 8 (M 0x4C62), its last row the one above the horizon: each column scrolled in, either way, takes
  the strip's next, so that a lap draws 41 + 137,472 / 128 = 1,115 columns, 8,920 pixels. Not laid, a replacement
  that cannot be avoided (K, 2026-12-12): the band of trees flowing along the lap is not shown, for it is a strip along
  the lap rather than a picture of a turn, and [Sky baking](original-road-data.md#sky-baking) would lay it at scale
  0.169, its 48 rows 8.
- **Its bank of cloud**, the back layer's page 3, shows in place of its clouds at the overcast time alone (M 0x4966): 200
  columns of 28 tiles from 0x28000, 0x38 bytes a column (M 0x4DEA, M 0x4DEE), each drawn from the page's row 27 up (M
  0x4D5C, M 0x4E62), the race starting it unscrolled (M 0x48B2): 1600 pixels across, its last row the screen's last,
  its middle column 160 (`cloudBankBand`). At the overcast time the course lays it as its sky's one band: 1 copy a turn
  at scale 0.94.
- **Its times of day.** At the line, CP1 and CP2 (M 0x27F4, M 0x2844, M 0x2876) the program steps its time over 1,024
  ticks (M 0x443C): from the table at 0x44D4, each step a time held or changed, by turns: day (0), evening (1), night
  (2), dawn (4), overcast (3), day, the step's bit 7 its overcast (M 0x4484, `timesOfDay`); its race starts at one of
  four of them by its count of races ($226, M 0x43D4). Its colours mix between the two times by the step's tick (M
  0x1278). Its top speed is its high gear's, 0x0E74 times its accelerator's most, 0xFF, over 16 and 2 (M 0x89E8, the
  table at 0x2AB4): its speed word 29,484, 368.6 km/h, its positions a tick that word over 2^7, 230, so that its 1,024 ticks cover 235,520 positions, 3,489.2 m of its
  metres.

## Its objects

- **Its roadside list** (M 0x879C): the long at 0xB004 names the lists' base, whose second long names the race's list,
  a word for each block of 0x2000 road positions, its records' offset from the base. A record is 6 bytes: its position
  in its block doubled (bit 15 ends the block), its lateral and its type word (`roadside`). The program puts a record
  out as the position 0x4000 ahead passes it, that position kept within the lap (M 0x8754), so a record at or past the
  lap's end is never put out (`putOut`): of its 705 records, two flags at 0x9F998 are not. A second list at 0x1B000,
  by lap, is not read.
- **Its types.** The long at 0x24008 names a table of 8 bytes a type, its step's and its start's routines; a type's
  start puts its pieces on the road, each a picture, a lateral, a height, a colour code and whether it is mirrored
  (`objectPieces`). The 48 types its list names are written in nine forms, each form's words checked: one picture and
  its code, mirrored right of the road's centre or not; one picture with another at one time of day (type 8); a
  picture by its record's variant (type 5) or by its variant's high bits (type 0x4D), mirrored left of the centre;
  pieces from a table, each in a slot of its own, with their offsets or mirrored, behind a gate of the lap word (drawn
  below a lap, from it or on it alone); two pieces about the record's lateral (type 0x25); pieces stacked at its lateral
  (type 0x4E); and a flag on a pole (types 0x55 to 0x5A). Type 0xC is drawn on the fourth lap alone, the finish's, and
  is not laid.
- **Its hits.** The long at 0x9AD4 names 8 bytes a type (M 0x8960): its word's bit 0 set, its next two words are its
  default hit's middle and half width; a piece may set its own. The player's car meets a piece whose type's bit 1 is
  set, where its lateral less the middle (negated where mirrored) lies within the half width of the car's (M 0x9A70).
  Such a piece is a body across its middle, its width its hit's or, narrower, its picture's coloured columns on its
  image's grid of whole texels, at most its image's width: so cut, 420 of LA SARTHE's pieces and 1,454 of LE MANS's, of 28
  images, are narrower than their columns at their pixels' scale, by at most 0.0229 m (picture 0xB1).
- **Its scale.** Its laterals are the car's units (M 0x9AB4 compares the two), its limit over 0x180, 0.029391 m. A
  type's scale is the word at the long at 0x24004 plus twice its type (M 0x82B4), a picture's pixel that over 256 units:
  0.0294 m, 0.0404 m or 0.0588 m at its scales 0x100, 0x160 and 0x200, its height the pixels' aspect, 15/14, of that. A
  picture is laid at its first size, its column floor((w + 3) / 2) at its lateral, w its width at its scale's unit
  ([Its pictures](#its-sprites)), its bottom on the ground raised by its height.
- **Its colours.** A piece takes its colour code's palette ([Its colours](#its-colours)) at the time of the line nearer
  it ([its colours along the lap](#its-course)), a type that draws another picture at one time (type 8) drawing it
  there; pens 0 and 15 are not drawn.
- **Laid on its model.** Each record put out is laid where the position map puts its position, but those within C12 and
  C13, which have no counterpart (K, 2026-12-11): 641 of the 703, 710 pieces, 651 of them hit. Pieces that stand
  together are joined ([Things of several pieces](original-road-data.md#things-of-several-pieces)); 53 images, 3.34 M
  texels, 79 palettes. Of the 130
  records in a turn of both, 12 stand on a turn of the model's the other way to the original's (the report's
  `opposite`).
- **Not laid as drawn.** Types whose colours cycle (0x10, 0x1A, 0x35, 0x4C and 0x4F) and the flags (0x55 to 0x5A), which
  wave, stand at their first frame; the flags, mirrored on odd laps, are laid as on the first. Type 8's picture of
  another time and the pieces' colours over the lap's three stretches wait for WE-6.

## Its course

Its course LA SARTHE (K, 2026-12-13; its id `wec-le-mans-24-la-sarthe`) is laid on its model's plane, `sarthe_1986`
([A course laid on its model's plane](original-road-data.md#a-course-laid-on-its-models-plane)): the model's segments
are its lap, from the model's start line, the original's line there, 13,581.16 m. Its road across is its original's
([Its road](#its-road)); its laps are its original's three. Its original's place at GO, 0x1F00 positions (117.6 m of
its original's metres) before the line with its rivals ahead, is not mapped: its grids stand from just before the
model's line by [the grid](original-road-data.md#the-grid)'s rule, its cars' front slot 3 m before it and its
sixteenth 183 m, past the model's last straight (178.1 m), which holds fifteen cars (its original races twelve); its bikes' within 11.4 m.

- **Its heights** (K, 2026-12-11): the height table's grade at factor 1, at each record's position and at 32 points
  along each arc, taken to the model by the position map, straight between them. The lap's mean grade, 0.0534, is taken
  off so that the lap closes in height; then the vertical curves' rule (600 m and 60 m, 30 %). Its heights span about
  384 m, which K decides in DEV.
- **Its checkpoints**: two, at positions 0x37E00 and 0x71800, each where the main program finds the player crossing it
  (its position before a tick short of it and after the tick at it or past: M 0x2850 and M 0x2816), their gates where
  the position map puts them, 5,770.0 m and 10,808.9 m from the line; with the line's they cut the lap into three
  Sections ([Sections' cuts](original-road-data.md#sections-cuts)).
- **Its colours along the lap** by [its times of day on its courses](#its-times-of-day-on-its-courses): at its line its
  day's (0), at CP1 its evening's (1), at CP2 its night's (2) (K, 2026-12-12: `LINE_TIMES`, any of its five may stand at
  each), each a change, night to day over the last stretch; its objects take the time of the line nearer them, changing
  at each stretch's middle.

## Its race

LE MANS (K, 2026-12-13; its id `wec-le-mans-24-le-mans`, listed before LA SARTHE) is its original's race as its
program runs it, nothing changed, laid end to end and not closed, with no model and no position map
([A road laid out](original-road-data.md#a-road-laid-out)), by `wec-le-mans-24-race`.

- **Its road**: its curve table's records over its three laps, each an arc or a straight
  ([Plan from a table's arcs](original-road-data.md#plan-from-a-tables-arcs)) at its original's metres (0.0148148 m a
  position), from 6 m behind its place at GO (0x1F00 positions before the line) to the end of the straight its finish
  lies on, 37,500 positions past the lap's start (555.6 m past the finish); behind them a straight, level, as
  [the road's plan](original-road-data.md#the-roads-plan) lays one. Its laps turn −290° each, so that each lies
  rotated on the one before; its tightest arc is 53.3 m. It is 29,898.2 m long, its finish 29,152.8 m past GO.
- **Its heights**: its height table's grade at factor 1, at each record's position and at 32 points along each arc,
  straight between them, its mean not taken off (K, 2026-12-13), then the vertical curves' rule (600 m and 60 m, 30 %);
  its steepest grade is 0.268 and its end lies 876.9 m above its start, each lap about 292 m above the one before.
- **Its gates**: each crossing of its line, CP1 and CP2 over its laps, nine checkpoints, the line's first, just after
  GO, among them: its program adds time at each (M 0x27A4, its table at M 0x2A7C indexed by the crossings so far) and
  steps its time of day; its finish the line's fourth crossing (M 0x27C6). Its Sections begin at each, and where a
  stretch comes near itself ([Sections' cuts](original-road-data.md#sections-cuts)): thirteen.
- **Its grids**: [the grid](original-road-data.md#the-grid)'s rule at its place at GO, its own car's on P (M 0x1B70: its
  lateral 0); its rivals, which its program starts ahead of it, are its traffic, not its grid.
- **Its road across** is LA SARTHE's ([Its road](#its-road)), N = 3.5 lanes.
- **Its times of day** in its original's order through the race (K, 2026-12-13), by
  [its times of day on its courses](#its-times-of-day-on-its-courses). Its race starts at the step its count of races'
  first gives, 0 (M 0x43D4: its counter's long 0), day held; each crossing of a gate steps once from one entry of the
  table at 0x44D4 to the next (`timeSteps`): line 1 holds day, CP1 changes it to evening, CP2 holds, line 2 changes to
  night, CP1 holds, CP2 changes to dawn, line 3 to overcast, CP1 to day, CP2 and the finish hold. All five times show:
  day to 3,697.9 m, evening by 7,194.7 m, night by 13,376.4 m, dawn at 19,660.4 m, overcast, its bank of cloud its sky,
  at 23,054.8 m, day again at 26,551.5 m. Its skies are LA SARTHE's day, evening and night and its dawn's and
  overcast's.
- **Its objects' colours**: each object coloured at one time, the time of its place's mix nearer it, the set before a
  change's middle and the set after from it (K, 2026-12-13); type 8 draws that time's picture.
- **Its objects**: every record its program puts out ([Its objects](#its-objects)), lap by lap from its place at GO to
  its road's end, those within C12 and C13 among them: 2,160 records, 703 at each of the lap words 1 to 3, 24 put out
  before the line's first crossing and 27 after its last, 2,389 pieces. The program puts a record out as the position 0x4000 ahead of the player passes it
  (M 0x8754), its type drawn at the lap word then, the line's crossings so far (M 0x27C2): the records ahead of GO as
  the race is set up at 0 (M 0x191C), those past the finish at 4, so that a flag mirrored on odd laps is laid each lap
  as its program draws it, and a type drawn on the finish's lap alone stands where it is put out past the finish. Its
  pictures and LA SARTHE's are one set (`wecLeMans24Boards`), 59 images. Types whose colours cycle and the flags stand
  at their first frame, as on LA SARTHE.

## Its times of day on its courses

Both its courses lay its times of day by one rule (K, 2026-12-12 for LA SARTHE, 2026-12-14 for LE MANS): its program
steps its time once at each gate it crosses, its line, CP1 and CP2 (M 0x27F4, M 0x2844, M 0x2876), each step the same
1,024 ticks (M 0x445E), so that on the course a step runs from one gate to the next. A step that changes the time
changes the road's colours, the ground's beyond the road's picture and the sky from the gate's time to the next over the
whole stretch to the next gate; a step that holds it keeps that time over the whole stretch. Its original's step covers
3,489 m at its top speed and its stretches are 2,787 to 3,497 m, so that it changes almost throughout; laid over the
distance its top speed covers, its changes would overlap and be joined, the times between not shown. Its changes lie
side by side, with no length of their own (`gateStretches`). Its skies are one a time, each its knot at the gate a
change begins at and its transition the stretch ([Sky baking](original-road-data.md#sky-baking)). A picture's colours
are not mixed along the road: each object takes one time.
