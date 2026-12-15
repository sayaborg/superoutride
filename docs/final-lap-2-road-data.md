# FINAL LAP 2 road data

How FINAL LAP 2's ROMs are read (its ROM set, hardware, tables, dump and conversion). The rules every original is raised
by and the parts the originals share are [Original road data](original-road-data.md)'s.

FINAL LAP 2's courses are raised from MAME's `finalap2` (Final Lap 2 (World, Rev B), Namco, 1990), its parent set, whose
programs are not encrypted. Its hardware and ROM list were read from MAME's drivers `src/mame/namco/namcos2.cpp` and
`namco_c45road.cpp` at MAME commit `df3bcbba30251a393d8bb33a356c6c2ee93c34e9`.

## FINAL LAP 2's ROM set

K's `finalap2.zip` holds MAME's set's ROMs under older names, each matching by size and CRC-32; MAME's sprite zoom table
`lh5762.6n` (marked a bad dump from another game) is not in it and is not read. Its clones are `finalap2j` and
`finalap2jb` (Japan). The tool reads (`final-lap-2-rom`, which holds their names and CRC-32s):

| What         | Even (high) bytes | Odd (low) bytes |
| ------------ | ----------------- | --------------- |
| master 68000 | `fls2_mp0b.11d`   | `fls2_mp1b.13d` |
| slave 68000  | `fls1_sp0b.11k`   | `fls1_sp1b.13k` |
| data         | `fls2dat0.13s`    | `fls2dat1.13p`  |

and the road's color PROM `fl1-3.5b`, MAME's default settings `finalap2.nv`, and the tile layers' character ROMs
`fls2chr0` to `fls2chr7` and their mask `fls2sha`, and the sprites' `fl2obj0` to `fl2obj7`, as K's zip names them
(MAME's `fls2_chr-0.11n` to `fls2_chr-7.9s`, `fls2_sha.7n` and `fls_obj-0.4c` to `fls_obj-7.6a`). The sound and the MCU
are not read by the conversion.

## FINAL LAP 2's hardware

Namco System 2: a master and a slave 68000, the data at 0x200000 of both, a 6809 for the sound and an MCU for the
inputs; neither program is encrypted. The screen shows 288 × 224 of 384 × 264 at 6.144 MHz: 60.606 frames a second
(`FRAMES_A_SECOND`, `namco-system-2/display`), its pixels 28 wide to 27 tall (`PIXEL_ASPECT`).

Its road is the C45 chip's (`namco-system-2/road`): a picture of 64 × 512 tiles of 16 × 16 pixels, 2 bits a pixel, in
its own memory, which the program writes, and for each screen line a row of it, a zoom and an offset; a line shows the
picture's 1024 pixels across `zoom` screen pixels, 44 tiles of them drawn. A tile word's tile is its bits 0 to 9, its
color its bits 10 to 15; a tile's row is four bytes, its left eight pixels' high bits, then their low bits, then its right
eight's (`roadTilePixels`). A pixel's palette entry is 0xF00 plus the color PROM's entry for its color × 4 plus its pen.

Its tile layers are the C123 chip's (`namco-system-2/tiles`): faces 0 to 3, each a map of 64 × 64 tiles from 0x400000 +
0x2000 × the face, a word a tile, rows of 64; a face's x and y scrolls at 0x420002 + 8 × the face and 4 on, its color
register at 0x420030 + 2 × the face. A tile is 8 × 8 pixels, a byte a pixel, its rows top down, 64 bytes; a tile word's
bits 11 to 13 choose the character ROM (0 to 7) and its bits 0 to 10, its bit 14 above them, the tile within it; its bit
15 is clear in the faces read. The mask is 8 bytes a tile at the tile word's bits 0 to 14, a bit a pixel, bit 7 the
leftmost: a pixel whose bit is 0 shows nothing (`layerTilePixels`). A face's pixel's palette entry is 0x1000 plus 0x100
× its color register plus its byte (`layerColors`). The palette, the C116 chip's, holds entry e's red at 0x440000 +
0x4000 × (e >> 11) + 2 × (e & 0x7FF), its green 0x1000 on and its blue 0x2000 on (`paletteAddress`).

## FINAL LAP 2's tables

Each table is found by the instructions that read it, checked word by word (`final-lap-2-road`):

- **Names.** The course select's strings, from the master's 0x2B88, `SELECT ` and the name, 14 bytes each (the text
  codes 0x2B80 to 0x2BA1 its 0x9F70 shows them by): 0 JAPAN, 1 MONACO, 2 ITALY and 3 USA.
- **Curve tables.** Course c's from the data address the slave's table at 0x31D4 holds (its 0x1632), a signed byte an
  interval of the position's 256 units (its 0x1690), 1024 a lap: the master's 0x740C counts a lap as 2^18 units. A
  positive value turns right: the slave's 0x16C6 adds the curve's twice summed value to a line's offset, the road drawn
  the more right ahead (MONACO's and ITALY's tables sum positive, their circuits run clockwise). The tool takes each
  negated, left positive, as the plan from a curve table reads it.
- **The line.** The master's 0x740C counts the laps from the position less 0x946: the line lies 0x946 units, 9.27
  intervals, into the table.
- **Laps.** The master's 0x55C2 ends the race on lap ($714A & 3) + 2, counted from 0; its 0x17F4 copies $7140 on from the
  settings, a byte a word: MAME's default settings' byte 5 is 1, so a race is 4 laps.
- **The lap's length.** The shown speed is $30 over 8 times 0x287/0x200, 0x1C9/0x140 and 0x1B/0x3E8 (the master's
  0x782E); the position gains $30 over 0x190 a tick on the level (its 0x6C3C and 0x6C84); the tick is a frame, the
  program's clock counting 0x3C a second (its 0x78F6). A speed shown as 1 km/h gains the position 0.4105 units a tick, so
  a unit is 1.117 cm, an interval 2.859 m and a lap 2,927 m (`intervalMetres`).
- **GO.** The master's 0x58A6 places grid slot k (the cabinet's number, $52 & 7) 0x708 − 200k units into the table,
  its car's x 0x7D0, or 0xF830 where k is odd (`readGrid`): the player's slot 0 stands 574 units, 6.41 m, behind the
  line, and each next 2.23 m behind by turns either side. Its 0x58EC sets the starter 0x1C2 units ahead of the car at
  1.4 times its x, who steps away from it from GO and is gone after 3 s (class 9, its 0x5DB0). The road's grid marks lie
  every 256 units by turns either side, the first on the left at the line, not where the cars stand.
