# ENDURO RACER research notes

Research behind [ENDURO RACER road data](road-data.md) that the specification does not hold: the
hardware's map, RAM and routines, the road and object projection laws, the hills and jumps for the hills stage, how the
stripe phase was confirmed, signs, and what is open. Not a specification: the tables, formats, conversion rules and
decisions are that document's. Addresses are the YM2203 set's decrypted program as `endurobl` holds it (Rev A's tables
lie 0x1A lower in 0x00000–0x0FFFF), M the main CPU, S the sub CPU (Rev A's). Facts about the encrypted sets were found
by research decryption, not in the repository.

## Sets

- K's `enduror.zip` is MAME's parent from an older MAME: four ROMs carry older names (`epr-7654.1c8`, `epr-7680.rom`,
  `epr-7681.rom`, `epr-7682.rom`) and its key file is an older one. The ROMs' contents match; the tool reads by CRC and
  reads no key.
- `endurobl` (bootleg set 1): the YM2203 program decrypted. Its 7.13j / 4.13h ROMs hold 0x00000–0x0FFFF's instructions
  in their first halves and data in their second; the 0x10000–0x2FFFF ROMs hold both. `endurob2` (bootleg set 2) has bad
  program dumps and is not used.
- The bootleg's data equal the decrypted YM2203 set's but for its credit text, the ROM test and the check words;
  0x10000–0x2FFFF is the same in every set.

## Board (Space Harrier hardware)

- Main: ROM 0–0x3FFFF, work RAM 0x40000–0x43FFF, tiles 0x100000, text 0x108000, palette 0x110000, shared RAM
  0x124000–0x127FFF (the sub CPU's 0x7C000–0x7FFFF; the sub CPU's a5 = 0x7E000 is the main CPU's 0x126000), sprites
  0x130000, I/O 0x140000, road RAM 0xC68000.
- Sub: ROM 0–0x3FFFF, road RAM 0x68000, shared RAM 0x7C000. Its interrupt 4 comes from the main CPU's PPI port A bit 6
  (low asserts), its reset from bit 5. The main CPU's interrupt 4 is the frame (60 Hz).
- Inputs: service bit 0 the coin, bit 6 start (low active); ADC 0 the throttle, ADC 3 the steering (0x80 centre).

## Position and speed

- The position P is the upper word of the long 0x126188 (16.16); 0x126184 = P << 8 | fraction. The speed 0x12618C is the
  displayed km/h, binary (at most 199; 0xC5 = 197 seen at full throttle in the harness). Each frame P += speed / 256
  (plus a wheelie boost from bits of 0x40071).
- Stage s (0–4) = P >> 11; a stage ends when (0x126184 + 0xC0) >> 16 reaches the table 0x53AC {8, 0x10, …}. The stage
  counter is 0x4040E (5 = the ending).

## Projection

- The sub CPU's camera heading is the normalised (e[P] + e[P + 1]); the road is integrated two entries a step over 32
  steps; screen x = 256 × X′ / (Y′ + 8.125).
- Objects stand by the distance table below (first fitted as 4.2456 x / (d + 4.19), d positions from the bike).
- The distance table: an object's or a ford's distance ahead of the road position (the long $126184, the camera's,
  24.8; the bike stands 0.75 ahead), in 1/256 positions, d, gives its depth number: below 32 positions the byte at
  M 0x8C5B + d >> 3 (1024 bytes, a 32nd of a position each, 127 at 0 falling to 14), from 32 to 128 the byte at
  M 0x8BFA + (d >> 8) − 32 (97 bytes, a position each, 14 falling to 1) (the objects at M 0x8B34 to 0x8B64, the
  fords and the stage's end through M 0xD768). 17160 / (i + 132) − 3 (i the near table's index) is within 1 of it
  to 4 positions, up to 2.75 off to 32, and up to 2.6 off in the far table.
- The depth number is the road ROM's line less one: no table in the ROMs maps one to the other. The sub CPU builds each
  frame a 128-byte table of rows (its buffer's +0x200, the main CPU's 0x126200 + the buffer's offset; S 0x806 to
  0x834), entry k the row of line k + 1, eight a segment from the segment's first row by eighths of its height (the 16
  slope words, Hills); an object stands on the row of its depth number's entry (M 0x8B68 to 0x8B78), and its zoom is
  the depth number + 5, at most 0x7F (M 0x8B92 to 0x8B9C): a unit (d + 3) / 128 pixel to depth number 122, and
  125 / 128 (the zoom 0x7F's) for 123 to 127, lines 124 to 128.
- So the original's world is not isotropic: the lateral units a position are about 31 at the camera, 45 at 8 positions
  and 48 at 16–32. The conversion takes K's lane, decided by driving ([ENDURO RACER's course](road-data.md#enduro-racers-course), Scale).
- The hardware draws rows 0 to h − 2 of a size: the game writes the address one row early and the bottom as top + h − 1
  (M 0x2522). The player's bike is 82 rows.

## Objects

- Collision only for objects with flag 0x08 spawned on the road (|x| ≤ 30); the rider's x (the upper word of the long at
  $32(a5)) is clamped to ±0x200 (M 0x65FE and 0x6612), the limit the ground's width reads. Anchor
  bit 4 is the bottom. Pen 10 is the shadow. Later sprites draw over earlier (shadows are listed before bikes).
- The START posts (templates 0xCA78 / 0xCA9E) carry flag 0x88 (the hit mark). CHECK banners stand at P 2048k + 4; the
  goal gate at P 10254.
- Jumps and ramps are sprites across the road (stage 1 about P 517).

## Hills and jumps (for the hills stage)

- The main CPU sends 16 slope words to the sub CPU at 0x126198 from the table 0xDAE4 (indexed by P & 0xFF, four words
  summed), gated by the hills' table at 0xDE9C (8-byte entries; the hills' routine from 0xDDA4); stage 3's words at
  0xDD84 are 16 of 0x200, not a routine. The specification's [ENDURO RACER's
  screen](road-data.md#enduro-racers-screen) owns the rule.
- The jump mounds' table 0xC8AE (the specification's format: a count word, 0xD8 = 216 halves, then 6-byte entries
  {position, left, right, kind, spare} to the first position 0xFFFF: 69).
