# Image assets and compilation

This document owns saved image formats and compilation. [Architecture](architecture.md) owns projection,
logical sprite extent and anchors; [Content and gameplay](content-and-gameplay.md) owns course fields/references.

## Completed sprite images

Indexed sprites and BG tiles pack two 4-bit indices per byte, high nibble first. Index zero is
transparent (BG patterns cannot use it; see below); indices 1 through 15 are opaque. Resolved palettes have exactly 16 RGB555 entries, with slot zero
unused. RGB555 zero in an opaque slot is black. Source JSON stores row-major index arrays, except the vehicle
pictures' hexadecimal rows ([Vehicle sprite sets](#vehicle-sprite-sets)).
Tile palettes begin at `paletteId << 4`; the format has no separate palette-count limit. Course images use this
format; vehicle pictures use the [vehicle sprite sets](#vehicle-sprite-sets)'s.

```text
{
  format: "superoutride.course-image", version: 10, name,
  width: W, height: H, anchorX, anchorY?,
  defaultPalette: "original",
  palettes: {original: {colors: [RGB555 integers]},
             alternate: {colors: [RGB555 integers]}},
  indices: [row-major indices],
  extend?: {left?: N, right?: N, up?: N},
  lies?: true,
  terrain?: true
}
```

An image stands on its bottom edge: its anchor is `(anchorX, H − 0.5)`, the height following from `H` alone, unless it
carries `anchorY` (texel centres, −0.5 ≤ anchorY ≤ H − 0.5), written only for a picture folding above its bottom edge:
what lies on the ground at the original's anchor, a picture whose ground painted at its foot lies below its base, a
roadside wall folding at the ground's row. A shadow keeps its own `anchorY`. The default anchor, which drawn pictures and new recipes
take, is the middle of the bottom edge, `((W − 1)/2, H − 0.5)` (`defaultSpriteAnchor`). An image is its full size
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
repeating whole names its width). The continuation is for looks alone: a solid image's body lies within its own
columns ([Sprites and environment](content-and-gameplay.md#sprites-and-environment)).
`lies` is optional and only `true`: all of the image lies on the road about its anchor, drawn in its colors where it
lies, and none of it stands ([Pictures on the road](architecture.md#pictures-on-the-road)); it is for looks alone, a picture lying on the
road no material. Neither does it cast a shadow. `terrain` is optional and only `true`: the image is the ground's own
shape, a face between two roads a conversion raised, not a thing on the ground, and casts no shadow.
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
`src/image` owns the shared image readers, saved formats, filters and codecs. The sprite editor, the sprite command and
the build consume those same TypeScript implementations. Nothing is reduced from a course image: it is its full size
alone.

The vehicle sprite set documents under `content/sprites/` hold every size of every picture; the build admits and
assembles them and generates nothing. Their library uses the same `dist/delivery/images/<sha256>.json` location as
course images; its manifest ID, `vehicles`, names no course image.
The content manifest maps the logical image name `vehicles` to its path and exact-byte SHA-256;
courses find their images by that digest ([Content and gameplay](content-and-gameplay.md#geometry-and-reference-records)).
All consumers resolve these entries through the manifest
and verify bytes before decoding. Format and version are written only inside each image file,
never in course asset references or manifest entries.
Strips have no ground image inputs.

## Tile pictures

One tile picture format serves the course sky, the series images and the title logo: 8×8 patterns of 4-bit
indices, 16-entry RGB555 palettes, and a row-major map of `columns` tiles a row in full rows, each tile binding a
pattern and a palette. Its tiles and `columns` give its height:

```text
{
  format: "superoutride.tile-picture", version: 1, name, columns,
  patterns: [{indices}], palettes,
  tiles: [[patternId,paletteId], ...]
}
```

Index 0 is transparent; a picture none of whose patterns holds index 0 is opaque and writes every pixel it covers.
A map is 1–512 tiles wide and 1–80 tiles high. `compileTilePicture` admits this document and builds the immutable
`TilePicture` reader; the reader's constructor keeps only its local invariant that every tile binds an existing pattern
and palette. Each use of the format states its own size and opacity where it admits the picture.

## Infinite tiled background

A course sky is a tile picture 80 tiles (640 pixels) high and opaque, of any width up to 512 tiles (4096 pixels); the
course compiler checks both where the course admits its sky, at the environment's `background/image`. The map is a
single infinite plane with no LOD.
The source horizon row and Section-frame yaw origin are authored; yaw and pitch scroll the map, and camera
translation has no effect. Vertically the mapping is linear: the screen horizon row
([projection](architecture.md#height-and-projection)) meets the image's horizon row, each screen row shows one
image row (`imageY = round(imageHorizonY + y - horizonY)`), and rows beyond the image's top or bottom repeat its
edge row. The pseudo projection shares the horizon row; with the body pitched, it alone scales heights above and below
that row by `cos(phi)`. Horizontally a direction of yaw `psi` lies at image x `f*(psi - yawOrigin) + cx`, so facing
`psiCam` it shows at `cx + f*(psi - psiCam)`, `f` pixels per radian; the pseudo projection meets this only at the
centre column, taking distant road and sprites down a straight road of heading `psi` toward
`cx + f*sin(psi - psiCam)`. The map repeats at its own width: a full turn spans `2*pi*f` pixels, so a map that wide
closes on itself exactly and a narrower or wider one shifts by the difference each turn. The provisional skies are 188
tiles (1504 pixels), 359 degrees at the product's 240 px. Frame changes transform yaw origin with camera yaw.

## Drawn pictures

Drawn pictures come from a deterministic production-only program ([`tools/graphics/drawn/`](../tools/graphics/drawn)):
outlined shapes in three tones of light, at most 15 colors a picture, at 40 texels per metre, standing on the middle of
their bottom edge (the default anchor). Each picture is written as a source with its recipe,
`content/sprite-sources/<name>.png` and `.json`, and imported as a course image; replacing a source with another image
of the same name and size and running its command replaces the picture without touching a course.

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
([environments](content-and-gameplay.md#sprites-and-environment)), is how long its map takes to replace the one in
force before it, the share p = (s − knot) / `transition` of the point's route station s, 0 to 1; `transition` 0
replaces it at once. The change runs along the Route, so it continues past its Section's end into a Section that begins
with the new map, and it is a function of the station alone: a still frame (the course command's renders) and a run
show the same sky at the same point, whichever way the vehicle moved.

Within a change, round(240p) of the frame's 240 lines show the new map and the rest the old. The lines are taken in
the order of their numbers' 8 bits reversed, those below 240 kept (a group of eight in the order 0, 4, 2, 6, 1, 5, 3,
7), so every share is spread evenly over the frame: 1/8, 1/4, 1/2, 3/4 and 7/8 give evenly spaced stripes, and the
shares between fill the widest gaps first. Each line shows its map by that map's own scroll, yaw and horizon, so each
sky moves as the camera turns, about its own yaw origin. Both maps keep their own palettes: no palette is rewritten
and no color mixed, as a late-1980s hardware's tile plane could.

The road's and the ground's colors change over the same interval: a Strip's color pair
([Strips](content-and-gameplay.md#strips)) mixes its old color and its new in linear light by the share at each road
row's own station, so a color is fixed to its place on the road and moves with it. A Section with pairs keeps a
second ground, its pairs at their old colors, and a row within a change mixes the two before it rounds a pixel.

A knot whose map is the same picture as the one in force changes nothing. The
[course scene](../src/view/course-scene.ts) draws the sky from the readers' `skyAt` at the point the camera follows.

## Text tiles

`content/text-tiles/default.json` uses `superoutride.text-tiles` version 1, the tile picture's pattern and
palette fields without a tile arrangement:

```text
{format: "superoutride.text-tiles", version: 1, name, patterns: [{indices}], palettes}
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
are drawn by the HUD tiles command ([Development](development.md#hud-tiles-command)), which writes them in place:

- A meter cell is 4 pixels high with 2 pixels clear above and below; `METER_a_b` serves a meter filled from the left
  with its cut part (slot 4) at the fill's end, and `METER_RIGHT_k` a meter filled from the right.
- The tachometer ([tachometer](../src/image/tachometer.ts)) is 26 italic bars over 10×3 tiles (80×24 pixels),
  standing on the bottom row: bar `i` (0–25) is `h(i) = 4 + round(20*(i/25)^2)` pixels high, and its pixel at height
  `k` (0 at the bottom) occupies columns `3i + floor(k/8)` and `3i + 1 + floor(k/8)`, a lean of one pixel per 8 rows
  whose right edge reaches pixel 79. A tile holds at most two colors, the first in slots 1–7 and the second in 8–14:
  each color's lit ramp `L0..L4`, dark to light, and its unlit `U0` and `U1`. With band `b = min(3, floor(k*4/24))`
  a lit pixel in a bar's left column is `L[b+1]` (`L3` at `b = 3`) and in its right column `L[b]` (`L2` at
  `b = 3`), a bar's top pixel is `L4` in both, and unlit the left column is `U0` and the right `U1`. Only the 19 of
  the 30 tiles that hold part of a bar have patterns: one for each state they reach (the number of their bars lit and
  where the color split falls among them, with fuel cut latched or not), identical patterns saved once, tile by tile
  in order of first use, so the HUD finds a state's pattern by the same rule.
- The tire gauge ([tire gauge](../src/image/tire-gauge.ts)) is 16×24 pixels over 2×3 tiles, the author's figure of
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

Decoded inputs are straight-alpha 8-bit sRGB pixels and this normalization recipe, which the
[import](#sprite-operations) makes from a saved sprite recipe:

```text
{
  format: "superoutride.sprite-source", version: 4, name,
  crop: {x,y,width,height}, widthMeters,
  anchor: {x, y?}, paletteRgb555
}
```

The crop is an integer rectangle inside the source. `widthMeters` calibrates the entire crop,
including transparency. Master width is `round(widthMeters*40)`, positive ties upward, at least one;
actual width is that integer divided by 40. The uniform scale is master width/crop width. Master
height is the ceiling of scaled crop height, with transparent fractional-row padding.

The source anchor is an original-image texel-center coordinate across and, with `y`, down, each mapping by pixel edges
to `(sourceAnchor+0.5-cropOrigin)*scale-0.5`: `x` to the master's `anchorX` and `y` to its `anchorY`, the ground row.
Without `y` the master stands on its bottom edge. Fractional/outside anchors are valid.
Exact overlap-area integration applies to reduction and enlargement. Straight alpha weights opaque color before the
common binary coverage threshold. The supplied palette has 16 slots, including unused slot zero. Output is the
image's full size.

Wrong/missing fields, invalid palettes, crops, anchors or metric values fail before output.
Source limits are 16777216 decoded pixels and `imageMasterTexels` master texels ([Numeric and resource domains](content-and-gameplay.md#numeric-and-resource-domains)). PNG input is at most 32 MiB
with 8-bit channels. The shared PNG adapter checks signature, dimensions, chunk bounds and CRC and
rejects animation. The input color space is sRGB; embedded metadata does not request color conversion.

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

The sprite operations are functions over the content store, free of Node and the DOM; the sprite editor's Sprites
module ([Development](development.md#sprite-editor)) and the sprite command (`npm run sprite`) call them. Each reads
documents and returns new ones, which the caller saves as one edit. They make course images; vehicle pictures come from
their own generator ([Vehicle sprite sets](#vehicle-sprite-sets)).

**Sources and recipes.** A source image and its recipe are production-only data: `content/sprite-sources/<name>.png`
(the PNG's own bytes) and `content/sprite-sources/<name>.json`. The build delivers neither; the authored files are
published with each build, so the sprite editor reopens them. The master's name is `<name>`. The recipe is
`superoutride.sprite-recipe` version 6:

```text
{format, version, crop: {x,y,width,height}, widthMeters, anchor: {x, y?},
 mask: [{x,y,width,height,hidden}, ...], palettes: {name: [rgb555, ...], ...} | null,
 dither?: "none" | "ordered" | "diffusion", mirror?: true,
 basedOn?: [{image, bodySha256, transform: {scale, x, y},
            placement?: {image, palette, across, up, moved: {x, y}}}, ...],
 bakedSha256?: "<hex>"}
```

The fields marked `?` may be omitted, which means a recipe without them. `anchor.y` is the ground row in source
texel-centre coordinates; `dither` chooses the nearest colors (`none`), an ordered 4×4 Bayer dither or error diffusion;
`mirror: true` also writes `<name>-mirrored`, the picture reflected. `basedOn` lists the pieces a product picture is based on, at least one: a picture made from one
original lists that one, a baked picture each piece. A piece names an original picture, the SHA-256 of its body PNG
(its whole master) and the map of a source pixel p to the original body's `scale·p + (x, y)`. A
baked piece also keeps `placement`, its placement before baking, which Revert picture puts back: the picture it showed
(original or product), its palette, its lateral (`across`) and ground offset (`up`) from the baked placement's in
metres, and how far K moved it in texels (`moved`). A baked recipe, and only one, names `bakedSha256`, the SHA-256 of
the PNG baking wrote: a baked picture whose PNG has another digest has been redrawn. Import never reads `basedOn` or
`bakedSha256`. `recipeOriginal` gives the one piece of
a picture made from one original, and the helpers below that follow a picture to its original take that piece.

A new recipe's anchor is the source's default, its middle, `(W − 1)/2` for a source `W` wide (`defaultSpriteAnchor`);
the picture stands on its crop's bottom edge. `mask` rectangles are applied in order: a hidden pixel keeps its color and
takes alpha zero, and a shown one gets its source alpha back. `palettes` names one or more palettes of 16 slots: the
first is the default, which the source is normalized with, and the others color the same slots otherwise. Null
chooses one, `original`, of 15 colors by the color rule ([Candidate palettes](#candidate-palettes)) on each import.

**Import.** The masked source is normalized as [External source normalization](#external-source-normalization)
describes, with the recipe's default palette, and carries every named palette of the recipe. Its anchor maps by pixel
edges, `anchor.y` to the master's `anchorY`. With `dither` `ordered` or `diffusion`, the master's slots are chosen
from the same samples by `quantizeSpriteSamples` (a 4×4 Bayer offset in linear light, or Floyd–Steinberg error
diffusion between opaque texels) in place of the nearest slot. The game casts its shadow
([Board shadows](architecture.md#board-shadows)). It is written as its named
file, `content/images/<name>.json` with the master in the saved layout, `<name>`
being the source's name, and with `mirror` also as `<name>-mirrored` (`mirrorSprite`: the picture
reflected); it replaces an image of that name, so every course naming it shows the
new image. A source's name is letters, digits, `-` and `_`, from a letter or digit, and never ends in `-mirrored`,
which names a reflection alone (`spriteSourceNameFault`): so each image has one source that writes it, and an import
that no longer mirrors removes the reflection it made. Every way a source is made or imported (the editors, the
sprite command, applying an archive) admits its name by that rule before anything is written. Naming it in a course is the course's edit. Every course image with a source under `sprite-sources/` is
that source's import, byte for byte: a change to the import or to a source imports its images again in the same
change, and the sprite command's check ([Development](development.md#workbench)) fails naming each image that is not.

**Product picture helpers.** Seven functions serve the making of a product picture; import calls none of them.

- `registerSpriteSource` fits a PNG's outline (alpha 128 or more) to a reference frame's by translation and uniform
  scale alone: from the opaque bounds it searches with decreasing steps (8 to 0.25 texels, the scale within 0.6 to 1.4
  of the bounds' fit) for the greatest overlap, a heuristic rather than a proof of a global optimum. Its transform maps
  a PNG pixel p to the frame's `scale·p + (x, y)`, as a piece's `transform` does. It measures the result by the
  area-filtered coverage of the whole transformed PNG, pixels outside the frame included: the outline IoU (marked for
  review below 0.9, `REGISTRATION_IOU_LIMIT`) and the displacement of the left, right and bottom edges in texels. It
  clips nothing.
- `alternateSpritePalettes` makes a product picture's palettes from its original's, under the original's names and the
  default first. Each product texel centre finds its original body texel through the crop and its piece's `transform`
  (`basedOnPosition`); each product slot takes the original slot most often under it (the lowest on a tie, slot 1 where
  none is); an alternate color is the product color times that slot's default-to-alternate ratio in linear light per
  channel, clamped before RGB555, or the original's alternate channel where its default channel is near black.
- `reduceSpriteSource` keeps a PNG at its saved size: only the recipe's crop, reduced to twice its master's width
  (`SAVED_SOURCE_TEXELS`, never enlarged) by the linear-light area mean of straight-alpha pixels, as normalization
  samples. The recipe follows (its crop the whole reduced PNG, its anchor mapped by pixel edges, each piece's `transform`
  composed with the reduction). Every change of a product picture's source moves its pieces' transforms by one rule,
  `composePieceTransform`: the old map after the map of a new pixel to the old source's. A recipe with a mask is refused. `sourceLowResolution` says when a saved PNG holds
  fewer than two pixels across each master texel.
- `spriteLayers` gives a picture's body and its shadow frame. The body is the whole master, an original's as any other
  picture's: road data keeps a body pixel within a ground shadow's rows in the body (and puts it in the shadow frame
  too), and the game draws the shadow first and the body over it, so nothing the master holds is taken from it.
- `spriteBodyPng` writes an original picture's body, its whole master (`spriteLayers`), in its default
  palette as an 8-bit indexed PNG whose image data is in stored deflate blocks (`indexedPng`), so the same body gives
  the same bytes in Node and the browser. A piece's `bodySha256` is that PNG's SHA-256, and a product picture whose saved
  PNG has that digest is its original not yet redrawn.
- A recipe places its master on its source by one map, `masterMapping` in `sprite-source-compiler.ts`: the master's
  width (40 texels a metre) and rows (`spriteMasterHeight`, the crop's aspect kept, a fractional last row padded), the
  source pixels across a texel, and, by pixel edges, a master texel's centre on the source, a source pixel's centre in
  the master, and the affine map from master to source. Normalization's base point and extent, `masterAnchor` (the base
  point in master texels; without `anchor.y`, the last row), `withMasterAnchor` (the recipe with its base point at a
  master texel), registration, the pieces' positions, baking and the comparison all use it.
- `placedOriginalBody` places an original body in a product master's frame: each master texel takes the body's slot
  under its centre through its piece's `transform` after `masterMapping` (`piecePosition`'s map, worked out once for
  each row and column), 0 outside the body. It is what the product shows at the recipe's scale
  and anchor until it is redrawn. `placedOriginalPieces` does so for a baked picture's pieces, each through its own
  `transform` (`piecePosition`), a later piece over an earlier one, and says each texel's piece and slot. `outlineIoU`
  compares two frames of one extent: the texels opaque in both over those opaque in either.
- `originalProductSource` makes the product picture first made from an original, looking as the original does: its
  body PNG (`spriteBodyPng`) and a recipe importing the whole PNG at one texel a pixel with the original's anchor, its
  palettes under their names (the default first), `mirror` when asked
  and `basedOn` one piece, the original with the PNG's digest and the identity transform. Each of the 24 original pictures
  ENDURO RACER's product course still used when it was removed (K, 2026-11-06) imported so to its original's body,
  texel for texel and color for color.
- `registeredProductSource` makes K's PNG a product picture's source. It registers the PNG to picture 3, the original
  body (or a baked picture's pieces' bodies) as the recipe places it at the master's extent and base point. The recipe takes the crop of that extent in
  the PNG (whole pixels about the registration, padded with transparency past the PNG), the master's width and base
  point, `palettes: null` for the caller to choose once, and each piece's `transform` composed through the old recipe. The
  source is kept at its saved size (`reduceSpriteSource`), and the base point is rounded to a billionth of a pixel
  without leaving the master's frame. Re-registering the six redrawn samples' saved PNGs gives each master its size and
  base point again, its outline IoU against the saved image from 0.907 to 1.000.

**Generation input.** `generationInput` makes a picture's input and guide for K's generation: its frame in its colors
enlarged by nearest neighbour by the whole factor nearest to 1024 px on its longer side (`GENERATION_INPUT_SIZE`), and
the same with the ground row, the base point and the collision lines drawn over it. `GENERATION_PROMPT` is the default
prompt: keep every existing part, thin ones included, and the pose; draw no background, ground or shadow; keep the
whole object in frame on a transparent background. `generationPrompt` adds K's note. `encodeSpritePng` writes an
image as an 8-bit RGBA PNG with the same pinned pngjs.

**Baking rules.** Four functions serve baking pieces into one picture ([NEXT](NEXT.md)'s Baking); the editor alone
calls them.

- `composePieces` composes pieces as the product draws them at size 0 on a frame where the pieces' common reference
  falls on a whole pixel. Each piece's frame goes at the pixel `drawScaledSprite` puts it on (its edge at
  `ceil(edge − 0.5)`, its base point at its lateral, ground offset and K's move), in its palette's colors. A later
  piece is drawn over an earlier one, as the renderer draws pictures at one depth. Each texel says which piece and slot
  it shows. The base point is by default the middle of the outer edges across and the lowest piece's ground row, moved
  by K's whole texels, and its lateral and ground offset are those at which the composition's texels fall where the
  pieces' do.
  ENDURO RACER's start, goal and checkpoint banners composed so equalled their three pieces drawn apart by
  `drawScaledSprite`, pixel for pixel, while its course placed them as pieces (until NM-15b joined them).
- `alignBakePieces` (`sprite-bake-align.ts`) moves pieces where their seams match best (K, 2026-11-03), from where the
  original places them. The piece with the largest frame stays; its neighbours (frames overlapping, or within 4 texels
  across or up of each other while overlapping the other way) are placed from it outward, each at the move within 4
  texels across and up whose seams with the pieces placed already differ least; while that best position lies on the
  search's edge the search widens a texel at a time, up to 8 (`ALIGN_MAX_REACH`), and a best still on the edge is said
  so. A piece whose best position differs more than 0.4 (`ALIGN_MATCH_LIMIT`) has no matching seam and stays where
  the original places it, as does a piece whose seams are never judged; the pieces placed after either compare against
  it only when it is all they meet, and Align pieces names both. A seam is judged as it is drawn, a
  later piece over an earlier one: the mean linear-light distance of the texels side by side or one above the other of
  which one shows the one piece and the other the other, so a frame's clear margin and what a later piece covers are
  not compared. A position judged by fewer than 10 such pairs is not chosen, and the smaller move wins a tie. A piece
  no neighbour reaches does not move. On ENDURO RACER's banners, while its course placed them as pieces (their pieces'
  pictures `enduror-110a4`, `11108`, `10744` and the others went with NM-15b), it moved the checkpoint banner's middle
  piece 2 texels left and 2 up and its right piece 3 left and 1 down, and the start banner's middle piece 1 right and
  its right piece 2; their seams differed 0.012 to 0.231 after aligning, and the goal's poles, 0.57 or more from its
  banner wherever they stood, stayed.
- `bakedPieceTransform` gives a baked piece's map from a composition pixel to its original's body: an original piece's
  is its frame's offset; a product piece's goes on through its recipe's map to its one original; a product picture's
  reflection reaches that original's reflection, an original of its own, through the reflected map.
- `alternatePiecePalettes` makes a baked picture's palettes once from its master's colors, one for each combination of
  the pieces' palettes, named by joining the pieces' palette names with `+` (`p045+p046`), the composed combination
  first. No piece's palette name holds `+` (a placement so colored, a baked picture's combination, is no piece), so a name is
  one combination of its pieces' palettes (`combinationName`, `combinationPalettes` in `course-bake.ts`). Each product slot takes the piece and slot most often under it, and another combination recolors it as that
  slot's color in its piece's base palette becomes the combination's (`recolorSpriteColor`, the step
  `alternateSpritePalettes` takes for one original). On a one-piece picture it gives what `alternateSpritePalettes`
  gives.

## Course image sources

Each image a course names receives explicit `{name,bytes:Uint8Array}` input: valid UTF-8 JSON for the sprite or tile
picture format. Admission works out each image's SHA-256 from its bytes and decodes each name once into an immutable
reader, a `SpriteAsset` or a tile picture; Section membership resolves to those, and rendering borrows them without
decoding. Delivery checks the bytes against the manifest digest before they reach admission.

Course image admission uses the single [document resource table](content-and-gameplay.md#numeric-and-resource-domains)
for the image count, per-image bytes/texels and aggregate bytes/texels. Missing, duplicate, unused, corrupt or
malformed inputs fail. Asset diagnostics contain `kind:"asset"`, code, the image's name and the supplied input
index where applicable; an invalid image also carries the JSON
Pointer `path` of its failure inside that image; independent failures follow declaration order.
Failure publishes no graph. The compiled course holds only the readers; build tools that read a saved image read the
admitted, frozen saved document alongside its reader instead of admitting it again.

## Saved course appearance

Background bindings use tile maps and sprites their full-size pictures. Ground contains direct RGB555
colors or transparency and saved Strip constructs, not image references. The course compiler expands
the constructs and builds private numeric fields; these are not image assets or serialized payloads.
[Content and gameplay](content-and-gameplay.md#sprites-and-environment) owns the saved fields;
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
any picture. A camera looking back along the road ([Architecture](architecture.md#a-camera-looking-back))
reads the road on a reversed ruler, and two separate properties follow. First, as that ruler's consequence and no
rule of a board's, every picture without its own image for each direction, standing or lying (a course image, a tire
puff, an explosion, a strip lying on the road), is read flipped and so continuing sideways the other way (`mirrored`); a
picture with an image for each direction, a vehicle's, is chosen by the direction rule above, its depth on the reversed
ruler, so that a vehicle off to one side of a camera looking back shows that side's flank as it truly would, and the
front of a vehicle is its own picture; a bike's bank is its yaw image's own, and so is a vehicle's shadow. Second, a standing board seen from behind shows its back at half brightness, its palettes
halved once by the one half-brightness operation of RGB555 (`halfBright`); a picture lying on the ground keeps its
brightness.

## Vehicle sprite sets

Each vehicle sprite set is authored as one document, `content/sprites/<set>.json`, using
`superoutride.vehicle-sprite-set` version 3. The set's name is its file name without `.json`; the document carries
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

Admission ([`vehicle-sprite-library.ts`](../src/vehicle/vehicle-sprite-library.ts)) checks each set once, by its own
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

A generated set is made from its recipe, `content/vehicle-picture-sources/<set>.json`, by one command: `golf-gti-16v`
from four views ([Vehicle picture generator](#vehicle-picture-generator)), `testarossa`, `rx-7-turbo-ii-1987`, `porsche-959-1987`, `porsche-928-s4-1987`, `911-turbo-3-3-1986`, `ferrari-f40-1988`, `turbo-esprit-1984`, `countach-5000-qv-1985`, `ferrari-gto-1984`, `volkswagen-beetle-1500-1968`, `ford-f-150-1975`, `corvette-c3-1970`, `ford-f-700-1980`, `chevrolet-nova-1975`, `chevrolet-nova-police-1975`, `bmw-325i-convertible-1987`, `nissan-300zx-turbo-1984`, `nissan-300zx-turbo-police-1984`, `ford-econoline-e-150-1983`, `morris-850-1960`, `ford-cargo-cf-6000-1986`, `suzuki-sj-410-pick-up-1983`, `mercedes-benz-240d-1977`, `jeep-wrangler-1987`, `ford-ltd-country-squire-1979`, `toyota-supra-turbo-1987`, `cadillac-sedan-deville-1980`, `cadillac-sedan-deville-police-1980`, `pontiac-firebird-trans-am-1979`, `corvette-c4-1984`, `bmw-m3-1987`, `aston-martin-v8-vantage-1987`, `mclaren-m23-pp-spec`, `nsr500-1984` and
`xr600r-1985` from models
([Model solids](#model-solids)), and `cb900f-1981`, `gsx1100sz`, `gpz900r-a1`, `gsx-r750-1985`, `vmax1200-1985`,
`yzr500-0w98`, `mclaren-mp4-4`, `ferrari-640` and `lotus-79-special` from shapes ([Shape solids](#shape-solids)). The
other sets are provisional, made once outside the generator from nothing the repository keeps, and stand until
generated sets replace them: `vfr750r`, rendered from a 3D model of the machine with its rider
([Vehicle picture generator](#vehicle-picture-generator) describes it), and the rest, one per vehicle, named by its id in
lower case with `_` as `-` (`px200e-arcobaleno`): drawn by code, original, for an earlier camera, and converted
mechanically. These last sets' size `k` is the reduction at
octave `k` of a full-size picture whose anchor sits at the vehicle's base point (where a camera 1.75 m up and 6 m
behind its ground line sees half the vehicle's width behind it), each reduced texel taking the set slot nearest its
mixture's color in every color and lamp state; their shadows are the vehicle's overall length by width rectangle seen
by each size's contract camera. Cars have 48 yaw images (7.5° apart); motorcycles 48 yaw by 5 bank images
(`bankDegrees` 60). Their body is slots 1–3, one color from the highlight to the shade, which each color replaces; the
brake lamp's off and on colors are 13379 and 31974.

### Vehicle sprite index

The content build derives one vehicle sprite index from the sets it has admitted (manifest `vehicle-sprite-index`, ID
`sprites`, `superoutride.vehicle-sprite-index` version 1): `{format, version, sets: [{id, colors, bankVariants}]}`, each
set's facts (`VehicleSpriteSetFacts`) in the order the build read them: its name, its color names in declaration order
and its bank count. The sets are its only source, so a set and its entry always agree. Admission
([`vehicle-sprite-index.ts`](../src/content/vehicle-sprite-index.ts)) requires every delivered set indexed once and no
other, 1 to 8 colors, each named once, and a whole bank count of at least 1. Vehicles, series and runs read a set's
facts from the index; only what draws a vehicle reads the set.

## Vehicle picture generator

A generated set is made from four views of the vehicle and a recipe, saved under `content/vehicle-picture-sources/`:
`<set>.json` and the views `<set>-front.png`, `<set>-side.png`, `<set>-rear.png` and `<set>-top.png`. They are
production-only data, which the build does not deliver. `npm run pictures -- <set>`
([Development](development.md#pictures-command)) writes the set, `content/sprites/<set>.json`; the same sources, vehicle
mechanics document and camera definition always give the same file.

A solid made from outlines alone cannot hold what no outline shows (a hollow between two crests, a crowned roof, a
rounded shoulder), and a view cannot say what is paint where its color does not. The recipe states those things, found
by comparing the pictures with photographs of the vehicle, and is their one record. A saved set is the authority for
its vehicle's pictures, and the command replaces a saved set only when told to.

**Views.** Each view shows the whole vehicle squarely, without perspective or from far enough to have little: the side
view with the nose to the left and the tyres on the road, the top view with the nose to the left, the front and rear
views upright. The background is either near-white (`background: "white"`: pixels within 45 of white, summed over the
channels, joined to the picture's border) or transparent (`"alpha"`: alpha below 128); the vehicle is the largest part
that is not background. A view taken against anything else is cut out before it is saved; the command refuses a
`white` view whose border shows no white. The views need not share a scale or agree exactly: the mechanics document is the one
authority for the vehicle's dimensions, and each view is fitted to it.

**Recipe.** `superoutride.vehicle-picture-recipe` version 1; rows and columns are pixel-centre coordinates of the named
view, stations and heights are metres in vehicle coordinates (origin at the base point, z forward, y up):

```text
{format, version, vehicle: "GOLF_GTI_16V", yawVariants: 64, background: "white" | "alpha",
 side:  {road, roof, frontEnd, rearEnd, frontWheel, rearWheel, frontOverhangShare},
 top:   {centre, width, frontEnd, rearEnd, ties: [[sideColumn, topColumn], ...]},
 front: {centre, width, road, roof},
 rear:  {centre, width, road, roof, undersideFromFront},
 outlines: {rearUntil, frontFrom},
 mirrors: {from, to, low, high, outside},
 glass: {above, from, to, glint},
 marks: [{view: "side" | "top" | "front" | "rear", kind: "glass" | "brakeLamp" | "trim" | "paint", polygon: [[x, y], ...]}, ...],
 surface: {stations: [z, ...], across: [x, ...], heights: [[y, ...], ...]},
 paint: {color: [r, g, b], tolerance, brightness, exposure, shade},
 slots: {body, neutral, glass: 2, accent}, bodyKeys: [brightness, ...],
 palettes: {red: [[r, g, b] × 14], yellow: [...], white: [...], black: [...]}, brakeLamp: {off: [r, g, b], on: [r, g, b]}}
```

`vehicle` names the vehicle whose mechanics document (the one its listing names) gives the overall length, width and height,
axle distances from the centre of mass and wheel radii the solid takes. Colors are written as 8-bit channels and saved
in the set as RGB555.

**Fit.** Heights follow each view's `road` and `roof` rows and the overall height; widths follow `width`, the overall
width in that view's pixels, about `centre`. Stations follow the side view: its wheel centres stand at the axles and
its ends at the overall length, the two overhangs sharing what the axles leave by `frontOverhangShare`. The view is
stretched between those marks only; within 1.12 wheel radii of a hub it keeps the height's scale, so a wheel stays
round. The top view's ends stand at the same stations, and each tie names a column of the side view and the top-view
column showing the same station (the base of the windscreen, the roof's ends).

**Solid.** The solid is the space every outline allows, on a 1 cm grid whose cells hold the share of them the solid
fills: the share the side outline covers, the share the top outline covers (each outline averaged over about one
cell, so a gentle slope is smooth rather than stepped), and all or nothing by a facing outline that passes from the rear view's to the front view's between the stations
`rearUntil` and `frontFrom` (their signed distances blended by a smooth step). Outlines are made symmetric about the
centre line. Below `undersideFromFront` the rear outline is no wider than the front's, which removes a floor shadow in
a rear view. Parts of a facing outline thinner than a 9 cm disk whose mean height lies between `low` and `high` and
whose mean distance from the centre line exceeds `outside` are mirrors: both facing outlines lose them, and the front
view's are added back at the stations between `from` and `to` where the top view stands 4 cm proud of the body's
median half width there (taken from 0.7 m behind `from`); at those stations the body's top outline runs straight
between the stations either side.

`surface` is the upper surface where no outline shows it: a net of heights in metres, `heights[station][across]`, at
`stations` falling from the nose to the tail and distances `across` rising from the centre line. The solid's top
reaches no higher than the net, read linearly between its knots; beyond its stations and distances the outlines alone
shape the solid, and a set without corrections has an empty net. The solid's edges are rounded by a Gaussian of 2.5 cm,
which keeps the tyres on the road.

**Colors.** A surface point takes each view's color in proportion to the fourth power of how squarely it faces that
view (the side view for both sides, the front view for surfaces facing forward, the rear view for those facing back,
the top view for those facing up), where the view shows the vehicle at least 3 pixels inside its outline and sees the
point: a view colors nothing deeper than 3 cm behind the solid's outermost surface in its direction, so what stands
over or before a surface is not painted onto it. A point no view colors is dark, and so
are surfaces facing the road from below the tyres' tops. Inside
0.70 of each tyre's radius the side view is smeared about the hub, so wheels are drawn turning.

A view shows paint where it is at least `paint.brightness` bright (its largest channel) and its chromaticity (each
channel over their sum) lies within `paint.tolerance` of `paint.color`'s; each view's paint is then closed over gaps
up to 1.6 cm wide, so a shut line, a handle or a script is drawn with its panel. A surface is paint when the views
coloring it show paint for at least half their weight, wheels excepted; glass when it is darker than 75, above
`glass.above` and between the stations `glass.from` and `glass.to`. `marks` say what a place is whatever its color:
inside a mark's polygon, of its view's pixels, a surface that view colors most is glass, trim (anything that is not
paint: a headlamp, a bright moulding), paint of the recipe's color (where the view shows something standing before the
paint), or a brake lamp when it also lies within 0.4 m of the tail. Marks other than brake lamps are set in their
view's paint before it closes. Paint keeps the share `paint.shade` of its views' color and takes the rest from
`paint.color`: a view shows paint with the light of the place it was taken in, and a paint whose views are mostly
reflections (a silver) is better lit by the generator alone.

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

The generator's fixed values are author values, neither derived from a model nor recipe fields: a mirror part covers
more than 40 cells (40 cm²) of a facing outline; the wheels are the solid within 0.37 m of the body's side and within 1.05
tyre radii of a hub; the underside faces the road with a normal
below −0.55 in height; a lamp shows when it fills at least 2 % of a texel (`LAMP_SHOWS`); and the light's sun
direction, gloss and sky values ([`vehicle-pictures.ts`](../tools/graphics/vehicle-pictures.ts)).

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

GOLF GTI 16V's saved set is the command's output for its recipe: red, white, black and silver. Its front and rear views are fitted to the side view's lamps and bumpers rather than to their roofs, which those views show from a little above; its marks give the rear window, the mirrors, the headlamps, foglamps and indicators, the tail lamps' amber and white sections, their lower red sections as brake lamps, and the number plates as paint; its surface is empty. Its red's two lightest steps are redder than the other sets', its middle neutral lighter, so that its silver wheels read as silver, and its red accent darker, so that a texel mixing paint with black trim stays dark in every color. VFR750R's saved set is provisional (above), rendered from a 3D model of the machine with its rider rather than by this generator: the model reduced to 200,000 triangles with its two wheels and its rider as separate parts, scaled uniformly so that its hubs stand at the mechanics document's axles, and drawn by each size's contract camera at 64 yaw by 7 bank images (`bankDegrees` 60), turned about the line where its tyres meet the road, under a sky above a darker road and a sun high, ahead and to the right, its wheels blurred over a turn. Its 14 colors are five greys (slots 1–5) and three paint ramps of three steps from light to dark (slots 6–8, 9–11 and 12–14), which take the model's red, white and navy paint, the rider's leathers and helmet included, lit as one flat paint; everything else takes the nearest grey, and the tail lamps' lenses the brake lamp. Its palettes replace the three ramps: tricolor is the real tricolour (red, white, navy), red is red with white and black, blue is blue with yellow and white, and black is black with orange and grey. The model, its classification and the bake lie outside the command and are not saved here. The reference photographs and screenshots used to judge a set are not saved here.

### Shape solids

A set can be drawn from an authored shape, the second source beside four views and before models: a shape recipe,
`superoutride.vehicle-shape-recipe` version 1, saved as `content/vehicle-picture-sources/<set>.json`, which
`npm run pictures -- <set>` ([Development](development.md#pictures-command)) takes as it takes the others:

```text
{format, version, vehicle: "GSX_R750_1985", yawVariants: 64, spacing: 0.008, banks?: {count: 7, degrees: 45},
 shape: {kind: "road-bike" | "formula-car" | "racing-bike", ...},
 slots: {body, neutral, glass: 2, accent}, bodyKeys: [brightness, ...],
 palettes: {name: [[r, g, b] × 14], ...}, paint: {exposure}, glass: {glint}, brakeLamp: {off: [r, g, b], on: [r, g, b]}}
```

A shape is one of three kinds, each drawn by its own maker of surfaces
([`road-bike-shapes.ts`](../tools/graphics/road-bike-shapes.ts),
[`racing-vehicle-shapes.ts`](../tools/graphics/racing-vehicle-shapes.ts)) about the mechanics document's axles, wheel
radii, tracks, overall width and, for a formula car, its length and height: a period road motorcycle with an
anonymous rider, a formula car, and a racing motorcycle with a tucked rider. Every part in which one vehicle of a kind
differs from another is a field of its `shape`, by name, and the maker branches on those fields alone, never on which
vehicle it draws; materials are named from the kind's own set (`black`, `dark`, `metal`, …, and for a road motorcycle
`paint`, the body, which each color replaces). The shapes are original provisional geometry, visual estimates rather
than measured drawings.

The surfaces are deterministic samples ([`procedural-vehicle-solid.ts`](../tools/graphics/procedural-vehicle-solid.ts))
of boxes, ellipsoids, capped cylinders and wheels, a `spacing` apart, in metres about the base point, each with its
color and outward normal and classified as paint, glass, brake lamp or neither for the palette and lamp rules above. With `banks`, the
shape is banked into `count` images (odd) evenly over ±`degrees`, from leaning left to leaning right, about its
longitudinal ground line, its lowest sample put back on the road; without it, one upright image. They are drawn by the
same cameras, sizes, light, palette quantization, anchors and shadows as a four-view solid, by the colors the recipe
gives as a four-view recipe gives them (`slots`, `bodyKeys`, `palettes`, every palette sharing the slots after the
body's, `paint.exposure`, `glass.glint`, `brakeLamp`). The shape is authoring input only, never delivered or used by
vehicle physics.

### Model solids

A set can be made from a GLB model, the third source beside four views and procedural shapes. A set made from a GLB
model keeps its recipe here and not its model (K, 2026-11-16): the model is kept off main, on K's branch
`codex/<name>-glb-source` (a draft never merged, so no merge deletes it), and the recipe names it by its SHA-256 and its
`source`, the branch, a fixed commit of it and the file's path there. `npm run pictures -- <set> [replace]`
([Development](development.md#pictures-command)) takes this path when `<set>.json` is a model recipe: it fetches that
commit from `origin` and reads the file, or takes the file `--model` gives, and refuses a model of another SHA-256.
The saved set is the authority for its pictures; the build, the tests and CI never read a model.

The model ([`glb-model.ts`](../tools/graphics/glb-model.ts)) is read as glTF 2.0 binary: its default scene's triangle
primitives through their nodes' transforms, each material's base color texture (PNG) and factor, and for a recipe with a
glossy finish (below) its roughness (the metallic-roughness texture's green times `roughnessFactor`) and
occlusion (the occlusion texture's red, the share of its surroundings a point sees, brought towards 1 by its
`strength`); nothing else of it is used, with its vertex normals where it gives them. Its positions, normals and
texture coordinates are read as 32-bit floats and its triangles' corners as unsigned integers; a model that gives
them otherwise (normalized integers among them) is refused, naming what it gives so. A material without such a
texture, and every material for any other recipe, has roughness 1 and occlusion 1. Its triangles are sampled evenly by
area at the recipe's spacing, the samples following the triangles' order, so the same model and recipe always make the
same solid; each sample takes its texture's base color, roughness and occlusion (the nearest texel) and its normal: the
vertex normals interpolated across its triangle, else its face's by its winding. The recipe's axes turn the model to the vehicle's right, up and forward;
it then stands with its front axle the mechanics document's `frontAxle` ahead of the base point and its lowest sample on
the road. Its front axle is its front wheels' mean node origin (`frontWheels`), or for a model without wheel nodes a
point the recipe gives in the model's coordinates (`frontHub`). Its wheels are drawn as they stand, unless a recipe
colored by paints spins them.

**Recipe.** `superoutride.vehicle-model-recipe` version 2, saved as `content/vehicle-picture-sources/<set>.json`. A
recipe colors its set by roles, or by paints when it gives `paints`; both give the model, its front axle and the
spacing. By roles:

```text
{format, version, vehicle: "MCLAREN_M23_PP_SPEC", yawVariants: 64,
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
{format, version, vehicle: "NSR500_1984", yawVariants: 64,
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
the three channels, applied to the livery's color. So every livery that gives a paint the same color draws it alike.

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

**The McLaren M23 ARCADE SPEC.** Its pictures alone are in eight colors, each channel off or on (K, 2026-11-16): a white
body, a second color, a helmet, cyan for its windscreen and its machinery, and black; its four liveries are white with
blue, red, green and yellow, each helmet another car's second color (K, 2026-11-16):

| Palette        | Body  | Second color | Helmet | Windscreen and machinery | Shade and black |
| -------------- | ----- | ------------ | ------ | ------------------------ | --------------- |
| `white-blue`   | white | blue         | yellow | cyan                     | black           |
| `white-red`    | white | red          | blue   | cyan                     | black           |
| `white-green`  | white | green        | red    | cyan                     | black           |
| `white-yellow` | white | yellow       | green  | cyan                     | black           |

Its six roles, in order, read the model's paint: the second color (red the largest channel, saturation above 0.5,
value above 0.25, green below 0.45 of red), the body (saturation below 0.2, value above 0.88), the helmet (red above
0.7, green above 0.6, blue below 0.35), the windscreen (blue above 0.6, red below 0.5, green above 0.45), the
machinery (luma above 0.3) and black. The body's albedo is its luma times 1.05, the machinery's and black's their
luma, and the other roles' their color; their gloss is 0.35 for the body, the second color and the helmet, 0.5 for the
windscreen, 0.55 for the machinery and 0 for black. The light (K, 2026-11-16) has `main` (−0.40, 0.70, 0.59), `fill`
(0.60, 0.20, 0.50), weights 0.34, 0.18, 0.68 and 0.10 and shininess 36; the hollows are held at 6 cells a texel, with
widths 3.75 cm and 12.5 cm, depth 0.10 m, most 0.55 and weight 0.5. The step lines are on sizes 0 and 1, with reach
2.5 cm (6 cells at size 0, 3 at size 1), depth 0.12 m and share one half (K, 2026-11-16). The shade shares are the
stage's, 0.42, 0.30, 0.40 and 0.38 for the second color, the body, the helmet and the windscreen (K, 2026-11-16:
raising them blackened whole panels turned from the light and the rear wings, and the car seen from behind became a
black mass), and 0.30 for the machinery, which the stage set at 0.40, movable between 0.30 and 0.45: at 0.40 the
engine behind showed few cyan points. The helmet is kept to size 4 at 0.02. The model is K's
`mclaren_m23_1976_rev4.glb`, kept on K's branch `codex/m23-glb-source`, never on main.

**The NSR500 of 1984.** Its set, `nsr500-1984`, is colored by paints (K, 2026-11-18) and baked from K's second model
(K, 2026-11-18). K painted the model's paints flat and alike on both sides; the red (215, 5, 17) and the blue
(32, 46, 131) are its two paints, three steps each, and everything else is the greys' eight steps (K, 2026-11-18): the
white paint (235, 235, 233), now the rider's upper body as well, falls in the lightest greys, the aluminium in the
middle ones, and the tyres and the black knee sliders (17, 17, 17) in the darkest. The magenta at the tail's tip
(255, 0, 255) is the brake lamp, whose off and on colors are `vfr750r`'s; no palette shows the magenta. Each of
the four silencers'
ends, two above each other on either side, is painted a light ring round a black hole, which fall in the greys as they
are. It is lit by the light L2 (K, 2026-11-18): `main` (−0.25, 0.85, 0.46), `fill` (0.60, 0.20, 0.50), ambient 0.16,
sky 0.26, weights 0.95 and 0.10, shininess 36, gloss 0.6, so faces turned up are light, those turned aside middling
and those turned down dark. Both wheels are spun (K, 2026-11-18), as the model's `wheel_F` and `wheel_R` give them:
centres (0, 0.2967, 0.6901) and (0, 0.3317, −0.6901) m, 3.3 mm below their radii where the tyres are flattened on the
road, radii 0.300 and 0.335, rims 0.217 and 0.230, widths 0.13 and 0.18. It has 64 directions by 7 bank images over
±60°, as `vfr750r`, sampled every 8 mm; its steps are measured from 16 directions.

Its eight liveries are white with two colors (K, 2026-11-18): the white is every livery's, and each recolors the red's
place (A: the cowl, the tail, one of the helmet's and leathers' lines) and the blue's (B: the cowl's band, the
trousers, the V on the back). Every livery's A is its own, and so is its B, so that from behind as from far away the
liveries tell apart. The first is the model's own and the default. The others' base colors are the stage's (K,
2026-11-18), for K to set in DEV, and their steps keep the measured steps' relation to the paints:

| Palette        | Name         | A                       | B                   |
| -------------- | ------------ | ----------------------- | ------------------- |
| `red-blue`     | RED/BLUE     | red 215, 5, 17          | blue 32, 46, 131    |
| `yellow-black` | YELLOW/BLACK | yellow 245, 200, 10     | black 38, 38, 42    |
| `green-yellow` | GREEN/YELLOW | green 20, 140, 60       | yellow 245, 200, 10 |
| `black-red`    | BLACK/RED    | black 38, 38, 42        | red 215, 5, 17      |
| `sky-pink`     | SKY/PINK     | light blue 70, 170, 235 | pink 240, 120, 170  |
| `navy-orange`  | NAVY/ORANGE  | navy 22, 32, 90         | orange 240, 120, 15 |
| `lime-purple`  | LIME/PURPLE  | lime 150, 210, 40       | purple 120, 50, 170 |
| `white-green`  | WHITE/GREEN  | white 235, 235, 233     | green 20, 140, 60   |

The model is K's `honda-nsr500-1984.glb` (SHA-256 `38ad7181…`), kept on K's branch `codex/nsr500-1984-glb-source`,
never on main; it has no wheel nodes, and its front hub is its `wheel_F` centre.

**The XR600R of 1985.** Its set, `xr600r-1985`, is colored by paints and baked from K's model (K, 2026-11-18), rider
and machine as one, banking together. K painted its paints flat, the rider alike on both sides: the red (225, 10, 15)
is the machine's body, tank, fenders, frame and hand guards, the boots and lines on the sleeves and legs, three steps;
the blue (22, 36, 170) the seat, the gloves, the fork boots and lines on the sleeves, legs and helmet, two steps; the
yellow (245, 195, 0) the suit, the helmet, the side covers and the front number plate, three steps; and everything
else, the engine, the wheels, the silencer on the right, the boots' white lines and the helmet's white peak and black
band and the belt, is the greys' six steps (K, 2026-11-18). The magenta of the square block on the rear fender's top
(255, 0, 255), its rear face and top, is the brake lamp, whose off and on colors are `vfr750r`'s; no palette shows the
magenta. It is lit by the light L2, as `nsr500-1984`, with gloss 0.6. Both wheels are spun, as the model's `wheel_F`
and `wheel_R` give them: centres (0, 0.347, 0.7249) and (0, 0.326, −0.7249) m, radii 0.347 and 0.326 (its real
80/100-21 and 110/100-17 tires), rims 0.281 and 0.230, widths 0.080 and 0.110; the large hubs, the front disc and the
rear sprocket and drum inside the rims become grey rings. It has 64 directions by 7 bank images over ±60°, sampled
every 8 mm; its steps are measured from 16 directions.

Its eight liveries recolor the three paints (K, 2026-11-18), each giving a color for the red's place (the machine's
body and the boots), the blue's (the seat, the gloves and the fork boots) and the yellow's (the suit, the helmet and the
side covers); the greys and the lamp are every livery's. The yellow's place, the most seen from behind, is every
livery's own, and so is the red's; the blue's, small, may repeat. The first is the model's own and the default. The
others' base colors are the stage's, for K to set in DEV, and their steps keep the measured steps' relation to the
paints; a black place's lighter steps may look grey, and a white one's like the greys:

| Palette        | Name         | Red's place             | Blue's place        | Yellow's place          |
| -------------- | ------------ | ----------------------- | ------------------- | ----------------------- |
| `red-yellow`   | RED/YELLOW   | red 225, 10, 15         | blue 22, 36, 170    | yellow 245, 195, 0      |
| `blue-white`   | BLUE/WHITE   | blue 22, 36, 170        | red 225, 10, 15     | white 235, 235, 233     |
| `white-red`    | WHITE/RED    | white 235, 235, 233     | navy 22, 32, 90     | red 225, 10, 15         |
| `yellow-blue`  | YELLOW/BLUE  | yellow 245, 195, 0      | white 235, 235, 233 | blue 22, 36, 170        |
| `black-lime`   | BLACK/LIME   | black 38, 38, 42        | purple 120, 50, 170 | lime 150, 210, 40       |
| `sky-orange`   | SKY/ORANGE   | light blue 70, 170, 235 | navy 22, 32, 90     | orange 240, 120, 15     |
| `orange-black` | ORANGE/BLACK | orange 240, 120, 15     | white 235, 235, 233 | black 38, 38, 42        |
| `pink-sky`     | PINK/SKY     | pink 240, 120, 170      | navy 22, 32, 90     | light blue 70, 170, 235 |

Each name is the red's place and the yellow's. The model is K's `honda-xr600r-1985.glb` (SHA-256 `55eee015…`), kept
on K's branch `codex/xr600r-1985-glb-source`, never on main; it has no wheel nodes, and its front hub is its `wheel_F`
centre.

**The Testarossa of 1984.** Its set, `testarossa`, is colored by paints with a glossy finish and baked from K's model
(K, 2026-11-19): the first, 1984 European coupé, with one mirror on the left A pillar, centre-lock wheels and its TRX
tyres. K painted the model flat: the body's red (231, 10, 14) is its one paint, seven steps; the glass and the other
black parts share (14, 14, 16), the glass told by its roughness below 0.5, three steps; and everything else, the black
parts, the wheels, the lenses (the orange tail lenses in grey frames) and the badges, is the greys' four steps. The
magenta (255, 0, 255) is the brake lamp, whose off and on colors, (125, 12, 18) and (255, 70, 40), are its earlier
set's. The model holds its roughness, 0.10 on the body's paint and the glass and 0.90 on the other black parts (the
rest as the model came), and its occlusion. Its finish is the stage's (F110): `light` with `main` (−0.25, 0.85, 0.46),
`fill` (0.60, 0.20, 0.50), ambient 0.08, sky 0.14, weights 0.92 and 0.06 and the greys' gain 1.5; the glass mirrors a
blue sky and the paint and greys a paler one over a dark road:

| Reflection | f0   | Horizon       | Zenith        | Haze          | Ground     | Fall | Power |
| ---------- | ---- | ------------- | ------------- | ------------- | ---------- | ---- | ----- |
| glass      | 0.80 | 232, 240, 248 | 58, 120, 222  | 205, 214, 224 | 86, 88, 92 | 0.35 | 0.6   |
| paint      | 0.10 | 205, 218, 238 | 120, 160, 230 | 70, 66, 68    | 20, 18, 20 | 0.10 | 0.6   |

and two glare terms, the white band on shoulders and roof edges (power 30, strength 2.0, glass 1.0) and the sun's small
spot (power 220, strength 4.0, glass 1.5), so a side window may burn white. Its four wheels are spun, as the model's
`extras` give them: front centres (±0.759, 0.3155, 1.53) m, radius 0.3155, width 0.24; rear (±0.83, 0.3335, −1.02),
radius 0.3335, width 0.28 (its 240/45 VR 415 and 280/45 VR 415 tyres); the rims are 0.72 of the radii, 0.227 and 0.240.
It has 64 directions, sampled every 8 mm; its steps are measured from 16 directions.

Its eight liveries are Ferrari's colors of the period (K, 2026-11-19); the glass, the greys and the lamp are every
livery's. The first, the model's own and the default, is Rosso Corsa; the eight base colors are K's (2026-11-19),
`blu-sera`'s a color chart's (#254169):

| Palette       | Name                     | Ferrari's name           | Code      | Base color    |
| ------------- | ------------------------ | ------------------------ | --------- | ------------- |
| `rosso-corsa` | ROSSO CORSA              | Rosso Corsa              | FER 300/6 | 231, 10, 14   |
| `giallo`      | GIALLO                   | Giallo                   | FER 102   | 245, 198, 18  |
| `bianco`      | BIANCO                   | Bianco                   | FER 100   | 240, 240, 236 |
| `nero`        | NERO                     | Nero                     | FER 1240  | 22, 22, 24    |
| `argento`     | ARGENTO METALLIZZATO     | Argento Metallizzato     | FER 101/C | 186, 190, 196 |
| `blu-sera`    | BLU SERA METALLIZZATO    | Blu Sera Metallizzato    | FER 504/C | 37, 65, 105   |
| `azzurro`     | AZZURRO METALLIZZATO     | Azzurro Metallizzato     | FER 505/C | 92, 148, 206  |
| `verde-scuro` | VERDE SCURO METALLIZZATO | Verde Scuro Metallizzato | FER 603/C | 16, 60, 40    |

Each name is the color's full name (K, 2026-11-19). The model is K's `ferrari-testarossa-1984.glb`
(SHA-256 `c9ef7c06…`), kept on K's branch `codex/testarossa-1984-glb-source`, never on main; it has no wheel nodes,
and its front hub is (0, 0.3155, 1.53).

**The RX-7 Turbo II of 1987.** Its set, `rx-7-turbo-ii-1987`, is baked from K's model by the Testarossa's recipe
(K, 2026-11-19): the same steps (seven reds, three glass steps and four greys), light, reflections, glare, spacing, 64
directions and brake lamp colors, none moved for this car. What differs is the model's: the body's red (243, 7, 20) is
its one paint, within 8; the glass is (10, 10, 12), within 4 and of roughness below 0.5, while its other black parts
(trim, tyres, mirrors, underside) keep their own colors and are greys; the magenta (255, 0, 255) is the brake lamp, the
tail lamps' upper row, which K painted, the lower row (amber, white, red) as the model came. The model holds its
roughness, 0.10 on the red, the glass and the brake lamp and 0.90 on the other dark parts, and its occlusion, made as
the Testarossa model's. Its four wheels are spun as the model's `extras` give them: centres (±0.725, 0.316, 1.1964) m
front and (±0.72, 0.316, −1.1964) m rear, radius 0.316, width 0.205 (205/55 VR 16); the rims are 0.72 of the radius,
0.2275. The model was scaled along each axis to the car's length, width and height, so its wheelbase is 2,393 mm
against the car's 2,430 mm, which its driving uses (K allowed the difference, 2026-11-19).

Its eight liveries are Mazda's paints for the 1987 model year (K, 2026-11-20); the glass, the greys and the lamp are
every livery's. The first, the model's own and the default, is Sunrise Red; the eight base colors are K's
(2026-11-20). Whether all eight were offered on the Turbo II is not checked:

| Palette           | Name                    | Code | Base color    |
| ----------------- | ----------------------- | ---- | ------------- |
| `sunrise-red`     | SUNRISE RED             | RH   | 243, 7, 20    |
| `noble-white`     | NOBLE WHITE             | WY   | 238, 238, 232 |
| `brilliant-black` | BRILLIANT BLACK         | PZ   | 20, 20, 22    |
| `tornado-silver`  | TORNADO SILVER METALLIC | K8   | 150, 156, 162 |
| `arctic-silver`   | ARCTIC SILVER METALLIC  | J5   | 198, 202, 206 |
| `sapphire-blue`   | SAPPHIRE BLUE METALLIC  | 5A   | 28, 44, 96    |
| `royal-maroon`    | ROYAL MAROON METALLIC   | 3A   | 88, 20, 36    |
| `satin-gold`      | SATIN GOLD METALLIC     | 1A   | 176, 152, 104 |

The model is K's `mazda-rx7-turbo2-1987.glb` (SHA-256 `58939096…`), kept on K's branch
`codex/rx7-turbo2-1987-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.316, 1.1964).

**The Porsche 959 of 1987.** Its set, `porsche-959-1987`, is baked from K's model by the Testarossa's recipe (K,
2026-11-19): the same steps (seven paint steps, three glass steps and four greys), light, reflections, glare, spacing,
64 directions and brake lamp colors, none moved for this car. What differs is the model's: the body's red (231, 10, 14)
is its one paint, within 8, a key for the colors and not one of them; the glass, the windscreen, the two side windows
and the rear window, is (10, 10, 12), within 4 and of roughness below 0.5, while the low openings front and rear, which
K painted the same black at roughness 0.90, and the other dark parts are greys; the headlamps' lenses keep their own
color and are greys too; the magenta (255, 0, 255) is the brake lamp, the two ends of the rear band, which K painted,
the band's middle as the model came. The model holds its roughness, 0.10 on the red, the glass and the brake lamp and
0.90 on the other dark parts, and its occlusion, made as the Testarossa model's. Its four wheels are spun as the
model's `extras` give them, at the real car's tracks and tyres: centres (±0.752, 0.3216, 1.1503) m front, radius
0.3216, width 0.235 (235/45 VR 17), and (±0.775, 0.3179, −1.1503) m rear, radius 0.3179, width 0.255 (255/40 VR 17);
the rims are the 17-inch wheels' 0.2159. These are the pictures' wheels; its driving keeps the
[ledger's](chase-turbo-vehicles.md#numerical-conventions-and-remaining-uncertainty) radii, 0.315 and 0.311 m. The
model was fitted along each axis to the car's length, width and height, so its wheelbase is 2,301 mm against the car's
2,272 mm, which its driving uses (K accepted the difference, 2026-11-20).

Its four colors are Porsche's of 1987 (K, 2026-11-20), named in English; the default is GRAND PRIX WHITE. The recipe's
first color is the model's own, measured rather than recolored, so GUARDS RED, the one red, comes first and is the
model's red; the others are recolored from it. Their base colors are provisional (the stage auditor's, not measured
from paint samples), and the two metallics are solid colors, without flake:

| Palette             | Name              | Porsche's name  | Code | Base color    |
| ------------------- | ----------------- | --------------- | ---- | ------------- |
| `guards-red`        | GUARDS RED        | Indischrot      | 027  | 231, 10, 14   |
| `grand-prix-white`  | GRAND PRIX WHITE  | Grandprixweiß   | 908  | 240, 240, 234 |
| `silver-metallic`   | SILVER METALLIC   | Silbermetallic  | 980  | 186, 190, 196 |
| `graphite-metallic` | GRAPHITE METALLIC | Graphitmetallic | 691  | 70, 73, 79    |

The model is K's `porsche-959-1987.glb` (SHA-256 `e426f91d…`), kept on K's branch `codex/porsche-959-1987-glb-source`,
never on main; it has no wheel nodes, and its front hub is (0, 0.3216, 1.1503).

**The 928 S4 of 1987.** Its set, `porsche-928-s4-1987`, is baked from K's model by the RX-7's recipe (K, 2026-11-20):
the same steps (seven paint steps, three glass steps and four greys), light, reflections, glare, spacing, 64 directions
and brake lamp colors, none moved for this car. What differs is the model's: the body's red (231, 10, 14) is its one
paint, within 8; the glass is (10, 10, 12), within 4 and of roughness below 0.5, six panes (the windscreen, the doors'
and the rear quarters' and the rear window); the magenta (255, 0, 255) is the brake lamp, the tail lamps' lower row,
which K painted, the upper row (amber and white) as the model came. The front's low intake, which K painted black
(17, 17, 17), the rear spoiler, the mirrors' backs and the underside keep their own dark colors and are greys. The flat
panel between the tail lamps is the body's color and shines bright from behind; K keeps it (2026-11-20). The model holds
its roughness, 0.10 on the red, the glass and the brake lamp and 0.90 on the other dark parts, and its occlusion, made
as the Testarossa and RX-7 models' are. Its four wheels are spun as the model's `extras` give them: centres
(±0.7745, 0.3157, 1.25) m front and (±0.773, 0.3135, −1.25) m rear, radii 0.3157 and 0.3135, widths 0.225 and 0.245
(225/50 VR 16 and 245/45 VR 16); the rims are 0.2207 (the stage auditor's). The model is 4,521 × 1,836 × 1,282 mm
(1,964 mm across the mirrors) on the car's 2,500 mm wheelbase, the full width at the front and rear fenders and the
tracks and tires the car's. The wheels drawn are the tires' nominal size, not the 0.305 and 0.306 m its driving uses.
Its one exhaust outlet, at the left rear, is the model's; the car has two.

Its eight liveries are Porsche's colors (K: eight for now, 2026-11-20; the colors, keys and base colors are the stage
auditor's, provisional); the three metallics are flat colors without flake, and whether all eight were offered on the
1987 US car is not checked:

| Palette                  | Name                   | Code | Base color    |
| ------------------------ | ---------------------- | ---- | ------------- |
| `guards-red`             | GUARDS RED             | 80K  | 231, 10, 14   |
| `black`                  | BLACK                  | 700  | 18, 18, 20    |
| `grand-prix-white`       | GRAND PRIX WHITE       | 908  | 238, 238, 232 |
| `silver-metallic`        | SILVER METALLIC        | 980  | 190, 194, 198 |
| `dark-blue`              | DARK BLUE              | 347  | 22, 30, 70    |
| `summer-yellow`          | SUMMER YELLOW          | 10W  | 240, 205, 40  |
| `venetian-blue-metallic` | VENETIAN BLUE METALLIC | 35U  | 40, 70, 120   |
| `cassis-red-metallic`    | CASSIS RED METALLIC    | 80D  | 110, 24, 44   |

The listing's default is `black` (K, 2026-11-20). The model is K's `porsche-928-s4-1987.glb` (SHA-256 `c43ba501…`),
kept on K's branch `codex/928-s4-1987-glb-source`, never on main; it has no wheel nodes, and its front hub is
(0, 0.3157, 1.25).

**The 911 Turbo 3.3 of 1986.** Its set, `911-turbo-3-3-1986`, is baked from K's model by the RX-7's recipe (K,
2026-11-23), in place of its earlier set generated from four views: the same steps (seven paint steps, three glass
steps and four greys), light, reflections, glare, spacing, 64 directions and brake lamp colors, none moved for this
car. What differs is the model's: the body's red (231, 10, 14) is its one paint, within 8; the glass is (10, 10, 12),
within 4 and of roughness below 0.5, six panes (the windscreen, the doors', the rear quarters' and the rear window),
the doors' and the rear window's added by K where the model had none, and the shelf below the rear window painted with
them; the magenta (255, 0, 255) is the brake lamp, as K painted it. Every black part is matt: K painted it (22, 22, 24)
at roughness 0.90, a grey, as are the rear band, which K made a dark grey (30 to 66) so that the greys' darkest steps
stay black and the wheels' centres are not drawn reddish, its PORSCHE lettering kept as shading, the tyres, the
wheels' centres and the underside; the wheels' rims, the lamps, the turbo script (as the model came), the crest and the
silencer keep their own colors and are greys too. The model holds its roughness, 0.10 on the red, the glass and the
brake lamp and 0.90 on the dark parts, and its occlusion, made as the 928 S4 model's. Its four wheels are spun as the
model's `extras` give them, on the car's tracks: centres (±0.716, 0.316, 1.136) m front, radius 0.316, width 0.205
(205/55 VR 16), and (±0.7505, 0.3135, −1.136) m rear, radius 0.3135, width 0.245 (245/45 VR 16); the rims are 0.2207,
as the 928 S4's (the stage auditor's). The model was made to the car's mechanics document: 4,291 × 1,775 × 1,310 mm
(1,742 mm across the mirrors, narrower than the rear fenders), the length to the rear bumper's guards, the width at the
rear fenders, on the 2,272 mm wheelbase and the 1,432 and 1,501 mm tracks; its overhangs, 936 and 1,084 mm, were not
fitted. The wheels drawn are the tires' nominal size, not the 0.304 and 0.306 m its driving uses.

Its four colors are Porsche's of 1986 (K, 2026-11-23), named in English, under their earlier keys, which the series
and tests name; the default is `silver`. The recipe's first color is the model's own red; the base colors are the
stage auditor's, provisional, the 928 S4's of the same names, and the metallic is a flat color without flake. Whether
all four were offered on the 1986 European car is not checked:

| Palette  | Name             | Code      | Base color    |
| -------- | ---------------- | --------- | ------------- |
| `red`    | GUARDS RED       | 027 / G1  | 231, 10, 14   |
| `silver` | SILVER METALLIC  | not fixed | 190, 194, 198 |
| `black`  | BLACK            | 700 / A1  | 18, 18, 20    |
| `white`  | GRAND PRIX WHITE | 908 / P5  | 238, 238, 232 |

The model is K's `911-turbo-3-3-1986.glb` (SHA-256 `a589debd…`), kept on K's branch
`codex/911-turbo-3-3-1986-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.316, 1.136).

**The F40 of 1988.** Its set, `ferrari-f40-1988`, is baked from K's model by the Testarossa's recipe (K, 2026-11-19):
the same steps (seven reds, three glass steps and four greys), light, reflections, glare, spacing, 64 directions and
brake lamp colors, none moved for this car. What differs is the model's: the body's red (231, 10, 14) is its one
paint, within 8; the glass (10, 10, 12), within 4 and of roughness below 0.5, is the windscreen, the side windows and
the engine cover, black and glossy so that it mirrors the sky, with the cover's louvres kept in its shape; the magenta
(255, 0, 255) is the brake lamp, the red rings of all four tail lamps (about 35 to 71 mm from their centres), their
white cores left as the model came and so greys. The real car's outer lamps are amber indicators; indicators are not
drawn, so all four are brake lamps (K). The rear mesh panel is one flat face whose picture of the engine and silencer
behind it is darkened, a grey. The model holds its roughness, 0.10 on the red, the glass and the brake lamp and 0.90
on the other dark parts, and its occlusion, made as the Testarossa model's. Its four wheels are spun as the model's
`extras` give them, on the real car's tracks: centres (±0.797, 0.314, 1.2393) m front, radius 0.314, width 0.245
(245/40 ZR 17), and (±0.803, 0.333, −1.2393) m rear, radius 0.333, width 0.335 (335/35 ZR 17); both rims are 17-inch,
0.2335, as the model gives them rather than 0.72 of the radii. The model's wheelbase is 2,479 mm against the car's
2,450 mm, which its driving uses (K, 2026-11-19).

Its one livery is `rosso-corsa`, ROSSO CORSA, (231, 10, 14), the model's own; the four game colors of its earlier,
drawn set are gone (K, 2026-11-19). The model is K's `ferrari-f40-1988.glb` (SHA-256 `1d15daa6…`), kept on K's
branch `codex/f40-1988-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.314, 1.2393).

**The Turbo Esprit of 1984.** Its set, `turbo-esprit-1984`, is baked from K's model by the RX-7's recipe (K,
2026-11-23): the same steps (seven paint steps, three glass steps and four greys), light, reflections, glare, spacing,
64 directions and brake lamp colors, none moved for this car. What differs is the model's: the body's red (231, 10, 14)
is its one paint, within 8, the mirrors and the bumpers among it; the glass is (10, 10, 12), within 4 and of roughness
below 0.5, five panes (the windscreen, the doors' and the rear quarters'; the rear window is hidden under the louvre);
the magenta (255, 0, 255) is the brake lamp, one section of each tail lamp, which K painted, the other sections (red,
amber and white) as the model came. The engine cover's louvre (26, 26, 28) and the window pillars and frames and the
flanks' lettering (22, 22, 24) are dark greys, as are the tyres, the underside, the black band and the gaps; the louvre
is glossy, the one grey of roughness 0.10 (K: a second body color), and as the baker lights every sample by its
roughness whatever its group, it shines without a second paint, in every color the same dark grey. The rear bumper's
face is flat, in the body's color; the small louvre at the bonnet's rear end is the body's too. The model holds its
roughness, 0.10 on the red, the glass, the brake lamp and the louvre and 0.90 on the other dark parts, and its
occlusion, made as the 928 S4 model's is. Its four wheels are spun as the model's `extras` give them: centres
(±0.76, 0.3075, 1.219) m front and (±0.775, 0.3315, −1.219) m rear, radii 0.3075 and 0.3315, widths 0.195 and 0.235
(195/60 VR 15 and 235/60 VR 15); the rims are 0.208, the 15-inch rim's radius with the 928 S4's 0.0175 of edge (the
stage auditor's). The model is 4,191 × 1,860 × 1,115 mm (1,990 mm across the mirrors) on the car's 2,438 mm wheelbase,
its full width at the rear fenders, the front fenders 20 mm narrower, and the tracks and tires the car's; its height is
0.919 of its plan shape's scale (K), so the rear tyres' tops sit 5 mm inside the arches' edge. The wheels drawn are the
tires' nominal size, not the 0.285 and 0.309 m its driving uses. Its one exhaust outlet is at the right rear. The
flanks' "turbo" reads; the "esprit" under it is broken as the model came, and K keeps it; the real car's LOTUS
lettering on the rear bumper is not in the model.

Its four liveries are Lotus's colors by their real names (K, 2026-11-22: red, white, black and green; the keys, codes
and base colors are the stage auditor's, provisional); British Racing Green is a metallic, here a flat color without
flake, and whether all four were offered on the 1984 UK car is not checked
([sources](chase-turbo-vehicles.md#evidence-actually-consulted)):

| Palette                | Name                 | Code | Base color    |
| ---------------------- | -------------------- | ---- | ------------- |
| `calypso-red`          | CALYPSO RED          | A23  | 231, 10, 14   |
| `monaco-white`         | MONACO WHITE         | A21  | 238, 238, 232 |
| `black`                | BLACK                | A02  | 18, 18, 20    |
| `british-racing-green` | BRITISH RACING GREEN | A42  | 14, 48, 34    |

The listing's default is `monaco-white` (K, for now, 2026-11-22). The model is K's `turbo-esprit-1984.glb` (SHA-256
`e2a7254d…`), kept on K's branch `codex/turbo-esprit-1984-glb-source`, never on main; it has no wheel nodes, and its
front hub is (0, 0.3075, 1.219).

**The Countach 5000 QV of 1985.** Its set, `countach-5000-qv-1985`, is baked from K's model of the European car by the
RX-7's recipe (K, 2026-11-23): the same steps (seven paint steps, three glass steps and four greys), light,
reflections, glare, spacing, 64 directions and brake lamp colors, none moved for this car. What differs is the model's:
the body's red (231, 10, 14) is its one paint, within 8, on the body, the over-fenders, the front spoiler, the rear wing
and its legs, the airbox and its top, the engine cover and the panel between the tail lamps; the glass is (10, 10, 12),
within 4 and of roughness below 0.5, nine panes (the windscreen, each door's upper and lower, the two front quarter
lights and the two rear quarters); the magenta (255, 0, 255) is the brake lamp, one section of each tail lamp, which K
painted, the other sections (red, amber and white) as the model came. Every black part is matt, (22, 22, 24) of
roughness 0.90, which K painted: the window frames and pillars, the mirrors, the rear deck's louvres, the airbox's
mouths, the depths of the side NACA ducts, the front grille, the rear panel round the number plate and the silencers,
and the running gear seen low at the rear; it is a grey, never glass, and there is no glossy black. The rear badge's
white letters keep the model's color, the panel round them the body's. The model holds its roughness, 0.10 on the red,
the glass and the brake lamp and 0.90 on the other dark parts, and its occlusion, made as the 928 S4 model's is. Its
four wheels are spun as the model's `extras` give them: centres (±0.768, 0.303, 1.225) m front and
(±0.803, 0.31125, −1.225) m rear, radii 0.303 and 0.31125, widths 0.225 and 0.345 (225/50 VR 15 and 345/35 VR 15);
the rims are 0.208, the 15-inch rim's radius and the 928 S4's 0.0175 of edge (the stage auditor's). The model is fitted
to the car's definition: 4,140 mm long to the body's tail under the wing (4,244 mm with the wing, which overhangs it by
104 mm), 2,000 mm wide at the rear fenders (2,027 mm across the mirrors; 1,856 mm at the doors and 1,892 mm at the
front fenders, as K's model is) and 1,070 mm high to the roof (1,160 mm to the wing's top), on its 2,450 mm wheelbase
and 1,536 / 1,606 mm tracks; its plan is scaled to the body's length, its width by 1.049 and its height by 0.962 of
that. The wheels drawn are the tires' nominal size, not the 0.288 and 0.305 m its driving uses. K removed a thin
diagonal bar outside each rear quarter window, which the car does not have; where it met the roof's corner and before
the airbox, each side keeps a small seam of about 5 cm.

Its four liveries are its real colors by their full names (K, 2026-11-23; the keys and base colors are the stage
auditor's, provisional, not measured from paint samples), the model's red first:

| Palette            | Name             | Code          | Base color    |
| ------------------ | ---------------- | ------------- | ------------- |
| `rosso-siviglia`   | ROSSO SIVIGLIA   | PPG 2.464.022 | 231, 10, 14   |
| `giallo-fly`       | GIALLO FLY       |               | 255, 226, 56  |
| `bianco-polo-park` | BIANCO POLO PARK | PPG 2.461.025 | 238, 238, 232 |
| `nero-tenebre`     | NERO TENEBRE     | PPG 2.467.026 | 18, 18, 20    |

The listing's default is `giallo-fly`, a bright yellow (K, 2026-11-23); its four game colors are gone. The model is K's
`countach-5000-qv-1985.glb` (SHA-256 `a21ffd16…`), kept on K's branch `codex/countach-5000-qv-1985-glb-source`, never
on main; it has no wheel nodes, and its front hub is (0, 0.303, 1.225).

**The GTO of 1984.** Its set, `ferrari-gto-1984`, is baked from K's model of the European car by the RX-7's recipe (K,
2026-11-24), in place of its earlier procedural set: the same steps (seven paint steps, three glass steps and four
greys), light, reflections, glare, spacing, 64 directions and brake lamp colors, none moved for this car. What differs
is the model's: the body's red (231, 10, 14) is its one paint, within 8; the glass is (10, 10, 12), within 4 and of
roughness below 0.5, six panes (the windscreen, the doors', the rear quarters' and the upright rear window); the
magenta (255, 0, 255) is the brake lamp, the inner round lamp on each side, which K painted. Every black part is matt,
(22, 22, 24) of roughness 0.90, which K painted: the window frames (a band within 25 mm of the paint), the A and B
pillars, the well round the rear window and its floor, the front and rear bumpers, the front grille, the thin line along
each flank, the rings round the tail lamps and the mirrors' glass; it is a grey, never glass, and there is no glossy
black. The tyres and the underside keep their own dark colors at roughness 0.90; the wheels, the headlamps, the outer
tail lamps (amber (236, 120, 24) with a white centre, so a grey like every color neither paint, glass nor lamp), the
grille's horse (rough, as the model came), the badges and the silencers keep the model's colors and roughness, greys
too. K flattened the windscreen with its wipers, the rear window's well floor and the rear lettering (the GTO script
and the mark beside it, their color and relief gone); the body's other faces are not smoothed. The model holds its
roughness, 0.10 on the red, the glass and the brake lamp and 0.90 on the dark parts, and its occlusion, made as the
928 S4 model's is. Its four wheels are spun as the model's `extras` give them: centres (±0.7795, 0.3157, 1.225) m front
and (±0.781, 0.3307, −1.225) m rear, radii 0.3157 and 0.3307, widths 0.225 and 0.255 (225/50 VR 16 and 255/50 VR 16,
the owner's manual's Goodyears); the rims are 0.240 and 0.245, the model's wheels' edges measured (0.238–0.246 and
0.242–0.250 m; the stage auditor's), larger than the 16-inch cars' 0.2207 because the model's wheels are large for
their tyres. The model is fitted to the car's definition: 4,225 mm long to the bumpers, 1,850 mm wide at the rear
fenders (1,830 mm at the front fenders, as K's model is; 1,751 mm across the mirrors) and 1,150 mm high, on its
2,450 mm wheelbase and 1,559 / 1,562 mm tracks; its plan is scaled to the length, its width by 0.977 and its height by
0.955 of that, the axles moved apart to the wheelbase and the overhangs, 1,021 and 754 mm, shortened (not compared with
a source). The wheels drawn are the tires' nominal size, not the 0.305 and 0.319 m its driving uses, so the tyres stand
close under the arches (17–18 mm front, 12–13 mm rear). A small bump stays at the left wiper's root.

Its two liveries (K, 2026-11-24) are the real car's red, the model's own and the default, and H.Q. BLUE, the arcade
original's blue, not a color the real car was offered in and named by no real color; the keys and base colors are the
stage auditor's, provisional, the blue the earlier procedural set's (24, 65, 156)
([sources](chase-turbo-vehicles.md#evidence-actually-consulted)):

| Palette       | Name        | Code                  | Base color  |
| ------------- | ----------- | --------------------- | ----------- |
| `rosso-corsa` | ROSSO CORSA | FER 300/6 (not fixed) | 231, 10, 14 |
| `hq-blue`     | H.Q. BLUE   |                       | 24, 65, 156 |

The listing's default is `rosso-corsa`; its four game colors are gone. The model is K's `ferrari-gto-1984.glb`
(SHA-256 `4a9d61f0…`), kept on K's branch `codex/ferrari-gto-1984-glb-source`, never on main; it has no wheel nodes,
and its front hub is (0, 0.3157, 1.225).

**The Beetle 1500 of 1968.** Its set, `volkswagen-beetle-1500-1968`, is baked from K's model of the 1968 US car (Type 1
/ 113 Deluxe Sedan, left-hand drive, without a sunroof, the iron-tail lamps) by the RX-7's recipe (K, 2026-11-24): the
same steps (seven paint steps, three glass steps and four greys), light, reflections, glare, spacing, 64 directions and
brake lamp colors, none moved for this car. What differs is the model's, which K looked at and accepted without
painting it: the body's red (231, 10, 14) is its one paint, within 8; the glass is (10, 10, 12), within 4 and of
roughness below 0.5, seven panes, all made flat; the magenta (255, 0, 255) is the brake lamp, the red part of each tail
lamp alone. Every black part is matt, (22, 22, 24) of roughness 0.90: the bumpers' bands, the running boards' tops, the
engine lid's vents, the gaps, the tyres and the underside, which is as the model came; it is a grey, never glass. The
chrome, the wheels, the headlamps, the front indicators and the tail lamps' amber top and white bottom keep the model's
colors and roughness, greys like every color neither paint, glass nor lamp; the amber rear indicators above the tail
lamps stay as the model has them (K), though the 1968 US car's were red. No other color lies within 8 of the paint nor
within 4 of the glass (the stage auditor counted). The body's faces are not smoothed, and an amber tinge of the
original model stays inside the headlamps. The model holds its roughness, 0.10 on the red, the glass and the brake lamp
and 0.90 on the matt black. Its four wheels are spun on the 5.60-15 tyre's nominal size: centres (±0.6555, 0.326, 1.2)
m front and (±0.675, 0.326, −1.2) m rear, radius 0.326 and width 0.147; the rims are 0.208, the model's edge between
wheel and tyre measured (0.20–0.21 m; the stage auditor's). The model is in metres, +y up, +z forward and +x to the
left, its origin on the road, on the centreline, halfway between the axles (z +1.2 and −1.2). It is fitted to the car's
definition: 4,031 mm long, 1,549 mm wide (1,528 mm across the mirrors, inside the body's width) and 1,501 mm high, on
its 2,400 mm wheelbase and 1,311 / 1,350 mm tracks (the model's tyres measure 1,308–1,310 and 1,348–1,349 mm); its plan
is scaled to the length, its width by 0.946 and its height by 0.919 of that, the axles moved apart to the wheelbase and
the overhangs, 762 and 869 mm, shortened. The wheels drawn are the tyre's nominal size, not the 0.31 m its driving
uses; the tyres' lowest point stands 5 mm above the road, the radius being matched at the tread's ribs, and they clear
the fenders by 4–7 mm.

Its seven liveries are 1968 Beetle colors by their real names, the model's red first (the names, order, codes, keys and
base colors are the stage auditor's, which K left to the auditor, 2026-11-24; the base colors are provisional, not
measured from paint samples, and the codes are not read from the factory's color table). ROYAL RED's base color is the
other cars' red, a little brighter than the real paint:

| Palette         | Name          | Code | Base color    |
| --------------- | ------------- | ---- | ------------- |
| `royal-red`     | ROYAL RED     | L30A | 231, 10, 14   |
| `savanna-beige` | SAVANNA BEIGE | L620 | 222, 198, 152 |
| `vw-blue`       | VW BLUE       | L633 | 40, 72, 120   |
| `zenith-blue`   | ZENITH BLUE   | L639 | 150, 176, 198 |
| `delta-green`   | DELTA GREEN   | L610 | 150, 178, 150 |
| `lotus-white`   | LOTUS WHITE   | L282 | 236, 232, 218 |
| `black`         | BLACK         | L41  | 18, 18, 20    |

The listing's default is `savanna-beige` (the stage auditor's). The model is K's `volkswagen-beetle-1500-1968.glb`
(SHA-256 `400113de…`), kept on K's branch `codex/volkswagen-beetle-1500-1968-glb-source`, never on main; it has no wheel
nodes, and its front hub is (0, 0.326, 1.2).

**The F-150 of 1975.** Its set, `ford-f-150-1975`, is baked from K's model of the 1975 Custom Regular Cab Styleside 4×2
by the RX-7's recipe (K, 2026-11-25): the same steps (seven paint steps, three glass steps and four greys), light,
reflections, glare, 64 directions and brake lamp colors, none moved for this car. Its spacing alone differs, 0.004 m
(K, 2026-11-25): at the recipe's 0.008 m the tailgate and the rear bumper, which stand 3.2 m behind the base point and
so about twice as large on the screen, were drawn with gaps between their samples' points, through which the inner
faces behind showed dark, and seen from behind they were speckled. When every set is baked again (the colors'
adjustment), the baker is to choose the spacing from the size of a texel at the solid's nearest point rather than a
number for each vehicle (K); until then the other sets keep 0.008 m.

What differs is the model's, which K did not paint: the body's red (231, 10, 14) is its one paint, within 8, the
box's inside (painted as the body, K) and the tailgate's face among it; the glass is (10, 10, 12), within 4 and of
roughness below 0.5, four panes (the windscreen, the rear window and the doors'), made flat, the windscreen moving up
to 43 mm; the magenta (255, 0, 255) is the brake lamp, the red of the rear lamps. Every black part is matt, (22, 22, 24) of roughness 0.90: the tyres, the underside, the grille's depth and the gaps; it is a grey, never glass. The
grille, the headlamps, both bumpers, the mirrors, the wheels, the window frames, the side markers and the badges keep
the model's colors and roughness, greys like every color neither paint, glass nor lamp, the front indicators' amber,
the red side markers and the rear lamps' white among them. No other color lies within 8 of the paint nor within 4 of
the glass (the stage auditor counted). The large mirrors and the rear step bumper, both options, stay as the model has
them (K). The tailgate's outer face (to 0.69 m either side of the centre) and both bumpers are made smooth, each set on
one section drawn along the width: the tailgate's horizontal steps stay, and the FORD lettering's relief and color are
gone (K); the rear bumper's steps beside the plate and its ends are only lightly smoothed. The doors, the box's sides,
the fenders and the bonnet keep their waves. The rear bumper was moved forward 83.3 mm as one part, unflattened, to
stand 24.7 mm behind the box's end (the drawing's 25 mm, K). A bump like a spare tyre stays on the box's floor, and a
thin light-blue reflection of the original model stays on the rear bumper's top, a grey. The model holds its
roughness, 0.10 on the red, the glass and the brake lamp and 0.90 on the matt black.

Its tyres follow K's one rule for tyres (2026-11-25): round, the centre one radius above the road and the lowest point
on it. The model's tyres were flattened where they met the road (about 10 mm over ±14°) and are made round: within
4 mm of 0.371 m all round, the centres 0.371 m up and the lowest points 0.1 to 1.0 mm above the road. The other models'
tyres float a few millimetres, their centres set from the round part (the Beetle's 5 mm), and are brought to the rule
when every set is baked again (K), not now. Its four wheels are spun on the L78-15 tyre's nominal size: centres
(±0.818, 0.371, 1.689) m front and (±0.823, 0.371, −1.689) m rear, radius 0.371 and width 0.226; the rims are 0.215,
the model's edge between wheel and tyre measured (0.21–0.22 m; the stage auditor's). The model is in metres, +y up, +z
forward and +x to the left, its origin on the road, on the centreline, halfway between the axles (z +1.689 and −1.689).
It is fitted to the car's definition: 5,475.6 mm long to the rear bumper (5,450.9 mm to the box's end), its body
2,010.7 mm wide at the front fenders, 2,001.9 mm at the cab and 2,005.6 mm at the box, the bumpers 2,022 mm (2,442 mm
across the mirrors), and 1,819 mm high, on its 3,378 mm wheelbase and 1,636 / 1,646 mm tracks (the model's tyres
measure 1,641 and 1,650–1,651 mm), the overhangs 805.9 and 1,266.9 mm; its width is scaled by 5.578 and its height by
5.312, and its length by 5.670 about the wheels, 5.549 between the axles and 4.543 and 6.705 in the overhangs. The tyres
clear the fenders by 29–49 mm.

Its eight liveries are standard 1975 Ford truck colors by the catalogue's names, eight of its thirteen, the model's red
first (the choice, order, keys and base colors are the stage auditor's, which K left to the auditor, 2026-11-25; the
base colors are provisional, not measured from paint samples, and no source gives how many trucks each color sold).
CANDYAPPLE RED's base color is the other cars' red:

| Palette                   | Name                    | Base color    |
| ------------------------- | ----------------------- | ------------- |
| `candyapple-red`          | CANDYAPPLE RED          | 231, 10, 14   |
| `wind-blue`               | WIND BLUE               | 150, 196, 226 |
| `wimbledon-white`         | WIMBLEDON WHITE         | 238, 236, 224 |
| `midnight-blue-metallic`  | MIDNIGHT BLUE METALLIC  | 26, 36, 72    |
| `hatteras-green-metallic` | HATTERAS GREEN METALLIC | 46, 86, 62    |
| `sequoia-brown-metallic`  | SEQUOIA BROWN METALLIC  | 92, 60, 40    |
| `vineyard-gold`           | VINEYARD GOLD           | 196, 160, 84  |
| `raven-black`             | RAVEN BLACK             | 18, 18, 20    |

The listing's default is `wind-blue`, the color of K's model and photographs (the stage auditor's). The model is K's
`ford-f-150-1975.glb` (SHA-256 `1944c926…`), kept on K's branch `codex/ford-f-150-1975-glb-source`, never on main; it
has no wheel nodes, and its front hub is (0, 0.371, 1.689).

**The Corvette Stingray of 1970.** Its set, `corvette-c3-1970`, is baked from K's model of the 1970 Sport Coupe by the
RX-7's recipe (K, 2026-11-25): the same steps (seven paint steps, three glass steps and four greys), light,
reflections, glare, spacing (0.008 m; seen from behind it shows no speckle), 64 directions and brake lamp colors, none
moved for this car. What differs is the model's, which K did not paint and keeps as it is: a door mirror each side
(photographs show the left alone), a one-piece roof without the T-top's bar and seams, and all four round rear lamps
red. The body's red (231, 10, 14) is its one paint, within 8, 69 of the model's own points that lay within 8 of it
darkened to (210, 10, 14); the glass is (10, 10, 12), within 4 and of roughness below 0.5, four panes (the windscreen,
the rear window and the doors'), made flat, the windscreen moving up to 68 mm (half of it within 3.8 mm); the magenta
(255, 0, 255) is the brake lamp, the lenses of the outer two rear lamps, 56 mm in radius (K): the inner two, on the
real car the reversing lamps, keep the model's red and are greys. Every black part is matt, (22, 22, 24) of roughness
0.90: the tyres, the underside, the grille's depth, the number plate's place and the exhaust outlets; it is a grey,
never glass. Both bumpers, the grille, the lamps' rims, the mirrors, the wheels, the window frames, the rocker trim, the
markers and the badges keep the model's colors and roughness, greys like every color neither paint, glass nor lamp, the
front indicators' amber and the side markers among them. No other color lies within 8 of the paint nor within 4 of the
glass (the stage auditor counted). The body's faces are not smoothed; only the four windows were made flat. The model
holds its roughness, 0.10 on the red, the glass and the brake lamp and 0.90 on the matt black.

Its tyres follow K's one rule (round, the centre one radius up, the lowest point on the road): F70-15, radius 0.3319 to
0.3320 m, the centres 0.332 m up and the lowest points 0.4 to 1.1 mm below the road. The radius is GM's rolling radius
from 772 revolutions a mile (the stage auditor's choice): a reproduction F70-15's 26.9 in would cut 7 mm into the front
fender. Its four wheels are spun at that size: centres (±0.7455, 0.332, 1.2445) m front and (±0.7545, 0.332, −1.2445) m
rear, radius 0.332 and width 0.211; the rims are 0.21, the model's edge between wheel and tyre measured (0.20–0.23 m;
the stage auditor's). The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the
centreline, halfway between the axles (z +1.2445 and −1.2445). It is fitted to GM's figures: 4,634.9 mm long, 1,214 mm
high, on its 2,489 mm wheelbase and 1,491 / 1,509 mm tracks (the model's tyres measure 1,499 and 1,518–1,519 mm), the
overhangs 1,030.9 and 1,114.9 mm; its painted width 1,763 mm at the front fenders (the widest, 5 mm over GM's 69.2 in),
1,728 mm at the doors and 1,745.5–1,748 mm at the rear fenders. Its height is scaled by 4.244 and its length by 4.731
about the wheels, 4.821 between the axles and 4.904 and 4.397 in the overhangs; its width by 4.043 at and before the
front axle and 4.237 at and behind the rear axle, straight between, to GM's 69.0 in front and 68.8 in rear fenders: the
model came about 8 cm narrower at the rear, and one scale would have put the rear tyres outside the fenders. No painted
vertex moved after the fitting. The tyres clear the fenders by 13 mm front and 20 mm rear.

Its eight liveries are GM's February 1970 colors by their names, eight of its ten (LAGUNA GRAY and MARLBORO MAROON left
out; K accepted the stage auditor's eight, 2026-11-25), the model's red first; the keys and base colors are the
auditor's, provisional, not measured from paint samples, and no source gives how many cars each color sold. MONZA
RED's base color is the other cars' red:

| Palette              | Name               | Base color    |
| -------------------- | ------------------ | ------------- |
| `monza-red`          | MONZA RED          | 231, 10, 14   |
| `classic-white`      | CLASSIC WHITE      | 240, 238, 228 |
| `mulsanne-blue`      | MULSANNE BLUE      | 30, 84, 176   |
| `bridgehampton-blue` | BRIDGEHAMPTON BLUE | 24, 40, 84    |
| `donnybrooke-green`  | DONNYBROOKE GREEN  | 20, 74, 52    |
| `daytona-yellow`     | DAYTONA YELLOW     | 246, 206, 48  |
| `cortez-silver`      | CORTEZ SILVER      | 176, 180, 184 |
| `ontario-orange`     | ONTARIO ORANGE     | 232, 96, 24   |

The listing's default is `monza-red`, the color of K's model and photographs (the stage auditor's). The model is K's
`corvette-c3-1970.glb` (SHA-256 `bc6733bd…`), kept on K's branch `codex/corvette-c3-1970-glb-source`, never on main; it
has no wheel nodes, and its front hub is (0, 0.332, 1.2445).

**The F-700 of 1980.** Its set, `ford-f-700-1980`, is baked from K's model of the 1980 van truck by the Beetle's recipe
(K, 2026-11-25): the same light, reflections, glare, 64 directions and brake lamp colors, none moved for this truck. It
differs in its four key colors, each its own paint ramp, its ramps and its spacing, 0.004 m as the F-150's: at 0.008 m
the rear doors seen from behind were speckled, the far side showing through (the stage auditor baked both). Its ramps
are three steps of red, two of blue, one of yellow (K: one is enough) and three of white, two glass steps and three
greys, fourteen in all. It is the first vehicle taller than the camera, 3.377 m against 2 m, so its frame is sized from
its nearest point ([Drawing](#vehicle-picture-generator)).

Its key colors: the cab and the front bumper (the model's red and orange) are the red (231, 10, 14); the SAYA BORG
logo on the box's sides, its letters, is the blue (1, 140, 229), the logo's own blue; the amber markers and lamp
sections are the yellow (245, 180, 20); the box, its sides, the logo's white middle line, its roof, front wall, rear
face with its lower band and rear doors with their fittings, is the white (236, 236, 232); each within 8. Since K's
decision of 2026-11-30 the box's sides are white with the logo, 2.80 m wide and 1.426 m high at the middle of each side,
reading the right way on both; before, they had red, yellow and blue bands and script lettering, the right side the
original and the left its mirror. The rear face's lower band is white so that the blue key is the logo alone, and the
small red lamps low on the box's sides are painted out with the white (the stage auditor's choices). The glass
is (10, 10, 12), within 4 and of roughness below 0.5, three panes (the windscreen and the doors'), made flat, the
windscreen's wipers left in it (71 % of it within 3 mm of the flat face); the magenta (255, 0, 255) is the brake lamp,
the red of the lower left and right lamps alone. Every black part is matt, (22, 22, 24) of roughness 0.90: the tyres,
the chassis, the grille (one matte black, its bars, badge and bright points gone; K, 2026-11-30) and the mudflaps. The rims' discs and hubs are grey, the model's shading kept without its hue
(K); the headlamps, mirrors, steps, the box's reflectors and its round red lamps keep the model's colors, greys like
every color neither paint, glass nor lamp. No other color lies within 8 of a paint nor within 4 of the glass (the
stage auditor counted). The rear doors open as two leaves, as the model has them.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +2.1714 and −2.1714). It is 7,181.9 mm long from the front bumper to the rear doors' fittings, 3,377 mm
high to the roof's corner fittings (3,370 mm to the roof) and 2,545.6 mm across the mirrors, on a 4,342.9 mm wheelbase,
the front overhang 837.9 mm and the bumper to the cab's back 2,592.3 mm. The box is 4,413.2 mm long, 2,438 mm wide and
stands 1,202.5 mm up, 98.6 mm behind the cab (K: as it falls); the cab is 1,966.2 mm wide at the doors and 2,352.2 mm
high at the roof, the front fenders 2,456.8 mm wide. The chassis and cab are scaled by the tyres' 1.019 m, the box by
its own scale to the body maker's size and height, the two joined below the box's floor; the frame behind the rear
wheels is lengthened, and the mudflaps, lamps and underride bar stand at the box's rear end, as on the auctioned truck.
Its width is scaled to the box's width at and behind the rear axle and to the 1986 truck's 2,000 mm front track at and
before the front axle, straight between (K). Where the cab's rear wall served as the box's front wall, 1,150 triangles
joining them were removed and one flat panel added as the box's front wall.

Its tyres follow K's rule (round, the centre one radius up, the lowest point on the road): 9.00-20, the centres 0.5095
m up, the outer four 0.5095–0.5097 m in radius and the rear inner two 0.5063–0.5068 m, the lowest points 0.1 to 1.9 mm
above the road, their tracks and widths the model's. Its six wheels are spun: centres (0.9998, 0.5095, 2.1714) and
(−1.0002, 0.5095, 2.1714) front, 0.2667 wide; (0.7721, …) and (−0.7725, …) inner and (1.0364, …) and (−1.0369, …) outer
at z −2.1714, 0.2366 and 0.2644 wide; radius 0.5095, the rims 0.272, a 20-inch rim's radius with an edge (an estimate).

Its eight colors are named by the box's color, a body builder's paint and so without a Ford name; the cab takes four
colors (red, navy, white and yellow: Ford's Candyapple Red, Midnight Blue, Wimbledon White and Bright Yellow, the first
two checked as 1980 medium truck colors). The keys, names and base colors are the stage auditor's, which K accepted
(2026-11-25), provisional:

| Palette      | Name       | Cab           | Logo          | Markers       | Box           |
| ------------ | ---------- | ------------- | ------------- | ------------- | ------------- |
| `white`      | WHITE      | 231, 10, 14   | 1, 140, 229   | 245, 180, 20  | 236, 236, 232 |
| `ivory`      | IVORY      | 231, 10, 14   | 1, 140, 229   | 245, 180, 20  | 232, 224, 200 |
| `aluminum`   | ALUMINUM   | 24, 40, 130   | 196, 22, 30   | 245, 180, 20  | 186, 190, 192 |
| `yellow`     | YELLOW     | 240, 190, 40  | 24, 40, 130   | 236, 236, 232 | 240, 190, 40  |
| `orange`     | ORANGE     | 236, 236, 232 | 24, 40, 130   | 245, 180, 20  | 226, 110, 30  |
| `light-blue` | LIGHT BLUE | 236, 236, 232 | 24, 40, 130   | 245, 180, 20  | 140, 180, 214 |
| `dark-green` | DARK GREEN | 231, 10, 14   | 236, 236, 232 | 245, 180, 20  | 30, 84, 60    |
| `navy`       | NAVY       | 26, 40, 100   | 236, 236, 232 | 245, 180, 20  | 26, 40, 100   |

In `yellow` and `navy` the cab and box are one color; in `yellow` alone the markers are white. The table's blue column
is now the logo's: in `white` and `ivory` it is the logo's blue; the other six keep their earlier values (red, navy,
white), which read better than the logo's blue on their boxes (the stage auditor's choice). The listing's default is
`white`, the model's own. The model is K's `ford-f-700-1980.glb` (SHA-256 `dc9f91c7…`, the branch's head `35103944`, the
earlier model's vertices unmoved and its texture repainted), kept on K's branch `codex/ford-f-700-1980-glb-source`,
never on main; it has no wheel nodes, and its front hub is (0, 0.5095, 2.1714).

**The Nova of 1975.** Its set, `chevrolet-nova-1975`, is baked from K's model of the 1975 Nova 4-Door Sedan by the
F-700's recipe (K, 2026-11-26): the same light, reflections, glare, glass key, 64 directions and brake lamp colors, none
moved for this car. It differs in its one key color, the body's red (200, 20, 26) within 8, its ramps (seven paint
steps, three glass steps and four greys) and its spacing, 0.004 m as the F-150's and the F-700's: at 0.008 m pixels
that no sample reached showed the dark inside, speckling the pictures (the stage auditor baked both). The magenta (255,
0, 255) is the brake lamp. The number plates and badges are flat and blank (K).

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.4097 and −1.4097, GM's 111.0 in wheelbase). It is 4,996 mm long (GM's 196.7 in), 1,361 mm high (53.6
in) and 1,947 mm across the mirrors; the front overhang is 861 mm and the rear 1,316 mm. Its tyres are FR78-14 at 0.663
m across, and its four wheels are spun at that size: centres (±0.7785, 0.3316, 1.4097) m front and (±0.7495, 0.3316,
−1.4097) m rear, GM's 61.3 and 59.0 in tracks, radius 0.3316 and width 0.205; the rims are 0.19 (an estimate).

Its eight liveries are GM's 1975 colors by their names (codes 75, 11, 13, 24, 49, 50, 51 and 64), the model's red
first; the base colors are the stage auditor's, provisional, not measured from paint samples:

| Palette               | Name                | Base color    |
| --------------------- | ------------------- | ------------- |
| `red`                 | RED                 | 200, 20, 26   |
| `white`               | WHITE               | 236, 234, 226 |
| `silver-metallic`     | SILVER METALLIC     | 168, 172, 176 |
| `medium-blue`         | MEDIUM BLUE         | 70, 110, 170  |
| `dark-green-metallic` | DARK GREEN METALLIC | 36, 70, 52    |
| `cream-beige`         | CREAM-BEIGE         | 226, 212, 176 |
| `bright-yellow`       | BRIGHT YELLOW       | 236, 200, 50  |
| `persimmon-metallic`  | PERSIMMON METALLIC  | 190, 84, 40   |

The listing's default is `red`, the model's own. The model is K's `chevrolet-nova-1975.glb` (SHA-256 `46d411d3…`), kept
on K's branch `codex/chevrolet-nova-1975-glb-source`, never on main; it has no wheel nodes, and its front hub is (0,
0.3316, 1.4097).

**The police Nova of 1975.** Its set, `chevrolet-nova-police-1975`, is baked from K's second model by the Nova's
recipe (K, 2026-11-26): the Nova's body, vertex for vertex, with five boxes of roof lamp (120 vertices, standing to
1,505 mm), and its own texture. It differs in four key colors, each its own paint ramp: the body (214, 30, 30), the
doors and roof, white (236, 236, 232), the doors' star, gold (214, 164, 44), and the roof lamp, red (240, 20, 10), each
within 8; its ramps are four, three, one and one steps, two glass steps and three greys, fourteen in all. The model's
body is red because a black key could not be told from the matt black (22, 22, 24) parts; so the recipe's first
livery is `red-and-white`. The star is a few pixels wide in the pictures.

Its four liveries are K's, the white, the star's gold and the lamp's red the same in each; the base colors are the
stage auditor's, provisional:

| Palette            | Name           | Body         |
| ------------------ | -------------- | ------------ |
| `red-and-white`    | RED & WHITE    | 214, 30, 30  |
| `black-and-white`  | BLACK & WHITE  | 34, 34, 38   |
| `green-and-white`  | GREEN & WHITE  | 30, 120, 62  |
| `yellow-and-white` | YELLOW & WHITE | 240, 200, 40 |

The listing's default is `black-and-white`. SELECT VEHICLE offers the colors in the set's order, the table's. The model
is K's `chevrolet-nova-police-1975.glb` (SHA-256 `4ed46430…`), kept on K's branch
`codex/chevrolet-nova-police-1975-glb-source`, never on main.

**The 325i Convertible of 1987.** Its set, `bmw-325i-convertible-1987`, is baked from K's model of the 1987 US E30 325i
Convertible, its top folded and a driver in the left seat, by the F-700's recipe (K, 2026-11-27): the same light,
reflections, glare, glass key, 64 directions and brake lamp colors, none moved for this car. It differs in its one key
color, the red (200, 28, 26) within 8, its ramps (seven paint steps, three glass steps and four greys) and its
spacing, 0.004 m as the F-150's, the F-700's and the Novas'. The key is the body and the driver's clothes, which take
each livery's color with it (K); a white key would have baked the other colors whitish. The round badges and the
`325i` lettering stay (K). The body's sides, from the doors to the rear, have the front fender's section (K). The
magenta (255, 0, 255) is the brake lamp: the red of the rear lamps and the lamp above the boot lid. The rear
indicators' amber is no key color and falls in the greys, so it barely shows.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.2853 and −1.2853, the catalogue's 101.2 in wheelbase). It is 4,490.5 mm long (176.8 in), 1,366 mm high
to the windscreen's frame (the catalogue's 53.9 in, 1,369 mm, is with the top raised, which the definition keeps) and
1,792 mm across the mirrors; the front overhang is 861 mm and the rear 1,059 mm. Its tyres are 195/65 VR14 at 0.6092 m
across, and its four wheels are spun at that size: centres (±0.7036, 0.3046, 1.2853) m front and (±0.7074, 0.3046,
−1.2853) m rear, the catalogue's 55.4 and 55.7 in tracks, radius 0.3046 and width 0.195; the rims are 0.185 (an
estimate). The front tyres' lowest points stand 2 mm above the road.

Its eight liveries are BMW's paint names by their codes (146, 138, 086, 139, 184, 198, 189 and 203), checked as 1987
325 colors in refinish charts (DuPont's of 1987, PaintScratch's 1987 325 list); BMW's 1987 color catalogue was not
read, nor whether the Convertible offered all eight. The two blues are a dark and a light one, to be told apart (K).
The base colors are the stage auditor's, provisional, not measured from paint samples:

| Palette                  | Name                   | Base color    |
| ------------------------ | ---------------------- | ------------- |
| `cinnabar-red`           | CINNABAR RED           | 200, 28, 26   |
| `alpine-white`           | ALPINE WHITE           | 236, 236, 232 |
| `black`                  | BLACK                  | 30, 30, 34    |
| `bronzit-beige-metallic` | BRONZIT BEIGE METALLIC | 150, 128, 100 |
| `delphin-metallic`       | DELPHIN METALLIC       | 112, 118, 122 |
| `royal-blue-metallic`    | ROYAL BLUE METALLIC    | 24, 36, 84    |
| `cirrus-blue-metallic`   | CIRRUS BLUE METALLIC   | 128, 156, 184 |
| `salmon-silver-metallic` | SALMON SILVER METALLIC | 172, 162, 152 |

The listing's default is `alpine-white`, the color of K's model; the recipe's first livery is the key's red, and
SELECT VEHICLE offers the colors in the set's order, so it opens on ALPINE WHITE as 2/8, CINNABAR RED first. The model
is K's `bmw-325i-convertible-1987.glb` (SHA-256 `95834f1d…`), kept on K's branch
`codex/bmw-325i-convertible-1987-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.3046,
1.2853).

**The 300ZX Turbo of 1984.** Its set, `nissan-300zx-turbo-1984`, is baked from K's model of the 1984 US 300ZX Turbo
(Z31, the two-seater, standard roof) by the recipe of the 300ZX 2+2 of 1984, which it replaces, with only the vehicle,
model and wheels replaced (the stage auditor's): the same two key colors, the body's red (200, 20, 26) and the strip that joins the rear lamps (240,
20, 10), each within 8, the same ramps (six and one paint steps, three glass steps, four greys), light, reflections,
glare, glass key, spacing (0.004 m), 64 directions and brake lamp colors, and the same eight liveries. The strip stays a
red lens that does not light, (150, 14, 20) in every livery; its lettering is painted out (K), as is the lettering on
the side sills; the emblem at the rear's upper left stays, though it cannot be read (K). The magenta (255, 0, 255) is
the brake lamp: the red of the rear lamps' upper row. The dark red bar under the spoiler and the lower lenses are as the
model came.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.16 and −1.16, Nissan's 2,320 mm wheelbase). K's model was too wide for its length: its width is scaled
by 0.949 and its height by 0.997 against its length (the model's own note gives the width's scale as 0.954, the stage
auditor's slip; 0.949 is right, corrected in the branch's PR description, the branch not rewritten). It is 4,335 mm
long, 1,717 mm across the body (Nissan's 1,725 mm is with the side molding; the wheel arches' edges, the widest point,
came 4 mm inward when the tyres were moved) and 1,904 mm across the mirrors. Its tyres are P215/60R15 at 0.639 m across,
and its four wheels are spun at that size: centres (±0.7075, 0.3195, 1.16) m front and (±0.7175, 0.3195, −1.16) m rear,
Nissan's 1,415 and 1,435 mm tracks, radius 0.3195 and width 0.215; the rims are 0.225, the bright edge of the model's
wheels measured. Measured on the model, the tyres are round, of radius 0.319 to 0.3225 m (the stage auditor's).

Its eight liveries are the 300ZX 2+2's, Nissan's 1984 300ZX paint names by their codes (013, 002, 505, 210, 218, 106, 226
and 235), checked in refinish charts (paintref.com's 1984 300ZX) and a Z31 color list (xenonzcar.com), and all eight in a refinish paint list for the
1984 cars (paintscratch.com, a secondary source); Nissan's US color catalogue was not read. The base colors are the
stage auditor's, provisional, not measured from paint samples:

| Palette                 | Name                  | Base color    |
| ----------------------- | --------------------- | ------------- |
| `regatta-red`           | REGATTA RED           | 200, 20, 26   |
| `mint-white`            | MINT WHITE            | 236, 238, 232 |
| `thunder-black`         | THUNDER BLACK         | 30, 30, 34    |
| `light-pewter-metallic` | LIGHT PEWTER METALLIC | 176, 172, 164 |
| `dark-pewter-metallic`  | DARK PEWTER METALLIC  | 98, 94, 90    |
| `blue-mist-metallic`    | BLUE MIST METALLIC    | 124, 152, 190 |
| `gold-mist-metallic`    | GOLD MIST METALLIC    | 176, 150, 96  |
| `dark-green-metallic`   | DARK GREEN METALLIC   | 30, 70, 56    |

The listing's default is `regatta-red`, the key's (K's model is grey). The model is K's
`nissan-300zx-turbo-1984.glb` (SHA-256 `30ed4919…`), kept on K's branch `codex/nissan-300zx-turbo-1984-glb-source`,
never on main; it has no wheel nodes, and its front hub is (0, 0.3195, 1.16).

**The police 300ZX Turbo of 1984.** Its set, `nissan-300zx-turbo-police-1984`, is baked from K's second model by the
police 300ZX 2+2's recipe (that car removed in ZT-3) with the vehicle, model, paints, ramps, wheels and liveries
replaced (the stage auditor's):
the 300ZX Turbo's body, to one vertex, with a roof lamp, painted after CISCO HEAT's sedans, the doors white and the roof
the body's color (K). Its three key colors are each its own paint ramp: the body (214, 30, 30), the white (236, 236, 232) and the red lens (240, 20, 10), each within 8, of five, three and one steps, with two glass steps and three greys,
fourteen in all. The red lens is both the roof lamp's red and the strip joining the rear lamps. The star on the doors,
eight-pointed, 0.34 m across, is the body's key, and the `JALECO` on the rear fenders is white, set in DejaVu Sans Bold:
both drawn by the stage auditor after looking at the original's pictures, not copied from them. The roof lamp stands at
the roof's middle, red, white and red, its top 1.439 m above the road. It is a police car that never was.

Its four liveries follow the order of CISCO HEAT's table of car colors, red, blue, yellow and green; the white and the
lens's red are the same in each. The body's red is the recipe's key, the others the stage auditor's, after the
original's table:

| Palette            | Name           | Body        |
| ------------------ | -------------- | ----------- |
| `red-and-white`    | RED & WHITE    | 214, 30, 30 |
| `blue-and-white`   | BLUE & WHITE   | 20, 30, 230 |
| `yellow-and-white` | YELLOW & WHITE | 205, 205, 0 |
| `green-and-white`  | GREEN & WHITE  | 0, 148, 0   |

The listing's default is `red-and-white`, the key's and the set's first. The model is K's
`nissan-300zx-turbo-police-1984.glb` (SHA-256 `6d64b65f…`), kept on K's branch
`codex/nissan-300zx-turbo-police-1984-glb-source`, never on main; its front hub is (0, 0.3195, 1.16).

**The Econoline E-150 of 1983.** Its set, `ford-econoline-e-150-1983`, is baked from K's model of the 1983 US Econoline
E-150 Regular Van on the 138 in wheelbase, a converted van with a roof rack, a ladder and a spare tyre on the rear doors
and a guard on the front bumper, by the 325i Convertible's recipe (K, 2026-11-27): the same light, reflections, glare,
glass key, ramps (seven paint steps, three glass steps and four greys), spacing (0.004 m), 64 directions and brake lamp
colors, none moved for this van. It differs in its one key color, the body's red (200, 20, 26) within 8. K asked for
the wipers to be taken off, the debris on the right side (two boxes and a plate) levelled and painted, the rear ladder
chrome all over and the roof's lengthwise ribs body colour; the garbled lettering and emblems stay (K). The chrome (the
bumpers, the guard, the ladder, the rack) and the wheels fall in the greys. The magenta (255, 0, 255) is the brake
lamp: the red lenses on the rear face.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.7526 and −1.7526, Ford's 138 in wheelbase). It is 5,253 mm long bumper to bumper (Ford's 206.8 in; the
guard ahead and the spare tyre behind stand outside it, 5,488 mm end to end, and the definition keeps 5.253 m), 2,057 mm
high to the painted roof (Ford's 81.0 in; the rack's top is 2,085 mm), 2,030 mm across the body (Ford's 79.9 in) and
2,364 mm across the mirrors. The overhangs, 617 mm front and 1,130 mm rear, are the model's own share (Ford gives none).
Its tyres are P225/75R15 at 0.7185 m across, and its four wheels are spun at that size: centres (±0.8814, 0.3593,
1.7526) m front and (±0.8509, 0.3593, −1.7526) m rear, Ford's 69.4 and 67.0 in tracks, radius 0.3593 and width 0.225;
the rims are 0.19 (an estimate). Measured on the model, the tracks are 1.769 and 1.707 m and the tyres' lowest points
stand 0 to 1 mm above the road (the stage auditor's). The model's own note (`extras.note`) is from before the ladder and
the roof's ribs were changed; the branch's commit message is the right account.

Its eight liveries are Ford's 1983 Econoline paint names by their codes (2K, 9Q, 9A, 1G, 3L, 31, 5U and 1C), from a
refinish chart of 1983 Econoline colors (paintscratch.com) and a table of 1983 Ford truck colors (paintref.com), whose
names are taken where the two differ; Ford's 1983 color catalogue was not read. DARK WALNUT METALLIC (5U) stands for
the brown because MEDIUM DARK BROWN METALLIC (5Q) passes the 24-character limit of a color's name. The base colors are
the stage auditor's, provisional, not measured from paint samples:

| Palette                  | Name                   | Base color    |
| ------------------------ | ---------------------- | ------------- |
| `candyapple-red`         | CANDYAPPLE RED         | 200, 20, 26   |
| `light-desert-tan`       | LIGHT DESERT TAN       | 222, 190, 138 |
| `wimbledon-white`        | WIMBLEDON WHITE        | 236, 234, 222 |
| `silver-metallic`        | SILVER METALLIC        | 168, 172, 176 |
| `midnight-blue-metallic` | MIDNIGHT BLUE METALLIC | 22, 30, 62    |
| `light-cadet-blue`       | LIGHT CADET BLUE       | 134, 162, 188 |
| `dark-walnut-metallic`   | DARK WALNUT METALLIC   | 76, 50, 34    |
| `raven-black`            | RAVEN BLACK            | 26, 26, 28    |

The listing's default is `light-desert-tan`, near the beige of K's model; the recipe's first livery is the key's red,
and SELECT VEHICLE offers the colors in the set's order, so it opens on LIGHT DESERT TAN as 2/8, CANDYAPPLE RED first.
The model is K's `ford-econoline-e-150-1983.glb` (SHA-256 `bbaddb68…`), kept on K's branch
`codex/ford-econoline-e-150-1983-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.3593,
1.7526).

**The Morris 850 of 1960.** Its set, `morris-850-1960`, is baked from K's model of BMC's ADO15 (Mark I) as sold in the
United States in 1960 as the Morris 850, left-hand drive, by the Econoline E-150's recipe (the stage auditor's): the
same one key color, the body's red (200, 20, 26) within 8, the same light, reflections, glare, glass key, ramps (seven
paint steps, three glass steps and four greys), spacing (0.004 m), 64 directions and brake lamp colors, none moved for
this car. K (2026-11-30) asked for the windows and their rubbers to be glass, every pane one smooth surface; for the
forward of each door window's two upright lines to be kept and the rear one made glass; for the wipers to be taken off;
and for the red bleed on the bright parts to be cleaned. The wipers' posts are painted over in the body color and stand
as bumps of about 3 cm; their arms could not be told from the bright strip at the windscreen's foot and stay on it. The
emblems, grille, lamps, bumpers, mirrors, filler cap, wheels and tail pipe are as the model came; the bright parts and
the wheels fall in the greys. The magenta (255, 0, 255) is the brake lamp: the red lower lens of each rear lamp alone;
the amber lenses above stay as the model has them.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.018 and −1.018, BMC's 2,036 mm wheelbase). It is sized bumper to bumper to the definition's 3,054 mm,
the overhangs, 497 mm front and 521 mm rear, keeping the model's own share (BMC gives none); it is 1,410 mm across the
body and 1,427 mm across the mirrors, and its height is the roof's, 1,346 mm. Its tyres are 5.20-10, drawn at a
present-day 5.20-10's size (0.500 m across, 0.128 m wide; a seller's figures, a secondary source), and its four wheels
are spun at that size: centres (±0.6065, 0.25, 1.018) m front and (±0.5825, 0.25, −1.018) m rear, the 1960 car's
1,213 and 1,165 mm tracks, radius 0.25 and width 0.128; the rims are 0.148, the model's edge between wheel and tyre
measured (0.147–0.149 m). Measured on the model, the tracks are 1.213 and 1.165 m and the tyres' lowest points stand
0.1 to 0.2 mm above the road (the stage auditor's). The wheels drawn are the tyre's nominal size, not the 0.239 m its
driving uses.

Its three liveries are the colors BMC's US sheet of 1960 names, "White, Red or Blue", given the names of the three
colors the Morris Mini-Minor was launched in, from an extract of a magazine's article (a secondary source); that the
US car's three were these is the stage auditor's estimate. The base colors are the stage auditor's, provisional, not
measured from paint samples:

| Palette             | Name              | Base color    |
| ------------------- | ----------------- | ------------- |
| `cherry-red`        | CHERRY RED        | 200, 20, 26   |
| `clipper-blue`      | CLIPPER BLUE      | 112, 152, 190 |
| `old-english-white` | OLD ENGLISH WHITE | 236, 230, 208 |

The listing's default is `cherry-red`, the key's, the recipe's first livery, so SELECT VEHICLE opens on CHERRY RED as
1/3. The model is K's `morris-850-1960.glb` (SHA-256 `b59d336c…`), kept on K's branch
`codex/morris-850-1960-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.25, 1.018).

**The Cargo CF6000 of 1986.** Its set, `ford-cargo-cf-6000-1986`, is baked from K's model of the 1986 US Ford Cargo
CF6000, a cab-over on the 153 in wheelbase with a 16 ft × 96 in dry van body, by the F-700's recipe (K, 2026-11-30): the
same light, reflections, glare, glass key, four key colors with their ramps (three steps of red, two of blue, one of
yellow and three of white, two glass steps and three greys), spacing (0.004 m), 64 directions, brake lamp colors and
eight liveries, none moved for this truck. The red (231, 10, 14) is the cab and the rear bumper; the blue (24, 40, 130)
and the yellow (245, 180, 20) are the SUPER OUTRIDE logo on the box's sides and the markers; the white (236, 236, 232)
is the box. The logo is painted in the keys, so a livery recolors it with the rest (K). The magenta (255, 0, 255) is the
brake lamp: the two lamps low on the box's rear (the stage auditor's choice; K may paint them).

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.9431 and −1.9431, Ford's 153 in wheelbase). It is 7,305.9 mm long, 3,413.6 mm high to the roof's corner
fittings (3,370 mm to the roof), 2,581 mm across its widest painted part, the cab, and 2,717.8 mm across the mirrors;
the front overhang is 1,338.6 mm. The box is 5,020 × 2,438 × 2,169 mm and stands 1,201 mm up, the F-700's box
lengthened by 2 ft (an estimate of its outer length). Its tyres are 10R22.5, round, the centres 0.5095 m up (1.019 m
across, an estimate), the lowest points −0.2 to +0.6 mm from the road. Its six wheels are spun: (1.0233, 0.5095,
1.9431) and (−1.0189, 0.5095, 1.9431) front, 0.3083 and 0.2972 wide; (0.7839, …) and (−0.7903, …) inner and (1.084, …)
and (−1.0851, …) outer at z −1.9431, 0.2843 and 0.2738 wide; radius 0.5095, the rims 0.3 (an estimate). Its front track
measures 2.0422 m and its rear duals' centres 1.8679 m.

Its eight colors are the F-700's, the same keys, names and base colors, `white` the model's own and the listing's
default. The model is K's `ford-cargo-cf-6000-1986.glb` (SHA-256 `dbd51a68…`), kept on K's branch
`codex/ford-cargo-cf-6000-1986-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.5095,
1.9431).

**The SJ 410 Pick-up of 1983.** Its set, `suzuki-sj-410-pick-up-1983`, is baked from K's model of Suzuki's
long-wheelbase SJ 410 Pick-up (SJ410K) as sold in West Germany in 1983, left-hand drive, by the Econoline E-150's recipe
(the stage auditor's): the same one key color, the body's red (200, 20, 26) within 8, the same light, reflections,
glare, glass key, ramps (seven paint steps, three glass steps and four greys), spacing (0.004 m), 64 directions and
brake lamp colors, none moved for this truck. K (2026-11-30) asked for the height's proportion to be corrected, the
windows made glass, each one smooth surface, with the two upright bars behind the cab kept; the bump at the roof's front
centre levelled; the red parts of each rear lamp made the brake lamp and its garbled middle one grey; and the inside of
the bed all body colour, the bulkhead and its holes with it. The garbled letters on the bonnet's front and SUZUKI on the
tailgate are kept (K). The bump's trace stays at the windscreen's top edge, about 10 cm wide and 1.5 cm high, and a
sliver of red, about 7 mm, stays inside each rear lamp's frame without being brake lamp. The bumpers, grille, mirrors,
mud flaps and underside are matte black, the wheels, headlamps, indicators and reflectors as the model came; they fall
in the greys. The magenta (255, 0, 255) is the brake lamp.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.1875 and −1.1875, the catalogue's 2,375 mm wheelbase). K's model stood 83 mm (4.9 %) too tall for its
length, its plan right: its height alone is scaled by 0.953, to the cab's roof at 1,690 mm. It is 3,890 mm long, the
overhangs, 661 mm front and 854 mm rear, keeping the model's own share (the catalogue gives none), and 1,460 mm across
the painted body's widest point, the front wings, and 1,722 mm across the mirrors. Its tyres are 195 SR 15, drawn at
their nominal size (0.701 m across, as an 82 series, an estimate; 0.195 m wide), and its four wheels are spun at that
size: centres (±0.605, 0.3505, 1.1875) m front and (±0.61, 0.3505, −1.1875) m rear, the catalogue's 1,210 and 1,220 mm
tracks, radius 0.3505 and width 0.195; the rims are 0.209, the model's edge between wheel and tyre measured (0.206–0.210
m). Measured on the model, the tyres are 0.701–0.702 m across and their lowest points stand 0.1 to 0.9 mm above the road
(the stage auditor's).

Its three liveries, for the original's truck's three, take the names of a table of Suzuki colors of 1979 to 1986 on a
forum (13G, 01T and 04T; suzukiclubuk.co.uk, a secondary source); whether the 1983 West German pick-up was offered in
them was not checked, and no primary source for the names was found. The base colors are the stage auditor's,
provisional, not measured from paint samples:

| Palette          | Name           | Base color    |
| ---------------- | -------------- | ------------- |
| `apple-red`      | APPLE RED      | 200, 20, 26   |
| `francois-white` | FRANCOIS WHITE | 236, 232, 220 |
| `pastel-blue`    | PASTEL BLUE    | 150, 186, 214 |

The listing's default is `apple-red`, the model's red, the key's and the recipe's first livery, so SELECT VEHICLE opens
on APPLE RED as 1/3. The model is K's `suzuki-sj-410-pick-up-1983.glb` (SHA-256 `4c5fc577…`), kept on K's branch
`codex/suzuki-sj-410-pick-up-1983-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.3505,
1.1875).

**The 240D of 1977.** Its set, `mercedes-benz-240d-1977`, is baked from K's model of the W123 240D as sold in the United
States in 1977, with its large bumpers and round lamps, by the Econoline E-150's recipe (the stage auditor's): the same
one key color, the body's red (200, 20, 26) within 8, the same light, reflections, glare, glass key, ramps (seven paint
steps, three glass steps and four greys), spacing (0.004 m), 64 directions and brake lamp colors, none moved for this
car. K (2026-11-30) asked for the moulding running straight along each side to be body colour, and for the emblems, the
star and the garbled lettering on the boot lid, to stay. The star on the bonnet was reddish as it came and shows the
same pale red on every color; the moulding's ridge stays, only its color changed; the rear lamps' outer ends are amber
on the left and reddish on the right, as the model came. The bumpers, grille, wheels and bright parts fall in the greys.
The magenta (255, 0, 255) is the brake lamp.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.3975 and −1.3975, the 2,795 mm wheelbase). K's model was 1.1 % narrow and 3.1 % tall for its length: its
width is scaled by 1.011 and its height by 0.969. It is 4,849 mm long with the US bumpers, the overhangs, 824 mm front
and 1,230 mm rear, keeping the model's own share (the sources give none), 1,786 mm across the body and 1,866 mm across
its two mirrors, and 1,438 mm high. Its tyres are 175 SR 14, drawn at their nominal size (0.643 m across, as an 82
series, an estimate; 0.175 m wide), and its four wheels are spun at that size: centres (±0.744, 0.3213, 1.3975) m front
and (±0.723, 0.3213, −1.3975) m rear, the 1,488 and 1,446 mm tracks, radius 0.3213 and width 0.175; the rims are 0.233,
the model's edge between wheel and tyre measured (0.232–0.234 m). Measured on the model, the tyres are 0.643 m across
and their lowest points stand 0.2 to 1.0 mm above the road (the stage auditor's).

Its eight liveries take the names and codes of a paint seller's list of 1977 Mercedes-Benz colors (paintscratch.com, a
secondary source; 568, 737, 623, 606, 735, 504, 867 and 040); ASTRAL SILVER is the list's Astro Silver Metallic,
Astralsilber in German. Whether the 1977 US 240D was offered in them was not checked; no US color list was read. The
base colors but the key's red are the stage auditor's, provisional, not measured from paint samples:

| Palette           | Name            | Base color    |
| ----------------- | --------------- | ------------- |
| `signal-red`      | SIGNAL RED      | 200, 20, 26   |
| `classic-white`   | CLASSIC WHITE   | 236, 234, 224 |
| `light-ivory`     | LIGHT IVORY     | 226, 214, 176 |
| `maple-yellow`    | MAPLE YELLOW    | 214, 170, 60  |
| `astral-silver`   | ASTRAL SILVER   | 168, 172, 176 |
| `english-red`     | ENGLISH RED     | 150, 52, 44   |
| `caledonia-green` | CALEDONIA GREEN | 70, 104, 84   |
| `black`           | BLACK           | 26, 26, 28    |

The listing's default is `signal-red`, the model's red, the key's and the recipe's first livery, so SELECT VEHICLE opens
on SIGNAL RED as 1/8. The model is K's `mercedes-benz-240d-1977.glb` (SHA-256 `832aa76f…`), kept on K's branch
`codex/mercedes-benz-240d-1977-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.3213,
1.3975).

**The Wrangler of 1987.** Its set, `jeep-wrangler-1987`, is baked from K's model of the Jeep Wrangler YJ of 1987 with a
bikini top, by the Econoline E-150's recipe (the stage auditor's): the same one key color, the body's red (200, 20, 26)
within 8, the same light, reflections, glare, glass key, ramps (seven paint steps, three glass steps and four greys),
spacing (0.004 m), 64 directions and brake lamp colors, none moved for this car. K (2026-11-30) kept the model's driver
and left it without a spare tyre on the rear. The bikini top, the roll bar, the flares, the bumpers and the mirrors are
matte black; the driver and the seats are not the key's color and show greyish on every livery. The only glass is the
windscreen's front face; the faces behind it, seen from the rear, are matte black. The magenta (255, 0, 255) is the
brake lamp.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.1865 and −1.1865, the 2,373 mm wheelbase). K's model had a wheelbase 4.6 % short for its width: the
axles are moved apart and the part ahead of the front tyres shortened by about 4 cm, so that the front bumper is about 4
cm thinner than the model's, to AMC's 607 mm front overhang. It is 3,808 mm long without a spare (AMC's 3,862 mm is to
the spare), its rear the model's shape at the width's scale (828 mm behind the rear axle), 1,676 mm across the flares
and 2,107 mm across the mirrors, and its bikini top is laid at the open body's 1,744 mm. Its tyres are P215/75R15, drawn
at their nominal size (0.7035 m across, 0.215 m wide), and its four wheels are spun at that size: centres (±0.7365,
0.35175, ±1.1865) m, AMC's 1,473 mm tracks, radius 0.35175 and width 0.215; the rims are 0.202, the model's edge between
wheel and tyre measured (0.200–0.205 m). At these nominal values each tyre's outer face stands about 6 mm outside its
flare. Measured on the model, the tyres are 0.704 m across and their lowest points stand 0.1 to 0.6 mm above the road
(the stage auditor's).

Its eight liveries take the names and codes of paint charts of 1987 AMC and Jeep colors (uniquecarsandparts.com.au,
paintscratch.com, secondary sources; BE, 9B, AB, 2B, AJ, 3D, 4M and P1); whether the 1987 Wrangler was offered in them
was not checked (AMC's kit says only that metallic paints were offered), and K has not seen them. The base colors but
the key's red are the stage auditor's, provisional, not measured from paint samples:

| Palette                | Name                 | Base color    |
| ---------------------- | -------------------- | ------------- |
| `colorado-red`         | COLORADO RED         | 200, 20, 26   |
| `olympic-white`        | OLYMPIC WHITE        | 238, 236, 228 |
| `beige`                | BEIGE                | 206, 184, 146 |
| `sun-yellow`           | SUN YELLOW           | 236, 196, 40  |
| `medium-blue-metallic` | MEDIUM BLUE METALLIC | 58, 92, 150   |
| `sterling-metallic`    | STERLING METALLIC    | 170, 174, 178 |
| `charcoal-metallic`    | CHARCOAL METALLIC    | 72, 74, 78    |
| `classic-black`        | CLASSIC BLACK        | 26, 26, 28    |

The listing's default is `colorado-red`, the model's red, the key's and the recipe's first livery, so SELECT VEHICLE
opens on COLORADO RED as 1/8. The model is K's `jeep-wrangler-1987.glb` (SHA-256 `84aff113…`), kept on K's branch
`codex/jeep-wrangler-1987-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.35175, 1.1865).

**The LTD Country Squire of 1979.** Its set, `ford-ltd-country-squire-1979`, is baked from K's model of the 1979 US Ford
LTD Country Squire by the Econoline E-150's recipe with two key colors (the stage auditor's): the body's Pastel Chamois
(236, 208, 122), the model's own color, and the woodgrain's brown (92, 48, 26), each within 8, of five and two steps;
the same light, reflections, glare, glass key (three steps), greys (four), spacing (0.004 m), 64 directions and brake
lamp colors, none moved for this car, fourteen steps in all as the Econoline's. K (2026-11-30) asked for the woodgrain
to be the same on every color, the rest of the body the body's key; the roof rack silver; and each side and rear window
ringed, from the inside, by the glass, a bright moulding, matte black and an outer bright moulding. The woodgrain is one
brown, without grain. The light trim round the wood and the tailgate's handle are body colour. Round the side windows
the rings are as the model's bands: silver to 17 mm from the glass, matte black to 34 mm and silver to 52 mm; round the
rear window the black is wider above and below, so the outer silver is the 16 mm before the body colour, its upper edge
jagged as the model's. The windscreen's frame is as the model came. The roof rack is all silver; the bumpers, grille,
wheel covers, mouldings and rack fall in the same four greys. The magenta (255, 0, 255) is the brake lamp, the red of
the rear lamps; the small red side lamps and the amber front lamps fall in the greys. The garbled emblems on the fenders
and the tailgate are as the model came.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.453 and −1.453, Ford's 2,906 mm wheelbase). K's model had its length and width right and stood 9.6 % too
tall: its height alone is scaled by 0.912, to the roof panel's 1,443 mm (the roof rack's top is 1,451 mm). It is 5,453
mm long, the overhangs, 1,091 mm front and 1,456 mm rear, keeping the model's own share (Ford gives none), and 2,014 mm
across the body and 2,051 mm across the mirrors. Its tyres were moved 7 to 8 cm inward each side to Ford's tracks. They
are GR78-14, drawn at 0.685 m across (a secondary source) and 0.215 m wide (an estimate), and its four wheels are spun
at that size: centres (±0.79, 0.3425, 1.453) m front and (±0.7875, 0.3425, −1.453) m rear, Ford's 1,580 and 1,575 mm
tracks, radius 0.3425 and width 0.215; the rims are 0.193, the wheel cover's outer edge measured (the white band is the
tyre's). Measured on the model, the tyres are 0.685 m across and their lowest points stand 0.0 to 1.3 mm above the road
(the stage auditor's).

Its two liveries are the two colors Ford's 1979 catalogues show for the Country Squire, by their catalogue names and
codes (5P and 8N); the whole 1979 LTD color list was not read. The woodgrain's brown is the same in both (K). The base
colors are the stage auditor's, the body's first the model's own; DARK CORDOVAN METALLIC's is an estimate:

| Palette                  | Name                   | Body          | Woodgrain  |
| ------------------------ | ---------------------- | ------------- | ---------- |
| `pastel-chamois`         | PASTEL CHAMOIS         | 236, 208, 122 | 92, 48, 26 |
| `dark-cordovan-metallic` | DARK CORDOVAN METALLIC | 78, 34, 36    | 92, 48, 26 |

The listing's default is `pastel-chamois`, the model's color, the key's and the recipe's first livery, so SELECT VEHICLE
opens on PASTEL CHAMOIS as 1/2. The model is K's `ford-ltd-country-squire-1979.glb` (SHA-256 `71c8ce50…`), kept on K's
branch `codex/ford-ltd-country-squire-1979-glb-source`, never on main; it has no wheel nodes, and its front hub is (0,
0.3425, 1.453). The branch's commit message gives K's original model as 146,091,216 bytes, the stage auditor's slip: it
was 147,607,252 bytes, SHA-256 `c065f059…` (corrected in that PR's description; the branch is not rewritten).

**The Supra Turbo of 1987.** Its set, `toyota-supra-turbo-1987`, is baked from K's model of the 1987 US Toyota Supra
Turbo (A70) with the fixed roof, by the Econoline E-150's recipe with only the vehicle, model, wheels and liveries
replaced (the stage auditor's): the same one key color, the body's red (200, 20, 26) within 8, the same light,
reflections, glare, glass key, ramps (seven paint steps, three glass steps and four greys), spacing (0.004 m), 64
directions and brake lamp colors. K (2026-12-01) asked for the brake lamp to be the tail lamps' red outside their
upright dividers alone (0.455 m from the centreline); the red inside them is as the model came. The wing's central lamp
is a brake lamp too (the stage auditor's choice). The glass is six panes, the windscreen, the hatch, the two doors' and
the two beside the hatch, each ringed in matte black. The garbled lettering, the front lamps, the mirrors' glass, the
wheels and the two tail pipes on the left are as the model came. The magenta (255, 0, 255) is the brake lamp.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.298 and −1.298, Toyota's 2,596 mm wheelbase). K's model was 3.6 % wide and 4.6 % tall for its length:
its width is scaled by 0.964 and its height by 0.954. It is 4,620 mm long, the overhangs, 954 mm front and 1,070 mm
rear, keeping the model's own share (the catalogue gives none), 1,745 mm across the body and 1,858 mm across the
mirrors, and 1,311 mm high. Its tyres are 225/50VR16, drawn at their nominal size (0.6314 m across, 0.225 m wide), and
its four wheels are spun at that size: centres (±0.743, 0.3157, ±1.298) m, Toyota's 1,486 mm tracks, radius 0.3157 and
width 0.225; the rims are 0.24, the bright part of the model's wheel measured to its outer edge.

Its seven liveries are the catalogue's colors for the Turbo but its two two-tones, by the names another stage auditor
read from the catalogue's color table; whether the catalogue writes METALLIC as here was not checked, and K has not seen
them. The base colors but the key's red are the stage auditor's, provisional, not measured from paint samples:

| Palette               | Name                | Base color    |
| --------------------- | ------------------- | ------------- |
| `red-pearl`           | RED PEARL           | 200, 20, 26   |
| `white-pearl`         | WHITE PEARL         | 238, 236, 228 |
| `dark-blue-pearl`     | DARK BLUE PEARL     | 22, 32, 72    |
| `amethyst-metallic`   | AMETHYST METALLIC   | 96, 62, 98    |
| `brown-metallic`      | BROWN METALLIC      | 92, 64, 48    |
| `light-blue-metallic` | LIGHT BLUE METALLIC | 150, 180, 208 |
| `black-metallic`      | BLACK METALLIC      | 28, 28, 32    |

The listing's default is `red-pearl`, the model's red, the key's and the recipe's first livery, so SELECT VEHICLE opens
on RED PEARL as 1/7. The model is K's `toyota-supra-turbo-1987.glb` (SHA-256 `21ba6b6e…`), kept on K's branch
`codex/toyota-supra-turbo-1987-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.3157,
1.298).

**The Sedan deVille of 1980.** Its set, `cadillac-sedan-deville-1980`, is baked from K's model of the 1980 US Cadillac
Sedan deVille by the LTD Country Squire's recipe with two key colors (the stage auditor's): the body's Bordeaux Red (80,
16, 32) and the cloth roof's (104, 52, 72), both the model's own colors, each within 8, of five and two steps; the same
light, reflections, glare, glass key (three steps), greys (four), spacing (0.004 m), 64 directions and brake lamp colors,
none moved for this car, fourteen steps in all. Each livery is a body color and a roof color, as the real car's two
(K). The magenta (255, 0, 255) is the brake lamp, the red of the tall rear lamps. The tyres' black does not reach over
the rear fenders, and the rear doors' glass is glass to its rear edge, the small window behind the divider included (K).
The front and rear fenders hang over the tyres, as K's model has them.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.5425 and −1.5425, Cadillac's 3,085 mm wheelbase). K's model was 3.8 % too wide and 9.8 % too tall for
its length and its wheelbase 2.1 % short: its width is scaled by 0.963 and its height by 0.911, and the length between
the axles stretched by 2.7 %. It is 5,614 mm long and 1,932 mm across the body as measured (a secondary source's 1,941
mm), 1,966 mm across the mirrors. Its tyres are P215/75R15, drawn at 0.7035 m across, round, and its four wheels are
spun at that size: centres (±0.784, 0.35175, 1.5425) m front and (±0.771, 0.35175, −1.5425) m rear, Cadillac's 1,568
and 1,542 mm tracks, radius 0.35175 and width 0.215; the rims are 0.21, the wire wheel cover's edge (the white band is
the tyre's).

Its eight liveries are Cadillac colors of 1980 by name: STEEL BLUE (the catalogue's Sedan deVille, the roof the same
color), SAXONY RED (its Coupe deVille, a white roof), SABLE BLACK, COLONIAL YELLOW, TWILIGHT BLUE and DESERT SAND
FIREMIST (its other models' pictures), all from the catalogue (a primary source); BORDEAUX RED (a refinish list's "Dark
Claret (Bordeaux Red) Metallic") and COTILLION WHITE from a refinish paint list for 1980 (a secondary source). The
catalogue has no color page, and which body and roof pairs the Sedan deVille offered was not checked. The base colors
but BORDEAUX RED's are the stage auditor's estimates:

| Palette                | Name                 | Body          | Roof          |
| ---------------------- | -------------------- | ------------- | ------------- |
| `bordeaux-red`         | BORDEAUX RED         | 80, 16, 32    | 104, 52, 72   |
| `steel-blue`           | STEEL BLUE           | 122, 150, 182 | 100, 126, 158 |
| `saxony-red`           | SAXONY RED           | 168, 24, 30   | 236, 236, 230 |
| `cotillion-white`      | COTILLION WHITE      | 236, 236, 230 | 236, 236, 230 |
| `sable-black`          | SABLE BLACK          | 26, 26, 28    | 34, 34, 36    |
| `colonial-yellow`      | COLONIAL YELLOW      | 226, 208, 134 | 226, 208, 134 |
| `twilight-blue`        | TWILIGHT BLUE        | 28, 40, 78    | 36, 48, 88    |
| `desert-sand-firemist` | DESERT SAND FIREMIST | 178, 152, 120 | 160, 134, 104 |

The listing's default is `bordeaux-red`, the model's color, the keys' and the recipe's first livery, so SELECT VEHICLE
opens on BORDEAUX RED as 1/8. The model is K's `cadillac-sedan-deville-1980.glb` (SHA-256 `65649bf6…`), kept on K's
branch `codex/cadillac-sedan-deville-1980-glb-source`, never on main; it has no wheel nodes, and its front hub is (0,
0.35175, 1.5425).

**The police Sedan deVille of 1980.** Its set, `cadillac-sedan-deville-police-1980`, is baked from K's second model by
the police 300ZX Turbo's recipe with the vehicle, model and wheels replaced (the stage auditor's): the Sedan deVille's
body with a roof lamp, painted after CISCO HEAT's Cadillac (K), its four doors, roof and pillars white. Its three key
colors are each its own paint ramp: the body (214, 30, 30), the white (236, 236, 232) and the roof lamp's red lens (240,
20, 10), each within 8, of five, three and one steps, with two glass steps and three greys, fourteen in all. The star on
the front doors, eight-pointed, 0.46 m across, is the body's key, and the `JALECO` on the rear fenders is white, set in
DejaVu Sans Bold: both drawn by the stage auditor after looking at the original's pictures, not copied from them. The
roof lamp is red, white and red, its top 1.557 m above the road.

Its four liveries are the police 300ZX Turbo's, in the order of CISCO HEAT's table of car colors; the white and the
lens's red are the same in each:

| Palette            | Name           | Body        |
| ------------------ | -------------- | ----------- |
| `red-and-white`    | RED & WHITE    | 214, 30, 30 |
| `blue-and-white`   | BLUE & WHITE   | 20, 30, 230 |
| `yellow-and-white` | YELLOW & WHITE | 205, 205, 0 |
| `green-and-white`  | GREEN & WHITE  | 0, 148, 0   |

The listing's default is `red-and-white`, the key's and the set's first. The model is K's
`cadillac-sedan-deville-police-1980.glb` (SHA-256 `6a7626ef…`), kept on K's branch
`codex/cadillac-sedan-deville-police-1980-glb-source`, never on main; its front hub is (0, 0.35175, 1.5425).

**The Firebird Trans Am of 1979.** Its set, `pontiac-firebird-trans-am-1979`, is baked from K's model of the 1979 US
Pontiac Firebird Trans Am by the 240D's recipe with two key colors (the stage auditor's): the body's red (200, 20, 26)
and the gold (214, 164, 44), each within 8, of six and one steps; the same light, reflections, glare, glass key (three
steps), greys (four), spacing (0.004 m), 64 directions and brake lamp colors, none moved for this car, fourteen steps in
all as the 240D's. The gold is K's bird on the bonnet, in K's drawing's outline filled with gold (its 9 mm lines alone
broke apart in the baked pictures; 1.25 m across, not drawn over the scoop), and `TRANS AM` on the smoothed rear panel,
in square letters the stage auditor drew, 50 mm high and 0.735 m across, a short gold band in the baked pictures; it is
the same gold in every livery (K). The fenders' and doors' lettering is painted out and smoothed (K). The key is the red,
not the default black: a black key could not be told from the glass (10, 10, 12) and the matte black (22, 22, 24). The
magenta (255, 0, 255) is the brake lamp, the red band under the black rear lamps (the real car's whole black lens
lights). The small bird on the rear pillars, the lamps, grille, wheels, underside and the windows' shapes are as the
model came.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.374 and −1.374, Pontiac's 2,748 mm wheelbase). K's model was 14 % too wide and 17.5 % too tall for its
length; its height was fitted in two steps, the tyres' scale up to the wheel arches' tops and a stronger one above, so
that tyres of the real size fit the arches; the windows' lower line stands 0.91 m above the road, 5 cm above the
catalogue's side view's about 0.86 m. It is 5,032 mm long; the overhangs, 1,151 mm front and 1,133 mm rear, keep the
model's own share (Pontiac's are not read). Its tyres are 225/70R15, drawn at 0.696 m across and 0.225 m wide, and its
four wheels are spun at that size: centres (±0.7785, 0.348, 1.374) m front and (±0.762, 0.348, −1.374) m rear,
Pontiac's 1,557 and 1,524 mm tracks, radius 0.348 and width 0.225; the rims are 0.235, the model's wheels' outer edge
measured (the model draws them larger than the real 15 in, not corrected). Measured on the model, the tyres are 0.696
to 0.699 m across and their lowest points stand 0.0 to 0.1 mm above the road (the stage auditor's).

Its eight liveries are eight of the nine colors Pontiac's 1979 catalogues (primary sources) offer on the Trans Am, by
their catalogue names; 51 Sundance Yellow is left out, eight colors being the limit (the stage auditor's choice). The
gold is the same in each (K). The base colors but the red's are the stage auditor's estimates, from the catalogue's
color samples:

| Palette           | Name            | Body          | Gold         |
| ----------------- | --------------- | ------------- | ------------ |
| `mayan-red`       | MAYAN RED       | 200, 20, 26   | 214, 164, 44 |
| `starlight-black` | STARLIGHT BLACK | 26, 26, 28    | 214, 164, 44 |
| `cameo-white`     | CAMEO WHITE     | 236, 234, 224 | 214, 164, 44 |
| `platinum`        | PLATINUM        | 168, 172, 176 | 214, 164, 44 |
| `atlantis-blue`   | ATLANTIS BLUE   | 30, 104, 140  | 214, 164, 44 |
| `nocturne-blue`   | NOCTURNE BLUE   | 20, 28, 54    | 214, 164, 44 |
| `solar-gold`      | SOLAR GOLD      | 200, 120, 30  | 214, 164, 44 |
| `heritage-brown`  | HERITAGE BROWN  | 64, 36, 28    | 214, 164, 44 |

The listing's default is `starlight-black` (K), not the key's first livery, as the 928 S4's `black` is; in black the
body's brightest step comes out near white, as the ramps are made. The model is K's
`pontiac-firebird-trans-am-1979.glb` (SHA-256 `d905ad5c…`), kept on K's branch
`codex/pontiac-firebird-trans-am-1979-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.348,
1.374).

**The Corvette C4 of 1984.** Its set, `corvette-c4-1984`, is baked from K's model of the 1984 US Corvette coupe, in
place of the provisional set drawn by shape authoring, by the Econoline E-150's recipe with only the vehicle, model,
wheels and liveries replaced (the stage auditor's): the same one key color, the body's red (200, 20, 26) within 8, the
same light, reflections, glare, glass key, ramps (seven paint steps, three glass steps and four greys), spacing (0.004
m), 64 directions and brake lamp colors. The brake lamp is the red lens inside the silver ring of each of the four round
rear lamps. The garbled lettering on the rear plate and above it was removed and painted body colour, its surface
smoothed, though a faint trace shows at a slant; the readable "CORVETTE" on the front plate stays. The windows are as
K's model has them: made one surface each, the doors' glass would have moved up to 60 mm. The magenta (255, 0, 255) is
the brake lamp.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.2215 and −1.2215, the catalogue's 2,443 mm wheelbase). K's model was 4.3 % wide and 11.7 % tall for its
length: its width is scaled by 0.959 and its height by 0.895, one step being enough (the arches stand 15 mm above the
true-size tyres). It is 4,483 mm long, the overhangs, 990 mm front and 1,050 mm rear, keeping the model's own share (the
catalogue gives none), 1,803 mm across the body and 1,882 mm across the mirrors, and 1,186 mm high. Its tyres are
P215/65R15, drawn at their nominal size (0.6605 m across, 0.215 m wide), and its four wheels are spun at that size:
centres (±0.757, 0.33, 1.2215) m front and (±0.767, 0.33, −1.2215) m rear, the catalogue's 1,514 and 1,534 mm tracks,
radius 0.33 and width 0.215; the rims are 0.22, the bright part of the model's wheel measured to its outer edge.

Its eight liveries are the catalogue's ten exterior colors (page 21) but its two bronzes, the catalogue's "16 – Silver
(Metallic)" written SILVER METALLIC. Their base colors are estimates: RED is the model's key, WHITE and BLACK the stage
auditor's, and the other five the medians of the catalogue's printed chips read at 300 dpi:

| Palette                | Name                 | Base color    |
| ---------------------- | -------------------- | ------------- |
| `red`                  | RED                  | 200, 20, 26   |
| `white`                | WHITE                | 236, 236, 232 |
| `black`                | BLACK                | 26, 26, 28    |
| `silver-metallic`      | SILVER METALLIC      | 219, 215, 213 |
| `gray-metallic`        | GRAY METALLIC        | 114, 104, 96  |
| `light-blue-metallic`  | LIGHT BLUE METALLIC  | 178, 185, 204 |
| `medium-blue-metallic` | MEDIUM BLUE METALLIC | 85, 90, 104   |
| `gold-metallic`        | GOLD METALLIC        | 232, 198, 128 |

The listing's default is `red`, the model's red (the catalogue's 70 – Red), the key's and the recipe's first livery, so
SELECT VEHICLE opens on RED as 1/8. The model is K's `corvette-c4-1984.glb` (SHA-256 `1b4ace19…`), kept on K's branch
`codex/corvette-c4-1984-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.33, 1.2215).

**The M3 of 1987.** Its set, `bmw-m3-1987`, is baked from K's model of the 1987 European BMW M3 (E30), by the
Econoline E-150's recipe with only the vehicle, model, wheels and liveries replaced (the stage auditor's): the same one
key color, the body's red (200, 20, 26) within 8, the same light, reflections, glare, glass key, ramps (seven paint
steps, three glass steps and four greys), spacing (0.004 m), 64 directions and brake lamp colors. The brake lamp is the
tail lamps' red lens between the amber and the white reversing lamp, its dividers included (K). The emblems, the round
ones on the bonnet and the boot lid and the M3 on the grille and the boot lid, are as the model came, garbled or not
(K). The glass is every dark part within the windows' outlines, each pane's surface evened (moved by 0.44 mm at most),
ringed in matte black; the bright trim stays (K). The magenta (255, 0, 255) is the brake lamp.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.281 and −1.281, BMW's 2,562 mm wheelbase). For its length, K's model's width is scaled by 1.0017 and its
height by 0.9969, and the part between the axles stretched by 1.067 (the model's wheelbase was 2.470 m). The front
fenders are widened outward by up to 46.7 mm, so that the front and rear fenders are the widest part, 1,680 mm (K). It
is 4,345 mm long, the overhangs, 802 mm front and 981 mm rear, keeping the model's own share (the sources give none),
1,680 mm across the body and 1,716 mm across the mirrors. Its tyres are 205/55 VR 15, drawn at their nominal size
(0.6065 m across, 0.205 m wide), placed on their treads' positions with no camber (K), and its four wheels are spun at
that size: centres (±0.706, 0.3029, 1.281) m front and (±0.712, 0.3027, −1.281) m rear, BMW's 1,412 and 1,424 mm
tracks, radius 0.30325 and width 0.205; the rims are 0.208, the 15 in rims' flanges' outer edge in the model. The tyres'
upper halves stand 32 to 34 mm inside the front fenders and 24 mm inside the rear.

Its four liveries are colors BMW offered on the European coupe of 1987, by BMW's English names, from secondary sources
(the E30 wiki of e30zone and bimmertips; no period color chart was read): Hennarot 052, offered until August 1987
(Zinnoberrot from September), Alpinweiß 146, Lachssilber metallic 203 and Diamantschwarz metallic 181. The base colors
but the key's red are the stage auditor's, provisional, not measured from paint samples:

| Palette                  | Name                   | Base color    |
| ------------------------ | ---------------------- | ------------- |
| `henna-red`              | HENNA RED              | 200, 20, 26   |
| `alpine-white`           | ALPINE WHITE           | 236, 236, 232 |
| `salmon-silver-metallic` | SALMON SILVER METALLIC | 172, 162, 152 |
| `diamond-black-metallic` | DIAMOND BLACK METALLIC | 30, 30, 34    |

The listing's default is `henna-red`, the model's red, the key's and the recipe's first livery, so SELECT VEHICLE opens
on HENNA RED as 1/4. The model is K's `bmw-m3-1987.glb` (SHA-256 `66936e39…`), kept on K's branch
`codex/bmw-m3-1987-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.3029, 1.281).

**The V8 Vantage of 1987.** Its set, `aston-martin-v8-vantage-1987`, is baked from K's model of the 1987 Aston Martin
V8 Vantage, the X-Pack saloon, by the Econoline E-150's recipe with only the vehicle, model, wheels and liveries
replaced (the stage auditor's): the same one key color, the body's red (200, 20, 26) within 8, the same light,
reflections, glare, glass key, ramps (seven paint steps, three glass steps and four greys), spacing (0.004 m), 64
directions and brake lamp colors. The brake lamp is the tail lamps' red lens outside the amber, its dividers included;
the red lamps under the bumper (the rear fog lamps) and the black valance about them are as the model came. The VANTAGE
on the boot lid is painted body colour and its raised plate smoothed, and the lettering on the front fenders' strakes
is made the strakes' silver and smoothed (K); the winged badges on the bonnet and the boot lid are as the model came.
The glass is every dark part within the windows' outlines (K's texture drew the interior behind them), each pane's
surface evened (moved by 3.9 mm at most, in the rear window); the bright trim stays (K). The magenta (255, 0, 255) is
the brake lamp.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.305 and −1.305, the catalogue's 2,610 mm wheelbase). For its length, K's model's width is scaled by
0.9614 and its height by 0.9505, and the part between the axles shortened by 0.9785 (the model's wheelbase was 2.642 m).
Its four wheels' toe and camber are set to 0 (K's model had the front wheels toed out 2.4° and 6.5°, the rear toed in
1.1° and 1.4°, and cambers of −1.2° to −2.4°); the front wheels are joined to the arches' black liners, whose parts
along the tyres moved with them. It is 4,667 mm long, the overhangs, 931 mm front and 1,126 mm rear, keeping the model's
own share (the sources give none), 1,892 mm across the flared arches, the mirrors within it, and 1,327 mm high. Its
tyres are 255/50VR16, drawn at their nominal size (0.6614 m across, 0.255 m wide), and its four wheels are spun at that
size: centres (±0.777, 0.3302 and 0.3299, 1.305) m front and (±0.793, 0.3301, −1.305) m rear, the 1,554 and 1,586 mm
tracks, radius 0.3307 and width 0.255; the rims are 0.221, the 16 in rims' flanges' outer edge in the model.

Its four liveries are Aston Martin colors by their names in secondary sources (paint sellers' lists, carross.eu and
chipfixx.ca, astonmartins.com and classicdriver's listings). The base colors but the key's red are the stage auditor's,
provisional, not measured from paint samples:

| Palette           | Name            | Base color    |
| ----------------- | --------------- | ------------- |
| `suffolk-red`     | SUFFOLK RED     | 200, 20, 26   |
| `chichester-blue` | CHICHESTER BLUE | 50, 72, 116   |
| `cumberland-grey` | CUMBERLAND GREY | 74, 78, 84    |
| `dover-white`     | DOVER WHITE     | 236, 234, 224 |

The listing's default is `suffolk-red`, the model's red, the key's and the recipe's first livery, so SELECT VEHICLE
opens on SUFFOLK RED as 1/4. The model is K's `aston-martin-v8-vantage-1987.glb` (SHA-256 `2a178a47…`), kept on K's
branch `codex/aston-martin-v8-vantage-1987-glb-source`, never on main; it has no wheel nodes, and its front hub is (0,
0.3301, 1.305), between the two front hubs' heights.

## HUD picture generator

The HUD pictures are drawn from sources saved under `content/hud-picture-sources/`: `recipes.json` and one source
`<name>.png` for each picture it names. They are production-only data, which the build does not deliver; the sources
are pictures K generated and holds the rights to. `npm run hud-tiles`
([Development](development.md#hud-tiles-command)) draws every picture and writes them into the
[text tiles](#text-tiles) in place of those they held; the same sources and recipes always give the same pictures.

**Recipes.** `superoutride.hud-picture-recipes` version 1:

```text
{format, version, size: 48, colors: 15, supersampling: 10, alphaThreshold: 0.5,
 steeringWheel: {white, openingRadius, erosion, rimLeather: {radius, saturation, exponent, scale},
                 edgeAngles, outerSmoothing, innerSmoothing},
 pictures: {<name>: {kind: "steeringWheel", rimCentre: [x, y], hubOffset: [x, y], gamma}
                  | {kind: "topBridge", centre: [x, y]}, ...}}
```

The recipes name exactly the text tiles' HUD pictures, whose frames and turning the generator follows. Each picture is
`size` pixels square, the text tiles' 48, in `colors` colors and transparency: a palette of its own, shared by all its
frames and saved as RGB555. `kind` says how its source is read. Coordinates are source pixels from the top-left
corner.

**Steering wheels.** A source shows the wheel squarely from the driver, upright, on white; its rim's outer diameter,
350 mm, fills the picture. The background is the white (every channel at least `white`) that a disk of
`openingRadius` fits in, grown back through the white it touches, so the white around the wheel, between the rim and
the spokes and in the lightening holes is cut out and thin white stitching stays. The rest, opened once, is the solid,
and its edge loses `erosion` pixels, which drops the light fringe; every cut-out pixel takes the color of the nearest
solid one, so filtering never mixes in white. Colors are raised to the power `gamma` (as fractions of full scale); the
rim's leather, farther than `rimLeather.radius` from the rim centre and less saturated than `rimLeather.saturation`
(the largest channel less the smallest), becomes `255 (v/255)^exponent × scale`, which evens out its sheen.

The rim's outer and inner edges are measured at `edgeAngles` angles about `rimCentre`: going inward, the first solid
pixel and the first gap after it; an inner edge whose rim thickness is a quarter or more from the median is replaced
by the edges either side. Each edge is smoothed round the circle by a Gaussian of `outerSmoothing` or `innerSmoothing`
angles and remapped radially onto the circle of its mean radius, so the rim is a perfect ring. Inside the rim the hub
is moved onto the rim centre: a point at radius r takes the source `hubOffset × (1 − r/inner radius)` away. The rim's
band is always opaque (from 3 pixels outside the inner circle to 2 inside the outer) and nothing outside the outer
circle is.

**Top bridges.** A source shows the bridge squarely from the rider, upright, on transparency; it turns about `centre`
and its width fills the picture.

**Frames.** Each frame is drawn at `supersampling` samples a side for each pixel, read bilinearly, and reduced by a
box filter over premultiplied color; a pixel covered for at least `alphaThreshold` is opaque. A source that leaves no
frame an opaque pixel is refused, naming the source: a picture of nothing has no colors. The palette is k-means
clustering of every opaque pixel of all the picture's frames from deterministic k-means++ seeds, and each pixel takes
its nearest color. This choice is the HUD pictures' own: the sprite sources' [color rule](#candidate-palettes) is not
used here.

## HUD design sources

The fonts' and HUD parts' drawn pixels are saved as given under `content/hud-design-sources/`. They are
production-only data, which the build does not deliver; the [HUD tiles command](development.md#hud-tiles-command)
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
its [series document](content-and-gameplay.md#series-documents) or, for a series without a document yet, the
[front end selection](content-and-gameplay.md#front-end-selection-document) names it (`seriesImage`).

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

**Generator.** `npm run screen-pictures` ([Development](development.md#screen-pictures-command)) draws every screen
picture from production-only sources that the build does not deliver: `content/screen-picture-sources/recipes.json`
and one `<name>.png` for each picture it names. K generated the sources and holds the rights to them. The same sources
and recipes always give the same pictures.

```text
{format: "superoutride.screen-picture-recipes", version: 1,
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