- **The road's picture.** The slave's 0x138A writes the road's tiles from its 0xB0B6, 0x70 pairs, each two tiles' rows
  by turns, from their last row up, each word's middle nibbles exchanged (`readRoadTiles`). Its 0x1400 streams the
  picture as the car goes, a step of four tile rows each 0x40 units: the step's group of 32 takes a block from the
  course's table (the slave's table at 0x31C4), the block and the step a row of the data's 0x220000, the row eight pairs
  of 0x222000's, each a 4 × 4 block of 0x230000's (`readRoadStep`).
- **The road's palette.** The master's palette loads, its list at 0x386C (by 0x37D4), each 256 entries from a data
  address, a word a channel, its high byte the channel, red, green and blue in turn (its 0x374A); entries 0xF00 on,
  the road's, from the data's 0x265A00 (`readRoadPalette`).

## FINAL LAP 2's road across

The road across is its picture's first row in its colors, a band each run of one color over the 704 columns the chip
draws (`final-lap-2-cross-section`); P lies midway between its edge lines, the row's first two runs of its lightest
color; the picture's ground, its first column's color, is `SAND`, the rest `ASPHALT`; its edges are the drawn columns',
the nearer either side of P (9.15 m), where its colors end. Its two lanes, a and b, are half the road between its edge
lines' middles.

Its limits are its program's (the master's 0x6C1C, `limitsReader`): the player's car's x is held from its road's left
bound less 0x800 laterals to its right bound plus 0x600, the bounds (its 0x61B6) of the picture's row two steps ahead,
whose 16 blocks of four tiles are 0x400 laterals each: the left one −5,280 plus 0x400 for each empty block at the row's
left end, the right one 10,304 less 0x400 for each at its right end. Its 0x6382 calls 0x61B6 (0x638C) and 0x6B18
(0x63BC) with a0 its own car's record; its rivals' records take bounds too, but rivals only steer for their middle
(0x6038, 0xC74A) and none is held. Every course's right limit is 10.89 m right of P; its left one 11.87 m left of P
where the road is whole and, where it narrows, 3.3 m to 5.1 m outside its left edge line, moving a block (1.66 m) at a
time, each move 32 steps or more from the next. The original moves it at once at a step's start, the car keeping its
speed; the course's limits are the `outer-left` and `outer-right` Boundaries, each step's limit at its start and
straight between, each move spread over the 16 steps before it (`LIMIT_MOVE_STEPS`, K, 2026-11-07): moved over one step,
its line slants 42° to 67° and pushes a car running along it across the road (at about 40 m/s, to 47 m/s on JAPAN and 54
m/s on MONACO, against the right limit), where over 16 steps the car keeps its speed and is eased in. So a car on
JAPAN's or USA's whole road goes 2.72 m farther left and 1.74 m farther right than the picture, and on a narrow road
stops sooner on its left (JAPAN's and MONACO's narrowest, 5.24 m left of P):

| Course | −11.87 m          | −10.22 m      | −8.56 m           | −6.90 m           | −5.24 m           | Moves |
| ------ | ----------------- | ------------- | ----------------- | ----------------- | ----------------- | ----- |
| JAPAN  | 278.0 m (160)     | 319.6 m (205) | 2,545.6 m (1,839) | 2,060.4 m (1,440) | 724.7 m (452)     | 14    |
| MONACO | 123.9 m (160)     | 61.2 m (79)   | 745.9 m (937)     | 1,131.0 m (1,346) | 1,287.0 m (1,574) | 18    |
| ITALY  | 1,068.8 m (640)   | 115.8 m (79)  | 2,080.1 m (1,583) | 2,501.7 m (1,794) | —                 | 6     |
| USA    | 2,927.2 m (4,096) | —             | —                 | —                 | —                 | 0     |

(the left limit's values, each the lap's metres at it, its steps in brackets, as the steps lie on the lap as laid).

JAPAN's, MONACO's and ITALY's roads narrow along their laps: their pictures' left edge lines move in, a pixel (now and
then two or three) each step of four tile rows, while their right ones stay (column 644). Each edge lies where its
picture's rows put it, at their curve table positions on the lap as laid, straight between them as [a lateral changed
straight between points](original-road-data.md#a-lateral-changed-straight-between-points) is; its two lanes are the
halves of the road between its edge lines' middles wherever it is (K, 2026-11-04). A row's left edge line is where it
draws the line as the first row does (its lightest run and the two runs either side), its leftmost place
(`leftEdges`); every row draws its right one where the first does. The edge is written at each step of its picture
(0x40 units), its first row's point, the knots that lie straight between others within a micrometre dropped. Under
its surface its bands, one a material
(its widest band's colors), left of P go with the left edge line, the outermost's outer side staying at the picture's
edge, the others stay; the ground (`SAND`) reaches the limits: the outermost band left of P, the ground, keeps its
colors to the picture's edge and its material ends at the left limit, inside the picture or beyond it, and right of P,
where the picture is `ASPHALT` to its edge, the ground lies from the picture's edge to the right limit, material alone.
The narrowest roads, 8.74 m (lanes of 4.37 m, the road's middle 3.33 m right of P): JAPAN's from 574 m to 942 m and from
5,398 m to 5,569 m round its lap, MONACO's from 301 m to 698 m, from 1,204 m to 1,325 m and from 2,148 m to 2,326 m;
ITALY's narrowest is 10.40 m (lanes of 5.20 m, its middle 2.50 m right of P), from 2,757 m to 5,192 m. USA's road keeps
15.39 m.

Beyond its picture, either side out from its edges (9.15 m from P), the ground is one color, color alone, its material
the ground's as far as the limits reach (above): each course's back layer's last row's (`groundColor`, K, 2026-11-05), JAPAN's 4675, MONACO's 14765, ITALY's 3618 and USA's 20868
(RGB555). Its Strips are open outward, so the color reaches as far as the ground is drawn; the plan's clearance clips
material, not color. Where the ground is drawn it hides the sky's gradient below the horizon (the back layer's ground),
as K accepts; beyond the farthest ground drawn the sky still shows.

Its scale across is a racing road's ([Length and time](original-road-data.md#4-length-and-time); K, 2026-12-08): its
track where its road is widest, USA's on its picture's first row, is 4.5 lanes, 16.2 m (`TRACK_LANES`, `scaleAcross`).
That track is 623 road pixels, from its left shoulder's outer edge, where the ground ends (column 32), to its right edge
line's outer edge (column 655): the right edge line has no shoulder, a pixel of a lighter asphalt and a dark band (to
column 704) lying beyond it. Its kerbs, red bands on part of a lap either side, are its track's material, `ASPHALT`, as
its surface is.
The slave makes a road line's zoom its depth over 16 (its 0x1666 and 0x1672), the line 0x87C2C0 over the depth less
0x15A, and scales an object by 0x1AF26 over the line + 0x15A (its 0x303E and 0x305E), a car's 32-pixel tiles a quarter
of that apart (its 0x3078 and 0x2C90): a car's pixel is 1.591 road pixels at every depth, and its own car's 57 colored
columns are 90.7, 2.36 m at this scale. A road pixel is 2.600 cm, a lane 7.70 m, and up is 27/28 of across.

### Its road surface

Its road's surface is its picture's rows along its lap as Strips (`final-lap-2-surface`), color alone, over its bands
(K, 2026-11-05): its edge lines, lane dashes, kerbs' red and white with their slant, the grid's marks, the start line,
USA's letters and the patches of shade, as its road chip draws them (`pictureRows`, a row each unit, a tile row's 16
pixel rows at its 16 units).