- The main CPU's blocks 0x28000, 0x2A000, 0x2C000, 0x2E000 (profiles A and B, flags 0x00 / 0x80, sparse ids, pairs) are
  not read in stage 1 or 2 play; their purpose is unknown.
- The conversion lays the grades by the screen's pieces and the jumps by the jump mounds, as the specification records.

## Stripe phase (how it was confirmed)

- In the research harness the bike was held still and the road position (M 0x126188, 0x126184) set from 0 to 3.9375 in
  1/16 steps; at each step the road layer's nearest line's band and the band borders were read.
- The nearest line is band B for P 0–1.875 and band A for 1.9375–3.875; the first border reaches it at 1.875. So band B
  covers [0, 2) + 4k and A [2, 4) + 4k, borders at even positions, the nearest line about 0.1 position ahead of P.
- Frames while moving disagree by about 1.6 positions only because the shared position runs ahead of the drawn road;
  they cannot judge the phase.

## Camera (eye height)

- The sub (0x6E6–0x804) lays the road from screen line 64 (main 0x126192) in 16 segments whose heights come from the 16
  slope words at main 0x126198. Level (all 0x200), the road ROM line at screen line y is 1 + 128 (y − 64) / 165, and
  epr-7633's surface half-width is 1.5 L + 7.25 px. With the surface's half at 190.27 units the lateral scale is
  (y − 56.5) / 163.5 px a unit: a pinhole, the eye **163.5 units** above a level road at every line. The eye is 1.95 times the bike's upright picture (84.0 units).
- The bike's base is screen line 202; the road there is about 4.7 positions (5.6 m) from the eye, and by the objects'
  law the bike, drawn 1:1 there, is about 4.3 positions (5.1 m) away. The original's view has a focal length of 270 px,
  a horizontal field of 61°, pitched about 12° down.

## Research only

- **The names:** the main program holds no text ENDURO RACER (its attract text names ENDURO alone, at 0x4D26: ENDURO
  … IS A SYMBOLIC JOURNEY …); STAGE is the record screen's heading (0x56F3), the stages' numbers 1 to 5 written apart
  from it.
- **The goal:** the goal's mode (M 0x8138 to 0x8232) adds 0x5000 to the road position, falling by 0x100
  a tick, for 81 ticks, 12.656 positions; the bike rides on at 100 km/h and is taken off 80 positions ahead (near
  10332). The sub CPU draws its path at the position's low 11 bits (S 0x97E to 0x996) from the path the long at
  S 0x592 + 4n names (S 0x55E to 0x56E), n the word $3C that the road object steps as the position enters each 2048
  (M 0xD6F4 to 0xD71A); the paths hold no count and no end mark, 2048 entries each, stage 1's start straight for 108 (stage 5's
  for 51), and the goal's run draws at most its first 77. Run frame by frame in the research harness from 10200 of
  stage 5, the mode turns 3 at 10240.57, the next frame the road object (slot 3, its loop M 0x121E to 0x1252 running
  whatever the mode) steps $3C from 4 to 5 and the sub CPU's path turns from 0x7800 to 0x9800; the camera stands at
  10252.92.
- **The backgrounds:** the sub program writes the camera's heading to $1261BC (S 0x0A90 to 0x0AEC);
  each tick the front's scroll takes a quarter and the back's three quarters of its change and of what is left, both
  from 0x64 (M 0xCF1C to 0xCFF8, M 0xD4B0 to 0xD4C0), so the back's is 0.75 × the front's + 25, which the tool takes at
  the start heading only.
