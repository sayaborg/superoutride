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
space. Its programs are plain. Its graphics ROMs' address lines and data bits are wired in another order, with no key:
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
