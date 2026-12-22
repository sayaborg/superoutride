# Making courses, vehicles and series

How a course, a vehicle or a series is added, derived, changed and removed. Each step names the document that owns its
rule; nothing here restates one. Everything made is under `content/`; what a command writes there is named as such.

## The way every change goes

| Step                       | With                                                                                                 | What it tells                                                                         |
| -------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 1. Write the original      | [The workbench](development.md#workbench) and its editors, or a file                                 | A document's place by its JSON Pointer, as it is written                              |
| 2. Check it                | The workbench's compile, or `npm run course -- compile <file>` for a course, `npm run build` for all | Each fault's document, JSON Pointer, code and message                                 |
| 3. Make what is made of it | `npm run pictures -- <set>` and `npm run sprite -- import <name>` for pictures                       | What was written, or the recipe's fault                                               |
| 4. Measure                 | `npm run measure -- generate`                                                                        | Each racing line, reference time and loudness that was stale, why, and what it is now |
| 5. Check the whole         | `npm test`                                                                                           | Everything the release needs, the driving scenarios included                          |

Changes made in the browser reach the repository as an archive ([Applying changes](development.md#applying-changes)),
before step 4. A fault names the original to mend, never a file made from it: an entry expanded over several joinings
is reported where the series writes it.

### When two edits meet

The editing pages of one build share one working state in the browser. An edit made from a file another page has
written since is refused, naming the file: nothing of that edit is written, the other page's stays, and what is being
typed stays in its field. A failed write keeps nothing of itself. Closing a page loses no confirmed edit; Discard and
opening an archive replace the whole state after asking. Applying an archive writes all of it or none, and refuses a
file the repository has changed since the archive's build ([Workbench](development.md#workbench)).

## A course

A course made by hand is, as TSUKUBA is:

1. **Its document**, `content/courses/<id>.course.json` ([CourseDocument](content-and-gameplay.md#coursedocument)): its
   Sections in the order they are driven. [The course editor](development.md#course-editor) and
   [the course commands](development.md#course-commands) make it; `npm run course -- findings <file>` lists what to
   clean.
2. **Its images**, under `content/images/`, imported from their sources and recipes under `content/sprite-sources/`
   ([Course image sources](image-assets.md#course-image-sources)).
3. **Its name and description**, its entry in `content/course-texts.json`
   ([Course texts](content-and-gameplay.md#course-texts)); a course without one fails the build.
4. **Its sounds**, if it has its own, a [course-sound document](content-and-gameplay.md#course-sounds).
5. **A class that runs it**, which lists it in `courses` ([A series](#a-series)). FREE PLAY drives any course a series
   runs.

Its racing lines and, where a class times it, its reference times are measured. Images and sounds are shared by name:
a course names one that is there rather than keeping a copy.

An original's course is never written by hand: its conversion [raises it again](original-road-data.md#raising-the-originals-again).

## A vehicle

A vehicle is its listing, `content/vehicle-listings/<ID>.json`, with a `selectionOrder` of its own, which names all it
is made of ([Material, vehicle and driving documents](vehicle-physics.md#material-vehicle-and-driving-documents)).
Several listings may name one mechanics document, sprite set or engine sound; a new vehicle needs only what is new:

| To make                                       | Write beside its listing                                                                                                              |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Another color of a vehicle                    | No listing: a livery (a palette, of shapes) in its set's recipe, and the color's name in its listing's `colorNames`                   |
| The same car in another role, as a police car | A sprite set, if it looks otherwise; the listing names the car's own mechanics and sound                                              |
| A tune, as a DRIFT SPEC                       | A tune in `content/vehicles/<ID>.json`: its `base` and only the values it changes ([Calibration](calibration.md) owns their meanings) |
| A car or motorcycle of its own                | Its mechanics in `content/vehicles/<ID>.json`, its engine sound, its sprite set and its sources, below                                |

- **Engine sound**: `content/engine-sounds/<ID>.json`, its exhaust by the rules of
  [Exhaust topologies](calibration.md#exhaust-topologies)
  ([Observations and engine sounds](audio.md#observations-and-engine-sounds)).
- **Sprite set**: a recipe in `content/vehicle-picture-sources/<set>.json`, from which `npm run pictures -- <set>`
  writes `content/sprites/<set>.json` and a check sheet ([Pictures command](development.md#pictures-command)). It is
  drawn from one of three sources: K's model, at a fixed commit of its own branch
  ([Model solids](image-assets.md#model-solids)); four views, front, side, rear and top, kept beside the recipe
  ([Vehicle picture generator](image-assets.md#vehicle-picture-generator)); or shapes
  ([Shape solids](image-assets.md#shape-solids)). A set without a recipe is an original itself
  ([What each set is made from](image-assets.md#what-each-set-is-made-from)).
- **Sources**: its section in the ledger of its kind ([Racing vehicles](racing-vehicles.md),
  [Road motorcycles](road-bikes.md), [Arcade car selections](chase-turbo-vehicles.md)): the evidence read, the values
  adopted and the estimates. The mechanics document alone holds the adopted values.

A class offers it among its `vehicles`, drives it in its `entries`, or meets it in its `traffic`. Its engine loudness is
measured, and the racing lines and reference times of the classes that time with it; a color or a name moves none of
them.

**Where it can be driven.** A vehicle no longer and no wider than its form's grid body can be a class's, a trial
included ([Run setup](content-and-gameplay.md#run-setup)); a larger one is traffic alone. The workbench's and the course
editor's Run offer just the vehicles of the runs the compile planned. While a course's measured products are stale, Run
is a trial: the player alone on the centre lane, without a clock.

## A series

1. **Its document**, `content/series/<id>.series.json` ([Series documents](content-and-gameplay.md#series-documents)):
   its classes, each with its courses, vehicles, field, traffic and clock.
2. **Its place in SELECT SERIES**, its ID in `content/front-end/selection.json`
   ([Front end selection document](content-and-gameplay.md#front-end-selection-document)). A series with `dev` true is
   not listed there and shows with `dev=1` alone.
3. **Its picture and track**, by name: a [screen picture](image-assets.md#screen-pictures), or null to stand in the main
   world, and a delivered music track, or null for silence.

Classes with a clock need their courses' reference times, which `npm run measure -- generate` measures.

## Changing a name and removing

A file's name is its ID, so a new name is a new file and a changed reference wherever the old one is named. Remove the
references first, then the file; the build names each reference left without its document, at its place.

| Removing  | Its references                                                                         | What it leaves to remove                                                                                   |
| --------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| A course  | The classes' `courses`, its course-sound document's `courses`, other courses' joinings | Its entry in the course texts, and its images and sources no other course places                           |
| A vehicle | The classes' `vehicles`, `entries` and `traffic`, courses' crossing cars               | Its mechanics, unless another listing or a tune names it; its sound and set likewise; its ledger's section |
| A series  | The front end selection                                                                | Its picture and its sources, and its track, where no other names them                                      |

`npm run measure -- generate` then removes the measured products nothing owns. Before removing a sprite set, see
[what it is made from](image-assets.md#what-each-set-is-made-from): one without a recipe cannot be made again, nor one
made from a model without its branch. Nor can a course image without a source under `content/sprite-sources/`.