- **A background's change, at once:** the hills' routine sets $42C16 (`st.b`) at two hills of the table at 0xDE9C:
  M 0xDE00 to 0xDE12 when the position reaches hill 0x20's start (6144, stage 4's start), M 0xDE1A to 0xDE2C when it
  reaches hill 0x18's hold end (4068, in stage 3). Each tick M 0xD41A counts it down: at 0xFE M 0xD4B0 clears both
  layers' rows and takes the stage's backgrounds from $D668 (front) and $D67C (back) by the stage word at $4040E (stage
  2's for stage 1, M 0xD4DE), at 0xFD M 0xD582 draws the front layer's 64 columns, at 0xFC M 0xD5CA the back layer. So
  that background comes in whole, a layer a tick, never beside the old one. When the background object (template 46 at
  0xCEE4, its routine M 0xCF24) first runs, its tick count $18 zero, M 0xCFAA calls M 0xD4B0, whose end (M 0xD570 to
  0xD57C), with the flag clear, draws both layers at once.
- **A background's change, by columns:** at each stage's start (the position mod 2048 below 2, M 0xD6F4 to 0xD71E)
  `st.b $41F3A` sets the background object's $3a. The front's scroll $6 (0x800 units a turn) and the back's $A (0x600)
  give their column numbers $E and $10, the scroll ÷ 64 (M 0xCFC8, 0xCFFE). Each tick each is compared with the last,
  $12 and $14 (M 0xD070, 0xD0AE): the last less the new 1 (or 0xE1, 0xE9 round the ring) is direction 4 (M 0xD0FC,
  0xD150, d1 = 4), −1 (or 0x1F, 0x17) direction 0 (0xD102, 0xD156); the column drawn is the table's long at
  8 × the last number + d1 into the map's slot 0xD628 + 8 × (the last number & 7) + d1. Then for the front M 0xD2C2:
  nothing in stages 3 and 4 (the stage word 2 and 3); while $3a is set the column is the empty 0xD3CA (its words 0) and
  $3b is set; when the last number is 7 (direction 0) or 0x1B (direction 4), $3a is cleared and $20 takes the new
  stage's table from 0xD668, the column drawn its. For the back M 0xD346: while $3b is set and the last number less 5
  is below 0x10, the column is the empty one; when it is 0xB (direction 0) or 0xE (direction 4), $3b is cleared and
  $24 takes 0xD67C's, and for stage 5 (the stage word 4) bit 0 of $3e is set, its back layer's rise (M 0xD464). So the
  screen shows the last stage's columns, empty ones, then the new stage's, each layer's new picture from the same
  column every time. Followed along the positions, the columns drawn never lie where the screen shows them.
- **The scrolls and the heading:** the front's scroll takes the heading word's change and the back's three quarters
  of its opposite (M 0xCF24 to 0xCFA0), each a quarter of what is left a tick; the heading word is the sum of the
  path's four vectors from the road position (S 0x097E to 0x09A4) as S 0x0A90 reckons it, 0x100 × x ÷ y under an
  eighth of a turn, 0x200 less 0x100 × y ÷ x over it.
- **Stage 2 against MAME:** followed by the positions alone, the change ends at 2379 (front 2263, back 2379); the
  auditor's MAME run saw the mountains changed by 2332 to 2359. The screen's window on the back layer, moved as far as
  the drawn columns allow (−65 to +53 pixels), moves the end by −17 to +14 positions; the quarter a tick makes the original's later, not
  earlier. The difference is not found.
- **Stage 2's mountains** fade as the empty columns come in; whether a color changes too is not known.

## Signs

Readable lettering on the pictures, for when the product's pictures are drawn again: GRAND LODGE (type 31), JIMBEER
(type 32) and VICTORY WIN / GO! (type 33).

## The clock and the riders on the road

- The clock starts at 60 s and each checkpoint adds 50 s, at the factory setting, 60 frames a second.
- In the race (MAME, `endurobl`, 2027-01-02: full throttle, the bike held on the road) one to three riders and buggies,
  two on the mean, stand within about 150 m ahead of the player; one passed comes out again ahead. Their median speed is
  159 km/h, 0.8 of the top speed of 199, and the player passes about 3.5 a kilometre.
- A jump taken with the bars down ends in a crash. With them up the bike flies 1.55 s and 71 m at 199 km/h, 1.2 s and
  26 m at 110, and follows the road's curve in the air.

## Open

- The grade tables' units, the jumps (heights, airtime) and the mounds on other passages.
- The 0x28000–0x2E000 blocks.
- Whether the signs' names (GRAND LODGE, JIMBEER, VICTORY WIN) are real brands.