- **Runs.** Each row's runs of one color, those left of P (cut there) counted from its left edge line and drawn by
  lane a's left line, the picture's first column staying where it is drawn, the rest where they lie; a run lasts while
  the rows draw it so, from the unit it begins to the unit it ends, cut at the line.
- **Where the width changes.** A step whose left edge line stands where neither neighbour's does lies where the road
  narrows or widens: its rows' part left of P is the nearest level step's a whole number of blocks away (32 steps, the
  slave's 0x1400's group, 2048 units, which its patterns repeat by), moved with the edge; its own rows there are not
  drawn.
- **Laid.** A run recurring at one spacing three times or more is laid over the stretch from its first time's curve
  table position to its last's end, its times at their phase counted from the line in the lap's mean units, its length
  and spacing kept ([Places and patterns](original-road-data.md#places-and-patterns)); any other run from its curve
  table position to the next. Runs of one side, spacing and count whose first times lie within a spacing of each other
  are one repeat. The part left of P is drawn first.
- **What it takes.** Every Section keeps within the format's limits with its patches, so no course leaves them out:
  JAPAN's three take 1,377, 229 and 528 Strips of 2,048 (22,121, 4,620 and 8,150 pieces of 131,072), MONACO's two 332
  and 1,395 (9,952 and 63,334), ITALY's two 276 and 652 (6,849 and 18,369), USA's two 300 and 394 (7,751 and 7,997).
- **Letters.** USA's road reads "namco" from 2,858.5 m to 2,865.7 m round its lap, 68 m before its line: 19 of its
  second Section's Strips. JAPAN's, MONACO's and ITALY's roads draw no letters.

## FINAL LAP 2's courses

`final-lap-2-course` raises its four courses, by the programs' course numbers: JAPAN, MONACO, ITALY and USA
(`final-lap-2-japan` to `final-lap-2-usa`), each laid by [a circuit laid out](original-road-data.md#a-circuit-laid-out)
from its line, which lies at its curve table position, 0x946 units into its table, on the lap as laid ([Places and
patterns](original-road-data.md#places-and-patterns)). Each runs four laps, its lanes half its road's width; its car
grid the rule of [GO](#final-lap-2s-tables) laid on to a run's competitors by [the grid](original-road-data.md#the-grid),
6.41 m to 43.9 m before the line, each slot behind the one before by the table's metres spread by 1.1185, 2.498 m, so
that a car's length parts those on one side, and its bike grid the general form from 1.19 m before the line; each is
its heights [read back from its screen](#its-heights); its sky is [its own](#its-skies).

USA's plan is its curve table's by the [plan from a curve table](original-road-data.md#plan-from-a-curve-table): an
oval of two right corners, which closes as it is (K, 2026-11-04); its turn scale closes it in one round. It is 2,927.2 m
round, of 21 pieces, its tightest arc 129.7 m, in 2 Sections.

ITALY OPEN (`final-lap-2-italy-open`), a trial of Stage OL (K, 2026-12-14), is ITALY's table by the rule of no model,
as USA's: each interval the clock's, its turn scale once round in a lap, so its heading closes and its place does not,
its lap ending 415.7 m from its line; its heights its piece's at factor 1, no mean taken off, so that each lap rises
2.80 m. It is 2,927.2 m round (ITALY's 0.508), of 67 pieces, its tightest arc 45.5 m, its steepest grade 9.2 %, in 2
Sections; its places are its table's, its skies' pictures, boards and colors ITALY's.

MONACO OPEN (`final-lap-2-monaco-open`), a second trial of Stage OL (K, 2026-12-15), is MONACO's table by the same rule,
its lap ending 1,007.9 m from its line and 3.75 m above it. It is 2,927.2 m round (MONACO's 0.874), of 100 pieces, its
tightest arc 19.9 m, its steepest grade 10.5 %, in 2 Sections; it does not cross itself within a lap. Its places are its
table's, its skies' pictures, boards and colors MONACO's.

JAPAN, MONACO and ITALY are each [a lap on its model](original-road-data.md#a-lap-on-its-model), its road width its
road's between its edge lines at its line (15.39 m) and its lanes' least radius by its lane there. FINAL LAP 2's JAPAN
may differ from the Suzuka Circuit and from POLE POSITION II's SUZUKA (K, 2026-11-04). The laps as solved
(`model-laps.json`), the turn scale 1 being where the table's turns' magnitudes sum to its model's:

| Course | Turn scale (a value's curvature at 1) | Start    | Terms (distances' mean; changes' sum) | From its model (root mean square, most) | Crossings; least apart  | Corners' lengths (median, least to most) | Straights' lengths (median, least to most) | Tightest arc | Pieces; Sections | Its starts' sums              | Solved in |
| ------ | ------------------------------------- | -------- | ------------------------------------- | --------------------------------------- | ----------------------- | ---------------------------------------- | ------------------------------------------ | ------------ | ---------------- | ----------------------------- | --------- |
| JAPAN  | 0.812 (0.0003651 rad/m)               | −241.3 m | 0.245; 0.760                          | 29.7 m, 67.8 m                          | 1 (its model's); 15.4 m | −0.6 % (−20.3 % to +42.8 %)              | −0.7 % (−4.8 % to +20.0 %)                 | 22.8 m       | 167; 3           | 1.005; not closed; not closed | 95 s      |
| MONACO | 0.781 (0.0006022 rad/m)               | −212.9 m | 0.783; 1.565                          | 53.1 m, 136.5 m                         | 0; 15.4 m               | −5.3 % (−19.2 % to +50.1 %)              | −0.7 % (−29.3 % to +35.6 %)                | 18.5 m       | 100; 3           | 2.933, 2.347, 2.933           | 176 s     |
| ITALY  | 0.655 (0.0002511 rad/m)               | −458.7 m | 0.105; 0.765                          | 19.5 m, 47.2 m                          | 0; 333.6 m              | +4.2 % (−37.3 % to +16.3 %)              | −0.8 % (−12.8 % to +20.8 %)                | 78.1 m       | 67; 2            | 0.870, 0.870, 0.870           | 94 s      |

Distances are of the lap's points from its model's as far along, the lap laid where their mean is least; a length's
change is its run's against its table's at the mean interval. Each lap is the least of the valleys its procedure's
three starts reach that meets the rule, its starts' sums in order of their departures; JAPAN's two other starts, whose
turn scales fell to the least the procedure solves, reach no lap that closes. JAPAN crosses itself where its model does
(at 2,644 m and 4,993 m, about 115° apart): the passage crossed
is not drawn from the other, the route drawing its own Sections in turn, and vehicles on the two passages do not touch,
for vehicles meet by their stations along the route ([Body contact](content-and-gameplay.md#body-contact)).

### Its models

Each model is a layout of K's course sources: the circuit over the years FINAL LAP 2 took it, at real size from its
start line (K's estimate), with its circuit's elevation ([A lap on its
model](original-road-data.md#a-lap-on-its-model)). Its file names every source; those copied or changed are:

- **JAPAN**, `suzuka_1985_1987`: Suzuka from the turns 1 and 2 of March 1985 to Degner's change of July 1987;
  5,928.26 m. Its start line is the 1983 layout's (POLE POSITION II's SUZUKA), moved across to this line. Its elevation,
  41 m, is read from the Geospatial Information Authority of Japan's elevation tiles on the later ground. Its
  centreline was read from the Geospatial Information Authority of Japan's tiles. 出典：国土地理院ウェブサイト（https://maps.gsi.go.jp/development/ichiran.html）。地理院タイルを加工して作成。 A photograph published by Car
  Watch (https://car.watch.impress.co.jp/img/car/docs/1254/928/html/072_o.jpg.html) was compared for the early chicane.
- **MONACO**, `monaco_1986_1996`: FINAL LAP 2's Monaco after the circuit of 1986 to 1996, its harbour chicane left out
  (one 530 m straight from the tunnel to Tabac); 3,349.02 m. Its start line lies 150 m before Sainte Dévote, by later
  published distances. Its table has no Loews hairpin: its lap runs straight across beneath the model's. From
  Marcel Overdijk and F1DB contributors, circuit artwork by Jules Roy (https://github.com/f1db/f1db/tree/main/src/assets/circuits;
  CC BY 4.0, https://creativecommons.org/licenses/by/4.0/), sampled, scaled and approximated by K with tangent lines and
  circular arcs; Tomislav Bacinger's circuits (https://github.com/bacinger/f1-circuits), whose MIT licence notice its file
  holds, aligned its common roads, and the Automobile Club de Monaco's media kit its quay.
- **ITALY**, `monza_1976_1993`: FINAL LAP 2's Monza after the circuit of 1976 to 1993, Ascari alone of its chicanes
  kept; 5,766.36 m. Its start line lies 560 m after the Parabolica's last arc, by later published distances. From
  Regione Lombardia – D.G. Territorio e Sistemi verdi - Struttura giuridico per il territorio, rigenerazione urbana e
  sviluppo dell’infrastruttura dati territoriali, Ortofoto 1975 (CC BY 4.0,
  https://creativecommons.org/licenses/by/4.0/), its historical pavement used for alignment, Rettifilo and Roggia
  bypassed by K with straight tangents; and from Marcel Overdijk and F1DB contributors, circuit artwork by Jules Roy (https://github.com/f1db/f1db/tree/main/src/assets/circuits;
  CC BY 4.0, https://creativecommons.org/licenses/by/4.0/), sampled, scaled and approximated by K with tangent lines and
  circular arcs. The Autodromo Nazionale Monza's history gave Curva Grande's
  two radii.

MONACO's and ITALY's elevations, 42 m and 12.8 m, are Formula1.com's for the circuits as raced in 2016, taken for
FINAL LAP 2's on the same ground ("Highs and lows - which F1 track has the most elevation changes?", 21 October 2016,
https://www.formula1.com/en/latest/article/highs-and-lows-which-f1-track-has-the-most-elevation-changes-.7I9JEcBw3R2AqXbnJ6hyvc).
A course's inexact geometry carries no copyright (K, 2026-11-04).

### Its heights

Each course's heights are its screen read back by the [grades' rule](original-road-data.md#profile-from-the-originals-screen),
a lap a piece (`final-lap-2-screen-frames`):

- **Its screen.** The slave's 0x1608 lays its road's lines from a depth of 0x6470 while the depth is above 0x1F4, each
  0x87C2C0 over its depth less 0x15A units ahead of the position, and lowers the depth each line by 0x4900 over 0x80
  plus half the slope (a signed byte, rounded down) of the course's slope table at that line's interval (`readSlopeTables`:
  the slave's table at 0x31E4, its 0x162C, an interval a byte as a curve table's). Its 0x21A8 copies line n to the road's
  line memory's word 310 − n, which the C45 shows on screen row 295 − n (`ROAD_LINE_OFFSET`, its 15): lines 72 to 295 are
  the screen's 224 rows. On a level road the depth falls evenly, so the lines are a pinhole's, 0x15A units behind the
  position; a slope makes them fall faster or slower, a line X units from the pinhole moving by an amount growing as
  (X − 0x15A) / X: as a level camera sees a road graded from the position. On the far rows its 0x21DA to 0x21F2, from
  the farthest line, writes 0x1900 − 0x40k (k lines from the farthest) as the row's picture depth while that is at most
  the line's distance: only the picture's depth changes there, the row's width and offset staying the line's, so its
  heights are read at the lines' distances (K, 2026-12-06). Run on the 68000 (0x1608 then 0x216A, every course, steps
  of 64 units, 16,384 frames), all 104,534 such rows match; the first such line's row is 96 to 148.
- **Level.** A course's level road is the screen its lap's mean slope would lay (K, 2026-11-05): JAPAN's 11.20, MONACO's
  9.18, ITALY's 4.92 and USA's 5.00; the original's rows are whole rows and its level road's are computed at each line's
  distance (Row steps).
- **Its camera.** It is read through a level camera at this game's focal length, its eye where its level road puts it
  (about 3.2 m) above the road at the position, at its pinhole, 3.86 m behind the position.
- **Its piece.** A lap, closed, read round its second of three alike, a frame each interval of the position; its cells
  the whole number of units nearest 10 m that divides the lap, 1,024 (11.43 m).
  The pieces are kept with the others (`screen-pieces.json`, by the course's name).
- **Laid.** The piece's grades lie at their curve table positions on the lap as laid ([Places and
  patterns](original-road-data.md#places-and-patterns)), times one factor a lap, its length by the clock over its
  length as laid, less their mean over the lap, so that the lap closes in height (K, 2026-11-06); from the line round
  the lap. A run laid longer than its table's at the mean interval rises or falls the more, one laid shorter the less,
  and the grade does not step where two runs meet.

The laps as solved (looks in rows of the original's 224, both ways; the level road's for comparison; the vertical
curves the piece's; the factor a lap's; heights from the line's, as laid; the solve's time on one
thread):

| Course | Look (level road's) | Vertical curves | Factor (a lap) | Steepest | Highest; lowest | Solved in |
| ------ | ------------------- | --------------- | -------------- | -------- | --------------- | --------- |
| JAPAN  | 2.246 (7.314)       | 14              | 0.494          | 4.1 %    | +12.2; −7.5 m   | 886 s     |
| MONACO | 1.039 (11.339)      | 3               | 0.874          | 9.6 %    | +62.8; −19.1 m  | 1,031 s   |
| ITALY  | 1.189 (10.125)      | 3               | 0.508          | 4.7 %    | +2.1; −54.3 m   | 783 s     |
| USA    | 1.306 (15.139)      | 2               | 1              | 9.8 %    | +57.6; −61.0 m  | 804 s     |

JAPAN's two passages where it crosses itself (2,580.2 m and 4,928.3 m) lie at 5.2 m and 5.8 m.

### Its skies

Each course's skies are laid by [Sky baking](original-road-data.md#sky-baking) from two of the race's faces, both
behind the road (`final-lap-2-backgrounds`): face 0 its back layer and face 1 its front. A course has a sky for each of
its front's sections whose picture differs (`final-lap-2-front-sections`). Their colors are face 0's color register 1
and face 1's 2 (the master's 0x2E80 and 0x2E90 write them to 0x420030 and 0x420032): palette entries 0x1100 and
0x1200, both of which the race's palette set (the master's 0x374A with set course + 4, its lists at 0x37D4) fills from
the course's 256 colors at data 0x246000 (JAPAN), 0x247800 (MONACO), 0x247200 (ITALY) and 0x246600 (USA): three words
each, red, green and blue, each word's high byte the color's eight bits.

- **The back layer.** Face 0 as the master's 0x2E1E lays it: rows 60 to 63 and 0 to 13 the picture, 64 tiles a row
  from the course's first tile (its table at 0x2F3C); rows 14 to 27 one tile each, the codes that follow, a ground's
  gradient; rows 28 to 43 the last of them; rows 44 to 59 the blank tile 0x7F. The picture's 144 rows lie above the
  horizon and the ground's below it: the picture's last row is the last above the horizon, the gradient beginning on the
  next, where every course's front scenery also ends. Rows 60 to 63 and 0 to 27, 256 rows (`BACK_ROWS`), are laid three
  times (`BACK_REPEATS`), a band of 1536 pixels, one copy a turn at 0.979 its size, its middle its column 0 (the clouds
  repeat every 512 pixels and nothing faces by them), its bottom row 111 rows below the horizon. Every sky of a course
  has the same back layer.
- **The front layer.** Face 1's band, its rows 8 to 15 (`FRONT_ROWS`): the slave's 0x2030 writes a column's 8 tile
  words, from data 0x212000 + 16 × its id, a word a row. The faces' y scrolls follow the road's horizon row (the slave's
  0x21A2 keeps its address in $40901C; the master's 0x65A6 sets face 1's y to 0xF0 less that row and face 0's one more,
  MONACO's face 1 sixteen more than the others'), so with the two faces' display offsets the same the band's top lies 97
  rows below the picture's top (MONACO's 81). The scenery then ends on the first row below the horizon on every course:
  JAPAN's, ITALY's and USA's on the band's row 47, MONACO's city on its row 63, its band raised 16 for it; this is why
  the offsets are taken to be the same. The front's bottom row lies 16 rows below the horizon (MONACO's 0).
- **The front's columns.** A column's id is the word at block + offset + 2 × index: the block the slave's 0xB016 long
  for the course (data 0x20E000, 0x20F000, 0x210000, 0x211000), the offset its section's word among the block's first
  16, in bytes from the block. The slave draws the column at the right edge from the index (0x2030) and the one at the
  left from the index less 41 (0x2096), so the screen's middle shows the index less 20. An index past its section's list
  reads on into the words beside it, as the slave does; one outside the block's lists (before the end of its 16 offsets,
  or on or after its last list's 0xFFFF) is a transparent column.
- **The front's motion.** The master's 0x6560 adds, each frame, the curve table's value under the car times the
  position's gain that frame to a sum, and scrolls face 1 by three quarters of the sum over 512, pixels; the slave's
  0x1FBC draws a column each 8 pixels the scroll moves. An interval of the curve table (256 positions), its value v,
  moves the index 3v/64 columns, growing as the road turns right. The master's 0x652E sets the index to 38 where the
  lap's section 0 begins again, at the line.
- **A turn of columns.** The lap as laid turns, an interval of value v and length l, v × the course's scale × l
  radians. The front's columns a turn are the lap's index advance over its turn, a whole turn's, rounded: JAPAN's lap,
  a figure eight, turns none, and its columns a turn are its values' advance over their turns each taken whole, as its
  lap is raised. JAPAN 144, MONACO 185, ITALY 239 and USA 334. A sky's front is a turn of columns, columns × 8 pixels
  wide, laid at its own scale as every band.
- **A section's picture.** The master's 0x64E0 reads, from the long at 0x157D2 + 4c to its 0, the positions over 4 at
  which each of the course's sections begins, section 0 at the line. A section's front is a turn of columns centred on
  the middle of the index range its list shows on the lap as laid, the range of every section drawing the same list;
  sections with the same columns share a sky. Its middle is the column the screen's middle shows at the line's heading,
  the line's index less 20.
- **A section wider than a turn** (K, 2026-12-05). A section whose screen shows more columns than a turn (from its
  least index less 41 to its most), two of its lists' columns a turn apart differing, has two skies: the turn of its
  columns on the side its section begins, and the turn on the other, which comes in at once (the screen's columns the
  same in both) where the screen's middle column is the middle of the columns both hold. A section whose index passes
  that place more than once keeps its one sky. JAPAN's section 9 alone: its index falls from 99.5 to −35.0, its screen
  showing columns −76 to 100, 177; its skies columns −43 to 100 and −76 to 67, the second from 4,029.4 m
  (`final-lap-2-japan-sky-9-end`). USA's section 1 shows 377 columns, but its list repeats its columns a turn apart, so
  its one sky shows them.
- **The changes.** A section's sky comes in where the section begins, at its position on the lap as laid, over the
  stretch along which the heading turns as far as the screen's 36 columns of the front, or until the next section
  begins ([Skies that come in as the road turns](original-road-data.md#skies-that-come-in-as-the-road-turns)); the change back to section 0's sky at the line is one too. Changes that overlap are joined
  (`joinedChanges`, [Sky baking](original-road-data.md#sky-baking)).
- **The ramp.** Above the picture, its top row's color every row; below the back layer, the [farthest ground's
  color](original-road-data.md#the-color-below-a-skys-horizon).
- **Facing.** A sky's back layer's pixel 0 lies at the line's heading and its pixels run rightward as the road turns
  right; each course's sky yaw origin shows it at the camera's centre at the course's start, the line.

| Course | Columns a turn | Front's scale | Sections | Skies | Index range on the lap |
| ------ | -------------- | ------------- | -------- | ----- | ---------------------- |
| JAPAN  | 144            | 1.306         | 13       | 14    | −38 to 120             |
| MONACO | 185            | 1.016         | 9        | 9     | 21 to 223              |
| ITALY  | 239            | 0.787         | 5        | 5     | 38 to 277              |
| USA    | 334            | 0.563         | 2        | 1     | 38 to 372              |

## FINAL LAP 2's objects

Each course's objects are its scenery as the master places it and the slave draws it (`final-lap-2-scenery`), its
kinds' pictures as boards (`final-lap-2-boards`, `finalap2-<kind>`):

- **Places.** The master's 0xD778 reads course c's list from its table at 0x11900: four words an entry, its place, its
  lateral, its class and its kind, a place with its bit 15 set ending the list. A place's bits 2 to 13 are its step, 0x40
  units (its 0xD7F2), from its table's start: an object stands at its step's curve table position ([Places and
  patterns](original-road-data.md#places-and-patterns)). Class 3 is scenery, which the slave's 0x27D0 draws; JAPAN's one
  entry of class 5 (step 1,664, lateral 2,500, kind 0) is the underpass the slave's 0x299A draws (below, K,
  2026-11-06).
- **Laterals.** A lateral is 1.6204 mm beside P (`lateralMetres`): the slave's 0x3038 and 0x304E place an object's
  lateral over 16 times 0x158A6 / (line + 0x15A) over 256 times 0x452 / 0x2C0 screen pixels beside the road's centre,
  where a road pixel is 0x87C2C0 / 16 / 1024 / (line + 0x15A) of them, so 0.0623 road pixels at every line. A car's x is
  an object's lateral (the master's 0xD7FC sets an object's x from its lateral, and its 0x5CD0 takes every object's x
  less the car's): the grid's cars stand ±0x7D0 laterals, 3.24 m, beside P.
- **Pictures.** A kind's picture is its near layout as the slave's 0x27D0 lays it: its entry in the table at 0x423C,
  its color the entry's first word's low four bits, its near layout at the entry's sixth byte; a layout's words its base
  point's x and y (pixels from its left and up from its bottom), its columns and rows, a word, then its sprites' words a
  row each from its top, 0 none, a word's bits 0 to 11 the sprite and its bit 12 mirroring it. A sprite is 32 × 32
  pixels of 8 bits (`namco-system-2/sprites`): its bit for pixel (x, y) and plane k, the first plane the most
  significant, is sprite × 8192 + 256y + 32⌊x/4⌋ + (x mod 4) + 4k of the sprites' memory, each sprite ROM a byte of its
  32-bit words, the first four its first half and the last four its second; pen 0xFF shows nothing. A pen's palette
  entry is the color × 256 + the pen, filled by the list at 0x386C that every palette set loads, as the road's are.
- **Colors.** Each picture keeps its 15 most used RGB555 colors and every other pixel takes the nearest kept one in
  linear light, with no mixing and no dithering, as a sky's tiles do (`keptColors`, K, 2026-11-05). Of the 91 kinds
  placed, 48 draw 15 colors or fewer; the other 43 draw 16 to 47, and at most 16.6 % of a picture's pixels (kind 67's)
  take another color.
- **Size.** The slave scales an object as it scales a car (its 0x303E and 0x305E): a sprite's pixel is its own car's,
  `scaleAcross`'s object pixel, 4.13 cm, across and 27/28 of it up. Each picture is put on the texel grid by chosen
  lines and the sprites' rules, with no shadow, its base point the layout's, standing on the ground ([Pictures from the
  extract](original-road-data.md#pictures-from-the-extract)).
- **Bodies.** The master's 0xD4C6 tests the player's car against a class 3 object of a kind below 0x78 as it passes
  (its 0xD4DE): half as wide as its near layout's columns × 256 laterals (its table at 0x12938), beside the car's own
  0x280. Such an object's body is as wide as that, at most its picture's colored
  columns. Kinds 120 on have none: 120 (a sign over the road's side) and 127 (a tree) beside the road, and 121 to 126
  across it, at lateral 0 or (ITALY's 123 and 124) 2,500 laterals right, which the program never hits (K, 2026-11-05).
- **What shows nothing.** Kinds 118 and 119 lay no sprite, yet the master tests them: with no colored columns they have
  no body, and they are not placed. MONACO has 11, ITALY 9 and USA 14 of them, 5.3 m to 15.4 m beside P.

- **The underpass** (K, 2026-11-06). The slave's object pass (0x2FBA on) calls each object's routine by its class from
  the words at 0x31A2, class 5 0x299A, with d2 its x and d3 its road line's row on the screen (larger higher), d5 its
  sprites' size (a quarter of its zoom, 32 where a sprite is 1:1), d6 that size turned into its words' size bits and d7
  its zoom. 0x299A lays 6 rows of 16 sprites (`underpassLayout`), each an entry {its top, its word (four times a
  layout's, bit 14 mirroring it), its left, its attributes}: its left d2 − 8s and its beam's row d3 + 4s − s/4, so its
  base point is its middle across and s/4 above its bottom edge, as a class 3 layout's. From its top: two rows of 12 in
  the middle, the sign (0xE20 on and 0xE50 on, color 0xA); beside the lower, 0xB2C twice at either end; the beam (0xE80,
  0xE84, 0xE88 twelve times, 0x4E84, 0x4E80); three rows of the walls, two sprites at either end (0xE8C on from the
  left, 0x4E8C on from the right); all but the sign in color 0xC. It stands at its step's curve table position, its
  lateral 4.05 m right of P (2,500 laterals): on JAPAN at 2,492.8 m, before the crossing where it is laid
  ([its place](#final-lap-2s-objects), below). The master's 0xD26E (the class 5 handler in its table at 0xD0DE) compares the car's position and the
  object's each over 4 (`lsr.l #2`, `underpassReach`): within 0x64 of each other, 0x190 units (JAPAN's 2,484.6 to
  2,501.1 m), it pushes the car aside (0x460812 = 0x80, its $16 ±1) where its x lies 0x15E0 laterals or more from the
  object's (`underpassOpening`), so its walls are two parts, from that, 9.07 m, out to its colored columns, 1.50 m
  each; within 0x258, 0x960 units (2,443.3 to 2,544.5 m), it writes 0x80 to 0x460814, as the walls' hit writes
  0x460812 (the sound's), clearing it beyond.

  **Its bank.** 0x299A also writes 4 to 0x10532A, the attributes' low word every object after it takes (their
  priority; 0x2FBE sets 2 again each frame before the objects), and 1, its row, x, size and zoom to the shared 0x409070
  to 0x409078, which the slave's own 0x1C3C copies each frame to 0x100060, clearing the mark; the master reads none of
  them. Where the mark was set its 0x1CEE lays face 2 (its tiles at 0x404000, 64 by 64, a row 0x80 bytes) under the
  sprites (`underpassBank`). It sets face 2's priority 2 (0x420024; the master's 0x2E98 sets 1 at a race's start, and
  its 0x2EA0 face 2's colors, register 0), and face 2's y, the row less ⌊size/4⌋, one more where that is negative (at
  least 0xFED1), plus 0x13E, to both 0x40902A and 0x40903A, and its x, 0x1C less the sprites' x plus 8 × (size − 1)
  (8 × size to size 4), to both 0x409028 and 0x409038; from size 19, where the window stops at 36 columns, the x is laid
  so that the stopped window's ends lie off the screen (0x90, 0xFFD3, 0x14D, 0x2D). The two sets are face 0 to 3's x
  and y twice: the slave's raster interrupt (0x18F6) copies 0x409020 on to the C123's scroll registers at the line its
  0x1230 sets (0x5F), its vertical blank (0x194C to 0x1A6C) 0x409030 on, so 0x40903A is face 2's y above row 64 and
  0x40902A below. Where the underpass is far (its row word negative) its 0x1DE4 grows, from row 32 up (from 0x405080
  and 0x404FFC, as its 0x1C76 sets them), the band, all 64 columns, 6 × size pixels high, a row at most a frame, its top
  row the edge tile 0x440 + (6 × size & 7), the rest 0x0448, until it would pass 0xB0 (from size 30); and the window
  (0x0C00, clear), two columns a frame from column 0, as many pairs as the size (one fewer past 4, at most 0x13), as
  high as 3 × size + 3 × ⌊size/4⌋ cut to 8, until that would pass 0xB0. Where it is near, its 0x1F40 sets 0x40902A to
  0xD0 and fills the window back with 0x0448 as the size falls. Where the mark is clear its 0x1C56 sets both y to 0xD0,
  and after 10 frames clears face 2 a row a frame from the top (0x007F). JAPAN's 0x0448 is all pen 13 (0x01E0), 0x440 +
  k its bottom k rows, 0x0C00 and 0x007F clear. By MAME's driver's display (commit ed2b7bf7: a sprite's left its x word
  − 0x50 + 7 and its top 0x1FF − its y word − 0x50 + 2; face 2 moved 45 columns and 24 rows; the raster's line its
  register 5 − 32), where the underpass is far, face 2's row 32's bottom lies on the sprites' bottom row, and at sizes
  5 to 18 its window lies 8 pixels inside their left and right edges (none at 1 to 4): the conversion checks both, the
  sprites 1:1, and stops where either fails. So the original's short tunnel is its sprites over a green band as high
  as they are, across the screen, its window cut where the walls and beam are; it neither darkens nor changes a color.

  **Its picture.** The bank is one of its pieces: 0x1CEE lays it only in a frame the sprites are drawn, from their row,
  x and size ([Things of several pieces](original-road-data.md#things-of-several-pieces)). So the sprites over the bank
  are one picture, `finalap2-joined-1cee` (its first drawn piece the bank, by 0x1CEE), at 1:1: the bank as 0x1CEE leaves
  face 2 where the size grows by one a frame from 1 to 32, its band 174 pixels up from the sprites' bottom row, its
  edge 0x0446 on top, and its window 128 pixels high, `2 × (32 − 1)` columns (496 pixels) wide from 8 pixels inside the
  sprites' left edge, the routine's 0x13 left out, as its x puts the stopped window's ends off the screen; the sprites
  over it, as their priority puts them. That is the bank at its fullest; the original adds a row a frame, so a car
  closing faster sees a lower band (at 2 a frame, about 128 pixels, none above the beam). It draws 10 colors, the
  sprites': the sign white, its letters black and its mark red (color 0xA), the beam and walls bluish grays and the
  0xB2C beside the sign green (color 0xC), the bank's green one of them; 21.1 m wide.

  **Its band.** Beyond the sprites' edges the band, all of face 2's columns, reaches the screen's edges: a band fixed on
  the screen ([Strips](original-road-data.md#strips); K, 2026-11-06), boards extending sideways (`extend`) with no body,
  `finalap2-1cee` right and `finalap2-1cee-mirrored` left, each 16 of its tile's columns (128 pixels, 5.29 m), laid on
  one texel grid with the picture and cut from it at the sprites' edges, so that their rows agree and each meets its
  edge: each stands where the picture does (its station and lateral, its base point the picture's, outside the band),
  its bottom row the picture's.

  **Its place.** The picture and its band's two boards are laid once, where the lap as laid passes under itself (K,
  2026-12-04): of the two passages where it crosses itself (`crossings`, 2,580.2 m and 4,928.3 m), the lower before
  the vertical curves (5.23 m against 5.76 m), 2,580.2 m, 87.4 m after its table's place. Its walls' stretch moves with
  it, the metres its 0x190 units span either side of its table's place (2,571.9 m to 2,588.4 m). Each wall is an
  invisible solid wall (`walls` of `layCourse`) along its part's inner face, the opening's edge, over that stretch (K,
  2026-12-05): the original hits the car's centre where it lies 0x15E0 laterals from the object, this course the car's
  side at the picture's face, so no car runs into the picture. Before and after the stretch it is led in, over the
  part's width (1.50 m, from 2,570.5 m and to 2,589.9 m), from the part's outer edge, its ends there free and as thick
  as the part, so that a car on the shoulder is turned in along the lead-in. The course's limits there are −6.90 m and
  10.89 m from P and the opening −5.02 m to 13.13 m: the left face lies 1.87 m within the left limit, so the way
  between the walls is the left face to the right limit, 15.91 m (it was the left part's middle, −5.77 m, to it, 16.66
  m); the right limit lies within the opening, so no car reaches the right wall; between the left limit and the left
  part's outer edge (−6.52 m) lie 0.38 m, which the lead-in's end closes, so none passes outside the walls.

  **Replacements that cannot be avoided.** The original's face 2 has two y split at row 64 by its raster, so its bank
  changes by the screen's row, where a board does not; where the sprites' bottom passes the screen's bottom, its bank
  stops there (0xFED1), where the board goes on with them; its bank grows with the size a row a frame and stops, where
  this one has its fullest shape alone, as a thing an original draws smaller changing its shape cannot be kept (Stage
  TA); its face 2 wraps at 512 pixels, so with the window at its most (36 columns) only 28 columns of band lie beyond
  it, and where the sprites' inner edge comes within 64 pixels of the screen's other edge the wrapped window shows there
  (rows 17 to 32), where the boards always reach the screen's edges. The bank's clearing after (0x1C56) needs nothing,
  the boards leaving with the picture; the tunnel's sound (its 0x960 units) is made for no original yet.

JAPAN places 61 objects and its underpass, MONACO 237, ITALY 117 and USA 63; 447 of them have bodies.

## FINAL LAP 2's read account

The conversion's report holds its [read account](original-road-data.md#the-read-account) (`final-lap-2-account`), a
row a table summed over the four courses, each read where the master (M) or the slave (S) reads it:

- **Objects (class 3)** (M 0xD778): each course's entries of class 3 from its table at 0x11900 to the place with its
  bit 15 set ([its objects](#final-lap-2s-objects)), each placed as its kind's board; a kind whose picture shows
  nothing (118, 119) is `empty`.
- **The underpass (class 5)** (M 0xD778): the same lists' entries of class 5, each placed as the underpass.
- **Face 0's first tiles** (M 0x2EE0): the table at 0x2F3C, a word a course, each placed as its back layer ([its
  skies](#its-skies)).
- **The front's lists** (S 0x2030): each course's block's words from the end of its 16 offsets to its last list's
  0xFFFF, each placed where a section's sky takes it, its second sky's among them ([its skies](#its-skies)), or where
  its column's tiles repeat, a turn on or back, a column a sky takes (USA's 40 at either end of its one list);
  `off-course`, a column no section's screen shows on the lap, from its index's least less the left edge's 41 columns
  to its most (MONACO's 52 and ITALY's 12, past their lists' last sections' reach) (`frontWords`).
- **The front's sections** (M 0x64E0): each course's words from the long at 0x157D2 + 4c to its 0, each the position
  over 4 where the front's next section begins, each placed as a change of its course's sky.
- **The palette list, every set's** (M 0x374A): the list at 0x386C, a load each; placed, the loads of the road's
  entries 0xF00 on and of the sprite colors the placed objects' pictures take; `moving`, the rest (sprite colors 5 to
  9), which no kind's entry in the slave's table at 0x423C names: the cars', whose sprites the slave's 0x2C6C and
  0x2416 color by the car's record ($14).
- **The palette lists, the race's** (M 0x374A): each course's list of set course + 4 from 0x37D4, a load each; placed,
  the loads of face 0's and face 1's colors (the sky's) and, on the underpass's course, face 2's (its bank); `hud`, the
  loads of a color the master sets a text face (4 or 5, their registers 0x420038 and 0x42003A) to anywhere (0, 1, 3, 4
  and 7); `empty`, those of a color no face's register is set to (5, 6 and 8 to 15).
- **The road's pictures** (S 0x1400): each course's 128 bytes of the table at 0x31C4, a group of 32 steps each, each
  placed in its road's surface ([its road surface](#its-road-surface)).

FINAL LAP 2 has no passages but its underpass.

## FINAL LAP 2's constants

`final-lap-2-constants` holds:

| Constant       | Value                                             | Why                                                                                                                                                              |
| -------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `COURSE_IDS`   | `final-lap-2-japan`, …                            | the courses by the programs' numbers                                                                                                                             |
| `USA`          | 3                                                 | USA, an oval raised from its own table (K, 2026-11-04)                                                                                                           |
| `OPEN_COURSES` | 2, `final-lap-2-italy-open`                       | ITALY raised again with no model, a ring that need not close: Stage OL's trial (K, 2026-12-14)                                                                   |
| `MODELS`       | 0, 1, 2                                           | JAPAN's, MONACO's and ITALY's models (K, 2026-11-04)                                                                                                             |
| `BACK_ROWS`    | face 0's rows 60 to 63 and 0 to 13, then 14 to 27 | the back layer: its picture's 18 rows above the horizon and its ground's 14, one tile each, below it, as the master's 0x2E1E lays them (K, 2026-11-04)           |
| `BACK_REPEATS` | 3                                                 | the back's 512-pixel picture three times a turn, 1536 pixels: the whole number nearest the original's own turn of it (3.48 on USA), least scaled (K, 2026-11-04) |
| `FRONT_ROWS`   | face 1's rows 8 to 15                             | the front band, the rows the slave's 0x2030 writes a column of                                                                                                   |

How wide its own car is at this scale is in its [research notes](research/final-lap-2.md#scale-across).

## FINAL LAP 2's dump

`final-lap-2-read` writes the names, curve tables, line, laps, GO and interval to
`reference-media/final-lap-2/rom-data/final-lap-2.json`, with the ROMs read.

## FINAL LAP 2's conversion

The conversion's version is `FINAL_LAP_2_CONVERSION_VERSION`'s.
