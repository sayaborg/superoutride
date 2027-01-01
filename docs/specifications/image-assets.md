# Image assets and compilation

This document owns saved image formats and compilation. [Architecture](architecture.md) owns projection,
logical sprite extent and anchors; [Courses](courses.md) owns course fields/references.

## Completed sprite images

Indexed sprites and BG tiles pack two 4-bit indices per byte, high nibble first. Index zero is
transparent (BG patterns cannot use it; see below); indices 1 through 15 are opaque. Resolved palettes have exactly 16 RGB555 entries, with slot zero
unused. RGB555 zero in an opaque slot is black. Source JSON stores row-major index arrays, except the vehicle
pictures' hexadecimal rows ([Vehicle sprite sets](#vehicle-sprite-sets)).
Tile palettes begin at `paletteId << 4`; the format has no separate palette-count limit. Course images use this
format; vehicle pictures use the [vehicle sprite sets](#vehicle-sprite-sets)'s.

```text
{
  format: "superoutride.course-image", version, name,
  width: W, height: H, anchorX, anchorY?,
  defaultPalette: "original",
  palettes: {original: {colors: [RGB555 integers]},
             alternate: {colors: [RGB555 integers]}},
  indices: [row-major indices],
  extend?: {left?: N, right?: N, up?: N},
  lies?: true,
  terrain?: true,
  body?: {movable: true | false, parts: [{across, width}]}
}
```

An image stands on its bottom edge: its anchor is `(anchorX, H − 0.5)`, the height following from `H` alone, unless it
carries `anchorY` (texel centres, −0.5 ≤ anchorY ≤ H − 0.5), its ground line, which lies on an edge between two rows: a
whole number less a half, so a row stands or lies whole. It is written only for a picture folding above its bottom edge:
what lies on the ground at the original's anchor, a picture whose ground painted at its foot lies below its base, a
roadside wall folding at the ground's row. A shadow keeps its own `anchorY`. `anchorX`
lies on the image's own columns or within its width of them (−W ≤ anchorX ≤ 2W − 1). The default anchor, which drawn pictures take, is the middle of the bottom edge, `((W − 1)/2, H − 0.5)`. An image is its full size
alone, `W` by `H` texels at 40 texels/m, which defines physical width; a course sprite's solid width is bounded by it,
and its height at the same scale is the solid object's height. An image has at most 15 opaque colors, its slots 1
through 15; equal colors can occupy distinct slots.

`palettes` is a dictionary of unique nonempty trimmed names. `defaultPalette` names its default
color. Images declare all 16 slots. Every named color colors the same indices; a selected color is resolved once
before drawing.

An image carries no shadow: every image that stands casts the board shadow the game makes from its picture
([Board shadows](architecture.md#board-shadows)).
`extend` is optional: it makes the image continue sideways and up (K, 2026-12-20, 2026-12-21). On each side it names,
`left`, `right` or `up`, its outermost columns there (`left`, `right`, 1 to `W` texels) or its top rows (`up`, 1 to `H`
texels), as many as it names, repeat outward within its plane to the frame's edge, whether or not its own columns or
rows lie on the frame ([Architecture](architecture.md#sprites-and-painter)); an image without it is drawn once. Where
it names a side and `up`, the corner beyond both repeats its outermost columns of its top rows. A lying image does not
continue up (`invalid_value`). A band beyond a picture is its picture continuing by the band's columns (a board
repeating whole names its width). The continuation is for looks alone: an image's body lies within its own
columns.
`lies` is optional and only `true`: all of the image lies on the road about its anchor, drawn in its colors where it
lies, and none of it stands ([Pictures on the road](architecture.md#pictures-on-the-road)). Its rows reach at most
50 m beyond its base point (`LYING_REACH_METERS`), so its base point is at most 71 rows below its top; it is for looks alone, a picture lying on the
road no material. Neither does it cast a shadow. `terrain` is optional and only `true`: the image is the ground's own
shape, a face between two roads a conversion raised, not a thing on the ground, and casts no shadow.
`body` is optional: what a vehicle meets where the image stands, the same at every place of every course (K,
2026-12-31); without it vehicles pass through. Its `parts`, one to `IMAGE_BODY_PARTS` (16: the most one original's thing
has is two, with room to spare), are one body however many (K, 2026-11-06), as a gate's two legs or a row of buildings
under one board, from left to right (`invalid_value` otherwise), each its middle `across`, metres right of the base
point, within the image's columns, and its `width`, metres, no wider than the image. `movable` is whether a hit throws
it and breaks it ([Roadside objects](courses.md#roadside-objects)) or it stands fast: a movable body is one part with
`across` 0, at most `MOVABLE_BODY_METERS` (32 m: the widest an original has, BIG RUN's 8.6 m, × 4, rounded down to a power
of two; its depth too, so the road is held half as far behind every vehicle that may meet one), and its image casts a
shadow and stands on its bottom edge. A reflection's body is reflected with it.
Course sprites select one declared palette by its required name, including an explicit default name.
The course compiler validates that reference and shares image/name resources. Rendering applies each
selected palette once; no raw course replacement palettes remain.
[Architecture](architecture.md#sprite-read-contract) owns how an image is read.

Invalid dimensions, anchors, indices, palettes or unknown fields
fail. Every saved image format in this document and the sprite recipe admit
through the [content admission toolkit](architecture.md#content-admission-toolkit) and report the
first failure at its JSON Pointer. Readers own packed buffers and immutable metadata.
A course image is saved as it is drawn, its full size alone; the build admits it as it is. Every tool that writes a
course image writes it through one function (`courseImageFile`), which admits it first.

## Common prefilter rules

Sprite normalization, which makes an image's full size from a source picture, integrates the source's boxes. RGB555
decodes through a 32-entry channel table into linear-sRGB for averaging, then encodes to sRGB before RGB555 rounding.
Opaque coverage is area-weighted; coverage at least 0.5, including equality, is opaque. Color normalizes by opaque
area; hidden RGB and background contribute no color. Nothing is reduced from an image once it is made: the renderer
reads it by points ([Sprite read contract](architecture.md#sprite-read-contract)), and the Strips likewise
([Strip rendering](architecture.md#strip-rendering)).

## Sprite authoring and delivery

Source normalization, candidate palettes and the sprite operations are authoring code under `tools/graphics`.
`src/image` owns the shared image readers, saved formats, filters and codecs. The sprite command and the build consume those same TypeScript implementations. Nothing is reduced from a course image: it is its full size
alone.

The vehicle sprite set documents under `content/sprites/` hold every size of every picture; the build admits and
assembles them and generates nothing. Their library uses the same `dist/delivery/images/<sha256>.json` location as
course images; its manifest ID, `vehicles`, names no course image.
The content manifest maps the logical image name `vehicles` to its path and exact-byte SHA-256;
courses find their images by that digest ([Courses](courses.md#geometry-and-reference-records)).
All consumers resolve these entries through the manifest
and verify bytes before decoding. Format and version are written only inside each image file,
never in course asset references or manifest entries.
Strips have no ground image inputs.

## Tile pictures

One tile picture format serves the series images and the title logo: 8×8 patterns of 4-bit
indices, 16-entry RGB555 palettes, and a row-major map of `columns` tiles a row in full rows, each tile binding a
pattern and a palette. Its tiles and `columns` give its height:

```text
{
  format: "superoutride.tile-picture", version, name, columns,
  patterns: [{indices}], palettes,
  tiles: [[patternId,paletteId], ...]
}
```

Index 0 is transparent; a picture none of whose patterns holds index 0 is opaque and writes every pixel it covers.
A map is 1–40 tiles wide and 1–30 tiles high, the 320 × 240 screen's. `compileTilePicture` admits this document and builds the immutable
`TilePicture` reader; the reader's constructor keeps only its local invariant that every tile binds an existing pattern
and palette. Each use of the format states its own size and opacity where it admits the picture.

## Sky pictures

A course sky is two planes of tiles that turn together (K, 2026-12-31): behind, an opaque one, the open sky with its
gradation, the ground's color below the horizon and whatever clouds are drawn with them; before it, the scenery:

```text
{
  format: "superoutride.sky-picture", version, name,
  back: {columns, patterns: [{indices}], palettes, tiles: [[patternId,paletteId], ...]},
  front: {columns, patterns, palettes, tiles},
  palettes?: {<name>: {back: palettes, front: palettes}}
}
```

A plane is 640 lines, 40 rows of 16×16 tiles, and 1–256 tiles wide. A pattern's 256 indices are 4 bits, and a plane has at
most 16 palettes of 16 RGB555 entries. Index 0 of the front shows the back; of the back it is a color as any other. So
a tile of the back shows at most 16 colors and one of the front 15, whatever draws them. The front's width is the
sky's, and the back's goes into it a whole number of times (`invalid_value` at `/back/columns`): a gradation alone is one
tile wide. The optional `palettes` are the picture's other colors by name, a time of day's: each plane's palettes again,
as many and in their order, its patterns and tiles staying. `compileSkyPicture` admits this document and builds the immutable `SkyPicture` reader, which writes a row
of the back and then the front's opaque runs.

`drawSkyPicture` draws a redrawn sky and an original's alike from their planes' pixels. Where a plane's colors do not all
fit, its palettes are its own colors chosen nearest what its tiles show, by the squared difference in OKLab, hue counted
twice, summed over the pixels, and over a sky's other palettes, whose colors a pixel takes together; each other pixel takes the nearest color of its tile's palette. No color is mixed or
made, and nothing is dithered.

## Infinite tiled background

A sky picture is a single infinite map with no LOD.
The source horizon row and Section-frame yaw origin are authored; yaw and pitch scroll the map, and camera
translation has no effect. Vertically the mapping is linear: the screen horizon row
([projection](architecture.md#height-and-projection)) meets the image's horizon row, each screen row shows one
image row (`imageY = round(imageHorizonY + y - horizonY)`), and rows beyond the image's top or bottom repeat its
edge row. The pseudo projection shares the horizon row; with the body pitched, it alone scales heights above and below
that row by `cos(phi)`. Horizontally a direction of yaw `psi` lies at image x `f*(psi - yawOrigin) + cx`, so facing
`psiCam` it shows at `cx + f*(psi - psiCam)`, `f` pixels per radian; the pseudo projection meets this only at the
centre column, taking distant road and sprites down a straight road of heading `psi` toward
`cx + f*sin(psi - psiCam)`. The map repeats at its own width: a full turn spans `2*pi*f` pixels, so a map that wide
closes on itself exactly and a narrower or wider one shifts by the difference each turn. The provisional skies are 94
tiles (1504 pixels), 359 degrees at the product's 240 px. Frame changes transform yaw origin with camera yaw.

## Drawn pictures

A drawn picture (a lamp post, a mast) is outlined shapes in three tones of light, at most 15 colors a picture, at 40
texels per metre, standing on the middle of its bottom edge (the default anchor). Its original is its source with its
recipe, `content/sprite-sources/<name>.png` and `.json`, imported as any other course image: nothing in the repository
draws it again. Replacing a source with another image of the same name and size and running its command replaces the
picture without touching a course.

The [puffs](puffs.md#pictures)' pictures are not drawn here: the game bakes them in memory when it loads, from the
puff document's values, in a look of their own: clusters of square dots of one color, with no outline, shading or
shadow, opaque, standing on the middle of their bottom edge. Each kind's particles are the same
seeded points of a normal distribution at every size, spread `σ = d/4` for a picture of diameter `d`, as wide and as tall
as `d` at 40 texels per metre (widths rounded to whole texels); the sizes are steps of the fourth root of 2 from 0.25 m,
those the kind's life passes through, with two shapes each, `puff-<kind>-<step>-a` and `-b`. Every picture's one
palette, `dot`, has slot 1 alone, which the game replaces with the puff's color. None is saved.

## Background transitions

The background shown is the one of the environment interval at the point the camera follows
([Architecture](architecture.md#ground-and-background)). A knot's `transition`, metres from it
([environments](courses.md#sprites-and-environment)), is how long its map takes to replace the one in
force before it, the share p = (s − knot) / `transition` of the point's route station s, 0 to 1; `transition` 0
replaces it at once. The change runs along the Route, so it continues past its Section's end into a Section that begins
with the new map, and it is a function of the station alone: a still frame (the course command's renders) and a run
show the same sky at the same point, whichever way the vehicle moved.

Within a change, round(240p) of the frame's 240 lines show the new map and the rest the old. The lines are taken in
the order of their numbers' 8 bits reversed, those below 240 kept (a group of eight in the order 0, 4, 2, 6, 1, 5, 3,
7), so every share is spread evenly over the frame: 1/8, 1/4, 1/2, 3/4 and 7/8 give evenly spaced stripes, and the
shares between fill the widest gaps first. Each line shows its map by that map's own scroll, yaw and horizon, so each
sky moves as the camera turns, about its own yaw origin.

A change between two palettes of one picture ([Sky pictures](#sky-pictures)) thins no line: the one map stays, and each
entry of its palettes is the old palette's mixed toward the new one's by p, each RGB555 channel in a straight line between its
two codes, rounded (`mixRgb555`): as WEC LE MANS 24's board mixes its times of day (K, 2026-12-31), and one step of p moves
a dark color as far as a bright one. Where the picture changes too, an environment's `swap` (metres, less than
`transition`) is how long the lines take, and the colors take all of `transition`: either picture shows its own two
palettes of those names mixed by p, or the one it has where it lacks the other.

The road's, the ground's and a placement's colors change over the same interval: a Strip's color pair
([Strips](courses.md#strips)) mixes its old color and its new likewise by the share at each road
row's own station, so a color is fixed to its place on the road and moves with it. A layer of ground with
a pair that changes keeps a second, its pairs at their old colors, and a row within a change mixes the two before it rounds a pixel.

A placement's pair of palettes ([Sprites](courses.md#sprites-and-environment)) mixes entry by entry likewise, by the
share where it stands, so a thing's colors are its place's and stay as the camera passes.

A knot whose map is the same picture in the same palette as the one in force changes nothing. The
[course scene](../../src/view/course-scene.ts) draws the sky from the readers' `skyAt` at the point the camera follows.

## Text tiles

`content/text-tiles/default.json` uses `superoutride.text-tiles`, the tile picture's pattern and
palette fields without a tile arrangement:

```text
{format: "superoutride.text-tiles", version, name, patterns: [{indices}], palettes}
```

Patterns are 8 by 8, and index 0 is transparent as in tile pictures. The text tiles draw the characters in one fixed
order that code names (`TEXT_CHARACTER_ORDER`): the printable ASCII characters U+0020 through U+007E in code order,
then the marks ▲ ▼ ◀ ▶ (U+25B2, U+25BC, U+25C0, U+25B6), so the character mapping needs no saved table. Text encodes
exactly these characters; any other is a `RangeError`. Menus show choices above and below with ▲ and ▼ and either
side with ◀ and ▶.

The fonts come first (`TEXT_FONTS`), each a pattern per character in that order for each of its rows; the HUD part
tiles follow them in one fixed order that code names, the same way, so their mapping needs no saved table either, and
the HUD pictures follow them; the document holds exactly these, all written by the generators. Pattern 0,
the space, must have only index 0: it is the empty tile.

| Patterns | Names                                          | Content                                                                                                                      |
| -------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 0–98     | `normal`                                       | The normal 8×8 font: ink slot 1, its shadow slot 2                                                                           |
| 99–197   | `ornateSmall`                                  | The ornate small 8×8 font: ink slots 1–7 by row from the top, its shadow 8                                                   |
| 198–296  | `ornateLarge`, top                             | The ornate large 8×16 font's top tiles: ink slots 1–8 by row, its shadow 9                                                   |
| 297–395  | `ornateLarge`, bottom                          | Its bottom tiles, with the same slots                                                                                        |
| 396–399  | `LAMP_TL`…`_BR`                                | The signal lamp, 2×2 tiles, one set whose palette gives its state: outline 1, bezel 4–6, lens 7–12, specular 13, glow rim 15 |
| 400–444  | `METER_a_b` (0 ≤ a ≤ b ≤ 8)                    | A meter cell (rows 2–5): slot 1 before column a, slot 4 to b, the slot 3 ground                                              |
| 445–451  | `METER_RIGHT_1`…`_7`                           | A meter cell filled k pixels from the right in slot 1 over the slot 3 ground                                                 |
| 452–531  | `TACH_0`…`_79`                                 | The tachometer's tiles in every state they reach: a tile's first color slots 1–7, its second 8–14                            |
| 532–621  | `DIGIT_g_k` (g 0–9, `OFF`, `L`, `H`, `G`, `o`) | Tile k of a 2×3-tile italic segment digit: lit core 1, edge 2; unlit 3, 4                                                    |
| 622–637  | `ARROW_LEFT_0`…`_15`                           | Tile k of the 4×4-tile road arrow pointing left, a triple chevron: outline 1, shadow 2, gradient 3–10 from the top           |
| 638–653  | `ARROW_RIGHT_0`…`_15`                          | The same pointing right                                                                                                      |
| 654–659  | `TIRES_CAR_0`…`_5`                             | Tile k of the 2×3-tile tire gauge for a car: outline 1, tires 2, lines 3                                                     |
| 660–665  | `TIRES_BIKE_0`…`_5`                            | The same for a bike                                                                                                          |

The fonts, the signal lamp, the segment digits and the road arrow are the [HUD design sources](#hud-design-sources)'. The other part tiles
are drawn by the HUD tiles command ([Development](../guide/development.md#hud-tiles-command)), which writes them in place:

- A meter cell is 4 pixels high with 2 pixels clear above and below; `METER_a_b` serves a meter filled from the left
  with its cut part (slot 4) at the fill's end, and `METER_RIGHT_k` a meter filled from the right.
- The tachometer ([tachometer](../../src/image/tachometer.ts)) is 26 italic bars over 10×3 tiles (80×24 pixels),
  standing on the bottom row: bar `i` (0–25) is `h(i) = 4 + round(20*(i/25)^2)` pixels high, and its pixel at height
  `k` (0 at the bottom) occupies columns `3i + floor(k/8)` and `3i + 1 + floor(k/8)`, a lean of one pixel per 8 rows
  whose right edge reaches pixel 79. A tile holds at most two colors, the first in slots 1–7 and the second in 8–14:
  each color's lit ramp `L0..L4`, dark to light, and its unlit `U0` and `U1`. With band `b = min(3, floor(k*4/24))`
  a lit pixel in a bar's left column is `L[b+1]` (`L3` at `b = 3`) and in its right column `L[b]` (`L2` at
  `b = 3`), a bar's top pixel is `L4` in both, and unlit the left column is `U0` and the right `U1`. Only the 19 of
  the 30 tiles that hold part of a bar have patterns: one for each state they reach (the number of their bars lit and
  where the color split falls among them, with fuel cut latched or not), identical patterns saved once, tile by tile
  in order of first use, so the HUD finds a state's pattern by the same rule.
- The tire gauge ([tire gauge](../../src/image/tire-gauge.ts)) is 16×24 pixels over 2×3 tiles, the author's figure of
  the axles from above by the vehicle's form: tires 4×6 pixels in slot 2 and lines 2 pixels wide in slot 3, every
  other pixel beside one of them, diagonals included, the slot 1 outline. A car's tires stand at pixel columns 1–4 and
  11–14, the front at rows 1–6 and the rear at 17–22, each axle a line in columns 6–9 between its tires (rows 3–4 and
  19–20) and one line in columns 7–8 joining the axles; a bike's tires stand at columns 6–9, joined by a line in
  columns 7–8. A tile holds one palette, so the front tires lie in the top row of tiles alone, the rear in the bottom
  row alone, and the middle row holds only the line. Its patterns run row by row from the top left.

The HUD pictures follow the part tiles in one fixed order that code names as well (`HUD_PICTURES`), each with a
palette of its own after the named palettes, in that order:

| Patterns  | Palette | Name         | Picture                                          | Frames                                   |
| --------- | ------- | ------------ | ------------------------------------------------ | ---------------------------------------- |
| 654–1805  | 77      | `prototipo`  | A steering wheel with three drilled metal spokes | 32, 11.25° apart, a full turn, 0 upright |
| 1806–2957 | 78      | `mod02`      | A steering wheel with two dark spokes            | 32, 11.25° apart, a full turn, 0 upright |
| 2958–4109 | 79      | `montecarlo` | A steering wheel with three dark spokes          | 32, 11.25° apart, a full turn, 0 upright |
| 4110–5297 | 80      | `top-bridge` | A motorcycle's top bridge and handlebars         | 33, 45/32° apart, ±22.5°, 16 upright     |

Each frame is 48×48 pixels, 6×6 tiles, each next frame turned one step further clockwise; its 36 patterns run row by
row from the top left, so frame `f`'s tile at row `r` and column `c` is the picture's first pattern plus
`36*f+6*r+c`. A picture's palette holds its 15 colors in slots 1–15. The [HUD picture generator](#hud-picture-generator)
writes the pictures and their palettes in place; no table changes.

The named palettes (`TEXT_PALETTES`) come first, the authored ones and then those the HUD tiles command draws, and the
HUD pictures' palettes follow, and the document holds exactly these. The generators own the whole document: the HUD
tiles command and the HUD picture generator write every pattern and palette, and nothing else may be added. The
counts stay within 65536 patterns and 256 palettes (`TEXT_TILE_LIMITS`), so every pattern ID is a 16-bit and every
palette ID an 8-bit unsigned integer and a text grid cell keeps any admitted pair. A tile's palette chooses its color, so one glyph, lamp, meter, bar or digit
tile serves every color and the lamp every state.

| Palettes | Names                                                                 | Use                                                                         |
| -------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 0–4      | WHITE, YELLOW, RED, DARK, GREEN                                       | Authored: the normal font's colors and the meters'                          |
| 5–10     | `ORNATE_SMALL_<style>`                                                | The ornate small font's styles SUNSET, WHITE, RED, GREEN, YELLOW and ORANGE |
| 11–22    | `ORNATE_LARGE_<style>`, `…_BOTTOM`                                    | The ornate large font's styles, each a top palette and then its bottom      |
| 23–25    | SEG_VFD, SEG_YELLOW, SEG_RED                                          | The segment digits: the instruments' color, and state colors                |
| 26–30    | TACH_GREEN, TACH_YELLOW, TACH_RED, TACH_GREEN_YELLOW, TACH_YELLOW_RED | The tachometer's colors, one or where two meet                              |
| 31–33    | LAMP_OFF, LAMP_RED, LAMP_GREEN                                        | The signal lamp unlit, lit red and lit green                                |
| 34       | ARROW                                                                 | The road arrow                                                              |
| 35–75    | `TIRES_0`…`TIRES_40`                                                  | The tire gauge's tire colors, green to yellow to red                        |
| 76       | TIRES_AIR                                                             | The tire gauge's tires without load                                         |

The authored palettes are WHITE, YELLOW, RED, DARK (unselectable items) and GREEN. They use the same slots: 1 the
main color, 2 the glyph shadow, 3 a meter's ground and 4 a meter's cut part (red in every authored palette).

An ornate style keeps the source's slot meanings: a ramp down the glyph from a light top through a strong middle to a
dark bottom, and a black shadow. SUNSET's palettes are the source's; WHITE runs from white through a light blue-grey
to a cool grey, RED from pale pink through red to dark red, GREEN from pale green through green to dark green, YELLOW from
pale yellow through yellow to dark amber and ORANGE from pale peach through orange to dark brown, over
the small font's 7 ink rows and the large font's 14 (its top tile's 8 and its bottom tile's first 6; the bottom
palette's last two slots repeat the darkest). The segment digits' palettes are the source's: SEG_VFD the
instruments' blue-green, SEG_YELLOW the gear's color after a shift, and SEG_RED a spare state color. The
tachometer's colors, as 8-bit channels saved as RGB555:

| Color  | L0 → L4                                                          | U0 / U1                 |
| ------ | ---------------------------------------------------------------- | ----------------------- |
| Green  | (16,112,40) (32,168,56) (64,216,80) (136,244,136) (200,255,200)  | (36,68,44) / (28,56,36) |
| Yellow | (160,104,0) (216,160,0) (248,208,16) (255,240,112) (255,255,200) | (76,68,28) / (64,56,20) |
| Red    | (128,16,8) (192,28,16) (240,56,32) (255,136,112) (255,208,192)   | (76,32,28) / (64,24,20) |

The tire gauge's palettes share slot 1, the signal lamp's outline, and slot 3, the lamp's middle bezel grey (slot 5
of its palettes); slot 2 is the tires' color. The tire colors run from the tachometer's green to its yellow and on to
its red, each its lit ramp's `L2`, in RGB555 steps: from one end color to the next there are as many steps as the
channel that differs most differs, so that channel changes by one each step and the others by their nearest share
(`round(a + (b - a) k / n)`), and yellow is shared. Green (8,26,10) to yellow (30,25,2) is 22 steps and yellow to red
(29,7,4) 18, so `TIRES_0` is green, `TIRES_22` yellow and `TIRES_40` red. TIRES_AIR's tires are the DARK text's grey.
The HUD chooses among them ([HUD](browser.md#hud)); no tile's pattern changes with them.

The build admits the document and delivers it as authored as the
manifest `image` entry `text-tiles`. `compileTextTiles` admits it and builds the immutable `TextTiles` reader, which
encodes text to a font row's patterns (a character without a pattern is a `RangeError`) and paints one tile's opaque
pixels.

## External source normalization

The [import](#sprite-operations) normalizes decoded straight-alpha 8-bit sRGB pixels by its saved recipe's `crop`,
`widthMeters` and `anchor` (`sampleSpriteCrop`, which gives the master's extent, its samples and the map of the anchor).
The crop is an integer rectangle inside the source. `widthMeters` calibrates the entire crop,
including transparency. Master width is `round(widthMeters*40)`, positive ties upward, at least one;
actual width is that integer divided by 40. The uniform scale is master width/crop width. Master
height is the ceiling of scaled crop height, with transparent fractional-row padding.

The source anchor is an original-image texel-center coordinate across and, with `y`, down, each mapping by pixel edges
to `(sourceAnchor+0.5-cropOrigin)*scale-0.5`: `x` to the master's `anchorX` and `y` to the ground line nearest it, its `anchorY`.
Without `y` the master stands on its bottom edge. Fractional/outside anchors are valid.
Exact overlap-area integration applies to reduction and enlargement. Straight alpha weights opaque color before the
common binary coverage threshold. A palette has 16 slots, including unused slot zero. Each texel's slot is chosen once,
the color nearest in linear light, ties going to the lower RGB555 code, so the slots' order decides nothing. Output is
the image's full size.

Source limits are 16777216 decoded pixels and `imageMasterTexels` master texels ([Numeric and resource
domains](courses.md#numeric-and-resource-domains)). PNG input is at most 32 MiB with 8-bit channels. The shared PNG
adapter checks signature, dimensions, chunk bounds and CRC and rejects animation. The input color space is sRGB;
embedded metadata does not request color conversion.

## Candidate palettes

Palette generation uses alpha-weighted median cut in encoded RGB555 over visible cropped samples.
Up to the requested 1 through 15 colors preserve exact codes. Otherwise choose the box by greatest
channel range, then alpha weight, then lowest code. Channel ties use R/G/B order; sorting uses channel
then code. Split at the first cumulative half-weight with both sides nonempty.

Output colors are alpha-weighted RGB555-channel means rounded nearest with upward ties, deduplicated
and sorted. Fully transparent input yields 16 zeros; unused opaque slots repeat the first candidate.
Coincident means can reduce distinct colors.

**The color rule** (`optimizeSpritePalette`, the one 15-color choice) reads the master a recipe's masked crop
normalizes to, each texel's linear-light area sample (`sampleSpriteCrop`), opaque at coverage 0.5 or more. It starts
from median cut over those samples and from three farthest-color seeds (from the first, middle and last opaque
sample), refines each by Lloyd steps (assignment to the nearest color in linear light, centroids snapped channel by
channel to the nearest RGB555 level, at most 96 steps), and keeps the colors of least squared error over the opaque
samples, sorted, after the transparent slot. It does not claim a global optimum. Equal samples are counted once with
their number, each Lloyd step's one pass both scores its colors and gathers the next, and a sample whose distance to its
color stays below a bound on its distance to every other color is not measured against them. A generated palette is a
saved editable value; mask/crop edits leave it in place until explicit regeneration.

## Sprite operations

The sprite operations are functions over the content store, which the sprite command ([`npm run sprite`](../guide/development.md#sprite-command)) calls. Each reads documents and returns new ones, which the caller saves as one change set. They make course images; vehicle pictures come from
their own generator ([Vehicle sprite sets](#vehicle-sprite-sets)).

**Sources and recipes.** A source image and its recipe are production-only data: `content/sprite-sources/<name>.png`
(the PNG's own bytes) and `content/sprite-sources/<name>.json`. The build delivers neither. The master's name is `<name>`. The recipe is
`superoutride.sprite-recipe`:

```text
{format, version, crop: {x,y,width,height}, widthMeters, anchor: {x, y?},
 mask: [{x,y,width,height,hidden}, ...], palettes: {default: name, colors: {name: [rgb555, ...], ...}} | null,
 dither?: "none" | "ordered" | "diffusion", mirror?: true, extend?: {left?: N, right?: N, up?: N}, lies?: true, terrain?: true}
```

The fields marked `?` may be omitted, which means a recipe without them. `anchor.y` is the ground row in source
texel-centre coordinates; `dither` chooses the nearest colors (`none`), an ordered 4×4 Bayer dither or error diffusion;
`mirror: true` also writes `<name>-mirrored`, the picture reflected; `extend`, in the
master's texels, is its master's `extend`; `lies: true` makes a picture that lies on the road,
its master's `lies` and `terrain` its `terrain`; `body` is its master's `body`.

Without `anchor.y` the picture stands on its crop's bottom edge. `mask` rectangles are applied in order: a hidden pixel keeps its color and
takes alpha zero, and a shown one gets its source alpha back. `palettes.colors` names one or more palettes of 16 slots:
`palettes.default` names the one the source is normalized with, and the others color the same slots otherwise; their order means nothing. Slots of
one color in the default are one color in every other: the source draws the first of them alone. Null
chooses one, `original`, of 15 colors by the color rule ([Candidate palettes](#candidate-palettes)) on each import.

**Import.** The masked source is normalized as [External source normalization](#external-source-normalization)
describes, with the recipe's default palette, and carries every named palette of the recipe. Its anchor maps by pixel
edges, `anchor.y` to the master's `anchorY`. The master's slots are chosen from the crop's
samples by `quantizeSpriteSamples`: the nearest, or with `dither` `ordered` or `diffusion` the nearest to the dithered sample (a 4×4 Bayer offset in linear light, or Floyd–Steinberg error
diffusion between opaque texels). The game casts its shadow
([Board shadows](architecture.md#board-shadows)). It is written as its named
file, `content/images/<name>.json` with the master in the saved layout, `<name>`
being the source's name, and with `mirror` also as `<name>-mirrored` (`mirrorSprite`: the picture
reflected); it replaces an image of that name, so every course naming it shows the
new image. A source's name is letters, digits, `-` and `_`, from a letter or digit, and never ends in `-mirrored`,
which names a reflection alone (`spriteSourceNameFault`): so each image has one source that writes it, and an import
that no longer mirrors removes the reflection it made. The import admits its name by that rule before anything is written. Naming it in a course is the course's edit. Every course image with a source under `sprite-sources/` is
that source's import, byte for byte: a change to the import or to a source imports its images again in the same
change, and the sprite command's check ([Development](../guide/development.md#sprite-command)) fails naming each image that is not.

**Generation input.** `generationInput` makes a picture's input and guide for K's generation: its frame in its colors
enlarged by nearest neighbour by the whole factor nearest to 1024 px on its longer side (`GENERATION_INPUT_SIZE`), and
the same with the ground row, the base point and the collision lines drawn over it. `encodeSpritePng` writes an
image as an 8-bit RGBA PNG with the pinned pngjs. K's redrawing work outside the repository calls both, and
`sampleSpriteSource`.

## Course image sources

Each image a course names is its saved bytes: valid UTF-8 JSON for the sprite or sky picture format. Admission
decodes it once into an immutable reader, a `SpriteAsset` or a sky picture (`compileCourseImageSource`), with what it
takes of a course's limits; Section membership resolves to those, and rendering borrows them without decoding. The
courses of one compile share their images: each is read, admitted and written for delivery once, whichever of them name
it (`courseImageReader`), and each course is held to its limits by the images it names (`compileCourseImageSources`). Delivery checks the bytes against the manifest digest before they reach admission.

Course image admission uses the single [document resource table](courses.md#numeric-and-resource-domains)
for the image count, per-image bytes/texels and aggregate bytes/texels. Missing, corrupt or
malformed images fail. Asset diagnostics contain `kind:"asset"`, code and the image's name; an invalid image also carries the JSON
Pointer `path` of its failure inside that image; independent failures follow declaration order.
Failure publishes no graph. The compiled course holds only the readers.

## Saved course appearance

Background bindings use tile maps and sprites their full-size pictures. Ground contains direct RGB555
colors or transparency and saved Strip constructs, not image references. The course compiler expands
the constructs and builds private numeric fields; these are not image assets or serialized payloads.
[Courses](courses.md#sprites-and-environment) owns the saved fields;
[Architecture](architecture.md#strip-rendering) owns ground sampling and its common color law.

## Picture contract

Every picture is drawn at its base point ([Architecture](architecture.md#sprites-and-painter)): a vehicle's position
seen from above at its body's underside, an object's placement at its height. Its anchor is that point. Every picture
folds at its anchor: what lies above stands at the anchor's depth, what lies below lies on the ground in front of the
anchor. A picture on the road lays it on the road where this contract's camera, 6 m behind and 2 m above for the full
size, saw it ([Pictures on the road](architecture.md#pictures-on-the-road)); any other picture lays it
on the ground nearer than the anchor as far as that ground faces the camera. A course image carrying `lies` all lies on
the road about its anchor. A course image stands on its bottom edge unless it carries its anchor's height. A course image has its full size alone, 40 texels per metre at the base point. A vehicle's
pictures come in sizes; size `k` (`k = 0` full size) is drawn at `40 / 2^k` texels per metre at the base point, and the
renderer draws the size nearest its scale ([Vehicle picture size selection](architecture.md#vehicle-picture-size-selection)).
Vehicle pictures and their generator follow this contract; this section is its only statement:

- **Camera.** Size `k` is the vehicle seen in true perspective from a camera `D_cam × 2^k` behind its base point
  (`D_cam` = 6 m) and 2.0 m above it, with a focal length of 240 px and no pitch or roll: its scale at the base point
  is `40 / 2^k` px/m, and one texel is one pixel of that camera. Every size is its own picture, drawn from its own
  camera, so the farther sizes show the vehicle closer to level; no size is made by reducing another.
- **Anchor.** A picture's anchor is the projection of its base point. The picture may extend below it: what it shows
  there is the body's near side, drawn on the ground before the base point.
- **Direction.** A picture is chosen by the body's yaw less the direction from the camera to the base point, in true
  perspective (`atan(x / d)` for the base point's camera-right distance `x` and depth `d`, its station on the camera's
  ruler less the camera's, the reversed ruler's for a camera looking back: K, 2026-11-27, one rule for either ruler,
  `cameraRulerStation`); the set's yaw images
  divide the turn evenly, image 0 seen from behind and each next one turned right by one step. Their number is the
  set's own (`yawVariants`), the same at every size; generated sets have 64 (5.625° apart).
- **Shadow.** Each size has a shadow: the vehicle cast straight down onto a level road through its base point, seen by
  the same camera. It is drawn at the same scale with its anchor at the road beneath the base point, so its anchor is
  the same base point; its frame lies on the picture's texel grid, so the two anchors differ by whole texels. Its
  opaque texels are the shadow; their indices mean nothing else. A shadow keeps at least one opaque texel at every
  size. The game draws each picture's own shadow with it, at the size and scale the picture is drawn at, beneath its
  base point on the ground ([Shadows](architecture.md#shadows)).
- **Colors.** One palette serves the whole set, every direction and size: 14 colors (slots 1–14), the brake lamp
  (slot 15) and transparency (0). Every texel names one of those 15 colors; no size mixes colors, and a smaller size is
  drawn with its own texels, not a blend of a larger one's. A color variant is a named palette of slots 1–14 (the body
  color's slots replaced); the brake lamp is slot 15 alone, whose off and on colors the set declares once, so lighting
  it changes that one color.
- **Brake lamps at a distance.** Down to 1/16 size (size 4) a picture that shows the brake lamps keeps at least one
  slot-15 texel for each of the left and right lamps; size 5 need not. This is the generator's rule; drawing does
  nothing special for lamps.

Course images are saved at their full size alone ([Completed sprite images](#completed-sprite-images)); their
shadows are cast by the game ([Board shadows](architecture.md#board-shadows)).

A picture may be drawn flipped left to right about its anchor, as a late-1980s board's sprite hardware flips one: a
flipped picture is its mirror (`mirroredFrame`), its texels and its anchor mirrored and its sides continuing swapped,
made once, and every drawing of it, its shadow cast from it and what it lays on the ground, reads the mirror as it reads
any picture. What a picture lays on the ground lies at its place on the road whichever way the camera looks
([Architecture](architecture.md#pictures-on-the-road)). A camera looking back along the road
([Architecture](architecture.md#a-camera-looking-back)) reads what stands on a reversed ruler, and two separate
properties follow. First, as that ruler's consequence and no
rule of a board's, every standing picture without its own image for each direction (a course image, a tire
puff, an explosion) is read flipped and so continuing sideways the other way (`mirrored`); a
picture with an image for each direction, a vehicle's, is chosen by the direction rule above, its depth on the reversed
ruler, so that a vehicle off to one side of a camera looking back shows that side's flank as it truly would, and the
front of a vehicle is its own picture; a bike's bank is its yaw image's own, and so is a vehicle's shadow. Second, a standing board seen from behind shows its back at half brightness, its palettes
halved once by the one half-brightness operation of RGB555 (`halfBright`); what lies on the ground, a standing board's part before its foot included, keeps its brightness.

## Vehicle sprite sets

Each vehicle sprite set is authored as one document, `content/sprites/<set>.json`, using
`superoutride.vehicle-sprite-set`. The set's name is its file name without `.json`; the document carries
none:

```text
{format, version, yawVariants, bankVariants, bankDegrees?,
 palettes: {red: [14 RGB555], yellow: [14 RGB555], white: [14 RGB555], black: [14 RGB555]}, brakeLamp: {off: RGB555, on: RGB555},
 assets: [[pictureIndex, ...], ...], pictures: [{sizes: [Size, ...]}, ...]}
Size  = {width, height, anchorX, anchorY, rows: ["0f3a…", ...], shadow: {width, height, anchorX, anchorY, rows}}
```

`assets` binds the yaw × bank grid, `yawVariants` rows of `bankVariants` cells, to the set's `pictures`; every picture
fills at least one cell, and one picture may fill several. A picture has exactly six sizes, 0 to 5
(`VEHICLE_PICTURE_SIZES`): size 5 is the one the farthest rendered depth (200 m) selects. A frame's `rows` run top to
bottom, each `width` lowercase hexadecimal digits, one index per texel: `0` transparent, `1`–`e` the palette's slots
1–14 and `f` the brake lamp. A set has one to eight colors (`MOST_VEHICLE_COLORS`), each a palette named by its color
(`red`, `silver`, …) listing the colors of slots 1–14; the vehicle listing names the default, the first. A set declares `bankDegrees` exactly when it has more than one bank
image: the lean from vertical, in degrees in (0, 90], of the rider-and-machine centre-of-mass line that its outermost
bank images depict. Bank selection divides the vehicle's displayed lean by it.

Admission ([`vehicle-sprite-library.ts`](../../src/vehicle/vehicle-sprite-library.ts)) checks each set once, by its own
rules: its format and version; 1 to 8 palettes of 14 colors and both lamp colors; every picture has every size; every
size has its shadow, whose anchor differs from the picture's by whole texels; and every grid cell names a picture, every
picture filling one. No rule spans two sets. Vehicle admission checks form-specific bank dimensions and default-color
references ([Vehicle physics](vehicle-physics.md#material-vehicle-and-driving-documents)).

Each set is delivered as authored, one file per set (manifest `vehicle-sprite-set`, its ID the set's name), and admitted
when it is read, in the build with diagnostics at the set document's own pointers and in the page as its file arrives.
The page reads a set only when it first draws it ([Browser](browser.md#vehicle-sprite-sets)); vehicles are admitted
before, against the [vehicle sprite index](#vehicle-sprite-index). The vehicle domain owns the admitted sets at run time: for a vehicle's color and lamp state it makes the set's one 16-slot palette
once and draws every picture with it, and it selects yaw/bank pictures. The image domain supplies only the generic
sprite reader.

### What each set is made from

Whether a set can be made again is whether a vehicle that names it has its recipe,
`content/vehicles/<ID>/pictures.json`. Any number of vehicles may name one set, made again or not; one of them alone has
the recipe, which the build checks.

- **A set with a recipe** is made by one command, `npm run pictures -- <ID>` ([Development](../guide/development.md#pictures-command)),
  from the source its recipe names: a model, by its branch, commit and SHA-256 ([Model solids](#model-solids)), whose
  branch is an original and is never deleted (`npm run check:models` checks that all are there); or shapes the recipe holds ([Shape solids](#shape-solids)).
- **A set without a recipe** is an original itself: nothing in the repository makes it again, so it is not removed or
  written over until a recipe's set takes its place. They are five: `golf-gti-16v`, from [four
  drawings](../vehicles/GOLF_GTI_16V.md#pictures); `vfr750r`, from [a 3D model](../vehicles/VFR750R.md#pictures); and three
  provisional ones, `fxrt-sport-glide`, `px200e-arcobaleno` and `r80-gs-paris-dakar`, drawn by code for an earlier
  camera and converted mechanically: their size `k` is the reduction at octave `k` of a full-size picture whose anchor
  sits at the vehicle's base point (where a camera 1.75 m up and 6 m behind its ground line sees half the vehicle's
  width behind it), each reduced texel taking the set slot nearest its mixture's color in every color and lamp state;
  their shadows are the vehicle's overall length by width rectangle seen by each size's contract camera. They have 48
  yaw by 5 bank images (`bankDegrees` 60). Their body is slots 1–3, one color from the highlight to the shade, which
  each color replaces; the brake lamp's off and on colors are 13379 and 31974.

### Vehicle sprite index

The content build derives one vehicle sprite index from the sets it has admitted (manifest `vehicle-sprite-index`, ID
`sprites`, `superoutride.vehicle-sprite-index`): `{format, version, sets: [{id, colors, bankVariants}]}`, each
set's facts (`VehicleSpriteSetFacts`) in the order the build read them: its name, its color names in declaration order
and its bank count. The sets are its only source, so a set and its entry always agree. Admission
([`vehicle-sprite-index.ts`](../../src/content/vehicle-sprite-index.ts)) requires every delivered set indexed once and no
other, 1 to 8 colors, each named once, and a whole bank count of at least 1. Vehicles, series and runs read a set's
facts from the index; only what draws a vehicle reads the set.

## Vehicle picture generator

A generated set is made from a vehicle's solid, the surface points of its shapes or its model, by a recipe in the
vehicle's folder, `pictures.json`: production-only data, which the build does not deliver. `npm run pictures -- <ID>`
([Development](../guide/development.md#pictures-command)) writes the set, `content/sprites/<set>.json`; the same recipe, model,
vehicle mechanics document and camera definition always give the same file. A saved set is the authority for its
vehicle's pictures, and the command replaces a saved set only when told to.

A solid whose points are paint, glass, brake lamp or neither ([Shape solids](#shape-solids)) is lit and colored as
follows; a model's by its own rules ([Model solids](#model-solids)), drawn in the same frames.

**Light.** Every picture is lit alike, as under an open sky: paint and glass mirror a sky several times brighter than
the paint and a darker road, more strongly at grazing angles; a sun high and ahead to the right adds a glint; paint's
outward creases facing the sky catch the light; surfaces near the road are darker. Paint's lit color is multiplied by
`paint.exposure` before it saturates at white, which exposes a light paint down as a camera would. Each direction and size is lit as
its own camera sees it.

**Drawing.** Each size of each direction is drawn by its contract camera ([Picture contract](#picture-contract)) at 6
camera pixels per texel side at full size and twice as many at each smaller size. A texel is opaque when at least
half of it is covered, and paint, glass or lamp when at least half of its covered part is. If an entire silhouette
falls below half coverage, its fullest covered texel remains opaque in its ordinary classified palette color;
ties choose the first texel in row order. This keeps a distant narrow vehicle visible without changing its camera
or anchor. The shadow is the solid's outline seen from above, on the road, drawn the same way; the game lays the
size 0 one from straight behind on the ground as the body's shadow ([Shadows](architecture.md#shadows)). A picture is drawn in a
frame that holds the solid at any direction, its nearest point the solid's reach nearer than the base point and its
farthest as much farther: its top is where the solid's top shows highest, at its farthest point when the solid is lower
than the camera and at its nearest when it is taller, so that no picture is cut; the frame's empty edges are trimmed.

The generator's fixed values are author values, neither derived from a model nor recipe fields: a lamp shows when it fills at least 2 % of a texel (`LAMP_SHOWS`); and the light's sun
direction, gloss and sky values ([`vehicle-pictures.ts`](../../tools/graphics/vehicle-pictures.ts)).

**Palette.** The 14 slots are, in order, `slots.body` body colors from the highlight to the darkest, `slots.neutral`
neutrals from dark to light, the dark and the light glass color, and `slots.accent` accents. A paint texel takes the
body slot whose `bodyKeys` brightness (`0.45 r + 0.35 g + 0.20 b` of its lit color) is nearest; a glass texel takes
the lightest neutral above a mean of `glass.glint`, the light glass color above 105 and the dark one below; a lamp texel takes
slot 15; any other texel takes the nearest color among the neutrals and accents, which every palette shares: a squared step
of brightness counts a quarter, and chromaticity in proportion to the texel's brightness (600 for a whole step at
white), so a shaded amber stays amber and a dark texel stays a dark neutral. Every palette of
the set names the same slots, so a color variant replaces the body colors and keeps the rest; a recipe whose palettes
differ after the body colors is refused. By the contract's lamp
rule, sizes 1 to 4 turn each lamp's fullest texel into a lamp texel when no texel of that lamp reached half.

### Shape solids

A set can be drawn from an authored shape: a shape recipe,
`superoutride.vehicle-shape-recipe`, saved as the vehicle's `pictures.json`, which
`npm run pictures -- <ID>` ([Development](../guide/development.md#pictures-command)) takes as it takes a model's:

```text
{format, version, yawVariants: 64, spacing: 0.008, banks?: {count: 7, degrees: 45},
 shape: {kind: "road-bike" | "formula-car" | "racing-bike", ...},
 slots: {body, neutral, glass: 2, accent}, bodyKeys: [brightness, ...],
 palettes: {name: [[r, g, b] × 14], ...}, paint: {exposure}, glass: {glint}, brakeLamp: {off: [r, g, b], on: [r, g, b]}}
```

A shape is one of three kinds, each drawn by its own maker of surfaces
([`road-bike-shapes.ts`](../../tools/graphics/road-bike-shapes.ts),
[`racing-vehicle-shapes.ts`](../../tools/graphics/racing-vehicle-shapes.ts)) about the mechanics document's axles, wheel
radii, tracks, overall width and, for a formula car, its length and height: a period road motorcycle with an
anonymous rider, a formula car, and a racing motorcycle with a tucked rider. Every part in which one vehicle of a kind
differs from another is a field of its `shape`, by name, and the maker branches on those fields alone, never on which
vehicle it draws; materials are named from the kind's own set (`black`, `dark`, `metal`, …, and for a road motorcycle
`paint`, the body, which each color replaces). The shapes are original provisional geometry, visual estimates rather
than measured drawings.

The surfaces are deterministic samples ([`procedural-vehicle-solid.ts`](../../tools/graphics/procedural-vehicle-solid.ts))
of boxes, ellipsoids, capped cylinders and wheels, a `spacing` apart, in metres about the base point, each with its
color and outward normal and classified as paint, glass, brake lamp or neither for the palette and lamp rules above. With `banks`, the
shape is banked into `count` images (odd) evenly over ±`degrees`, from leaning left to leaning right, about its
longitudinal ground line, its lowest sample put back on the road; without it, one upright image. They are drawn by the
cameras, light and palette above, by the colors the recipe gives (`slots`, `bodyKeys`, `palettes`, every palette
sharing the slots after the body's, `paint.exposure`, `glass.glint`, `brakeLamp`), written as 8-bit channels and saved
in the set as RGB555. The shape is authoring input only, never delivered or used by
vehicle physics.

### Model solids

A set can be made from a GLB model. A set made from a GLB
model keeps its recipe here and not its model (K, 2026-11-16): the model is kept off main, on K's branch
`codex/<name>-glb-source` (a draft never merged, so no merge deletes it), and the recipe names it by its SHA-256 and its
`source`, the branch, a fixed commit of it and the file's path there. `npm run pictures -- <ID> [replace]`
([Development](../guide/development.md#pictures-command)) takes this path when `pictures.json` is a model recipe: it fetches that
commit from `origin` and reads the file, or takes the file `--model` gives, and refuses a model of another SHA-256.
The saved set is the authority for its pictures; the build, the tests and CI never read a model.

The model ([`glb-model.ts`](../../tools/graphics/glb-model.ts)) is read as glTF 2.0 binary: its default scene's triangle
primitives through their nodes' transforms, each material's base color texture (PNG) and factor, and for a recipe with a
glossy finish (below) its roughness (the metallic-roughness texture's green times `roughnessFactor`) and
occlusion (the occlusion texture's red, the share of its surroundings a point sees, brought towards 1 by its
`strength`); nothing else of it is used, with its vertex normals where it gives them. Its positions, normals and
texture coordinates are read as 32-bit floats and its triangles' corners as unsigned integers; a model that gives
them otherwise (normalized integers among them) is refused, naming what it gives so. A material without such a
texture, and every material for any other recipe, has roughness 1 and occlusion 1. Its triangles are sampled evenly by
area at the recipe's spacing, the samples following the triangles' order, so the same model and recipe always make the
same solid; each sample takes its texture's base color, roughness and occlusion (the nearest texel) and its normal: the
vertex normals interpolated across its triangle, else its face's by its winding, which a mirroring node does not turn over. The recipe's axes turn the model to the vehicle's right, up and forward;
it then stands with its front axle the mechanics document's `frontAxle` ahead of the base point and its lowest sample on
the road. Its front axle is its front wheels' mean node origin (`frontWheels`), or for a model without wheel nodes a
point the recipe gives in the model's coordinates (`frontHub`). Its wheels are drawn as they stand, unless a recipe
colored by paints spins them.

**Recipe.** `superoutride.vehicle-model-recipe`, saved as the vehicle's `pictures.json`. A
recipe colors its set by roles, or by paints when it gives `paints`; both give the model, its front axle and the
spacing. By roles:

```text
{format, version, yawVariants: 64,
 model: {sha256, source: {branch, commit, path}, right: "-x", up: "+y", forward: "+z",
        frontWheels: ["wheel_FL", "wheel_FR"]},
 spacing: 0.008, colors: [entry, ...], rest: entry, shade: entry, bright: 0.9, isolatedSizes: [0, 1],
 keep: {role, toSize, shows},
 roles: [{name, when: [clause, ...], albedo: {of: "color" | "luma", times}, gloss, color: entry, dark}, ...],
 luma: [0.30, 0.59, 0.11],
 light: {main: [x, y, z], fill: [x, y, z], ambient, sky, mainWeight, fillWeight, shininess},
 hollows: {cells, widths: [metres, ...], depth, most, weight},
 steps: {sizes: [0, 1], reach, depth, share},
 palettes: {name: {entry: [r, g, b], ...}, ...}}
clause = {term, above} | {term, below} | {largest: "r" | "g" | "b"}
term   = r | g | b | value | saturation | luma | g/r   (of the base color, each channel 0–1)
```

By paints (the model's `frontHub` in place of `frontWheels` either way), with a plain finish:

```text
{format, version, yawVariants: 64,
 model: {sha256, source: {branch, commit, path}, right: "-x", up: "+y", forward: "+z", frontHub: [x, y, z]},
 spacing: 0.008, banks?: {count: 7, degrees: 60},
 paints: {colors: [[r, g, b], ...], within, lamp: [r, g, b]},
 ramps: {paints: [4, 4], grey: 6, measuredYaws: 16},
 light: {main, fill, ambient, sky, mainWeight, fillWeight, shininess}, gloss,
 wheels: [{center: [x, y, z], radius, rim, width}, ...],
 liveries: {name: [[r, g, b] for each paint], ...}, brakeLamp: {off: [r, g, b], on: [r, g, b]}}
```

or with a glossy finish, which a recipe gives by `glass` in place of `gloss`:

```text
{..., paints, glass: {color: [r, g, b], within, rough},
 ramps: {paints: [7], glass: 3, grey: 4, measuredYaws: 16},
 light: {main, fill, ambient, sky, mainWeight, fillWeight, greyGain},
 reflection: {paint: Reflection, glass: Reflection},
 glare: [{power, strength, glass}, ...], wheels, liveries, brakeLamp}
Reflection = {f0, horizon: [r, g, b], zenith: [r, g, b], haze: [r, g, b], ground: [r, g, b], fall, power}
```

**Paints.** A set colored by paints sorts its samples into groups by their base colors: a sample within `within` of
the `k`th of `paints.colors` in every channel is that paint's, one within `within` of `lamp` the brake lamp's; with a
glossy finish, one within `glass.within` of `glass.color` whose roughness is below `glass.rough` the glass's; any other
grey's. It is drawn by the shared baker's cameras, sizes and shadows, each texel of 6 by 6 camera pixels, in every bank
image, without hollows or step lines; with a plain finish it is lit by the light of the roles below, with each sample's
base color as its albedo and `gloss` as its highlight's strength, and with a glossy finish as its paragraph below gives.
A texel takes the group most of its pixels show; its color is the mean lit color of that group's pixels alone, so no
color mixes two groups. Each group's steps are measured from its pictures: at size 0, of `measuredYaws` directions
evenly spaced from the first and every bank image, the group's texels are split by brightness (`0.30 r + 0.59 g + 0.11 b`) into the
group's number of steps, `ramps.paints` for each paint, `ramps.glass` for the glass and `ramps.grey` for the greys, by
one-dimensional k-means from even quantiles; each step is the mean color of its texels. A texel takes the
step of its group whose brightness is nearest its own; a lamp texel slot 15, and up to size 4 a picture that shows no
lamp texel while one texel's pixels are at least 2 % lamp draws its fullest such texel as the lamp. No dither is drawn.
Slots 1 onward are each paint's steps, then the glass's and then the greys', each from dark to light (14 in all).

A livery gives a color for each paint; the glass, the greys and the lamp are every livery's. A livery's color that is
its paint's own key color takes the measured steps as they are, whichever livery it is in; any other color keeps each
measured step's relation to its paint: the step as `a` times the paint plus `b` of white, fitted by least squares over
the three channels, applied to the livery's color; a grey key color, whose paint and
white cannot be told apart, takes no other color. So every livery that gives a paint the same color draws it alike.

With `wheels`, each wheel is spun: the samples inside its rim, within half its width of its centre along the axle (the
vehicle's right axis), are taken out and given back as rings round the axle, a `spacing` apart in every direction,
each ring the mean color, mean roughness and mean normal of the samples it took, so spokes become a disc of concentric
greys; its occlusion is the mean of those of its samples that see more than 0.3 of their surroundings, which leaves out
the layers deep inside the wheel, or of all of them where none does. The tyre
outside the rim is round already and stays as it is. The forks, brakes and swinging arm outside the wheel's width are
not spun. With `banks`, the set has `count` bank images, an odd number, evenly over ±`degrees` from leaning left to
leaning right: the model turned about the line where it meets the road (the base point's longitudinal ground line),
rider and machine together, and its lowest sample put back on the road; without it, one.

**Glossy finish.** A glossy finish is a car's: its paint and glass mirror the sky and the road, and the
sun glares on them, by each sample's roughness, and its recesses are darkened by each sample's occlusion, both of which
the model holds. With `n_p` a sample's unit normal in the picture's axes (x right, y up, z towards the viewer), `n_w`
its unit normal in the turned vehicle's axes (y up), `v` the unit direction from it to its size's camera in those axes,
`main` and `fill` made unit, and the sample's gloss `g = (1 − roughness)²`:

```text
A = ambient + sky × (0.5 + 0.5 n_w.y)
D = mainWeight × max(0, n_p·main) + fillWeight × max(0, n_p·fill)
o = 1 on glass, else the sample's occlusion
L = clamp((A o + D √o) × k, 0, 1)                k = greyGain for the greys, else 1
c = clamp(n_w·v, 0, 1),  r.y = 2 c n_w.y − v.y   the reflected direction's height
E = horizon (1 − u) + zenith u,  u = r.y^power                         where r.y ≥ 0 (the sky)
E = haze (1 − d) + ground d,     d = clamp(−r.y / fall, 0, 1)          where r.y < 0 (the road)
F = (f0 + (1 − f0)(1 − c)^5) × g
s = max(0, n_p·h),  h the unit sum of main and (0, 0, 1)
S = Σ strength × m × s^power × g                 m = the term's glass on glass, else 1
color = clamp(base color × L × (1 − F) + E × F × o + 255 × S × o, 0, 255)
```

Glass takes `reflection.glass`, the paints and the greys `reflection.paint`. Direct light is darkened only by the
square root of the occlusion, so a recess between fins darkens while a wheel's face does not sink; the reflection and
glare are darkened by the occlusion itself. The brake lamp's samples are lit alike but drawn in slot 15.

**Roles.** A model recipe's set does not take the palette quantization of the sets above: its texels take colors by
role, the recipe's alone, and no other set's pictures change. Each sample takes the first role whose clauses its base
color passes (the last role passes every color). A texel takes the role most of its visible samples have, and its
brightness is the largest channel of those samples' mean lit color. It is drawn in its role's color, or in the shade color where its brightness is below the role's `dark` share of
the role's bright texels: the `bright` quantile of that role's texels over every direction at size 0. On the
`isolatedSizes` a texel none of whose eight neighbours shares its color takes the color most of them have. Up to size
`keep.toSize`, a picture that shows the kept role in no texel, while a texel's samples are at least `keep.shows` of it,
draws its fullest such texel in the role's color. No color between two is made and no dither is drawn. Slots 1 onward
take the recipe's `colors` in order and the remaining slots `rest`; the brake lamp, unused, is `shade`, off and on.

**Brightness.** A set colored by roles has its own brightness (K, 2026-11-16): a light fixed to the picture, not the
vehicle, over the model's smooth normals, darkened where a surface lies behind its surroundings in the picture's depth.
The shared baker's cameras, sizes and shadows are its own all the same; the other sets' light and quantization are not
used and do not change. With n a sample's unit normal in the picture's axes (x right, y up, z towards the viewer) and
`up` half its height in the vehicle's axes plus half, a sample's lit color in each channel is

```text
min(1, albedo × (ambient + sky·up + mainWeight·max(0, n·main) + fillWeight·max(0, n·fill)) × hollow
       + gloss × max(0, n·h)^shininess)
```

where h is the unit half-way direction of `main` and the view (0, 0, 1), so a recipe's `main` (of either finish) is
refused straight away from the viewer, where h does not exist; and the albedo is the base color's channels or its luma
(up to 1) for all three, times the role's `times`. `hollow` comes from the picture's depths: each texel is held as
`cells` by `cells` cells, `cells` a divisor of the 6 camera pixels a texel side holds at full size (1, 2, 3 or 6),
each the mean distance from the camera of its visible samples; for each of `widths`
(a Gaussian blur's sigma in metres at the base point, the same length at every size), a cell loses `weight ×
clamp((z − blurred z) / depth, 0, most)`, the blur counting the vehicle's cells alone (the blurred depths over the
blurred coverage). A surface deeper than its surroundings darkens; one nearer does not.

On its nearest sizes a texel lying just behind a nearer surface is shade too (K, 2026-11-16): where most of its role's
cells lie more than the recipe's step behind the nearest surface within the recipe's reach. On `steps.sizes`, a
covered cell more than `steps.depth` behind the nearest covered cell of the square `steps.reach` about it (metres at
the base point, half the square's side) is a step cell, and a texel whose role's samples lie in step cells for at least
`steps.share` of them is drawn in the shade color. The picture's outline gets no such line: cells outside the vehicle
count for nothing. The order is the roles, the shade shares, the step lines, the isolated texels, the kept role.

Each vehicle's page ([The vehicles](../vehicles/README.md)) holds its model, paints, wheels, light and liveries.

## HUD picture generator

The HUD pictures are drawn from sources saved under `content/hud-picture-sources/`: `recipes.json` and one source
`<name>.png` for each picture it names. They are production-only data, which the build does not deliver; the sources
are pictures K generated and holds the rights to. `npm run hud-tiles`
([Development](../guide/development.md#hud-tiles-command)) draws every picture and writes them into the
[text tiles](#text-tiles) in place of those they held; the same sources and recipes always give the same pictures.

**Recipes.** `superoutride.hud-picture-recipes`:

```text
{format, version,
 pictures: {<name>: {kind: "steeringWheel", rimCentre: [x, y], hubOffset: [x, y], gamma}
                  | {kind: "topBridge", centre: [x, y]}, ...}}
```

The recipes name exactly the text tiles' HUD pictures, whose frames and turning the generator follows, and hold what
differs between them; how every one is drawn is the generator's (`tools/graphics/hud-pictures.ts`). Each picture is
48 pixels square, in 15 colors and transparency: a palette of its own, shared by all its
frames and saved as RGB555. `kind` says how its source is read. Coordinates are source pixels from the top-left
corner.

**Steering wheels.** A source shows the wheel squarely from the driver, upright, on white; its rim's outer diameter,
350 mm, fills the picture. The background is the white (every channel at least 247) that a disk of
radius 4 fits in, grown back through the white it touches, so the white around the wheel, between the rim and
the spokes and in the lightening holes is cut out and thin white stitching stays. The rest, opened once, is the solid,
and its edge loses 2 pixels, which drops the light fringe; every cut-out pixel takes the color of the nearest
solid one, so filtering never mixes in white. Colors are raised to the power `gamma` (as fractions of full scale); the
rim's leather, farther than 430 from the rim centre and less saturated than 50
(the largest channel less the smallest), becomes `255 (v/255)^1.7 × 0.8`, which evens out its sheen.

The rim's outer and inner edges are measured at 1440 angles about `rimCentre`: going inward, the first solid
pixel and the first gap after it; an inner edge whose rim thickness is a quarter or more from the median is replaced
by the edges either side. A source that shows no rim there is refused. Each edge is smoothed round the circle by a Gaussian of 6 (outer) or 10 (inner)
angles and remapped radially onto the circle of its mean radius, so the rim is a perfect ring. Inside the rim the hub
is moved onto the rim centre: a point at radius r takes the source `hubOffset × (1 − r/inner radius)` away. The rim's
band is always opaque (from 3 pixels outside the inner circle to 2 inside the outer) and nothing outside the outer
circle is.

**Top bridges.** A source shows the bridge squarely from the rider, upright, on transparency; it turns about `centre`
and its width fills the picture.

**Frames.** Each frame is drawn at 10 samples a side for each pixel, read bilinearly, and reduced by a
box filter over premultiplied color; a pixel covered for at least half is opaque. A source that leaves no
frame an opaque pixel is refused, naming the source: a picture of nothing has no colors. The palette is k-means
clustering of every opaque pixel of all the picture's frames from deterministic k-means++ seeds, and each pixel takes
its nearest color. This choice is the HUD pictures' own: the sprite sources' [color rule](#candidate-palettes) is not
used here.

## HUD design sources

The fonts' and HUD parts' drawn pixels are saved as given under `content/hud-design-sources/`. They are
production-only data, which the build does not deliver; the [HUD tiles command](../guide/development.md#hud-tiles-command)
admits them and writes them into the [text tiles](#text-tiles) in place. Each JSON source names its characters or
parts and holds 64 palette slots per 8×8 tile, row by row; a character list must name the text tiles' characters in
their order, and a slot outside a source's slots does not admit. A source palette holds 16 RGB555 colors, as the text tiles save them. The
PNG files beside them are previews, which nothing reads.

| Source                      | Content                                                                                                                                                                                       |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `font-normal-patterns.json` | The normal font: `ascii`, U+0020–U+007E, and `extra`, the marks with their `codePoint`; slots 1–2                                                                                             |
| `font-ornate-patterns.json` | The ornate fonts, every character: `small` (slots 1–8), `large` with `top` and `bottom` (slots 1–9) and the SUNSET `palettes`                                                                 |
| `seg-digits.json`           | The italic segment digits 0–9, OFF and the letters L, H, G and o (each segment lit as in 8 or unlit as in OFF), each 2×3 tiles row by row (slots 1–4), and the VFD, YELLOW and RED `palettes` |
| `lamp.json`                 | The signal lamp, 2×2 tiles row by row (slots 1–15), and its OFF, RED_ON and GREEN_ON `palettes`                                                                                               |
| `arrow.json`                | The road arrow, 4×4 tiles row by row `left` and `right` (slots 1–10), and its `palette`                                                                                                       |

## Screen pictures

Screen pictures are the [tile pictures](#tile-pictures) the front end draws: the title logo, the picture of the
controls and the series images.
They are saved under `content/screen-pictures/<name>.json`, each named by its file, and delivered as authored (manifest
kind `screen-picture`); delivery admits them once (`compileScreenPictures`). `title-logo` is required and is 36×14 tiles
(288×112 pixels) and may be transparent; a series image is 40×30 tiles (the 320×240 frame) and opaque, checked where
its [series document](series-and-races.md#series-documents) or, for a series without a document yet, the
[front end selection](series-and-races.md#front-end-selection-document) names it (`seriesImage`).

`controls`, K's picture of the touch and keyboard controls, is the one [LOADING](browser.md#screens) stands on. It is
required, as the title logo is, and is 40×30 tiles (the 320×240 frame), its transparent pixels showing black; its
bottom tile row is left free for LOADING's percentage. LOADING reads it first, with the text tiles, before the rest of
the startup's files.

A series image is named by its series' ID, and an ARCADE TRIBUTE series' ID is `arcade-tribute-` and its original's ID,
as `arcade-tribute-pole-position-ii` (K, 2026-11-09). The main picture, which TITLE and FREE PLAY's rows stand on,
will be 40×30 tiles too and may be transparent: its source's alpha marks the clear parts through which the attract
demo shows (K, 2026-11-09); until it is made, the title logo placed in a picture of that size at tile column 2, row 2,
clear elsewhere, stands for it. Like a series image, it is FREE PLAY's card on the scaled plane, over the demo alone
on SELECT SERIES (K, 2026-11-19).

**Generator.** `npm run screen-pictures` ([Development](../guide/development.md#screen-pictures-command)) draws every screen
picture from production-only sources that the build does not deliver: `content/screen-picture-sources/recipes.json`
and one `<name>.png` for each picture it names. K generated the sources and holds the rights to them. The same sources
and recipes always give the same pictures.

```text
{format: "superoutride.screen-picture-recipes", version,
 pictures: {<name>: {columns, rows, fit: "fill" | "contain"}, ...}}
```

The picture is `columns`×`rows` tiles of 8×8 pixels. `fill` scales the source to the whole picture; `contain` scales it, keeping its
aspect, to fit inside the picture, centred, the rest transparent, and keeps at least one pixel each way however thin
the source is. A source that leaves the picture no opaque pixel is refused. Scaling is the area filter: each picture pixel
averages the source area it covers, its color weighted by alpha so transparent pixels lend no color, and keeps straight
alpha. A pixel whose alpha is below 128 is index 0. Each tile then keeps the 15 RGB555 colors its opaque pixels use
most (of colors used alike, the first in the tile's raster order), and each other opaque pixel takes the nearest kept
color in linear light, the mean of the channels' differences (of kept colors alike near, the most used): no color is
mixed or made, and there is no dithering. A tile's palette holds the colors its pixels take in value order, so identical tiles
share their pattern and palette, which are saved once.

| Picture                             | Source            | Recipe           |
| ----------------------------------- | ----------------- | ---------------- |
| `title-logo`                        | the logo, cut out | 36×14, `contain` |
| `clubman`                           | 4:3               | 40×30, `fill`    |
| `arcade-tribute-enduro-racer`       | 4:3               | 40×30, `fill`    |
| `arcade-tribute-super-hang-on`      | 4:3               | 40×30, `fill`    |
| `arcade-tribute-outrun`             | 4:3               | 40×30, `fill`    |
| `arcade-tribute-turbo-outrun`       | 4:3               | 40×30, `fill`    |
| `arcade-tribute-pole-position-ii`   | 4:3               | 40×30, `fill`    |
| `arcade-tribute-final-lap-2`        | 4:3               | 40×30, `fill`    |
| `arcade-tribute-top-speed`          | 4:3               | 40×30, `fill`    |
| `arcade-tribute-continental-circus` | 4:3               | 40×30, `fill`    |
| `arcade-tribute-chase-hq`           | 4:3               | 40×30, `fill`    |
| `arcade-tribute-big-run`            | 4:3               | 40×30, `fill`    |
| `arcade-tribute-cisco-heat`         | 4:3               | 40×30, `fill`    |
| `rendezvous`                        | 4:3               | 40×30, `fill`    |
| `ghost-riders`                      | 4:3               | 40×30, `fill`    |
| `controls`                          | 4:3               | 40×30, `fill`    |
