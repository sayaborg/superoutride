# Making courses, vehicles and series

How a course, a vehicle, a series or a shared picture is added, changed, tried, put back and removed. Each step names
the document that owns its rule; nothing here restates one.

| To                                 | The shortest way                                                                                                                                    |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Add a vehicle                      | Its folder ([A new vehicle](#a-new-vehicle-or-one-made-from-another)), a class that has it, `npm run build`, `npm run measure -- generate`          |
| Add a course                       | Its document and its course text ([A new course](#a-new-course)), a class that runs it, `npm run build`, `npm run measure -- generate`              |
| Remove what others share           | The references first, then the file ([Changing a name and removing](#changing-a-name-and-removing)), `npm run build`, `npm run measure -- generate` |
| Measure again                      | `npm run build` names what is out of date, `npm run measure -- generate` measures that alone                                                        |
| Check or make an original's course | [A conversion checked again](#a-conversion-checked-again)                                                                                           |

A step refused has written nothing under `content/`: [go back](#every-change) to the original its message names.

- [Every change](#every-change): the five steps they all take
- [A new course](#a-new-course)
- [A new vehicle, or one made from another](#a-new-vehicle-or-one-made-from-another)
- [Changing a shared picture and putting it back](#changing-a-shared-picture-and-putting-it-back)
- [A series](#a-series)
- [Changing a name and removing](#changing-a-name-and-removing)
- [A conversion checked again](#a-conversion-checked-again)

## Every change

| Step                              | With                                                                                                                                        | What it tells                                                                                                               |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| 1. Write the original             | A file under `content/` that is [an author's](development.md#reading-and-writing-content), or a command that writes one                     | A document's place by its JSON Pointer, as a command writes it                                                              |
| 2. Make what is made of it        | [`npm run sprite`](development.md#sprite-command), [`npm run pictures`](development.md#pictures-command)                                    | What was written, or the recipe's fault                                                                                     |
| 3. Check it and see what it moves | [`npm run course -- compile <file>`](development.md#course-commands) for a course in seconds; `npm run build` for all                       | Each fault's document, JSON Pointer, code and message; once there is none, each measured product no longer current, and why |
| 4. Measure                        | [`npm run measure -- generate`](development.md#measured-products), where the build names a measured product                                 | What was measured and what was written                                                                                      |
| 5. Try it, then check the whole   | `npm run build`, the game or the [course viewer](development.md#course-viewer) from a local server ([Run](../../README.md#run)), `npm test` | How it looks and drives; everything the release needs                                                                       |

`git status` after a step shows every file it wrote: an original, what is made of it, and what is measured are all
saved, and go in one change.

**When a step is refused.** It has written nothing under `content/`; what it left in `dist/`, a check sheet or a part
of a build, the next run makes again. A fault names the original to mend, never a file made from it: an
entry expanded over several joinings is reported where the series writes it. Mend that and run the same step again. A
command stopped part way is run again the same way ([Reading and writing `content/`](development.md#reading-and-writing-content)).

## A new course

A course made by hand, as TSUKUBA is. An original's course is never written by hand: its conversion
[raises it again](../originals/README.md#raising-the-originals-again).

1. **Its document**, `content/courses/<id>.course.json` ([CourseDocument](../specifications/courses.md#coursedocument)):
   its Sections in the order they are driven, begun from another course's document or by hand. [The course
   commands](development.md#course-commands) edit it, check it alone and draw a frame of it (`render`).
2. **Its images**, by name: one that is there, shared, or one of its own from a source and recipe under
   `content/sprite-sources/` ([Sprite operations](../specifications/image-assets.md#sprite-operations)). A name ending `-mirrored` is the
   reflection made with the image it reflects, never a source's.
3. **Its name and description**, its entry in the [course texts](../specifications/courses.md#course-texts).
4. **Its music and jingles**, if it has its own, a [course-sound document](../specifications/courses.md#course-sounds).
5. **The series it is in**, in its `courses` ([A series](#a-series)). FREE PLAY drives any course.

**Measured:** its racing lines, and its reference times where a class with a clock runs it. A later change measures them
again only where [what a run reads](../specifications/courses.md#compiled-identity-and-project-publication) changes: the
road, a limit, a material or a solid object, and never a color or what is only drawn.

**Tried:** the course viewer shows its structure from any angle; the game, any class or FREE PLAY on it.

## A new vehicle, or one made from another

A vehicle is one folder, `content/vehicles/<ID>/`
([Material, vehicle and driving documents](../specifications/vehicle-physics.md#material-vehicle-and-driving-documents)). It always holds
`listing.json`, with a `selectionOrder` of its own; the rest only where it is the vehicle's own. What is another's the
listing names by that vehicle's ID, and nothing is copied:

| To make                                       | Its folder holds beside `listing.json`                                                                                                                                  |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Another color of a vehicle                    | No folder: a livery (a palette, of shapes) in the vehicle's `pictures.json`, and the color's name in its listing's `colorNames`; the set is made again with `replace`   |
| The same car in another role, as a police car | `pictures.json`, if it looks otherwise                                                                                                                                  |
| A tune, as a DRIFT SPEC                       | `mechanics.json`, a tune: its `base` and only the values it changes, a group such as `tire` whole ([Calibration](../specifications/calibration.md) owns their meanings) |
| A car or motorcycle of its own                | `mechanics.json`, `sound.json` and `pictures.json`                                                                                                                      |

1. **`mechanics.json`**, from its [sources](#sources-of-a-vehicle), its values by [Calibration](../specifications/calibration.md).
2. **`sound.json`**: its exhaust by the rules of [Exhaust topologies](../specifications/calibration.md#exhaust-topologies).
3. **`pictures.json`**: the recipe from which the [pictures command](development.md#pictures-command) writes the sprite
   set the listing names, of K's model or of shapes
   ([What each set is made from](../specifications/image-assets.md#what-each-set-is-made-from)). Its check sheet shows the set.
4. **A class that has it** among its `vehicles`, in its `entries` or in its `traffic` ([A series](#a-series)). A vehicle
   no longer and no wider than its form's grid body can be driven ([Run
   setup](../specifications/series-and-races.md#run-setup)); a larger one is traffic alone.

**Measured:** its engine loudness, and the racing lines and reference times of the classes that time with it. Its base's
change measures a tune again too. A color, a name or a picture measures nothing.

**Tried:** FREE PLAY offers every vehicle that can be driven, on every course.

### Sources of a vehicle

Its page, `docs/vehicles/<ID>.md` ([The vehicles](../vehicles/README.md)), holds the evidence read, the values adopted and
why, and the estimates; the mechanics document alone holds the values.

## Changing a shared picture and putting it back

Pictures are shared by name, so a change shows wherever the name is placed.

| Picture             | Who shows it                                                     | What to change                                                                                                                         | Made again by                                  |
| ------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| A course image      | `grep -rlE '"<name>(-mirrored)?"' content/courses`               | Its source or recipe, `content/sprite-sources/<name>` ([Sprite operations](../specifications/image-assets.md#sprite-operations))       | `npm run sprite -- import <name>`              |
| A vehicle's set     | `grep -l '"spriteSet": "<set>"' content/vehicles/*/listing.json` | The recipe of the one vehicle that has it ([What each set is made from](../specifications/image-assets.md#what-each-set-is-made-from)) | `npm run pictures -- <ID> replace`             |
| A screen picture    | The series and front end documents that name it                  | Its source or recipe ([Screen pictures](../specifications/image-assets.md#screen-pictures))                                            | `npm run screen-pictures`                      |
| An original's image | `content/originals/`, its own courses alone                      | Nothing by hand: its conversion                                                                                                        | [Road data](development.md#road-data-commands) |

- **For one course or vehicle alone**, do not change the shared one: give the picture a name of its own and name that.
- **To put it back**, take the source and its recipe back from Git and make it again: the same source and recipe make
  the same file, so `git status` then shows nothing changed.
- **What cannot be made again** is an original itself, however it is saved, and is not written over: a set
  [without a recipe](../specifications/image-assets.md#what-each-set-is-made-from), a set of a model without its branch, and a course
  image without a source under `content/sprite-sources/`.

**Measured:** nothing, unless [a run reads it](../specifications/courses.md#compiled-identity-and-project-publication):
a solid object's size, or a tread's texels lying on the road.

## A series

1. **Its document**, `content/series/<id>.series.json` ([Series
   documents](../specifications/series-and-races.md#series-documents)): its courses, and the classes that play them, each
   with the rules its class document leaves to the series. A new way of playing is a class document,
   `content/classes/<id>.class.json`.
2. **Its place in SELECT SERIES**, its ID in `content/front-end/selection.json` ([Front end selection
   document](../specifications/series-and-races.md#front-end-selection-document)). A series with `dev` true is not
   listed there and shows with `dev=1` alone.
3. **Its picture and track**, by name: a [screen picture](../specifications/image-assets.md#screen-pictures), or null to stand in the main
   world, and a delivered music track, or null for silence.

**Measured:** the reference times of its classes with a clock.

## Changing a name and removing

The name shown is a line of its own: a vehicle's in its listing's `metadata`, a color's in its `colorNames`, a course's in
the course texts, a series' in its series document and a class's in its class document. It is changed there alone, and nothing is measured.

A file's name, and a vehicle's folder's, is its ID, so a new name is a new file and a changed reference wherever the old
one is named. Change or remove the references first, then the file or folder; the build names each reference left
without its document, at its place.

| Removing  | Its references                                                                                                | What it leaves to remove                                                         |
| --------- | ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| A course  | The classes' `courses`, its course-sound document's `courses`, other courses' joinings                        | Its entry in the course texts, and its images and sources no other course places |
| A vehicle | The classes' `vehicles`, `entries` and `traffic`, courses' crossing cars, the listings and tunes that name it | Its sprite set, unless another listing names it; its page in `docs/vehicles/`    |
| A series  | The front end selection                                                                                       | Its picture and its sources, and its track, where no other names them            |

`npm run measure -- generate` then removes the measured products nothing owns. A picture that
[cannot be made again](#changing-a-shared-picture-and-putting-it-back) is kept, or removed only when K says so.

## A conversion checked again

An original's courses and pictures, `content/originals/`, are its conversion's alone, and [need its ROM
zips](../originals/README.md#raising-the-originals-again).

1. **One original**, after a change of its conversion: `npm run road-data -- <original>-course` names each file that
   would differ and writes nothing.
2. **All of them**, before the change is released, or after one of a shared part: `npm run road-data -- originals --check`.
3. **Write** what is meant to differ: `npm run road-data -- originals`, then `npm run build` and
   `npm run measure -- generate` where it names a course whose measured products are out of date.

A difference not meant is the conversion's to mend, never the file's: take the files back from Git and run the check again.
