# Content and gameplay

This document owns saved course data, authoring semantics and game rules.
[Architecture](architecture.md) owns coordinates and geometry; [Image assets](image-assets.md)
owns image formats and compilation; [Browser](browser.md) owns operation and URL settings.

## Course vocabulary

A Section is a reusable finite road/content chart. A Boundary is a longitudinal lateral edge. A Section's cross-section
is its lanes and the medians between them; a road is lanes touching side by side. A Link leaves a Section end by a lane
of one road and enters another Section start.
A RouteOccurrence is a selected Section visit in the shared Route, with its incoming Link and fixed
route coordinates. CompiledCourse is the immutable reference graph. Every actor uses the same Route.

A Strip supplies color, material or both between its own lateral edges. Section Strips are ordered;
color and material overwrite independently. Compiled Sections publish their two cross-section tables.

Checkpoints, starts, finishes and environment changes are independent of Section boundaries.
Source identity, traversal identity and race credit are distinct.

## CourseDocument

The saved format is compact UTF-8 JSON. All declared fields are required; explicit null represents
absent optional content. Unknown fields fail. Arrays preserve saved order; object-property order and
whitespace do not affect identity. Normalized records use schema field order and convert negative zero to zero; the
authoring core and its tools save a course document that admits in that order. The format's `version` is written once,
as `COURSE_DOCUMENT_VERSION` ([course-document.ts](../src/course/course-document.ts)); a reader admits that version
alone.

```text
CourseDocument {
  format: "superoutride.course", version,
  name, entry, maxLaps, bearing,
  sections, links
}
Section {
  id, plan, profile: [{at, y, curveLength}], lanes, centerLane, centerLateral,
  boundaries, strips, walls, ceilings, sprites, crossings, environments, weather, gates
}
```

### Geometry and reference records

| Record       | Fields                                                                             |
| ------------ | ---------------------------------------------------------------------------------- |
| Straight     | `kind: "straight"`, `id`, positive `length`                                        |
| Arc          | `kind: "arc"`, `id`, positive `length` and `radius`, `turn: "left" \| "right"`     |
| Position     | `at: {joint, offset}`; interval `start`/`end` use the same `{joint, offset}` value |
| Lane         | `kind: "lane"`, `id`, `width`                                                      |
| Median       | `kind: "median"`, `width`                                                          |
| Width        | a number, or `[{at, width}]`                                                       |
| Lateral line | a number, or `[{at, lateral}]`                                                     |
| Boundary     | `id`, `knots: [{at,lateral}]`                                                      |
| Link         | `id`, `from: {section, lane}`, `to` (a Section id)                                 |

