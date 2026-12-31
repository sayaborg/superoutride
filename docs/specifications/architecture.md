# Architecture and rendering

This document owns coordinate and geometry contracts, projection, camera metric, rendering, layers and course loading.
[Courses](courses.md) owns course data, [Series and races](series-and-races.md) and [Driving and
contact](driving-and-contact.md) the game's rules; [Image assets](image-assets.md) owns image formats and compilation.

## Admission boundary

Course documents and assets are checked when read and compiled; delivered manifests, vehicle
definitions, racing lines, time budgets and external run selections are checked at their intake. Cross-object
Run admission relates the requested settings, course and vehicle before actors exist.
Inside those boundaries, course/race constructors, readers and updates trust admitted data and
internal arguments: they do not repeat shape/domain checks or retain impossible failure branches.
Outside-route sampling and live gameplay decisions remain ordinary behavior. Vehicle-domain
failure propagation belongs to the vehicle layer, not course/race input validation.

### Content admission toolkit

[`core/admission.ts`](../../src/core/admission.ts) is the one admission toolkit for authored formats and for the
generated products (the content manifest, racing lines and reference times), which carry format/version headers and are admitted with the same rules, unknown
fields included. A format's current version is the constant beside its reader (a generator's, its recipe's or its
conversion's, beside that), and no document or comment repeats the number.
Its shape readers check a JSON value and throw one `AdmissionError` addressed by a JSON Pointer:
`readDocument` (format, then version, then the exact field set), `readRecord` (a JSON object
with exactly the named fields; unknown fields first, then missing ones), `readDictionary` (a JSON object of
named entries), `readString` (nonempty, no surrounding whitespace, optional length ceiling and pattern), `readBoolean`,
`readNumber` (finite, optional closed or half-open range and integer; negative zero reads as zero),
`readEnum`, `readArray` (optional floor, ceiling or exact length), `readIdentified` (unique
`id` values) and `deepFreeze`, the one recursive freeze in the product: it ends at cycles and does not walk
again what it has already frozen. What cannot be frozen has its own read-only boundary, which `deepFreeze` refuses to
pass over (`TypeError`): a published Map is `readonlyMap`, a frozen view of its own copy with reads alone, and a typed
array in a product is that product's, which its readers read and never write (a reader that writes takes a copy, as
the published store's reads do). A JSON object is a non-array object whose prototype is the plain object
prototype or none, for records and dictionaries alike. A wrong type is `invalid_shape`; a string outside
its declared pattern, such as an ID or a SHA-256 digest (`SHA256_TEXT`), or outside an enumeration (`readEnum`), is
`invalid_value`. Formats keep their semantic checks and report them through the same
error, with `requireAdmission` or a format subclass carrying its own codes. Readers of one format's values belong to
that format's owner, such as `readRgb555` in [`image/rgb555.ts`](../../src/image/rgb555.ts).

Every expected admission failure is one diagnostic:

```text
{ kind: "input", code, document, path, message }
```

`document` is the delivered manifest path or authoring file (empty when a caller supplies none),
`path` is an RFC 6901 JSON Pointer into it (empty for the root), and `code` is a shape code shared by
all formats (`invalid_shape` for a wrong type or missing field, `unsupported_feature` for an unknown
field or construct, `invalid_numeric_domain` for a number outside its domain, `invalid_value`,
`resource_limit`, `duplicate_id`, `unresolved_reference`, `unsupported_format`, `unsupported_version`)
or a format's semantic code. `admit(document, read)` returns `{ok:true,value}` or `{ok:false,diagnostics}`
with the first failure; admission stops there and never publishes a partial product. Only admission
errors become diagnostics; other exceptions are internal faults and propagate.

The content layer owns catalogs of documents. A catalog admits `DocumentSource` records (`id`, `path`, `value`, `sha256`); `id` is the document's only
identifier, which the documents themselves do not repeat, and `sha256` is the digest of its delivered
bytes. The build makes them from file names and delivery from manifest entries, so both reach the same catalog admission and diagnostics.
`admitSingleDocument(sources, id, kind)` is the single-document rule: exactly one source, named `id`;
a failure is addressed to the extra or misnamed source's document (empty when there is none) at the root.

Compilers below a document boundary raise `DefinitionDomainError` with a slash-separated path relative
to the record they received. `withDefinitionPath` maps nested or derived fields back to the caller's
record, and `admitDomain` converts the result at the document boundary into an `invalid_value`
admission error at the JSON Pointer (`relativePointer` escapes each field).

## Coordinates and readers

World X/Y/Z is authoritative: +Y is up, yaw zero faces +Z and positive yaw turns toward +X.
Positive lateral `l` points right. For heading `psi`, the planar tangent and right normal are:

```text
t = (sin(psi), cos(psi))
n = (cos(psi), -sin(psi))
```

A Section is authored as straights and arcs by length. Its native frame starts the plan at the origin facing +Z
(heading 0). The entry Section's native frame is the world frame.
The straight/circular plan is the planar authority; derived arc turns are stored in radians. `s` is true arc length
along that centerline and positive `l` is distance along its right normal. With centerline `C(s)`,
normal `N(s)` and signed curvature `kappa`, planar coordinates are `C(s) + l*N(s)`; physical
distance along an offset or sloping path is different.

