# Courses

This document owns saved course data: a course document's fields and domains, how it is authored and compiled into the
Route every vehicle shares, the product courses, and the documents that go with a course (sounds, texts, the index).
[Series and races](series-and-races.md) owns what is raced on a course; [Architecture](architecture.md) owns coordinates
and geometry; [Image assets](image-assets.md) owns image formats and compilation.

## Course vocabulary

A Section is a reusable finite road/content chart. A Boundary is a longitudinal lateral edge. A Section's cross-section
is its lanes and the medians between them; a road is lanes touching side by side. A course is its Sections in order:
the next Section is the next in the list, and after the last comes the first on a circuit and nothing on a linear
course. A Section's exit leaves its end by a lane of one road for the next Section's start; the compiled seam between
them is a Link.
A RouteOccurrence is one visit of a Section in the shared Route, with its incoming Link and fixed
route coordinates. CompiledCourse is the immutable compiled course. Every actor uses the same Route.

A Strip supplies color, material or both between its own lateral edges. Section Strips are ordered;
color and material overwrite independently. Compiled Sections publish their two cross-section tables.

Checkpoints, starts, finishes and environment changes are independent of Section boundaries.
Source identity, traversal identity and race credit are distinct.

## CourseDocument

The saved format is compact UTF-8 JSON. All declared fields are required; explicit null represents
absent optional content. Unknown fields fail. Arrays preserve saved order; object-property order and
whitespace do not affect identity. Normalized records use schema field order and convert negative zero to zero; the
authoring core and its tools save a course document that admits in that order. The format's `version` is written once,
as `COURSE_DOCUMENT_VERSION` ([course-document.ts](../../src/course/course-document.ts)); a reader admits that version
alone.

```text
CourseDocument {
  format: "superoutride.course", version,
  kind, maxLaps, bearing,
  sections
}
Section {
  id, plan, profile: [{at, y, curveLength}], lanes, centerLane, centerLateral,
  boundaries, strips, sprites, crossings, environments, weather, gates,
  parting: {side, roadNotTaken} | null, exit: {lane} | null
}
```

### Geometry and reference records