Courses and their images lie in two places under `content/`: the originals' place, `content/originals/`, holds the
original courses and pictures, which the road data tool raises from the ROMs alone and no person edits (what a person may touch of an original's
course is [Original road data](original-road-data.md#rules-of-the-originals)'s Ownership's); every other course lies in `content/courses/` and every
other image in `content/images/`. The build reads both, `content/courses/` first, and refuses a course ID or an image
name found in both (`readContentPlaces`). A course names its images: each name is the file `<name>.json` in either
place's `images/` (the image's file name without `.json`). The build works out each image's identity from its bytes; the delivery manifest's `image` entry of that
name delivers them, checked against its digest. A course's images are exactly those it names, at most `images` of
them; `text-tiles` is the delivered text tiles and names no course image.
What of an image a course's identity holds is what runs read of it, as the [identity](#compiled-identity-and-project-publication)
rule says: a solid sprite's dimensions and a tread's lying texels count, any other pixel or color does not.
[Development](development.md#build-outputs) owns the index and output layout.

A course's display name and description are its [course texts](#course-texts), outside the course document, which
carries no name.

IDs are opaque nonblank strings without surrounding whitespace and compare exactly. A course's only
identifier is its file name without `.course.json`, which is also its manifest ID; the document carries
none, and the compiled course receives it from its catalog. Section, Link and asset IDs each have a document-wide scope.
Plan element, lane and Boundary IDs each have their own Section-local scope; no plan element is named `"end"`. Sprites have no IDs.
Duplicate IDs fail. References
resolve in their named scopes rather than by array position.

Schema-valid drafts may contain empty arrays or unresolved references.
Compilation requires complete semantic input.

### Lanes

`lanes` writes the Section's cross-section left to right as widths: lanes and the medians between them. No edge is
written. The centre of lane `centerLane` lies `centerLateral` right of the centreline (lateral 0); the other lanes and
medians lie outward from it, each edge the sum of the widths between. A Width is one number, or values at Positions
(two or more, the first at the Section's start and the last at its end, stations strictly increasing, straight
between). A list whose values are all the same, which means that number, is not written. Widths are 0 or more.
`centerLateral` is a lateral line, written as a Width is, its values in `[-1000,1000]`. A lane is positive somewhere,
and where its width is 0 it is absent: lanes appear and end by widening from 0 or narrowing to 0. The centre lane is
wider than 0 along the whole Section. A median lies between two lanes (not at either end, never two in a row) and is
positive somewhere. Lane IDs are unique in the Section.

Compilation lays each lane's left edge, centre and right edge, and each median's width, as lines with a vertex
wherever any width or `centerLateral` changes slope. A road at a station is the lanes wider than 0 there that touch,
with no median wider than 0 between them; its edges are its outer lanes' edges. Every lane wider than 0 lies on
supported material, one continuous supported span covering it through each cell where every edge is affine
(`invalid_lane`). An unknown `centerLane` is `unresolved_reference`; other lane violations are `invalid_lane`.

### Lateral positions

`Lateral` is a finite number in metres (positive right), `{boundary, offset}` with a
Section-local Boundary ID and a signed metre offset (positive right), or `{lane, side, offset}`: lane `lane`'s
`left` edge, `center` or `right` edge plus a signed offset. A reference to a lane where its width is 0 reads the line
where its neighbours touch. The field is named
`lateral` on Boundary knots, sprites and grid slots ([Section gates](#section-gates-and-run-settings)). Numeric values
and offsets lie in `[-1000,1000]`, and every resolved l must also lie in that range. Strip edges use the same Lateral
values in `left` and `right`.

A point placement evaluates a numeric Lateral directly, or the referenced Boundary at its s
plus offset, or the referenced lane line. A reference's offset is added to its line's vertices before the line is
interpolated, wherever a line is read at an offset (a point, a Boundary's vertex, a Strip's edge), so one line at one
offset gives the same l however it is read. The Boundary must cover that station, including each repeated sprite. References may name any Boundary in the same
Section; declaration order does not constrain references.

Boundary references must be acyclic. For each interval `[a,b]` between the Boundary's own
resolved knot stations, compilation takes both endpoints and every interior vertex from
either endpoint's referenced Boundary, including inherited vertices. Each endpoint defines
an expression: a numeric Lateral is constant; a reference reads its Boundary at the evaluation
station and adds its offset. Both references must cover the entire closed interval `[a,b]`.
At each collected station s, evaluate the two expressions as A(s) and B(s), then store
`A(s) + (B(s)-A(s)) * (s-a)/(b-a)` (using the endpoint expression directly at a or b).
The published Boundary linearly interpolates these stored vertices; it does not continuously
blend the two expressions between them. When both endpoint expressions refer to the same
Boundary with the same offset, the result follows its shape exactly.

Document reading owns field shapes, finite numeric bounds and IDs. Compilation owns reference
existence, cycles, interval coverage, resolved-value bounds and expansion limits. Unknown
Boundaries report `unresolved_reference`; cycles and insufficient coverage report
`invalid_boundary`; resolved numeric bounds report `invalid_numeric_domain`, and expansion
beyond the Section vertex budget reports `resource_limit`. Compiled Boundary vertices retain
`{at: {s}, l}`; sprites and grid also retain their resolved numeric l. Runtime readers do not
resolve authored references.

### Sprites and environment

Section `sprites` is an ordered array of `sprite` or `repeat` elements. A sprite is
`{kind:"sprite",image,palette,at,lateral,groundOffset,body}`, with an optional `tread` (absent: no tire treads it,
[Treads](#treads)).
`image` names a sprite image; `palette` is a required nonempty name
without surrounding whitespace, declared by that image. To use its default color, write the image's
`defaultPalette` name explicitly; arrays, null and omission are invalid. Compilation rejects unknown
names with `unresolved_reference` at the sprite's `/palette` JSON Pointer.
`groundOffset` is height above the authoritative road height, in metres, negative for a board reaching below the
ground. An image not anchored at its bottom edge (its `anchorY` given) folds at its anchor, so it is placed at the
ground alone: a `groundOffset` other than 0 is `invalid_placement` at `/groundOffset`.
Each expanded placement resolves `lateral` at its own s, so repetitions follow referenced Boundaries.
Compilation shares one immutable resource for each image/palette-name pair across Sections; the
renderer borrows the compiled decoded image and materializes one palette variant per resource. Sprites have no authored identity: compilation expands a Section's sprites once, in document order and within
`spritePlacements`, into its placements, each with its resolved position, lateral and sprite image, and a placement's
index is its identity; the solid objects and the appearance are both compiled from that one list.

`body` is null for scenery vehicles pass through (grass, bushes), or a solid object's parts, one to `bodyParts`, each
`{across, width, movable}` (K, 2026-11-06): one body however many parts stand beside its placement, as a gate's two
legs or a row of buildings under one board; an original's thing of several pieces baked whole is one placement whose
body's parts are its pieces' bodies, and one whose reused standing pieces stay pieces keeps each piece's own body
([Things of several pieces](original-road-data.md#things-of-several-pieces)).
`across` is the part's middle, metres from the placement's lateral in its
direction, `width` a positive width in metres, and `movable` null for a fixed part or `{launchDegrees, near}`
for a movable one ([Roadside objects](#roadside-objects)), which only a body of one part with
`across` 0 may have (`invalid_placement` at `/body/<i>/movable`): `launchDegrees` the elevation a hit throws it at (0 or
more, under 90; one `invalid_numeric_domain` outside), `near` null or `{meters, along, across, up}`: a vehicle that comes
`meters` (0 to `objectNearMeters`) or less before it along the Route sets it off whole at `along`, `across` (right
positive) and `up` (0 or more) m/s, each within `objectSpeedMps` ([Points](puffs.md#points)), and, where it walks
across, `between` `[from, to]`: the laterals it turns back at, metres right of where it stood (`from` at most 0, `to`
at least 0, apart; `up` 0 and `across` not 0, `invalid_value` otherwise; the field is absent where it walks on, and a
crossing car's `near` has none, `unsupported_feature`). A hit breaks every movable object into the pieces of its own
picture (`brokenPieces`, one for a small one), in every original alike (K, 2026-12-19); one started moves whole (course
format version 69). A movable object weighs `MOVABLE_DENSITY`, 1.5
kg a square metre, times its face, its part's width by its picture's height: the density at which the median face of
what BIG RUN's program breaks weighs 40 kg (K, 2026-12-19). Compilation rejects a part wider than the image's
world width (its master width at 40 texels/m) or whose middle lies outside the image's columns (`invalid_placement` at
`/body/<i>/width` and `/body/<i>/across`): a board continuing sideways is solid within its own columns alone, its
continuation for looks;
the appearance compiler requires a movable body's image to cast a shadow (to stand: neither lying nor the ground's
shape) and to stand on its bottom edge (`invalid_placement` at the image's pointer); the object and each of its pieces
cast the shadow ([Shadows](architecture.md#shadows)).

**Broken pieces** (Stage MO-5, K 2026-12-19: one rule for every course). A picture breaks into `t^½ / 12` pieces of its
`t` opaque texels, rounded, 1 to 8 and at most `t` (`pieceCount`), cut the same way every time: seeds farthest first
(the first opaque texel in reading order, then each the texel farthest from those chosen), from which the pieces grow
over the picture's whole grid, clear texels too, one texel at a time, the smallest by its opaque texels first, each to
the four neighbours of its oldest texel: each piece is one region and they are about equal, and a part of the picture
apart from the rest joins the piece that reaches it first. Each piece is its own texels in their
bounding box, in the picture's palettes, standing on its bottom edge at the middle of its columns and casting its
shadow as a board does; it flies and lies as that one picture. Its share of the object's mass is its share of the
texels. The pieces are cut when the course is compiled, not saved.

**Plates** (Stage MO-5b, K 2026-12-19). Each piece is a plate a texel thick: its face its picture, its edge the darkest
colour it uses, its back its face upside down (`piecePlates`). It is seen at `PLATE_STEPS` (8) angles from face to back,
step k at k / 7 of a half turn θ: its face `|cos θ|` as high, each row the nearest of its own (no colours mixed), over
its edge a texel high where `|sin θ|` is a half or more, its back where `cos θ` is below 0. Each step stands on its
bottom edge and casts its shadow as a board does; none turns in the screen. The steps are baked once for each piece.
([Shadows](architecture.md#shadows)).

Section `environments` is an array at the same level as `strips` and `sprites`, with at least one element; every
Section has a compiled appearance. The environment list must begin at s=0.
An environment element is `{at,name,background,window,transition}` or a `repeat`. Its background is
`{image,horizonY,yawOrigin}`, naming an image that uses the tiled background format, or `{color}`, one RGB555 color
over the whole frame, above the horizon and below it. Its window is null or `{image,lateral,groundOffset}`, naming a
face, an image standing across the road at its knot, whose opening it is ([Tunnels](#tunnels)); a face that lies on
the ground, or whose opening at its base point is not closed left, right and above, is `invalid_appearance`. `transition` (metres, 0 or more) is how far from its knot its background takes to replace the
one in force, 0 at once ([Image assets](image-assets.md#background-transitions)); an environment with a window
changes at once (`invalid_appearance`). Sprite, background, window and weather references are a Section's only
relation to images: an
image without a delivered file is `asset_missing`, and a Section's images are exactly those its sprites,
backgrounds, windows and weather reference. After expansion, environment knots must begin at s=0 and strictly increase
inside `[0,Section.length)`, in expanded order. The compiler does not sort them.
Environment changes affect BG and labels independently of ground colors.
Background `yawOrigin` is an absolute angle in the authored Section coordinate frame: zero faces +Z
and positive degrees turn toward +X. Occurrence mapping adds the road's heading at the occurrence's start, continued
along the Route, less its turn since the Route first entered the Section, so every lap maps the Section's yaw origin
alike.

### Weather

Weather is a state of a stretch of the course (K, 2026-12-16), and two things alone: what falls and the wind. Section
`weather` is an array of stretches, each `{start,end,falling,wind,images,palette}`, in order and apart, none repeated;
where none lies the weather is clear. `falling` is `rain`, `snow` or `sand`; `wind` is `none` or `across`, driving
what falls across the road from its left to its right. `images` (one to `weatherImages`) name the particle's sprite
images, the first as it falls and any after it in turn as it lands, drawn in `palette`, which each declares; each
stands on its bottom edge, neither extending sideways nor lying (`invalid_weather` at its pointer). Compilation
rejects a stretch that does not end after it starts, or that lies outside the Section or before the stretch before
it (`invalid_weather`).

A stretch's particles are not objects: they have no body, no place in `sprites`, and nothing in a course places them.
The observer draws them about its camera (`createWeather`): a volume from the camera to beyond the player (between the camera and the car too), to each side and up
is filled with particles, each fixed in the world but for its fall and the wind (the wind drives the whole field of
them, so that a particle comes and goes only at the volume's sides), and those lying in a stretch are drawn
in its pictures and by its motion, so that a stretch's particles come and go as the volume enters and leaves it, and
come from ahead the faster the car drives. A particle's place is a function of its place in the volume's cells, its
number and the run's time alone, from a fixed seed: the same run draws the same particles. How they move and how many
there are is one table for every course ([Calibration](calibration.md#weather)); an original gives where and what
falls and its pictures, never its motion ([Weather](original-road-data.md#weather)).

The road under a stretch of rain is wet (`isWet`); snow and sand leave it dry, and the ground's snow is the ground's
color, not the weather's. A wet road's grip, sound and puffs are not made yet ([NEXT](NEXT.md#stage-wx--weather-a-state-of-a-stretch-of-the-course)). Weather changes neither the sky nor the
ground's colors.

### Shared repeat

Strips, sprites and environment lists use one recursive shape:
`{kind:"repeat",every,count,elements}`. `every` is a positive metre spacing; `count` is an integer of at least 2
including the original occurrence. `elements` is nonempty and contains only elements of its enclosing list, including
nested repeats. One shared expansion implementation visits declaration order, then repetition index,
then child order. For index i, it adds `i*every` to every contained Position's resolved s, including
Strip `start`/`end`, wall Strip knot `at` and decorative `at`. Nested offsets accumulate. Lateral expressions
are evaluated at the shifted stations. All resulting Positions must fit the Section.
Repeated Strips remain color-only. The repeat depth/count and collection/expansion ceilings below
apply independently; limits reject rather than truncate.

### Tunnels

An environment may have a window (K, 2026-12-04). Seen from before its knot, the environment and all beyond it (its
background, road and pictures) show only through its window; outside the window shows the background of the
environment before the knot. A window is its face's opening (K, 2026-12-20): its face is one image standing across the
road at the knot, at its lateral and height above the road, a tunnel's mouth going on without end to both sides
(`extend`); its opening is the face's clear texels joined to its base point's texel on the ground, side to side and
up, that row and those above it, which its colored texels must close left, right and above. The opening is read once
from the face at load (`faceOpening`); the window only decides what shows through it. The face is drawn as a sprite of
its Section, placed at the knot as any other, with the body its placement gives it. A window's `image` names its face
(course format version 70).

A tunnel is two environments with windows:

- the entrance's: its background one color, the inside's, and its window the entrance mouth's opening;
- the exit's: its background the sky in force at the exit, and its window the exit mouth's opening.

From outside, the inside's color and what lies within show through the entrance's opening, and through a short
tunnel the exit's opening beyond them. From inside, the frame is the inside's color but for what the exit's opening
shows. A tube is seen out of only through its mouths; the rule says that alone. The mouths' faces, walls and lights are
ordinary sprites, and Strips color the road; material declarations supply physical support independently, and a
tunnel's pictures add no wall collision. An environment without a window is selected at the point the camera follows
and changes over its `transition`, as before ([Architecture](architecture.md#ground-and-background)).

### Strips

Section `strips` is an ordered array of these constructs. Each record includes `kind`.

| Element  | Fields                                                                        |
| -------- | ----------------------------------------------------------------------------- |
| `strip`  | Position `start`, `end`, Lateral or null `left`, `right`, `color`, `material` |
| `repeat` | positive `every`, integer `count`, `elements`                                 |
| `text`   | `at`, `lateral`, `text`, positive `height`, RGB555 `color`                    |

A Strip's color is an RGB555 integer from 0 through 32767, `"transparent"` to erase earlier color, or null to leave
color unchanged. Zero is opaque black. A road Strip's color may also be a pair `{from, to}` of RGB555 integers, its
colors through a change of sky: at each station it is `from` mixed toward `to` in linear light by the share of the
change there ([Image assets](image-assets.md#background-transitions)), rounded to RGB555, and `to` outside a change. A
pair is the old and the new colors of the change in force where it lies, so a Strip with one lies within one environment
interval, from its knot to the next (`invalid_strip` otherwise). A road Strip's color may also be its colors by
distance, `{near, far}`: `near`, a color or a pair, and `far`, from 1 to 16 entries `{beyond, color}` whose `beyond`
(metres, positive) strictly increase. A ground row `beyond` or more metres ahead of the camera along the route takes the
color of the last entry it reaches, a nearer row `near`; each is mixed through a change as a color or pair is. A
Section's Strips with far colors are its ground beneath its other Strips: they come before every other color Strip, and
none of those is `"transparent"` (`invalid_strip` otherwise). A row draws the ground in its colors at its depth, then
the other Strips over it, the ground showing where they leave no color. A Section's far colors begin at no more than 16
distances (`resource_limit`), the ground compiled from each ([Architecture](architecture.md#ground-and-background)). A
wall Strip takes one color. Material is a material ID
or null to leave material unchanged. Both fields cannot be null. A later covering Strip independently replaces each
non-null value. Uncovered color is transparent; uncovered material is no material. No material is not a material ID: it
has no support, zero grip and zero rolling resistance. Color-only Strips never enter the material table, and
material-only Strips never enter the color table.

A Strip covers `[start,end]`, whose resolved stations strictly increase inside `[0,Section.length]`.
Each edge is one Lateral or null, the same over the whole Strip. Null left/right opens that side to infinity.
Material-bearing Strips require two finite edges. Finite edges obey `left <= right`, `invalid_strip`
otherwise. Ownership is `[left,right)` laterally and `[start,end)` longitudinally, including the
Section terminal in the last slab. An edge whose width varies along the Strip refers to a line that varies so, a
[Boundary or a lane's line](#lateral-positions).

Strip edges use the same interval resolver as Boundary knots: collect the referenced lines'
vertices (a Boundary's or a lane's), evaluate the edge expression at both ends, blend, then linearly interpolate.
When an edge references a Boundary, it retains that Boundary's
original line and adds the offset after evaluating it. With zero offset, every edge read equals
`courseBoundaryAt` without a rounding gap, even after unrelated slab splits.

Decorative constructs carry color only. Text at/lateral specifies the near/left edge of its cells;
height covers seven cells, horizontal advance is six cells per character. Text admits uppercase
A–Z, digits 0–9 and spaces; the text length ceiling is listed below. Glyph row runs expand
to affine pieces. Stripes (a kerb, a striped or gradient road surface) are color Strips in a `repeat`, one Strip a
stripe of each color. All expanded intervals must fit the Section.

The numeric and resource table below bounds each element array, repetition, expansion work,
simultaneously active pieces, resolved slabs and cached fields. Covered pieces still count;
a piece carrying both payloads counts once. Limits reject rather than truncate.
[Architecture](architecture.md#strip-rendering) owns averaging, immutable storage and pixel kernels.

### Walls

Being removed (K, 2026-12-21, [Stage WC](NEXT.md#stage-wc--no-walls-no-ceilings-the-ground-and-boards-alone)): no new
course uses it; a course draws its ground and boards alone, and its limits stop a car.

Section `walls` is an array (empty when the Section has none) of `{boundary, start, end, solid, strips}`: a wall along
the Section Boundary `boundary` from Position `start` to Position `end`. Compilation requires `start < end` and the
Boundary to
cover that interval (`invalid_wall`; an unknown Boundary is `unresolved_reference`). `solid` is null for a wall vehicles
pass through (for looks only), or `{freeStart, freeEnd}` for a solid one, which vehicles meet; an invisible solid
wall is solid too. Each solid end, at `start`
and at `end`, either joins another barrier line — it lies on a course limit, or on another solid wall from its `start`
through its `end`, ends included — and is then null, or is declared free with its thickness, positive metres. Compilation
checks every solid end once, within `FORMAT_STEP_METERS` (1e-6 m, the step to which the format writes lengths, so that
lengths differing by less, as reading one line through two compiled readers can leave them, are the same): an end
declared joined that joins nothing, or declared free that joins a line, is `invalid_wall`. Authors join lines by
referring to the same Boundary (a slanted lead-in's knot refers to the outer Boundary the material's edge follows), so
editing one keeps them joined; a guardrail so joined to the course limit at both ends leaves no way behind it.

`strips` colors the wall as the road's [Strips](#strips) color the ground, with height in place of lateral: an array of
`{kind: "strip", color, knots}` and `repeat` elements (`repeat` as for road Strips). `color` is an RGB555 integer or
`"transparent"`, with the road Strip's meanings; a wall has no material, so a wall Strip cannot leave color unchanged and
its `color` is never null. Each of at least two knots is `{at, bottom, top}`: Position `at`, and `bottom` and `top`, metres above the
road height at that station (negative below it), the Strip's lower and upper edges. Knot stations strictly increase, and the
first and last knots bound the Strip. Between knots each edge is interpolated linearly. The edge rule (`bottom <= top`, so a Strip
may taper to zero height; `invalid_strip` otherwise), repetition, later Strips overwriting earlier ones, and the active-piece
ceiling are those of road Strips, and a wall's Strip products count against the
Section's Strip ceilings together with the road's ([Numeric and resource domains](#numeric-and-resource-domains)); every Strip, repeated ones included,
lies within `[start, end]` (`invalid_wall` for an authored knot, `invalid_position` or `invalid_strip` for a repeated or
expanded one). The wall is visible where its Strips are. A wall with no Strips is invisible and must be solid (a wall
neither seen nor met is rejected); reading rejects this with `invalid_value`. Whether a wall is solid
does not affect its picture. Compilation turns a visible wall's Strips, with the road's Strip compiler, into a color
table over the wall's own interval (station `s - start`) and keeps the height range its opaque Strips span;
[Architecture](architecture.md#walls) owns how it is drawn.

Solid walls and the course limits are the Section's barrier lines ([Body contact](#barrier-lines)). The course limits
run along the left and right outer edges of the covered material — the material table's outermost finite covered edges
as the compiler clips them, the lateral domain's edges before `MAXIMUM_VEHICLE_REACH` — and authors never write them.
A vehicle does not leave its course: the course limits are closed everywhere, along both sides and across the road at
the Route's start and at its end (K, 2026-11-12). Where a seam's two Sections hold a side's course limit at different
laterals, the limit is closed across the road there, between the two (K, 2026-11-16): a vehicle inside the wider
Section's limit meets it as it meets a side limit ([Barrier lines](#barrier-lines)). A place to fall is material-free
ground inside the limits. A course
limit pushes and the ground supports: behind a limit the ground continues
([Architecture](architecture.md#material-cross-sections)); inside the limits it is the material table, where
material-free ground is a hole that a vehicle falls through.

### Ceilings

Being removed (K, 2026-12-21, [Stage WC](NEXT.md#stage-wc--no-walls-no-ceilings-the-ground-and-boards-alone)): no new
course uses it; a course draws its ground and boards alone, and its limits stop a car.

Section `ceilings` is an array (empty when the Section has none) of `{start, end, left, right, height, color}`: a level
surface `height` metres (positive) above the road, over Positions `start` to `end` and laterals `left` to `right`, each
Lateral or null (null open to infinity), of one RGB555 color (K, 2026-12-20: a ceiling is one surface without gaps, the
ground turned over at its height). Its footprint is a color [Strip](#strips): compiled by the road's Strip compiler as
one Strip from `start` to `end` between its edges, under the road Strip's rules for its stations and edges
(`invalid_strip`), and counting against the Section's Strip ceilings. It is looks alone: no material, no body, no
shadow cast on it or by it, and it changes neither the sky nor a window. Course format version 71.
[Architecture](architecture.md#ceilings) owns how it is drawn.

### Roadside objects

Compilation publishes each Section's solid objects, a physical product apart from appearance, in station order: each
`{s, l, width, bottom, top, sprite, movable}`, a solid width across the road at station `s` and lateral `l`, from height
`bottom` to `top`. A fixed object has no depth along the road; a movable one's footprint is the square of its width,
centred on (s, l), in contacts, drivers' sightings and placement alike, standing, flying or landed. Each part of an expanded placement's body is one, its parts in their order: at its
placement's lateral plus its `across`, its width, from the road height plus `groundOffset` up its image's world height
(read from the image once, at compilation); `sprite` is its placement's index among the Section's expanded sprites, the
identity race and appearance share (every part of a body has it), and `movable` holds a movable part's mass, launch
elevation, number of pieces and start (`near`, null where none) (null for a fixed one). A solid sprite's height, and the widest its parts may be, thus come from its image's
dimensions: redrawing the image at another size changes how it
collides. Each free end of a
solid wall is another: at that end's station and the wall's lateral there, its declared thickness wide and of unlimited
height (`sprite` and `movable` are null). Joined ends and walls for looks only make no objects. Vehicles meet standing objects as they meet each other
([Body contact](#body-contact)).

An object is identified by its Section and its index among that Section's solid objects: every occurrence of a Section
holds the same objects, so a Section met again meets, and keeps knocked, the same ones. The race keeps the knocked
movable objects by that identity; a standing object has no state. One search finds the standing objects near a stretch
of Route: those of the resident occurrences whose route stations lie in it, across seams; drivers' sightings, placement
and contacts all use it. In the step a vehicle pushes a movable object it is knocked: it takes the
opposite of the push on the vehicle as its horizontal force, and an upward force of that force times
`tan(launchDegrees)`, as the velocity change of that one step, and its contacts end. Its standing picture goes and it
flies as its pieces ([Broken pieces](#sprites-and-environment), one a small object whole). Hit `HIT_HEIGHT` (0.5 m, a
bumper's height) over its foot, it turns as one body about the level axis across the push, at `ω = 12 · (HIT_HEIGHT −
c) · v / H²` for its level speed v, its height H and its centre's height c over its foot (the push's moment about its
centre over a plate's `m H² / 12`): forward over its top where it is hit above its centre, back where below, a low
object hardly at all. Each piece flies from its place in the picture at the object's velocity plus the turn's at its
centre, `ω × r` for its centre's place r from the object's: as the centres, each weighed by its share of the mass, sum
to 0, the pieces' momenta sum to the object's, and every piece turns alike. Flying, each piece is a point the air never
catches, under gravity alone (`VEHICLE_GRAVITY`), on its route position and height, stepped with the fixed step by the
one flight every flying point takes ([Flight](puffs.md#flight)); walls, limits and other objects do not act on it. In the step its height reaches
the road height at its station it lands: it stays there, no longer solid, for the rest of the run, outside the Route or
off any material included; a plate lands lying face up (its turn π / 2) and turns no more. The race publishes each
knocked object's pieces, each with its Section, placement index, piece index, state (flying or landed), turn (null for
an object started, whole) and place: its route position and height while flying, and once landed the Section and
Section coordinates it lies at. The view draws a plate at the step nearest its turn less the camera's elevation over
it: lying, the camera's elevation picks how flat it is seen.

A movable object with a `near` start is also started: in the step a vehicle comes within `meters` before it along the
Route (from where the vehicle was to `meters` past where it is), before any contact, it sets off whole, as its own
picture, at its speeds along, across and up (walking, mirrored while it walks back the way it did not set off), and stands no more in that occurrence. Started upward, it flies and lands as
a knocked piece; started level, it is carried at its speeds at its height over the road and never lands
([Points](puffs.md#points)). The race keeps a started object by its occurrence, not its Section: once that occurrence
leaves the resident Route the object is gone, and the next occurrence of its Section meets it standing. The race
publishes it with the knocked pieces.

### Treads

A tread is a thing lying on the ground that a tire treads: a puddle, a drift of sand or snow, a patch of stones or mud
(K, 2026-12-18). It stays a thing, a lying picture, never baked into the ground's Strips. A sprite's optional `tread` is
`{material}`, a surface material's ID (`unresolved_reference` at `/tread/material` when the catalog has none);
absent, the placement is no tread. A tread's picture lies: one with no lying row (neither `lies` nor folding) is
`invalid_placement` at `/tread`, as is one whose lying rows are all transparent. Its shape is its picture's opaque lying
texels as they lie on the ground, where the picture camera saw them, as the picture is drawn ([Pictures on the
road](architecture.md#pictures-on-the-road)). Compilation publishes each Section's treads, kept as data (each tread's
place and lying texels, which the course's [identity](#compiled-identity-and-project-publication) holds), with its
ground: the ground reads a tread's material where one lies, else its own, so a tire's grip and rolling resistance on a
tread are its material's (where treads overlap, the one drawn on top, [Pictures on the
road](architecture.md#pictures-on-the-road)), and each tread's color, the linear-light mean of its lying texels in its placement's
palette, which is what it throws ([Puffs](puffs.md#color)).

A tread lies in a layer of its material's depth `d` (`TREAD_DEPTH`, one value per material, provisional,
[Calibration values](calibration.md#treads)); its material's `density` `ρ` (kg/m³) is required where `d` > 0
(`invalid_placement` at `/tread/material`). A loaded tire on it pushes the layer aside over the width `w`
(`TREAD_TIRE_WIDTH`): at the tire's place it meets the force `½ ρ v² w d` against its velocity `v` over the ground, the
part along the ground, and throws the mass `ρ w d v` a second ([Puffs](puffs.md#throwing)). Nothing else changes: no
shaking and no steering taken away, and the slowing is that force's alone. Each tire reads its own ground: a vehicle
with a track reads its left and right tires at its axle's middle plus and minus half the track
([Vehicle physics](vehicle-physics.md)).

### Crossing cars

Section `crossings` is an array (empty when the Section has none) of `{vehicle, palette, at, lateral, to, near}`: a car
that crosses the road by itself (Stage MO-3, K, 2026-12-17: what moves is a car or a point). `vehicle` is a vehicle's ID
and `palette` one of its sprite set's colors, `at` its Section position and `lateral` its native lateral (metres, right
positive, within `lateralMeters`, as `to`); `near` is a movable object's start (`{meters, along, across, up}`,
[Roadside objects](#roadside-objects)) with `up` 0 (`invalid_numeric_domain` at `/near/up`) and `across` not 0 and
towards `to` (`invalid_value` at `/near/across`). Compilation publishes each Section's crossings in station order, each
`{vehicle, palette, s, l, to, meters, speedS, speedL}`; its vehicle and palette are admitted against the vehicle
catalog with the course (`admitCourseVehicles`, [Compiled identity and project publication](#compiled-identity-and-project-publication)).

The race keeps a car for each crossing of each resident occurrence, by that occurrence: it stands at its place, then in
the step a vehicle comes within `meters` before it along the Route (from where the vehicle was to `meters` past where it
is) it sets off at its speeds along and across, and in the step its lateral passes `to` it is gone. It faces the way
its start drives it, against the road's heading where it is. It has no driver and meets no wall, limit, object or line;
it meets every present vehicle as vehicles meet each other ([Body contact](#body-contact)): a body of its vehicle's
footprint (a square), mass and overall height standing on the road, moving at its speeds, the vehicle taking the push
as from a vehicle (its contact begins as a `vehicle` contact) and the car the opposite push, which changes its speeds.
Once its occurrence leaves the resident Route it is gone, and the next occurrence of its Section meets it standing. The
race publishes the standing and moving cars, each drawn as a vehicle is ([Browser](browser.md)); none is a competitor
or traffic, and no driver sees one.

### Section gates and run settings

Section `gates` is an array with these records. Every `at` uses the enclosing Section's Position, and a grid slot's
`lateral` its start's Section's lines. Only checkpoint and finish gates have IDs, and
those IDs are unique across the whole course, including across the two kinds. They are stable keys
for author-confirmed time limits. Array order supplies checkpoint order within each Section.

| Kind         | Fields after `kind`                | Placement                                                                                                         |
| ------------ | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `start`      | `grid`, `bikeGrid`                 | Exactly one, in the entry Section or a circuit's Section returning to it, when race settings exist                |
| `checkpoint` | `id`, `at`                         | Increasing Section positions after zero, through a continuation's terminal station and strictly before its finish |
| `finish`     | `id`, `at`                         | One per terminal Section; in a circuit, only at the terminal station of the Section returning to entry            |
| `parting`    | `at`, `side`                       | Increasing Section positions from zero through its end                                                            |
| `joining`    | `at`, `lane`, `parting`, `courses` | Increasing Section positions from zero through its end                                                            |

A start gate has two grids, each a list of slots `{at, lateral}`: `grid` serves every run, and `bikeGrid`, when it
is not null, serves a run whose competitors all ride bikes, in place of `grid`; a run with a car starts from
`grid`. Which one a run starts from thus depends only on its field's vehicles, in every mode (`courseStartGrid`).
Slots are listed in grid order, from the front of the grid to its back: their route s never increases along the list,
and no two slots of a grid stand at the same point (`invalid_gate` at the later, naming both).
A grid may hold more slots than a run's sixteen competitors (`startGridSlots`, 32); a run uses only its first
sixteen slots, and its last slot is the sixteenth, or on a shorter grid the grid's last. FREE PLAY and TIME ATTACK
fill the slots a run uses from the front: the rivals in order, then the player, in the first when it has no rivals; a
RACE's grid entries take the slots their class gives them ([Run setup](#run-setup)). Each slot of either grid must be
on supported material, at/after its Section's start and before the first checkpoint or finish gate there; a grid has at least one slot. Every delivered course's slots are clear, besides, by the one rule of a vehicle's place that recovery keeps too ([Recovery](#recovery); a test holds it, `gridPlaceClear`): the kind's grid body (`GRID_BODIES`) lies whole on the centre lane's road there, and no fixed object stands across its column from its rear to `PLACE_CLEAR_AHEAD` (32 m, a driver's steering reach from rest) ahead of it. The originals' grids are laid so ([The grid](original-road-data.md#the-grid)). The grid a run starts from must hold its entries. Starting velocity is zero.
At a checkpoint or finish there is a road, and every lane wider than zero there is supported across its edges. Runtime crossing width is the coordinate domain at the line. A checkpoint at a continuation seam
belongs to the preceding Section, while the runtime bounds use the successor's domain at that station.
A circuit has exactly one finish; other circuit Sections have none. A `parting` gate is route information, neither shape nor picture: where the roads part and the
side, `left` or `right`, this course's road takes there. Compiled `gates` keep each Section's partings in order; a run
reads the side of the next parting along the course when no checkpoint or finish comes before it (`nextParting`,
following each Section's one outgoing Link; a branch or the road's end stops it), and the HUD shows it
([Product](product.md#9-hud)). A `joining` gate is route information too (K, 2026-12-21; course format version 73):
where another road comes in, from `at`, on its Section's lane `lane`; the courses whose road it is, `courses` (one at
least, at most sixteen, by ID); and `parting`, the ID of the Section holding the one parting those courses left this
course's road at, the fork the merge mirrors, or null where they were never on it. Compiled `gates` keep each
Section's joinings in order, each with its lane, its parting's Section and its courses; a rival running its own course
reads them ([Series documents](#series-documents)). TOP SPEED REJOINED alone has them ([TOP SPEED
REJOINED](top-speed-road-data.md#top-speed-rejoined)).

`entry` names the Section a run enters. `maxLaps` is a position-free setting: an integer from 1 through 99;
non-circuits use 1. [Series](#series-documents) own RACE settings. `bearing` is the compass direction of the road at
the entry Section's origin, degrees clockwise from north in `[0, 360)`: presentation data that only the
[course map](browser.md#screens) reads, published as the compiled course's `bearing`. TSUKUBA's is 12 (the home
straight toward turn 1, from Drogger's detection point list; provisional); the other courses' are 0.

A course has a time limit when a class of a [series](#series-documents) runs it. The build generates reference runs
and time budgets for those courses only, and only a class offers RACE, TIME ATTACK and the checkpoint clock. An
untimed course runs FREE PLAY's classes only. Compilation requires the start, grid and finish coverage described
above for every course; each grid holds at least the player. Compiled `rules` retain `maxLaps`;
compiled `gates` provide the resolved grids (`grid`, and `bikeGrid` or null) and per-Section landmark intervals to race
and tools.

### Null meanings

Empty collections are arrays. CourseDocument nulls each have one meaning:

| Field                            | Meaning of null                                           |
| -------------------------------- | --------------------------------------------------------- |
| Strip `color`                    | Leave the earlier color channel unchanged                 |
| Strip `material`                 | Leave the earlier material channel unchanged              |
| Strip `left` / `right`           | That edge is open to negative / positive lateral infinity |
| Sprite `body`                    | Scenery: vehicles pass through it                         |
| Sprite body part `movable`       | A fixed part                                              |
| Wall `solid`                     | A wall for looks only: vehicles pass through it           |
| Solid wall `freeStart`/`freeEnd` | That end joins a course limit or another solid wall       |
| Start `bikeGrid`                 | `grid` serves every run, a field of bikes included        |

### Numeric and resource domains

All numbers are finite. `COURSE_DOCUMENT_LIMITS` in `src/course/course-limits.ts` is the single admission table for
saved documents, course compilation and supplied course images. An arc's radius has no ceiling but being finite: the
plan lays an arc and reads a point on it from the arc's start pose, never by subtracting its centre
([Architecture](architecture.md#plan-authority)), so a radius of any size keeps its points to the start's own precision.
These ceilings protect compiler resources; they are not rendering, resident-memory or device-performance budgets.
`jsonBytes` measures a saved course document's raw bytes before UTF-8 decoding and JSON parsing
(`readCourseDocumentBytes`, used by delivery, the build and authoring tools); an in-memory value given to
`readCourseDocument`, such as a live editor draft, has no byte ceiling.

Use 21 km as the planning envelope for the approximately 20.8 km Nordschleife, with a factor of two
for longitudinal detail and length. One Section can therefore hold nearly the whole circuit; the
planned circuit representation uses at least two Sections and does not divide the long Section's budget.
Assume 10 corners, 20 PVIs/profile knots, 30 authored decoration records and 220 placements per km.
The latter includes both verges at 10 m spacing (200/km) plus 20/km for signs and other sprites.
Every corner can receive two kerbs and lettering: kerbs can cover both sides of the entire
21 km at 1 m stripes, with 100 lane dashes/km and up to 10 two-character markings/km. This is
conservatively 3000 expanded pieces/km; detailed glyphs and inherited edge points consume that budget.
Counts are rounded upward to powers of two after the stated margin, except the metre ceiling.

For graph planning, Cool Riders' 50 stage positions with three outgoing choices dominate the selected
master list. Allow two Sections per position, then round 100 up to 128; up to three Links per admitted
Section gives 384. This also contains OutRun's 15 nodes/20 Links and the selected linear courses
(up to 18 named stages). These are capacity assumptions, not a reconstruction of Cool Riders' exact map.

| Scope / table key                                                        |            Ceiling | Basis                                                                                                                  |
| ------------------------------------------------------------------------ | -----------------: | ---------------------------------------------------------------------------------------------------------------------- |
| Document `jsonBytes`                                                     |       64 MiB UTF-8 | 50 stages × 2 km/stage × 1000 records/km × 256 encoded bytes/record × 2, rounded up                                    |
| `idCodeUnits`                                                            |                128 | 64-character stable paths/names × 2                                                                                    |
| Graph `sections` / `links`                                               |          128 / 384 | 50 positions × 2, rounded up; three outgoing choices per Section                                                       |
| Images a course names (`images`)                                         |               2048 | (50 × 16 local image types + 128 shared types) × 2, rounded up                                                         |
| Section `plan` elements                                                  |               1024 | (21 × 20 + 2) × 2, rounded up: height nodes' density, for plans that turn a road table's steps                         |
| Section `profile`                                                        |               1024 | (21 × 20 + 2) × 2, rounded up                                                                                          |
| Each Boundary/wall Strip `knots`                                         |               1024 | Same 20/km knot density and margin                                                                                     |
| Environment array and expanded Section `environmentKnots`                |                256 | (21 × 4 + 1) × 2, rounded up                                                                                           |
| Section `weather` stretches (`weatherStretches`) / their `weatherImages` |             64 / 8 | Far more stretches than an original's stage holds (three); a drop and its splash's four frames, with room to spare     |
| Section `boundaries`                                                     |                 32 | 16 road, median, shoulder and outer Boundaries × 2                                                                     |
| Section `lanes` (lanes and medians)                                      |                 64 | Eight lanes each way with medians, with room for lanes that appear and end                                             |
| Section `spritePlacements` (expanded)                                    |              16384 | 21 × (200 + 20)/km × 2, rounded up; one sprite array, a repeat's too, may hold all of its Section's placements         |
| Each Strip array `stripElements`                                         |               2048 | 21 × 30/km × 2, rounded up                                                                                             |
| Section `walls` / each wall's Strips (`stripElements`)                   |        1024 / 2048 | Both sides × 21 km × 10 wall runs/km × 2, rounded up; a wall's Strip array has the road's Strip array ceiling          |
| Section `crossings`                                                      |                 64 | Far more than an original's stage holds (CISCO HEAT's STAGE 3, two)                                                    |
| Section `ceilings`                                                       |                 64 | Far more than an original's stage holds (CONTINENTAL CIRCUS MONACO, one)                                               |
| Wall Strip and ceiling heights `wallHeightMeters` (absolute)             |               1000 | The Strip lateral ceiling `lateralMeters`: wall heights are read as Strip laterals                                     |
| `repeatCount`                                                            |              65536 | Whole-length 1 m repetitions: 21000 × 2, rounded up                                                                    |
| `repeatDepth` / `textCodeUnits`                                          |             8 / 64 | Four organizational levels × 2; 32-character road legend × 2                                                           |
| Section `stripExpansion` (pieces and visited constructs separately)      |             131072 | 21 × 3000/km × 2, rounded up                                                                                           |
| Section `activeStrips`                                                   |                 64 | 16 base layers + 14 glyph/marking runs + 2 kerbs, doubled; counts hidden pieces                                        |
| Section `stripSlabs` (all color and material tables)                     |            1048576 | Expanded-piece budget × two endpoints × four for crossing subdivisions                                                 |
| Section resolved `boundaryVertices`                                      |              65536 | 32 Boundaries × 1024 knots × 2 for inherited vertices                                                                  |
| Course `gates` (also bounds each Section array)                          |               2048 | 50 stage positions × (8 checkpoints + 2 branch controls + 1 finish) × 2, plus one start, rounded up                    |
| Start gate `startGridSlots` (each grid)                                  |                 32 | `RUN_RULE_LIMITS.competitors` × 2: a real circuit's grid may hold more slots than the sixteen a run uses               |
| `lengthMeters` (chainage, signed offsets and lengths)                    |            42000 m | 21 km × 2                                                                                                              |
| `lateralMeters` / `heightMeters`                                         |   ±1000 / ±10000 m | 100 m lateral span / 1000 m elevation envelope, each × 10                                                              |
| Movable object `objectNearMeters`                                        |             1000 m | CISCO HEAT's balloons' 20,000 positions ahead at 25.4 mm (508 m), × 2, rounded up                                      |
| Movable object `objectSpeedMps`                                          |            400 m/s | BIG RUN's dust's fastest, 95 units a tick at 34.3 mm, 30 ticks a second (98 m/s), × 4                                  |
| Sprite body `bodyParts`                                                  |                 16 | The most solid parts one original's object has (two), with room to spare                                               |
| `imageEncodedBytes` / `imageMasterTexels` per image                      |   16 MiB / 2097152 | The largest picture, WEC LE MANS 24's `weclemana-joined-01a`, rounded up to a power of two; 8 encoded bytes/texel      |
| Unique course images `imageTotalEncodedBytes` / `imageTotalTexels`       | 128 MiB / 33554432 | The most a course holds, CISCO HEAT STAGE 2's 19.7 M texels, rounded up to a power of two; allow 4 encoded bytes/texel |

`COURSE_TEXT_LIMITS` in the same file holds the [course texts'](#course-texts) ceilings:

| Course texts key       | Ceiling | Basis                                                                                                   |
| ---------------------- | ------: | ------------------------------------------------------------------------------------------------------- |
| `nameCodeUnits`        |      40 | One row of the 40-column text grid                                                                      |
| `descriptionCodeUnits` |     190 | The box the descriptions were written for, 38 columns × 5 rows, until the course card's design sets one |
| `entries`              |     256 | The reference games' 66 courses × 2, rounded up                                                         |

Sprite and environment expansion each allow at most `expandedLimit * (2*repeatDepth+1)` work visits: one leaf plus up to
one repeat node and one iteration per permitted nesting level. The Section ceilings on Strip work and products — the
expansion's visits to elements and repeat iterations and its expanded pieces (each counted separately against
`stripExpansion`) and resolved slabs (`stripSlabs`) — count the Section's road Strips and every wall's Strips together,
color and material tables alike, so dividing a wall does not raise them. This bounds empty nested repetitions as well as
visible output. Sprite element arrays use the same 30 authored records/km × 21 km × 2 planning density as Strip arrays,
rounded up to 2048; expanded placements retain the 220/km basis.

The ceilings are independent admission fences, not a promise to accept their Cartesian product.
Slab crossings depend on geometry, so input counts alone
cannot guarantee derived counts; compilation checks the actual products and rejects excess.
The 21 km density case, a nearly 42 km case reaching plan element/PVI/knot/Boundary/Strip/placement ceilings,
and 50- and 128-Section three-choice graphs are disposable measured probes; their times, memory and
compiled counts belong in the PR. Images have their own aggregate bound; each named image is one source, which meets
`imageMasterTexels` and whose texels all count toward `imageTotalTexels`. Authored
JSON size does not include the separately supplied image bytes.

A Section's plan is its centreline from its origin facing +Z: straights and arcs in order, each `length` metres along
the centreline, an arc turning `length / radius` radians to its `turn` side. The Section's length is the sum of the
lengths. A plan has at least one element, no straight follows a straight, and no arc follows an arc of the same
radius and turn (`invalid_plan`). Its joints are each element's start and the Section's end, `"end"`. A Position
resolves its joint's station plus signed offset, and is measured from the joint nearest that station; of two as near,
the earlier (`invalid_position` otherwise). So a Position is written one way, and a thing near a curve moves with it
when the road before it is edited. Stations must lie in the finite Section and intervals must be
positively representable. Resolved Lateral values also obey the lateral ceiling.
Palette size, RGB555 range, SHA-256 length, glyph dimensions and angle units
are format values, not entries in the resource table. Run rival/lap/time-margin rules remain owned by
`RUN_RULE_LIMITS`, shared with run admission and controls rather than copied into document limits.

Limit-only revisions retain the format version. The compiler identity identifies compiled products: it advances
when a revision can change the product of an accepted input, and a revision that only narrows or only widens
admission keeps it, since every course accepted both before and after compiles to the same product. Existing inputs must still satisfy the current
ceilings; no migration reader or grandfathered limit set is provided.

A course has one route (K, 2026-11-12): `courseRouteLinks` gives its Links in order from the entry to the terminal
Section, empty on a circuit, whose laps repeat the cycle. Reference generation and reference reading use it.

## Geometry and bindings

The saved plan and position fields are listed above. [Architecture](architecture.md#plan-authority)
owns their authoritative planar interpretation, coordinate domain and geometric validation.
Rendering and physics read the same plan; Section length comes from its coordinate Reader domain.
An overpass is authored as separate Sections for its passages; the coordinate-domain condition
is specified in [Architecture](architecture.md#plan-authority).

Boundary knots strictly increase. Their resolved vertices define affine edges; width and center are derived.

Every open Section cell must have finite material coverage. At every longitudinal transition of the material the
document writes (before the compiler's clips), the material-bearing cell union must have equal side limits. No-material
space outside that union is not an authored material. Discontinuities report `material_transition_discontinuity`; empty
material coverage reports `material_coverage_gap`. [Architecture](architecture.md#boundary-geometry-and-point-ownership)
owns mapped geometry and point ownership.

`courseBoundaryAt` samples the canonical edge. The compiled material table owns point reads,
with lateral `[left,right)` and longitudinal `[start,end)` membership; the Section terminal is
included. Starting/continuing pieces own a switch. Original affine edge arithmetic and shifted
origin comparisons preserve Boundary ownership. [Architecture](architecture.md#material-cross-sections)
owns the common table shape and allocation-free binary readers.

Profile Knots resolve on the same ruler, increase strictly and include exactly zero and L.
`curveLength` is nonnegative in metres; endpoint lengths are zero and adjacent curves do not overlap.
[Architecture](architecture.md#height-and-projection) defines the analytic profile, which the ground rows solve.

Strips reference surface materials by ID. [Vehicle physics](vehicle-physics.md#material-vehicle-and-driving-documents)
owns the Surface Material format and the material catalog, the only set of material IDs.
An authored Strip material resolves its ID against the admitted
catalog; an unknown ID reports `unresolved_reference` at that Strip's `/material` path.
Material-bearing Strips compile to finite affine pieces through the same slab resolver as color. A document writes the
material it intends, its ground at the width it chooses, and need not narrow it nor widen its plan's turns to fit: the
compiler ends the material where the Section's plan stops being one-to-one, and the coordinate domain follows from it
([Architecture](architecture.md#plan-authority)). Outside material-bearing coverage, point reads return no material.

## Cut lines, Links and topology

Each Section's native frame is its plan's: its origin, facing +Z. It owns its full `[0,L]` ruler.
The entry Section's native frame is the world frame. Its entry is the cut
at `s=0` through its centre lane; its outgoing cut is `(s=L, lane)`. Every Link destination begins with exactly one
road at `s=0`; the course entry may begin with any number (`invalid_link`). At a Section's end there is a road for
each outgoing Link, each Link naming a lane of its own road (one road at least when no Link leaves); otherwise
`invalid_topology`.

`from` identifies the outgoing `section` and the `lane` the Link leaves by, wider than zero at `s=L`; `to` names the
destination Section. The named lane continues as the destination's centre lane, and the lanes either side of it, in
order, as the lanes either side of that: the two roads have as many lanes, the named lane in the same place, and each
pair's widths agree within 1e-7 m (`seam_edge_mismatch`). So lanes are added or ended only inside a Section, where a
width reaches zero. The rigid yaw/translation maps the named lane's centre and heading at `L` to the destination's
centreline and heading at zero. The Link carries heights as it carries the plan: its rise is the `from` Section's
height at `L` less the destination's at zero, a difference within 1e-8 m being roundoff that carries none; the
destination's heights plus the rises crossed continue the road's. Profile grades agree within 1e-10.
These bounds cover double-precision evaluation of boundaries, plan coordinates and rigid rotation over the checked
domains: a Section's native coordinates within its ruler (`lengthMeters`) and a lateral (`lateralMeters`) of its
origin, 43,000 m, heights within `heightMeters`, and composed translations over `sections` such Sections; they are not
a visual or driving allowance.
Other boundaries, materials, Strips and appearance may change at the cut.

The graph has an explicit entry. All Sections are reachable. A course does not branch (K, 2026-11-12): a Section
has one outgoing Link at most (`invalid_topology` otherwise). The compiler derives the course kind: a directed cycle
selects CIRCUIT, and otherwise the kind is LINEAR. The document has no authored kind selector. Compiled `course.type`
publishes the derived kind. LINEAR is a finite chain with at most one incoming/outgoing Link per Section; its entry
has no incoming Link. Links from a Section to itself are forbidden for every type.
CIRCUIT is one directed cycle containing the entry and at least two Sections. Each Section has exactly
one outgoing Link; all Sections must be reachable from entry, and each has one incoming Link.

A circuit need not close (K, 2026-12-14): its Links carry each lap on from where the last one ends, in place, heading
and height, and a closed circuit is the one whose lap carries it nowhere. A lap is one round of the cycle, whatever its
Links' composition; nothing compares a lap's end with its start.

## Course authoring operations

The authoring core reads and edits course documents for the course editor and the course command alike,
as functions from a document (and arguments) to a document or a result, free of Node and the DOM
([`tools/authoring`](../tools/authoring)). The document stays the one source: the editor keeps no model of its own,
and every result resolves through the course compiler's functions.

**Form.** `readCourseStructure` lists every element of a course an author draws or edits, by Section: plan elements at
their joints and the Section's end, PVIs and their vertical-curve ends, Boundaries (their written knots, and every
vertex the compiler resolves, written or inherited from a referenced Boundary), repeats, Strips,
texts, walls and their Strips and knots, sprites (an object when it has a body),
environments, gates, grid slots and lanes (each lane's centre line), and the course's Links. Each element has the JSON Pointer of its
record (a repeated element's one authored record), whether it is written or derived (and from what), every Position
as written (`joint`, `offset`) and resolved (`s`), every lateral as written (a number, or a Boundary and offset) and
resolved at the element's station (`l`), the repetitions enclosing it (each repeat's Pointer, the copy's index (0 the
original), its `count` and `every`, outermost first), its resolved height and plan `x` and `z`, and resolved lines for
Boundaries, Strip edges and walls. Repetitions expand with `expandCourseElements`, Positions with
`resolveCoursePosition`, Boundaries with `compileCourseBoundaries` and laterals with `resolveCourseLateral` and
`resolveLateralInterval`. A document admission rejects is read as far as it goes: the result keeps admission's first
diagnostic, and each element that does not resolve carries its problem (code, message and Pointer).

**Edits that keep form** ([`course-edits.ts`](../tools/authoring/course-edits.ts)) change written numbers and nothing
else, returning the new document with each changed value's Pointer, before and after, or the reason the edit cannot
be made, leaving the document unchanged. `setCourseNumbers` sets values where a number is written (a plan element's `length`
or `radius`, a PVI's `y` or `curveLength`, a repeat's `every` or `count`), refusing a Pointer that holds anything else.
`moveCourseElement` moves an element along and across the Section as written: each Position's `offset` (its joint stays)
and each lateral's number, or a reference's `offset` (the reference stays); a repeat copy's record is its original's,
so moving any copy moves the original and every copy. A move can
be limited to some fields (a wall's `start`, a Strip's `left`) and snapped: each changed value goes to the nearest
multiple of a step, nothing else. Derived points do not move. Setting a plan element's `length` moves the joints after it, and what is measured from them, by the change; setting
an arc's `radius` keeps its length, so what follows keeps its stations and turns. `setCoursePlanTurn` sets an arc's
turn. `moveCourseJoint` moves the joint an element starts at along the Section, the element before it and the element
taking up the move, so no other joint moves. `setCourseArcRadius` sets an arc's radius with its turning angle kept:
its length scales, and the straight either side takes up the change of tangent length, so the arc's tangents meet at
the same point and what follows stays where it was. It applies only to an arc of less than half a circle between
straights (`arcKeepsTangentPoint`): without a straight before it the meeting point moves, and without one after it what
follows does. Setting the `radius` value itself remains for every arc. `addCoursePlanElement` inserts a straight or arc with a new id; `removeCoursePlanElement` is refused
while a Position in its Section measures from its joint. `splitCoursePlanElement` splits an element in two of its
shape, the second with a new id; two straights or two like arcs in a row are a state between edits, which the course
does not admit until one of them changes.
Lane edits ([`course-lane-edits.ts`](../tools/authoring/course-lane-edits.ts)) change a Section's lanes the same way: a
lane's or median's width is set by number where a number is written, and each value of a width written at Positions
moves and is set like any element; `taperCourseWidth` writes a width's values at two stations, from what it is at the
first to a chosen width at the second, removing those between and keeping those after (one number when they all
agree), and `removeCourseWidthKnot` removes a value between the first and the last. `addCourseLane` inserts a lane, with
a new id, or a median; `removeCourseLane` is refused while anything names the lane (a reference, a grid slot, a Link or
`centerLane`); `moveCourseLane` moves a lane or median one place along the order. `setCourseCenterLane` chooses the
centre lane; every absolute lateral keeps its number, so the lanes move across the centreline by the new centre lane's
centre, which `centerLaneShift` reports, with the number of absolute laterals, before the edit is made.
`normalizeCoursePositions` measures every Position again from the joint nearest its station, the station kept and the
offset written to 1e-9 m. Every edit, operation that changes form and applied cleaning ends with it over the Sections it changed, so a
plan edit, whose joints move, and a move past a midpoint between joints leave each Position written the one way; the
rewritten Positions are among the changes. An edit may produce a document admission rejects; the compile's
diagnostics then say why.

**Operations that change form** ([`course-forms.ts`](../tools/authoring/course-forms.ts)) are made only when an author
chooses them. Each returns the new document, each changed value's Pointer, before and after, and the shift: the largest
move, in metres, of anything the Section resolves (plan points, stations, heights and lines, paired in order with the
repeats expanded); or the reason it cannot be made, leaving the document unchanged. Numbers an operation computes from
resolved values are written to 1e-9 m, which drops floating-point noise.

- `explodeCourseRepeat` replaces a repeat by the elements it stands for, in place, one level at a time: copy k is the
  repeat's elements with every Position's `offset` moved by k × `every`, as the course expands it. Its shift is 0.
- `combineCourseElements` replaces elements of one list by a repeat when they are one block (one element in station
  order, or several in list order) repeated at one spacing: each copy is the same, whatever order its fields are
  written in, but for its Positions, and each Position's station on the Section's ruler (its joint's station plus its
  offset, whatever joint it is measured from) is the first block's plus k × the spacing. The repeat holds the first
  block, in the first element's place, its Positions measured from their nearest joints; the copies' own joints are not
  kept, as the repeat measures every copy from the first block's joints at one spacing. In a Strip list (a Section's or
  a wall's, or a repeat's elements in one), whose declaration order decides which Strip overwrites which, the elements
  must stand together: an element between them is refused at its Pointer. With tolerance 0 only steps equal at the
  written precision combine; with a tolerance the steps are evened out within it. A course that admits and would not
  admit with the repeat (a list that takes no repeat, a nesting too deep) is refused with the format's diagnostic. Its
  shift is the one above. Exploding and combining again resolves to the same form in the same order; the written JSON,
  its joints and its field order, may differ.
- `bindCourseLateral` makes an absolute lateral a reference to a chosen Boundary, or to a lane's left edge, centre or
  right edge, its offset giving the same lateral at the element's station; between knots the line then follows that
  line. `unbindCourseLateral` makes a reference the
  number it resolves to at the element's station; between knots the line then runs straight. A Boundary cannot refer
  to itself.

**Cleaning operations** ([`course-cleaning.ts`](../tools/authoring/course-cleaning.ts)) work in two phases over a scope
(the course, a Section, chosen elements and what they hold, or element kinds), and every operation resolves that scope
the same way and changes nothing outside it: a run combines only list items in scope, never a sibling outside it, and
colours merge only among those written in the scope (a Section's: every colour written in it; elements' or kinds':
those written in those elements). The first proposes candidates, each with
the element it concerns, its changes and its own shift: the change applied alone and the Section read again (whole: a
Section compiles as one unit, its plan, joints, Positions measured from joints and Strip slabs together). The candidates
of one search share a reading memo (`createSectionReadingMemo`), which keeps the original document's reading of each
Section through the search: the changed document shares every object the change
leaves, so a Section reads again only the items (and the plan, profile, Boundary and lane parts) whose objects or
context changed, an unchanged element is the same element, and an element compared with itself is measured as against
an equal copy; the shifts are the same as without the memo. Comparing
lines and wall heights laterally along an unchanged ruler (and vertex by vertex in the plan when the ruler or the
centreline changes), other elements by plan point, and the road height. Pairing written elements by their number and
measuring the resolved form are separate: points written in sequences (knots, vertices, PVIs) are measured through what
they resolve to, the lines and the profile, never against a renumbered neighbour; and a plan is the same only when its
pieces of centreline are (each line or arc where it starts, its start, heading and curvature; a radius or a turn changes
them while keeping every length). Shapes are compared where they change, never at samples: lines run straight between
their vertices, so they differ most at a vertex of either; the road height is straight grades joined by parabolas, so
between two neighbouring stations where either profile changes piece (a PVI, a vertical curve's ends) the difference is
one quadratic, greatest at an end or where its slope is 0, and only those stations are compared. Such a shift is the
greatest move itself (`exact`). A changed plan is measured vertex by vertex in the plan, a measure at points that a
move between them can exceed: its candidate says "at least", is never taken as moving nothing, is left out of every
tolerance's candidates and is not chosen for K. A shift within `FORMAT_STEP_METERS` (1e-6 m), the format's step, as
reading one form through two compilations can leave it, is none (`readShift`), for form operations too: tolerance 0
means the same within it. The second, `applyCleaning`, applies the chosen candidates as one edit, returning the shift
and each changed Section's centreline shift (0 for the same plan; for another, the old centreline's largest distance
from the new one at its pieces' ends and every 2 m, a measure at points) and length change. Each candidate was made
and measured alone, so candidates apply together only when none changes a value another changes or was made from
(`reads`: the value a join takes), and candidates found within a tolerance only when together they move the course
within it, exactly; otherwise nothing is applied and the reason is said. Removals from one array go in reverse
document order, by index (`/10` before `/2`). A change of operation, scope or amount discards the candidates found.
Every applied candidate changes the course's identity, so the measured products become stale; the driving changes only
when the shift is not 0.

- `roundCandidates` rounds written numbers of chosen kinds (plan lengths, radii, Position offsets, laterals, lane and
  median widths, PVI heights, curve lengths, repeat spacings) to a step: each value off the step is a candidate.
- `unneededKnotCandidates` proposes each middle knot of a Boundary or wall Strip, and each middle PVI, whose
  removal moves nothing beyond a tolerance (0: the same lines and heights). A removal leaves the plan as it is and
  moves nothing outside its reach, between its neighbours (a line runs straight between knots) and for a PVI out to
  its neighbours' vertical curves, so it is compared there alone; a knot in a repeat, whose copies
  each move, is compared over the whole Section, as every other operation's candidates are, whose changes reach the
  plan or the element's whole extent. The first and last knots bound a
  line's extent and stay.
- `joinCandidates` proposes near things, within a distance but not the same, written as one: an absolute lateral near
  a Boundary or lane line at an offset it is already referred to with (or 0) becomes that reference (`join-reference` when exactly
  on it); a Position (of a knot, wall or gate) near another element's Position takes it, either way round; a Position
  near a joint's station is measured from that joint with offset 0; a Strip's left edge near the previous Strip's right
  edge where it starts takes its written value. A join that leaves the Section unreadable is not proposed.
- `mergeCandidates` proposes each width written at Positions whose values all agree as that one number (`merge-width`),
  and, for each list, its runs of three or more elements that combine exactly into repeats,
  and each colour within a tolerance (in 5-bit steps) of a more used colour, which then takes its place everywhere.
  `sameValueGroups` shows, without changing anything, the colours with their uses, the references to a Boundary at
  one offset and the absolute laterals of one value, each with its count.

**Findings** ([`course-findings.ts`](../tools/authoring/course-findings.ts)) list what in a course is worth tidying,
apart from diagnostics and without changing anything; a course with findings builds and runs as any other, and the
build does not read them. Findings are looked for over the whole course. `courseFindings` takes a step, a distance
tolerance and a colour tolerance, and returns each finding's kind, Pointer, description, the cleaning operation that
answers it and the candidate of that operation it was found as, the one that operation's search over the whole course
with the same amounts finds: values off the step (`digits`, round), knots nothing needs at tolerance 0
(`unneeded-knot`, remove knots), near things (`near`, join), absolute laterals exactly on a Boundary's or lane's line
(`referable`, join), runs that combine into repeats (`repeatable`, merge), widths whose values all agree
(`equal-width`, merge), near colours (`near-color`, merge), Boundaries no other value of their Section names or images
no value of the course names (`unused`, no operation), and medians zero wide throughout (`zero-median`, no operation).
Findings without an operation hold no candidate. A value off the step holds round's proposal without its shift: the
shift is measured by reading the value's Section again, and a course has thousands of such values, each measured after
every change.

**Underlay alignments** ([`course-underlays.ts`](../tools/authoring/course-underlays.ts)) are production-only numbers
in `content/course-underlays/<course>.json`, which the core neither reads nor delivers:
`{ "format": "superoutride.course-underlays", "version": 1, "sections": { "<Section id>": { image, sha256, scale, x, z,
rotation } } }`. Each Section names the image it was aligned with (its file name and SHA-256; the image is never
saved), and image pixel (u, v), v down, lies at (x, z) + R(rotation) · (scale · u, −scale · v): (x, z) is the image's
top-left corner in metres, `scale` metres per pixel (positive) and `rotation` the counter-clockwise turn of the u axis
from +x in degrees, from −360 to 360.

## Compiled identity and project publication

CompiledCourse contains canonical Section, plan segment, Boundary, lane, Link,
asset and landmark references plus immutable material tables. Merges reuse the same successor; loops refer to the same source.
Owned records and arrays are immutable, including nested image data. Live actor, route-lock and
clock state belong to runs. Object identity is local to a compilation; cross-build identity uses digests.

A course's identity is what runs read of it, taken from the compiled course itself, never from a list of its inputs.
`buildSha256` is the `dataDigest` (`src/core/data-digest.ts`) of the compiled course with its compiler record: its type,
rules, gates, entry, Links and Sections with everything they hold — plan, lanes, Boundaries, heights, weather,
materials (each surface material's values), barriers, ground and treads, solid objects and crossings — but not its
map's bearing, not its Sections' `appearance` (everything a Section shows, its road's colors among them), which no run
reads, and not where it lays them in the plan (its plan segments' start poses, its cuts' poses and its Links'
transforms), which follow from the geometry the identity holds by sine and cosine. An identity holds only numbers every
engine computes alike, by exactly rounded arithmetic: a build and a browser, where the workbench measures, give one
course and one vehicle one identity (tests round each approximated `Math` result another way and expect the same
identities). So a
change of a color, of a picture's pixels outside a tread's lying texels, or of anything only drawn leaves the identity,
its measured products and its records as they are; a change of the road, a material's values, a solid sprite's
dimensions, a tread's lying texels, a wall's Boundary or the compiler changes it. The digest counts a compiled value's
data and leaves out its methods, so a reader whose answers runs read keeps what it reads as data beside its methods
(a barrier its Boundary, the ground its material and treads, a tread its lying texels). `sourceSha256` is the delivered
SHA-256 of the course document, the [document identity](#reference-times-and-clock) the catalog supplies; it names
the source and identifies nothing a run reads. The compiler is `superoutride.course-compiler` version 55,
incorporating Link recipe v4, physical recipe v9, image-source recipe v3 and appearance recipe v15; a compiler change
that changes what a run reads raises its version.

Image inputs are explicit saved bytes, one per image the course names. [Image assets](image-assets.md#course-image-sources) owns source formats and diagnostics.
Draft saving is independent of image-byte availability.

`readCourseDocument` is the only course-document admission. Each caller that admits (delivery, the
content build, authoring tools) supplies its document path once, and receives a detached, deeply frozen
`CourseDocument`. `compileCourseDocument` receives that admitted value and does not admit it again.
Build image compilation delivers, under each name, every sprite master the course names (its
placements' images) as saved, and each background as its compact JSON; the delivered course document is the admitted one. Results and input diagnostics follow the shared
[admission contract](architecture.md#content-admission-toolkit); clients use code and path.
`invalid_gate` identifies gate-specific rules: gate kind, gate ID uniqueness,
counts, ordering, lane support, grid and circuit finish conditions.
Shared shape, numeric, reference and position rules keep their own codes (for example
`invalid_shape`, `unresolved_reference` and `invalid_position`), with a path into the affected gate.
Each check chooses its code explicitly; paths do not select codes and exceptions are not recoded.
A missing gate points to its Section's `gates` collection.
`invalid_rules` is reserved for position-free race settings.

Document reading admits `curveLength` in `[0, lengthMeters]`. Compilation checks zero endpoint
curve lengths and non-overlapping adjacent curves once, reporting `invalid_height` at the causal
PVI's `curveLength`. Profile construction consumes those admitted curves.
Strip compilation reports storage/work ceilings as `resource_limit`, addressed to the Section's `strips` collection;
malformed
expanded constructs report `invalid_strip` at their authored element.
Only known authored failures become diagnostics; internal invariant exceptions are never caught
as a substitute for admission checks. Malformed
schema reports a deterministic first error; independent semantic failures follow declaration order.
Expected failures include shape, version, reference, resource, geometry, coverage, material, topology
and appearance errors. Failed compilation publishes no partial product.

A course compiles alone: it reads the surface materials and its own images, and no other content. What it names in
other catalogs is admitted where those catalogs and the course meet, once before delivery and once where a run loads
it, by the same functions: its crossing cars' vehicles and colors against the vehicle catalog
(`admitCourseVehicles`, at the crossing's Section's `crossings`), its runs against the series that run it ([Series
documents](#series-documents)), its texts against the course texts and its measured products against their
measurements ([Measured products](#measured-products)).

## Shared route occurrences

All vehicles use one selected sequence of RouteOccurrences, including repeated circuit laps. Route
stations are 0 at the entry Section's beginning, negative before it where a circuit starts in its Section returning to
the entry (the Route then begins with that Section), and never rebase at seams. An occurrence's identity
and incoming Link distinguish repeated visits and retain the selected predecessor through merges.
[Architecture](architecture.md#coordinates-and-readers) owns transforms, reader composition and
extension/retention distances. Geometry/content indexes and race cross-section lists rebuild when
the shared sequence changes. All actors retain their route coordinates at a seam.

A driving scene requires run settings and compiled start gates, and checks the rearmost slot a run can start from
(the first sixteen of either grid, `courseStartGrid`) against the camera's distance behind the player (`D_cam`, 6 m
with the product camera): it must be at least that far from its Section's start, where the Route begins. A linear
course therefore lays at least that much road before its rearmost slot. A grid's slots stand at their route stations
in the Route's first occurrence (`gridRouteS`). The Route's start is a course limit across the road
([Barrier lines](#barrier-lines)). Recovery preserves
accepted cross sections and laps and suppresses crossing credit for that step.

## Lanes and the racing line

Courses do not branch (K, 2026-11-12): each Section leaves by at most one Link, and the Route extends through it.

A driver's intent is its lane, a lane of the Section's lanes (its index left to right, medians not counted) at a route
station. Across a seam a lane continues as the lanes do: the Link's named lane as the next Section's centre lane, and
the lanes beside it in order. A lane is there for a driver where it is no narrower than the driver's vehicle (one of
zero width for none; a driver with no vehicle, every lane wider than zero), and ends for it where it narrows below
that; and a lane ends at a seam it does not continue across. Its driver merges toward the lane beside it that
continues (below), crossing a median only then. The race carries each driver's lane to its station every step. The
lane field's target (`targetL`) is the centre of the intent's lane, carried to the station. The racing line is one
more lane of every road it lies on (`LINE`): its target is the course's racing line, or the centre lane's centre
without delivered racing lines; it never ends and is not carried across seams, and the lanes beside it are the nearest
lane on each side of it in the centre lane's road. A grid rival takes the racing line from its slot, its path offset
starting as its slot's offset from the line ([Path offsets](#path-offsets)); the player's run driver (the attract demo
and the takeover) takes the racing line from where the player is. The recovery lane (`recoveryL`) keeps its own rule
([Recovery](#recovery)). Reference runs change no lanes: their target is the racing line (the reference line).
Scenarios drive the player by its run driver.

## Route cross sections and progress

`createRouteCrossSections` produces ordered race lines from the append-only Route. Each
occurrence from the entry on places its Section checkpoints and FINISH at route s; a circuit repeats those lines for
each lap. The Section a circuit's start runs before the entry places none: the first FINISH crossed after GO is no
lap, and its checkpoints none either. Lap numbers count FINISH lines along the Route: every line after the (k-1)-th FINISH
through and including the k-th FINISH belongs to lap k. Section occurrence ordinals do not determine
laps. Reverse travel does not renumber lines. The lists change only when the Route appends an occurrence. The configured final lap's FINISH,
or the terminal Section's FINISH on a non-circuit, completes the race.

`routeCrossingFraction` accepts a forward arrival when `previous.s < line.s <= current.s` and the
interpolated l is inside the closed coordinate domain at the line. Its fraction is
`u = (line.s - previous.s) / (current.s - previous.s)`. Departure from a line does not repeat an
arrival.

Crossing times are interpolated within the outer step. `previous` and `current` are the vehicle's `(s,l)` at
the start and end of one fixed step, and u and the crossing l interpolate linearly between them; they are not
the exact crossing of the path the vehicle follows through its 12 mechanics substeps. Event times
(`stepStart + u*SIM_DT`), acceptance, the deadline and finish times are all decided on this approximation. Reverse
travel and recovery steps grant no crossing credit. Road width and material
support do not limit a race line's width.

`createRouteProgress` is the single implementation for all course kinds. Each actor retains its next
required line, accepted finish count, status and route s. Each step it proposes the consecutive lines its motion
crossed, several in one step included, and the race accepts them in that order up to the run's ending. A missed line remains required even after the resident window has advanced past it;
recovery does not skip it. Accepted lines cannot be earned twice by backing up and driving forward.
At the terminal FINISH, the actor's distance and exact finish time are fixed. Before finishing,
distance follows route s, including backward movement, without checkpoint-based clipping.

### Race time and events

Race time is the seconds since GO, held once by the checkpoint clock as the count of whole RUNNING fixed steps:
a time `u` of the way through the step after `n` of them is `(n + u) / STEPS_PER_SECOND`, made by one function
(`raceSeconds`) each time and never summed. The deadline is held in whole milliseconds, the budgets' unit, and read
as seconds by one division, so a crossing exactly at it is exactly at it however long the run.
Each step produces one ordered event stream (`race.events`) of every competitor's accepted crossings. An event
carries its competitor, its line (landmark, its kind, a checkpoint or the finish line, lap and whether it is the
completing FINISH), its race time, and the
extension it earned (the clock's award in ms for a player crossing that extended the deadline, else null). The stream is in race-time order;
equal times keep competitor order, the player before rivals in entry order. A step that does not run
(READY hold or an ended run) has an empty stream. Reference runs and scenarios read event times from it.

Each fact is decided once. `RouteProgress` alone records accepted crossings. The clock holds time only: race time
and the deadline, which it decides: the player's crossing candidates go to it in time order, a candidate after the
deadline is refused, one exactly at the deadline is accepted, and an accepted checkpoint's award extends the
deadline at once for later candidates in the same step. Each competitor's finish time is the time of its finish
event, its last crossing (no crossing follows a finish), recorded once in its crossings; ranking reads it. The run's
ending time is the race clock's, which stops at the ending: the race publishes it as the ending's race time, which
at GOAL is the player's finish crossing. RESULT and records read that one value.

The state before GO has one owner, the start phase: WAITING until the run starts, then READY for the 3-second
count (`READY_SECONDS`), GO on the step boundary nearest its end. READY holds every competitor in place: the player's
vehicle takes the player's input, and every driver waits at full throttle, its clutch open and its engine running up
to the fuel cut as the player's does, and leaves at full throttle on GO (K, 2026-11-12): the rivals, and the player's
vehicle while its standard driver drives it (a step without the player's input), the reference runs included. A
`chase` class's run ([Series documents](#series-documents); K, 2026-11-20) holds the player alone through READY, its
input revving the engine and nothing else, and its rival, which stands on no grid, comes from behind at its top speed
(`RunMechanics.speedCap`, the steady speed on a level straight that its drivers' plans are capped at): READY's
`READY_SECONDS` after READY begins it draws level with the player, on the racing line held at the offset that takes it
through the grid slot beside the player's (the one after it, or before the last). Until then the rule places it at each
step, at that speed along that line, from where it would be once the Route reaches so far back: on a road too short
behind the player it appears at the Route's start as late as that needs, and its distance (`approachGap`) is where it
would be. From the step it draws level its driver drives it from its top speed, with every contact of a moving field
and nothing to keep it on the road at the first corner, and READY counts the class's `chase.seconds`, the lamps lit
through their last `READY_SECONDS`. At GO the rival joins the race's progress from where it stands, as an entry
appearing on the road does, its crossings before GO being outside race time, and every run starts at GO with the race
clock. The run
outcome has one owner from GO: RUNNING, then GOAL or GAME_OVER with its cause, `TIME`
(the deadline expired) or `RANK` (a rank limit failed the player), or ENDED. Moving the field and deciding what
happened are separate: each running step first moves every vehicle, then takes every competitor's crossing candidates
of the step in race-time order (the player before rivals at equal times) and decides them one at a time up to the
earliest ending among the player's finish, a rank failure and expiry. Nothing after that ending is decided: no
crossing, lap, finish, extension, rank judgement, departure or appearance; race time stops at the ending, and the race
publishes the ending's race time. A step without an ending ends with departures and appearances. The player's own
crossing wins an exact tie with a failure, as it does with expiry; expiry wins an exact tie with a rank failure, so
another competitor's crossing exactly at the deadline is not decided. A run without a finish (a run with no lap count, TIME ATTACK on a CIRCUIT) has no GOAL: its finish lines
count laps and it runs until the player ends it. The race publishes whether the run can be ended so (`endable`: such a
run, RUNNING) and ends it between steps (`end`), ENDED at the race time of that moment.

After the ending the race keeps moving the field: every present competitor advances each step with recovery and
Route loading, while race time, progress, events, presence and judging hold. The player's rank is
therefore fixed at the ending: competitors unfinished at that moment rank behind a finished player. Rivals keep
their last utilization. After GOAL the player's input no longer reaches its vehicle: its vehicle's standard driver
([Driver roles](#driver-roles)) drives it on the racing line, taken with a path offset from where
the vehicle is at the end of the step it finished in, and plans a stop at its
station then plus that vehicle's runout distance (`speedCap² / (2*a)`), within any Route terminal. After GAME OVER the player's throttle is released: its steering and brake still
apply and the vehicle coasts.

Rank limits are RACE series settings by race gate ID ([series](#series-documents)). At a gate with limit N, each
lap's crossing is judged once: the player fails at the race time of the N-th crossing of that gate and lap by
another competitor before the player's own, read from the ordered event stream. Every competitor in the run
counts; an exact tie in event time goes to the player.

The race and clock publish facts only, never display text or display durations. The race exposes one run status
(WAITING and READY from the start phase, then RUNNING, GOAL, GAME_OVER or ENDED from the run outcome) and the GAME OVER
cause, and the countdown to GO: the seconds until GO (3 while WAITING, 0 from GO) and the signal lamps lit: one as
READY begins and one more each second (1, 2, 3), none while WAITING or from GO, which the product HUD draws; the clock exposes race time, the deadline in race time
(null without a time limit) and the last extension: its awarded amount and the race time of the checkpoint that
earned it. The race exposes each competitor's progress (route s,
accepted finish count, status and next race line), finish time and, on a CIRCUIT, the race time its current lap
began, its latest lap and its best lap (its fastest complete lap); the laps are null until it completes one. A lap runs
from GO (for a competitor on the grid) or from a FINISH line crossing to the next FINISH line crossing, both at their
event times; a competitor that appeared on the road completes its first lap at its second FINISH line crossing. The
Route;
the lap count and course type. One race function gives a competitor's clock:
its finish time, else race time. The race also publishes the player's standing, its rank among the competitors
present by `rankRaceProgress` and their count, which every display reads; the rank limit of the player's next race
gate (null without one or after finishing); and, when the only present rival takes part in a stage interval holding
the player's STAGE (one rival per stage), that rival's Route station less the player's, positive while it is ahead.
For records the race also publishes each competitor's race time at every race line it has crossed (every
checkpoint and FINISH line, every lap, in order) and the FINISH gate it finished at.
The run's other identities already exist: the compiled course's build identity and the run vehicle's identity
(`runVehicleSha256`), which time budgets also carry. The race also counts simulation seconds, every advanced fixed step (READY and after the ending included), the time
base for displays timed across the ending, and stamps each competitor observation's latest shift with it. The shell
derives the HUD and RESULT from these facts ([Browser](browser.md#hud)).

Stages count race gates: the player's STAGE is one more than the race gates (checkpoints and FINISH lines) the player
has crossed since GO, continuing across laps and counted by number whichever branch the route takes. STAGE k runs from
the (k−1)-th gate to the k-th; STAGE 1 runs from GO to the first gate. A competitor whose entry has a stage interval
is present in the run until the player has crossed its last stage's closing gate and the competitor is out of view:
behind the camera, or farther from it than the farthest rendered depth, both read from the camera window in the Route
runtime's loading coverage, or until it leaves by a road not taken. Leaving is final. A competitor whose stages name a
fork to leave at, the `fork`-th parting with a road not taken's picture that it reaches in its last stage (K,
2026-12-20), leaves there, whichever of it and the player passes there first (K, 2026-12-07); one naming none drives
through its last stage. When the player passes first, the competitor, behind it, leaves the run in that step wherever
it is. When it comes first (K, 2026-12-02): once it is in the Section that ends at the parting, with the parting
within its driver's lookahead (480 m), it keeps the lane of that Section where the picture's middle begins (of the
lanes at the Section's end there for its vehicle, `roomy`, on the side not taken of their middle, the nearest to it:
on a narrow road the outer one) as traffic keeps its lane, its lane held to the parting (`until`: where it ends beyond
is not its concern). At the parting, still on the side taken of the road's middle, it leaves the run there; otherwise
it leaves its physics and goes on along the picture's middle, halfway between its outermost edges, its lateral off the
middle at the parting closing evenly to none at the picture's end, at the speed it had there, heading along its way
(`placeVehicle`: placed on the plan and profile, no tire, contact, recovery or powertrain law), out of contact and of
every driver's sight, and leaves when the picture ends (where its first edge ends) or when it is out of view,
whichever is first. The picture is the parting's Section's `leaving-*` boundaries from its start, the road not taken's
edges ([OUTRUN's pieces](outrun-road-data.md#pieces)); a parting without them is not left at. Reaching a fork is an
event of its own, apart from leaving (K, 2026-12-08): a competitor with a stage interval reaches each fork ahead of it
while it is present, a parting with a road not taken's picture, once, in the step in which it or the player first
passes there (the parting's station, as leaving reads it), `ahead` where it does (in one step, also where the player
has passed too but it stands at or beyond the player); a stage ending at the GOAL has none. Whether it leaves there is
its `stages`' alone: at the fork they name it leaves as above (`leaves`), at any other it drives on. The race
publishes each step's joins and forks, in order (`presenceEvents`).

A run's places are resolved one way, for content compilation and the race alike (`course-run.ts`). A run's Route starts in the start's Section (the entry, or a circuit's Section returning to it). Route
station s lies in STAGE 1 + the number of the run's race lines at or before it (`stageAt`; a circuit's Section run
before its entry places none, so a lap's first stage begins at its FINISH line). A fork is a parting at the start of
its Section with a road not taken's picture beginning there (`courseForkAt`), in the stage its station lies in. An
appearance's place (`appearancePlace`) lies on the first occurrence of its Section that begins in the entry's first
stage, on its lane, where that lane first has room for the entry's vehicle (`roomy` for its footprint) `at` metres or
more into the Section, short of that stage's next race line; on a circuit that occurrence may be a later lap's.

A rival drives its vehicle only inside the live window ([Traffic](#traffic)), as far from the player as around the lap
on a circuit, as drivers see it (K, 2026-12-16). Outside it, at the start of a step, it runs as a point: in each step it
moves along the Route at the speed its driver's plan asks for where it is (its pace's utilization, its speed cap, no
acceleration limit), on its own path's lateral, placed as one going on along a road not taken's picture is
(`placeVehicle`), out of contact and of every driver's sight, with no recovery or safety net. Its progress, crossings,
rank, pace, forks and leaving read its route station as ever. Inside the window it enters as traffic appears: at the
point's place and lateral, unless that overlaps another vehicle's footprint or a vehicle behind in its lane could not
stop for it, at its driver's planned speed there behind the vehicle ahead, then drives its vehicle, its contacts
sweeping nothing before it. Until it can enter it goes on as a point and tries again at every step; it never leaves for
it. One going on along a picture, and a CHASE rival until it draws level with the player, keep their own placing.
A competitor that is not present is not
moved, ranked, judged by rank limits, observed, drawn or voiced; the race exposes each
competitor's presence and the player's STAGE. A competitor appearing on the road (K, 2026-12-07: where a road comes
in; K, 2026-12-21: where the road's lane first holds it) appears, in the entry's first stage, at its place
(`appearancePlace`, above): in the first step it can once the player is its `offset` behind that place, at the player's route station plus its `offset`, ahead or behind it, on that lane
(carried across seams as a driver's lane is), moving at the player's speed then and `APPEARANCE_CLOSING` (8 m/s, the same for every
appearance) more, and awaits only the race gates after that station. An
appearance reads the drivers' sightings, refreshed as the vehicles stand when it is decided, and the drivers' rules
([Drivers](#drivers)): the appearing vehicle, at its lane's centre, in line with the road and at that speed, is a
vehicle ahead to those behind it. A rival appearing on the road drivers drive takes the racing line from its lane's
centre ([Path offsets](#path-offsets)); one appearing on another road, a road coming in, keeps its lane as traffic
does until that lane is a lane of the road drivers drive, and then takes the racing line from where it is (the racing
line's edge margin is that road's, which a road coming in lies beyond). It waits for a later step while its lane there leaves its vehicle no room (narrower
than its footprint: a road coming in widens its lanes from nothing), while its place overlaps another vehicle's
footprint or while a driven vehicle behind in its lane, whose
driver does not pass, could not stop for it (one moving backward can): for that vehicle's route speed `v_b` and its driver's braking `a_b`,
the gap Δs and the appearing speed `v`,
`v_b²` above the `target²` of the constraint the drivers plan with (below), the appearing vehicle the one ahead at `v`
with the gap `stopGap + v × followSeconds`, and `a_b` the braking. A vehicle behind whose driver passes (a rival, or the player's
takeover after GOAL) moves aside or matches the new vehicle's speed, and the player avoids it, so neither holds an
appearance back, however close. Run assembly rejects an `offset` beyond the Route kept loaded about the
player (ahead, the loading coverage's forward distance less one step; behind, its rear distance less one step).

Ranking is one race-layer function (`rankRaceProgress`). Finished actors rank first by finish time. Unfinished
actors rank by descending route s, which includes lap separation. Equal finish times or equal unfinished stations
share a rank. Rival positions and audio observations already use the same route coordinates as the player. Rankings count the
competitors present.

## Series documents

A series document (`superoutride.series` version 31) is the one owner of its classes, the races it runs. A series
holds no rule values but whose racing lines it drives: every other rule is a class's, and classes of one series may
repeat the same values. It is saved
as `content/series/<id>.series.json`; `id` equals that file name stem, which is also its manifest ID. For example:

```json
{
  "format": "superoutride.series",
  "version": 30,
  "id": "example",
  "title": "EXAMPLE",
  "description": "A series for the example's sake.",
  "image": "clubman",
  "music": { "title": "placeholder-two" },
  "dev": true,
  "racingLines": "own",
  "classes": [
    {
      "id": "traffic",
      "title": "TRAFFIC",
      "courses": [{ "course": "tsukuba" }],
      "laps": 1,
      "vehicles": ["911_TURBO_3_3_1986"],
      "entries": [
        {
          "vehicle": "911_TURBO_3_3_1986",
          "color": "silver",
          "stages": null,
          "slot": 14,
          "appears": null,
          "messages": null
        }
      ],
      "playerSlot": "last",
      "chase": null,
      "rankLimits": {},
      "traffic": [
        {
          "density": 6,
          "path": "lane",
          "vehicles": [
            { "vehicle": "GOLF_GTI_16V", "weight": 3 },
            { "vehicle": "MORRIS_850_1960", "weight": 1 }
          ],
          "speedKilometersPerHour": 120
        },
        {
          "density": 1,
          "path": "line",
          "vehicles": [{ "vehicle": "911_TURBO_3_3_1986", "weight": 1 }],
          "speedKilometersPerHour": 150
        }
      ],
      "timeMargin": 1.35,
      "fixedColors": false
    }
  ]
}
```

`title` is the official display name, written in full wherever the series is named, and `description` its English
description (K, 2026-11-11), as a course's: in the text tiles' characters, at most 40 and 190 characters, of the
series alone and never of how a mode is played. An ARCADE TRIBUTE series' describes its reference game: its maker and
year, and what it was. `image` names its series image, an opaque 40×30-tile [screen
picture](image-assets.md#screen-pictures), or is null for a series without a world of its own, which stands in the
main world (FREE PLAY, K, 2026-11-19). `music` names its `title` track, or null for a silent series, a delivered track
by ID, which plays on its SELECT SERIES card and in its world; a run's race track is its course's ([Course
sounds](#course-sounds); K, 2026-11-11). `dev: true` marks a development series: front ends show it only with DEV; it
is visibility, not a rule. `racingLines` says whose racing lines its classes drive (K, 2026-12-02): `own`, its
vehicles time the lines of the courses it runs ([Racing lines](#racing-lines)); `borrowed`, a series set on another's
courses (the game's own series, a way of playing on the originals' roads) drives the lines that course's own series
time and times none, so it never moves their lines, reference times or clocks. FREE PLAY, which offers every course,
borrows. `classes` lists at least one class in selection order. A class is one set of
rules and the courses it runs (K, 2026-12-19): its `id`, unique within the series, its display name `title` in full
(at most a course name's 40 of the text tiles' characters, which break at the last space that fits into one or two
lines of at most 23: the PRE-RACE card writes it from column 17 of the 40), `courses`, its `laps` (1 through 99), its
RACE vehicle candidates `vehicles` (at least one, unique and in the catalog, in selection order), `entries`,
`playerSlot`, `chase`, `rankLimits`, `traffic` (null, or one or two traffic groups whose vehicles are catalog
vehicles; see [Traffic](#traffic)), `timeMargin`, the clock's margin (positive, finite and at most 10), or null for a
RACE without a clock (K, 2026-11-10: for a course whose reference run cannot finish, ENDURO RACER's): it needs no
reference times, and `fixedColors`, whether the player drives in its entry's color rather than its own chosen color.
`entries` lists the whole field, 1 through 16 entries, each a catalog vehicle, a color its sprite set declares,
`stages` (null for the whole run, or `{first, last, fork}` with `last` at least `first` and no later than the stage
count of a run of each course it is the field of: the run's race lines; `fork`
the fork of its last stage it leaves at, counting from 1, no more than the forks that stage holds on that run, or
null where it drives through that stage, K 2026-12-20) and one appearance. A grid entry, taking part from
STAGE 1, has a grid `slot` index (0 through 15) and `appears: null`; grid entries are in grid order with strictly
increasing slots. An entry appearing on the road has `stages`, `slot: null` and `appears: {section, at, lane, offset}`
(K, 2026-12-07; every entry coming in on a lane, K 2026-12-21): the ID of the Section, the point in it, `at` metres (0 or more) into
it, from which the entry's place is where that lane first holds it, the ID of a lane of that Section, and its
distance from the player in metres along the road, ahead positive and behind negative, never 0. The Section begins in
that stage on a run of the course, and its point falls short of the stage's next race gate. An entry running its own
course's road (K, 2026-12-21: at a fork it always says goodbye, at a merge always hello) has, in place of `stages`,
`slot` and `appears`, `course`, the ID of a course: on the course a run takes it comes in at each
[`joining`](#section-gates-and-run-settings) naming that course, on the joining's lane from its `at`, 50 m ahead of the
player as an appearing entry is, once the lane has room there; and it leaves at the parting the next such joining
mirrors, the fork it reaches there after it came in; after the last it drives to the end (`ownRoadEntries`). Each such
stretch is the field's entry of its stages and appearance, its `join` message as it comes in and its `fork` message
where it leaves; it has no `onward`. Its first joining mirrors no parting: it never stands on the grid. Every entry has
`messages` (K, 2026-12-07): null, or what
the entry says at its own events, `{ "join": <message>, "fork": { "ahead": <message>, "behind": <message> }, "onward":
{ "ahead": <message>, "behind": <message> } }`, each of the three null for nothing and one at least not null. `join`
shows as an entry appearing on the road appears, so only such an entry has one: a grid entry never joins. `fork` shows
as the entry reaches a fork ([Race time and events](#race-time-and-events); K, 2026-12-08) it leaves at, `onward` as
it reaches each other fork, where it goes on with the player (K, 2026-12-20), each with `ahead` where it passes there
first and `behind` where the player does, each null for nothing and one at least not null; only an entry with `stages`
has `onward`, and only one whose `stages` name a fork has `fork`. A message is `{ "speaker": <name>, "text": <line>
}`: the speaker, or null for the entry's vehicle by its listing's manufacturer and model (`LOTUS TURBO ESPRIT`), is at
most 39 of the text tiles' characters, so that the line it stands on with its colon after fits the text layer's 40
columns (`MESSAGE_LINE_LENGTH`); the text, written as it shows, is at most 40. The run shows them as the HUD [shows
messages](browser.md#hud); a player's entry says nothing. Every candidate vehicle of the class has at least one grid
entry, which the player can take; an entry whose `vehicle` and `color` are null is the player's own vehicle, whichever
candidate it chooses, in its own color, and so a grid entry of every candidate (SUNDAY DRIVERS' player alone).
`playerSlot` is `own` (the player stands in its own entry's slot), `last` (in the rearmost of the grid entries' slots,
the other grid entries in order in the slots in front of it) or `first` (in the frontmost, the others in order in the
slots behind it; K, 2026-11-10, for ENDURO RACER's player in the middle of its five); the player's entry, whose color
it takes, is the rearmost grid entry of its vehicle either way. `chase` is a CHASE start (K, 2026-11-20), or null for
the field together from the grid at GO: `{ "seconds": <n> }`, GO coming `n` seconds after its rival passes the player
at its top speed, `n` at least `READY_SECONDS` (3) so that the lamps count ([race time and
events](#race-time-and-events)). A `chase` class has two entries: the player's in a grid slot and its rival's, from
STAGE 1 to the end, with no slot and no appearance on the road, as it stands on no grid; a course it runs has a grid
slot beside the player's. Like any race it is won by being ahead at the goal. `rankLimits` maps a race gate ID to its rank limit N.

`courses` lists the courses the class runs, at least one and each once, in SELECT COURSE's order (K, 2026-12-19): each `{ "course": <ID> }`, a delivered course, which may also give, for its road alone,
the three values a road decides: `entries` (its field, as a CHASE H.Q. stage's car to chase or a RENDEZVOUS stage's
rival), `traffic` (its density, a whole traffic value) and `timeMargin` (its clock, as OUTRUN A's none). A value a
course leaves out is the class's, and the class gives it unless every course gives its own, in which case it gives
none; every other rule is the class's alone. A class on its chosen course resolves to the one race a run drives
(`classOnCourse`). For example, ARCADE TRIBUTE - OUTRUN's one class OUTRUN has the margin 1.35 and OUTRUN A
`"timeMargin": null`, and each of its six courses its own traffic.

A class may leave its course and vehicle to the player (K, 2026-11-19: FREE PLAY's six classes). `courses: null` is any
course the front end offers; such a class has no clock (`timeMargin: null`), no `rankLimits` and no `stages`, its laps
are cut to the course's lap maximum, and a course's grid takes as many of its grid entries as it holds, from the front.
`vehicles: null` is any catalog vehicle; such a class names no vehicle and fixes no colors: each entry's `vehicle` and
`color` are null, the player's own vehicle in a color the run's seed draws among its colors, apart from the player's
while it has others, and its traffic's one candidate is `{ "vehicle": null, "weight": 1 }`, the player's vehicle. A
class of any course or vehicle is admitted against its course when a run drives it (`classOnCourse`), and the attract
demo shows only classes of their own course and vehicles. FREE PLAY's classes (`content/series/free-play.series.json`)
run 3 laps, SOLO and TRAFFIC one grid entry (`playerSlot: first`), RACE and RACE + TRAFFIC sixteen (`last`), and CHASE
and CHASE + TRAFFIC two (`chase: { "seconds": 3 }`, the player's entry in the first slot); their traffic is on lanes at
80 km/h (K, 2026-11-19), 11.6, 8.7 and 10.6 vehicles per kilometre for TRAFFIC, RACE + TRAFFIC and CHASE + TRAFFIC,
as OUTRUN A shows them (Stage LW-2's rule, taken again on the ring).
Admission checks each document once, from the build's files or the delivery manifest alike, against the delivered course
IDs, the vehicle catalog, the screen pictures and the tracks. A course may be run by several classes of one or several
series. A class is admitted against its compiled course: `laps` within `maxLaps`, every entry's slot within the slots
its field uses of the grid it starts from (the bike grid when every entry is a bike and the course has one), no bike
among the candidate vehicles of a field that is not all bikes on a course with a bike grid (below, [Measured
products](#measured-products)), every appearing entry having its place in its first stage for its vehicle
(`appearancePlace`, [Race time and events](#race-time-and-events)), and rank limits naming
checkpoint or FINISH gates of that course with N an integer from 1 to below the field size (the number of entries). The
build admits every run the selection offers as run assembly admits a request (`classOnCourse`, `admitSeriesClass`,
`compileRunConfiguration`): each class on each course it offers (its own, or every course), with each vehicle it offers
(`classVehicles`: its candidates, or every vehicle standing on a grid) in each color the player may choose, in RACE
and, on a class of its own courses, TIME ATTACK; a run admits the run it drives. The measured products serve the same
set: each class on each course with every vehicle it offers there.

The game's own series are one series a way of playing (K, 2026-12-19; [Product](product.md#the-games-own-series)),
each named by it, its ID the name in lower case. The first product series is CLUBMAN; its
document holds its classes, with their fields. It has the title track
`placeholder-one` until K delivers its own. CLUBMAN runs TSUKUBA in PRODUCTION 750 (VFR750R),
GTI CUP (GOLF GTI 16V) and 911 CUP (911 TURBO 3.3), 5 laps each with a margin of 1.35, without traffic or rank limits: sixteen grid entries of the
class's vehicle in its four colors in turn, the player last.

GHOST RIDERS (`ghost-riders`) is the game's own series too, not an ARCADE TRIBUTE:
one class, SUPERBIKES (ID `turbo-outrun`), on the roads of four originals (K, 2026-12-19): TURBO OUTRUN SECTION 1 to
4, OUTRUN A, B, C LEFT, C RIGHT, D and E, TOP SPEED A to D and CHASE H.Q. 1 to 5, in that order, each run once without
rank limits on its road's racing lines (`racingLines: borrowed`; K, 2026-12-02), without a clock (K, 2026-12-20: places alone, as CANNONBALL;
`timeMargin: null`), so its bikes have no reference times. Its sixteen entries are road
motorcycles, four each of the GSX-R750 of 1985, the GPZ900R, the GSX1100S KATANA and the VFR750R (K, 2026-12-02: the
VMAX1200 of 1985 left out), the four in turn from the front of the bike grid (`playerSlot: last`), each vehicle's
entries in its sprite set's four colors in order; the player rides any of the four, taking the rearmost entry of its
bike, in its own chosen color, and the other fifteen are its rivals. Its traffic is one group in the lanes, each road's own: its
original's ARCADE TRIBUTE lane vehicles, of equal weight, at 6.5 to 20.9 a kilometre by road
(Stage LW-2's rule, taken again on the ring) and up to 90 km/h; nothing drives the racing line. It
stands on its own picture (K, 2026-12-20) and plays TURBO OUTRUN's title track.
The bikes and their numbers and the density are for now.

CANNONBALL (`cannonball`; K, 2026-12-02/03 and 2026-12-19) is the game's own series of sixteen sports cars of the
1980s, one of each, across the open road: its one class, SPORTS CARS (ID `sports-cars`), runs TURBO OUTRUN SECTION 1
to 4, then TOP SPEED A to D, each once without a clock or rank limits (places alone, `timeMargin: null`), on its
road's racing lines (`borrowed`). Its sixteen entries, one a vehicle in its listing's own color, stand on the grid by
power to weight, the lowest in front (the curve's peak power over the mass: the FIREBIRD TRANS AM, RX-7 TURBO II,
CORVETTE C4, 300ZX TURBO, SUPRA TURBO, CORVETTE C3, M3, TURBO ESPRIT, 928 S4, 911 TURBO, V8 VANTAGE, TESTAROSSA,
959, COUNTACH 5000 QV, GTO and F40); the player drives any of the sixteen, taking its car's entry to the rearmost slot
(`playerSlot: last`), and the other fifteen, in grid order, are its rivals. Its traffic is each road's ARCADE TRIBUTE
lane group, its vehicles and 90 km/h, at 1.9 to 8.5 a kilometre by road (Stage LW-2's rule, taken again on the ring); its racing-line traffic is left out. It stands on a provisional
picture, TURBO OUTRUN's drawn again under its name, and plays TURBO OUTRUN's title track.

SIDEWAYS (`sideways`) is the game's own series in which every car drifts: its one class, DRIFT SPEC (ID
`drift`), runs TSUKUBA, then POLE POSITION II FUJI, TEST, SUZUKA and SEASIDE (K, 2026-12-19), 3 laps without a clock or rank limits, eight DRIFT SPEC cars on the grid (the RX-7, the 300ZX
and the Supra in turn), the player last. It borrows the racing lines and stands on a provisional picture, CLUBMAN's drawn again under its name (K, 2026-12-20).

SUNDAY DRIVERS (`sunday-drivers`; K, 2026-12-19) is the game's own series of an everyday car among
traffic that drifts in earnest: its one class, FAMILY CARS (ID `family-cars`), runs OUTRUN A, B, C LEFT, C RIGHT, D and
E, one run each on their racing lines (`borrowed`), timed as OUTRUN's (a margin of 1.35, A without a clock), without
rank limits. The player drives the VOLKSWAGEN BEETLE 1500 of 1968, the NOVA of 1975 or the LTD COUNTRY SQUIRE of 1979,
alone: its one entry names no vehicle, the player's own in its own color, in the grid's first slot (`own`). Its
traffic is OUTRUN's lane cars at 11 to 12.6 a kilometre by road, on the racing line (K, 2026-12-20: the
traffic may aim at the racing line too, which is simpler than its lanes) at full speed (no traffic speed; K,
2026-12-20: every one of them flat out, drifting), every vehicle in its DRIFT SPEC (the BEETLE, C3, CARGO, E30, SJ410,
W123 and MORRIS DRIFT SPEC), which drift as their drivers drive the line; OUTRUN's racing-line traffic is left out. It stands on its own picture (K, 2026-12-21) and plays OUTRUN's title track.

ARCADE TRIBUTE - POLE POSITION II is delivered too (K, 2026-11-09), to try an ARCADE TRIBUTE's play before the card UI
is updated. An ARCADE TRIBUTE series has one class, titled as its courses' official names begin (POLE POSITION II, its
courses POLE POSITION II FUJI and the others; K, 2026-11-11: names are written in full; K, 2026-12-19). It plays its reference game's race without the qualifying lap, which is not made for now: FUJI, TEST,
SUZUKA and SEASIDE, in the reference game's order, 4 laps each (the original's factory setting) with a margin of 1.35,
without rank limits. Its field is the original's eight, every car the McLaren M23 ARCADE SPEC (K, 2026-11-16): seven
rivals driving the racing line in its four liveries in turn, ahead of the player, who starts last in its entry's
WHITE/BLUE (`fixedColors`). The cars the player laps are traffic: M23 ARCADE SPECs at 1 to 2.9 a kilometre by course (Stage LW-2's rule, taken again on the ring), driving their lanes at up to 150 km/h and
slowing for the corners as every driver does. Until POLE POSITION II's product courses are made, its classes run the
original courses ([Words](NEXT.md#words)). Its title track is K's recording. The density and
the margin are provisional, to be set by driving it.

ARCADE TRIBUTE - ENDURO RACER is delivered on the same terms (K, 2026-11-10), on its original course until its product
course is made. Its one class, ENDURO RACER, is one run of the five stages without a clock (`timeMargin: null`), since
the drivers do not avoid the rocks and logs on the road and its reference run is recovered from them. It is ridden on
the Honda XR600R of 1985 (K, 2026-11-18; [Road
motorcycles](road-bikes.md#honda-xr600r-of-1985-sources-versus-authored)): its field is the original's five XR600Rs on
the bike grid, the player in the middle (`playerSlot: first`, the original's own place) in the machine's own RED/YELLOW
(`fixedColors`) and four rivals on either side, in BLUE/WHITE, WHITE/RED, YELLOW/BLUE and BLACK/LIME from the grid's
first slot. The riders and cars the player passes are traffic of two groups (K, 2026-12-01): Wranglers of 1987 in their
lanes at 0.2 a kilometre, and XR600Rs driven hard on the racing line at 0.7 a kilometre (Stage LW-2), both at up to 100 km/h, the
former 2 a kilometre of XR600Rs and Wranglers weighing 3 and 1 in the same shares. The values are provisional.

ARCADE TRIBUTE - SUPER HANG-ON is delivered on the same terms too (K, 2026-11-10), on its original courses: AFRICA,
ASIA, AMERICA and EUROPE, in the original's order, each one run of its stages with a margin of 1.35, without rank
limits. It is a one-make of the Honda NSR500 of 1984 (K, 2026-11-18; [Racing vehicles](racing-vehicles.md)): its
field is the original's eight NSR500s, the player last, in the bike grid's rearmost slot, in the machine's own RED/BLUE
(`fixedColors`), with the original's seven rivals in front of it in its seven other liveries, YELLOW/BLACK,
GREEN/YELLOW, BLACK/RED, SKY/PINK, NAVY/ORANGE, LIME/PURPLE and WHITE/GREEN from the front; and the riders the player
passes are traffic of one group, NSR500s driven hard on the racing line (`path: line`) in any of its liveries, at 0.2
to 2.1 a kilometre by course (Stage LW-2's rule, taken again on the ring) and up to 150 km/h (provisional). The original's turbo is not made.

ARCADE TRIBUTE - OUTRUN is delivered on the same terms (K, 2026-11-10), on its original roads A, B, C LEFT, C RIGHT, D
and E, each one run. The player drives the TESTAROSSA alone, in ROSSO CORSA, from the grid's first slot (`own`), without
rivals. Its traffic is of two groups, after the original's (K, 2026-12-01). In the lanes, seven vehicles of equal
weight: the Beetle 1500 of 1968, the Corvette Stingray of 1970, the Cargo CF6000 of 1986, the 325i Convertible of 1987,
the SJ 410 Pick-up of 1983, the 240D of 1977 and the Morris 850 of 1960, at 8.8 to 10.9 a kilometre by road (Stage
LW-2's rule, taken again on the ring) and up to 90 km/h; on the racing line, European sports cars driven hard, the 911 Turbo 3.3 of 1986 and the M3 of
1987 (K, 2026-12-03), of equal weight, at 0.5 to 2.3 a kilometre by road and up to 150 km/h. The
GOLF GTI 16V, the F-150 of 1975, the Nova of 1975 and the Econoline E-150 of 1983 left it, and the 928 S of 1984 has
gone from the catalog (K, 2026-11-24, 2026-11-30 and 2026-12-01). The densities and speeds are for now. B to E have a
margin of 1.35; A has no clock for now, since its reference run ends off the pavement past its GOAL. The reference runs recover 9 to 16 times a road, so the clocks are generous until the driving is
mended.

ARCADE TRIBUTE - TOP SPEED is delivered on OUTRUN's terms (K, 2026-11-27), on its original roads A to D, each one run
without a clock. The player drives the RX-7 Turbo II of 1987 alone, in SUNRISE RED (`fixedColors`), from the grid's
first slot (`own`), without rivals; the original's nitro is not made. Its traffic is of two groups (K, 2026-12-01). In
the lanes, US vehicles alone, seven of equal weight: the Nova of 1975, the F-150 of 1975, the Wrangler of 1987, the LTD
Country Squire of 1979, the Econoline E-150 of 1983, the F-700 of 1980 and the Sedan deVille of 1980, at 13.3 to 14.1 a
kilometre by road (Stage LW-2's rule, taken again on the ring) and up to 90 km/h; on the racing line, Japanese sports cars driven hard, the 300ZX Turbo
of 1984 and the Supra Turbo of 1987, of equal weight, at 1.5 to 2.3 a kilometre by road and up to 150 km/h. The 325i Convertible of 1987 and the 240D of 1977 left it
(K, 2026-12-01). The densities and speeds are OUTRUN's, for now.

ARCADE TRIBUTE - CHASE H.Q. is made for now, provisional (K, 2026-11-27 and 2026-11-28), of CHASE classes alone and
nothing new: STAGE 1 to 5, the roads [the product](product.md#arcade-tribute) names,
each one run without a clock or rank limits. The player drives the 928 S4 of 1987, in BLACK (`fixedColors`), from the
grid's first slot, and each stage's car passes it from behind as every CHASE's rival does, GO coming 3 seconds after it
passes in every class for now (`chase: { "seconds": 3 }`; K, 2026-11-28, each class's to be set): the Turbo Esprit of
1984 in MONACO WHITE, the Countach 5000 QV of 1985 in GIALLO FLY, the 911 Turbo 3.3 of 1986 in SILVER, the GTO of 1984
in H.Q. BLUE and the 928 S4 of 1987 in GUARDS RED (K, 2026-11-24: the player's own car in red; K's choice, not a reading
of the original). It is won by being ahead of the car at the goal. Its traffic is one group, in the lanes, for now six
vehicles of equal weight: the F-150 of 1975, the Nova of 1975 (K, 2026-11-26 and 2026-11-28), the LTD Country Squire of
1979, a woodgrain family wagon (K, 2026-11-30), the Econoline E-150 of 1983, the F-700 of 1980 and the Sedan deVille of
1980 (K, 2026-12-01), at 9.4 to 12.4 a kilometre by stage (Stage LW-2's rule, taken again on the ring) and up to 90 km/h; none drives the racing line. The original's clock, its time
extensions, turbo, beacon and siren, and stopping the car by ramming are not made.

ARCADE TRIBUTE - TURBO OUTRUN is delivered on the same terms (K, 2026-11-10), on its original SECTION 1 to 4, each one
run with a margin of 1.35. The player drives the F40, in ROSSO CORSA, beside its one rival, the Porsche 959 of 1987 in
GRAND PRIX WHITE (K's choice of the original's Porsche, 2026-11-19), both on the grid's first two slots (`own`). Its
traffic is of two groups (K, 2026-12-01). In the lanes, seven vehicles of equal weight: the Nova of 1975, the Morris 850
of 1960, the Wrangler of 1987, the 911 Turbo 3.3 of 1986, the Cargo CF6000 of 1986, the F-150 of 1975 and the Beetle
1500 of 1968, at 9 to 11.4 a kilometre by section (Stage LW-2's rule, taken again on the ring) and up to 90 km/h; on the racing line, US sports
cars driven hard, the Corvette C4 of 1984 (K, 2026-12-01) and the Firebird Trans Am of 1979, of equal weight, at 0.2 to
1.2 a kilometre by section and up to 150 km/h. The
densities and speeds are for now. The police Nova of 1975 is to chase the player (K, 2026-12-01); no vehicle chases the
player in main, and the rules of a chasing car are not designed. The F40's reference runs recover 4 to 10 times a section.

ARCADE TRIBUTE - FINAL LAP 2 is delivered on the same terms (K, 2026-11-10), on its original JAPAN, MONACO, ITALY and
USA, 4 laps each with a margin of 1.35, without rank limits. The player drives the MP4/4, for now, from the last of
eight slots, with seven rivals in front of it, FERRARI 640s and MP4/4s in turn; the cars the player laps are
traffic LOTUS 79 ARCADE SPECs of `path: line`, at 2.1 to 3.9 a kilometre by course (Stage LW-2's rule, taken again on the ring) and up to 150 km/h
(provisional).

ARCADE TRIBUTE - CISCO HEAT is not made yet; K's decisions of 2026-12-01 for it: the player drives the police 300ZX
Turbo of 1984 or the police Sedan deVille of 1980, its rivals are police cars of the same two, and so is its traffic,
of one group, on the racing line; no traffic drives the lanes. Cars stand parked on its streets: the Firebird Trans Am
of 1979, the LTD Country Squire of 1979, the Econoline E-150 of 1983, the F-700 of 1980, the 240D of 1977 and the Sedan
deVille of 1980. Nothing places a parked car yet, and its rules are not designed.

RENDEZVOUS (`rendezvous`) is the game's own series, no ARCADE TRIBUTE: roads fork and join without end, a rival met
where two roads join drives with the player until a fork parts them, and all of them drive the last stage together.
Its one class, SUPERCARS (ID `outrun`), runs [OUTRUN's six roads](outrun-road-data.md#outruns-roads) themselves, on
their racing lines (`borrowed`), from COCONUT BEACH's GO (K, 2026-12-07), one run each, timed as OUTRUN's: B to E with
a margin of 1.35, A without a clock. The player drives the TESTAROSSA in ROSSO CORSA from the grid's first slot
(`own`). Each of stages 1 to 4 has its rival, in its own color, from that stage to the next: the Turbo Esprit of 1984,
the 911 Turbo 3.3 of 1986, the Countach 5000 QV of 1985 and the GTO of 1984, each appearing on the road 8 m/s faster
than the player ([Race time and events](#race-time-and-events)). Stage 1's appears on COCONUT BEACH's right road, lane
e, 1180 m into the Section, 50 m ahead of the player, 68 m before the median closes (1248 m in), and so
is seen ahead on that road before the roads become one (K, 2026-12-08). Each later one appears where its stage's road
comes in, 50 m ahead of the player, in the fork Section on the side the road comes in by (`*-left-2` or `*-right-2`,
362), on the road coming in's centre lane, h or k, where that lane, widening from nothing, first holds it (53 to 55 m
into the Section), and is seen ahead of the player joining its road before the roads become
one, about 120 m in (K, 2026-12-07). Stages 1 to 3's rivals part at their stage's fork, whichever of it and the player
passes there first: first, it turns into the road not taken and is seen to go off along its picture (K, 2026-12-02);
second, it leaves the run there. The GTO drives on from stage 4 to the GOAL (K, 2026-12-08). At stage 5's head the
other three come back by the same rule, written as three more entries of the same vehicles, from STAGE 5 to the GOAL:
one behind another on the road coming in's centre lane at the car grid's 12 m, from the front the Countach, the 911
Turbo and the Turbo Esprit (74, 62 and 50 m ahead of the player), each appearing as its place first holds it, and they
drive to the goal with the GTO. On every road each rival of stages 1 to 4, named by its vehicle, says a line as it
joins (K, 2026-12-07) and, at its stage's fork, one where it passes there first and another where the player does (K,
2026-12-08), the GTO's at each fork it goes on at (`onward`) and the others' at the fork they leave at, the first of
their last stage (`fork`): the Turbo Esprit "Hey there! Mind if I tag along?", "This is me. Better luck next time,
mate!" and "Fair play, mate. You had me there."; the 911 Turbo "Nice car. Let's see what it can do.", "Good drive. Not
quite enough, though." and "Impressive. Until next time."; the Countach "Ciao, bello! Room for one more?",
"Arrivederci! Don't miss me too much!" and "Mamma mia, you're fast! Arrivederci!"; the GTO, which drives on from its
fork, "Some roads are too good to drive alone.", "Same way? Then follow me into the sun." and "Going my way? Lead on,
I'm right behind.". At stage 5, which ends at the GOAL with no fork, the Countach's entry alone says one, as it joins,
as ALL: "Miss us?". Its traffic is one group, in the lanes, at 10.7 to 13.2 a kilometre by road (Stage LW-2's rule, taken again on the ring) and up to
90 km/h: OUTRUN's seven cars weighing 3 each and, for European motorcycles on its roads (K, 2026-12-01), the PX 200 E
Arcobaleno, the R 80 G/S Paris-Dakar and the CB900F of 1981 weighing 1 each, one vehicle in eight a motorcycle; none
drives the racing line. It stands on its own picture (K, 2026-12-20) and plays OUTRUN's title track for
now.

Its second class, SPORTS CARS (ID `top-speed`, K 2026-12-20), runs
[TOP SPEED A to D REJOINED](top-speed-road-data.md#top-speed-rejoined), whose four roads meet just after GO, part at
each fork and merge again before each CHECK POINT, with no clock, by one rule (K, 2026-12-21: at a fork always
goodbye, at a merge always hello): four cars drive A to D, one each, every rival running its own course's road
([Series documents](#series-documents)). The player drives TOP SPEED's RX-7 Turbo II of 1987 in SUNRISE RED from the
grid's first slot (`own`), alone at GO. TOP SPEED is American, so are its rivals, who drive the other three courses in
their order, A to D: the Corvette C3 of 1970 in DAYTONA YELLOW the first, the Corvette C4 of 1984 in WHITE the second
and the Firebird Trans Am of 1979 in STARLIGHT BLACK the third (on A: B, C and D). So every fork parts the player from
the rivals whose road goes the other way, and every merge brings them back on its own lanes, all four driving stage 5
to the GOAL. Each says a line as it comes in and, as it leaves, one where it passes the fork first and another where
the player does: the C3 "Howdy, partner! Mind the company?", "Trail splits here, partner. Adios!" and "Easy there,
cowboy. Till the next merge."; the C4 "Coming through! Room for one more?", "Splitting off. See you down the line!" and
"You lead, I turn. See you at the merge."; the Trans Am "Hey, rotary! Let's see what you got.", "My road goes this
way. Catch ya later!" and "Not bad, rotary. See ya at the merge!". Its traffic is ARCADE TRIBUTE - TOP SPEED's lane
group on the same road.

## Front end selection document

`content/front-end/selection.json` is the one `superoutride.front-end-selection` version 4 document (manifest kind
`front-end`, ID `selection`): what the selection offers beyond the series documents, in its order (K, 2026-11-09).

```text
FrontEndSelection {
  format: "superoutride.front-end-selection", version: 4,
  series: [{id, music, title, description, image}]
}
```

`series` are SELECT SERIES' series in order, ARCADE TRIBUTE's in the reference games' order and the game's own after
them (K, 2026-11-09), in K's order of the ways of playing: RENDEZVOUS, GHOST RIDERS, CANNONBALL, SUNDAY DRIVERS, SIDEWAYS
and CLUBMAN, then FREE PLAY. The reference games' order is that of their first arcade operation in Japan (K, 2026-11-18):
POLE POSITION II (1983), ENDURO RACER and OUTRUN (July and September 1986), WEC LE MANS 24 (1986, after OUTRUN until
its month is confirmed), SUPER HANG-ON, TOP SPEED and CONTINENTAL
CIRCUS (1987), CHASE H.Q. (1988), TURBO OUTRUN and BIG RUN (February and autumn 1989), FINAL LAP 2 and CISCO HEAT
(August and October 1990); the [course texts](#course-texts) and the series' title tracks' `selectionOrder` follow it.
Each series is listed by its series ID. `music`, `title`, `description` and `image` are null for a series with a
document, which holds them, and for one without a document yet name what its document will hold: a delivered track,
its title, its description and its picture, the [screen picture](image-assets.md#screen-pictures) of that name, 40×30
tiles and opaque, as a series document's `image` (`seriesImage`); `image` null there is no picture yet, and the series
is passed over until it names one (the build reports how many are). A series shows the picture its definition names
and no other: its document's, else its entry's. SELECT SERIES shows a series without a document and denies its
CONFIRM. Every series document but a DEV one is listed, and no DEV one is: with `dev=1` every DEV series follows the
list, in document order. FREE PLAY lists its courses in the
[course index's](#course-index) order, apart from any series (K, 2026-11-11). Admission checks the document once,
against the series, the screen pictures and the tracks, from the build's file or the delivery manifest alike.

## Run and reference timing

### Run setup

RACE resolves its class: one of the class's vehicle candidates, its entries and laps and the
checkpoint clock. The player takes the rearmost grid entry of its vehicle in grid order: with `own` it stands in
that entry's slot and every other grid entry in its own; with `last` it stands in the rearmost of the grid entries'
slots and the other grid entries, in order, take the slots in front; with `first` it stands in the frontmost and they
take the slots behind. Each other entry is a rival with its own
vehicle, color and stage interval; one appearing on the road has no slot. The player's color, in RACE
and TIME ATTACK alike, is its entry's when the class fixes colors, otherwise the player's chosen color (the
player record's color for the vehicle when its sprite set declares it), otherwise the vehicle's default color. A
class of any course or vehicle (FREE PLAY's) is first put on its course with the player's vehicle (`classOnCourse`).
Only a vehicle that stands on a grid, no longer and no wider than its form's grid body (`GRID_BODIES`: a car
6 × 2.15 m, a bike 2.4 × 0.9 m, K, 2026-12-02; [the grid](original-road-data.md#the-grid)), is a class's: series
admission refuses a class whose candidates or entries name another (its traffic may), FREE PLAY's SELECT VEHICLE offers
no other, and a run of a class of any vehicle in another (a URL's) is refused. The F-700 of 1980 and the Cargo CF6000
of 1986 stand on no grid.
TIME ATTACK resolves one of its class's vehicle candidates on the class's course; the player runs alone, without
rivals, traffic or clock. On a LINEAR
course it runs the class's laps to a finish; on a CIRCUIT it has no lap count (`lapCount` null): a run without
a finish, whose finish lines count laps and never finish it ([race time and events](#race-time-and-events)). One admission,
`compileRunConfiguration`, derives these rules from a request and checks it against the course, its class on that
course and the vehicle catalog; every run has a class. RACE takes its class's traffic, and TIME ATTACK has none.
Traffic is null or one or two traffic groups, at most one of each path (K, 2026-12-01: the ordinary traffic in its
lanes and the cars the player laps on the racing line), each `{density, path, vehicles, speedKilometersPerHour}`, which
series admission checks: a density in vehicles per kilometre in (0, 40] (`RUN_RULE_LIMITS.trafficDensity`), the path its
vehicles drive (`lane`, a lane's centre, or `line`, the racing line), at least one vehicle `{vehicle, weight}` with
unique vehicle IDs, each weight an integer from 1 to 100 (`RUN_RULE_LIMITS.trafficWeight`, K, 2026-11-10: a class sets
how often each traffic vehicle comes), and the group's one
traffic speed in km/h in (0, 864] (`MAXIMUM_VEHICLE_SPEED` in km/h), or null for none, each vehicle driving to its own
top speed (K, 2026-12-20: SUNDAY DRIVERS' traffic at full speed). A vehicle may be a candidate of both groups. Run
resolution converts each group's speed to m/s once
(÷ `KILOMETERS_PER_HOUR_PER_METER_PER_SECOND`, 3.6), resolves each traffic vehicle's run vehicle and compiles its driver
once per group: the traffic role's utilization with that speed as its speed cap ([Driver roles](#driver-roles)), so a vehicle
whose own speed cap is lower keeps its own, and without a traffic speed its own speed cap alone; curve speeds and following are any driver's. On an untimed course, run
resolution rejects RACE; a RACE clock without its delivered time budgets fails. Unsupported course/vehicle/grid/lap
combinations fail before activation. A run binds immutable course, entries, lap target, start speed and timing
references. Its entries list the player first, then the rivals: each has a stable ID (`PLAYER`, then `RIVAL_01`,
`RIVAL_02`, …), its grid slot and its run vehicle (vehicle calibration and protection settings). TIME ATTACK stands
the player alone in the first slot of the grid its vehicle starts from (`aloneClass`). An entry without a color (a
class of any vehicle's) takes one the run seed draws among its vehicle's colors: a seeded shuffle of the colors other
than the player's, reused in the same order only after every one has been drawn, so the player's color is drawn only
when its vehicle has no other. Each rival drives its own vehicle by the rival role. Each entry also carries its color.
Resolving a run with rivals requires every rival's run vehicle; a missing one is a `RangeError`, never the player's
vehicle. What a run needs is decided with its entries (`runDemand`): every other vehicle that may drive in it (class
entries in RACE, traffic candidates and its course's [crossing cars](#crossing-cars)) and the clock's time budgets; the
browser loads exactly these. Resolving a run on a course with crossing cars requires their run vehicles, as reference
runs do too, and refuses a crossing whose palette its vehicle's sprite set does not declare (`RangeError`).
The start speed is a resolved run setting: every competitor spawns at its grid slot moving at it along the
road tangent. It is finite and may be negative; product runs and reference runs use 0. The run seed is a
32-bit unsigned integer that run resolution takes with the configuration and checks; traffic derives from it. The
browser picks a new seed for every run assembly ([Browser](browser.md#display-and-scheduling)); reference runs use 0,
and scenarios and tests fix theirs. The race builds each
competitor's mechanics and each rival's driver from its entry's vehicle; the player's composition supplies input only.
A course need not leave every vehicle room to stop past its FINISH (K, 2026-10-24): the road's end is a course limit
across the road ([Barrier lines](#barrier-lines)), which holds a vehicle that cannot stop before it.
A circuit FINISH is not a terminal stopping point.

A run's start begins a standing run. PAUSE/hidden-page time consumes no simulation time. GOAL, GAME OVER or ENDED
stops judging and the race clock, preserving final rank and precise event time; the vehicles and traffic keep moving
([race time and events](#race-time-and-events)).
Recovery consumes simulation time and grants no crossing credit. Results are run-local.

### Reference times and clock

The authoring core owns reference generation, its policy and report-to-budget admission
([`reference-run.ts`](../tools/authoring/reference-run.ts), [`procedure.ts`](../tools/authoring/procedure.ts)); `npm run measure` runs it. The product
reads completed racing lines and time budgets and owns live run driving policy.
The measurement tool's continuous reference runs are each a RACE of a class of its own, the vehicle alone without
rivals, traffic or clock, from the last slot of the grid its vehicle starts from: product physics and finite routes/laps, with the
standard driver alone, waiting at full throttle through READY, and no clock. It drives by its own plan along the
racing line (`racingLinePath`), without the race's sightings of other vehicles and standing objects, so that a run's
path is the racing line's whatever stands on it. Each successful run records the
race's event stream for the player ([race time and events](#race-time-and-events)): ordered crossings with their race
times, including within-step fractions. Reading a report derives the order and laps a run must record from the race's
own lines: it builds the planned route's Route and reads its `RouteCrossSections` race lines through the completing
FINISH. Wrong-route choice, timeout or incomplete FINISH invalidates a timing product. A recovery does not: the run goes
on, its times include the recovery, and the measurement reports each course and vehicle's recoveries. Maximum-lap runs
supply their actual prefixes; starting and later-lap arrival classes remain distinct.

Identity includes course/compiler, vehicle/calibration/protection, driver policy, fixed step, start
and seed inputs. A document's identity is the SHA-256 of its delivered bytes: its manifest digest in
delivery, and in the build the digest of the bytes the build delivers (each catalog source carries it).
The vehicle digest (`runVehicleSha256`) is, like the course's, what runs read of the vehicle: the `dataDigest` of its
compiled mechanics, the compiled driving and the two facts of its listing a race reads, its form (which grid it starts
from) and its contact response. Its pictures, sound, names and other listing facts are not part of it. The materials
it drives on belong to the course's identity. A DEV-tuned driving
definition is not delivered and has no identity, so a run rebuilt by DEV tuning uses no time
budgets ([Browser](browser.md#dev-controls)). This digest is saved with each measured product and is independently
recomputed by build and browser budget admission; both reject products carrying an old digest.
Each procedure that produces a measured product has one record, its name, version and the values that decide its
results, and one identity: the SHA-256 of the record's JSON ([procedure](../tools/authoring/procedure.ts)), as the course
compiler's record is part of a course build identity. A code change that changes a procedure's results raises that
procedure's version. The reference run (`REFERENCE_RUN`,
`superoutride.reference-driving` version 13) records the race's fixed step, the run seed and the driver policy
`PLANNED_DRIVER` the standard driver drives by (its utilization is the driving definition's, part of each vehicle's
digest); its identity is that of the
record with the racing line procedure's record (`racingLine`), whose lines it drives. Authored values belong to the per-vehicle digest, so editing one vehicle does not invalidate unchanged
vehicles' products. The saved measured products, report admission and the traces (`superoutride.reference-run`
version 5) record these identities as `procedureSha256`; the reference run's record is in its trace
(`npm run measure -- trace`). For a budget state, reference duration is the maximum upcoming interval among
continuous histories sharing that state and its legal next checkpoint/finish alternatives.

```text
budgetMs(state) = ceil(1000*timeMargin(class)*referenceSeconds(state))
```

Reference times are keyed by course, vehicle and route state, and time budgets by class as well, through its margin.
Each delivered reference-times file (`superoutride.course-reference-times` version 1: `courseBuildSha256`,
`vehicleSha256`, `initialSeconds` and `after`, in seconds before any margin) belongs to one course and vehicle
(`<course>/<vehicle>`), and each of its values belongs to one route state, a gate and lap. A value is the longest legal
upcoming interval from that state along the course's route. A timed run admits its course's file for its vehicle
(`readCourseTimeBudgets`) and derives each budget
with its class's margin as above, so every class running that course and vehicle reads the same file.

The margin and duration are positive finite values. START receives the initial budget. Each newly
earned non-finish checkpoint adds the next budget once, carrying unused time without a cap. FINISH
adds none. Precise event times determine ordering; awarded budgets alone round to integer milliseconds.
All consecutive gates crossed in one step retain their race times. Earlier expiry ends the
run; a valid checkpoint or FINISH wins an exact expiry tie ([race time and events](#race-time-and-events)). Rejected late crossings earn no line or lap credit.

### Measured products

The measurement tool (`npm run measure`, [Development](development.md#course-commands)) saves the measured products
under `content/` in the saved JSON layout; nothing else writes them, and they hold no run traces. Each course a class with a clock
runs has `content/reference-times/<course>.json`, and every course has its [racing lines](#racing-lines), `content/racing-lines/<course>.json`.
The catalog's engine loudness, `content/engine-loudness/default.json`, is the one measured product of no course; its
procedure, format and identities are [Audio](audio.md#engine-loudness)'s.

A reference run depends on the course, the vehicle and the procedure alone: it drives the course's `maxLaps` and a
Run reads the laps it runs, so no series or class value enters it, and classes running the same course and
vehicle share one measurement. It starts, alone, from the last slot of the grid its vehicle starts from: a bike's from
the course's bike grid, when it has one. A class whose player could start from the other grid (a bike candidate in a
field with a car, on a course with a bike grid) would need a second measurement, so series admission refuses it and the
grid needs no place in the identities. A class whose player starts from another slot shares that measurement until a
reference run starts from its class's player's slot ([Series values](NEXT.md#series-values)). Reference times
(`superoutride.reference-times` version 4) have `courseBuildSha256`, `procedureSha256` (the reference run's identity),
`crossings` (`{vehicleId, vehicleSha256}` of each vehicle the course's crossings drive, once each in course order:
every reference run meets them) and `vehicles`: one entry per vehicle some class runs on the course, each once, in catalog order. An entry
has `vehicleId`, `vehicleSha256`, `initialSeconds` (the longest interval from START to the first gate), `after` (for
each budget landmark in the course's order, `[gate, seconds]` with one longest next interval per lap, as a time
reference times' `after`). The
times are seconds before any class margin, as the reference runs measured them, and are delivered so; only a
Run's budget rounds, once, after its margin is applied.

A saved product is current while the identities it records, of everything its measurement read, equal the current
ones: the course build, each run vehicle (the crossing cars' included) and the procedure (the engine loudness: its own
sources and procedure). One reader per product decides it, for the build and for the measurement plan alike
(`readSavedReferenceTimes`, `readSavedRacingLines`, `readEngineLoudness`): the plan measures again exactly what the
build would refuse, keeping each reference-times entry that is current on its own. Builds admit the saved products ([`compileContent`](../tools/authoring/compile-content.ts)) and derive the
delivered racing lines, reference times and schedules from them, each once. A saved product that is stale, absent or
owned by nothing measured, or reference times whose entries are not the vehicles the
classes run on that course, each once in catalog order with positive times (a measurement no class uses is stale), fail
with a `measurement_stale` diagnostic at the file and the stale field that names `npm run measure -- generate`; other
malformed values fail as any admitted document does. Changing a class's `timeMargin` changes only the series document
and needs no measurement. Tools that produce the measured products, or need none, compile the content without
them (`measured: false`).

Measurement is reproducible within one JavaScript engine. `Math.sin` and `Math.cos` differ between engines in their
last bits, so the saved products are written by the Node tool alone; the workbench measures with the same
implementation for its own build only, and never saves the result.

### Racing lines

A course's racing lines are a lateral `l(s)` for each Section, over the whole Section ([`racing-line.ts`](../tools/authoring/racing-line.ts)). Every vehicle drives the same lines. They depend on the
course and on the vehicles that time them, every vehicle a class of a series with its own lines (`racingLines: own`)
runs on the course (`racingLineVehicles`). A series that borrows them times none (K, 2026-12-02): its vehicles'
reference runs drive the lines the course's own series time. A course no class of such a series runs is timed by no
vehicle (K, 2026-10-23): its lines are the minimum-curvature lines, the only ones solved.

- **Shape.** For a length weight `λ` they minimise `J_λ = Σ m κ² + λ Σ len`. The first sum is the squared path
  curvature, measured as the planned driver reads a smooth path's curvature ([Drivers](#drivers)): at each station the
  heading change from the chord before it to the chord after it, between the world points of the line's laterals, over
  the two chords' mean length `m`, which also weights it. The second is the lines' length, the sum of their chords.
- **Choice of `λ`.** The lines are solved for each length weight of the procedure in turn, ascending from 0 (the
  minimum-curvature lines), each from the lines of the one before: 0 and four weights to a decade from 10⁻⁵ to 10⁻¹
  per square metre. These are author values: the length term weighs as much as the squared curvature of a turn of
  radius `1/√λ`, from 316 m, gentler than any turn that limits speed, to 3.2 m, tighter than any road, where the lines
  are all but the shortest. Each solution is timed by each timing vehicle's standard driver (the planned driver at the
  standard utilization, 0.90): its own speed plan along the lines, stepping from each node of the plan to the next at
  the speeds the plan allows (`plannedLineSeconds`, the plan's forward and backward passes, no second speed model),
  from rest at the last slot of the vehicle's grid. The time is the second lap on a CIRCUIT and the time to its
  FINISH on a LINEAR course. The weight whose summed time is least is chosen, the smaller on a
  tie.
- **Bounds.** The lines are solved for a vehicle 2 m wide on every course (K's constant, 2026-10-26): a line keeps
  half of it plus 0.3 m (1.3 m) from the edges of the road it drives and half of it plus 0.5 m (1.5 m) from a fixed
  body standing on that road, its footprint across the road. That road is the one the line's lane belongs to: the lane
  its Link leaves by (the centre lane at a terminal), or the road nearest that lane's centre where the lane has no
  width.
  A line runs straight from one station to the next, so a body between two stations bounds both. The bodies there
  leave gaps across the road, between its edges and their footprints; the line keeps to the gap widest less its
  margins, the leftmost of equals. A gap narrower than its two margins bounds the line to its middle; a road the bodies
  close fails the solve. A movable object is knocked aside and bounds no line.
- **Continuity.** Every seam has one lateral that the lines ending there and the lines beginning there share, in each
  Link's frame (its cut lane's centre on the next Section's centre lane's centre), and a CIRCUIT closes on itself.
  Curvature terms span each seam, so the slope carries across it; each Section's plan coordinates are its own frame, so
  a seam's term reads the next Section's points through the Link's rigid motion.
- **Solve.** The lines of the whole course graph are one sparse problem over the laterals at the schedule stations.
  Each pass linearises every term's residual `√m κ` at the current laterals (a point moves along its plan normal as its
  lateral changes) and solves the resulting box-constrained quadratic by a primal–dual interior-point method; each
  Newton step eliminates every line's inner laterals, a band of width two, leaving a small dense system over the laterals
  at and beside seams. Each chord's length enters the quadratic to second order: it is convex in the laterals, so its
  model adds a constant gradient and a positive semidefinite term on the chord's two laterals, within the band. The
  laterals then move toward that solution by the longest step of 1, 1/2, 1/4, … (at most 20 halvings) that lowers
  `J_λ`. The passes, at most 50, stop once one moves no lateral by more than the saved resolution (1 mm), or once no
  step lowers the total. The result is deterministic in Node.

Why not minimum curvature alone: the least-curvature line is the line of the highest cornering speed, which is what
a fast corner needs, but through a slow corner turning near 180°, such as TSUKUBA's hairpins, it keeps to the outer
edge, where the extra distance at low speed costs more time than the higher speed gains. Weighing curvature against
length is the classic compromise between the minimum-curvature and the shortest path (Braghin et al., "Race driver
model", Computers & Structures 2008), and choosing the weight by lap time makes it one weight's approximation of the
minimum-lap-time line. The minimum-lap-time line itself is an optimal control problem over the path and the speed
together (Kapania et al., "A sequential two-step algorithm for fast generation of vehicle racing trajectories",
2016, arXiv:1902.00606; van den Eshof et al., minimum time by sequential convex optimisation, 2025,
arXiv:2511.13522; Betz et al., "Autonomous vehicles on the edge: a survey on autonomous vehicle racing", 2022,
arXiv:2202.07008). It is not used: its optimisation needs a vehicle limits model whose gradients are continuous,
which the vehicle limits (drive by gear, each axle's friction circle) are not, so it would be a second model of the
same limits beside the one every driver plans with. Timing needs no gradient, so the one limits model times the lines.

The saved product (`superoutride.racing-line` version 3) has `courseBuildSha256`, `procedureSha256` (the racing line
procedure's identity, whose record holds the vehicle width and clearances, the length weights and the timing driver), `spacing` (the schedule spacing, 5 m), `lengthWeight` (the `λ` chosen), `vehicles`
(each timing vehicle in catalog order: its `vehicleId`, `vehicleSha256`, `seconds` on the lines and
`minimumCurvatureSeconds` on the lines of `λ = 0`, to the millisecond, so the product records what the choice gained)
and `lines`: for each Section in course order, its `section` and `laterals`, one at each of the Section's schedule
stations (every 5 m from its start, then its end), rounded to the millimetre. It is delivered as saved
(`racing-line`, by course ID). Admission (`readRacingLines`) checks the course identity, the spacing and one line of
the right length for every Section, and the shape of `lengthWeight` and `vehicles`; the build also checks the
procedure identity and that `vehicles` are the timing vehicles with their current identities, and a stale or absent
product fails it as any measured product does. Reference runs drive the lines, so the measurement tool measures a
course's reference times again whenever it solves its lines again. The admitted lines read a Section's lateral at a
native station, interpolated linearly between stations. A run admits its course's lines with its other measured
products; rivals, reference runs and the player's run driver drive them ([Drivers](#drivers)).

### Rival utilization

A rival drives at a utilization that follows the player: 0.85 level with the player, down to 0.70 as far ahead as
200 m and up to 0.98 as far behind, following that target with a time constant of 6 s; it drives its vehicle's whole
speed on a straight. RACE and FREE PLAY rivals drive alike, and no rival follows a schedule (K, 2026-11-12; the 200 m
and 6 s are provisional).

A rival's lead is its progress along the Route less the player's, the progress the standing ranks by, laps included:
positive ahead of the player. Its target utilization (`rivalTargetUtilization`) is the driving definition's
`roles.rival.utilization` at a lead of 0, `leastUtilization` at `spanMeters` ahead or farther and `mostUtilization` at
`spanMeters` behind or farther, linear between. Its utilization starts at `utilization`, on the grid and where it
appears on the road alike, and each running fixed step follows the target as a first-order lag with time constant
`responseSeconds`; after the run ends it holds. It reads the player's progress alone: nothing of the player's vehicle,
speed or input. Its speed cap is its own vehicle's whole speed cap, whatever its utilization. Each rival drives its own
driver, whose utilization the race sets each step; the plan reads it in steps of 0.01.

### Driver roles

Every planned driver drives in one of three roles (K, 2026-11-12), whose utilizations the driving definition's
`roles` holds:

| Role     | Path                        | Passes | Utilization                                                        | Speed cap                                          |
| -------- | --------------------------- | ------ | ------------------------------------------------------------------ | -------------------------------------------------- |
| Rival    | Racing line plus its offset | Yes    | Level 0.85, 0.70 to 0.98 ([Rival utilization](#rival-utilization)) | Its vehicle's whole speed                          |
| Standard | Racing line plus its offset | Yes    | 0.90                                                               | Its vehicle's whole speed                          |
| Traffic  | Its lane's centre           | No     | 0.75                                                               | The series' traffic speed (its vehicle's below it) |

The standard driver, at 0.90, drives the reference runs, the attract demo's player vehicle and the takeover after
GOAL (K, 2026-11-12), and the player's vehicle whenever a run advances without the player's input: it is the player's
run driver. Traffic of a series whose path is the racing line (SUPER HANG-ON's riders) drives the line instead of its
lane, as before. A role's path and passing follow from the role itself, in the race's composition; the table holds
only the utilizations. Run resolution compiles each entry vehicle's standard driver (the standard utilization at the
vehicle's speed cap) and each traffic candidate's driver once.

### Drivers

Every driver — rivals, traffic, reference runs, the attract demo and the player's run driver — is the planned
driver (`src/race/planned-driver.ts`): it plans its speed with its vehicle's limits
([Vehicle limits and planned control](#vehicle-limits-and-planned-control)) and drives by the planned control. A driver
is its vehicle's model and limits, a utilization, a speed cap, whether it passes and its driving style, grip or drift;
the utilization may change from one step to the next. Its style is its vehicle's (`vehicleDrivingStyle`): the drift
style ([Drift style](#drift-style)) on a DRIFT SPEC vehicle, the one whose tire's force falls past its peak (a sliding
ratio below 1), and the grip style on every other, so a drift driver drives only DRIFT SPEC vehicles and a grip driver
none (K, 2026-12-02). DRIFT EVALUATION ([Development](development.md#commands)) may drive either style on any vehicle. A grip driver steers by one rule,
`PLANNED_DRIVER.steering`: the centre reference with full input reaching the front tire's whole lateral force bound
(CENTER, 100 %). It also drives with wheel slip protection on both sides (TCS and MSR, and ABS), whatever its vehicle's
`wheelSlip`, which holds only while the player's input reaches the vehicle. A steering rule and wheel slip protection are
a driver's aids, not physics; the player and the planned drivers share the physics, and the utilization plans speed
alone. A grip driver catches no slide past the tire's peak: on a tire whose force falls there (a sliding ratio below 1), braking at the limit
in a corner, which protection bounds at the peak slip along the wheel alone, can take a wheel past it and spin the
vehicle. Its path is its lane's
centre: rivals and the player's run driver (the attract demo and the takeover after GOAL) drive the racing line,
the `LINE` lane, and traffic its lane. A driver of the line drives the line plus its path offset
([Path offsets](#path-offsets)), which starts as its lateral's offset from the line where it takes the line (its grid
slot, the lane an entry appearing on the road appears in, or where the player's run driver takes over). Occupancy, the
vehicle
ahead and stopping followers read the line plus its offset as they read any lane's centre. [Calibration](calibration.md) lists utilization values and states the utilization's meaning.

The speed plan reads a contiguous 5 m lattice ahead along the path, within the planning domain, up to the lookahead
(`lookahead`, 480 m). It reaches as far as its answers need, with the same answers as a plan over the whole lookahead:
first its stopping distance at its planning braking plus `reachMargin` (50 m), then twice as far, up to the lookahead,
until its speeds through the node the driver's input reads settle. They settle when, braked back from standstill at
the last node (the strongest constraint anything beyond could set), some node from that one on keeps its forward
speed: nothing beyond then reaches back past it, since the backward pass rises with the speed it brakes back from.
SLOW DOWN's plans read the whole lookahead. Each cell
reads the path's signed curvature: on the racing line, a smooth path, its own (its chord's heading change from the cell
before over their mean length); on a lane, the road's heading change along the cell over the path's chord, so a path at
a steady lateral turns with the road and a change of lane adds none. Each also reads the profile's grade angle `θ` and vertical curvature
`kv` (positive in a sag) over the cell, and the grip factor and rolling resistance of the material under the path at
the cell's start (no material: no grip). While the vehicle is more than `offPathMetres` (1 m) off its path, the cells
within `offPathSeconds` (3 s) of its speed, at least `offPathLeast` (30 m), are planned on the lesser grip of that
surface and the surface at the path plus its offset, where it actually drives. Its cornering speed is the fastest speed
whose lateral demand lies within the lateral limit at the planned utilization (the driver's utilization, read in steps
of `utilizationResolution`, 0.01) and below the speed cap; the drive and braking limits keep each axle's lateral the
cell asks for. A driver's utilization is the fraction of its tires' limits it plans to use, with no other factor: at 1
the plan corners at the limit itself (K, 2026-11-12). The steering rule's full input reaches the front tire's whole
bound (100 %), so the utilization's remaining share of the limit is left for closing the path-following error. The load factor `n(v) = cos θ + v²·kv/g` enters every limit. The workspace caches a cell's geometry
by road, path and interval (a path whose content changes is a new path: a change of lane or offset), and a plan's
cornering speeds cache a cell's cornering speed by everything it is computed from: the driver's limits, planned
utilization, speed cap and drift values, and the cell's corner inputs (curvature, grade, vertical curvature, planned
grip and rolling resistance), written by one function for the key and the computation alike, so a plan's speed at a
place never depends on what its workspace read before, and plans of several utilizations over one workspace's cells
keep their own ([SLOW DOWN](browser.md#slow-down)). Each plan
runs two passes over the cells' end nodes from the vehicle's station:

- Forward, from the vehicle's speed: each node the previous node's speed driven over the segment at the drive limit
  less drag, grade, rolling resistance and cornering drag, within the cell's cornering speed. Where the load factor at
  the speed reached falls to 0 the vehicle leaves the ground: the plan traces its ballistic flight over the profile from
  take-off, along the cell's grade, to its landing, and the segments crossed in flight carry speed.
- Backward, from the plan's end constraints: each node the next node's speed braked back over the segment at the
  braking limit plus drag, grade, rolling and cornering drag, within the forward speeds; flight segments carry speed
  back, so a take-off is no faster than the landing and what follows allow; a segment over which even braking speeds
  the vehicle up allows no more than standstill at its start. The terminal is a stop
  `terminalClearance` plus the response distance (`responseSeconds` times the speed) before it; the vehicle ahead is an
  end of the plan, which the rules among vehicles hand it (below): a station, the half lengths and the gap to keep
  short of it, and a speed, with the response distance before that. A terminal is such an end at standstill. An end
  inside a segment brakes from its own station, by the same rule: where even braking speeds the vehicle up, it allows
  no more than standstill at the segment's start.

The plan's speed now is the backward bound at the vehicle's station, with the terminal only (free) and also with its
end (target), each within the driver's speed cap: the speed now, like every node of the plan, keeps within the speed
cap, and a cell's cornering speed bounds the node at that cell's end, not the speed now (K, 2026-12-02). Without the
cap the speed now rose at a cell's entry to what braking could still shed by the next node and fell back at its exit,
so a driver at its speed cap (traffic at its speed) was asked to speed up and slow down by turns, cell by cell (Stage
AP: traffic braked about three times a second). The pedals ask the acceleration `(v_next² − v²)/(2Δs) + (v_plan − v)/speedSeconds` toward the
plan's node at least half a cell ahead, `speedSeconds` 0.5 s; a plan within the speed deadzone of standstill is a stop
and the brake holds. The steering follows the path: its curvature read `curvatureSeconds` (0.2 s) of the speed ahead,
its lateral error (read at most `pathErrorLimit`, 2 m, so a larger step closes at a bounded rate) and heading error at
the vehicle's station; neutral while neither tire is loaded. A planned driver's steering input is the yaw rate its path
asks over the yaw rate full input asks (`fullSteeringYawRate`), within ±1: the steering rule's own definition read
backwards, the loads no part of it (K, 2026-11-17).

A driver plans once in `replanSteps` (3) of its steps (K, 2026-11-13: the largest of 2, 3 and 4 steps at which every
reference run finishes on the pavement): its speed plan and its decisions about other vehicles (the vehicle ahead, path
offsets, merging), at its phase, the step in each three at which it plans. Phases go in a fixed order, so a run repeats:
the player's run driver and the takeover at 0, each rival at its place on the entry list (the first at 1), each traffic
vehicle at its Route position's index k, and a reference run's driver at 0, each its remainder modulo 3 in 0 to 2,
a negative index's too. Between its plans it drives
its held plan every step: the pedals and the steering read the plan from where the vehicle is along it then, its target
speed the held plan's (behind the vehicle ahead as it stood) interpolated in speed² along the path, and the steering
closes its path error every step. It plans again early when the held plan no longer serves: none yet, another path (a
merge, a new offset, a recovery's rejoin, the takeover), or the vehicle outside its nodes.

No driver lowers its own utilization; a driver past the limit spins, as the player does (K, 2026-11-12).

The driver always treats the end of a Section with no outgoing Link as a zero-speed planning point.
The Route exposes that terminal station only when its tail is such a Section; loaded tails
with an outgoing Link, including circuit continuations, do not request a stop.
The speed plan is bounded by `sqrt(2*a*d)`, with d reduced by the driver's response distance and a
2 m terminal clearance (`terminalClearance`, the distance left before a terminal). The
driver holds the brake when its target speed is within the speed deadzone of zero (a stopped vehicle ahead keeps a
residual speed), using ordinary vehicle physics. It does not inspect finish status or introduce a finished-driving
state. Thus a finished LINEAR rival decelerates and stops on the runout while the run
continues; a finished CIRCUIT rival keeps driving. The player's takeover after GOAL is the same driver with a stop
station as its terminal.

A driver's rules are two ([Calibration](calibration.md#vehicle-settings)): the driving rule, how its vehicle drives by
itself (the planned driver above: plan, pedals, steering, stopping, safety net, replanning; `PLANNED_DRIVER`), and the
rules among vehicles, how it drives with the others (the gap to the vehicle ahead, avoiding by path offsets, yielding,
giving room, merging; their values `CONDUCT`). The rules among vehicles read a driver only through its terms
(`DriverTerms`): how far ahead it plans (`lookahead`), the speed its plan allows now before an end (`endSpeedSquared`,
the constraint below), and the steering path it takes toward another lateral and how far that reaches
(`traceSteering`, `steeringReach`). They give the driver back an end of its plan. They read another vehicle's size only
from its sighting's footprint. A driver of another driving rule that offers the same terms and plans to an end so is
driven among vehicles by the same rules, unchanged.

Drivers keep clear of other vehicles. Each step the race gives every driver (rivals and the player's takeover after
GOAL) a read-only list of the vehicles present in the run as they stand at the step's start: route position,
route speed (its velocity along the road's tangent at its station, negative while it moves backward), travel
direction relative to the road, dimensions, the lateral each is heading for at its station (its driver's
target lateral; its own lateral while the player drives it) and the driver driving it, the player's vehicle included;
drivers write no vehicle state. The list also holds the fixed standing
roadside objects ([Roadside objects](#roadside-objects)), wall ends included, from the nearest station at which one could
touch the rearmost present vehicle's footprint to the foremost one's station plus the driver lookahead
(`PLANNED_DRIVER.lookahead`), and none behind every driver, each read
from its Section's station-ordered list: an object is a stopped vehicle of zero length and its width, heading for its
own lateral, at rest in line with the road. A driver sees a roadside object only where it is fixed: a movable object
it drives through, and the physics does the rest (K, 2026-11-13); it is no vehicle ahead, ends no lane and bounds no
path offset. A fixed object is part of the road's shape to a driver of the racing line, not a vehicle to wait for:
once one blocks its path, its path goes beside it as beside any blocker, over the whole ground inside the course limits,
and its plan is held for one only while no side is open (K, 2026-11-13, 2026-12-02; [Path offsets](#path-offsets)); a driver
held so long that its vehicle stands 2 s asks for the manual recovery ([Recovery](#recovery)). Knocked objects and
barrier lines are not in it. An object standing in a driver's lane is thus a stopped
vehicle ahead to it, and one outside every lane occupies none. A vehicle occupies both the
lanes it overlaps where it is and the lane it is heading for: it is in a lane for a driver when either its lateral or
the lateral it is heading for lies nearer that lane's centre at its station than half the two vehicles' widths. Three
judgements, each with one implementation, decide every driver decision (merging, passing, following, the player's
takeover after GOAL) and every appearance: whether a vehicle occupies a lane (this test), which vehicle is ahead in a
lane, and whether the driven vehicles behind in a lane can stop for one ahead (the plan constraint below with that one
as their vehicle ahead).

A driver's steering path into a lane is where its pursuit steering takes it: traced kinematically in the road's frame,
as on a straight road, from its lateral and travel direction, steering for the lane's centre its steering lookahead
ahead (its response distance at its speed, at least `minimumLookahead`, 8 m; within the resident Route), over four
lookaheads; the lane's centre beyond. The vehicle ahead in a lane is the nearest vehicle ahead that occupies that lane
or that the driver's steering path into it meets: comes nearer to it side to side than half the two widths anywhere over
the stations where their footprints overlap lengthwise. A driver judges another vehicle where that vehicle will be: in
the frame moving with it, at the two vehicles' speeds now. The steering path, traced in the road's frame at the driver's
speed `v`, comes level with the other's footprint where the distance it has gone, times `1 − v_a / v` (`v_a` the other's
route speed, at least 0), reaches the footprint gap now (beyond the traced distance, the lane's centre where they are
level), and stays level until it has passed the other; where the driver is no faster than the other, it is level only
while it already is, until it has fallen back past the other. A standing vehicle or object is judged as now. A vehicle a
driver is moving away from thus stays ahead of it until its path clears that vehicle, and one it can steer clear of,
standing or moving, no longer holds it back.
Drivers decide in turn, the competitors in competitor order and then the traffic in order of appearance; a driver that
moves to another lane heads for it in the list at once, so drivers deciding later in the same step see the move, while
positions and speeds stay as at the step's start.
It is a constraint of the driver's plan, braked back like a curve speed: with the gap Δs to it, its route speed `v_a`
(0 while it moves backward: it is planned for as stopped), the driver's speed `v` and planning braking `a`,

```text
gap    = max(stopGap + v_a × followSeconds, escape)
has    = max(0, Δs − (F₁ + F₂)/2 − v × responseSeconds)
behind = v_a × has / gap   while has < gap, else v_a
margin = max(0, has − gap)
target² ≤ behind² + 2 × a × margin
```

Nearer than its gap, a driver plans below the leader's speed in proportion to the gap it has (`behind`), so it falls
back to its gap rather than holding a closer one at the leader's speed (a margin cut at 0 alone would leave such a driver
following too close).

The rules among vehicles hand it to the plan as an end (its station, `(F₁ + F₂)/2`, `gap` and `v_a`); the gap is
theirs, the response distance and the braking the driver's.

so a driver following at the leader's speed keeps the footprint gap `gap + v × responseSeconds`. `escape` applies to a
driver that passes, and to any driver behind a standing object (which ends its lane, below); for others it is 0. It is
the least footprint gap from which the driver's steering path from rest (at its lateral, in line with the road) into an
adjacent lane of its road passes clear of the vehicle ahead side to side and stays clear, or 0 when
no adjacent lane does. Behind a standing object a driver of the racing line clears it by its path instead: its escape
gap is the greater of the two from which its steering path from rest, along the clearing path to either side of the
object (a blend from its lateral to the lateral beside the object, ending half the two lengths before it), passes
clear, so that it can go by whichever side opens. Such a driver stops
that far behind a stopped vehicle, at least `stopGap` (2 m), and when the adjacent lane is free it starts and
steers into it past the stopped vehicle; any other driver stops `stopGap` behind it. The
plan is computed once per step, with and without this constraint. Whether a driver passes is an attribute its builder
gives it (`passes`): rivals' drivers and the player's run driver pass, by their path offsets
([Path offsets](#path-offsets)); traffic drivers, which run resolution compiles, do not, and keep their lanes. A
lane is free when no vehicle in it lies between the driver's following distance ahead, `(F₁ + F₂)/2 + v × followSeconds`,
and, behind, half the two footprints plus that vehicle's speed times `followSeconds`. Drivers read each vehicle's
footprint `F` and each standing object's footprint (its depth along the road, its width across) as contacts do. A
driver that does not pass follows on the constrained plan; its inputs stay throttle, brake and steering. Every driver's `a` is its planning braking:
its braking limit at its utilization on level ground of unit grip, over its inertia; the player's, for others' checks,
is the run driver's. The reference line plans
without a vehicle ahead and meets no other vehicle.

#### Drift style

A drift driver drifts the corners it can drift and grips elsewhere (`src/race/drift-driving.ts`, its values
`DRIFT_DRIVER`). It drives only DRIFT SPEC vehicles, and the grip style drives none of them (K, 2026-12-02); no
reference time or measured product reads it (K, 2026-12-19). It steers by its own rule, `DRIFT_DRIVER.steering`: the
front reference with full input reaching 95 % of the front tire's lateral bound (FRONT, 95 %), so no input aligns the
front wheels with their own travel and the input is the front tire's share of its bound. It drives with ABS but without
TCS and MSR (`DRIFT_DRIVER.wheelSlip`), so its driven wheels can spin, and controls their spin itself. Its other values
follow from its vehicle's model (`compileDriftDriving`): for every gear, its band speed, its rolling speed midway between the engine's peak power and its redline, and the
speeds it drifts in: above the lower gear's top (0 for first gear) up to its own top, the speed at which its wheels,
spinning at the band, hold a steady drift of `bandAngle` (40°) on a straight, so that every engine, a diesel's or a
racing engine's, has the engine speed to spin its wheels from there to the band; no drift runs faster than `mostSpeed`
(36 m/s, 130 km/h), and a gear whose range that leaves empty does not drift; the least lateral force a steady drift holds, the rear tire's sliding
force less the front tire's most countersteer, both at their static loads; and the engine speeds between which its
throttle closes.

It plans as a grip driver does but over the corners it drifts. Each cell also has a drift speed: the cornering speed at
the tires' sliding force (the lateral limit times the tire's sliding ratio at its planned utilization), since a steady
drift's lateral acceleration is its sliding rear tire's, times `entryOver` (1.15): it comes into its corners faster than
a steady drift holds, so the rear steps out on entry and the angle scrubs the speed. A corner is a run of segments curving one way tightly enough
that a steady drift holds there below the fastest gear's top. The driver drifts a corner whose slowest drift speed,
within the fastest gear's top, reaches the least speed a steady drift holds at its tightest segment, and whose grade's
pull at that speed is no more than the drag and rolling resistance, where a drift driving its rear wheels holds its
speed; the corner it drifts now stays drifted to its end. Over a drifted corner the plan's cornering speed is the drift
speed, no faster than the corner's slowest drift up to that segment, in the gear that drifts at that speed: often above the
gear the automatic keeps there, so it holds that gear, once reached, through the braking before the corner, below the
redline.

A drift starts where the plan drifts the corner `entrySeconds` (1 s, at least 4 m) ahead, once the automatic has
selected the corner's gear and the speed is within `enterOver` (1.08) of the drift speed at that corner's tightest; or
once the vehicle already slides its way past `startAngle` (12°); never while it slides the other way past it. While it drifts it holds its gear
(`holdGear`, [Vehicle physics](vehicle-physics.md#wheel-and-powertrain)), and:

- It opens with the handbrake, however fast it comes in, for at most `pullSeconds` (0.5 s) until the angle reaches `startAngle`, with the throttle
  open: the braked rear wheels let the rear step out where the drive alone does not spin them loose, and the clutch,
  open while the handbrake is pulled, bites on release.
- It asks the sideslip `b` of a steady drift at the corner's drift speed `v` at hand whose driven wheels roll at the band
  speed: with the rear tire's sliding force across the travel the wheels roll at `v(1/cos b + l_r·κ·tan b)` (`l_r` the
  rear axle's distance behind the centre of mass, `κ` the curvature). The asked angle lies within 8° and 50° and moves
  at most 50° in 0.35 s.
- The throttle holds the angle: the opening that drives the steady drift's rear tire, its sliding force's part along the
  body at the asked angle, plus feedback on the angle's error whose integral holds while the throttle is bounded. Faster
  than `capOver` (1.12) of the plan's speed the throttle is capped at 0.3 and the brake scrubs while the angle allows.
  The throttle closes from the redline to the speed at which the fuel cut clears.
- The steering keeps the path: the steady drift's front share, the tire's sliding ratio over the rule's utilization,
  closing the error between the path's lateral acceleration and the measured one through the front tire's authority,
  with an integral, damping of the angle's rate, at most 0.3 of countersteer, past the asked angle no more front share
  than the steady drift's (the angle, not the front, tightens the line), lifting and taking back over-rotation beyond the
  asked angle and 8°.
- A vehicle with no drive to the rear holds the angle with the handbrake instead: pulled while the angle falls short of
  the asked one by more than `handbrakeSlack` (4°), the throttle open while it is pulled and otherwise open below the
  plan's speed and at 0.3 above it, so the front pulls the car through.
- It leaves when the corner ends ahead or the slowest point ahead lies past it, and grips once the angle is below 8°; it
  swings into a corner the other way close ahead when its speed allows; and it gives up a corner whose angle stays below
  6° after 1.2 s until that corner ends.

Elsewhere it drives the grip input under its own spin control: the throttle's cap falls at 4 per second while the rear
wheels spin past 0.12 of slip and recovers at 2 per second, the steering damps the sideslip's rate, and the throttle and the brake close as the sideslip goes from `startAngle` to twice it, either way, so a slide it does not drift dies away. Its state of its vehicle lives in its plan's workspace: a recovery forgets it.

One lap at utilization 0.75 (2026-12-20, version 8), the ten DRIFT SPEC vehicles: TSUKUBA, 137 to 515 m and 7 to 27 s
drifted past 15° of sideslip, no spin, 84 to 108 s; OUTRUN TRIAL A, 103 to 3,675 m drifted, one spin (C3), 681 to 914 s
(Nova, on the game's grip, 592 s). At version 6, the nine rear-driven DRIFT SPEC vehicles: TSUKUBA, about 140 to 520 m
drifted past 15° of sideslip, at most 25° to 62°, no spin, at most 3 m from the line; OUTRUN TRIAL A, about 110 to 3,700
m drifted, no spin, at most 9.2 m from the line. The front-driven 850 (75 hp): TSUKUBA 162 m, at most 60°; OUTRUN TRIAL A 2,054 m, no spin, at most
1.8 m from the line. With each gear's drift up to the engine's peak torque, diesels and old
engines peaking low drifted almost nowhere (240D 71 m at TSUKUBA, 69 m at OUTRUN TRIAL A); with the front free to turn
in past the asked angle, a drift running wide on OUTRUN TRIAL A turned the front in fully and spun. Coming in at the steady drift's speed, TSUKUBA's drifts began 40 to 130 m into their corners
and two of seven corners did not drift; slower than it, the rear did not step out at all; drifting in the top gear,
OUTRUN TRIAL A spun twice in fifth at 170 km/h. While a gear's drift
ran up to the engine's peak power, TSUKUBA's hairpins drifted in first gear at the top of its engine speeds: the
spinning rear wheels met the redline at once, and the angle fell back within a second (about 100 m drifted, at most
27°). Before the handbrake the drive alone did not spin the rear wheels loose in
third gear, the load it moves onto the rear raising their grip, and OUTRUN TRIAL A drifted 386 m (A70). A lap takes about
15 % longer than the grip style's (TSUKUBA 90 s against 77 s, OUTRUN TRIAL A 722 s against 627 s), which K accepts
(K, 2026-12-19).

#### Path offsets

A driver of the racing line, except a reference run, sets the offset of its path from the line at each plan. Yielding
and giving room come first: the first that applies gives the original path; without them the original path is the line.
The avoiding rule then decides the target (K, 2026-12-02). On a circuit, stations and laps compare over the lap length.

1. Yielding: a competitor closing from behind (within its speed times `followSeconds` behind, faster than the driver)
   or alongside that leads the driver by a lap or more: the driver moves to the side of the line away from the lateral
   that competitor is heading for, at least half the two widths plus `clearance` (0.5 m) from it, until it has passed.
2. Giving room: a vehicle alongside, its footprint overlapping the driver's lengthwise, that came alongside before the
   driver did (it was ahead when they came alongside, so the one that came alongside first keeps its line), and that
   lies over the width the driver's path takes, nearer its path than half the two widths plus `clearance` (Stage TR-0):
   the driver's path keeps at least that from that vehicle's lateral, moving away from it and never toward it. A
   vehicle alongside farther out takes nothing from the driver's way.

Avoiding. A path's speed is the speed the driver's plan allows behind the vehicle ahead on that path (the nearest
vehicle or standing object ahead that occupies it or that the driver's steering path into it meets, as the vehicle ahead
is judged; the current curve speeds serve); what blocks a path is that vehicle ahead, when it holds the path's speed
below the plan without a vehicle ahead. While nothing blocks the original path, the driver takes it once its move to its
target is over, or when its target is the original path; until then, and whenever the original path is blocked, it
weighs paths: the original path, the current one (the target it heads for, unless yielding or giving room applies, whose
offset it then keeps) and each side of whatever blocks a path it weighs, and the sides of what blocks those in turn,
each blocker's sides once. A side lies beside its blocker at the blocker's station by half the two widths plus
`clearance`, outside both the lateral a vehicle is at and the lateral it is heading for, as an offset from the line at
the resolution rounded outward; paths of the same offset are weighed once. A side beside a standing object is that
constant offset; a side beside a vehicle follows that vehicle's path: its offset at station s is the lateral the vehicle
heads along there (a traffic driver's lane, a racing line driver's line plus its offset; a vehicle no driver steers, its
lateral now) plus or minus the same half widths and `clearance`, held within the road's edge margin as every path is,
and it is weighed and compared by its value at the vehicle's station. The sides of one vehicle on one side are one path:
the driver going beside it keeps that path, without choosing again, while it weighs that side. A side is open while it
lies within its range there, beside a vehicle the road's edge margin and beside a standing object the ground inside the
course limits (half the driver's width plus `edgeClearance` inside the course limits, and inside a solid wall lying
wholly beside the road there), and while no vehicle alongside or closing from behind lies across the way to it: on that
side of the driver, no farther out than half the two widths beyond the side's lateral at the blocker. A side beside a
vehicle is open, besides, only while it keeps that room from the vehicle's path all the while the driver is level with
it (the span `meets` reads, up to the driver's steering reach at equal speeds): where the road's edge margin holds it
nearer, that side is shut, and the driver going beside that vehicle keeps its offset rather than that side. A driver that does
not pass (traffic of the racing line), and one that yields or gives room, weighs only standing objects' sides: behind a
vehicle it follows. A side that a standing object blocks, wherever, is no choice: there the driver would only stop short
of that object, whose own sides are weighed in turn; the original and the current path always are choices. Of the
choices within `passingMargin` (0.15 m/s) of the fastest, the driver takes the one nearest its target, the left on a
tie. So it leaves the line only for a path faster than the line by more than the passing margin, and goes back to the
line once nothing blocks the line and its move is over; it keeps no memory of a pass, and a side another vehicle comes
to block is weighed again at the next plan. Beside a standing object its blend ends half the two lengths before the
object; beside a vehicle it takes its usual length. Only a standing object's side holds the path within the ground
inside the course limits (`clearing`); the racing line keeps clear of the bodies on the road ([Racing
lines](#racing-lines)), and the rule is the same wherever the driver is, off the road included: from there it takes the
path back to the line clear of the objects. With no open side faster, the blocker holds the plan back until one opens.

Every target but a standing object's side lies within the road's edge margin: half the driver's width plus `edgeClearance` (0.3 m)
inside the edges of the road it drives; and the path keeps within it, holding at the margin wherever the line plus the
offset would leave it (or at the line, where the line itself lies outside the margin). The target is read in steps of
`resolution` (0.25 m); a new one blends the offset from its value at the driver's station to the target by a cosine over
`L = max(blendLeast, v × blendSeconds, π v √(Δ / (2 a_lat)))` (30 m, 1.5 s; Δ the move's size, v the driver's speed,
`a_lat` its lateral limit at its utilization on level ground of unit grip with no longitudinal force): a small move
takes the usual length, and a larger one the length over which the blend's own lateral acceleration, `v² Δ π² / (2 L²)`
at its middle, keeps within that limit, since the plan reads the new path's curvature only from the driver's station on
and cannot slow before a move begins. The driver's path is then a new function, whose curvature the plan reads, so a
move never asks for more than the plan allows. Nothing blocks a move. The constants are in `CONDUCT`
in `src/race/lane-following.ts`. These rules replace lane changes for passing; traffic keeps its lanes and the lane
rules below.

Where a driver's lane ends, it merges first, passing or not: this is not a pass. A lane ends at the first end within the
driver's lookahead by the rule above (its width falling below its vehicle's, or a seam it does
not continue across), or at a standing object in it (one that occupies the lane) nearer than that, whichever comes
first. At such an end the lane to merge toward is the lane beside it that continues: the one there for its vehicle
where a width ends, the one toward the followed road at a seam; at a standing object it is the adjacent lane of
its road there for its vehicle that does not end within the lookahead, the left one when both qualify, and none when neither does. The driver moves toward it
one lane at a time, the next lane being its lane's neighbour where it is, on the side that lane lies where its lane ends
(lane order holds across seams): an end in a later Section names its lane in that Section's lanes, the driver moves in
its own Section's, and where its own has no lane on that side it does not move yet. Each
step that its lane ends ahead, the driver moves to the next lane toward it when that lane is free (the free-lane test
above) and every driven vehicle behind in it can follow the driver, the plan constraint above with the driver as the
vehicle ahead at its speed; vehicles in the lanes that continue do not yield. While its lane still ends there, that end
is a terminal of its plan, so it slows to stop `terminalClearance` short of it until it can merge; an appearance in
a lane that ends there plans to stop the same way. A standing object is the vehicle ahead in the lane it ends, and every
driver keeps its escape gap behind it, passing or not, so it can still merge from rest. A driver that passes does not move into a lane that ends within its
lookahead. Where a lane begins, widening from zero, only a driver that passes moves into it, by the passing rule. Lanes
begin and end only inside a Section: across a seam every lane continues with its width.

#### Vehicle limits and planned control

Every driver plans with one model of its vehicle's limits, `createVehicleLimits` in `src/vehicle/vehicle-limits.ts`,
built from the vehicle model alone: a point mass on two axles, per unit mass. Each axle's tire is a friction circle of
radius `mu·g` times the surface grip, with `mu` the axle's grip (the vehicle's grip balance divides it), the axle's
static share of the weight and its effective load factor: the axle's load over its static load read through the
game-wide load sensitivity, `n/(1+r(n-1))`, as the wheel solve reads loads. Both axles share the vehicle's load factor
`n = cos θ + v²·kv/g`, which the tires' longitudinal force moves between them by its moment at the centre of mass's
height, amplified by the suspension's pitch compliance (the pitch the moved load sets moves the contacts under the
centre of mass). From it:

- Lateral limit: each axle carries the lateral acceleration in proportion to its static share, so the lateral limit is
  the lesser axle's circle at utilization `u` under the longitudinal force the tires carry.
- Drive: the best full-throttle wheel force over the gears at the speed (each gear's engine speed is its rolling RPM,
  the driven wheels rolling without slip, as the shifts read it
  ([Vehicle physics](vehicle-physics.md#wheel-and-powertrain)); a gear whose engine speed would pass redline
  is unavailable but the top gear's, up to fuel cut; below the clutch lock first gear's slipping clutch holds the
  engine at its maximum-torque speed), bounded by the driven axles' circles under the drive split, of
  which each axle's lateral fraction `f` leaves `sqrt(1 − f²)`; a force whose load transfer leaves either axle less
  than the lateral is not available.
- Braking: each axle's brake torque at `u` at its rolling radius, bounded by its circle alike.
- Resistances: drag `quadraticDrag·v²`, grade `g·sin θ`, rolling `Cr·g·n`, and the cornering drag of the tires'
  lateral slip, the lateral acceleration times the pure-lateral slip each axle's tire needs for its share of it, by the
  axles' static shares.
- Inertia: the wheels' rotational inertia at their rolling radii adds to the mass along the travel.
- Steady speed: the fastest speed whose lateral demand on a path of curvature `κ` lies within the lateral limit and
  whose drive covers drag, grade, rolling and cornering drag; the speed cap is its value on a level straight at full
  utilization. Where `n` reaches 0 the vehicle is airborne and its tires carry no force: on a straight path any speed
  holds, on a curved one none does, so over a crest the cornering and steady speeds are at most the speed at which `n`
  falls to 0, the lesser of it and the grip's limit. Every speed below the limit holds, so bisection finds it.

The control inverts the mechanics' own relations. The pedals ask a target acceleration of one pedal, never both: the
throttle opening that delivers the force for it, drag and the resistances by inverting the affine opening-to-wheel-torque
map at the current gear and engine speed; below a closed opening's engine braking, the brake as a part of the full brake
force. The steering asks the yaw rate `r* = a*/V` of the lateral acceleration
`a* = V²·κ − ω²·e − 2ζω·V·sin ψ` (`κ` the path's signed curvature, `e` and `ψ` the lateral and heading errors to it,
`ω` 1.2 rad/s and `ζ` 0.8, `PLANNED_DRIVER`; `e` read within ±2 m), as the part `r*/w` of the yaw rate `w` full input
asks under the driver's steering rule ([Vehicle physics](vehicle-physics.md#actuators-and-steering)).

The model check (`tests/race/model-check.test.mjs`) holds the model to the mechanics for each catalog vehicle on a flat
surface of unit grip and no rolling resistance, with wheel slip protection on both sides, as planned drivers drive:
driven by this control at utilization 0.9 on a 100 m circle at the model's steady speed, the vehicle's mean radius and
lateral acceleration lie within 5 % of the circle's and the model's;
from 30 m/s at full brake, its stopping distance from full application lies within 5 % of the model's at full
utilization.

The same driver serves reference runs and live rivals. Generated runs contain precise landmark times
and optional 10 Hz position/speed/utilization traces. The browser loads generated racing lines and compact
integer-millisecond budgets. [Development](development.md#build-outputs) owns generated file locations.

## Traffic

Traffic vehicles are not competitors: they have no rank, rank limit, progress, events, record or pace, and the HUD does
not count them. Each is an ordinary vehicle (its own
mechanics, recovery and the same driver as rivals, except that its driver never changes lanes to pass: behind a slower
vehicle it follows at that vehicle's speed; where its lane ends it merges as every driver does) whose role in the run is traffic; no vehicle document marks it.
Traffic of `path: line` (K, 2026-11-10: SUPER HANG-ON's riders) instead takes the racing line from its lane's centre
where it appears, as an appearing rival does, and drives it with its path offset, giving room to a vehicle alongside
as every driver of the line does, but never passing: behind a slower vehicle on its line it follows at that vehicle's
speed. Each traffic group has its own places and draws, and appears, drives and leaves by the same rules. A group
is a ring in the live window (K, 2026-12-20: the same density of traffic around the player whatever it drives): when
the run begins its places stand `1000/density` metres apart from `offset` past the window's rear end to its front end,
the offset in [0, spacing) drawn from the group's seed (`trafficOffset`), and the group keeps that many places for the
whole run. Each appearance is a new position k = 0, 1, … of the group, in the order its places appear or wait; its
vehicle, color and lane (a lane there for its vehicle of the road it drives at that station: the centre lane's) derive
from the group's seed and k through 32-bit integer avalanche steps (`mix`: `Math.imul`, shifts and xor, so every
runtime computes the same draws): the vehicle's draw falls in [0, the sum of the weights), each candidate taking as
many values as its weight in order, so a vehicle comes in proportion to its weight (FREE PLAY's candidates weigh 1
each, the draw then the candidate's index). The first group's seed is the run seed, the second's a mix of it
(`trafficGroupSeed`), so the two groups' offsets differ; the first group's vehicles are `TRAFFIC_0001`,
`TRAFFIC_0002`, … by k = 0, 1, …, the second's `TRAFFIC_2_0001`, ….

The live window (Stage LW) is the Route within `RUN_RULE_LIMITS.liveWindow` (300 m) of the player's route station
either way; it holds everything a view shows ([Course loading](architecture.md#course-loading)). Traffic exists as
vehicles only inside it. When the run begins, each place appears at its station; then a traffic vehicle leaves once its
own route station is outside the window, and its place waits to appear as a new position at the window's other end:
at the front end once its vehicle was left behind, at the rear end once it went ahead. A waiting place tries every
step, every group's in Route order, at its lane's centre and its driver's planned speed behind the vehicle ahead in
that lane, the same appearance as a later stage's entry; one the run began with that could not appear at its station
waits at the front end. A place waits on when the resident Route does not reach its station, when its road there has
one lane there for it (traffic appears only on roads of two or more lanes there for it), when its place overlaps
another vehicle's footprint ([Body contact](#body-contact)), a vehicle present, one that appeared before it in the
same step included, or when a vehicle behind in its lane whose driver never changes lanes to pass, another traffic vehicle in
practice, could not stop for it (the appearance rule above). Traffic slower than the player so comes again and again
from the front end and leaves at the rear end; faster traffic, or any traffic passing a stopped player, comes from
the rear end and leaves at the front end, and rivals behind the player meet it as those ahead do. A group's places are
its density times the window's length (GHOST RIDERS' 20.9 a kilometre on OUTRUN B, 13), however fast the player drives, and no other
count bounds the traffic present.
The race publishes traffic observations in their own list. Records do not depend on traffic settings.

## Body contact

The race computes body contact once per fixed step, from the state at the step's start, over the vehicles present
in the run (the competitors in competitor order, then the traffic in order of appearance); the force on each holds through that step and enters its vehicle mechanics as
the external force ([Vehicle physics](vehicle-physics.md#body-contact)). There is no contact during READY. A
vehicle's contact shape is its footprint, the square of its overall width (`footprint`), laid along the road at its
route position (s, l): it does not turn with the vehicle's yaw, since a long side would collide unintuitively once the
vehicle is yawed. Its height range runs from its bottom, its world centre-of-mass height less `desiredCgHeight`, to its
bottom plus `overallHeight`. For two vehicles with route-coordinate differences Δs and Δl and bottoms B₁ and B₂:

```text
overlapS = (F₁ + F₂)/2 − |Δs|     overlapL = (F₁ + F₂)/2 − |Δl|
overlapH = min(B₁ + H₁, B₂ + H₂) − max(B₁, B₂)
```

with footprints F and overall heights H. A contact begins when all three are positive, so a vehicle in the air passes
over one below it. It also begins when the height overlap is positive and the relative position, moving linearly from
(Δs⁻, Δl⁻) to (Δs, Δl), entered the overlap box during the step although the footprints are apart at both its ends:
thin footprints closing fast pass through each other within one step (two motorcycles' overlap lasts about 1.4 m of
relative travel, one step at 84 m/s), and they meet as if they had touched. A vehicle, competitor or traffic, that a
recovery (its step's or a
manual recovery) or an appearance placed since the previous step moved from where it was
placed, so it sweeps nothing on its way there. Its face, an axis and a side, is decided once, as it begins, from the pair's route
positions at the start of the previous step (Δs⁻, Δl⁻): the axis is ahead-behind when the vehicles were apart
ahead-behind (`(F₁ + F₂)/2 − |Δs⁻| ≤ 0`) while overlapping side to side, and side to side in the opposite case. When
they were apart on both axes, the axis is the one that began to overlap later within the step, moving each relative
position linearly from Δ⁻ to Δ; ahead-behind when both began together. The side is the sign of that axis's relative
position Δ⁻. A contact begins with both axes already overlapping when two footprints overlapped while their heights did
not — a vehicle in the air above another vehicle or a standing object — and their heights come to overlap;
recovery and appearance never place a vehicle on another's footprint or a standing object's, so no other contact begins
overlapped. Such a contact's axis is the one with the smaller overlap in the step it begins, and its side the current
relative position. The race keeps each pair's face, keyed by the two vehicles' ids, until their footprints separate: until the
overlap along the face, `(F₁ + F₂)/2 − side × Δs` (or the lateral form), or the other axis's overlap is no longer
positive. The overlap along the face grows on even if a vehicle passes the other's centre. Pairs no longer in contact,
and those of vehicles gone from the run, are forgotten. The height overlap decides only whether the vehicles
touch: while it is not positive there is no force, and a contact does not begin. The force acts along the
horizontal world direction of the face's axis, the road's tangent or its right, read at the pair's midpoint, with
equal magnitude and opposite sign on the two vehicles, on the overlap along the face; its approach speed is their
relative world velocity along that direction. The spring-damper is the run's one `bodyContact`, read at run resolution from the run's driving definition
(the player's), for every contact, wall, course limit and object in the run.

A standing object meets every vehicle present by the same rule, as a party of its footprint at its route position —
a movable object's the square of its width, a fixed object's its width with no depth — with its height range, at rest: its position one step earlier is its position. A fixed object never moves, so
the reduced mass is the vehicle's and only the vehicle receives the force. A movable one's reduced mass comes from the
two masses, and the push knocks it ([Roadside objects](#roadside-objects)). Each step a vehicle meets every standing
object whose footprint its own could have reached over the step, from its route station one step earlier to its station
now widened by half its footprint and half the widest resident object, across seams, so an object just past a seam is met
before the vehicle's centre crosses it and one passed within the step is met too; the pair is keyed by the vehicle's id and the object's identity, and the contact faces alone
hold which pairs are in contact. Near a solid wall's free end both the wall's line and the end
object can push a vehicle; their forces add.

### Barrier lines

Walls and course limits act on every vehicle present, in every step after READY, from the state at the step's start;
the race adds their force to the body contact force. A barrier line acts on a vehicle whose centre's Section station
lies within it (a wall: from its `from` through its `to`). Its overlap is half the vehicle's footprint (its overall width) less the
centre's lateral distance from the line, measured toward the side the line keeps it on: a course limit keeps vehicles on
its material side; a wall keeps a vehicle on the side its centre was on when it began to touch the wall, as a contact
keeps its face, until they no longer overlap (the contact faces hold that side, keyed by the vehicle's id and the wall), so
a vehicle whose centre crosses the line is pushed back, never through. While the overlap is positive the line pushes along the
road's horizontal right, away from the line, with the same spring-damper on the vehicle's own mass (the line does not
move), `F = max(0, m(ω²x + 2ζωv))`; `v` is how fast the overlap grows: the vehicle's lateral speed toward the line plus
the line's slope times the vehicle's speed along the road, since a slanted line closes on a vehicle driving along it.
Friction along the road's horizontal tangent opposes the vehicle's speed along the road with magnitude
`min(barrierFriction × F, m × |v_along| / step)`, never reversing that speed within the step. No vertical force or moment
arises and height is not compared. The friction's work on a solid wall alone is the body's rubbing
([Puffs](puffs.md#throwing)): a wall is a thing in the course, while a course limit, the Route's ends and a seam's steps
are lines of its rules.

The Route's ends are course limits across the road too (K, 2026-11-12): its start keeps vehicles after it and its
terminal, the end of a Section no Link leaves, before it (a circuit has none). Each acts as a side limit does, turned
across the road: its overlap is half the footprint less the centre's route distance from the end, it pushes along the
road's horizontal tangent with the same spring-damper and approach speed, friction opposes the speed across the road,
and its contacts are recorded, sounded and explode an exploding vehicle as a side limit's do (the auditor's choice).
They are not compiled lines: the race reads them from the Route (`createBarrierContacts`' `ends`), the one owner of
where it starts and ends. Every grid slot lies within them.

A seam's limit steps are course limits across the road as well (K, 2026-11-16). The compiler finds them from the
course's shape alone, writing nothing in the course document: at each Link, a side whose course limit lies at
laterals in the two Sections that differ by more than the seam's edge tolerance (`COURSE_LINK_RECIPE`'s
`edgeToleranceMeters`, 10⁻⁷ m, which also matches the Sections' lanes there) has a step, from the narrower Section's
limit to the wider's (`CompiledLink.limitSteps`), the road narrowing or widening alike. A step stands across the road
at its seam alone: it acts on a vehicle whose centre's lateral lies between its two limits, beyond the narrower and
within the wider, and whose centre lies within half its footprint of the seam, either side, as a Route end does across
the road at the seam's station: it keeps the vehicle in the wider Section, pushing along the road's tangent
away from the seam, with the same spring-damper, friction, contact records, sound and explosion. A vehicle reads the
steps of the seams at its occurrence's start and end. Within the narrower limit, nothing stands at the seam: a vehicle
there passes into the narrower Section, whose side limit then holds it, so the step's inner end, where it meets that
side limit, holds no vehicle against a corner (the implementer's choice: a Route end's rule at each seam, rather than
side limit lines joined across it).

The contact faces record every line a vehicle touches (overlap positive), course limits included, so a line's contact
begins as a pair's does: in the step it overlaps after a step it did not.

### Player contact observations

The race publishes the contacts of the player's vehicle at the end of each fixed step (`race.playerContacts`): read-only,
the last step's only, with no sound values, and none of other vehicles' contacts with each other, with walls or with
objects. It changes no mechanics; it reports quantities the contacts already compute.

- **Starts:** each contact of the player that began this step: its counterpart (`vehicle`; `wall` for a wall, a course
  limit or a solid wall's free end; `object` for a fixed object; `movable` for a movable one) and the work the
  spring-damper's damper term dissipated over the step, `m × 2ζω × v² × step` (J, never negative; `m` the mass the push
  acts on, the reduced mass for two vehicles, `v` the approach speed; zero when the push is zero). The spring term
  stores energy and is not included. A pair's and a line's contact begins as the contact faces say; a movable object's
  contact is the step it is pushed and knocked.

Recovery and appearance place no vehicle on another present vehicle's footprint. The present vehicles are one list,
which every placement updates at once, where it is made: a rival's appearance, a point's entering the live window and
traffic's appearance alike, so a vehicle placed is present for every placement after it in the same step. Of two due
at one place in one step, the later waits. Recovery places no vehicle where the
resident Route does not hold it whole either: its target lies at least the vehicle's reach after the resident Route's
start, so a recovered vehicle's centre is always inside the coordinate domain. A
vehicle behind that, which recoveries backing 8 m each can walk back to after the Route behind it has been let go, is
placed there. A recovery's place keeps the one rule of a vehicle's place, a grid slot's
([Section gates](#section-gates-and-run-settings)): the vehicle's square footprint lies whole on the road,
no fixed object stands across its column from its rear to `PLACE_CLEAR_AHEAD` (32 m) ahead, and it overlaps no
present vehicle or standing object. Recovery takes the nearest such lateral, by centimetres, to the centre of its
recovery lane; where none is clear, the same a `backtrackDistance` behind, and so on. A recovery that reaches that first place without a free place, like an appearance
whose place is occupied, waits: the vehicle does not recover that step, and the next step judges it again. A manual recovery without a free place does nothing. These choose where a vehicle is placed; they move no vehicle.

### Authored contact response

A vehicle listing may add `contactResponse: "explode"` (an optional addition to listing version 5). With the field
absent, contacts keep their existing physical response. Only this authored policy enables the game sequence;
vehicle identifiers do not choose it. It applies equally to the player, rivals and traffic. Two listings give it, the
LOTUS 79 ARCADE SPEC's and the McLaren M23 ARCADE SPEC's ([Racing vehicles](racing-vehicles.md)); both have two gears, which
the M23's listing names `L` and `H` (`gearNames`,
[Vehicle physics](vehicle-physics.md#material-vehicle-and-driving-documents)), so the HUD shows its gear by that
letter.

A new contact with another vehicle, a wall or physical course limit, a fixed collision object or a movable collision
object starts the sequence at any speed, including rest. Tire support, painted lines, visual scenery and timing gates
do not report solid contacts and cannot start it. Contact detection finishes before the race applies responses.

- `driving` → `exploding`: increment the event sequence once and let go of the controls: the vehicle keeps its motion
  from the contact and slides on with its brake applied, steering straight and no throttle, by its ordinary physics, its
  own tires on the road, against walls, vehicles and objects as ever (K, 2026-11-08); a new contact starts nothing.
- The explosion lasts POLE POSITION II's 162 frames, its debris' life, at its screen's 60.606 frames a second
  (`CONTACT_EXPLOSION`, 2.673 s). Then the phase is `recovering`; the vehicle slides on braked and input cannot drive
  it. Manual recovery and the wrong-route recovery cannot bypass this interval.
- From its frame 174, 2.871 s, try the existing safe placement behind the vehicle, avoiding other vehicles and standing
  objects. If no place is free, keep waiting without another event. Successful recovery reconstructs the ordinary
  vehicle state at **0 m/s** and marks the step recovered, so route observers grant no gate or lap credit for the
  relocation.
- `protected` lasts 1 s after recovery. Driving resumes, but new contacts cannot start another explosion during this
  interval. Continuous contact never restarts a sequence: contact detection emits a start only after separation.
  After protection the response returns to `driving`.

Race time continues during the sequence; pausing the run pauses it with every other fixed-step activity. Each actor
owns its phase, elapsed time and event sequence, copied into its borrowed observation for effects. A fresh run starts
at sequence zero. Explosion affects no other vehicle beyond the ordinary contact force: there is no blast damage.
These durations, the braked slide and protection are game design, not claims about a real vehicle's fuel or safety.

From the contact the explosion draws by POLE POSITION II's player's car's script ([its
explosion](pole-position-ii-road-data.md#its-explosion)), its frame the seconds since contact times the frames a second:
on the frames the original draws its own car breaking up (pictures 0 to 2) the vehicle itself, sliding (K, 2026-11-08),
and on its pictures 3 to 7 the fireball at their size, at its common base point as it moves, in place of the vehicle,
the two taking turns from frame 20 to 33; from frame 128 neither. Its debris, eight pieces, two thrown at each of frames
8, 13, 22 and 27, is drawn until frame 162, moved once a frame by the original's rule in its 16-bit integers from the
vehicle's base point as it moves, right and forward as the vehicle faced at the contact (the auditor's choice: the
debris does not turn as the vehicle turns) and up, at the units its script gives; each explosion's random words come
from the run's seed, the vehicle and its sequence, so the same explosion of a run is the same. Every vehicle that
explodes plays the player's car's explosion, its own debris with it, as the original's rivals' (its kind 3, a fireball
alone) do not (K, 2026-11-08: the player's and the AI's vehicles move by the same physics, so they explode alike).
Fireball and debris cast no shadow and enter the scene's ordinary depth order; they touch nothing. During `recovering`
neither the vehicle nor a blast is drawn; recovery makes the vehicle visible again. The player's sequence increment
sounds one `explosion` recording and suppresses the ordinary impact recordings while stopped. Leaving or replacing the
run stops the recording; other vehicles' explosions are visual only, like their ordinary contacts. The script and the
pictures are POLE POSITION II's, which the road data tool writes (`content/originals/explosions/`,
`content/originals/images/`). The sound is reproducible with `npm run contact-explosion` (Node 24 and FFmpeg): the 1.2 s
synthesized AAC recording under `content/effects/`, an original provisional game sound, not a sampled recording from
POLE POSITION.

## Recovery

Airborne driving is ordinary; recovery applies only when driving cannot continue: an inverted
landing, a fall 3 m below the ground, not moving while drive reaches the wheels (stuck) or a manual request. The
authored contact response above also requests recovery after
its stopped interval. [Vehicle physics](vehicle-physics.md#airborne-state-and-recovery) owns the ordinary conditions. Recovery reconstructs
pose, velocities, wheels, actuators, powertrain and observations at known supported coordinates while
preserving steering/tire calibration and earned gates, locks and laps. Manual recovery is a race operation on the
player: the ordinary recovery toward the centre of its road, a progress baseline reset that awards
no progress, then a fresh player observation.

A driver asks for the player's manual recovery too (K, 2026-11-13 and 2026-11-15): a safety net that asks no cause,
and a driver's rule, not a recovery condition (`countSafetyNet`). A driver (a rival's, traffic's, the player's run
driver, the takeover or the reference run's) asks for it in the step either of two counts fills (reason `manual`, the
one recovery method); with no free place it asks again the next step.

- **Standing:** its vehicle has stood, `hypot(longitudinalSpeed, lateralSpeed)` below the speed deadzone (0.15 m/s),
  for `PLANNED_DRIVER.standingSeconds` (2 s, 120 fixed steps).
- **No progress:** its vehicle has gone `PLANNED_DRIVER.progressSeconds` (10 s; K, 2026-12-16) of
  steps without passing the farthest route station it has reached on this drive, laps included. A recovery sets that
  station again where it places the vehicle. Moving backwards is free within the count: one that gets past its
  farthest station before it fills asks for nothing.

Only running steps count: not READY, not after the run ends, not a step that recovered the vehicle, and not while it
explodes until its explosion's recovery (its no-progress count holds). Neither counts while it stands at its plan's
terminal (within `terminalClearance` and a cell of it: the road's end, a lane's end it waits to merge at, the
takeover's stop), where it waits by design. The player's own input is no driver's and asks for nothing. DEV sets the
no-progress count for the next runs (SAFETY NET); a reload restores `PLANNED_DRIVER`'s.

The fixed recovery policy is one immutable record (`RECOVERY_POLICY`) shared by every competitor; it holds
rules only, no live state or target resolution:

| Policy value        | Value    | Meaning                                                                                         |
| ------------------- | -------- | ----------------------------------------------------------------------------------------------- |
| `holdSteps`         | 44       | Consecutive fixed steps a condition holds before recovery (44 × 1/60 s ≈ 0.733 s)               |
| `stuckSpeed`        | 0.15 m/s | Speed below which a vehicle whose wheels drive counts as not moving                             |
| `fallDepth`         | 3 m      | Depth of the CG below the ground at which a vehicle has fallen                                  |
| `backtrackDistance` | 8 m      | Route distance recovery backs off, and a recovery's place steps back; loading coverage reads it |

The policy values are author values, neither derived from a model nor DEV settings: the wait (`holdSteps`), the stuck
speed and the fall depth among them (the fall depth K's, 2026-11-12). Recovery is not a run rule.

Every recovery is one: at rest, at the centre of the lane nearest the vehicle among those that run on across the next
seam, 8 m behind the farther of where it is and where it was last safe (K, 2026-11-12; the lanes that run on,
2026-11-17). Its reason (a condition, the contact response, wrong course or a manual request) changes neither its
speed nor its place.

Route recovery backs off from the farther of causal current chainage and last-safe chainage
([Vehicle physics](vehicle-physics.md#airborne-state-and-recovery)). The race owns target resolution: its
recovery placement (`recoveryPlace`: its target lateral from the lane field's `recoveryL`, behind any vehicle or
standing object in the way, see [Body contact](#body-contact)) is passed to recovery separately from the policy. Every
vehicle, driven or not, recovers to the centre of the lane nearest it (`recoveryLane`) of every lane there for its
vehicle (every lane wider than zero where none is) that runs on across the next seam: the lane the seam's lane order
hands across it (`carryAcross`'s reading) returns a lane beyond. At the Route's end every such lane is a candidate.
Where none runs on, which should not happen, the nearest of them all is taken and the lane field counts it
(`recoveriesNotRunningOn`, a development record). A driver whose vehicle a recovery placed drives on from there in
its next step: a lane driver (traffic keeping its lanes) takes the lane it was placed in as its own, and a racing line
driver (a rival, racing line traffic, the player's run driver or the takeover) takes the line from that lane's centre,
as on the grid.
Every spawn and recovery target, route-derived or explicit, passes one check (`supportedTargetSurface`): its l
lies within the coordinate domain (`lateralAt`) and its surface has a material. Targets are race-made, so a
violation is an internal invariant failure (`Error`).
Known recovery coordinates use the shared route. Observers resynchronize once, suppress reset
crossing credit and update the player
camera before rendering. Unrelated internal faults propagate.

## Product courses

A product course, one the game ships, is made by hand in one of two ways (K, 2026-10-24): an original course, raised
from its ROMs by the road data tool ([Original road data](original-road-data.md)), is mended in the course editor ([An
original's product course](#an-originals-product-course)); a real course, a circuit or a stage, is made from its
reference material, its maps and dimensions laid under the course editor, with the course editor and the course
command, and from the open data that [Reference data](NEXT.md#reference-data) lists (K, 2026-11-09). K's videos
check how a course looks; no course's curves are taken from video.

`tsukuba` (TSUKUBA) is the first product course: Tsukuba Circuit's four-wheel course, without the motorcycle chicane.
Its plan follows the centreline of the circuit's own survey drawing, as straights and arcs of whole-metre radii within
1.6 m of the drawn line, closed by solving the last arc and the two straights around the control line; the lap is
2,044.96 m. Its profile follows the drawing's longitudinal section, scaled against 5 m elevation samples of the
Geospatial Information Authority of Japan (5.1 m from lowest to highest). Lane widths follow the drawing's stations. The
road has no cant. Its three Sections are the circuit's timing sectors, whose ends are the checkpoints and the finish;
the grid stands after the control line, since a circuit's finish is the seam returning to its entry. The car grid
is 16 slots in two staggered columns 8 m apart, the pole in lane a (the left lane); the bike grid is 18 slots, three a
row in lanes a, b and c from the left, each slot 3 m behind the one before (9 m a row, 51 m from the first to the
last), its first at the car grid's pole. Bike grid slots lie at lane centres, about 5.7 m apart across.

Its scenery follows K's own onboard recordings, in the state of the front-camera recording: landmark sprites are cut
from their frames (sources and recipes under `content/sprite-sources/`), the sky is made from two of the front-camera
recording's frames, lamp posts and masts are drawn for the course, and barriers, fences and signboard walls are walls for looks. No barrier is solid yet: the course limits at
the verges' outer edges keep vehicles in. CLUBMAN times it.

OUTRUN's roads (six, `outrun-a` OUTRUN A to `outrun-e` OUTRUN E, from COCONUT BEACH, each one of the original's
routes to a goal, named by its goal and, for C's two, the side it begins by, LEFT or RIGHT ([OUTRUN road
data](outrun-road-data.md#outruns-roads)))
are LINEAR courses written by the road data tool from the original's road data ([OUTRUN road
data](outrun-road-data.md#outruns-roads)), which owns their plan, lanes, strips, hills, scenery, start, forks and goals. Each stage after a fork has its checkpoint where the original's
checkpoint banner passes the car, and the finish is at the last stage's end. Their scenery is the ROMs' sprites,
provisionally; where a road is chosen, its `parting` gate tells the HUD the side taken.

SUPER HANG-ON's courses (`super-hang-on-africa` AFRICA, `super-hang-on-asia` ASIA, `super-hang-on-america` AMERICA,
`super-hang-on-europe` EUROPE) are LINEAR courses, each one of the original's four from its start to its goal, written
by the road data tool from the original's ROMs ([SUPER HANG-ON road
data](super-hang-on-road-data.md#super-hang-ons-courses)), which owns their plan, lanes, strips, profile, scenery, gates
and skies. Each stage has its checkpoint where its CHECK gate
passes the bike, and the finish is at the GOAL gate. Their scenery shows the original's sprites, provisionally.

TURBO OUTRUN's courses (`turbo-outrun-section-1` to `turbo-outrun-section-4`, TURBO OUTRUN SEC.1 to SEC.4) are LINEAR
courses, one for each of the original's four legs of four stages in running order, written by the road data tool from
the original's ROMs ([TURBO OUTRUN road data](turbo-outrun-road-data.md#turbo-outruns-courses)), which owns their plan,
lanes, strips, profile, scenery, gates and skies. Each stage but
a leg's last has its checkpoint where its CHECK POINT gate passes the car, and the finish is at the leg's last gate. Its scenery shows the original's sprites,
provisionally, and its rows of boards are dips across its road.

ENDURO RACER's course (`enduro-racer` ENDURO RACER) is a LINEAR course of the original's five stages in running order,
written by the road data tool from the original's ROMs ([ENDURO RACER road
data](enduro-racer-road-data.md#enduro-racers-course)), which owns its plan, lanes, strips, materials, profile, scenery,
gates and skies. Each stage after the first has its checkpoint
where its CHECK banner stands, and the finish is at the GOAL board. Its scenery shows the original's sprites,
provisionally, and its jumps are mounds across its road.

POLE POSITION II's courses (`pole-position-ii-fuji` FUJI, `pole-position-ii-test` TEST, `pole-position-ii-suzuka`
SUZUKA, `pole-position-ii-seaside` SEASIDE) are CIRCUITs of four laps written by the road data tool from the original's
ROMs ([POLE POSITION II road data](pole-position-ii-road-data.md#pole-position-iis-courses)), which owns their plan,
lanes, strips, profile, gates and skies: each its curve table's lap turning each of its rings once round ([Plan from a curve table](original-road-data.md#plan-from-a-curve-table)). Each finish is at its start line; their boards show the original's sprites, provisionally.

FINAL LAP 2's courses (`final-lap-2-japan` JAPAN, `final-lap-2-monaco` MONACO, `final-lap-2-italy` ITALY,
`final-lap-2-usa` USA) are CIRCUITs of four laps written by the road data tool from the original's ROMs ([FINAL LAP 2
road data](final-lap-2-road-data.md#final-lap-2s-courses)), which owns their plan, lanes, strips, profile, gates and
skies: each its curve table's lap turning each of its rings once round ([Plan from a curve
table](original-road-data.md#plan-from-a-curve-table)). Each finish is at its start line;
they show no scenery yet.

The originals' courses have no class now: a class is the game's design and names the courses it runs (K, 2026-10-31).
FREE PLAY drives them untimed, the field from the grid's front at GO, and their measured products are their racing
lines alone.

### An original's product course

A product course, `<original id>-product`, is a course document of its own (K, 2026-10-29): started once from its
original course's content and mended by hand from then on, in the course editor and by the course command; a later
change of the original reaches it only when K takes it. Nothing derives it. None is in the repository now (K,
2026-11-06), and none is made until K starts product courses again. A product course's placements show the original pictures with the original's collision widths until K's first
edit of a picture in the sprite editor makes its product picture ([Image assets](image-assets.md#sprite-operations),
`product-<original name>`) and renames its placements. It is in DEV alone, among the courses in the order the two
places are read, and its racing lines are measured as any course's. The original course, pictures, converter and
`--check` remain independent and unchanged; original far scenery is reused.

## Observation formats

### Course observations

`superoutride.course-observations` version 1 contains `id`,
`source: {kind:"video"|"analyzed-data",location,edition}`, calibration method/units and these arrays:

| Array                | Records                                                                   |
| -------------------- | ------------------------------------------------------------------------- |
| `samples`            | `{s,timeSeconds,curvaturePerMeter,grade,roadWidthMeters,heightMeters}`    |
| `spriteRows`         | `{kind,startS,endS,spacingMeters,side,offsetMeters,groundOffsetMeters}`   |
| `environments`       | `{s,label}`                                                               |
| `checkpoints`        | `{s,name}` observation markers                                            |
| `remasterDeviations` | Nonempty descriptions of departures/assumptions                           |
| `measurements`       | Raw frame provenance and numeric measurements, or empty for analyzed data |

Samples number 2 through 4096, are strictly ordered from zero to positive distance, and may have null
time/height. Environments begin at zero; checkpoints are ordered independently of game timing.

### Frame measurements

`superoutride.frame-measurement` version 1 contains `id`, `source`, `environmentLabel`,
`frames:[{path,timeSeconds}]` and `calibration`. Frame paths are relative to the request; each PNG is
at most 16 MiB and 4194304 pixels. Requests contain 2–4096 frames with increasing nonnegative times.

| Calibration record | Fields                                                                                                                |
| ------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `camera`           | `focalLengthPixels`, `centerXPixels`, `heightMeters`, `horizonReferencePixels`                                        |
| `horizon`          | `columns`, `top`, `bottom`, RGB-array `palette`, `tolerance`                                                          |
| `road`             | At least three distinct `rows`, `left`, `right`, `maxGapPixels`, `minWidthPixels`, `palette`, `tolerance`             |
| `hud`              | `x`, `y`, `digitWidth`, `digitHeight`, `spacing`, `count`, `palette`, `tolerance`, `maxMismatchFraction`, `templates` |

HUD templates map all digits 0 through 9 to equal-sized binary-string rows. Matching uses maximum
per-channel RGB difference; ambiguous road runs or missing/tied HUD digits fail. Measurements use a
calibrated planar pinhole approximation, horizon-based grade and integrated HUD speed. Output records
frame SHA-256, centers/horizon, HUD mismatch and geometric residuals. Sprites and semantic landmarks are authored observations.

## Course sounds

K's decisions (2026-10-31 and 2026-11-11): a course's music goes with the course. Its sounds are a document under
`content/course-sounds/` (`superoutride.course-sounds` version 1, `{format, version, courses, race}`), outside the
course document, so that changing them changes no course identity, record or measured product. `courses` names the
courses it serves, at least one, unique (an original's courses may share one; a product course takes its original's);
`race` names its race tracks, delivered music tracks by ID, 1 to 16, unique, in order. A course is in at most one
document; a document may name a course not yet raised. The build admits them and the [course index](#course-index)
carries each course's race tracks, none for a course no document names. A run requested from the selection screens
plays its course's first race track ([run music](#run-setup)): from GO, after the signal (K, 2026-11-11), looped, pausing while the run is not live,
fading out at GOAL or GAME OVER. The jingles (signal lamp, GO, checkpoint, extension, lap, final lap, GOAL, GAME OVER,
new record) are the game's effects until their fields are made ([NEXT](NEXT.md#music-and-jingles-with-the-course)).
SUPER HANG-ON's four courses play K's recordings, stand-ins until the internal sound source plays them (K,
2026-11-11): AFRICA OUTRIDE A CRISIS, ASIA SPRINTER, AMERICA WINNING RUN and EUROPE HARD ROAD. So do OUTRUN's six,
A MAGICAL SOUND SHOWER, B PASSING BREEZE, C LEFT SPLASH WAVE, C RIGHT CRUISING LINE, D CAMINO A MI AMOR and E STEP ON
BEAT, and ENDURO RACER's ENDURO RACER IN GAME.

## Course texts

`content/course-texts.json` (`superoutride.course-texts` version 1, `{format, version, courses: [{id, name,
description}]}`) holds every course's official display name and English description, outside the course document, so
that changing them changes no course identity, record or measured product. It lists the reference games' courses in
their order, TSUKUBA last, those not yet raised among them; the order is not used. The build admits it once: `id` is
unique and follows the course IDs' rule (nonblank, without surrounding whitespace, at most `idCodeUnits`); `name` and
`description` are nonblank text in the [text tiles'](image-assets.md#text-tiles) characters without surrounding
whitespace, at most `nameCodeUnits` and `descriptionCodeUnits` long ([limits](#numeric-and-resource-domains)). Every
course in either place has exactly one entry, its own, and a product course (`<original id>-product`) takes its
original's; a course without one fails the build, which names it. An entry without a course is admitted, and the build
reports how many there are. Descriptions are kept unwrapped; no screen shows them yet.

## Course index

The content build delivers one course index (`superoutride.course-index` version 10) so menus can show courses
without loading them. It lists every compiled course once, in the [course texts'](#course-texts) order, a product
course after its original (K, 2026-11-11: FREE PLAY lists the courses in it), as
`{id, name, description, type, maxLaps, gridSlots, buildSha256, raceTracks, map, figures}`: the course ID, its
[course texts'](#course-texts) display name and description, its [course sounds'](#course-sounds) race track IDs, the compiled topology type
(`CIRCUIT` or `LINEAR`), the document's `rules.maxLaps` and the number of grid slots of its start gate
that every run can use: the fewer of its grids' slots in use, 1 to 16 (`courseGridCapacity`), the compiled
course's build identity, against which records are kept, its map and its figures. Every other value comes from
the course document and its compilation. The map ([course map](../src/course/course-map.ts)) is the route's centreline
from the entry, one lap on a circuit, north up by the course's bearing, sampled every
4 m: `{centreline, start: {point, direction}, checkpoints, lengthMeters}`, points as `[east, north]` in metres from the
entry Section's origin, the start line's point and the road's unit direction there, the checkpoint gates on the route
and the route's length. The index cuts the centreline to the fewest of its samples that keep it within a thousandth of
its extent, the larger of its spans east and north, of them all (Douglas–Peucker), a fraction of a pixel at any size a
screen draws it, and writes points in whole metres, the length to 0.1 m and the direction to four decimals
(`COURSE_INDEX_MAP`).
The figures ([course figures](../src/course/course-figures.ts)) are what the road measures along the same route, for
the cards: `{profile, climbMeters, steepestGrade, corners, longestStraightMeters, tightestRadiusMeters, ascentMeters,
descentMeters, turnRadians, partings, road}`. `profile` is
the road's height above its start at 129 even stations from the route's start to its end; heights and grades are read
every 4 m, the climb is the highest point over the lowest, and the steepest grade is the largest rise or fall over run.
A bend is road turning on a radius of 1000 m or less; a corner is bends of one hand in a row that turn the road 15° or
more, counted to the left and to the right as `[left, right]`; the longest straight is the longest stretch without a
bend, and the tightest radius the tightest bend's, null on a road without one. A circuit's road closes, so a corner or
a straight across its line counts once. For the course's card (K, 2026-11-20): `ascentMeters` and `descentMeters` are
the heights the road gains and loses in all, read every 4 m; `turnRadians` is how far the plan turns in all, to either
hand, its curvature over its length; `partings` counts the [parting gates](#section-gates-and-run-settings) along the
route. `road` is the road holding each Section's centre lane, read every 4 m: `{widthMeters: [least, most], lanes:
[least, most], surfaces}`, its width edge to edge, its lanes wider than 0, and `surfaces` the materials under its lanes'
centres as `[material, share]`, each material once with its share of the readings, the larger first. The index writes
heights, the climb, gains, losses and widths to 0.1 m, the grade, the turning and the shares to a thousandth and the
straight and radius in whole metres (a material whose share rounds to 0 is left out), and admits what the cards have room to write (`COURSE_INDEX_FIGURES`): heights
within 9999 m of the start, a grade up to 9.999, 999 corners to either hand, a straight up to 999999 m, a radius up
to a bend's 1000 m, gains and losses up to 99999 m, turning up to 99999 rad, 999 partings, a width up to 999.9 m and 99
lanes; its surfaces' shares sum to 1 within their rounding.
Admission requires exactly the delivered course entries of the manifest, each
once, the rules for names and descriptions (the course texts'), laps (only `CIRCUIT` has more than one lap) and
grid slots, and a map of points of two finite numbers, at least two on its centreline, at most 998 checkpoints (so the
cards write a course's stages in 10 columns), a unit start direction and a positive length. Every screen that shows a
course's name or map takes it from the index. A run's rivals
that start from a grid fit it: at most its slots in use less the player's (`gridRivalCapacity`), which run
resolution checks (FREE PLAY's rivals, drawn after admission, on either grid) and FREE PLAY's request cuts RIVALS to;
RACE entries that appear on the road do not stand in the grid and do not count. The first entry is the default
course.

## Course loading

All selected-course inputs and generated vehicle/timing data are ready before ticks. The shared
compiler expands saved constructs and builds immutable fields for every reachable Section.
Aliases share canonical records and each reusable Section's field; repeated circuit occurrences
reuse the single source. Input or compilation failure publishes no partial reader or run.

Replacement suspends input, audio and ticks, shows coherent loading/failure state and supports retry.
Stale arrivals cannot replace a newer selection. Resume uses a fresh clock and cleared input ownership.
Driving previews use the same compiler/readers, camera, renderer and mechanics as the browser.
