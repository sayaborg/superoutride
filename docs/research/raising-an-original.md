# Raising an original from its ROMs

How [the originals](../original-road-data.md#the-originals) were raised, as steps and checks: the record of a finished
work, for no original is waiting. Each original's tables and rules are in its own road data document. Research (reading the program, emulating it,
deciding) is done on K's machine with the research tools ([Development](../development.md#research-tools)) and K's local
kit (its harnesses and decrypting code); the road data tool reads the ROMs' tables and instructions and writes the
courses.

Besides what its conversion writes, a raised original holds these in the repository (K, 2026-10-23):

- its directory of modules, `tools/road-data/<original>/` ([the map](../original-road-data.md#the-tools-layers)): its ROM set's source
  (`<original>-rom`, its `RomSource`), its readers and conversion, and its research commands, if any
  (`<original>-commands`);
- its conversion command, `<original>-course`, with its `--check` ([Road data commands](../development.md#road-data-commands)),
  which its entry in the register makes;
- its chapter, `<original>-road-data.md`, naming its ROM set, whose ROMs' CRC-32s and conversion's version its
  modules hold;
- its research note, `research/<original>.md`;
- its entry in the register of the originals (`originals-register`), which its conversion command and `originals`, the
  command raising every original ([Raising the originals again](../original-road-data.md#raising-the-originals-again)), read.

## 0. Rules

- First check the boundary (K, 2026-11-03): the tool raises an original whose road surface its road layer draws a
  line at a time, as those raised do. An original whose road surface is drawn by sprites (SUPER MONACO GP, RACING
  HERO, POWER DRIFT, RAD MOBILE) is left to a later model ([NEXT](../NEXT.md#originals-with-a-sprite-road-surface)): its
  road's boards laid on the road as Strips are far more than a Section holds.
  The rules of the originals (what never enters the repository, decryption, other projects' code, the picture rule) are in
  [Rules of the originals](../original-road-data.md#rules-of-the-originals); every step below keeps them.
- How a stage starts (as Stage NM started): originals raised in one stage are studied before any is raised, so that the
  rules they share are decided once. Their hardware and sets are read from MAME's driver descriptions and checked
  against the ROMs when the stage starts; their zips are checked as below (1). Their heights are raised by today's rule;
  their scales and replacements go to K with
  alternatives and a default. A fork in the original makes a course a road, as OUTRUN's do. Their courses' order by name
  and their programs' tick are read from the programs; K has no MAME ([Running an original's
  code](../original-road-data.md#rules-of-the-originals)), so what a static reading or a research command cannot settle stays an estimate, not
  confirmed, written with the run that would confirm it; and each chapter names the MAME commit its driver was read
  from. Where a road crosses itself at one height, how the crossing is drawn and how bodies meet it are checked, and
  what shows is reported.

## 1. The ROM set

- Take MAME's parent set of the original, the version K names. Check every ROM in the zip against MAME's current list
  for that set (`ROM_START` in its driver): name and CRC-32 (`research-set`), and size (`research-zip`). Record the set,
  its MAME description and any ROM whose name or content differs (an older MAME's zip may name ROMs differently; a key
  file may differ).
- Note the clones: regions, revisions, cabinets, bootlegs. Some hold other content (another course order, other
  courses); some are decrypted bootlegs a tool may read.
- Find the encryption: none; FD1094 (instruction fetches only, so every table is plain in the ROM's bytes); FD1089
  (instructions and data: read the tables and the instructions' operands from a decrypted bootleg set, else they
  cannot be read by the tool).
- The road data tool reads the set by the ROM rule of the [rules of the originals](../original-road-data.md#rules-of-the-originals); record any
  ROM whose name differs from MAME's current list.

## 2. The hardware and the programs

- Identify the hardware (Hang-On / Space Harrier, Out Run, X, Y, …), its CPUs, which CPU holds which tables, and
  how the shared RAM maps between them.
- Assemble each CPU's program from its ROMs (even and odd bytes interleaved, `research-image`); note mirrors.

## 3. Finding the tables

- Start from what the program shows: strings (stage names, debug labels), the stage setup routine, the per-tick road
  advance, the routines that read a pointer and step through records.
- For each table record its address, entry format, terminator and who reads it (routine and RAM variable). Expect: stage
  or section descriptors; the plan (curves with radii, or heading tables, or path vectors); widths; heights or slopes;
  scenery points and object types; colors (road, ground, sky ramp); background layers and palettes; start, checkpoint
  and goal objects; the time and extension tables.
- Confirm by running the program (research emulation, on K's machine): dump RAM and compose frames from the tilemaps,
  sprites and road layer; check that a table's entries appear where the reading says, at the frames and positions
  recorded as evidence.

## 4. Length and time

- Find the tick, the road position and the scales by [Length and time](../original-road-data.md#length-and-time)'s rule.

## 5. Plan, profile, cross-section

- The plan becomes straights and arcs by the [plan from a heading table](../original-road-data.md#plan-from-a-heading-table), by the [plan from
  a curve table](../original-road-data.md#plan-from-a-curve-table), or by the [plan from a table's arcs](../original-road-data.md#plan-from-a-tables-arcs) where it
  holds them; each original's document records how far its plan lies off its path.
- Lanes lie on the material and keep their number across a Section's Links; SUPER HANG-ON, ENDURO RACER and POLE POSITION II lay two lanes, a and b, either side of the original's centre line, and an original's painted lanes are
  Strips over them.
- Heights by the [grades' rule](../original-road-data.md#profile-from-the-originals-screen): a 3D road in the ROMs times its factor, or its
  screen read back piece by piece ([Profile](../original-road-data.md#profile)); record the original's height or slope format.
- Cross-section: lanes, lines, edge bands from the road ROM's nearest line or the surface sprites; colors and the
  stripes' period and phase (check the phase in the original, the bike or car held still while the position is set).
- Materials and limits from the original's band or zone tables where it has them; where a car cannot go, the course
  limit alone decides.

## 6. Objects

- Pictures follow the picture rule of the [rules of the originals](../original-road-data.md#rules-of-the-originals) and the [picture
  contract](../image-assets.md#picture-contract).
- Place each object at its station and lateral as the original's routine places it (on a curve table's course, at its
  curve table position, [Places and patterns](../original-road-data.md#places-and-patterns)), with its picture's bottom edge at
  the height the original draws it, its mirroring and palette; spawn and approach rules decide where it stands (simulate
  them tick by tick at the speed the original's layout assumes).
- Bodies follow the original's hit routines: an object it tests gets a body as wide as its extents, at most its
  picture's colored columns (`coloredColumns`); the rest pass through.
- Pictures by chosen lines at their size class; check the course's texel and image bounds.

## 7. Skies

- Bake the background into one sky by [Sky baking](../original-road-data.md#sky-baking);
  background changes (stages, tunnels, weather) become sky changes at the original's positions, which the renderer
  reaches with the point its camera follows ([Architecture](../architecture.md#ground-and-background)).

## 8. The original's camera

- Measure the eye on a level road: the horizon row y_h and the road's lateral scale s (pixels a unit) at a row y give
  the eye H = (y − y_h) / s in lateral units, the same at every row for a pinhole projection. Report it raw and with
  rows 15/14 of a column, in metres at the adopted scale, against the player's vehicle, and the camera's distance and
  field of view where the original's depth allows (its along-road depth is often not a perspective). Measure and record
  its focal length too, in screen heights, so its lens ratio, which the [grades' rule](../original-road-data.md#profile-from-the-originals-screen)
  scales by. Each research note's Camera (eye height) section keeps its original's figures.

## 9. Sections, gates, limits of admission

- Cut Sections where the original changes stage or sector, and again where its road comes near itself (within its lanes'
  least radius) or its boards pass the format's sprite element bound; check every bound in [Numeric and resource
  domains](../content-and-gameplay.md#numeric-and-resource-domains).
- Gates: the grids by [The grid](../original-road-data.md#the-grid); checkpoints, the finish or goal, as the original places them.
- Write the document by the course format's types, every original's by one part (`course-writing`).

## 10. The read account

- Follow each display routine (the sprite list's, the backgrounds' and their scroll's, the palettes' loading, the road
  colors' writing) from its address and give every table it reads a row of the [read account](../original-road-data.md#the-read-account), a
  table the conversion does not read with all its records `unread`. Name the tables and where they are read, and the
  kinds the original has none of, in its chapter.

## 11. Identity and checks

- A course's identity is [Content and gameplay](../content-and-gameplay.md#compiled-identity-and-project-publication)'s;
  the checks before handing over are [AGENTS](../../AGENTS.md)'s and the [rules of the originals](../original-road-data.md#rules-of-the-originals)'
  (every original's `--check`).