The shared `CourseRoute` is the selected Route: a sequence of `RouteOccurrence` records, of which it holds those of one
stretch, the resident Route, about the vehicles. Its first Section starts at route s=0, lateral origin=0 and an
identity world transform; a circuit whose start lies in its last Section begins with that Section on the lap before, at
negative stations (`createCourseRoute`'s `start`).

A course's road is one lap (`layCourseLap`): its Sections in order, each beginning at the previous one's end, its
lateral origin the sum of the cut offsets, its height origin that of the Links' rises and its world transform the
composition of the Links'. Sections are numbered along the road, laps counted through; Section `ordinal` is the lap's
Section at that number modulo their count. A circuit's lap closes ([Cut lines, Links and
order](courses.md#cut-lines-links-and-order)), so its place, lateral and height are the lap's own on every
lap; its station alone goes on by the lap's length, and the road's heading by the lap's turn, whole turns. Any
occurrence is so found from its number alone, with no lap between. A Section's end is the next one's start, one number.

Only the Route's owner says which stretch is held (`hold`). Consumers receive the read-only Route: where the road begins
(`beginning`), the stretch held (`occurrences`, `start`, `end`, `at`, `numbered`) and the road's end where the stretch
holds it (`terminal`).

A seam station belongs to the successor when that is held. Until then the last occurrence held
answers for its end station as an endpoint. When the successor is held, ownership of the seam station
passes to it; stations and poses do not change with the stretch. A station so belongs to one occurrence; a thing placed
on the road belongs to the one it is written in, wherever it lies, at its end included, and no reader looks its owner up
by its station.
A position on the road is its station and lateral together, converted together: `routePosition` turns a Section's into
the Route's and `sectionPosition` turns it back, and nothing converts one of the two alone. Each position is counted from one place:

| A position of                 | Its station 0                                                                                             | Its lateral 0             | Into the Route's                                                 |
| ----------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------- | ---------------------------------------------------------------- |
| A Section                     | Its own start                                                                                             | Its centreline            | `s + start`, `l - lateralOrigin` of the occurrence               |
| The Route                     | Its first Section's start; negative on the lap before                                                     | That Section's centreline | -                                                                |
| A vehicle or a thing in a run | The Route's, on a circuit on the lap nearest the player                                                   | The Route's               | -                                                                |
| A run's progress              | The Route's, laps counted on                                                                              | The Route's               | -                                                                |
| An original's program         | Its own, in its own units ([Original road data](../originals/README.md)), read before a course is written | Its road's                | Written into a Section's once, by its conversion; none in a game |

Readers select an occurrence
by binary search, read the Section there and map X/Z and heading into route world space.
The preparation layer supplies plan, authoritative height, material,
Strip, sprites, visual labels and background readers. It indexes visual lists only when route
occurrences change. All actors, physics, race, rendering and reference driving read these
single-layer Readers directly and retain their state in route coordinates. The same reader set
supplies the authoritative coordinates to physics and rendering.

Outside the resident Route, the Readers use the following values. Here `P`, `T` and `N` are
its endpoint position at route l=0, unit tangent and right normal, and `e` is that endpoint's s.

| Reader                 | Outside value                                                                   |
| ---------------------- | ------------------------------------------------------------------------------- |
| Plan                   | `P + (s-e) T + l N`, endpoint heading, curvature 0 and J=1                      |
| Projection             | Project onto the endpoint tangent ray; return its s and l with `inDomain:false` |
| Height                 | Endpoint height, derivative 0                                                   |
| Coordinate domain      | Empty closed interval `[+Infinity,-Infinity]`, defined by `EMPTY_ROUTE_DOMAIN`  |
| Material               | No material, also outside the lateral coordinate domain                         |
| Strip and sprites      | No content; Strip pixels are transparent                                        |
| Environment/background | Nearest endpoint value                                                          |

The tangent rays participate in the same previous-s ±50 m projection window as the resident
segments. In-domain feet take precedence; otherwise the candidate nearest the previous s wins. Neither a
world-origin placeholder nor a previous-s/l=0 fallback is used. These outside values do not
create a supporting surface. Contact and recovery rules are owned by
[Vehicle physics](vehicle-physics.md#surface-and-contact).

`createRouteRuntime` owns the Route, with one reader set on it for the entire field: one Route for physics, rendering,
drivers and race facts alike. Only the runtime's `refresh` moves the resident stretch, as the loading coverage
requires, letting go the occurrences beyond it either way. A vehicle's station tells its place alone, on a circuit on
the lap where it lies nearest the player (`nearest`), so none is more than half a lap from the player; its laps are its
progress's to count (`createRouteProgress`). What a run keeps of its road is thus at most a lap and the coverage,
however many laps it drives and however far apart its field. No actor creates a
coordinate wrapper. The scene rebuilds its sprite list when the Route's occurrences change. What becomes of the
things on an occurrence goes with it ([Roadside objects](courses.md#roadside-objects)); a run's records are
kept by their lap.

One loading coverage record (`resolveLoadingCoverage`) derives the stretch's forward and rear extents once: the road a
vehicle standing at either end of the live window (`RUN_RULE_LIMITS.liveWindow`, 300 m of Route either way of the player,
in which rivals and traffic drive as vehicles; [Traffic](driving-and-contact.md#traffic)) needs. Ahead it needs the
farther of its driver's lookahead and the farthest it sets a thing off from (`objectNearMeters`,
[Roadside objects](courses.md#roadside-objects)); behind, a recovery's backtrack with the farthest of the projection
window, what lies on the road from behind (`LYING_REACH_METERS`) and how far a movable object reaches from its station
(half `MOVABLE_BODY_METERS`), and contact reach; and both one fixed step: its station
moves no farther than the plan's projection finds it (the projection window), since on the inside of a bend a vehicle passes
more road than it moves. So what a vehicle in the window plans on, and when
a thing starts, depend neither on who else is in the run nor on how the course is cut into Sections. The live window holds all the
camera window the scene supplies shows: its camera distance behind the player's route position and far depth ahead,
and how far behind the field its onlooker looks back (the far depth for a watched run's onlooker, whose cameras may look
back, and 0 for the player's camera, which only looks ahead). So nothing appears, leaves or changes how it moves in
view; a camera window beyond it (`cameraDistance + far` or `behind` above the live window) is a `RangeError`.

```text
forwardMeters = live window + max(driver lookahead, objectNearMeters) + projection window
rearMeters    = live window + recovery backtrack + max(projection window, LYING_REACH_METERS, MOVABLE_BODY_METERS / 2)
                + contactReachMeters + projection window
```

`MAXIMUM_VEHICLE_SPEED` is the product's 240 m/s (864 km/h) vehicle speed bound, which vehicle admission
enforces ([Vehicle physics](vehicle-physics.md#material-vehicle-and-driving-documents)); it does not clamp physics.
Contact reach is the ceiling of the largest `hypot(forwardOffset, freeReachDown)` across the catalog's
front/rear contact stations, so pitching or yawing a vehicle cannot enlarge that local reach.
The step allowance retains the rear footprint until the next refresh. With the current driver and fleet the record is
862 m forward (`300 + max(480, 512) + 50`) and 410 m rear (`300 + 8 + 2 + 2 * 50`), for the player's camera and a
watched run's alike. `RouteRuntime` reads it; the scenarios check that no vehicle moves farther in the world in a step
than at the speed bound.
Moving the stretch on never changes existing stations or vehicle poses. A single-successor circuit repeats its
ordered cycle of Sections for successive laps. Derived projection intervals, height knots, Strip
intervals and sprite lists rebuild only when the occurrence list changes.

`PlanCoordinateReader` is the planar query interface for both a compiled Section and its mapped
occurrences. `CompiledSection.coordinates` and `VehicleWorld.coordinates` expose this same type:

- `CourseRoute.start/end` are the single resident route extent. The world composition references that
  same object as `extent`; terrain and driver composition receive it explicitly. Route Readers publish
  no duplicate length or station range. A compiled Section retains its native domain.
- `domain.lateralAt(s,out)` gives the
  closed asymmetric `[left,right]` bounds. An occurrence subtracts its mapped lateral origin from both
  edges. Coordinate bounds do not define material support.
- `toWorld(s,l,out)` reads world X/Z and heading. `metricsAt(s,l,out)` reads `kappa`
  and offset metric `J = 1-kappa*l`. Both are determined by `(s,l)`;
  at a segment boundary the successor owns the station. Native and mapped readers use their own frame.
- `locateLocal(world,previousS,out,workspace)` searches only segment intervals intersecting
  `[previousS-50 m,previousS+50 m]`. A perpendicular foot inside its interval and the closed
  lateral domain wins over a closer centerline foot outside the domain. No endpoint-clamped point
  counts as an inside-domain foot. If none qualifies, the candidate with the smallest absolute change from previous s is returned with
  `inDomain:false`, without lateral clamping or a global search. The two endpoint tangent rays complete the route ruler
  when the window extends beyond resident occurrences.

Outside the domain, both segment feet clamped to the searched interval and endpoint-ray feet
participate in the previous-s comparison. Exact ties retain candidate order (segments first, then
entry and exit rays). A foot is inside by the domain
`lateralAt` gives at its station, a seam's its successor's; of those inside, the one nearest its centerline wins.
This follows a continuous local candidate while it remains preferred, instead of switching branches
merely because centerline distances cross. Endpoint clamping can hold s at a boundary while world
position continues moving. Global continuity is not guaranteed outside the injective domain: a path
through an arc center has no unique foot; angular branch changes, ties between distinct equally near
chainages, or the appearance of an in-domain solution on another branch can still change s discontinuously.
The finite search window also assumes successive observations remain on the local passage. These
singular/ambiguous cases are not resolved by a velocity or coordinate clamp.

`PlanCoordinateSample` and `PlanCoordinateProjection` are borrowed observations in caller-owned outputs.
`PlanProjectionWorkspace` holds reusable numerical scratch, separate from vehicle state.
`SectionPlanCoordinateReader` adds `projectionCandidates(start,end)` for mapped composition.
The requested interval lies inside the Section domain. Candidate queries return station-ordered
segment intervals; each candidate projects a bounded subinterval and reports whether its foot
was inside that subinterval before endpoint clamping. Geometry construction and its geometric
proofs inspect compiled segments.
Terrain reads the same `PlanCoordinateReader` as physics; the Route owns the extent.
`forwardEnd(start,end,yaw)` walks from `start` to `end`, either way along the ruler, and returns the first station whose
tangent that way no longer faces `yaw`, solved on the plan's straights and arcs, or `end`.

Vec2/Vec3 are readonly values. Sampling APIs with caller-owned outputs return borrowed observations
valid until those outputs are reused. Compiled sources are immutable; actors and consumers own live state.
Plan, Profile, EnvironmentTimeline and ground appearance have finite domain `[0,L]`.
Station-sequence endpoints normalize within their admission budget; plan sampling has a separate geometric budget. Nonfinite source values fail.
At a segment boundary, the successor owns the interior station; the terminal endpoint uses
the final segment.

## Cycle topology

A course is its Sections in order, so its topology is read, not searched: each Section's exit leads to the next, a
circuit's last Section's to the first, and a linear course's last Section has none. No reachability or cycle search
runs, and none can fail.

The compiler composes a circuit's Links and rises once round and holds the sum to the identity, within
`COURSE_LINK_RECIPE`'s tolerances, those of each seam (`requireClosedLap`); every lap is then laid at the first one's
place ([Course frames](#course-frames)), so its roundoff does not grow with the laps.

## Route cross sections

`createRouteCrossSections` numbers a run's race lines from 0. It keeps one lap's checkpoints and FINISH, each with the
station and the closed lateral bounds the coordinate-domain Reader gives in the Section holding it (at a seam the
successor); line `i` is the lap's line `i` modulo their count, moved on by its lap's stations and lateral origin. It
reads the course alone, not the Route: the line after a station, a line by its number and the stage at a station are
the same whatever road is laid or passed, and an endless run keeps no more of them than a lap. A race line retains the
canonical landmark identity for time budgets and its lap number, which counts laps of the Sections, a circuit's one
FINISH standing at its loop exit. Its station is made as its Section's is (`layCourseLap`), so a line at a seam lies at
the seam exactly.

The crossing calculation works entirely in `(s,l)`: forward arrival brackets the line's s, and
linear interpolation between the outer step's end points supplies both the within-step fraction and the
crossing l ([crossing-time contract](series-and-races.md#route-cross-sections-and-progress)). A constant-s line
is the normal cross section of the authoritative plan. There is no Section-world pose conversion or
world-segment intersection in progress. Gameplay orders and consumes these
crossings as specified in [Series and races](series-and-races.md#route-cross-sections-and-progress).

## Numerical conventions

Euclidean norms use `Math.hypot`. Nonfinite inputs and extreme magnitudes follow the
runtime's standard `Math.hypot` behavior.

Each numerical tolerance is a named constant owned by its calculation's module. Its definition
states the unit, the absorbed error or conditioning limit, and a quantitative budget or scale estimate.
A shared calculation has one shared constant; equal numeric values with different units or purposes
do not imply shared ownership. Fixed absolute budgets are not universal error bounds for arbitrary
magnitudes. Solver residuals and model/response regularization are distinguished from roundoff.
A sampling tolerance changes neither point ownership nor earned progress.

## Plan authority

The ordered plan elements are the segments, laid in order from the origin facing +Z. An arc of length `L` and radius
`R` turns `delta = L/R` radians, positive to the right. Compiled segments keep their exact s interval,
starting pose and signed curvature `k`, `±1/R`, a straight's 0: one formula lays both.
The temporary joint station table (each element's start, and `"end"`) resolves positions, including run
landmarks, and is discarded before publication.
Section projection uses closed-form geometry. A segment's points, and a point's foot on it, are found in its start
pose's frame (the chord `Δs · sinc(kΔs/2)` at the heading `kΔs/2` past the start's; the foot `atan2(kΔu, 1 − kΔv)/k`,
a straight's `Δu`), never from its radius or centre, so an arc of any finite radius keeps the start's precision and a near-straight run is an arc, not a straight. The projection window `W = 50 m` is measured in chainage in
both native and mapped Readers. At the fixed frame step and twelve vehicle substeps, longitudinal travel is a few metres
even at the provisional vehicles' highest speeds. Fifty metres also covers front/rear contact offsets and amplified
chainage motion near a small positive `J`; grade-separated passages must be authored more than 50 m apart on the route
ruler so their other passage stays outside the window. The projection result's `inDomain` reports geometric membership;
physics and recovery consume it as specified in [Vehicle physics](vehicle-physics.md#surface-and-contact).

At each s, the Section lateral domain runs from the material table's leftmost finite covered edge minus
`MAXIMUM_VEHICLE_REACH` to its rightmost finite covered edge plus that bound. `MAXIMUM_VEHICLE_REACH` is the
product's 4 m bound on vehicle reach, which vehicle admission enforces: while a vehicle's centre lies on covered
material, every point of its footprint, at any yaw, has coordinates in the domain.
The uncovered exterior does not contribute. The same outer covered edges, before the reach bound, are the course limits
that keep vehicles on the course ([Courses](courses.md#course-limits)).
The domain uses the material slab's half-open station ownership, including the Section terminal.
It retains the outer span references and reads them by binary slab lookup, without scanning authored Strips.
The domain's stations are the Section's ends and each material slab end where an outer covered edge's line changes: a
material that splits the slab table without moving an outer edge (a patch on the road, a material reaching out to the
edge) adds none.

The material ends where the Section's plan stops being one-to-one, and the compiler, not the document, decides where. At
each station and on each side, the plan's clearance is the radius of the largest circle tangent to the plan there, on
that side, whose inside holds no point of the Section's plan: the distance to the plan's medial axis. On a curve's inside
it is at most the arc's radius; where another part of the same Section comes near (a hairpin's other leg, a loop) it
reaches halfway. Within the clearance each point is nearest to one point of the plan, so the map from `(s,l)` to world
XZ is injective there and `J = 1-kappa*l > 0`; of the many one-to-one domains (widening one side narrows the other) this
rule picks one. The compiler clips the material's outer covered edge at the clearance less `MAXIMUM_VEHICLE_REACH`,
declaring no material beyond after the Section's own Strips; the domain and the course limits follow from the clipped
edges as above, so the domain is one-to-one by construction. The clip line is a polyline through the clearance less the
reach and `CLEARANCE_TOLERANCE_METERS` (1 cm), sampled at the plan's and the slabs' ends, at cells no longer than the
extent asked for and turning at most five degrees, and halved while the clearance lies more than that tolerance below
its chord. That it does so nowhere in a cell is shown, not sampled: against each other segment the radius along a
segment turns only at the feet of the other's ends and centre (on an arc, of its line too) and is 0 where the two cross,
so between two of those stations the clearance is nowhere less than at both (`clearanceFeet`). Those stations only
decide whether a cell is halved, and none is a sample: engines round them differently, and the clip line is in the
course's identity. Each sample's lateral is written to the micrometre (`FORMAT_STEP_METERS`), as the format writes
laterals, so that an arc of a lane's least radius (`leastLaneRadius`) leaves its lane's edge on the line as written. The
material's continuity is the document's, checked on its table before the clips: where the clip line crosses another
edge, the two meet only to rounding. Colour is not clipped, so the picture does not change. Lanes are not clipped: a
lane the clip would leave without material is `invalid_lane`, as any uncovered lane, so a curve the road itself cannot
take and a road that comes near itself within one Section remain errors, kept apart by Section cuts and crossing
heights. An overpass uses separate Sections for its two passages.

Rendering reads the authoritative plan directly. Each ground row maps `l=-1` and `l=+1` through
its coordinate Reader; these two points define the affine lateral mapping for the entire row.
Row boundaries contain only the profile's seams and the visible ends, not plan or environment boundaries.
Visibility ends at the first station where `abs(wrap(heading-cameraYaw)) >= pi/2`.
On a straight the heading is constant. Within an arc, heading changes linearly with chainage;
from a forward-facing station `a`, the first limiting station is
`a + (sign(kappa)*pi/2 - wrap(heading(a)-cameraYaw))/kappa` when it lies in the arc.
The Route queries successive Sections with the camera yaw rotated into each native frame.
Occurrence rotation is computed once when the occurrence is made.
Occurrences and height identify passages through compiled Sections; previous s keeps projection
on the local passage.

## Boundary geometry and point ownership

Compiled Boundaries and lane lines remain piecewise linear on the authoritative s ruler. A Section's lane lines (each
lane's edges and centre, and each median's width) have a vertex at every station where any width changes slope, laid
outward from the centre lane, and are compiled before the Boundaries, which may refer to them. A Boundary's vertices
come from its own knot stations and, within each knot interval, both endpoint references' line vertices (a Boundary's
or a lane's), including inherited ones. Compilation evaluates and blends the endpoint Lateral
expressions at those stations as specified in [Courses](courses.md#lateral-positions).
The published resolved l sequence is the only input to `courseBoundaryAt` and its consumers.
Width and center are derived from
their edges. Strip compilation resolves Lateral edges with the Boundary interval resolver,
then sends each non-null payload to the shared slab resolver. Paint-only changes do not divide
material geometry. A piece stores each finite edge as one affine line, with no duplicate endpoint
coordinates. Boundary-derived lines retain their original interval and endpoint arithmetic when
split; their offsets are added after interpolation. Numeric color lines retain slab-local interpolation.
This preserves Boundary ties without altering unrelated numeric color arithmetic.

The compilation check divides the authoritative straight and circular plan at segment ends,
domain knots and at most five degrees per arc cell. Adjacent cells share their endpoint and are
locally covered by the positive Jacobian; separated cells must have disjoint conservative
envelopes. A chord envelope is padded by `max|F''| * deltaS² / 8` for each linearly varying
lateral edge, bounding the exact curve between its endpoints. The envelope comparison uses
the plan-position roundoff budget for floating-point separation near shared
coordinates; this tolerance does not replace the curvature bound. These cells belong only to coordinate-domain validation.

Point intervals are half-open laterally: `[left(s),right(s))`. A shared edge belongs to the interval on
its right; the outer left edge is included and the outer right edge is outside. Zero-width endpoints
own no area. Gaps use the consumer's outside result: no material or no eligible lock interval.
Visual Strips do not require material coverage and can cover the entire lateral plane. Closed bounds used for geometric containment and clipped areas used by image
filters do not change point ownership.

## Height and projection

Ground height is `Y(s,l)=Y(s)`. Authored Profile Knots are PVIs `(sᵢ,yᵢ,Lᵢ)`.
Between PVIs, tangent grade is `gᵢ=(yᵢ₊₁-yᵢ)/(sᵢ₊₁-sᵢ)`. For a nonzero
curve of length `Lᵢ`, let `x=s-(sᵢ-Lᵢ/2)`, `g₋=gᵢ₋₁`, and `g₊=gᵢ`.
The authoritative parabola is `Y=yᵢ-g₋Lᵢ/2+g₋x+(g₊-g₋)x²/(2Lᵢ)` and
`dY/ds=g₋+(g₊-g₋)x/Lᵢ`. Between curve tangencies,
`Y=yᵢ+gᵢ(s-sᵢ)` and `dY/ds=gᵢ`. A zero-length curve is a grade corner
at its PVI. Endpoint curves have zero length; adjacent curves do not overlap.

`ProfileReader` supplies authoritative Y and dY/ds to physics, vehicles, camera, course sprites and the ground rows: the
profile has one authority. Vehicles retain their physical XZ and render anchor Y; course sprites use the plan mapping
and `Y(s)+groundOffset`. The physical camera is passed directly to projection.

The pseudo projection is the projection contract. It is the product's definition of the view, not an
approximation of a perspective projection, and Terrain (with the ground rows that Strips color), Sprites and the
player share it (`pseudoProject`); the background reads the same horizon. It is the true pinhole projection of the
straightened world `(s − s_c, x_r, Y + h)`: depth the road's distance from the camera's station, across the true
distance to the camera's right, up the true height. Everything the frame shows follows that one world.

```text
d = s_object-s_camera                    d > 0
xr = (X-Xcam)*cos(psiCam)-(Z-Zcam)*sin(psiCam)
scale = f/d
screenX = cx+scale*xr
screenY = cy-f*sin(phi)-scale*(Y-Ycam)*cos(phi)
horizonY = cy-f*sin(phi)
```

Depth is chainage difference. `scale = f/d`, the scale across and the one a picture's size is chosen by, does not
depend on camera pitch `phi` or height; pitch moves the horizon by `f*sin(phi)` and scales height differences by
`cos(phi)`, a standing picture's height as the ground's. Equal depth gives equal scale, and equal
depth/height gives equal screen Y. Each terrain station projects to one horizontal line with affine horizontal texture mapping.
The ground rows solve the authoritative profile. Its pieces meet at its seams, each curve's tangencies and each corner's
PVI; with the visible ends they bound the intervals. On each, `Y = α + β·d + γ·d²` in the depth `d` (`γ = 0` on a
tangent), so the row centred at `c` meets it where `F·γ·d² + (F·β + c − horizonY)·d + F·(α − Ycam) = 0`, `F = f·cos(phi)`:
each root within the interval is a ground row, two over a crest (its near and far side), taken by the roots' product so
that a slight curve keeps its digits. A crest's silhouette is where the road's
tangent meets the eye. A row's ground faces away from the camera where the road's tangent
there, carried to the camera, passes above the eye, `α − γ·d² > Ycam`.
Forward visibility depends on road heading and camera direction. Terrain draws far to near, allowing
hills to overdraw earlier rows. An interval's rows are those whose centre lines meet it ([point
reads](#strip-rendering)), and one thinner than a row may have none. Where the road's rows may part or turn back, at a
visible end, a boundary of two intervals or a crest's silhouette, the row the boundary is drawn at is computed once and
both sides read it: between two such boundaries the rows only climb or only fall, so each display row whose centre lies
between them meets the road there once, and one whose centre lies on a boundary is the farther side's, whichever way
the camera looks, and one on the visible end, beyond which no side lies, the last interval's: the road is drawn to its end,
as the pictures standing there are. No row is missed or drawn twice there.
Ground rows begin at the near depth, 2.5 m, or nearer, where the road there lies above the frame's bottom edge while
the camera stands above the road: then they begin where the road reaches that edge, found on the profile's pieces
from the near depth toward the camera, the same equation solved with `c` the bottom edge (K, 2026-11-27: a level camera low over the road, or looking up a slope, shows
the road to the frame's foot rather than what lies beyond it). A camera whose road reaches the bottom edge at 2.5 m,
the player's at its 2 m on a road that does not climb steeply right before it, draws as before.

## Camera and fixed metric

The player-depth display scale is fixed at 40 px/m, a display fact independent of vehicle dimensions: a 2 m player
reference is 80 source texels and 80 screen pixels. The camera definition's focal length is the one authority for the
field of view and the player depth, which derives from it (`cameraDistance`): `f=240 px` and `D_cam=f/40=6 m` from the
camera to the player's base point; near/far depths are 2.5/200 m. Every picture is drawn at its base point
(`basePoint`), folding there ([Sprites and Painter](#sprites-and-painter)): a vehicle's route position seen from above,
the physical authority's position, at its body's underside `renderY` (its centre-of-mass height less its desired
centre-of-mass height); an object's placement at its own height. The camera thus stands `D_cam` behind the player's
route position, for every vehicle alike. The scene builds its loading window from the product camera with that distance,
so the race's view and the renderer place the camera at the same station. Ground and sprites share this depth interval.

Camera chainage is `s_player-D_cam`; its drawn XZ is the player's base point's route-world XZ minus `D_cam` along
the camera yaw. There is one camera. Its yaw follows a yaw source, the player's setting for the vehicle's form
([Browser](browser.md#player-record)): `FACING`, the body yaw, or `MOVING`, the player's direction of travel, the body
yaw turned by its velocity's direction in the body frame (below 2 m/s by that fraction of the turn, so at rest the body
yaw, and stopping or starting turns the camera continuously). Moving backward, that direction is taken forward with its
sideways part kept, so the turn stays within a quarter turn and the camera does not swing across the reverse
direction. That yaw is limited to the definition's limit angle (45 degrees) about the plan heading at the car's
chainage and taken at once, with no lag. Beyond the limit the camera stays at it, and the player sprite's yaw variant
shows the body turned by the relative yaw, as for every vehicle sprite. The camera publishes whether it is held there,
and on which side, as one observation (`heldAtLimit`), which the HUD's road arrow reads. The observer's shell owns the camera rig;
rivals have no camera. Horizontal centering follows projection: the player's screen position is the renderer's
projection of its base point, its one authority, and the camera on that point's yaw ray puts it at the centre
column by construction. Camera roll is zero.

The player's depth `D_cam` and the camera pitch relative to the body stay constant, so the player's base point's row
and its width never change on screen until the finish; its height is drawn at `cos(phi)`, as every standing picture's. The camera's
pitch is the body's: `phi = -theta` for body pitch `theta` (nose-up positive), whatever the body's yaw relative to the
road. With a level body the horizon is the horizon row `cy` (120) and the
camera stands `h` = 2 m above the player's base point, which therefore lies on row `y_t = cy + f*h/D_cam` (200): the
row follows from the horizon row and the height, and the player's picture is drawn at 40 px/m there.

Only the base point's height `Y_p` is sprung. Each fixed step (`SIM_DT`, the step of every camera update) the sprung
height `Y_s` follows it, `Y_s'' = w^2*(Y_p - Y_s) + 2*w*(Y_p' - Y_s')` with `w = 2*pi*f` and damping ratio 1,
stepped implicitly with the base point's velocity taken from its previous step, so it is stable at any frequency and
follows a base point moving at constant vertical speed (a steady grade) without lag. The pitch's part passes through no
spring: every step the camera height is the one that projects the sprung height to row `y_t` at the current pitch,

```text
Ycam = Y_s + (h + D_cam*sin(phi))/cos(phi)
screenY(base point) = y_t - (f/D_cam)*cos(phi)*(Y_p - Y_s)
```

so pitch alone never moves the base point on screen, and only jumps and suspension motion, through the spring, move
it. The camera may pass below the road; nothing holds it above. Near `|phi|=90` degrees (an overturning body) the
camera height grows without bound, since `cos(phi)` approaches zero. The frequency `f` (2 Hz) is a camera definition
value ([Calibration](calibration.md#camera-settings)). A new camera, recovery, a run rebuild and START place the
sprung height at the base point, at rest relative to it; route seams need no reset.

At a finish that sees the player off (`seesOff`, [Courses](courses.md)) the camera stands still short of the line while
the player drives on and away through it (K, 2026-12-31), as far before the line as the course says (`before`), having
slowed over its last `L` metres of road (`over`). The point it follows, else the player's base point, falls behind it by
the player's way `u` since the camera stood `L` short of its stand:

```text
lag   = u^2/(4*L)      share = 1 - u/(2*L)      0 <= u <= 2*L
lag   = u - L          share = 0                u > 2*L
```

`share`, the camera's speed over the player's, falls evenly from 1 to 0, so at a steady speed the camera brakes evenly;
the player's place alone decides, so it is the same at any speed and after a recovery. The followed point keeps that
share of the player's offset from the middle of the finish's road, height over the road, turn from the road's heading and
pitch, and stands at last in the middle of the road, looking along it. The player the camera has left is drawn as any other vehicle, and the race holds
the road loaded about the finish too while the player drives on. The race publishes the
finish as seen from the player (`finishAhead`), null while another race line comes before it
and at every other finish, where the camera follows the player.

At a finish with a `handbrake` ([Driving](driving-and-contact.md)) the camera's yaw is the road's heading at the player from
where the driver pulls it (`ROAD`), so the vehicle turns before a still view.

### A camera looking back

A camera standing on the route by itself ([route camera](../../src/view/route-camera.ts)) may look back along it (K,
2026-11-14). It is a forward camera on the same road read the other way ([reversed
view](../../src/view/reversed-view.ts)): station s reversed, lateral l mirrored and the heading turned half round, world
points the road's own; its `s` and `follows` are on that reversed ruler and it says so (`reversed`). The scene makes
the one choice of ruler by the camera and reads everything the renderer draws through it: the plan, drawn height,
extent and ground follow the road, the sky stands where it stands and turns with the camera's yaw, and every picture
stands at its reversed station ([Image assets](image-assets.md#picture-contract) for what a picture shows from
behind). The renderer, ground and pictures have no direction of their own. The road ends where it turns from the
camera's yaw by the plan's one scan, walked the other way. What stands is read on the reversed ruler; what lies on the
road, its surface, pictures and shadows, is read in the road's own coordinates whichever way the camera looks, so it
lies on the same ground ([Pictures on the road](#pictures-on-the-road)): the projection alone turns it. A reversed
camera draws no player of its own: every vehicle is drawn as any other. Its scene's loading window keeps the drawing depth behind the field
(`behind`), so once the road behind exists a camera looking back sees all it draws; it stands only while the resident
route holds that.

### Scene fineness

A scene frame is `4m × 3m` display pixels for a whole `m` (`createSceneFrame`); its fineness `k = m / 80`, display
pixels per logical pixel, is the one value its size gives (`sceneFineness`), not kept elsewhere. `m = 80` is the
logical frame, and at `k = 1` every pixel is the one drawn before fineness existed.

- Every coordinate is logical, 320×240: the camera (focal length 240, centre 160, horizon row 120), 40 px/m at the
  player's depth, `D_cam`, the picture size a scale selects and every other pixel constant. None is multiplied by `k`.
- Display pixel `i` measures at its logical centre `(i + 0.5) / k` (`pixelCentre`); logical coordinate `c` lies at
  display coordinate `c × k` (`pixelAt`), so the pixels whose centres lie in logical `[a, b)` are `ceil(a·k − 0.5)` to
  `ceil(b·k − 0.5) − 1`. Every loop over display pixels converts through these two alone.
- A picture is drawn at the size its scale selects and point-read: each display pixel takes the texel its centre meets,
  no color mixed. Sprites, the background, shadows, puffs and a window's opening alike.
- The ground, picture placement, the horizon, a picture's fold and the rows a lying picture or shadow lies on
  are decided per display row; ground rows are generated per display row, and a picture on the road is read at each
  display pixel's road point.
- Line thinning counts logical lines: a display row takes the rank of the logical line its centre lies in, so a change
  looks the same at every `k`.
- Drawing goes by runs: consecutive display pixels that meet one texel, one image row or one Strip are filled with one
  color read once, and a row that shows what the row above it showed is copied from it. A picture's rows' opaque runs
  are made once with the picture (`IndexedPattern`), and a picture or its shadow draws those alone; one that
  continues is read along its whole row, a side repeating one column being one texel (`extendedTexelEnd`). A run's ends
  are settled by the same comparison each pixel's point makes, so every pixel is the one the per-pixel rule gives, at
  every `k`.

## Ground and background

BG is one infinite [sky picture](image-assets.md#sky-pictures), two planes of tiles that turn
together, and no palette is rewritten while driving (K, 2026-09-21, 2026-10-12, 2026-12-31). Yaw and pitch change its view; translation does not.
Its yaw origin uses the Route's continued heading, never wrapped: the camera's yaw reaches it as the road's heading
at the point the camera follows plus the camera's turn from the road within ±180° (`skyYawAt`), so the sky moves only
as the camera turns, across the yaw's wrap, Section borders and a lap's line (a lap's turn drifts it by the picture's
period, about 4 pixels). A still frame takes the same at its station, on the Route's first lap. The background is
selected at the point the camera follows, the player's base point (`camera.follows`, `D_cam` ahead of `camera.s`; a
still frame's too), so a course writes a background change where the drawn world changes it, and
a camera of another distance changes no course; distant sprites and ground rows do not change that selection.
A change of background runs over its environment's `transition` by the road position alone, the frame's lines
changing from one picture to another and a picture's colors mixed between two of its palettes ([Image assets](image-assets.md#background-transitions)). A background of one
color fills every line it is drawn on.

An environment's window ([Tunnels](courses.md#tunnels)) changes this for a forward camera that sees it:
the windows of the knots beyond the point the camera follows, within the drawing depth. The frame begins with the
farthest such window's background and draws far to near as ever. At each window's depth, after the terrain rows
beyond it and before the pictures at its knot, its opening, read once from its face at load (`openingPicture`), is drawn
alone, projected as a picture at its knot, and every pixel outside it is painted again with the background before its
knot: the nearest window's, the frame's own sky. The face itself is a picture at the knot, drawn as any other. A window's environment shows its background as it is, without a change. A camera looking back
sees through no window.
[Image assets](image-assets.md#infinite-tiled-background) owns its format and angular mapping.
Physical support is independent of all ground colors.

### Material cross sections

`CompiledSection.material` contains an immutable slab table and its point reader; compiled Sections
retain only resolved tables. Material-bearing Strips produce finite affine pieces; color-only Strips
do not enter this table. Color and material use the same payload-independent Strip slab resolver:
activation and edge-crossing splits, declaration-order overwrite, equal-value span coalescing and
binary slab/span lookup. The generic cell payload `value` is RGB555/transparent for color or a material for physics.
The absent-piece value is no material (`null`), which is not a material definition.

Point reads use binary search in s, then binary search in l over ordered spans. Intervals are
`[left,right)` and `[start,end)`; the Section terminal belongs to the last slab. Uncovered cells
read no material. `sampleInChart` subtracts the origin from edges before comparing l, preserving exact
shifted-boundary ties. A point read returns the admitted material or `null` without allocating. The Section reader assumes a finite query
within its Section and does not check it; the Route reader first reads no material outside its coordinate domain, so
only points within a Section reach the Section table.

The Route reader is the one physical surface read: vehicle support, tire contact, suspension, recovery and drivers'
grip read the ground through it, and nothing else does. It reads each Section's ground (`CompiledSection.ground`), the
material table continued behind each course limit: at a lateral beyond a limit, on its outer side, the
ground is the material at the limit itself, the outermost covered span at that station, out to the lateral domain's
edge (`MAXIMUM_VEHICLE_REACH` beyond the limit). Height and normal depend on the station alone, so the ground there has
the limit's height, normal and material. Each side follows its own limit, and the limits are closed everywhere. The
material table itself, appearance and sound are unchanged.
Gate/grid validation consumes the same table. Support-interval construction
is compiler-only; running point reads do not allocate arrays, objects or readers.

### Strip rendering

Compilation expands the [authored constructs](courses.md#strips) to affine Strip
pieces and passes them through the shared material/color slab resolver described above. Resolved spans are disjoint, cover the open lateral plane and coalesce
adjacent equal colors; transparent upper Strips erase lower colors. The active count
includes hidden declarations, not just the visible resolved spans.

The color ground keeps its resolved slabs packed in private typed arrays, never one object per span or edge. Resolved
material records and public metadata are deeply immutable. The compiled product supplies a Reader that copies the
resolved Strips at a station (`readStation`: the active count of the slab owning it, and each span's RGB555 color and
left edge's lateral there) into view-owned reusable scratch, without allocating once the scratch holds the largest
slab, and copies a resolved slab whole (`readSlab`: its stations, each span's RGB555 color and the edges between spans
at the slab's ends), for a view that draws the Strips as they are; compiled numeric buffers stay private. The view
layer owns row sampling.

**Point reads.** Every pixel shows the point its centre meets, found exactly for that pixel from the projection. A
terrain row is drawn where its centre line, y + 0.5, meets the ground, at the depth bY / (y + 0.5 − aY), and each of
its pixels reads the Strip containing the l of its centre, x + 0.5. A picture's
pixel reads the texel containing the point its centre falls on, ((x + 0.5 − left) / scale, (y + 0.5 − top) / scale).
Nothing is averaged beforehand, accumulated along a row, taken at a representative point or given a tolerance; a point
on a boundary belongs to the side of the greater coordinate, as a seam belongs to its successor. Here alone the game
departs from the period board, whose scalers chose their points by adding a step (K, 2026-12-08).

A row's pixel centre maps to l by the row's affine map, l = −1 and 1 at its two projected points:
`l = (2(x + 0.5) − xL − xR) / (xR − xL)`. The point is read in the source owning its station, at that source's lateral
origin, in the slab owning the station; there, the span containing l is the last whose left edge is at most l. A camera
looking back reads the same points in the road's own coordinates: a row holds its route station and the points of its
route laterals −1 and 1, xL then to the right of xR, so a boundary belongs to the road's greater side there too.
A Section with far colors is two layers: its ground beneath (`CompiledSection.appearance.under`), compiled from 0 and from each
distance where a far color begins, and its other Strips (`color`). A row reads the ground of the last distance its depth
(metres ahead of the camera along the route) reaches, then the other Strips over it; each layer is read alike, and the
ground shows where the Strips over it are transparent. Within a change of sky a layer whose colors change reads its old
colors' point and its new colors' and mixes them by the share at the row's station, each RGB555 channel in a straight
line between its two codes, rounded once ([Image assets](image-assets.md#background-transitions)); the two points share
their transparency, and where rounding of their edges parts them the opaque one's color is drawn. Transparent pixels leave the
existing image unchanged. No pixel loops over authored Strips.

## Sprites and Painter

Every picture is drawn at its base point, its anchor, at the projected scale `f/d` px/m there
([picture contract](image-assets.md#picture-contract)); a picture's height is drawn at `f·cos φ / d`, as
the ground's, `φ` the camera's pitch, and its size is chosen by `f/d`. Course anchors use known chainage and render
height; vehicles and movable objects stand at their base points, from their observed chainage and lateral. A picture on the road (a
course image, a movable object while it stands: every picture with a road heading) stands on its standing rows, drawn at
the anchor's depth, and lays its rows below and every row of an image that all lies on the road
([Pictures on the road](#pictures-on-the-road)). Every other picture (a vehicle's, a puff, an explosion's, a flying
object's) folds at its anchor, and no document carries a mark for it. A screen row is measured at its centre, as a
ground row is, so the rows whose centres lie above the anchor's projected y stand and the rest lie: a row whose centre
is at or below the anchor shows ground nearer than the anchor (or the anchor's own), never the anchor's depth.

- **Standing rows.** The screen rows whose centres lie above the anchor stand at the anchor's depth:
  they are ordered at that depth, and nearer ground hides them pixel by pixel.
- **Lying rows.** Each row below lies on the ground in front of the anchor, as far as that ground faces the camera:
  from the anchor toward the camera, the terrain rows nearer than it are followed in Painter order up to the first
  whose ground faces away (its interval's line passes above the eye, so it is seen from below and always hidden), to
  the picture's bottom row. A row whose screen row's farthest terrain row nearer than the anchor (transparent ones
  included) is one of them is drawn right after that terrain row, so nearer ground draws over
  it; any other row below the anchor is drawn at the anchor's depth, as a standing row is. So a picture beyond a crest
  shows no lying row over the nearer slope, and beyond a valley its rows lie as far as the far ground is seen. Rows
  laid on one terrain row draw from far anchors to near. A lying row is
  drawn where the picture puts it on the screen: the ground's perspective does not shorten it, it lies only in how it
  overlaps.

How much of a picture lies follows from where its anchor is in it alone: anchored at its bottom edge (every course
image by default) it all stands, at its middle half of it lies. An image that declares it all lies (`lies`) does not
stand: it lies on the road ([Pictures on the road](#pictures-on-the-road)). Pictures at one depth are drawn in their
documents' order, a later one over an earlier. A board's part below the ground (anchored at its bottom,
a negative `groundOffset`) stands at the anchor's depth like the rest, so the nearer drawn ground hides it and
transparent ground shows it, as a cliff's face.

A board whose image continues sideways (`extend`, [Image assets](image-assets.md#completed-sprite-images)) goes on
within its plane, at its anchor's depth, on each side the image names to the frame's edge, whether or not its own
columns lie on the frame: its outermost columns on that side, as many as it names, repeated outward at its full size,
never shrunk, so it is the true form of one plane at one depth (`extendedColumn`). One continuing up goes on so above
its top to the frame's top, its top rows repeated (`extendedRow`); it casts the shadow of its own rows alone. A flipped
image is its mirror, its sides swapped with it and its top kept ([Image assets](image-assets.md#picture-contract)).
Each repetition is drawn as the picture is, row for row, and its lying rows and shadow repeat on the road alike. A
nearer board continuing up thus covers every farther one above its bottom edge within its columns.

Every picture with a road heading is a board in the road's section at its base point's station: a course image,
standing, lying or both, a window's picture ([Ground and background](#ground-and-background)) and a movable object's
while it stands. Every point of that section has one depth, so the projection draws the section as one screen row and a
point `ℓ` metres across it `ℓ cos θ · f/d` pixels from its base point, θ the road's plan heading there less the
camera's yaw: a board is drawn across at `cos θ · f/d` px/m and down at `cos φ · f/d` px/m, its base point where it
projects, and a picture that spans the road keeps its feet on the road's edges as the camera turns from the road. A camera
looking back reads θ on its reversed road ([A camera looking back](#a-camera-looking-back)). The road's heading is read
once, when the picture is placed. The width ratio is its standing rows' alone: its parts on the road lie at their
places there. A board seen edge on or from behind, `θ` a right angle or more, is not drawn standing: its section has turned from the
camera as the road does where it is no longer seen; its parts on the road are drawn as the road is. A picture without a road heading
keeps its width: a vehicle's and its shadow, a puff's, an explosion's and its pieces', and a knocked object's once
it flies. The player's COURSE PICTURES setting ([SETTINGS](browser.md#card-rows), `NORMAL`) draws every picture at its
full width instead; a run and the attract demo read it when they are assembled.

### Pictures on the road

A picture on the road lays its lying parts on the road as its ground (K, 2026-12-18): its rows below its base point, every
row of an image that all lies, and its shadow. What the [Picture contract](image-assets.md#picture-contract)'s camera
drew lies where that camera saw it (Stage WR-3, the one rule): the camera of size `k`, `D_k = 6·2^k` m behind and
`H` = 2 m above the base point at focal length `f` = 240 px (`PICTURE_CAMERA`), drew the road at depth `z` from it
`f·H/z − f·H/D_k` rows below the base point's row (`pictureRowsAt`). On the ruler the camera reads the road by
(station s, lateral l to the right looking toward greater s), a picture at (s₀, l₀) with its base point at texel-centre
coordinates (u₀, v₀) of its image lays its texel (u, v) on the road point

    z(v) = f·H / (f·H/D_k + v − v₀),    (s₀ + z(v) − D_k,  l₀ + (u − u₀)·z(v)/f)

a texel `z/f` m across, row by row along the road, and rows at or above that camera's horizon lay nothing. At `D_k` from
the camera, turned 0 on a level straight road, every lying row is exactly where its picture drew it; elsewhere it lies
where that ground does, farther thinner and nearer longer. An image that all lies keeps its base point where it is in
it, its rows above it lying beyond the base point and those below in front. A course image is size 0, 6 m. A tread's
shape on the ground is its lying texels laid the same way (`compileCourseTreads`).

A shadow the game casts from a board ([Board shadows](#board-shadows)) is not the picture camera's: it lies on the road's own grid, a texel 1/40 m across and 3/40 m along the road (`GROUND_ROW_METERS_PER_TEXEL`, `D_cam / H` times its
width), linearly, its frame's ground line (u_g, v_g) at the base point raised by the light: texel (u, v) on

    (s₀ + raise·B + 3 (v_g − v) / 40, l₀ + raise·A + (u − u_g) / 40),    A = sin(a)·cot(e),  B = cos(a)·cot(e)

the frame's depth, cast a third, at its true length again. Each part lies where it lies on the road whatever the camera's
yaw, lateral or distance, and whichever way it looks: a camera looking back meets the same frames at the same `(s, l)`,
their greater laterals to its left.

The ground rows draw the road's pictures as they write the ground (`layOnGround`, `paintGroundPictures`): each display
pixel of a ground row takes the texel its centre's road point meets, that row's station and its lateral on the row's
affine map, so the pictures lie wherever that row's ground does and nearer ground and pictures hide them as they
hide the ground. A row reads only the frames whose rows reach its station: they join far to near as the rows do. The
pictures draw after the row's ground, in one lying order (`lyingOrder`) whichever way the camera looks:
the one placed later in the course, its Sections in order and each one's pictures in the order they are placed, lies
over, and a tire treads the one on top ([Treads](courses.md#treads)). A picture continuing sideways
repeats its outermost columns along the lateral as it continues.

Yaw/bank variants are authored images. Rendering uses point reads, binary alpha and one SINGLE sprite per
vehicle; bank is visual. One drawing serves every image, course images and vehicle pictures alike, each pixel reading
the texel its centre meets ([Sprite read contract](#sprite-read-contract)): a course image has its full size alone, and
a vehicle picture is drawn at the size its scale picks.
A vehicle's yaw image is the one for its body's direction in the straightened world, less the direction from which the
camera sees its base point there (`vehicleSpriteYaw`). In that world the body's forward unit vector runs
`sin(ψ_body − ψ_c)` to the camera's right, exactly, since `x_r` is linear in the world's XZ, and
`cos(ψ_body − ψ_road) / J` in depth, the stations it gains per metre, `J = 1 − κ·l` at its base point: its direction is
`atan2(sin(ψ_body − ψ_c), cos(ψ_body − ψ_road) / J)`, the road's heading that of the camera's ruler (turned half round
on a camera looking back, where `J` is the same). The camera sees the base point from `atan(x / d)`, its camera-right
distance `x` and depth `d`. On a road the camera follows (`ψ_c = ψ_road`, `l = 0`) this is the body's yaw relative to
the camera's; a body along the road seen by a camera held 45° from it shows 35.3°, as the road it drives on is drawn. A
vehicle beside the player, facing the same way, thus shows the side nearer the centre of the screen. The player, on the camera's axis, takes its direction alone. Each other
vehicle keeps its previous frame's yaw image until that angle passes a quarter step beyond the image's sector, so a
turning vehicle changes image one step at a time and an angle wavering at a boundary keeps one image.

The product render draws the frame and returns nothing. Measurements of a frame (the Strip ground's metrics, terrain and
sprite counts, the player's screen point and image choice) go only to a measurement sink the caller passes: DEV (the
performance HUD and the bike lean indicator, with `dev=1`), the course tool and tests; the product path passes none and
carries no DEV value. Painter order is the opaque BG, a far-to-near terrain/world-sprite merge of the pictures
whose base points lie at the player's depth `D_cam` or beyond (their lying rows laid on their terrain rows), the player,
the nearer pictures far to near, then, under the PAUSE menu or RESULT, the whole frame halved to half brightness
(`halveRgb555Pixels`: each RGB555 channel halved, flooring, once per frame over a freshly drawn scene), then HUD and the
[text layer](#text-layer). The BG writes every pixel of every frame, so there is no clear step and no pixel keeps a
previous frame. Transparent ground, including ground rows outside the Route, writes nothing and keeps the Painter image
beneath it, such as BG below the horizon. At equal depth terrain draws before sprites. Pictures
are ordered by their base points' depth and the player is one of them, at `D_cam`: a picture at the player's depth draws
before it, and a nearer one after it, its standing rows whole (a picture on the road its standing rows, its
rows below lying on the road as every picture on the road lays them; any other picture all its rows), over the player
and over every ground row. The ground never
covers the player; a vehicle or object between the camera and the player is drawn over the player, and a ground row
nearer than the player (a crest between them) does not cover a nearer picture. A frame may be drawn without a player,
its picture and its shadow, as a run draws it while the player's contact response has stopped it; its measurements then
hold NaN for the player's point and -1 for its variants.

### Shadows

A shadow is made with its picture and drawn as its picture is placed (K, 2026-12-20, the one rule). Every picture that
has one casts it, a vehicle's (the player's included), a movable object's (standing, flying or landed) and a fixed
object's, and every shadow lies on the ground, darkening the road and the pictures lying on it: its shadow place
(`SpriteShadowPlace`) is its picture's base point's station and lateral and how far that point is raised above the
ground there (`raise`: a fixed object's `groundOffset`, a flying object's height, none once it has landed, a vehicle's
underside's). There are two kinds of picture, and so two ways a shadow is made:

- A board (a course image, a movable object standing, flying or landed, a broken piece) is one picture standing in the
  road's section. The game casts its shadow from it by the road's light ([Board shadows](#board-shadows)), and it lies
  on the road's grid at its shadow place ([Pictures on the road](#pictures-on-the-road)), moved by the light as far as
  its base point is raised. A broken piece's pictures each cast their own; a piece turned to lie flat casts a thin one.
- A vehicle's picture is drawn from its model for each direction, bank and size, and each was drawn with its own
  shadow, the vehicle cast straight down by the same camera ([Picture contract](image-assets.md#picture-contract)). Its
  shadow is the one its drawn picture has: at the size and scale the picture is drawn at, its height at the picture's
  `heightRatio`, its base point where the ground beneath the picture's base point (`raise` below it) is seen, so a
  vehicle in the air leaves its shadow on the ground beneath it. Each display row darkens the texel row its centre
  meets, as the picture's row is drawn, and only on the vehicle's own road: the ground rows whose stations lie within
  its reach of its base point's (the farthest ground the picture camera drew it on), so a road crossing beneath, 50 m
  along the ruler at least ([Plan authority](#plan-authority)), or the ground beyond a crest takes none.

One drawing serves both: the ground rows darken them as they write the ground.

The ground sampler writes the covered pixels of its row at half brightness (`halveRgb555`, the one half-brightness
operation) as it writes them; transparent ground writes nothing and so stays undarkened.
Overlapping shadows form one set of pixels per row, darkened once. Sprites draw over the ground in Painter
order, so no shadow darkens a body or a sprite, and a vehicle's own body draws over its shadow. Within a Section
of several roads every road shares the Section's route coordinates, so a shadow lies on the road its vehicle is on.

### Board shadows

Every board that stands casts its board shadow (K, 2026-12-16; 45° high, K, 2026-12-19): one game-wide light,
fixed to the road, from the upper left of a camera looking along it, elevation 45° and horizontal azimuth 45°, casting
parallel light with no perspective. A point of the board `h` above its base point's ground falls `h sin(a) cot(e)` right and `h cos(a) cot(e)`
along the road away from the camera, 0.7071 h each; its frame is cast with the ground's depth at a third, `h cos(a)
cot(e) / 3` up, `H / D_cam` of it, as the [Picture contract](image-assets.md#picture-contract)'s camera, 6 m behind and
2 m above (`PICTURE_CAMERA`, `src/image/picture-camera.ts`, from which the game's camera takes its focal length and
height), drew the ground, and lies on the road at its true length ([Pictures on the road](#pictures-on-the-road)). The game casts it from the picture once, where the image is
admitted (`castBoardShadow`, `src/image/board-shadow.ts`, which owns the light, `BOARD_SHADOW_LIGHT`): every opaque
texel above the ground line through the base point moves by its height there, and every texel the moved area touches
is opaque, so no thin thing loses its shadow; rows at or below the ground line, the part lying in front of the base
point, cast nothing. The shadow's left column is the picture's, its bottom edge the ground line. An image that all lies
(`lies`) or that is the ground's own shape (`terrain`, a face between two roads) casts none; a window's opening is no
picture and casts none ([Ground and background](#ground-and-background)).

One shadow serves every placement of its picture, lying on the road ([Pictures on the road](#pictures-on-the-road)). A
fixed object raised above the ground (`groundOffset`) lays it moved as far as the light moves a point that high; one
sunk into the ground lays it moved back and only its rows cast from above the ground. A board continuing sideways
repeats its shadow with it: the part of its shadow cast from the outermost columns it repeats on a side (on the left its
first columns there and as many more as the shadow is wider than its picture, on the right its columns from the
picture's last ones there on) repeats as they do, each repetition's reaching over its neighbour's. A picture drawn flipped on its own ruler (a walking point moving
right) casts its shadow as it is drawn, so the light comes from the left. A shadow lies on the same ground whichever way
the camera looks (K, 2026-12-19), so a camera looking back sees the light from its upper right, behind it. A picture's own painted
shadow is its colors and stays. A moving or knocked object is a board too: its shadow lies on the road's grid moved by
the light as far as it is raised, near its foot once it lands. A vehicle's shadow is drawn with its picture
([Shadows](#shadows)).

Course sprites enter the render as one array of world sprites (`RenderScene.worldSprites`), with the
[puffs](puffs.md#drawing)' pictures, which are boards that cast no shadow, and the other vehicles' pictures, which
the scene adds to the same array, things with depth along the road. What they lay on the road is read from that array;
how they stand is read from `RenderScene.standingSprites`, the same pictures on the camera's ruler, which for a camera
looking ahead is the same array. Each frame the renderer
keeps those whose pseudo depth lies in the visible depth interval, projects each through the frame's camera and draws
them far to near.

### Text layer

The text layer is the one way to draw text in the frame: a 40 by 30 grid of [pattern, palette]
[text tiles](image-assets.md#text-tiles) over the 320 by 240 logical frame. It clears, writes a string from a
cell in a font and style, puts one tile, puts one overlay tile, and draws. Writing names a font, `normal` (the default),
`ornateSmall` or `ornateLarge`, and a palette: a named palette for the normal font, an ornate style's for an ornate
one. One writing path serves every font: a font of two rows, the ornate large, occupies the given row and the one
below it, its bottom row in the palette after the style's, and every row is checked before any is written. Each cell holds a tile and an overlay tile, such
as a 1-pixel mark over a HUD bar, so a mark needs no tile per combination with the bar under it. A position, string or
tile outside the grid is a `RangeError`; nothing is clipped. Drawing follows the scene render and precedes RGBA
expansion; it paints the opaque pixels of every tile except the empty pattern, then each overlay tile over its cell,
so index 0 and empty tiles leave the scene visible.

### Vehicle color and brake lamps

Vehicle documents choose a named sprite set and default color. `view/vehicle-sprites.ts` creates a vehicle's
pictures in one of its colors, a lamp state and a light: the set's palette for that color with the brake lamp's off or on
color in slot 15, one palette for every picture and size, seen in the light. The light is the course's where the
vehicle stands ([Environments](courses.md#sprites-and-environment)), the color white has in it: each RGB555 code times the
light's share of 31, rounded (`lightRgb555`). A lit brake lamp shines of itself and keeps its color. Each run entry carries its color ([Run setup](series-and-races.md#run-setup)): the
player's is the series entry's, the chosen color or the vehicle's default color, and each rival's is its series entry's
or its drawn FREE PLAY pair's; each traffic vehicle's color is drawn from its sprite set's colors by the run seed.
Player rendering binds the player's vehicle in its entry's color at assembly; `createRaceSprites` draws every other
vehicle from the sprite set of its observed vehicle ID in its observed color, binding each vehicle and color once on
first use, and each light and lamp state once when first seen. The sheets and cards show a vehicle in white light. Every competitor observation, the player's included, publishes
boolean `brakeLampOn`: that competitor's brake request in its latest step input is greater than 0.

### Vehicle picture size selection

The vehicle pictures' sizes are chosen by one rule, `selectVehiclePictureSize(scale, maxSize)`
(`vehicle/vehicle-sprite-set.ts`). `scale = 1/rho` is destination pixels per texel of size 0. It selects the nearest
integer `log2(rho)` exponent, clamped to the sizes `0..maxSize` a picture has. There is one size per octave. At the
geometric-mean boundary `scale = 2^(-n)/sqrt(2)`, it selects the coarser exponent `n+1`. No interpolation occurs. The
renderer takes an image's size by it (`spriteSizeAt`); a course image, with its full size alone, is always drawn at
size 0.

### Sprite read contract

A course image is drawn at its full size alone: `W` by `H` texels at 40 texels per metre at its base point, `W/40` by
`H/40` metres independent of opaque bounds, with its anchor `(aX, aY)` in its texel-centre coordinates
([Image assets](image-assets.md#completed-sprite-images) gives the anchor and its default); fractional and outside-frame
`aX` are valid. A vehicle picture is drawn at one of its sizes, size `k` a frame of `40/2^k` texels per metre at its base
point with its own extent and anchor, each size its own picture ([Image assets](image-assets.md#vehicle-sprite-sets)),
the one the [vehicle picture size selection](#vehicle-picture-size-selection) picks; a course image's full size is size 0.
Drawn at `p` px/m at its base point, one texel of size `k` spans `p*2^k/40` screen pixels. The anchor is the picture's
base point; every row of the picture is drawn, those below the anchor included.

Within the size drawn, nothing reduced beforehand, a texel `s` screen pixels at `p`, `sy = s cos φ` down and `sx`
across (`sx = s`, but a standing board's `sx = s cos θ`, [Sprites and Painter](#sprites-and-painter)), its frame's
left and top edges lie at `left = xAnchor − sx(aX + 0.5)` and `top = yAnchor − sy(aY + 0.5)`, and
the pixel `(x, y)` draws the texel holding `((x + 0.5 − left)/sx, (y + 0.5 − top)/sy)`, a texel's edge belonging to the
greater texel (a flipped image is its mirror, [Image assets](image-assets.md#picture-contract)), and a board continuing sideways or up reads, beyond a side
it continues, the column of its outermost ones there, or the row of its top ones, that its point falls in. A pixel whose point falls outside the frame or on a transparent texel draws nothing; a texel
narrower than a pixel shows only where a pixel's centre meets it. This is the Strips' point rule ([Strip rendering](#strip-rendering)), departing
alike from the period boards' scalers.

## Course frames

The Link's named lane centre at `s=L` and the destination's centreline at `s=0` derive the upright transform (`linkFrame`), which maps the `from` Section's frame to the `to` Section's frame. With yaw
rotation `R`:

```text
t = pTo-R*pFrom
p' = R*p+t
v' = R*v
inverse rotation = transpose(R)
inverse translation = -transpose(R)*t
```

The transform preserves world up, gravity and metric length. The Link carries the height step at the cut line as
its `rise` ([Cut lines, Links and order](courses.md#cut-lines-links-and-order)); the longitudinal
grades agree. `CourseRoute` composes the inverse Link transform into each successor's fixed world transform and adds
the rise to its height origin, once for a lap (`layCourseLap`). Vehicle state remains in the entry-rooted route world
space across the cut. `RouteOccurrence` carries its own Section identity, route
start, lateral origin, height origin and transform, including each repeated circuit lap. The route readers convert
route s to Section s by subtracting the occurrence start, add the lateral origin for the Section query, then transform returned X/Z,
heading and lateral positions into route coordinates and add the height origin to heights: the road's, its pictures'
and its objects' bodies'. The successor owns the exact seam station.
`createCourseRouteReaders` owns authoritative coordinate and height queries; `createCourseRouteVisualReaders` owns
Strip, sprite, visual and background queries. Every actor uses the same physical readers and route.

## Layer boundaries

There are two source roots: `src` for the product and `tools` for authoring and build programs.
Product code never imports tools. Neither root imports executable modules from `dist/`; tools use product source.
Reading or writing generated content under `dist/` is not a module dependency. Both roots share strict compiler
options and lint rules. [Development](../guide/development.md#typescript-tools) owns execution and checking commands.

Product source is organized by domain. Shared definitions, product compilation and runtime representation
belong inside that domain; an upper domain depends only on lower domains, and same-domain imports are unrestricted.

| Order | Layer   | Responsibility                                                                                                                                                                                                                                                                                                                                       |
| ----- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | core    | General mathematics, vectors, planar transforms, the admission toolkit, content digests and work slices                                                                                                                                                                                                                                              |
| 2     | image   | Indexed images, RGB555/RGBA codecs and the RGB555 reader, palettes, sprite formats, BG tiles and image filters                                                                                                                                                                                                                                       |
| 3     | audio   | Sound synthesis, voices and the sound graph                                                                                                                                                                                                                                                                                                          |
| 4     | course  | Course documents and compilation, road geometry, lanes, course limits and roadside objects, materials, the coordinate domain, occurrences, environment timelines and shared Route readers                                                                                                                                                            |
| 5     | vehicle | Vehicle mechanics, vehicle and driving document compilation, vehicle sprite sets (library admission, color/lamp variants, yaw/bank selection) and accepted operation requests                                                                                                                                                                        |
| 6     | content | Content manifest format and, separately, delivery (fetch, digest verification, decode); saved JSON layout; document catalogs and their rules; loading courses, materials, the vehicle sprite sets and vehicle/driving definitions from delivery; the run vehicle and its identity; generated racing-line and time-budget formats and their admission |
| 7     | input   | Keyboard/touch/gamepad adapters and arbitration producing vehicle operation requests; the published final sample and touch observation                                                                                                                                                                                                               |
| 8     | race    | Runs, course worlds, fixed step, progress, gates, timing, drivers with their ways and the lane field, traffic, contacts between vehicles, barrier lines and standing objects, and recovery                                                                                                                                                           |
| 9     | view    | Cameras, projection, ground rows, sprite placement, course scenes, drawing composition and framebuffer                                                                                                                                                                                                                                               |
| 10    | shell   | DOM, frame loop, screens and the selection flow, run assembly, the player record and records, HUD, DEV, startup and browser composition                                                                                                                                                                                                              |

The [dependency check](../../tests/dependencies.test.mjs) parses imports, type-only
imports, re-exports, inline import types, literal dynamic imports, CommonJS references, worker entries
and worklet modules. It also examines scripts in tool HTML and resolves TypeScript module aliases.
Product source has exactly these ten directories; startup files belong to shell. Every cross-domain
import follows the order and participates in the layer-cycle check, without product-layer exceptions.

Tools use the compositions they share with the browser from race and view. From the shell, every tool may
import only the DOM helpers (`src/shell/dom.ts`); the dependency check enforces this one rule.

The authoring core in `tools/authoring` is one compile, in three steps, over a content store. A content store
(`ContentStore`) reads and lists the documents and files under `content/` by relative path; each platform
supplies one, and the Node commands use the file-system store in `tools/node`. The core compiles in three steps, each
admitting its documents and taking only the earlier products it reads, each with its own product type:
`compileRunInputs(store, courses)` compiles what a run of those courses reads (`RunInputs`: the materials, vehicle
definitions, sound settings and the courses), which a measurement job runs on; `compileContent(store)` compiles every
authored document but the measured products (`CompiledContent`: the run's inputs for every course, the series, the
front end, and every delivered file short of the measured products), which tools that produce the measured products
or need none work on; `deliverContent(store)` admits the saved measured products last (`DeliveredContent`: that
content and every delivered file, kind, ID and bytes). Each returns its product or the admission diagnostics and no
product. Every compile reads the store and runs whole. The core only reads: a store has no
write, a command writes [what it opened](../guide/development.md#reading-and-writing-content), and the edited store is compiled again. Every authored JSON document under
`content/` is kept in the saved JSON layout (`formatSavedJson`), so a replacement changes only the edited values, except the image documents, which
are named by their bytes' digest. File I/O, workers and exit codes belong to the commands. A layered store (`createLayeredStore`) shows a store with changes over it, as a build with the [local originals](../guide/development.md#local-originals) reads it.

There are no other dependency exceptions. Course commands belong to `tools/course` and reference production to the
authoring core; the product retains shared course admission, live driving policy,
and racing-line and time-budget readers.

The dependency check holds each tool directory to the directories it may import, none of them a command's:
`tools/authoring`, the core; `tools/graphics` over it; `tools/node`, the I/O every command shares (the file-system
content store, the commands' options, reading and atomic writing); the commands over those (`tools/originals`,
`tools/course`, `tools/build`, `tools/race`); and `tools/course-viewer`, the one browser tool, over the core alone. A cycle among files that share types alone is no layer's breach; no file depends at run time on one that
depends on it. Sprite normalization, palette generation and the
sprite operations belong to `tools/graphics`. Shared image formats, filters, codecs and product limits remain
in `src/image`; authoring-only limits stay with the tools.

Vehicle mechanics take dynamic state and an immutable vehicle model as separate inputs; state holds
no definition value, and each race actor pairs its state with its model. The race builds every competitor's
mechanics, the player's included, from its run entry: one model per entry vehicle, shared by entries with the
same vehicle, and each competitor's state and recovery state at its grid slot with the run's start speed; each
rival's driver comes from its entry's vehicle. The shell and other compositions supply the player's input only;
manual recovery is a race operation, and body contact is a race computation whose force reaches each vehicle as the
mechanics' one external-force input, so physics never sees another vehicle. `SIM_DT` is the only authority for the step length. The race advances in fixed
steps of it: `advance(input)` takes no step length, and the start phase, the checkpoint clock's race time,
recovery timing and event times all use `SIM_DT`. The model carries its fixed step, received when
it is built; vehicle mechanics never import race, so every composition passes `SIM_DT` when it builds a model. The composition shared by
browser, race, tools and scenarios lives below shell: content owns the run vehicle (vehicle and
driving definitions only: `RunVehicle`, `createRunVehicle` and its identity on a material catalog,
`runVehicleSha256`) and the
generated product formats with their admission (`racing-line.ts`, `course-time-budgets.ts`, and `admitProduct`,
which admits a delivered product with its delivered path as the diagnostic document), shared by the build's
producers and the race and browser that admit them; race owns the fixed simulation step (`SIM_DT`) and the course
world (`createCourseWorld`: the Route runtime loaded for an observer window, the driver lookahead and one
fixed step); view owns the course scene, which adds rendering and supplies the current camera's loading
window. Shell owns the observer's camera, and race actors contain no camera state. Consumers outside vehicle
physics read vehicles through read contracts (`vehicle-contract.ts`) whose fields are all required and read by their
consumers; the plan coordinate projection in them is read-only, and only physics and recovery write it through the
vehicle state. Race owns the camera-independent competitor observations (`competitor-observation.ts`): one per
competitor, the player included, holding only the values display, camera and audio read (identity and form, pose,
render height, chainage and lateral, velocities, speed, body pitch, lateral acceleration, brake lamp, the actual controls (the
steering actuator, the front road wheel's offset from automatic steering as a fraction of the steering limit, the
throttle and brake actuators, and the share of each station's requested pedal brake torque that the torque protections
apply, the handbrake's apart, 1 without a request), powertrain
observations including the selected gear, the fuel-cut latch and the race's simulation seconds at the latest shift,
and tire observations)
and never vehicle state or a model. The race copies those of the vehicles on the resident window at the end of every advance, including held READY steps,
once at creation and after a manual recovery. They are borrowed: the race overwrites the same objects on the next
advance, so consumers read them before then. Display, the camera and audio read only these observations. `observe()` returns the player's observation and those of rivals and,
in a separate list, of traffic on the resident window, the one residency decision; displays draw and voice rivals and
traffic by the same rules. `observe()` also lists the movable objects the race has knocked (occurrence, object index,
flying or landed, position and height); the course scene draws every other movable placement standing and each knocked
one, by its Section's appearance's picture of the object (`objectPictures`), at its observed place in its flying or landed picture, so the race owns where an object is and view only how it
looks. View owns rival sprite selection and assembly. Course owns VehicleWorld, surface
readers and the physical driving source. Race consumes that source only. The course world owns the combined pre-lock render/driver query-depth
admission, and the course scene binds physical and appearance products.
RGBA conversion, sprite images and their formats belong
to image; framebuffer writes and sprite drawing belong to view. The framebuffer stores RGB555: palettes, BG
tiles and Strip ground write their RGB555 colors (sprite index 0 is transparent), and the shell expands the
frame to RGBA through one 32,768-entry table when presenting it. Compiled Strip slabs and their
reader belong to course. View owns Strip row sampling.
Environment timelines are course data.

### A race's fixed step

Four modules own a step's parts, and `createCourseRace` composes them and holds their order alone, one short function
(`advance`), the same in READY, while the run goes on and after its ending. Each part reads what those before it left:

1. The field (`race-field.ts`), who is in the run, settles who is on the road: a CHASE rival coming, and the rivals
   crossing the live window's ends. Where a competitor stands is one value, which the field alone replaces, whole
   (`CompetitorStanding`); one waiting or gone has no vehicle, its mechanics and its driver's workspace made as it comes
   on the road; the one list of the vehicles on the road changes only as a vehicle enters or leaves, so one
   placed is seen by the next placement of the same step.
2. The driving (`race-driving.ts`), which alone moves vehicles but for a CHASE rival coming, takes the contact forces from the state at the step's
   start, then moves each vehicle with its recovery, then the standing objects. The player's input drives its vehicle
   while the run goes on and after GAME OVER; without it, and after GOAL, its run driver does.
3. The judgement (`race-judgement.ts`) counts READY, or takes the step's crossings in the order of their race time up to
   the ending; one of the player's exactly at the deadline counts.
4. The field renews who is in the run: from GO the traffic, then, while the run goes on, the rivals leaving, joining and
   appearing. From the ending no rival does.
5. The observation (`race-observation.ts`) copies the step for the view, the sounds and the displays, lent until the
   next one.

## Course loading

All selected-course inputs and generated vehicle/timing data are ready before ticks. The shared compiler expands saved
constructs and builds immutable fields for every Section. Aliases share canonical records and each reusable
Section's field; repeated circuit occurrences reuse the single source. Input or compilation failure publishes no partial
reader or run.

Replacement suspends input, audio and ticks, shows coherent loading/failure state and supports retry. Stale arrivals
cannot replace a newer selection. Resume uses a fresh clock and cleared input ownership. Driving previews use the same
compiler/readers, camera, renderer and mechanics as the browser.

Compiling a course is cooperative work. `compileCourseDocument` takes work slices (`WorkSlices`,
`core/work-slices.ts`) and, between its units of work (an image, a Section's stage, an expanded Strip element, a
resolved slab), pauses when its slice is due; a pause yields to the
caller's event loop, and the compiled product is the same however the work was sliced. It reports the share of its
Sections compiled as each is. Tools, the build and the
scenarios pass no slices (`UNSLICED`) and compile through. A course image is admitted from its saved bytes once, in
one unit: the decoded readers are kept and the parsed document is dropped (build compilers that read the saved
documents ask for them, frozen). The browser's slices are its own ([Browser](browser.md#display-and-scheduling)).

The page's startup reads its delivered files in the same slices through one counted reading
(`createCountedReading`, `content/content-delivery.ts`): its files are a plan of manifest entries, its loaders run one
at a time and the files each takes count as read, by their manifest sizes, once it returns. A catalog's documents are decoded one unit each, and
a vehicle sprite set, read when first drawn, is admitted in steps (`admitInSlices` over `vehicleSpriteSetDocumentSteps`),
one a picture; tools and the build read the same documents through, with no slices.

## Definition delivery

Vehicle mechanics, vehicle listing and driving documents are manifest entries like every delivered file;
[Development](../guide/development.md#build-outputs) owns the manifest kinds and output layout.
Vehicle and driving document formats and their compilation belong to the vehicle layer; the content layer
assembles their catalog, and the generic manifest only resolves and verifies their bytes. Definition compilation resolves named sprite sets/default colors against the sprite sets' facts (`VehicleSpriteSetFacts`: each set's ID, color names and bank count, without its pictures) and sound IDs through the lower audio layer's
TypeScript sound products and returns deeply immutable records that publish each fact once: the source documents and
what they compile to or name, never a copy of a document field. [Vehicle physics](vehicle-physics.md#material-vehicle-and-driving-documents)
owns the versioned formats and their format-specific admission rules. Composition roots load the collection before scene/run creation and explicitly pass it to
selection controls, HUD/audio, scene coverage, reference tools and scenarios. `compileVehicleDefinitions` admits the collection from
definition documents and the sprite sets' facts: consumers call it through `loadVehicleDefinitions` with delivered content,
which reads the facts from the [vehicle sprite index](image-assets.md#vehicle-sprite-index) and no set, and the
content build calls it directly with the documents and the facts of the sets it has just admitted. A definition holds
its set's facts alone; whatever draws a vehicle (the run's pictures, the selection's cards, tools) receives the read
sets and takes the vehicle's by its set ID (`VehicleSpriteSetOf`).