| Record       | Fields                                                                              |
| ------------ | ----------------------------------------------------------------------------------- |
| Straight     | `kind: "straight"`, `id`, positive `length`                                         |
| Arc          | `kind: "arc"`, `id`, positive `length` and `radius`, `turn: "left" \| "right"`      |
| Position     | `at: {joint, offset}`; interval `start`/`end` use the same `{joint, offset}` value  |
| Lane         | `kind: "lane"`, `id`, `width`                                                       |
| Median       | `kind: "median"`, `width`                                                           |
| Width        | a number, or `[{at, width}]`                                                        |
| Lateral line | a number, or `[{at, lateral}]`                                                      |
| Boundary     | `id`, `knots: [{at,lateral}]`                                                       |
| Parting      | `side`, `roadNotTaken`: the [parting](#section-gates-and-run-settings) it begins at |
| Exit         | `lane`: the lane the Section leaves by for the next                                 |

Courses and their images lie in two places under `content/`: the originals' place, `content/originals/`, holds the
original courses and pictures, which the road data tool raises from the ROMs alone and no person edits (what a person
may touch of an original's course is [Original road data](../originals/README.md#rules-of-the-originals)'s Ownership's);
every other course lies in `content/courses/` and every other image in `content/images/`. The build reads both,
`content/courses/` first, and refuses a course ID or an image name found in both (`readContentPlaces`). A course names
its images: each name is the file `<name>.json` in either place's `images/` (the image's file name without `.json`). The
build works out each image's identity from its bytes; the delivery manifest's `image` entry of that name delivers them,
checked against its digest. A course's images are exactly those it names, at most `images` of them; `text-tiles` is the
delivered text tiles and names no course image. What of an image a course's identity holds is what runs read of it, as
the [identity](#compiled-identity-and-project-publication) rule says: a solid sprite's dimensions and a tread's lying
texels count, any other pixel or color does not. [Development](../guide/development.md#build-outputs) owns the index and output
layout.

A course's display name and description are its [course texts](#course-texts), outside the course document, which
carries no name.

IDs are opaque nonblank strings without surrounding whitespace and compare exactly. A course's only
identifier is its file name without `.course.json`, which is also its manifest ID; the document carries
none, and the compiled course receives it from its catalog. Section and asset IDs each have a document-wide scope.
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
`{kind:"sprite",image,palette,at,lateral,groundOffset}`, with an optional `passable`, an optional `near`, an optional `tread` (absent: no tire treads it,
[Treads](#treads)), an optional `cycle` and an optional `goal`, `true` alone (absent: it stands on every lap). A `goal` placement stands at
the GOAL alone (K, 2026-12-30): on a circuit's road past the run's last FINISH, drawn and solid there as any other and
nowhere before, so never in a run without a last lap. No racing line keeps clear of it. A tread's or a linear course's
is `invalid_placement`. `cycle` is `{seconds,images}`: one to `spriteCycle` images that it shows in turn after its own,
its own and each for `seconds`, and then its own again (absent: its own alone), each in the placement's `palette`: what
moves is drawn picture by picture, a lit sign's looks too, and nothing moves by its colors alone (K, 2026-12-31). Its body,
its height with it, is `image`'s. A movable object standing or flying whole goes on through its images; one that breaks
breaks as `image`. A tread's is `invalid_placement`.
`image` names a sprite image; `palette` is a required nonempty name
without surrounding whitespace, declared by that image, or through a change of sky a pair `{from, to}` of them: the colors
of `from` mixed toward `to`'s, code by code, by the share of the change where it stands, as the ground beneath it, and
`to`'s outside a change ([Image assets](image-assets.md#background-transitions)). What moves and a tread have one palette
(`invalid_placement`). To use its default color, write the image's
`defaultPalette` name explicitly; arrays, null and omission are invalid. Compilation rejects unknown
names with `unresolved_reference` at the sprite's `/palette` JSON Pointer.
`groundOffset` is height above the authoritative road height, in metres, negative for a board reaching below the
ground. An image not anchored at its bottom edge (its `anchorY` given) folds at its anchor, so it is placed at the
ground alone: a `groundOffset` other than 0 is `invalid_placement` at `/groundOffset`.
Each expanded placement resolves `lateral` at its own s, so repetitions follow referenced Boundaries.
Compilation shares one immutable resource for each image/palette-name pair across Sections; the
renderer borrows the compiled decoded image and materializes one palette variant per resource, and one for each placement within a change. Sprites have no authored identity: compilation expands a Section's sprites once, in document order and within
`spritePlacements`, into its placements, each with its resolved position, lateral and sprite image, and a placement's
index is its identity; the solid objects and the appearance are both compiled from that one list.

A placement is solid as its `image` is: what a vehicle meets, and whether a hit throws it, is the image's `body`
([Image assets](image-assets.md#completed-sprite-images)), written once for every place it stands at (K, 2026-12-31). An
image without one is scenery vehicles pass through (grass, bushes, people). `passable`, optional and only `true`, lets
vehicles through a placement whose image has a body, as a board over the road does; where the image has none it is
`invalid_placement`. An original's thing of several pieces baked whole is one image whose body's parts are its pieces'
bodies, and one whose reused standing pieces stay pieces keeps each piece's own body
([Things of several pieces](../originals/README.md#things-of-several-pieces)).
`near`, optional, starts a placement whose image's body is movable by itself (any other is `invalid_placement`; absent,
only a hit moves it): `{meters, along, across, up}`: a vehicle that comes
`meters` (0 to `objectNearMeters`) or less before it along the Route sets it off whole at `along`, `across` (right
positive) and `up` (0 or more) m/s, each within `objectSpeedMps` ([Points](puffs.md#points)), and, where it walks
across, `between` `[from, to]`: the laterals it turns back at, metres right of where it stood (`from` at most 0, `to`
at least 0, a micrometre apart or more; `up` 0 and `across` not 0, `invalid_value` otherwise; the field is absent where it walks on, and a
crossing car's `near` has none, `unsupported_feature`). A hit throws every movable object at one elevation,
`LAUNCH_RADIANS` (30°), and breaks it into the pieces of its own
picture (`brokenPieces`, one for a small one), in every original alike (K, 2026-12-19); one started moves whole.
A movable object weighs `MOVABLE_DENSITY`, 1.5 kg a square metre, times its face, its part's width by its picture's height: the density at which the median face of
what BIG RUN's program breaks weighs 40 kg (K, 2026-12-19). Each picture a movable placement shows in turn casts a
shadow and stands on its bottom edge, as its own does (`invalid_placement` at `/cycle`); the object and each of its pieces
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
colour it uses in its placement's palette, its back its face upside down (`piecePlates`). It is seen at `PLATE_STEPS` (8) angles from face to back,
step k at k / 7 of a half turn θ: its face `|cos θ|` as high, each row the nearest of its own (no colours mixed), over
its edge a texel high where `|sin θ|` is a half or more, its back where `cos θ` is below 0. Each step stands on its
bottom edge and casts its shadow as a board does; none turns in the screen. The steps are baked once for each piece in each palette.
([Shadows](architecture.md#shadows)).

Section `environments` is an array at the same level as `strips` and `sprites`, with at least one element; every
Section has a compiled appearance. The environment list must begin at s=0.
An environment element is `{at,name,background,window,transition}`, with an optional `swap` and an optional `light`, or a `repeat`. Its
background is `{image,horizonY,yawOrigin}`, naming an image that uses the tiled background format, with an optional
`palette`, one of the picture's other palettes (absent: its own colors; an unknown one is `unresolved_reference`), or `{color}`, one RGB555 color
over the whole frame, above the horizon and below it. Its window is null or `{image,lateral,groundOffset}`, naming a
face, an image standing across the road at its knot, whose opening it is ([Tunnels](#tunnels)); a face that lies on
the ground, or whose opening at its base point is not closed left, right and above, is `invalid_appearance`. `transition` (metres, 0 or more) is how far from its knot its background takes to replace the
one in force, 0 at once, and `swap` (0 or more, less than `transition`; absent: `transition`) how far its picture takes where that
changes sooner than the colors ([Image assets](image-assets.md#background-transitions)); an environment with a window
changes at once (`invalid_appearance`). `light` (absent: white) is the light the vehicles are seen in, the RGB555 color
white has in it: a course's own pictures name their palettes of the time, and a vehicle, which belongs to no course, is
seen in the course's light where it stands ([Vehicle color](architecture.md#vehicle-color-and-brake-lamps); K, 2027-01-01). It
changes with the sky, by the same share. Sprite, background, window and weather references are a Section's only
relation to images: an
image without a delivered file is `asset_missing`, and a Section's images are exactly those its sprites,
backgrounds, windows and weather reference. After expansion, environment knots must begin at s=0 and strictly increase
inside `[0,Section.length)`, in expanded order. The compiler does not sort them.
Environment changes affect BG and labels independently of ground colors.
Background `yawOrigin` is an absolute angle in the authored Section coordinate frame: zero faces +Z
and positive degrees turn toward +X. Occurrence mapping adds the road's heading at the occurrence's start, continued
along the Route, as it is on the entry's own lap, so every lap maps the Section's yaw origin alike.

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
falls and its pictures, never its motion ([Weather](../originals/README.md#weather)).

The road under a stretch of rain is wet (`isWet`); snow and sand leave it dry, and the ground's snow is the ground's
color, not the weather's. A wet road's grip, sound and puffs are not made yet ([NEXT](../NEXT.md#stage-wx--weather-a-state-of-a-stretch-of-the-course)). Weather changes neither the sky nor the
ground's colors.

### Shared repeat

Strips, sprites and environment lists use one recursive shape:
`{kind:"repeat",every,count,elements}`. `every` is a positive metre spacing; `count` is an integer of at least 2
including the original occurrence. `elements` is nonempty and contains only elements of its enclosing list, including
nested repeats. One shared expansion implementation visits declaration order, then repetition index,
then child order. For index i, it adds `i*every` to every contained Position's resolved s, including
Strip `start`/`end` and decorative `at`. Nested offsets accumulate. Lateral expressions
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
its Section, placed at the knot as any other, with its image's body. A window's `image` names its face.

A tunnel is two environments with windows:

- the entrance's: its background one color, the inside's, and its window the entrance mouth's opening;
- the exit's: its background the sky in force at the exit, and its window the exit mouth's opening.

From outside, the inside's color and what lies within show through the entrance's opening, and through a short
tunnel the exit's opening beyond them. From inside, the frame is the inside's color but for what the exit's opening
shows. A tube is seen out of only through its mouths; the rule says that alone. The mouths' faces, walls and lights are
ordinary sprites, and Strips color the road; material declarations supply physical support independently, and a
tunnel's pictures add no collision: its course limits hold a car. An environment without a window is selected at the point the camera follows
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
colors through a change of sky: at each station it is `from` mixed toward `to`, code by code, by the share of the
change there ([Image assets](image-assets.md#background-transitions)), rounded to RGB555, and `to` outside a change. A
pair is the old and the new colors of the change in force where it lies, so a Strip with one lies within one environment
interval, from its knot to the next (`invalid_strip` otherwise). A road Strip's color may also be its colors by
distance, `{near, far}`: `near`, a color or a pair, and `far`, from 1 to 16 entries `{beyond, color}` whose `beyond`
(metres, positive) strictly increase. A ground row `beyond` or more metres ahead of the camera along the route takes the
color of the last entry it reaches, a nearer row `near`; each is mixed through a change as a color or pair is. A
Section's Strips with far colors are its ground beneath its other Strips: they come before every other color Strip, and
none of those is `"transparent"` (`invalid_strip` otherwise). A row draws the ground in its colors at its depth, then
the other Strips over it, the ground showing where they leave no color. A Section's far colors begin at no more than 16
distances (`resource_limit`), the ground compiled from each ([Architecture](architecture.md#ground-and-background)).
Material is a material ID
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

Decorative constructs carry color only. Stripes (a kerb, a striped or gradient road surface) are color Strips in a `repeat`, one Strip a
stripe of each color. All expanded intervals must fit the Section.

The numeric and resource table below bounds each element array, repetition, expansion work,
simultaneously active pieces, resolved spans and cached fields. Covered pieces still count;
a piece carrying both payloads counts once. Limits reject rather than truncate.
[Architecture](architecture.md#strip-rendering) owns averaging, immutable storage and pixel kernels.

### Course limits

A course has no walls and no ceilings (K, 2026-12-21):
it draws its ground and boards alone, and its limits stop a car. A tunnel's walls, a rail beside the road and the
narrow way under a bridge are boards, and where a car must not pass the material ends, so the limit stands there.

The course limits are the Section's barrier lines ([Body contact](driving-and-contact.md#barrier-lines)). They
run along the left and right outer edges of the covered material — the material table's outermost finite covered edges
as the compiler clips them, the lateral domain's edges before `MAXIMUM_VEHICLE_REACH` — and authors never write them.
A vehicle does not leave its course: the course limits are closed everywhere, along both sides and across the road at
a linear course's beginning and at its end (K, 2026-11-12), a circuit having neither. Where a seam's two Sections hold a side's course limit at different
laterals, the limit is closed across the road there, between the two (K, 2026-11-16): a vehicle inside the wider
Section's limit meets it as it meets a side limit ([Barrier lines](driving-and-contact.md#barrier-lines)). A place to fall is material-free
ground inside the limits. A course
limit pushes and the ground supports: behind a limit the ground continues
([Architecture](architecture.md#material-cross-sections)); inside the limits it is the material table, where
material-free ground is a hole that a vehicle falls through.

### Roadside objects

Compilation publishes each Section's solid objects, a physical product apart from appearance, in station order: each
`{s, l, width, bottom, top, movable}`, with `goal` where its placement has it, a solid width across the road at station `s` and lateral `l`, from height
`bottom` to `top`. A fixed object has no depth along the road; a movable one's footprint is the square of its width,
centred on (s, l), in contacts, drivers' sightings and placement alike, standing, flying or landed. Each part of the body an expanded placement stands with (`placedBody`) is one, its parts in their order: at its
placement's lateral plus its `across`, its width, from the road height plus `groundOffset` up its image's world height
(read from the image once, at compilation), and `movable` holds a movable body's mass, launch
elevation, number of pieces and start (`near`, null where none) (null for a fixed one). A solid sprite's height, width and mass thus come from its image: one edit of
it changes how the thing collides at every place. Vehicles meet standing objects as they meet each other
([Body contact](driving-and-contact.md#body-contact)). The picture each object is drawn by, its placement's index among the Section's
expanded sprites, is its appearance's (`objectPictures`, in the objects' order), never the object's: a picture only
drawn, placed anywhere among them, moves no object's data and no course [identity](#compiled-identity-and-project-publication).

An object is identified by its occurrence and its index among that occurrence's Section's solid objects. Whatever
becomes of it, knocked, started or landed, belongs to that passing of the Section: once the occurrence leaves the resident
Route it is gone, and the next occurrence, the next lap's, meets the object standing. A standing object has no state. One search finds the standing objects near a stretch
of Route: those of the resident occurrences whose route stations lie in it, across seams; drivers' sightings,
placement and contacts all use it. In the step vehicles push a movable object it is knocked: it takes the opposite of
the sum of its pushes on them as its horizontal force, and an upward force of that force times `tan(LAUNCH_RADIANS)`,
as the velocity change of that one step, and its contacts end. Its standing picture goes and it flies as its pieces
([Broken pieces](#sprites-and-environment), one a small object whole). Hit `HIT_HEIGHT` (0.5 m, a bumper's height)
over its foot, it turns as one body about the level axis across the push, at `ω = 12 · (HIT_HEIGHT − c) · v / H²` for
its level speed v, its height H and its centre's height c over its foot (the push's moment about its centre over a
plate's `m H² / 12`): forward over its top where it is hit above its centre, back where below, a low object hardly at
all. Each piece flies from its place in the picture at the object's velocity plus the turn's at its centre, `ω × r`
for its centre's place r from the object's: as the centres, each weighed by its share of the mass, sum to 0, the
pieces' momenta sum to the object's, and every piece turns alike. Flying, each piece is a point the air never catches,
under gravity alone (`VEHICLE_GRAVITY`), on its route position and height, stepped with the fixed step by the one
flight every flying point takes ([Flight](puffs.md#flight)); limits and other objects do not act on it. In the step
its height reaches the road height at its station it lands: it stays there, no longer solid, while its occurrence is held,
outside the Route or off any material included; a plate lands lying face up (its turn π / 2) and turns no more. The
race publishes each knocked object's pieces, each with its occurrence, object index, piece index, state (flying or
landed), turn (null for an object started, whole), route position and height. The view draws a plate at the step nearest its turn less the
camera's elevation over it: lying, the camera's elevation picks how flat it is seen.

A movable object with a `near` start is also started: in the step a vehicle comes within `meters` before it along the
Route (from where the vehicle was to `meters` past where it is), before any contact, it sets off whole, as its own
picture, at its speeds along, across and up (walking, mirrored while it walks back the way it did not set off). Started upward, it flies and lands as
a knocked piece; started level, it is carried at its speeds at its height over the road and never lands
([Points](puffs.md#points)). The race publishes it with the knocked pieces.

### Treads

A tread is a thing lying on the ground that a tire treads: a puddle, a drift of sand or snow, a patch of stones or mud
(K, 2026-12-18). It stays a thing, a lying picture, never baked into the ground's Strips. A sprite's optional `tread` is
`{material}`, a surface material's ID (`unresolved_reference` at `/tread/material` when the catalog has none);
absent, the placement is no tread. A tread's picture lies: one with no lying row (neither `lies` nor folding) is
`invalid_placement` at `/tread`, as is one whose lying rows are all transparent. Its shape is its picture's opaque lying
texels, those it continues sideways by too, as they lie on the ground, where the picture camera saw them, as the picture is drawn ([Pictures on the
road](architecture.md#pictures-on-the-road)). Compilation reads that shape once for each picture and publishes each
Section's treads, kept as data (each tread's place, material and its picture's shape, which the course's
[identity](#compiled-identity-and-project-publication) holds), with its ground. The held road's treads are one list, on
the Route's ruler (`createTreadReader`), so one lying across a seam is trodden on both sides of it, as it is drawn, each
with the Section it is written in. A point of the road is asked once what it stands on (`Footing`): the tread lying
there with its material, else the ground's material, and neither outside the coordinate domain. So a tire's grip and
rolling resistance on a tread are its material's (where treads overlap, the one drawn on top, [Pictures on the
road](architecture.md#pictures-on-the-road): each tread keeps its place among its Section's treads as placed, so a
picture without a tread changes no tread's order), and, with the Section's appearance, each tread's color, the
linear-light mean of its lying texels in its placement's palette, which is what it throws ([Puffs](puffs.md#color)).

A tread lies in its material's layer (`tread` in the [material document](vehicle-physics.md#material-vehicle-and-driving-documents)),
of depth `d` and density `ρ` (kg/m³), each depth provisional ([Calibration values](calibration.md#treads)); a tread of a
material without one is pushed aside by nothing. A loaded tire on it pushes the layer aside over the width `w`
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
`{vehicle, s, l, to, meters, speedS, speedL}`, and their palettes with its appearance; its vehicle and palette are admitted against the vehicle
catalog with the course (`admitCourseVehicles`, [Compiled identity and project publication](#compiled-identity-and-project-publication)).

The race keeps a car for each crossing of each resident occurrence, by that occurrence: it stands at its place, then
in the step a vehicle comes within `meters` before it along the Route (from where the vehicle was to `meters` past
where it is), or first pushes it, it sets off at its speeds along and across, as far as `to`, where it is gone once it has met what it met
in the step it came there in. It faces
the way its start drives it, against the road's heading where it is. It has no driver and meets no limit, object or
line; it meets every present vehicle as vehicles meet each other ([Body contact](driving-and-contact.md#body-contact)): a body of its
vehicle's footprint (a square), mass and overall height standing on the road, moving at its speeds, the vehicle taking
the push as from a vehicle (its contact begins as a `vehicle` contact) and the car the opposite push. Every vehicle
meets the car as it is at the step's start, or as it sets off by a vehicle coming near in it, and the sum of the pushes
changes its speeds once, so the order the vehicles are held in changes nothing. Once its occurrence leaves the resident Route it is gone,
and the next occurrence of its Section meets it standing. The race publishes the standing and moving cars, each drawn
as a vehicle is ([Browser](browser.md)); none is a competitor or traffic, and no driver sees one.

### Section gates and run settings

Section `gates` is an array with these records. Every `at` uses the enclosing Section's Position, and a grid slot's
`lateral` its start's Section's lines. Only checkpoint and finish gates have IDs, and
those IDs are unique across the whole course, including across the two kinds. They are stable keys
for author-confirmed time limits. Array order supplies checkpoint order within each Section.

| Kind         | Fields after `kind`                                    | Placement                                                                                                         |
| ------------ | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `start`      | `grid`, `bikeGrid`                                     | Exactly one, in the first Section or a circuit's last                                                             |
| `checkpoint` | `id`, `at`                                             | Increasing Section positions after zero, through a continuation's terminal station and strictly before its finish |
| `finish`     | `id`, `at`, optional `seesOff`, `crowd` or `handbrake` | One, in the last Section; on a circuit, at its end                                                                |
| `joining`    | `at`, `lane`, `parting`, `courses`                     | Increasing Section positions from zero through its end                                                            |

A finish's `seesOff`, `{before, over}`, makes the run's ending there the camera standing `before` metres short of the
line, having slowed over its last `over` metres of road, while the player drives on and away
([Architecture](architecture.md#camera-and-fixed-metric)); absent, the camera follows the player to its stop.

A finish's `crowd`, `{images, seconds, palette, run, groups}`, runs in round the player once it
stands past the line ([Series and races](series-and-races.md)). It is people drawn as one, running left: `images` shown in
turn in `palette`, each for `seconds`. Each of `groups`, `{ahead, from, to}`, runs straight across the road, `ahead` metres on
from the player, from `from` metres beside it to `to` (right positive) in `run` seconds, and runs on the spot there. One
running right is drawn mirrored, and the groups are spread over the pictures' turn, so that no two step alike.

A finish's `handbrake`, `true` alone, has the player end its stop past the line in a turn by the handbrake
([Driving and contact](driving-and-contact.md)). A finish has one of the three endings at most.

A start gate has two grids, each a list of slots `{at, lateral}`: `grid` serves every run, and `bikeGrid`, when it is
not null, serves a run whose competitors all ride bikes, in place of `grid`; a run with a car starts from `grid`. Which
one a run starts from thus depends only on its field's vehicles, in every mode (`courseStartGrid`). Slots are listed in
grid order, from the front of the grid to its back: their route s never increases along the list, and each slot holds
its grid's body (`GRID_BODIES`: a car's in `grid`, which holds a bike's too, a bike's in `bikeGrid`) clear of every
other's: two slots nearer than the body's length along the road and its width across, both, by more than the format's
step, are refused (`invalid_gate` at the later, naming both; `gridBodiesOverlap`, the one test the originals' grid rule
lays its places by too). A grid holds at most a run's sixteen competitors (`RUN_RULE_LIMITS.competitors`), one limit
with the run's: a run may use every slot. FREE PLAY fills the slots a run uses from the front: the rivals
in order, then the player, in the first when it has no rivals; a RACE's grid entries take the slots their class gives
them ([Run setup](series-and-races.md#run-setup)). Each slot of either grid must be on supported material, at/after its Section's start and
before the first checkpoint or finish gate there; a grid has at least one slot. Every delivered course's slots are
clear, besides, by the one rule of a vehicle's place that recovery keeps too ([Recovery](driving-and-contact.md#recovery),
`gridPlaces`): the kind's grid body (`GRID_BODIES`) lies whole on the centre lane's road there, and no fixed object
stands across its column from its rear to `PLACE_CLEAR_AHEAD` (32 m) ahead of it, whichever Section of the road holds it. The originals' grids are laid so ([The
grid](../originals/README.md#the-grid)). The grid a run starts from must hold its entries. Starting velocity is zero. At
a checkpoint or finish there is a road, and every lane wider than zero there is supported across its edges. Runtime
crossing width is the coordinate domain at the line. A checkpoint at a continuation seam belongs to the preceding
Section, while the runtime bounds use the successor's domain at that station. A circuit has exactly one finish; other
circuit Sections have none.

Where roads part, a Section begins: its `parting` is null, or `{side, roadNotTaken}`, the side, `left` or `right`, its
own road takes, and the IDs of two or more of its Boundaries, each running from its start, that edge the road not
taken (K, 2026-12-22). One naming a Boundary the Section lacks, one twice or one that begins
later is refused at that name. A Boundary's own name says nothing to the race, and a Section in which that road's
picture goes on is only drawn. The road not taken is closed by [barricades](#barricades). Only a linear course's roads part, and not at its first Section, which no road leads to (`invalid_topology`): a rival
with stages reaches each fork by its station, which on a circuit names a place and no lap. A run
reads the side of the next parting along the course when no checkpoint or finish comes before it (`nextParting`,
following the Sections in order; the road's end stops it), and the HUD shows it ([Product](product.md#9-hud)); a
competitor may leave there by the road not taken ([Race time and events](series-and-races.md#race-time-and-events)).

A `joining` gate is route information (K, 2026-12-21): where another road comes in, from `at`, on its Section's lane `lane`; the courses whose road it is, `courses` (one at
least, at most sixteen, by ID); and `parting`, the ID of the Section beginning at the parting where those courses left this
course's road, or null where they were never on it. Compiled `gates` keep each
Section's joinings in order, two at one place where the courses of one road left by two partings, each with its lane, its parting's Section and its courses; a rival running its own course
reads them ([Series documents](series-and-races.md#series-documents)). TOP SPEED REJOINED alone has them ([TOP SPEED
REJOINED](../originals/top-speed/road-data.md#top-speed-rejoined)).

`kind` is `CIRCUIT` or `LINEAR`: what comes after the last Section, the first or nothing. A run enters the first
Section. `maxLaps` is a position-free setting: an integer from 1 through 99;
non-circuits use 1. [Series](series-and-races.md#series-documents) own RACE settings. `bearing` is the compass direction of the road at
the first Section's origin, degrees clockwise from north in `[0, 360)`: presentation data that only the
[course map](browser.md#screens) reads, published as the compiled course's `bearing`. TSUKUBA's is 12 (the home
straight toward turn 1, from Drogger's detection point list; provisional); the other courses' are 0.

A course has a time limit when a class of a [series](series-and-races.md#series-documents) runs it. The build generates reference runs
and time budgets for those courses only, and only a class offers the checkpoint clock. An
untimed course runs FREE PLAY's classes only. Compilation requires the start, grid and finish coverage described
above for every course; each grid holds at least the player. Compiled `rules` retain `maxLaps`;
compiled `gates` provide the resolved grids (`grid`, and `bikeGrid` or null) and per-Section landmark intervals to race
and tools.

### Barricades

Every road not taken is closed by barricades (K, 2026-12-31), SUPER OUTRIDE's own on every course: a course writes its
[partings](#section-gates-and-run-settings) alone, and compilation closes the lanes and stands the barricades by one rule
(`compileCourseClosures`, `BARRICADES`). A course whose roads part names their pictures with its other images:
`fork-barrier` where its road goes right and its mirror `fork-barrier-mirrored` where it goes left, the arrow to the
road taken; 1.2 m wide and 1.0 m high, the size of a common A-frame barricade (K, 2027-01-01), movable, so that a hit sends
it flying.

- **The lanes that close** are those before the parting on the side not taken of its line, lateral 0 at its Section's
  start: as many as there are 36 m before it. They close one by one from the outermost, one more every 36 m, the
  innermost 36 m before the parting, and stay closed to the parting. The lanes on that side past it are
  closed over its Section, where they end as the roads part.
- **The barricades** are few (K, 2027-01-01): one in the middle of each lane where it closes, if the lane is as wide as one
  there, and at the parting a row across the road not taken, as many as 3.5 m apart fit, evenly, clear of the open lanes.

A closed lane is road as any other to a vehicle. Drivers keep to its closing ([Lanes and the racing
line](driving-and-contact.md#lanes-and-the-racing-line)); a rival leaving by the road not taken does not, and bursts
through.

### Null meanings

Empty collections are arrays. CourseDocument nulls each have one meaning:

| Field                  | Meaning of null                                           |
| ---------------------- | --------------------------------------------------------- |
| Strip `color`          | Leave the earlier color channel unchanged                 |
| Strip `material`       | Leave the earlier material channel unchanged              |
| Strip `left` / `right` | That edge is open to negative / positive lateral infinity |
| Start `bikeGrid`       | `grid` serves every run, a field of bikes included        |

### Numeric and resource domains

All numbers are finite. `COURSE_DOCUMENT_LIMITS` in `src/course/course-limits.ts` is the single admission table for
saved documents, course compilation and supplied course images. An arc's radius has no ceiling but being finite: the
plan lays an arc and reads a point on it from the arc's start pose, never by subtracting its centre
([Architecture](architecture.md#plan-authority)), so a radius of any size keeps its points to the start's own precision.
These ceilings protect compiler resources; they are not rendering, resident-memory or device-performance budgets.
`jsonBytes` measures a saved course document's raw bytes before UTF-8 decoding and JSON parsing
(`readCourseDocumentBytes`, used by delivery, the build and authoring tools); an in-memory value given to
`readCourseDocument` has no byte ceiling.

Use 21 km as the planning envelope for the approximately 20.8 km Nordschleife, with a factor of two
for longitudinal detail and length. One Section can therefore hold nearly the whole circuit; the
planned circuit representation uses at least two Sections and does not divide the long Section's budget.
Assume 10 corners, 20 PVIs/profile knots, 30 authored decoration records and 220 placements per km.
The latter includes both verges at 10 m spacing (200/km) plus 20/km for signs and other sprites.
Every corner can receive two kerbs and lettering: kerbs can cover both sides of the entire
21 km at 1 m stripes, with 100 lane dashes/km and up to 10 two-character markings/km. This is
conservatively 3000 expanded pieces/km; detailed glyphs and inherited edge points consume that budget.
Counts are rounded upward to powers of two after the stated margin, except the metre ceiling.

For the Sections, Cool Riders' 50 stage positions dominate the selected master list. Allow two Sections per position,
then round 100 up to 128. This also contains the selected linear courses (up to 18 named stages). These are capacity
assumptions, not a reconstruction of Cool Riders' exact map.

| Scope / table key                                                                                                 |            Ceiling | Basis                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------- | -----------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Document `jsonBytes`                                                                                              |       64 MiB UTF-8 | 50 stages × 2 km/stage × 1000 records/km × 256 encoded bytes/record × 2, rounded up                                                                                                   |
| `idCodeUnits`                                                                                                     |                128 | 64-character stable paths/names × 2                                                                                                                                                   |
| Course `sections`                                                                                                 |                128 | 50 positions × 2, rounded up                                                                                                                                                          |
| Images a course names (`images`)                                                                                  |               2048 | (50 × 16 local image types + 128 shared types) × 2, rounded up                                                                                                                        |
| Section `plan` elements                                                                                           |               1024 | (21 × 20 + 2) × 2, rounded up: height nodes' density, for plans that turn a road table's steps                                                                                        |
| Section `profile`                                                                                                 |               1024 | (21 × 20 + 2) × 2, rounded up                                                                                                                                                         |
| Each Boundary `knots`                                                                                             |               1024 | Same 20/km knot density and margin                                                                                                                                                    |
| Environment array and expanded Section `environmentKnots`                                                         |                256 | (21 × 4 + 1) × 2, rounded up                                                                                                                                                          |
| Section `weather` stretches (`weatherStretches`) / their `weatherImages`                                          |             64 / 8 | Far more stretches than an original's stage holds (three); a drop and its splash's four frames, with room to spare                                                                    |
| Sprite `spriteCycle`                                                                                              |                 16 | The longest turn an original's thing takes after its own look (WEC LE MANS 24's GITANES sign's)                                                                                       |
| Section `boundaries`                                                                                              |                 32 | 16 road, median, shoulder and outer Boundaries × 2                                                                                                                                    |
| Section `lanes` (lanes and medians)                                                                               |                 64 | Eight lanes each way with medians, with room for lanes that appear and end                                                                                                            |
| Section `spritePlacements` (expanded)                                                                             |              16384 | 21 × (200 + 20)/km × 2, rounded up; one sprite array, a repeat's too, may hold all of its Section's placements                                                                        |
| Each Strip array `stripElements`                                                                                  |               2048 | 21 × 30/km × 2, rounded up                                                                                                                                                            |
| Section `crossings`                                                                                               |                 64 | Far more than an original's stage holds (CISCO HEAT's STAGE 3, two)                                                                                                                   |
| `repeatCount`                                                                                                     |              65536 | Whole-length 1 m repetitions: 21000 × 2, rounded up                                                                                                                                   |
| `repeatDepth`                                                                                                     |                  8 | Four organizational levels × 2                                                                                                                                                        |
| Section `stripExpansion` (pieces and visited constructs separately)                                               |             131072 | 21 × 3000/km × 2, rounded up                                                                                                                                                          |
| Section `activeStrips`                                                                                            |                 64 | 16 base layers + 14 glyph/marking runs + 2 kerbs, doubled; counts hidden pieces                                                                                                       |
| Section `stripSpans` (all color and material tables)                                                              |            2097152 | The most a Section holds, FINAL LAP 2 MONACO's 0.8 M spans, doubled and rounded up to a power of two                                                                                  |
| Section resolved `boundaryVertices`                                                                               |              65536 | 32 Boundaries × 1024 knots × 2 for inherited vertices                                                                                                                                 |
| Course `gates` (also bounds each Section array)                                                                   |                999 | The stages a run counts, no more than its gates, in the HUD's three digits (`TEXT_FIELDS`)                                                                                            |
| Start gate grid slots (each grid)                                                                                 |                 16 | `RUN_RULE_LIMITS.competitors`: a grid holds no slot a run does not use                                                                                                                |
| `lengthMeters` (chainage, signed offsets and lengths)                                                             |            42000 m | 21 km × 2                                                                                                                                                                             |
| `lateralMeters` / `heightMeters`                                                                                  |   ±1000 / ±10000 m | 100 m lateral span / 1000 m elevation envelope, each × 10                                                                                                                             |
| Movable object `objectNearMeters`                                                                                 |              512 m | CISCO HEAT's balloons' 20,000 positions ahead at 25.4 mm (508 m), rounded up: the road is held that far ahead of every vehicle ([Architecture](architecture.md#plan-authority))       |
| A circuit's lap, at least (`lapMeters`)                                                                           |              608 m | Twice the live window and `MAXIMUM_VEHICLE_REACH`: about a vehicle each place of the lap is held once in it, and two vehicles at its two ends do not touch across the rest of the lap |
| Movable object `objectSpeedMps`                                                                                   |            400 m/s | BIG RUN's dust's fastest, 95 units a tick at 34.3 mm, 30 ticks a second (98 m/s), × 4                                                                                                 |
| `imageEncodedBytes` / `imageMasterTexels` per image                                                               |   16 MiB / 2097152 | The largest picture, WEC LE MANS 24's `weclemana-joined-01a`, rounded up to a power of two; 8 encoded bytes/texel                                                                     |
| Unique course images `imageTotalEncodedBytes`, their and their cast shadows' texels (`COURSE_PICTURE_AREA.total`) | 128 MiB / 67108864 | The most a course holds, CISCO HEAT STAGE 4's 32.1 M, doubled and rounded up to a power of two; allow 2 encoded bytes/texel                                                           |

`COURSE_TEXT_LIMITS` in the same file holds the [course texts'](#course-texts) ceilings:

| Course texts key       | Ceiling | Basis                                                                                                   |
| ---------------------- | ------: | ------------------------------------------------------------------------------------------------------- |
| `nameCodeUnits`        |      40 | One row of the 40-column text grid                                                                      |
| `descriptionCodeUnits` |     190 | The box the descriptions were written for, 38 columns × 5 rows, until the course card's design sets one |
| `entries`              |     256 | The reference games' 66 courses × 2, rounded up                                                         |

Sprite and environment expansion each allow at most `expandedLimit * (2*repeatDepth+1)` work visits: one leaf plus up to
one repeat node and one iteration per permitted nesting level. The Section ceilings on Strip work and products — the
expansion's visits to elements and repeat iterations and its expanded pieces (each counted separately against
`stripExpansion`) and the spans its tables resolve into (`stripSpans`), transparent ones too — count the Section's Strips,
color and material tables alike; a table stops at the ceiling as it is made.
This bounds empty nested repetitions as well as
visible output. Sprite element arrays use the same 30 authored records/km × 21 km × 2 planning density as Strip arrays,
rounded up to 2048; expanded placements retain the 220/km basis.

The ceilings are independent admission fences, not a promise to accept their Cartesian product.
Slab crossings depend on geometry, so input counts alone
cannot guarantee derived counts; compilation checks the actual products and rejects excess.
The 21 km density case, a nearly 42 km case reaching plan element/PVI/knot/Boundary/Strip/placement ceilings,
and 50- and 128-Section three-choice graphs are disposable measured probes; their times, memory and
compiled counts belong in the PR. Images have their own aggregate bound; each named image is one source. It and
the shadow it casts each meet `imageMasterTexels` and count toward the total, before either is allocated
(`src/image/picture-area.ts`); a vehicle sprite set's pictures and shadows meet `VEHICLE_PICTURE_AREA` alike. Authored
JSON size does not include the separately supplied image bytes.

A Section's plan is its centreline from its origin facing +Z: straights and arcs in order, each `length` metres along
the centreline, an arc turning `length / radius` radians to its `turn` side. The Section's length is the sum of the
lengths. A plan has at least one element, no straight follows a straight, no arc follows an arc of the same
radius and turn, and an arc turns less than once round, `length / radius` below 2π, so that a point about its centre has
one place on it (`invalid_plan`). Its joints are each element's start and the Section's end, `"end"`. A Position
resolves its joint's station plus signed offset, and is measured from the joint nearest that station; of two as near,
the earlier (`invalid_position` otherwise). So a Position is written one way, and a thing near a curve moves with it
when the road before it is edited. Stations must lie in the finite Section and intervals must be
positively representable. Resolved Lateral values also obey the lateral ceiling.
Palette size, RGB555 range, SHA-256 length and angle units
are format values, not entries in the resource table. Run rival/lap/time-margin rules remain owned by
`RUN_RULE_LIMITS`, shared with run admission and controls rather than copied into document limits.

Limit-only revisions retain the format version. The compiler identity identifies compiled products: it advances
when a revision can change the product of an accepted input, and a revision that only narrows or only widens
admission keeps it, since every course accepted both before and after compiles to the same product. Existing inputs must still satisfy the current
ceilings; no migration reader or grandfathered limit set is provided.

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

## Cut lines, Links and order

Each Section's native frame is its plan's: its origin, facing +Z. It owns its full `[0,L]` ruler.
The first Section's native frame is the world frame. A Section's entry is the cut
at `s=0` through its centre lane; its exit's cut is `(s=L, lane)`. A Section a Link enters begins with exactly one
road at `s=0`; the first Section of a linear course may begin with any number (`invalid_link`). A Section with an exit
ends with exactly one road, the one its exit lane is in (`invalid_topology`): roads do not part at a seam.

The course is its Sections in order (K, 2026-12-22): each Section but a linear course's last has an exit, and the
exit leaves for the next Section in the list, a circuit's last Section's for the first; a linear course's last
Section has none (`invalid_topology` otherwise, at the Section's `exit`). Nothing else names the next Section, so
moving a Section in the list changes the road. A circuit has two Sections at least, and its lap is
`lapMeters` long at least ([Numeric and resource domains](#numeric-and-resource-domains)). The compiled course publishes
`kind` as `course.type`, and each compiled Section its `exit`, the Link to the next Section (null at a linear course's
end).

An exit's `lane` is wider than zero at `s=L`. It continues as the next Section's centre lane, and the lanes either side
of it, in order, as the lanes either side of that: the two roads have as many lanes, the exit lane in the same place,
and each pair's widths agree within 1e-7 m (`seam_edge_mismatch`). So lanes are added or ended only inside a Section,
where a width reaches zero. The rigid yaw/translation maps the exit lane's centre and heading at `L` to the next
Section's centreline and heading at zero. The Link carries heights as it carries the plan: its rise is the leaving
Section's height at `L` less the next one's at zero, a difference within 1e-8 m being roundoff that carries none; the
next Section's heights plus the rises crossed continue the road's. Profile grades agree within 1e-10.
These bounds cover double-precision evaluation of boundaries, plan coordinates and rigid rotation over the checked
domains: a Section's native coordinates within its ruler (`lengthMeters`) and a lateral (`lateralMeters`) of its
origin, 43,000 m, heights within `heightMeters`, and composed translations over `sections` such Sections; they are not
a visual or driving allowance.
Other boundaries, materials, Strips and appearance may change at the cut.

A circuit closes (K, 2026-12-23): its Links, one after another from the first Section, lead back to the place, heading,
height and lateral that Section began at, each within a seam's own tolerance above (1e-7 m, 1e-10 rad, 1e-8 m and
1e-7 m), so that every lap lies where the first does. One that does not is refused (`open_circuit`, at `/sections`,
with what it misses by). A race whose laps do not lie on one another is a LINEAR course, its laps laid end to end ([WEC
LE MANS 24's](../originals/wec-le-mans-24/road-data.md)).

## Course authoring operations

The authoring core reads and edits course documents for the course command, as functions from a document (and arguments) to a document or a result, free of Node and the DOM
([`tools/authoring`](../../tools/authoring)). The document stays the one source: every result resolves through the course compiler's functions.

**Form.** `readCourseStructure` lists every element of a course an author draws or edits, by Section: plan elements at
their joints and the Section's end, PVIs and their vertical-curve ends, Boundaries (their written knots, and every
vertex the compiler resolves, written or inherited from a referenced Boundary), repeats, Strips,
texts, sprites,
environments, gates, grid slots, `centerLateral` and lanes (each lane's centre line), and each Section's exit, with the course's `kind`. Each element has the JSON Pointer of its
record (a repeated element's one authored record), whether it is written or derived (and from what), every Position
as written (`joint`, `offset`) and resolved (`s`), every lateral as written (a number, or a Boundary and offset) and
resolved at the element's station (`l`), the repetitions enclosing it (each repeat's Pointer, the copy's index (0 the
original), its `count` and `every`, outermost first), its resolved height and plan `x` and `z`, and resolved lines for
Boundaries and Strip edges. Repetitions expand with `expandCourseElements`, Positions with
`resolveCoursePosition`, Boundaries with `compileCourseBoundaries` and laterals with `resolveCourseLateral` and
`resolveLateralInterval`. A document admission rejects is read as far as it goes: the result keeps admission's first
diagnostic, and each element that does not resolve carries its problem (code, message and Pointer).

**Edits that keep form** ([`course-edits.ts`](../../tools/authoring/course-edits.ts)) change written numbers and nothing
else, returning the new document with each changed value's Pointer, before and after, or the reason the edit cannot
be made, leaving the document unchanged. `setCourseNumbers` sets values where a number is written (a plan element's `length`
or `radius`, a PVI's `y` or `curveLength`, a repeat's `every` or `count`), refusing a Pointer that holds anything else.
`moveCourseElement` moves an element along and across the Section as written: each Position's `offset` (its joint stays)
and each lateral's number, or a reference's `offset` (the reference stays); a repeat copy's record is its original's,
so moving any copy moves the original and every copy. A move can
be limited to some fields (a gate's `at`, a Strip's `left`) and snapped: each changed value goes to the nearest
multiple of a step, nothing else. Derived points do not move. Setting a plan element's `length` moves the joints after it, and what is measured from them, by the change; setting
an arc's `radius` keeps its length, so what follows keeps its stations and turns. `addCoursePlanElement` inserts a straight or arc with a new id; `removeCoursePlanElement` is refused
while a Position in its Section measures from its joint.
Lane edits ([`course-lane-edits.ts`](../../tools/authoring/course-lane-edits.ts)) change a Section's lanes the same way: a
lane's or median's width is set by number where a number is written, and each value of a width written at Positions
moves and is set like any element; `taperCourseWidth` writes a width's values at two stations, from what it is at the
first to a chosen width at the second, removing those between and keeping those after (one number when they are all
written the same), and `removeCourseWidthKnot` removes a value between the first and the last; neither leaves a width zero all
along, which the format does not write. `addCourseLane` inserts a lane, with
a new id, or a median; `removeCourseLane` is refused while anything names the lane (a reference, a grid slot, an exit or
`centerLane`); `moveCourseLane` moves a lane or median one place along the order. `setCourseCenterLane` chooses the
centre lane; every absolute lateral keeps its number, so the lanes move across the centreline by the new centre lane's
centre.
`normalizeCoursePositions` measures every Position again from the joint nearest its station, the station kept and the
offset written to 1e-9 m. Every edit and operation that changes form ends with it over the Sections it changed, so a
plan edit, whose joints move, and a move past a midpoint between joints leave each Position written the one way; the
rewritten Positions are among the changes. An edit may produce a document admission rejects; the compile's
diagnostics then say why.

**Operations that change form** ([`course-forms.ts`](../../tools/authoring/course-forms.ts)) are made only when an author
chooses them. Each returns the new document, each changed value's Pointer, before and after, and the shift: the largest
move, in metres, of anything the Section resolves (plan points, stations, heights and lines, paired in order with the
repeats expanded); or the reason it cannot be made, leaving the document unchanged. A move that is not known, as when
an edge no longer resolves, is refused where it stops resolving, never told as none. An operation on a course that admits leaves one that admits: else it is refused with the format's diagnostic. Numbers an operation computes from
resolved values are written to 1e-9 m, which drops floating-point noise.

- `explodeCourseRepeat` replaces a repeat by the elements it stands for, in place, one level at a time: copy k is the
  repeat's elements with every Position's `offset` moved by k × `every`, as the course expands it. The repeat alone is read as the format reads
  one, so a draft's other values do not matter, and it is refused where its list would hold more elements than the
  format admits, or all it stands for, the repeats inside expanded, is more than a course expands. Its shift is 0.
- `combineCourseElements` replaces elements of one list by a repeat when they are one block (one element in station
  order, or several in list order) repeated at one spacing: each copy is the same, whatever order its fields are
  written in, but for its Positions, and each Position's station on the Section's ruler (its joint's station plus its
  offset, whatever joint it is measured from) is the first block's plus k × the spacing. The repeat holds the first
  block, in the first element's place, its Positions measured from their nearest joints; the copies' own joints are not
  kept, as the repeat measures every copy from the first block's joints at one spacing. In a Strip list (a Section's, or a
  repeat's elements in one), whose declaration order decides which Strip overwrites which, the elements
  must stand together: an element between them is refused at its Pointer. With tolerance 0 only steps equal at the
  written precision combine; with a tolerance the steps are evened out within it. A list that takes no repeat is refused. Its
  shift is the one above. Exploding and combining again resolves to the same form in the same order; the written JSON,
  its joints and its field order, may differ.
- `bindCourseLateral` makes an absolute lateral a reference to a chosen Boundary, or to a lane's left edge, centre or
  right edge, its offset giving the same lateral at the element's station; between knots the line then follows that
  line. `unbindCourseLateral` makes a reference the
  number it resolves to at the element's station; between knots the line then runs straight. A Boundary cannot refer
  to itself, and a lateral the format writes as a number alone (`centerLateral`'s, a crossing's) is never a reference.

A shift within `FORMAT_STEP_METERS` (1e-6 m), the format's step, as reading one form through two compilations can leave
it, is none.

## Compiled identity and project publication

CompiledCourse contains canonical Section, plan segment, Boundary, lane, Link,
asset and landmark references plus immutable material tables. A circuit's cycle refers to the same Sections.
Owned records and arrays are immutable, including nested image data. Live actor, route-lock and
clock state belong to runs. Object identity is local to a compilation; cross-build identity uses digests.

A compiled course is two things: what runs read of it (`SectionRunValues`, its rules, gates and exits) and what it
looks like (each Section's `appearance`). Its identity is the digest of the first, handed over whole: neither a list of
its inputs nor a list of what to leave out makes it.
`dataDigest` (`src/core/data-digest.ts`) digests a value in its canonical form: arrays in order, an object's properties
and a map's entries in the order of their names, and each distinct value written once and referred to by its number,
however often it is held, so neither the order a
document or compiler wrote its keys in nor whether two equal values are one object changes an identity; a value whose
objects refer to each other names them (a Section met anywhere but in the course's list of Sections counts as its ID).
`buildSha256` is the `dataDigest` of what runs read with the compiler's record: the course's type,
rules, gates and Sections, in order — plan, lanes, Boundaries, heights, weather,
materials (each surface material's values), barriers, ground and treads, solid objects, crossings and parting — and
their exit Links. Where the plan lays the road (its segments' start poses, its Links' frames) is worked out from these
by sine and cosine and is none of them: an identity holds only numbers every engine computes alike, by
exactly rounded arithmetic, so a build and a browser give one course and one vehicle one
identity. A
change of a color (a crossing car's and a tread's too), of a picture's pixels outside a tread's lying texels, or of anything only drawn leaves the identity,
its measured products and its records as they are, and so does a picture only drawn placed among the others
(the run reads no picture's index); a change of the road, a material's values, a solid sprite's
dimensions, a tread's lying texels, a course limit's Boundary or the compiler changes it. The digest counts a compiled value's
data and leaves out its methods, so a reader whose answers runs read keeps what it reads as data beside its methods
(a barrier its Boundary, the ground its material and treads, a tread its picture's shape). `sourceSha256` is the delivered
SHA-256 of the course document, the [document identity](series-and-races.md#reference-times-and-clock) the catalog supplies; it names
the source and identifies nothing a run reads. The compiler is `superoutride.course-compiler`,
its record (`COURSE_COMPILER`) holding its Link and physical recipes; a compiler change
that changes what a run reads raises its version.

`compileCourseDocument` receives the images the course names, admitted. [Image assets](image-assets.md#course-image-sources) owns source formats and diagnostics.

`readCourseDocument` is the only course-document admission. Each caller that admits (delivery, the
content build, authoring tools) supplies its document path once, and receives a detached, deeply frozen
`CourseDocument`. `compileCourseDocument` receives that admitted value and does not admit it again.
The build delivers, under its name, each image the course names as its saved document's compact JSON; the delivered
course document is the admitted one. Results and input diagnostics follow the shared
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
documents](series-and-races.md#series-documents)), its texts against the course texts and its measured products against their
measurements ([Measured products](series-and-races.md#measured-products)).

## Shared route occurrences

All vehicles use one selected sequence of RouteOccurrences, including repeated circuit laps. Route
stations are 0 at the entry Section's beginning, negative before it where a circuit starts in its Section returning to
the entry (the Route then begins with that Section), and never rebase at seams. An occurrence's identity
and incoming Link distinguish a circuit's repeated visits.
[Architecture](architecture.md#coordinates-and-readers) owns transforms, reader composition and
extension/retention distances. Geometry/content indexes rebuild when
the shared sequence changes. All actors retain their route coordinates at a seam.

A driving scene requires run settings and compiled start gates, and checks the rearmost slot a run can start from
(the first sixteen of either grid, `courseStartGrid`) against the camera's distance behind the player (`D_cam`, 6 m
with the product camera): it must be at least that far from its Section's start, where the Route begins. A linear
course therefore lays at least that much road before its rearmost slot. A grid's slots stand in the
occurrence the Route begins with (`beginning`), at their route positions there. The road's beginning is a course limit
across the road ([Barrier lines](driving-and-contact.md#barrier-lines)). Recovery preserves
accepted cross sections and laps and suppresses crossing credit for that step.

## Product courses

A product course, one the game ships, is made by hand in one of two ways (K, 2026-10-24): an original course, raised
from its ROMs by the road data tool ([Original road data](../originals/README.md)), is mended by hand ([An original's
product course](#an-originals-product-course)); a real course, a circuit or a stage, is made from its reference
material, its maps and dimensions, with the course command, and from the open data that [Reference
data](../NEXT.md#reference-data) lists (K, 2026-11-09). K's videos check how a course looks; no course's curves are taken
from video.

`tsukuba` (TSUKUBA) is the first product course: Tsukuba Circuit's four-wheel course, without the motorcycle chicane.
Its plan follows the centreline of the circuit's own survey drawing, as straights and arcs of whole-metre radii within
1.6 m of the drawn line, closed by solving the last arc and the two straights around the control line; the lap is
2,044.96 m. Its profile follows the drawing's longitudinal section, scaled against 5 m elevation samples of the
Geospatial Information Authority of Japan (5.1 m from lowest to highest). Lane widths follow the drawing's stations. The
road has no cant. Its three Sections are the circuit's timing sectors; its one race gate is the finish (K, 2026-12-25);
the grid stands after the control line, since a circuit's finish is the seam returning to its entry. The car grid
is 16 slots in two staggered columns 8 m apart, the pole in lane a (the left lane); the bike grid is 16 slots, three a
row in lanes a, b and c from the left, each slot 3 m behind the one before (9 m a row, 45 m from the first to the
last), its first at the car grid's pole. Bike grid slots lie at lane centres, about 5.7 m apart across.

Its scenery follows K's own onboard recordings, in the state of the front-camera recording: landmark sprites are cut
from their frames (sources and recipes under `content/sprite-sources/`), the sky is made from two of the front-camera
recording's frames, lamp posts and masts are drawn for the course, and barriers, fences and signboard walls are rows of boards along the road: the
course limits at the verges' outer edges keep vehicles in. CLUBMAN times it.

**California from north to south** (K, 2027-01-02) is four real roads, each a course of its own and a STAGE of the series to
come, with one scene at one hour. Each is one Section driven one way.

| STAGE | Course                                        | The real road                                                                      |   Length | Turn per km | Tightest | Grade at most |
| ----- | --------------------------------------------- | ---------------------------------------------------------------------------------- | -------: | ----------: | -------: | ------------: |
| 1     | `avenue-of-the-giants` (AVENUE OF THE GIANTS) | State Route 254 through the redwoods of Humboldt County                            | 13,748 m |        101° |     69 m |        15.2 % |
| 2     | `highway-17` (HIGHWAY 17)                     | State Route 17 over the Santa Cruz Mountains, Lexington Reservoir to Scotts Valley | 14,607 m |        169° |    152 m |        17.4 % |
| 3     | `big-sur` (BIG SUR)                           | State Route 1 from Carmel Highlands past Bixby Bridge                              | 13,849 m |        170° |     69 m |        15.1 % |
| 4     | `sunset-boulevard` (SUNSET BOULEVARD)         | Sunset Boulevard, Los Angeles, from the Sunset Strip to the sea                    | 24,642 m |        176° |     62 m |        13.5 % |

- **The plan** is the fewest straights and arcs that keep the line on the real pavement: nowhere further from its middle than
  half its width, the gentler of two as few. Radii are whole metres.
- **The profile** is the fewest grades within 3 m of the surveyed heights, each vertical curve reaching halfway to the nearer
  next, and straight on over a bridge. Then every height is twice the real road's (K, 2027-01-02: 1.5 to 2 times), or the
  most below it that keeps to a public road's limits ([Vertical curves](../originals/README.md#vertical-curves)): 1.5 times
  for SUNSET BOULEVARD, whose tightest crest is then 511 m.
- **The lanes** are four of 3.6 m, the left edge line yellow. HIGHWAY 17 and SUNSET BOULEVARD have four; the other two roads
  have two, and are widened. The ground beside them is two lanes wide.
- **Their data** are in the public domain: the U.S. Geological Survey's 1 m elevation models (3DEP), whose paved bench gives
  the middle and the heights, found from the Census Bureau's TIGER/Line road in the Survey's National Transportation
  Dataset. Where the redwoods' level floor hides the bench, AVENUE OF THE GIANTS follows the Census Bureau's line, some tens
  of metres from the real road at the most.

- **The scenery** is the real roadside's, told from photographs and the Survey's laser points (trees' heights, and the
  land's beside the road). Each STAGE has one outline: a wall of trees on both sides (morning); the median's wall on the
  left and a hill on one side, a valley on the other (noon); the sea on the right and a slope on the left (sunset); posts on
  both sides under a wide sky (night). Objects stand in even rows, a row's kinds in turn, and the kinds change where the real
  land does. A bank stands where the land rises, a guardrail where it falls, tall trees where there are some. A curve sign
  stands 90 m before a bend of 30° or more under 260 m in radius, arrows through the outside of the tightest. Shops and
  signs are real ones of the 1980s.
- **The pictures** are `california-<kind>-<a|b|c>`, two or three real examples of a kind. One the STAGEs share keeps a
  palette for each hour, `morning`, `day`, `sunset` and `night`, its daylight colors under that hour's light.
- **The skies**, `california-<road>-sky`, show the real skyline from the road, at its compass bearing, from public elevation
  data. They are provisional until K's drawings of them come.

**New Zealand from north to south** (K, 2027-01-02) is the next four, made as California's are and by the same rules: the
road and its ground alone for now, under TOP SPEED's sky.

| STAGE | Course                          | The real road                                                      |   Length | Turn per km | Tightest | Grade at most |
| ----- | ------------------------------- | ------------------------------------------------------------------ | -------: | ----------: | -------: | ------------: |
| 1     | `waioeka-gorge` (WAIOEKA GORGE) | State Highway 2 up the Waioeka Gorge                               | 13,848 m |        186° |     60 m |        13.6 % |
| 2     | `desert-road` (DESERT ROAD)     | State Highway 1 out of the bush onto the plain below Mount Ruapehu | 15,859 m |        129° |     43 m |        16.7 % |
| 3     | `punakaiki` (PUNAKAIKI)         | State Highway 6 down the west coast from Punakaiki                 | 13,762 m |        159° |     29 m |        23.4 % |
| 4     | `milford-road` (MILFORD ROAD)   | State Highway 94 from below the Homer Tunnel down to Milford Sound | 13,845 m |        217° |     56 m |        24.8 % |

- **The tightest bends** of DESERT ROAD and PUNAKAIKI are the real hairpins where the road drops into a gully.
- **The heights** are twice the real road's, 1.9 times for MILFORD ROAD.
- **The lanes** are four of 3.6 m, both edge lines white; the real roads have two, and are widened.
- **Their data** are sourced from Land Information New Zealand (LINZ), CC BY 4.0: its 1 m elevation model, whose paved bench
  gives the middle and the heights, found from its topographic road lines.

The other courses are the originals', written by the road data tool from their ROMs ([the
originals](../originals/README.md#the-originals)); each original's document owns their plan, lanes, Strips, profile,
scenery, gates and skies. Their pictures are the ROMs', provisionally. A class times one where a series' class runs it
([Series documents](series-and-races.md#series-documents)); FREE PLAY drives any of them untimed.

### An original's product course

A product course, `<original id>-product`, is a course document of its own (K, 2026-10-29): started once from its
original course's content and mended by hand from then on; a later
change of the original reaches it only when K takes it. Nothing derives it. POLE POSITION II's four (K,
2026-12-29; [below](#pole-position-iis-product-courses)), WEC LE MANS 24's (K, 2026-12-30;
[below](#wec-le-mans-24s-product-course)), ENDURO RACER's (K, 2026-12-30; [below](#enduro-racers-product-course)),
SUPER HANG-ON's four (K, 2026-12-30; [below](#super-hang-ons-product-courses)), TOP SPEED's four (K, 2026-12-31;
[below](#top-speeds-product-courses)), CONTINENTAL CIRCUS's eight (K, 2026-12-31;
[below](#continental-circuss-product-courses)), FINAL LAP 2's four (K, 2026-12-31;
[below](#final-lap-2s-product-courses)), OUTRUN's six (K, 2026-12-31;
[below](#outruns-product-courses)), TURBO OUTRUN's four (K, 2026-12-31;
[below](#turbo-outruns-product-courses)) and CHASE H.Q.'s five (K, 2026-12-31;
[below](#chase-hqs-product-courses)) are made; no other is until K starts it. A product course's placements show the original pictures with the original's collision widths until a product picture (`product-<original name>`) takes a picture's place and its placements are renamed to it. It is in DEV alone, among the courses in the order the two
places are read, and its racing lines are measured as any course's. The original course, pictures, converter and
`--check` remain independent and unchanged. A product course shows its original's skies until it has its own, `<course id>-sky`.

A product course's changes of sky are all short (K, 2026-12-31), each over 84 m from its knot, or to the next change where
that is nearer. TOP SPEED's keep their original's, 0 to 65 m, since its tunnels change at once and its others lie as near as
12 m; so do WEC LE MANS 24's, which are its times of day passing.

Every product course's objects stand as its ROM's do, beautifully, each for a reason (K, 2026-12-31): the land's own, a bend
told ahead, or the rhythm of what passes. What the ROM's row already does well stays as it is.

### POLE POSITION II's product courses

`pole-position-ii-fuji-product`, `-test-product`, `-suzuka-product` and `-seaside-product` keep their originals' closed
laps, roads but for their lanes' width and their limits, grids, start gates, puddles and arches. Their boards follow the
ROM's own regularity, evenly (K, 2026-12-29):

- **Advertisements** stand evenly round the lap, across the line too, left and right by turns, at the ROM's density, 24
  boards in its lap of 3,003.7 m, one each 125.2 m: 36 on FUJI (118.2 m apart), 24 on TEST (125.2 m), 48 on SUZUKA
  (126.4 m) and 28 on SEASIDE (124.0 m), each count the nearest even one that shows no side the same advertisement twice
  running. Each side shows its own advertisements in its kinds' order, as in the ROM: four on the left, six on the right.
  Where the row begins, and on which side, is the place that keeps every board outside the limits of the road's other
  passages and off the way to an arrow, far from the arrows, the gantry and the arch, and stands the most boards on the
  outside of a bend's beginning, square ahead of who comes to it: four of FUJI's five bends and all of TEST's, as the ROM
  has all of TEST's.
- **Every second board of an advertisement** round the lap, from the start line on, is another sponsor of the races of 1982
  in its place (K, 2026-12-31), and so is the last of an odd number that would else meet its like across the line, two
  boards of its side on; on the same frame: PENTAX for S.E.V. MARCHAL, John Player Special for Marlboro, GOODYEAR for
  Canon, MICHELIN for namco, elf for Agip, オロナミンC for PEPSI, CIBIÉ for CHAMPION, ROTHMANS for MARTINI, GITANES for
  But Clyde! and ADVAN for HRC.
- **Arrows** stand on the road's left, two of the curve table's intervals before each bend whose sharpest value is at
  least half its course's: the rule that gives the ROM's 14 arrows and no other bend but SUZUKA's last chicane, whose two
  turns so get theirs. The ROM's stand −2 to 8 intervals before their bends, two the most common and their median. An
  arrow within a quarter of the row's spacing of an advertisement on its side stands in that one's place (one, on
  SUZUKA, before its first bend).

Their pictures are its product pictures, `product-polepos2-<picture>`, and `-<palette>` where the original's palettes
are different advertisements, each redrawn from its original and brought to its size (K, 2026-12-30), and an added
sponsor's `product-polepos2-<sponsor>`. What a board says is the real thing's of 1982, the year of the first POLE POSITION,
in the real thing's colors (K, 2026-12-31). Each source PNG
is the picture itself, a pixel a texel, so its import keeps every color. Their colors are RGB333's levels, 0, 4, 9, 13,
18, 22, 27 and 31 a channel, as the roads' are. The boards of a shape share one frame and its colors, one for each thick
side and one for the long boards; the airship and the plane tow their banners by one gear, in one palette; the start
gate's lamps are dark, for the game lights its own.

What a vehicle strikes is an object's legs, as drawn (K, 2026-12-30): its picture's body's parts are the widths that stand in the
picture's lowest 0.25 m, posts within 0.5 m of each other one leg. The gate and the arch have one a side, and the way
between is open. On every product course a board on legs is one body, from its first leg's outer edge to its last's (K,
2026-12-31), for a board hangs lower than a car: here 0.65 m up. A person has none (K, 2026-12-31), nor a puddle or what
flies.

Their flag girl stands at the GOAL alone (`goal`), where the ROM puts her (K, 2026-12-30): its race sends her command
once, on the last lap's last quarter, and she waves beside the gantry's left foot when the race ends. She is in no
qualifying lap, no start and no lap before. She waves in 12 pictures (`cycle`), 2.16 s a turn; the ROM's 11 take 1.45 s.
They share one set of 15 colors, and her feet keep their place. Their finish sees the player off (`seesOff`; K,
2026-12-31: each work has an ending of its own), as the original's camera stops short of the gantry and the car goes on.
It stands 15 m before the line, where the gantry's posts and what stands at their feet are in the picture, having slowed
over 40 m.

Their airship and plane fly (K, 2026-12-31), as a point a vehicle coming near sets off ([Points](puffs.md#points)): from
right to left at 39.55 m/s, the ROM's 2 pixels a frame at the craft's scale, from 100 m right of the road's middle, out
of sight from the grid's first four rows. The ROM flies its craft once, in the 3.0 s before the gantry and the field
appear; here it sets off as READY begins, as the start jingle's voice does, and its banner has passed the road by GO. On every later lap it sets off when the
first vehicle is 210 m short of it, about as far as a picture is drawn, so that nobody sees it wait.

Their documents hold a row as a `repeat` an advertisement, and their road as few Strips as draw the original's colors:
wide bands painted over each other, neighbouring stripes of one color as one, each cut between Sections moved along its
straight to a whole interval of the stripes, so that every Section's stripes begin alike.

Their numbers, and ENDURO RACER's, are written to the micrometre, but for a lap's three lengths that close it and a
road's height where two Sections meet; the road's edges, kerbs and limits are measured from its lanes' edges, and a grid slot
from its lane's centre (K, 2026-12-31).

Their two lanes are 7.2 m each and fill the track, from kerb to kerb (K, 2026-12-31): what drivers drive is what lies
inside the kerbs, 14.4 m, where the originals' lanes end at the edge lines. Outside it are the kerbs, a pattern on
asphalt, then the ground, grass and TEST's earth. The course limits stand two lanes, 7.2 m, outside it (K, 2026-12-31),
6.13 m beyond the kerbs, where the originals' stand 3.11 m outside it, at the player's x's word's end.

Their Strips' colors are RGB333 (K, 2026-12-30): each channel one of eight levels, a level `v` the RGB555 value
`(v << 2) | (v >> 1)`. A color is the original's nearest, with two exceptions.
The road's two tones, one step of red apart in the ROM, would round to one: the cooler is one level of red below the
other, (9, 9, 9) and (4, 9, 9), on TEST (9, 9, 13) and (4, 9, 13); FUJI's road has one tone, its nearest. TEST's earth is
(18, 13, 9), as near as (18, 13, 13) and brown as the original's is.

Their skies are K's redrawings of the originals' whole turns (K, 2026-12-30), in the same eight levels, saved at the
sky's own size in `content/sky-sources/` ([the skies command](../guide/development.md#skies-command)). The open sky is one color, a pixel is scenery or sky and never a mix, and below the horizon row is the course's
ground color: a course whose ground changes color has its sky's changed too.

### WEC LE MANS 24's product course

`wec-le-mans-24-le-mans-product` keeps its original's gates and times of day, and its road's lengths, heights and
lanes; its objects stand in the original's rows, brought into line. Its bearing alone closes (K, 2026-12-30): each of its four laps turns once round, where its original's turns 290°,
by one number: of its arcs, each as long as it was, the right ones turn 4.35 % more and the left ones as much less. So a place has one
bearing on every lap, and each sky faces one way all race. The lap closes in neither place nor height. Its pictures are its product pictures, `product-weclemana-<picture>`, each redrawn
from its original by day and brought to its size, a source pixel a texel, in RGB555 (K, 2026-12-30). A picture's palettes
are the times of day the course shows it at, `day`, `evening`, `night`, `dawn` and `overcast`. One rule colors
every picture (K, 2026-12-31 and 2027-01-01). By day each color goes 75 % of the way, in OKLab, to the part of its
original's day that has its hue; a hue its original lacks stays as drawn, and so does a picture with no original. By every
other time its colors are its day's under one smooth light, a linear map of the RGB code values fitted to what the
original's own colors do from day to that time by the ROM's palettes; a picture with no original takes the light of the
board it stands for, or the mean light of all. What is drawn lit by night, a house's windows and a tent's bulbs and
door, is that color in the night's palette and needs nothing more.

Its vehicles are seen in its light (`light`): what the original's own car does from day to each time, one share a
channel fitted to its color codes 0xC0, 0xC1 and 0xD4. By day it is white.

Its times of day change as its original's do (K, 2026-12-31): the ROM mixes the road, the ground, the sky and every
object by one share between two times' palettes (M 0x472E), so a thing in a Section that changes names the two and takes
its colors where it stands, with the ground beneath it. GITANES, KONAMI and LUCKY STRIKE blink by night (`cycle`), their original's looks brought down to three pictures each (K,
2026-12-31): GITANES dark, half lit and lit; KONAMI's one band, its other and both; LUCKY STRIKE's disc, its ring with it
and its rim. Those nights are pictures of their own (`0b1-dark`, `136-orange`, `146-disc` and the looks after them), and
so is a lit street lamp (`029`): each is lit, in the night's colors, wherever its Section turns to night or is night. The
original lights GITANES and KONAMI too, but passes them on its second lap before its night has come.

Its flags wave in four pictures each, 0.27 s a picture, and the man with the chequered flag in eight, 2 s a turn
(`cycle`; K, 2026-12-31). A thing's pictures share one set of 15 colors, and its pole or his feet keep their place. The man
stands past the finish alone, 28.06 m past the line as the original's table has him, but on the grass past the right kerb,
as far from the road's middle as the flags on the left, not on the road, 2.35 m right of its middle, where cars would pass
through him. The original's own race never shows him: its program puts his place out while the last lap still runs. Like
every person he has no body.

Its ending is its original's (K, 2026-12-31): the player stops past the line and a crowd runs in round it (`crowd`), four
groups from the right and three from the left, gathered in 4 s, each as bright as the next. Its podium is not shown. Every
group is the ten people of K's moving picture (K, 2026-12-31), 14 pictures of 1/30 s, half a stride. The front man is
1.75 m tall, where the original's scale makes him 2.3 m and its cars 2.5 m wide.

What a sign says and what a thing is shaped like are the real thing's of 1986 before the original's (K, 2026-12-30), and
every foot stands on one level line. Nine rows of repeated signs are another sponsor's of 1986, on every lap alike (K,
2026-12-31), each as large as fits where the old sign stood and its middle where that one's was:

| Row, from the lap's start | The original's | The product's |
| ------------------------- | -------------- | ------------- |
| 6,400 m                   | LUCAS, small   | `liqui-moly`  |
| 7,723 m                   | CIBIÉ          | `kouros`      |
| 7,905 m                   | BP             | `castrol`     |
| 8,099 m                   | LUCAS          | `silk-cut`    |
| 8,208 m                   | CIBIÉ          | `danone`      |
| 8,439 m                   | FERODO         | `goodyear`    |
| 9,058 m                   | FERODO         | `dunlop`      |
| 9,300 m                   | TOTAL          | `primagaz`    |
| 9,592 m                   | FORD           | `rothmans`    |

Its document is as small as what it draws allows (K, 2026-12-30):

- **A row is a repeat**: every object of the original stands on one lattice, ten steps to 0x2000 of its positions, 12.136 m
  each, so its rows are repeats where they stood, within 3 cm. An object the original lays twice in one place is laid once.
- **A Section's stripes are one repeat**, a whole number of them in the Section, 15.08 to 15.20 m apart where the original's
  are 15.17 m: the kerb's black band is painted first and the road over it.
- **The ground is striped as the road is**, in its original's two colors at each time of day, the darker beside the lighter
  asphalt: one stripe of the second color over the first, the kerb and the road painted over both.
- **Its heights are one point an arc**, where the original's table is cut into many along each, within 1 cm of it.

Its rows are brought into line where the original's break their own rule, and nothing leaves its row (K, 2026-12-31): of a lap's objects 10 move one step along the road, 21 move across it to their row's distance, 1.58 m at the most, and 9 fill a gap in a row with the row's own picture. No other kind of object is added.

Its chevrons follow the original's rule on every turn (K, 2026-12-31): a row on the outside starts no more than 15 m
into the turn, and on the second turn of an S it is four, about where the turn starts. Two rows of the original's broke it, and six chevrons more a lap complete them: the left turn of 77 m at 9,169 m from the lap's start, whose two stood only at its
tightest, has seven from its start, and the right turn of 71 m at 5,852 m has four, not three. The original's rows of one
sign stand as it has them, each whole.

Its course limits stand two lanes of 3.6 m, 7.2 m, outside its lanes (K, 2026-12-31), 13.5 m from the road's middle; its
original's stand at 11.29 m.

Its grid (K, 2026-12-31) is rows of two and one by turns, 6 m apart: two cars 4.23 m to either side of the middle, as far as
the original's line-up has them, then one on it. The third place, the first on the middle, is where the original's own car stands at GO, 3.8 m past the line and short of the start gate.

What the original draws of parts, or as one, the product places as things:

- LUCAS's long board is one picture, not two halves (`0a0`).
- A flag and its pole are one picture, standing on its foot, the reflected ones too; the French and Italian flags are two
  pictures (`17b`, `17b-italy`).
- The two houses of picture `0c5` are two pictures, `0c5-front` and `0c5-back`, and so are the tents and the truck of
  `113`, `113` and `113-truck`: the second stands 3 m behind the first and as much farther out as keeps the original's
  line of the two seen from 80 m (K, 2026-12-30).

Its skies are two, K's redrawings of the original's clouds by day and of its bank of cloud (K, 2026-12-30), in RGB555
with a hard edge: `wec-le-mans-24-le-mans-product-sky`, its own colors the day's and its palettes the other times', and
`wec-le-mans-24-le-mans-product-sky-overcast`, by day and overcast:

- By evening, night and dawn the day's clouds take that time's five shades, by the order of their lightness, in the
  shares the original has them but for the lightest, a grain or two a cloud, which is left out. The open sky is the
  original's, row by row, and below the horizon is the ground's color. Sky and clouds are the back plane.
- Before the clouds, the front plane, stand the woods, a town and hills, which the original's course does not lay: a part of [its front
  layer](../originals/wec-le-mans-24/road-data.md#its-sky), its columns 1,838 to 3,438, a strip along the lap, laid as
  one turn at scale 0.94. It is a picture of a turn, so the town is not where the original passes it. By night the
  town's windows and the lights at the trees' feet are lit. A window is one pixel, one apart, as the drawing sets them out.
- As in the ROM (M 0x4484), the day's clouds pale over a flat sky as the overcast time comes on, the bank of cloud takes
  their place at its start, and it stays grey, the woods and the ground alone turning to day, until the day's clouds come
  back at the next. The original changes the two at once; here each change takes 84 m (`swap`; K, 2026-12-31), as the
  other product courses' do.

No picture has a shadow drawn at its foot (K, 2026-12-30), for the game casts one; the signals' lamps are dark, for the
game lights its own. What a vehicle strikes is an object's legs as drawn, by the rule of
[POLE POSITION II's](#pole-position-iis-product-courses): the arch and the start gate are solid at their feet, and a flag at its pole. The
crew on their stand have no body.

### ENDURO RACER's product course

`enduro-racer-product` keeps its original's road and gates. Its pictures are its product pictures,
`product-enduror-<picture>`, each redrawn from its original and brought to its size, a source pixel a texel, in RGB555 (K,
2026-12-30). The skies' scenery, and of the pictures the plants, rocks, buildings, camel and baggage, go half the way from
their drawings' colors to the originals' (K, 2026-12-31), one the original does not have to those of the nearest it has;
signs, gates, people and vehicles keep their drawings', as does the oil drum. They are the second drawings (K,
2026-12-31): what a sign says and what a thing is shaped like are the real thing's, and every foot stands on one level line.

- **A row is a repeat** (K, 2026-12-30): what the original sets in a row, on one side or on both by turns, stands evenly, 10,
  15, 20, 30 or 40 of the original's positions apart (one is 32/27 m), at one distance from the road. A gap of one is filled,
  and one out of line is brought into it. What the original scatters stands where the original has it.
- **What grows stands where the original has it** (K, 2027-01-02): this is open country, and no tree marks the way.
  Stage 4 aside, a stretch of the original's trees is of one kind, and an added one takes a whole stretch, in its
  places: the cypress, the acacia, the date palm in the water, the coconut palm, and for the last rock towers the
  baobab. On stage 4 the oil drum does mark the way, in pairs at the jumps and by turns outside a curve of 120 m or
  tighter. What people set there has company: no hut or house stands alone, Agadez is one town the caravan nears, the
  truck stands by a wreck, and on the beach people watch the jumps.
- **On water nothing stands where the road rises to a jump** (K, 2026-12-31): the water rises with it, 1.5 m over 4.5 m each
  side of the crest, and a thing there would show it. What the original has there stands a place, 11.85 m, before, or
  is left out where one already stands.
- **A section's road is one strip and its stripes one repeat**; the ramps and the fords lie over them. Every Section
  begins and ends at a whole stripe pair, 4.740741 m, so none is cut short: its Sections' cuts lie up to 11 m from its original's (K,
  2026-12-31), and its road begins 4.519 m before its original's.
- **Its road's edge bands are its original's** (K, 2026-12-31), the ROM's colors, widths and pattern, as a kerb: 1.05 m
  outside each lane, a middle band between two narrow ones. What is driven is what lies inside them, the two lanes, 9 m.
- **The course limits stand two lanes of 3.6 m, 7.2 m, outside its lanes** (K, 2026-12-31), 11.7 m from the road's middle;
  its original's stand at 12 m, the bike's own limit.
- **Its finish sees the player off** (`seesOff`; K, 2026-12-31), as the original's camera stops short of its gate and
  the bike rides away. It stands and slows as the original's does (K, 2026-12-31, by MAME): 7 m before the line, where
  the gate fills the picture as the original's does, having slowed evenly over 15 m, 1.3 s at the original's 78 km/h.
  Its road past the goal, with its palms, is 475.259 m longer than its original's, to a whole stripe pair, so that the
  bike is out of the drawing depth before it brakes for the road's end.
- **The ground is striped as the road is** (K, 2026-12-30): where the original draws a hairline at each edge of the road's
  stripes, the ground takes its two colors by turns, a stripe of the road each. Water, stage 3's and stage 5's sea, is one
  color, the first (K, 2026-12-31); where the road itself runs through water it keeps its stripes.
- **A thing stands alone** (K, 2026-12-30): the ground, water and shadow its original paints at its foot are left out, and
  its foot stands on the ground, at a `groundOffset` of 0: what stands in water or sand is cut there, none is sunk (K,
  2026-12-31). The temple is cut where its original meets the water.
- **Different things are different pictures**: the caravan `10f46` is a camel, two people and baggage; the film crew
  `1154a` three people. The rocks `10456` are two pictures, brown and `10456-green`, not one in two palettes. The jeep in the
  sand, `1189c`, is the jeep `1186a`, whole on the ground (K, 2026-12-31).
- **Ten things of the road from Paris to Dakar in 1986, and of flooded Luxor, are added** (K, 2026-12-31): a cypress; an
  acacia and a baobab; the colossus of Memnon, a felucca and a date palm in the water; Agadez's minaret, an oil drum and
  Honda Italia's truck; a coconut palm. The colossi are two, as the real ones, and the road jumps between them. What
  stands in the water is cut where the water meets it, and none there is taller than the colossus.
- **Its skies** are `enduro-racer-product-1-sky` to `-5-sky`, one a stage: the original's bands of open sky with the
  scenery redrawn. Each replaces the last from its stage's start, over 84 m (K, 2026-12-31: one short change).

What a vehicle strikes is an object's legs as drawn, by the rule of [POLE POSITION II's](#pole-position-iis-product-courses),
read in the picture's lowest 0.5 m where it spreads just above its foot (K, 2026-12-31): the GRAND LODGE sign, the
cypress and the driftwood. The truck, the rocks lying in the water, the felucca and the GOAL's gate posts, which the
original lets through, are solid too (K, 2026-12-31). The people and the banners have no body.

Its three rocks (`10456`, `10456-green`, `105e6`), its oil drum and its bushes break when hit, wherever they stand (K,
2026-12-31), into the pieces of their own pictures ([Roadside objects](#roadside-objects)), thrown at 30°. In the
original a rock stops the bike and a bush does nothing. What is heavy stays: the jeep and the rock towers.

### SUPER HANG-ON's product courses

`super-hang-on-africa-product`, `-asia-product`, `-america-product` and `-europe-product` keep their originals' roads and
gates. Their pictures are its product pictures, `product-shangon-<picture>`, each redrawn from its original and brought to
its size, a source pixel a texel, in RGB555 (K, 2026-12-30), in its drawing's colors; the skies' scenery goes half the way to
its original's, PARIS's three quarters. They are the second drawings (K, 2026-12-31): what a sign says and what a thing is
shaped like are the real thing's, and every foot stands on one level line. The GOAL's crowds, the photographers who lie and
the cup are the first drawings until their second are made, their colors half the way to their originals'.

- **A row is a repeat**: rows of one picture and one step, side by side, are one repeat, and a gap of one in a row is
  filled where nothing else stands. Every other thing stands where the original has it.
- **A Section's stripes are whole**: they begin at its start and a whole number of them fills it, each at most 0.5 % longer or
  shorter than the original's 5.856 m. A change of sky begins on a stripe, at most half a stripe from the original's place, and the
  ground after it is one set of Strips in the change's pairs of colors.
- **What the original paints as one and is two stands as two** (K, 2026-12-30): the trees `065` are `065-tall` and, 3 m
  behind it, `065-low`; the palms `087` are `087-low` and, behind it, `087-tall`. The second stands as much farther out as
  keeps the original's line of the two seen from 80 m. The photographers `frame-13810` are two pictures, the
  one who stands and those who lie.
- **What the original puts together is one picture**: `gate-start`, `gate-check` and `gate-goal`.
- **The GOAL's crowd** is four pictures a side, 0, 4, 11 and 24 m behind the front (K, 2026-12-30), two crowds by turns
  (`000`, `000-2`), in place of the original's picture of a row painted in perspective.
- **An advertisement is a picture** (`070-cibie`), its palettes `day` and `night`; the rock's, the trees' and the lamp's
  palettes name their colors.
- **Their skies** are `super-hang-on-<course>-product-<stage>-sky`: the original's bands of open sky with the scenery redrawn.

No picture has a shadow drawn at its foot. What a vehicle strikes is an object's legs as drawn, by the rule of [POLE POSITION
II's](#pole-position-iis-product-courses), and nothing where the original has nothing to strike: the gates and the people at the
GOAL.

### TOP SPEED's product courses

`top-speed-a-rejoined-product` to `-d-rejoined-product` are [TOP SPEED
REJOINED](../originals/top-speed/road-data.md#top-speed-rejoined)'s, the original's four roads as one map (K, 2027-01-02:
they alone are TOP SPEED's product). They keep its roads, forks, merges and gates, and name one another in their
joinings; ARCADE TRIBUTE - TOP SPEED and RENDEZVOUS run them. Their pictures are its product pictures,
`product-topspeed-<picture>`, each redrawn from its original and brought to its size, a source pixel a texel, in RGB555
(K, 2026-12-31). A picture and its reflection are one source, and two alike are one picture.

- **Every thing's color is three quarters of the way to its original's** (K, 2027-01-02), by one rule for signs, buildings, trees and
  ground alike: the mean and the spread of its lightness and its two color axes (OKLab), from as drawn to the original's. The skies,
  walls, decks and sea are at the original's already, so things and skies agree.
- **The skies are drawn again** (K, 2026-12-31), at the originals' own size, one picture a turn as theirs:
  `top-speed-product-sky-<front>-<clouds>`, its town, mountains, rocks or mesas on the front plane, its clouds on the back
  one. The original's nine pairs of front and clouds are nine pictures; the hours are their palettes, `set-<c>` the
  original's color set, and each stands where its original's does.
- **What continues sideways joins itself**: the clouds, the tunnels' walls and mouths, the decks, the crossings and the
  water are drawn longer than what repeats of them and closed on one period, which is the source's `extend`.
- **An overpass's deck** is one height, as its original's ([Overpasses](../originals/README.md#overpasses)): the near one the
  drawn deck's face down to its lower edge's line, the far one its dark face.
- **The water lies** (`154`, `158`, `160`; K, 2027-01-01), as the original's screen has it, below the horizon: one picture a
  record (`lies`), its shore nearest the road and its sea going on outward, in place of the two boards the original's
  course stands there.
- **The sand, sand grains and grass lie** too (`048`, `108`, `109`, `128`, `129`; K, 2027-01-02): each is its drawing laid over
  the ground at its own size, one behind another, as the course picture's camera sees that ground, so that no blade or
  dune stands in it, as none seems to on the original's screen, which flattens its pictures without narrowing them. Its
  sides are worn to grains as the original's are, and it is one picture where the original stands one.
- **What lies has its original's colors** (K, 2027-01-02), each on as much of it as there, the darkest where the drawing is
  darkest. Beneath it the ground keeps its two-colored stripes, beside the water too.
- **REJOINED's rock wall** (`038`) stands from the shoulder's outer edge out (K, 2027-01-01): the original's is 1.0 m inside
  the outermost lane.
- **REJOINED's tunnels are boards of one opening** (K, 2027-01-01), as the overpass is: the mouth's face, and a record apart
  (12.3 m) from it to the exit, the inside's boards, each the walls and lamps from its opening back to the eye. No
  window and no inside color takes part, so the sky changes at the mouth. An opening reaches the shoulders' outer edges, which
  are the course's limits there, and is 10.575 m high; its shape is its lanes': round over five, square over four and
  three. `tunnel-<original's mouth>-<lanes>` is the mouth, in the original's colors, and `tunnel-inside-<lanes>` the
  inside's. The originals' openings are 1.2 m inside the lanes to 1.0 m outside them.
- **REJOINED's roadside is the original's rows, whole** (K, 2027-01-02). A record of the original's (24.57 m) has one kind of thing a
  side, set by hand: its rows skip records, change sides and change kind at each, though its machine had room for them, with at most
  43 of its 80 places for things and 83 of its 238 sprites in use on two runs, all left and all right, in MAME. Here each of its rows is
  laid whole, and both sides are one place.
  - The unit is the bar, 4 records (98.3 m), 8 to the original's section, a place of 786 m. Each bar of each side holds one kind, and
    every row is whole bars. What a row, gate or road leaves open for less than half a bar stays empty.
  - A bar holds the original's board row there, else what faces the water or the cliff on the other side, else the place's scene: one
    family, face to face on both sides, of those the original sets in that place. Which is the choice of least cost: the nearest to what
    the original sets there, with a cost for each change. Two families, or lamps and poles alone, may take the two sides by turns.
  - Things stand two a record (12.3 m), the original's own commonest step, as far from the road as it mostly stands that picture on the
    four roads together.
  - The four roads are one map: past a merge, to the next fork, each thing is the same on every road that runs there. So a
    curve is counted anew from a merge, and a row ends before a fork as before a change.
  - A family of several kinds goes to its next kind each bar. The record before any change is empty, but for a tree between the
    town's buildings and a pump among the drums.
  - A board row is an original's row of three boards or more, of its commonest kind, on the sides where it has it, on the nearest bars.
    Beside the water stand palms, across from the cliff rocks, and across from the tall trees over it firs, as the original mostly has.
  - Nothing stands alone as a mark. Of what the original has none of, hotels, shops and offices take turns with the town's buildings, two
    houses with the houses, and bushes stand between the dead trees. Their inner sides are as far from the road as a building's, and
    their colors move as their family's redrawn pictures do on the average.
  - Four arrows stand outside each curve of three records or more, from the record before it, in the row's place.
  - Sand, sand grains and grass lie under both sides of each bar where the original sets them in half of it or more.
  - Cliffs, water, tall trees over a cliff, clouds, overpasses, tunnels, gates and signs over the road keep their places.
- **REJOINED arrives at a city** (K, 2027-01-02): its last place before the goal is Los Angeles at dusk, its windows lit, where the
  original has trees, drums and poles. Its eight bars are eight buildings, laid as the town's are and ever higher: two theaters (10 m),
  two of tile (14 m), two offices (18 m) and two towers (20 m). They keep the colors they were drawn in. The original's rows of boards
  stay, and no sign to the city stands in it. Past the goal the two towers go on by turns, a bar each, as far as the road does.
- **REJOINED's city has its skyline** (K, 2027-01-02): from the bar before its first, the sky's front is the original's own town in
  place of its mountains and mesas, in the clouds and the color set the place has (`set-10`, which the original never gives its
  town). The town's middle stands where the road comes to the goal.
- **REJOINED's LOS ANGELES signs count down** (K, 2027-01-02), where the original's say 72 MILES everywhere. The course is the way from
  San Francisco, whose bridge stands in STAGE 1, 382 miles: a sign says the share of it left from the middle of its place, the
  original's section, so a place's signs agree. They go 295, 235, 159, 114, 83, 68 and 38, `<sign>-<miles>` each.
- **REJOINED's halves part by one width** (K, 2027-01-01): the gap at P before a fork is 0.195 m wide, P in
  its middle, with a band of 0.316 m on each side. The original's is 3, 7, 8 and 9 pixels by turns, up to one and a half off
  P's middle.
- **A row is a repeat**: an even row of one picture is one repeat, with the rows beside it of its step and number.
- **A Section's road is wide bands painted over each other**: the ground, the shoulders, the edge lines' ground, the
  carriageway, then the lines, each its colors in one Strip and its stripes a repeat, in place of the original's bands side by
  side. Where the ground is of one material on both sides, one Strip says it from side to side. It paints what the original paints
  at every place.
- **A widening lane and the edge of a road leaving or joining** keep only the places where their lines turn, within 1 mm.
- **Its finish has the player stop by the handbrake** (`handbrake`; K, 2026-12-31), as the original's car turns round and
  stands past its gate ([Past its goal](../originals/top-speed/road-data.md#top-speeds-courses)). The original spins it 135° to the
  right on the spot, 33 m past the line; here it brakes and slides as any vehicle does. Its driver, who stands up and waves, is left
  out. The road goes on 700 m past the line, where the original's has 98.3 m, for the fastest car's stop and the view beyond.

What a vehicle strikes is an object's legs as drawn, by the rule of [POLE POSITION II's](#pole-position-iis-product-courses),
and nothing where the original has nothing to strike.

### CHASE H.Q.'s product courses

`chase-hq-1-product` to `-5-product` keep their originals' roads, gates and every thing's place, and add no thing. They
have no fork: the game takes one road, so theirs is one road (K, 2027-01-01). Where the original parts, the three lanes of
the road not taken end over the 98.3 m before, and where the original's roads meet again they open over as much, or over what
the lanes' change before leaves. The road not taken goes with everything beside it, and so do the poles between the
two and the signs of the fork and the merge. Their pictures are its product pictures, `product-chasehq-<picture>`, each redrawn from its original and brought to
its size, a source pixel a texel, in RGB555 (K, 2026-12-31). Signs and what blocks a road have their drawings' colors; every
other thing's go half the way to its original's.

- **The skies are drawn again** (K, 2026-12-31), as `chase-hq-product-sky-<front>-<clouds>`: its town, hills, canyon,
  mountains or sea on the front plane, its clouds on the back one, two pictures a turn. The hours are the picture's
  palettes, `set-<c>` the original's color set, and each stands where its original's does.
- **A look is one picture**: a building in other colors is a picture of its own. What the original draws turned is the
  picture mirrored, its letters too (K, 2026-12-31), and two alike are one picture.
- **What stands stands on the ground**: the warning signs, which the original lifts 1.03 m, and everything lifted or
  sunk by less.
- **What continues sideways joins itself**, as [TOP SPEED's](#top-speeds-product-courses) does: the clouds, the tunnels'
  walls and mouths, the deck, the dunes, the plants and the water. A tunnel's mouth is a smooth arch of cut stones.
- **A row is a repeat, and a Section's road wide bands painted over each other**, as TOP SPEED's.

What a vehicle strikes is an object's legs as drawn, by the rule of [POLE POSITION II's](#pole-position-iis-product-courses),
and nothing where the original has nothing to strike.

### CONTINENTAL CIRCUS's product courses

`continental-circus-<country>-product`, one for each of the eight, keep their originals' roads, gates and skies. Their
pictures are its product pictures, `product-contcirc-<picture>`, each redrawn from its original and brought to its size, a
source pixel a texel, in RGB555 (K, 2026-12-31). The signs and the gates have their drawings' colors; every other thing's go
half the way to its original's.

- **A thing is one picture**: 57 pictures stand for the original's 150. What the original draws turned is the picture mirrored, its
  letters too (K, 2026-12-31); two boards or three drums drawn as one are as many placements; a sign in other colors is
  `-<color>`.
- **An advertisement names the real company** its original's pun is on (K, 2026-12-31): Marlboro for Marldoro, Honda for
  DANHO. The names that are the original's own invention, and TAITO's, stay.
- **Ten sponsors of 1987 are added** (K, 2026-12-31): each country's take the place of some of the signs its original
  repeats, two or three companies a country. A sponsor's board is 6 m wide; its edge towards the road is where that of the
  sign before it was, and one board takes a pair's place.
- **The guardrail** stands on a level line and rises to one side, every line of it in proportion (K, 2026-12-31).
- **A row is a repeat**, and nothing is moved into one: every thing stands where the original has it, within 0.02 m, but
  for the sponsors, and FRANCE's rear trees, which stand on the ground. The road is wide bands painted over each other,
  their stripes repeats, and shows the original's colors and materials everywhere.

What a vehicle strikes is an object's legs as drawn, by the rule of [POLE POSITION II's](#pole-position-iis-product-courses),
and nothing where the original has nothing to strike. The tunnels keep their originals' bodies.

### FINAL LAP 2's product courses

`final-lap-2-japan-product`, `-monaco-product`, `-italy-product` and `-usa-product` keep their originals' roads, gates,
skies and every thing's place. Their pictures are its product pictures, `product-finallap2-<picture>`, each redrawn from
its original and brought to its size, a source pixel a texel, in RGB555 (K, 2026-12-31). A picture and its reflection are
one source, its words reflected with it as the original's are (K, 2026-12-31). The flag woman is the original's.

- **What an original cut away is whole**: the buildings and stands that lose their side away from the road are one
  picture each, and the tree behind a rail is a tree and a rail.
- **The road is wide bands and what differs from them**: the original reads its road off a picture row by row, on the left
  from the road's left edge and on the right from its right one. What is one color from end to end is a band, and on it
  only what differs is a Strip, each even run of them a repeat.
- **A slant drawn in the road is straight across**: the ends of the kerbs' colors are stairs of a pixel each in the
  original, 0.52 m along the road at most, and one line at their middle here.
- **A profile** keeps only the places where its grade turns, within 0.1 mm.

What a vehicle strikes is an object's legs as drawn, by the rule of [POLE POSITION II's](#pole-position-iis-product-courses),
and nothing where the original has nothing to strike.

### OUTRUN's product courses

`outrun-a-product`, `-b-product`, `-c-left-product`, `-c-right-product`, `-d-product` and `-e-product` keep their
originals' roads, forks, gates, skies and every thing's place but the forks' signs. Their pictures are its product
pictures, `product-outrun-<what it shows>`, each redrawn from its originals and brought to their size, a source pixel a
texel, in RGB555 (K, 2026-12-31). A color of its own is a picture of its own (`boat-house`, `boat-house-pink`).

- **A thing the original joins from parts is its parts**: the START gate is `gate-post-left`, `gate-post-right` and
  `banner-start`; the castle's arch, of twenty widths, is `castle-arch` and its mirror, laid as far over each other as the width
  asks; the row of ancient people is two pictures.
- **A fork's sign names the two STAGEs it parts to**, `fork-sign-<the STAGE it ends>` (K, 2027-01-02): the original's board on
  one post, drawn by the Swiss standard for motorway signs (the letters, the border, the arrow of sign 4.66) and as wide as its
  largest letters, 42 cm, make it, 7.8 m. Every fork has one, where the original's post stands, 180 m before; WHEAT FIELD's
  original is a post alone and GATEWAY's nothing, for its castle is over the road there, so GATEWAY's stands past the castle,
  130 m before.
- **What the original mirrors is mirrored, its letters too** (K, 2026-12-31): the crowd's stand reads OUTRUN backward on one
  side. The arrow signs' SLOW DOWN, which the original writes the right way round on both, is a picture a side.
- **What continues sideways joins itself**, as [TOP SPEED's](#top-speeds-product-courses) does; the sand and the water have
  their end by the road, and then one period of their `extend`.
- **A row is a repeat**, as TOP SPEED's.
- **A Section's road is the ground, then each road, then the lines**, each its colors in one Strip and its stripes a repeat. Where
  two roads lie over each other the original's lines are cut into the pieces that show; a piece that is two lines touching is the
  two lines. It paints what the original paints at every place.
- **The flag waver** is the original's until his pictures are drawn.

What a vehicle strikes is an object's legs as drawn, by the rule of [POLE POSITION II's](#pole-position-iis-product-courses),
and nothing where the original has nothing to strike. The crowd's stand is a board on legs. What a tire treads is the
original's.

### TURBO OUTRUN's product courses

`turbo-outrun-section-1-product` to `-4-product` keep their originals' roads, gates, skies, weather and every thing's place.
Their pictures are its product pictures, `product-toutrun-<picture>`, each redrawn from its original and brought to its size, a
source pixel a texel, in RGB555 (K, 2026-12-31). Signs, buildings, wrecks and people have their drawings' colors; plants and
rocks go half the way to their originals'.

- **A look is one picture**: where the original's palettes make night, autumn or snow, or another sign of the same texels, each
  is a picture of its own. What the original draws turned is the picture mirrored, its letters too (K, 2026-12-31).
- **What the original draws as one and is several stands as several**: a girder and its board, a rock arch's two halves (their
  flush ends always meet in the middle, where some of the original's round ones do), and two wrecks side by side.
- **A whole car is one of the game's own**, at its own size: parked beyond the finish it is seen from dead astern, on
  CHICAGO's overpass from the side. The police car's lamps are its own, and the rival's car is closed.
- **The boards that flash** (`2640e`, `264a4`, `264d6`) are the original's until their redrawn pictures come.
- **What continues sideways joins itself**: the clouds, the flowers, the bank, the sea and the sand are closed on one period,
  which is the source's `extend`.
- **A row is a repeat**, and nothing is moved into one: every thing stands where the original has it, within 0.02 m. The road's
  Strips are its ground, its carriageways and its lines, their stripes repeats, and show the original's colors and materials
  everywhere.

What a vehicle strikes is an object's legs as drawn, by the rule of [POLE POSITION II's](#pole-position-iis-product-courses), a
car's or a wreck's all its width, and nothing where the original has nothing to strike. What can be thrown is one body. The
man who walks on the CHECK POINT gate keeps his, for only a movable thing starts by itself; he is 6.65 m up, over every
vehicle.

## Course sounds

K's decisions (2026-10-31 and 2026-11-11): a course's music goes with the course. Its sounds are a document under
`content/course-sounds/` (`superoutride.course-sounds`, `{format, version, courses, race, jingles}`), outside the
course document, so that changing them changes no course identity, record or measured product. `courses` names the
courses it serves, at least one, unique (an original's courses may share one; a product course takes its original's, so naming one is `invalid_value`, as
in the [course texts](#course-texts));
`race` names its race tracks, 0 to 16, as `{stage, track}`: a delivered music track by ID and the STAGE of the player's it plays
from, as the HUD counts them: 1, the first's, from GO, and each other's, later than the last's, from the crossing that
begins it, across laps. `jingles` names recordings
of `content/jingles/` by jingle: `start`, which sounds before the signal and which the signal waits for ([the start
phase](series-and-races.md#race-time-and-events)), or the effect it sounds in place of (`countdown-lamp`, `countdown-go`, `checkpoint`, `extend`,
`lap`, `final-lap`, `goal`, `game-over`), any of them or none. A course is in at most one
document; a document may name a course not yet raised. The build admits them and the [course index](#course-index)
carries each course's race tracks and jingles, none for a course no document names. A run requested from the selection screens
plays its course's race tracks ([run music](audio.md#music)): the first from GO, after the signal (K, 2026-11-11), each other in place of the one before, looped, pausing while the run is not live,
fading out at GOAL or GAME OVER. A jingle its course does not name is the game's own effect, and
the start has none. POLE POSITION II's four courses sound the
original's voice saying 「予選通過 グランプリスタートです」 at the start and K's recording at GOAL, on into RESULT (K, 2026-12-31), and have no race track yet.
SUPER HANG-ON's four courses play K's recordings, stand-ins until the internal sound source plays them (K,
2026-11-11): AFRICA OUTRIDE A CRISIS, ASIA SPRINTER, AMERICA WINNING RUN and EUROPE HARD ROAD. So do OUTRUN's six,
A MAGICAL SOUND SHOWER, B PASSING BREEZE, C LEFT SPLASH WAVE, C RIGHT CRUISING LINE, D CAMINO A MI AMOR and E STEP ON
BEAT. ENDURO RACER's plays its original's music during the race and at GOAL, there twice through,
81 s, and fading out (K, 2026-12-31).
WEC LE MANS 24's plays its original's music, as the original does (K, 2026-12-31): the song before its start as the start
jingle, 7.4 s; in the race its four songs in turn, one a lap, changing at the line, so at STAGES 4, 7 and 10 of the four laps laid end to end; and its goal's song at GOAL.
TOP SPEED's eight, REJOINED's among them, play its original's music, as the original does (K, 2027-01-01): a song for each of the
five stages, changing at each check point, the first also its series' title track; and its ending's at GOAL, fading from 62.0 s
and over at 68.7 s, as there.

## Course texts

`content/course-texts.json` (`superoutride.course-texts`, `{format, version, courses: [{id, name,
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

The content build delivers one course index (`superoutride.course-index`) so menus can show courses
without loading them. It lists every compiled course once, in the [course texts'](#course-texts) order, a product
course after its original (K, 2026-11-11: FREE PLAY lists the courses in it), as
`{id, name, description, type, maxLaps, gridSlots, buildSha256, raceTracks, jingles, map, figures}`: the course ID, its
[course texts'](#course-texts) display name and description, its [course sounds'](#course-sounds) race tracks and jingles, the compiled topology type
(`CIRCUIT` or `LINEAR`), the document's `rules.maxLaps` and the number of grid slots of its start gate
that every run can use: the fewer of its grids' slots in use, 1 to 16 (`courseGridCapacity`), the compiled
course's build identity, against which records are kept, its map and its figures. Every other value comes from
the course document and its compilation. The map ([course map](../../src/course/course-map.ts)) is the route's centreline,
its centre lane's centre, from the entry, one lap on a circuit, north up by the course's bearing, sampled every
4 m, at its corners and at its gates, so that each checkpoint is a point of it: `{centreline, start: {point, direction}, checkpoints, lengthMeters}`, points as `[east, north]` in metres from the
entry Section's origin, the start line's point and the road's unit direction there, the checkpoint gates on the route
and the route's length. The index cuts the centreline to samples of it that pass within a thousandth of
its extent, the larger of its spans east and north, of them all (Douglas–Peucker), a fraction of a pixel at any size a
screen draws it, and then writes points in whole metres, each moved by up to half a metre east and north, the length to 0.1 m and the direction to four decimals
(`COURSE_INDEX_MAP`).
The figures ([course figures](../../src/course/course-figures.ts)) are what the road measures along the same route, for
the cards: `{profile, climbMeters, steepestGrade, corners, longestStraightMeters, tightestRadiusMeters, ascentMeters,
descentMeters, turnRadians, partings, road}`. `profile` is
the road's height above its start at 129 even stations from the route's start to its end; heights and grades are read
every 4 m, the climb is the highest point over the lowest, and the steepest grade is the largest rise or fall over run.
A bend is road turning on a radius of 1000 m or less; a corner is bends of one hand in a row that turn the road 15° or
more, counted to the left and to the right as `[left, right]`; the longest straight is the longest stretch without a
bend, and the tightest radius the tightest bend's, null on a road without one. A circuit's road closes, so a corner or
a straight across its line counts once. For the course's card (K, 2026-11-20): `ascentMeters` and `descentMeters` are
the heights the road gains and loses in all, read every 4 m; `turnRadians` is how far the plan turns in all, to either
hand, its curvature over its length; `partings` counts the [partings](#section-gates-and-run-settings) along the
route. `road` is the road holding each Section's centre lane, read every 4 m: `{widthMeters: [least, most], lanes:
[least, most], surfaces}`, its width edge to edge, its lanes wider than 0, and `surfaces` the materials under its lanes'
centres as `[material, readings]`, each material once with how many of the readings find it, the most first (a card
works out the shares it shows). The index writes
heights, the climb, gains, losses and widths to 0.1 m, the grade and the turning to a thousandth and the
straight and radius in whole metres, and admits what the cards have room to write (`COURSE_INDEX_FIGURES`): heights
within 9999 m of the start, a grade up to 9.999, 999 corners to either hand, a straight up to 999999 m, a radius up
to a bend's 1000 m, gains and losses up to 99999 m, turning up to 99999 rad, 999 partings, a width up to 999.9 m and 99
lanes. The build delivers the index only as this admission reads it: a course outside it fails the build.
Admission requires exactly the delivered course entries of the manifest, each
once, the rules for names and descriptions (the course texts'), laps (only `CIRCUIT` has more than one lap) and
grid slots, and a map of points of two finite numbers, at least two on its centreline, at most 998 checkpoints (so the
cards write a course's stages in 10 columns), a unit start direction and a positive length. Every screen that shows a
course's name or map takes it from the index. A run's rivals
that start from a grid fit it: at most its slots in use less the player's (`gridRivalCapacity`), which run
resolution checks (FREE PLAY's rivals, drawn after admission, on either grid) and FREE PLAY's request cuts RIVALS to;
RACE entries that appear on the road do not stand in the grid and do not count. The first entry is the default
course.
