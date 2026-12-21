# Development commands and build outputs

Use Node.js 24. [AGENTS](../AGENTS.md) owns checks and release procedure.

## Adding a course or a vehicle

One course or one vehicle at a time, from its inputs to what the build delivers. Each step names the document that
owns its rule; nothing here restates one.

### A course

- **An original's course** is raised from its ROMs, never written by hand: follow
  [Raising an original from its ROMs](original-road-data.md#raising-an-original-from-its-roms) for a new original, and
  [Raising the originals again](original-road-data.md#raising-the-originals-again) for one already read. Its conversion
  writes its courses, boards, pictures and skies under `content/originals/`; `npm run road-data -- originals --check`
  shows that every original's outputs are the committed ones ([Road data commands](#road-data-commands)).
- **A course made by hand** is one course document, `content/courses/<id>.course.json`
  ([CourseDocument](content-and-gameplay.md#coursedocument)), with its images under `content/images/` from their
  sources ([Course image sources](image-assets.md#course-image-sources)). [The course editor](#course-editor) and
  [the course commands](#course-commands) make it; `npm run course -- compile <file>` admits it and
  `npm run course -- findings <file>` lists what to clean.
- **Its words and sounds.** Its name and description are its entry in `content/course-texts.json`
  ([Course texts](content-and-gameplay.md#course-texts)); a course without one fails the build. Its own sounds, if any,
  are a course-sound document ([Course sounds](content-and-gameplay.md#course-sounds)).
- **A series that runs it.** A class lists it in `courses` ([Series documents](content-and-gameplay.md#series-documents));
  the vehicles of a series whose `racingLines` are `own` time its racing lines.
- **Measured again.** `npm run measure -- generate` solves its racing lines and measures its reference times
  ([Measured products](#measured-products)), writing them under `content/`; only what is stale or absent is measured.
- **Checked and delivered.** `npm test`, its driving scenarios included. The build admits the course and
  its measured products and delivers them ([Build outputs](#build-outputs)).

### A vehicle

- **Its listing.** `content/vehicle-listings/<ID>.json`, the vehicle, with a `selectionOrder` of its own. It names
  everything the vehicle is made of: its mechanics, its engine sound and its pictures
  ([Material, vehicle and driving documents](vehicle-physics.md#material-vehicle-and-driving-documents)).
- **Its mechanics.** The document `content/vehicles/<ID>.json` the listing's `mechanics` names: a new one for a new
  physical vehicle, one already there that the vehicle shares, as a police car shares its car's, or a tune of one, as
  a DRIFT SPEC is, which gives only what it changes ([Calibration](calibration.md) owns the values' meanings).
- **Its engine sound.** Its own, `content/engine-sounds/<ID>.json`, its exhaust by the rules of
  [Exhaust topologies](calibration.md#exhaust-topologies), which the listing's `sound` names
  ([Observations and engine sounds](audio.md#observations-and-engine-sounds)).
- **Its pictures.** A recipe, `content/vehicle-picture-sources/<set>.json`: from K's model, kept at a fixed commit of
  its own branch ([Model solids](image-assets.md#model-solids)), or from shapes
  ([Shape solids](image-assets.md#shape-solids)). `npm run pictures -- <set>` writes `content/sprites/<set>.json` and a
  check sheet ([Pictures command](#pictures-command)); the listing's `visuals` name the set.
- **Its sources.** Its section in the ledger of its kind ([Racing vehicles](racing-vehicles.md),
  [Road motorcycles](road-bikes.md), [Arcade car selections](chase-turbo-vehicles.md)): the evidence read, the values
  adopted and the estimates. The definition alone holds the adopted values.
- **Where it runs.** A series' class names it among its `vehicles`, its `entries` or a traffic group
  ([Series documents](content-and-gameplay.md#series-documents)); only one within its form's grid body stands on a
  grid ([Run setup](content-and-gameplay.md#run-setup)).
- **Measured again.** `npm run measure -- generate` measures its engine loudness ([Engine loudness](audio.md#engine-loudness)),
  and, where a series times racing lines with it, those lines and their reference times.
- **Checked and delivered.** `npm test`, its driving scenarios included. The build admits the documents, the
  set and the loudness entry, and writes the sprite index ([Build outputs](#build-outputs)).

Not part of adding one: the product courses and pictures made from an original, which wait for K to start them again
([Product pictures, step by step](#product-pictures-step-by-step)), and [Vehicle validation](#vehicle-validation), which
measures a vehicle and changes nothing.

## Commands

| Command                       | Purpose                                                                 |
| ----------------------------- | ----------------------------------------------------------------------- |
| `npm ci`                      | Install locked dependencies                                             |
| `npm run check`               | Lint, format, strict type checks, dependencies, links and sprites       |
| `npm run check:static`        | `check` without the product type check, which `npm test`'s build does   |
| `npm run drift-evaluation`    | Drive the drift style alone on a course's line; CI does not run it      |
| `npm run lint`                | Lint source, tests and tools                                            |
| `npm run format`              | Format maintained files                                                 |
| `npm run format:check`        | Check formatting; `content/` JSON has its own layout owner              |
| `npm run check:links`         | Check the Markdown's relative links and their headings' fragments       |
| `npm run check:sprites`       | Check that course images are their sources' imports, byte for byte      |
| `npm run build`               | Clear dist, check and bundle the game, build tools and generate content |
| `npm test`                    | All checks, build, startup and screens smoke and driving scenarios      |
| `npm run pictures -- <set>`   | Generate a vehicle sprite set from its recipe                           |
| `npm run vehicle-validation`  | Measure catalog vehicles on a flat straight; alters no vehicle data     |
| `npm run hud-tiles`           | Draw the HUD part tiles and pictures into the text tiles                |
| `npm run skies`               | Draw the course skies that have sources into course images              |
| `python3 -m http.server 8000` | Serve the checkout, game and tools                                      |

### Driving scenarios

`tests/scenarios/race.test.mjs` and `driving.test.mjs` define the scenarios, by course, on the product course
TSUKUBA; `driving-harness.mjs` assembles the same scene, race,
vehicle physics, route readers, camera and rival sprite rendering as the browser, and prepares each run from a request
through the browser's path (`prepareRun`: the run admission, the products it needs from delivery, and resolution).
The player is driven by the product's driver: an advance without input hands the player to its run driver, the standard
driver ([Driver roles](content-and-gameplay.md#driver-roles)), which plans, follows, passes and merges by the drivers'
rules. Policies that need other inputs script them: the course limit and broadside policies hold pedals and steering.
The harness drives a run alone; what a run shows is its observers' (`driving-observers.mjs`, and a policy's own in
`driving-policies.mjs`), each reading every step and judging the run at its end, so a new check is one more observer.
`npm test` runs them on every
CI build. After `npm run build`, use `npm run test:scenarios` alone. The Node test runner reports total wall time and
per-scenario times; these are observations, not timing gates.

Each scenario runs twice at the browser's fixed 1/60-second step and compares a digest of every
step's vehicle, recovery, progress and camera states plus outcome evidence. No pixel baselines or
wall-clock metrics enter the comparison. Rendering runs every simulated second, on recovery and finish,
and every tenth of a second outside the coordinate domain, through the browser's scene, which draws the ground
by its one read, each pixel the point its centre meets.
All live vehicle numeric leaves, camera values and route occurrence coordinates/transforms must remain
finite. Each actor's s may move at most the loading coverage record's one-step allowance per step unless recovered.
The next pending crossing cannot move backward, and accepted finish counts cannot decrease. The course limit policy
starts at 30 m/s: initial conditions through the ordinary vehicle constructor, with no pose or progress edits during a
run (the broadside policy places the player once, before READY). In every row, rivals and traffic neither recover nor
meet a course limit (the race's step observation names each vehicle a course limit pushes); outside the
course limit and broadside policies, the player neither recovers nor meets one either. Leaving the pavement is not
checked: a lane change at speed can overshoot its lane a few centimetres off the pavement. Merges, rank limits, ahead
entries and movable objects have no driving scenario. Each row checks a situation no other row does:

| Row (course)                                       | Policy                                                                             | Passes when                                                                                                                                          |
| -------------------------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| course limit pushes back (TSUKUBA)                 | steering −0.12 for 4 s from 30 m/s on the home straight, then its driver           | the left course limit pushes the player, which neither recovers nor leaves the domain, returns to the road and drives on above 20 m/s                |
| stopped broadside against a course limit (TSUKUBA) | stood a quarter turn toward the left course limit, its front contact 0.6 m past it | a course limit pushes the player, both contacts stay loaded on ground behind the limit for every step, and it neither recovers nor leaves the domain |

Three rows cover run rules. The RACE rows name their class: of a test-only series document,
`tests/scenarios/run-rules.series.json` (never delivered, standing on CLUBMAN's picture), with the build's
delivered reference times. The player drives the class's first vehicle, TESTAROSSA elsewhere. Rows
that run to their ending add `rules` evidence: outcome, cause, ending time, position, distance past the finish, player
speed, rival travel after the ending, and appearances and departures. After the ending, race time, progress, events and
the position hold.

| Row (course)                                                                     | Passes when                                                                                                                                                                                                             |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RACE lap from the grid ahead of rivals, then the takeover stops (TSUKUBA)        | 911 TURBO 3.3 from the pole ahead of two GOLF GTI 16V rivals at the back of the grid: one lap to GOAL at P1/3; over the 20 seconds after it the takeover stops the player within its runout and the rivals keep driving |
| TIME ATTACK lap without a finish from the first slot (TSUKUBA, the quickest lap) | from the first grid slot, without rivals, traffic or clock; the lap's finish line does not finish the run, which the player ends after one lap: ENDED at P1/1 with that lap as its best                                 |
| RACE with the test series traffic (TSUKUBA, seed 7, 30 s bounded stretch)        | traffic appears ahead and leaves the view, at most sixteen at once (its states join the digest and the `traffic` evidence); the outcome is open                                                                         |

To add a scenario, add a policy/outcome record to the course's list, with a finite simulated work limit.
Compose ordinary inputs in the harness, and require evidence that the intended situation occurred.
Use authored grid slots, lanes and crossing stations rather than world positions
or fixed ticks to locate course features.
When course shapes change, adapt these semantic targets and bounds instead of recording a new trace hash.
Expected results are compared between fresh runs, not committed as golden hashes. A defect regression
should fail when the original failure is temporarily reintroduced; never retain that mutation.
Visual correctness remains a manual check.

### Field runs

`npm run field-runs` runs FREE PLAY's RACE + TRAFFIC on every delivered course, after `npm run build`, through the same
path from a request to a race as the scenarios: the player driven by its run driver from GO with 11 rivals of its own
vehicle (as many as the course's grid holds) and FREE PLAY's traffic (`--traffic OFF` runs its RACE), for 300 s or until its race ends, seed 0, three courses at once. `--course`, `--vehicle`,
`--rivals`, `--traffic`, `--seconds` and `--seed` change one of these. It prints one JSON result: each course's run (its
rivals, the seconds run, its status, the recoveries of the player and of the rivals), the fixed step where a race threw
and what threw, and the first vehicle whose state held a number that is not finite and where; it exits 1 when any course
has either. It is not part of `npm test`: the field is larger and the runs longer than the scenarios', about an hour for
every course.

### TypeScript tools

Product and tool checking share `tsconfig.base.json`; `tsconfig.json` checks the browser product without
Node globals, and `tsconfig.tools.json` checks TypeScript tools with Node types and no emitted files.
Both roots use the same lint rules. `npm run check:dependencies` checks the boundaries described in
[Architecture](architecture.md#layer-boundaries); `check` and `npm test` run it once. `npm test` type checks the product
once, in the build's compile, and runs every other check of `check` (`check:static`) before it. Saved JSON under
`content/` has one layout owner, [`formatSavedJson`](../src/content/saved-json.ts), through which every tool writes
it, so Prettier does not check it again; `npm run format` leaves it alone too.

Run a TypeScript tool with `node --import tsx tools/<domain>/<name>.ts`. The pinned loader resolves the
product's `.js` module specifiers to TypeScript source without a tool compilation directory; it does
not replace the strict `tsc` check. Measurement workers and tests consuming typed course helpers use the same loader.
Those tests import product source too, so a process has one module identity for compiled course objects.
Test files remain JavaScript. Authoring tools compile `content/` through the authoring core and never read `dist/`;
only checks of delivered results (startup smoke, driving scenarios, delivered-product tests and public-site
verification) read `dist/delivery` through `tools/node/read-content.ts`. Build clears `dist`, compiles the product, runs the browser-tools build
(`tools/build/build-browser-tools.ts`), then runs the content build (`tools/build/build-content.ts`).

Every tool reads its arguments one way, through [`authoring-io`](../tools/node/authoring-io.ts) (`options`,
`numberOption`, `namedOption`, `number`, `outsideOriginals`): an option the command does not take, one given twice and a value missing
are refused naming the argument; a number, an option's or a request's, is decimal (never `NaN`, `Infinity` or hex),
finite and in the range its use names (whole where it counts); and an output (the course command's edited document,
frames and report, `measure`'s observations and trace, a road data dump or trace) never lies in `content/originals/`,
the originals' place, checked as the file system resolves the path, its symbolic links followed. Each is checked before
the tool writes anything, so a refused argument changes nothing and the diagnostic names why.

The build and the command-line tools end an expected content or input error by printing its diagnostics as JSON alone
and exiting with code 1; only an internal fault prints a stack.

All authoring implementations are TypeScript. Browser entries and worklet adapters are bundled from
source with pinned esbuild; bundling does not replace type checking. The browser build uses pngjs's
pinned browser distribution for the same PNG codec API the sprite command uses in Node.

### Course commands

The course commands compile the content through the authoring core and need no build: the named course document
stands in for the content course of its file name in the place that course lies (or joins the content under
`content/courses/`), and its images are read from `--images` (by default the `images` directory beside its directory),
then from the place each lies in ([Geometry and reference records](content-and-gameplay.md#geometry-and-reference-records)). Vehicles, materials
and series come from the same compiled content.

```sh
npm run course -- compile content/courses/tsukuba.course.json
npm run course -- render content/courses/tsukuba.course.json --s 100 --l 0 --vehicle TESTAROSSA --out /tmp/course.png
npm run course -- report content/courses/tsukuba.course.json --step 25 --out /tmp/course-report
npm run course -- structure content/courses/tsukuba.course.json --section sector-1
npm run course -- move content/courses/tsukuba.course.json --element /sections/0/sprites/0/elements/0 --ds 5 --step 0.5
npm run course -- set content/courses/tsukuba.course.json --values /sections/0/pis/1/radius=420 --out content/courses/tsukuba.course.json
npm run course -- unbind content/courses/tsukuba.course.json --lateral /sections/0/boundaries/1/knots/0/lateral
npm run course -- remove-knots content/courses/tsukuba.course.json --tolerance 0 --apply all --out content/courses/tsukuba.course.json
node --import tsx tools/course/measure.ts request.json --out observations.json
```

`compile` reports the compiled course: its identity, type, entry Section, Sections and ground metrics.
`structure` prints the document's form as JSON
([Course authoring operations](content-and-gameplay.md#course-authoring-operations)), read alone without compiling
the content, so a document that does not compile still shows; `--section` keeps one Section.
`set`, `move`, `add-plan`, `remove-plan` and `normalize` make the
[edits that keep form](content-and-gameplay.md#course-authoring-operations) on the document as saved (`--values` takes
`/pointer=number` pairs, `--element` an element's Pointer, `--section` a Section's; `add-plan` takes `--index`,
`--kind` straight or arc, `--length` and an arc's `--radius` and `--turn`), and the lane edits `add-lane` (`--section`,
`--index`, `--kind` lane or median, `--width`), `remove-lane` and `remove-width` (`--element`), `move-lane`
(`--element`, `--step` −1 or 1), `center-lane` (`--section`, `--lane`) and `taper` (`--element`, `--start`, `--end`,
`--width`) print the changed values, and with `--out` write the edited document in the saved layout.
`explode` (`--repeat`), `combine` (`--elements` as comma-separated Pointers, `--tolerance`), `bind`
(`--lateral` as the lateral's Pointer, `--boundary`, or `--lane` and `--side` for a lane's line), and `unbind` (`--lateral`) make
the [operations that change form](content-and-gameplay.md#course-authoring-operations), printing the shift with the
changed values.
`round` (`--step`, `--values` from `length,radius,offset,lateral,width,height,curveLength,every`), `remove-knots`
(`--tolerance`, default 0), `join` (`--tolerance`, default 0.1 m) and `merge` (`--color-tolerance`, default 0) run the [cleaning operations](content-and-gameplay.md#course-authoring-operations) over the course or
a scope (`--section` id, `--elements` Pointers, `--kinds`): they print the candidates, and `--apply all` or
`--apply id,...` applies the chosen ones as one edit, printing the shift and each changed Section's centreline shift
and length change.
`same` prints the colours, reference groups and absolute values written alike, with their counts.
`findings` prints the course's [findings](content-and-gameplay.md#course-authoring-operations) and their counts by
kind (`--step`, default 0.001 m; `--tolerance`, default 0.1 m; `--color-tolerance`, default 1); findings never make
it fail.
[Content and gameplay](content-and-gameplay.md#observation-formats) owns saved tool formats.
`report` and `render` write what two core functions in
[`course-views.ts`](../tools/authoring/course-views.ts) return from the compiled course: `courseReport` (a Section's
plan position, curvature, height and Boundary positions at regular and knot stations, its sprites, environments and
plan segments) and `createCourseFrameRenderer` (the game's logical frame in RGB555 through the shared product scene,
a vehicle at rest at `s` and `l`). The commands add the JSON, text and SVG files and the PNG; reports and preview
images are disposable outputs.

### Measured products

The measurement tool writes the [measured products](content-and-gameplay.md#measured-products) under `content/` from
the content compiled by the authoring core; it never reads `dist/`:

```sh
npm run measure -- generate
npm run measure -- regenerate
npm run measure -- compare
npm run measure -- trace --course tsukuba --vehicle TESTAROSSA --out /tmp/reference.json
```

`generate` solves again each course's stale or absent racing lines first (a line is also stale when a vehicle that times
it changed), then measures again only the reference
times and the engine loudness whose identities are stale or that are absent (reference times hold the identity of the
lines their runs drove, so lines solved again to another shape make their course's reference times stale), writes them, removes saved products no course owns, and prints why each stale product was stale (`stale`: its file and
stale field, and the reason) and what it measured with each changed
time (`before`, `after` and `difference` by gate and lap). `regenerate` measures and writes everything. `compare`
measures everything, writes nothing, and fails listing the files that would change; CI does not run it. `trace` writes
one reference run of a course a class runs (route index and laps optional; laps default to the first class running
it) to a disposable file. Vehicles are measured in parallel on up to four workers, each vehicle's reference runs and
engine loudness on one. The measurement itself
(which products are stale, the jobs, the saved files) is one implementation in
[`tools/authoring/measure.ts`](../tools/authoring/measure.ts), free of Node and the browser; the tool and the
workbench differ only in how they start workers and write files.

### Browser tools

Run `npm run build`, then serve the repository root with `python3 -m http.server 8000`.
Open the generated pages, not the source HTML templates:

| Tool          | Local URL                                  |
| ------------- | ------------------------------------------ |
| Workbench     | `http://localhost:8000/workbench.html`     |
| Sprite editor | `http://localhost:8000/sprite-editor.html` |
| Course        | `http://localhost:8000/course-viewer.html` |

On Pages these same `tools/...` paths live beneath `build/<commit>/`, where `<commit>` is the
published `version.txt` value. Each tool, its shared chunks, worklets, stylesheet and sample assets
resolve within that one build. The ordinary build command is the only generation step.

Every page at the site's root, the game's `index.html` and the three tools' addresses, finds its build one way
([`build-entry.js`](../build-entry.js), `buildUrl`): without `version.txt` (a 404) it is local development and opens
`dist/`; with a commit in it, the published build `build/<commit>/`, or for the game the build a `workbench=<commit>`
names. A published page never opens `dist/`: when `version.txt` gives no answer, its text breaks off, another failure or
no commit, or the
build is not served (Pages serves its latest build alone, so a workbench's older commit is gone once a newer one is
published), the page says why, with a retry and, for a named build, a link to the published one.

### Workbench

The workbench has one address: `workbench.html` at the site root (on Pages beside `index.html`, locally the repository
root). Like the game, it opens the workbench of the build the site serves ([Browser tools](#browser-tools)),
`build/<commit>/tools/workbench/workbench.html`, or locally `dist/tools/workbench/workbench.html`.
The game's DEV panel links to it. The page is the editing frame (`tools/browser-shared/editor-frame.ts`: the header,
the archives, undo and redo, the compile and the diagnostics) started with the workbench's modules; the frame finds its
compile worker, and the Measure module its workers, from the build's root. The page works on the build it belongs to: its store is that build's published
authored files ([Build outputs](#build-outputs)) under the build's working state, and the authoring core compiles it in a
worker, so the page never waits on a compile, and each compile reuses the unchanged stages of the one before
([Architecture](architecture.md#layer-boundaries)); an older compile's result never replaces a newer one's. The
worker also answers the page's course queries, a Section's report or a frame at a position (the course commands' core
functions), from the latest compile that succeeded; each answer carries that compile's step. A course document's
cleaning candidates are answered from the document sent, compiled or not. A compile's answer carries its delivered series
documents and a row for each delivered file, never the delivery itself, which stays in the worker until a run asks for
it (`delivery`): the page's thread never takes in the whole delivery on a compile. The header
always shows the build's commit, the number of changes and the compile's state; a failed compile lists its
diagnostics (document, JSON Pointer, code and message) and keeps the last products that compiled, marked stale. A read
of the build that fails (a 503, say) is not kept: a compile that failed internally, and a build that did not open,
offer **Try again**, which reads again without reloading the page. The worker starts with the first request, and every
request ends: when the worker fails (it cannot load, it stops, or a message cannot be read), the compile fails
internally with the reason, the queries and deliveries waiting are answered as failed, and the worker is let go; the
next request (Try again, a query) starts a new one, which compiles the latest state. The
products of the last compile are listed with their digests, which the worker works out (a reused stage's files are not
hashed again); both lists are in one panel under the module tabs, seen
from every module, which a newly failed compile opens. Modules are screens of the same page, each using the full width
below that panel; each receives only the store, the compile and the one edit. An edit in progress, a field being typed
or a drag, is the screen's alone until it is confirmed (Enter, leaving the field or releasing the pointer), which
replaces the document once: one step. A drag is of the first pointer pressed alone, others ignored until it ends
(`pointerPress`); Escape, a cancelled pointer or a lost capture drops it. A change of the compile's state or of the changes never
replaces an edit in progress: a screen leaves a field being typed as it is (the Documents module, which redraws its
tree, waits while a value field is focused or holds text other than its value, or a JSON editor is open).

The changes are the build's **working state**, which every editing page open on that build in the same browser shares
(`tools/browser-shared/working-state.ts`): each changed file's bytes (or its deletion), the digest it has in the build,
its content (its bytes' SHA-256, or deleted) and the revision it was last written at; and the build's record of its
revision and of each file's content when the state was last saved or opened (**saved**). Both are records of
`superoutride.working-state` version 1, one per file and one per build, kept in IndexedDB and written on every edit,
so the state outlives closing the page. The build's revision is the one number every write is checked against: a write
is taken only while the state is still at the revision the page made it from, so a write by another page meanwhile, of
any file (one the edit only read included), refuses it, naming the files written since. The revision never goes back:
a state discarded or removed keeps its record, empty, at its next revision. A write is one IndexedDB transaction, so
pages writing at once take turns; it writes only the files it changes, and a failure (no space left, say) keeps nothing
of it, tells K and leaves the page as it was. Where the records live in the page alone, its writes take the same turns
and keep the same all or nothing. A BroadcastChannel tells the build's other pages which paths each write changed, and they read those files
alone. An edit carries, for each file it touches, the revision its content was made from: the revision at which the
screen read the document it edits (the open JSON, the document a drag began from at the press, or the reading a field's
shown value was drawn from, which typing does not move on; a field left unchanged is drawn again), or, for a file whose
content it did not read (a chosen file, a new one, the images a source writes), the revision it found. Redrawing does
not advance it, except past the page's own writes: each page keeps the run of its own writes of a file with no other
page's between (`follows`), and a reading a screen still holds (a field being edited, the tree under it) moves on to the
page's own later revision, since what it shows is the page's own. The editors' fields, arrow keys and drags (the
Documents tree, Music, the sprite source and product picture controls, Write course image, the course editor's written
numbers) edit through `change`: in
its turn among the page's edits, the edit is made from the files as they stand then, so a value typed after Tab, a second
arrow key or a key held down builds on the page's own edit before it without waiting for the screen to be drawn again;
a file another page has written since the reading refuses it. Any other edit is taken only when every file is still at
the revision it carries; otherwise nothing is written and the page says "<file> changed in another page; edit again"
(or "changed in this page since this screen read it" when the page's own last write is the newer one). Either way the
working state then takes it only at the page's revision, as above; refused there, the page reads the state again. The header marks the state "(unsaved)" when its content differs from what
was saved. Where IndexedDB cannot open, the state lives in the page alone and the header says so, naming why: no
IndexedDB, or a page of a newer build that raised the database's version, which an older page cannot open. A stored
record of another format leaves the page editing nothing until K removes it from the header, which names the records;
Remove removes the records the page found unreadable, those still unreadable alone, the state's revision going on from
where it was. A record found unreadable then (written meanwhile) keeps the page editing nothing, and the page says so.
A page that hears another page's write reads the state again; a record that write leaves unreadable is shown in the
header, with Remove, as on opening.

The database's version is raised only by keeping the records of the version before: they are converted when the newer
page opens (version 1's, a build's files inside its one record, become that build's state, unsaved, unless the build
has one already), so another build's converted state is offered as any other build's is. While an open page of the
older version holds the database, the newer page says so and waits; the older page, told of the raise, closes its
connection, says so and edits nothing until it is reloaded.

A page without the Documents module (the sprite and course editors) shows a document it opens (a diagnostic, "Open in
Documents") in the workbench's: it asks an open workbench of the same build over a BroadcastChannel, and when none
answers within 0.4 s it opens the build's workbench in a new tab at that document
(`?document=<path>&pointer=<pointer>`). The asking page's header says where the document opened: in the open workbench
tab or in a new one.

A hidden page compiles nothing and draws nothing (so its modules ask the worker nothing); when it is shown it draws and
compiles again unless its last result is of the current state.

Every edit is one step of the page's own history: a document replaced (saved with `formatSavedJson`), a file's bytes
set or a file deleted. Every path, in an edit or an archive, is a path under `content/` by one rule (`CONTENT_PATH`: relative
segments of letters, digits, `_`, `-` and `.`, none starting with a dot), the rule the authored index admits; an edit
at any other path is refused, and so is an edit, an archive or another build's changes that would change a file in
the originals' place (`originals/`), which no page writes. A file equal to the build's own is no change. Undo and redo (the header's buttons, Ctrl+Z,
Ctrl+Shift+Z or Ctrl+Y outside text fields) move through the page's own edits, each kept with its files before and
after: at most 200 steps and 128 MiB of distinct file versions, the oldest steps going first. A page keeps the revision
it last left each file at: an undo or redo of a file another page has written since is refused ("<file> changed in
another page since; this undo was not made"), and once the page edits a file another page wrote, its older steps on
that file are closed, since undoing them would reach across that change. A module may set several files as one edit
(`setFiles`), one step undone together, and learns whether it was written. The Changes module lists every changed, added and
deleted path with its difference from the build, each with a revert; it also sets a file's bytes from a file on disk
and deletes a file by path. Edits, undo, redo, reverts, opening an archive and saving run in one order in a page, each after
those asked for before it, so an archive holds every edit made before it was saved.

**Save changes**, **Open archive** and **Discard** act on the whole working state from any page. Save changes writes
one stored (uncompressed) zip: each changed or added file at its `content/` path, and `workbench-changes.json`
(`superoutride.workbench-changes` version 1: the build's `commit` and, for each changed path, the digest it had in that
build, `null` for an added file, and whether it is deleted), and marks saved the content the archive holds (what was
written after it was made stays unsaved) once the archive is written: through the browser's save picker where it has
one, so a cancelled save marks nothing, else as a download K confirms was kept. The entries' CRC-32s are worked out a megabyte in each task
(`writeChangeArchiveInTasks`), so the page is never held long however many or large the changed files are. Open archive admits an archive
whose every entry is the list or a changed file it names at its `content/` path, each path once (an archive naming an
entry twice is refused, whatever their order), and replaces the working state with its
changes, asking first when the state has unsaved changes, and marks it saved. A file already equal to this build's is
dropped first; then, when the archive was made on another build and a file it changes was changed by this build too, the
page names the file and asks which version to keep; it never merges. Discard empties the working state after asking.
Opening an archive, bringing changes and discarding each replace the whole state in one write, made from the revision
the page held when K was asked: a write by any page since refuses it, and the page says so and shows the state as it is.
Taken, it clears every page's history. The working state is the browser's alone: only archives
enter the repository.

The page of the build the site publishes now (`version.txt`; a local build has none, and a published page whose
`version.txt` cannot be read is not taken for it) that finds another build's working
state with changes in the browser offers **Bring them here**, **Save as archive** or **Discard**, and never drops it
silently; a page of an older build offers nothing. Bring them here replaces this build's state with those changes as
opening an archive does, but unsaved (no archive holds them), and then removes the other build's state. Save as archive
downloads it and keeps it. The other build's state is read again when K answers, and removed (by Bring them here or
Discard) only when its records are still those K was asked about, telling its pages; otherwise it is kept and K is
told. Dismissing the prompt keeps it for the next opening. An unreadable working state of another build is removed
after asking, on the same condition. A removed state keeps its record, empty, at its next revision, so a write or a
removal made from what was read before is refused.

The Documents module is the one view of every kind of document. It lists the store's files by directory, marking
changed files and files with diagnostics, and shows a document's JSON tree (an original's read-only, marked so):
numbers, strings, booleans and null are edited in place, confirmed with Enter or by leaving the field (text that is not a value stays in the field and is not
saved), and an RGB555 color field shows its color. Adding, removing and reordering entries edit a container's JSON
text, shown in the saved layout. Each confirmed edit replaces the document, one step, and compiles. Diagnostics show at
their JSON Pointer, or at the nearest existing parent with the pointer named; choosing a diagnostic in the list opens
its document there. Containers open on demand, a long one 200 entries at a time, so large image documents open
without expanding.

When only measured products are stale, the header says so and the workbench also compiles the content without them,
so editing and previews go on. The Measure module lists the stale course entries, racing lines and engine loudness and measures them with
the measurement tool's implementation, on up to four workers off the page's thread, showing which vehicle and phase it
is on; it can be cancelled, and a worker that fails ends it, saying why. What it lists as stale is the plan of one
compile: the one a measurement runs, while it runs, else the current compile's, asked once for each compile that only
measurements fail, so a plan of an older compile arriving late is never shown. The results are preview measurements for this build only: they are not changes, not a
history step and not in the archive, and they are used only while their vehicle, course and procedure identities match
the current documents, then discarded. The header and the Measure module always show whether the build uses the saved
measurements, preview measurements (not saved) or stale ones.

The Run module runs a chosen course with the one run panel of the editing pages (`createRunPanel`, the course editor's
Run too). It opens the game in a new tab on the current compile: one of the runs the compile planned on the course
(`planRun`), a class in a session (`RACE <series>/<class>`), in a vehicle the class offers, chosen where it offers
several, `dev=1` and
`workbench=<commit>` ([Browser](browser.md#selection-and-url-parameters)): the game imports this build and reads the
compile's products in the build's delivery layout. When the tab opens, the compile worker holds that compile's
delivery for it (a compile finished meanwhile holds nothing, and the game says to run again); the game asks for each
file it needs, and the worker answers with a copy of that file alone. Games of one compile share its delivery, later
edits do not reach an open game, and the hold ends within a second of its tab closing.
With saved or preview measurements every run is offered, RACE with its time limit. While measurements are stale each
class is offered once, as a trial (`trialPlan`, `trial=1`): the player alone on the centre lane, without a time limit. A
failed compile cannot run.

The Music module plays a track's recording with the product's recording playback (`createRecordingPlayback`) and the
authored sound settings' timing: from the start, or from 3 s before `loop.end` to hear the seam. Stop, another play
or another track ends the listening intent: a play still preparing (reading the sound settings, resuming the audio)
then starts nothing. `loop.start` and
`loop.end` are set by number or on the waveform, where a press moves the nearer point and its release saves it;
`title` and `selectionOrder` are fields too. Each confirmed change replaces the music document: one step. A chosen
file sets a recording's bytes at `<group>/<name>.m4a` in the music, effects or impacts group, adding or replacing it;
the next compile admits its name and format as the build does. The browser decodes recordings (`decodeAudioData`); a
recording it cannot decode is not played and the module says so.

The sprite command runs the [sprite operations](image-assets.md#sprite-operations) on `content/`, printing one JSON
result (or the diagnostics, exiting 1):

```sh
npm run sprite -- import tree
npm run sprite -- import --all --check
```

`import` makes the master of `content/sprite-sources/<name>.png` and its recipe, or of every source with `--all`, and
writes it as `content/images/<name>.json` (replacing one of that name), and its reflection as `<name>-mirrored` when the
recipe has `mirror`, and removes a `-mirrored` the recipe no longer makes. Those are one change set
(`spriteImportChanges`): the images that differ from the saved ones (`changed`), those not saved (`missing`) and the
reflections to remove (`removed`), which the result lists and an import writes all or nothing. With `--check` it writes
nothing and fails naming every change of that set: `npm run check:sprites`, which `check` and `npm test` run, holds
[every course image with a source to its import](image-assets.md#sprite-operations).

### Applying changes

Any editing page's archive enters the repository through one command; authors without a checkout hand the archive to
the implementer or the auditor:

```sh
npm run apply-changes -- changes.zip
```

Everything is checked before anything is written, on the checkout seen through the archive; any failure writes
nothing, so the same archive can be applied again once it is mended. It stops when a changed file's digest in the
checkout is not the one the archive names (an added file must not exist), when the archive changes a file in the
originals' place, when a sprite source the archive adds or changes would write a picture of a name the originals'
place holds, when such a source does not import, or when the content would not compile. Every such source is imported
again with Node, and its course images are the import's, never the archive's (the browser and Node may differ in a
computation's last digit), the sprite command's change set over the checkout seen through the archive: `<name>`,
`<name>-mirrored` when its recipe mirrors it, and a `<name>-mirrored` the import no longer makes is deleted. Then it
writes and deletes the files under `content/` as one change set, all or none (`applyContentChanges`, below) and prints, on one line, what it wrote,
deleted and imported and each picture whose bytes differ from the archive's (which the PR names); on a second line,
the courses whose measured products are now stale and whether engine loudness is, found from the saved products'
identities without solving a racing line or running anything (`staleMeasurements`). Then run
`npm run measure -- generate` and `npm test`.

Every command that writes several files under `content/` (applying changes, the sprite import, the measured products,
the originals raised again) writes them as one **change set** (`applyContentChanges`), all of it or none. The file
system changes one file at a time, so the set keeps a record of itself, `content/.content-changes.json`, from before
its first file is written until it is done. It checks every path first (each named once, none inside another, each a
file or nothing under directories or nothing; otherwise nothing is written), writes each new file beside its place,
then sets each replaced or removed file aside as it takes its place, and marks the record applied before the files set
aside go. A failure at any step puts back what was set aside and removes what was new. A process that ends part way
leaves the record: the next change set first undoes it (finishes it, once marked applied), so a command run again
starts from the files as they were. Directories made for new files may stay.

### Product pictures, step by step

K makes product pictures and mends product courses in the editing pages. Each time, K:

1. Opens the game with `dev=1` and SPRITE EDITOR from the DEV panel. Above the lists, K chooses the product course (none
   is in the repository now: K, 2026-11-06).
2. Chooses a picture and sets its scale, base point, collision width and dither. An original picture becomes a
   product picture at its first change, and the course's placements are renamed to it.
3. For a thing the original places as pieces (a gate's banner), chooses its entry in **Baking**, presses **Align
   pieces** (a piece no seam matches, such as a pole under a banner, stays where it is), moves any piece on with the
   arrow keys and presses **Bake**.
4. In **Generation input**, adds a note and presses **Export picture** (or **Export all**).
5. Gives K's own generative AI `<name>-input.png` and `<name>-prompt.txt` to redraw it.
6. Drops the PNG it makes on the page or on the picture in the list; registration and the colors are automatic.
   K looks at how the outlines meet, and as needed uses **Register again**, the base point, width and dither,
   and **Make alternate palettes**.
7. Checks the picture on the road at four scales and the palettes and dithers side by side.
8. Mends the course itself in the course editor and tries it with its Run.
9. At a good point presses **Save changes** and gives the archive to the implementer or the auditor. How much goes in
   one archive is free.
10. When Pages serves the new build, opens the editors again. If the earlier build's working state is still there, K
    chooses **Bring them here** when it holds changes made after the archive, else **Discard**.

Any implementer applies K's archive so:

1. `npm run apply-changes -- <archive.zip>`. When it stops, tell K why.
2. `npm run measure -- generate` for the courses it names.
3. Open a data PR naming the pictures and courses that changed, each picture whose bytes differ from the archive's,
   and the repository's growth.
4. Once it is in, tell K which Pages build holds it and to open the editors again.

When road data's rules change an original (K, 2026-11-01), K decides each time whether its product takes the change;
until then the product stays as it is. A product taking it keeps its mending and gets only what changed in the original:

- A product course not yet mended, which differs from its original only in its product pictures' names and their
  collision widths, is made again from the new original with those replacements: the placements of each product
  picture renamed to it (its `-mirrored` too) and given the collision width the product course holds for it. The new
  product course then differs from the new original only in those, and from the old product course, those aside, as
  the new original does from the old one. A mended product course takes the change as K and the auditor decide then
  (the difference of the original's before and after applied to it, for one).
- A product picture whose original changed (`STALE`) and that is not redrawn is made again from the new original's
  body, its scale and base point (in the original's texels) kept and its `bodySha256` new; a redrawn one is K's to
  look at and decide.
- The PR names the original's changes it takes (the road data PRs) and what changed in the product, and the product
  course is measured again.

### Sprite editor

The sprite editor has one address, `sprite-editor.html` beside `workbench.html`, which opens the sprite editor of the
same build as the workbench's address does (`build/<commit>/tools/sprite-editor/sprite-editor.html`, locally
`dist/tools/sprite-editor/sprite-editor.html`); the game's DEV panel links to it. The page is the editing frame started
with the Sprites module alone, so it shows no tabs, and it shares the build's working state with the workbench.

Beside the import, the module lists a chosen product course's pictures, read from the working state. The course is one
of the `-product` courses outside the originals' place, and the browser remembers the choice. The first list holds each
picture the course's placements name (as their picture or a movable body's `knocked` one), a picture and its
`-mirrored` reflection as one entry. Each entry shows a thumbnail of the saved image (its shadow dimmed), the
name, the number of placements naming it and its kind, which is the data's. The thumbnails, the outline mark and the
originals' body digests (which `STALE` compares) are worked out in a worker of their own (`sprite-look-worker.js`) and
kept by the paths and revisions of the files they are made from, so a change works out again only the pictures it
touches. No picture is read on the page: one opened (by Original's ratio, Baking's pieces) is read in the comparison's
worker once for each revision, its master handed over as bytes with its body's digest (`pictureMaster`). What the list reads of each file (a recipe, a PNG's digest, the course) is kept for that file's
latest revision alone. The page's list of paths is made once for each state of the changed files, and the place of each
course and image among it once for each list (`content-places`). The body digests and the outline with the thumbnail are worked out apart, so one failing leaves the
other; a product picture without its image still has its bodies checked. A picture whose look could not be worked out
in part is named with why above the list and marked `STALE?` or `OUTLINE?` (unchecked), not left unmarked; a failed look
(or one its worker failed on) is asked again once without waiting for its files to change. The chosen course is read and checked once for each revision of it, off the page's thread (`readCourseForEditor`, in
the comparison's worker, its bytes parsed once), and Baking finds its entries in that same reading. The sprite editor's course edits (the renames of a first edit and
of Revert picture, collision widths, baking and its undoing) and the original course's widths for the original's ratio
are made in that worker too (`editCourse`, `courseWidthsOf`); the page writes the bytes they give. A reading again makes again only the rows
whose kind, marks, counts or thumbnail changed, and shows the chosen picture again in a task of its own. The lists, the import screen and
Baking read again only when what they show has changed: a compile beginning or ending, or a change of another file,
reads nothing again:

- `ORIGINAL`: its image lies in the originals' place.
- `PRODUCT`: a sprite source with `basedOn` writes it.
- `GENERAL`: anything else.

Its marks:

- `REDRAWN`: a product picture whose PNG's SHA-256 differs from its piece's `bodySha256`.
- `STALE`: `bodySha256` differs from the body PNG (`spriteBodyPng`) of the current original.
- `LOW-RES`: a redrawn picture whose saved PNG holds fewer than two pixels across each master texel
  (`sourceLowResolution`). An unredrawn product's PNG is its original's body, so it is never `LOW-RES`.
- `CHANGED`: one of its images or its source differs from the build in the working state.
- `OUTLINE`: a product picture whose saved image's outline has an IoU below 0.9 (`REGISTRATION_IOU_LIMIT`) with its
  original body placed by the recipe (`placedOriginalBody`, `outlineIoU`), pictures 5 and 3 below. Every picture's
  body, an original's as a product's, is its whole master, and its shadow a frame of its own (`spriteLayers`), placed
  under the body by one rounding (`shadowOffset`). The thumbnails and pictures 2 and 5 show it so.

Above the list, the page counts the placements that still name an original picture. A second list holds every other
sprite source. Choosing an entry opens its source in the import screen. An original picture has no source, so it opens
none and is said to be the course's picture until it has a product picture.

An original or product picture also shows its pictures at one scale, master texels, with their base points aligned:

1. The ROM extract: the ROM's own pixels of the original picture's size set (its name, `enduror-<address>`, reflected
   for `-mirrored`), pen 10 included and pens 0 and 15 clear, in the original's default palette, stretched evenly over
   the original's grid: across the original picture's width, and down the shadow frame's height where the original
   has one (the whole grid, its top and left the picture's), else the picture's height, without the extract's rows
   below that hold pens 0 and 15 alone. Its top and left are the original master's, so rows below the master (the
   shadow's rows the original leaves out) lie below picture 2, and a ROM pixel lies within a texel of the one the
   original's chosen lines give it. A baked picture's composes its pieces' extracts, each over its original's grid in
   the same way, through their transforms (`piecePosition`), each in the palette it was baked in.
2. The original course image, its whole master over its shadow frame, as the game draws them.
3. The original body placed by the open recipe (`placedOriginalBody`).
4. The saved PNG's crop, mask applied.
5. The product master as the open source imports it, over its shadow.

Picture 1 is shown once K drops the original's ROM zips on the page or chooses them (**ROM zips…**): ENDURO RACER's
MAME `enduror` and `endurobl`, together or one at a time. A worker of its own (`sprite-rom-worker.js`) reads them with
road data's ROM reading (`readZip`, `RomSet`, `assembleEnduroRacerPrograms`, `assembleEnduroRacerSprites`,
`sizeSetPixels`, `readSpritePalette`), so the page never waits on them; until the set is whole, picture 1's place and
the line beside **ROM zips…** say what it lacks in the ROM set's own words. The zips and the extracts stay in that
worker and the page: never in the working state, the browser's storage or an archive, and gone when the page closes.
An original picture shows 1 and 2 alone. Each picture is drawn at a whole-number zoom (automatic, or 1 to 8) over a
checkerboard or a road gray, with the ground row and the base point, the collision lines (each collision width of the
course's placements, about the base point) and picture 3's outline. Two chosen pictures (3 and 5 at first) are also
shown overlaid, the second at half opacity, or one at a time, the other shown by a click or Space.

Beside them, an original or product picture has its controls:

- **Height above the ground** (m, with texels). It scales the recipe's `widthMeters`.
- **The base point across and its ground row**, in master texels. They are set by number, by a click on a picture's
  pane (the texel clicked) or by the arrow keys outside a field (one texel).
- **Dither**.
- **Collision width** (m) of the chosen course's placements of the picture that have a body (`setCoursePictureWidths`;
  a placement without one gets none). It is set by number, by dragging either collision line on a pane (both move
  about the base point), by the arrow keys when they are set to move the lines (each line a texel out or in), or by
  **Original's ratio**. That button takes the most common width of the original picture's placements in the original
  course (the product course's id less `-product`), over the original's width, times the recipe's `widthMeters`.
  Placements whose widths differ are said so, and a width entered sets them all.
- **Palette shown**, for pictures 2 and 5 where they have it and for the road below.
- **Revert picture**: a product picture's PNG, recipe and images return to the build's, as one edit. One this working
  state made is removed, and the course's placements name its original again (its `-mirrored` too); a course with no
  placement naming it is left as it is. Collision widths are left as they are, and the page says so. A redrawing in the
  working state goes only after a confirmation. When the course's edit fails (its worker fails or stops), nothing is
  written and the page says "Not reverted"; "Reverted" is said once the edit is written.

Each change of the picture is one edit: the recipe, made from the reading the control was drawn from, and the course
images its import writes. Its name in the history (the undo button's title) is the change and the picture,
"<change> (product-…)"; the first edit of an original says what it did to the product picture, "Make product-…:
<change>" when it made it, or "Use product-…: <change>" when it was there already and the course was renamed to it. A width is one edit of the course, carrying the revision the list read the course's widths
at. Choosing a picture shows it at once: a reading of the picture before still under way is dropped, never waited for.
Until the newly chosen picture is read, its controls, the import screen, the PNG import (Register again included), the
generation input and the palettes take nothing: no field, drag, import or Write course image reaches the picture shown
before. The first change of an original picture first makes its product picture in that same edit:

- `product-<name>` from `originalProductSource` (made in the import script's second worker from the original's saved
  image, once for its latest revision), `mirror` when the course also shows the reflection.
- Its PNG, recipe and images.
- The chosen course with every placement's picture and `knocked` picture renamed to it (`renameCoursePictures`).

An edit is the first while the course still names the original, as its turn finds the course. The edits that follow it
before the screen is drawn again (a value typed after Tab, a second arrow key) are ordinary edits of the product picture
this page made: they build on its recipe and PNG as written, writing the made PNG no more and renaming nothing.
When `product-<name>` is there already (the course still naming the original), it is not made again: the first change,
or an imported PNG, is made to it, the course's placements are renamed to it, and the page says so. An imported PNG is
registered against that product picture's own master, so the size K gave it stays. When the course
also shows the original's reflection and that product picture has no `mirror`, the same edit gives it `mirror` and
writes its reflection, so no placement names a picture that is not there.

The list then opens the new product picture. The compile refuses a picture made narrower than a placement's collision
width. Choosing another picture puts the controls away until its reading is drawn, so nothing typed meanwhile edits the
picture before.

**Generation input** goes out as a zip of one picture or of every original and product picture the course uses
(**Export all**, three files a picture), made with its CRCs in a third worker of the
import script, the export's own, from the files' bytes (`generationZip`), so neither the page nor the PNG worker's
other requests (imports, Register again, palettes, Bake, a first edit) wait while it is made. When it cannot be made,
the page says "Not exported: …" with the reason. Each picture's files are named from its original (its piece's `image`, or the original's own name):

- `<name>-input.png`: picture 3 (a product's original body placed by its recipe at its saved image's extent,
  `placedProduct`, or an original's body, `placedOriginal`) in the original's default colors, enlarged by nearest neighbour by the whole factor
  that brings its longer side nearest 1024 px, transparent elsewhere (`generationInput`).
- `<name>-guide.png`: the input with the ground row, the base point and the collision lines drawn over it.
- `<name>-prompt.txt`: the prompt template (`GENERATION_PROMPT` unless K edits it) and K's note for the picture.

The browser keeps the edited template and each note.

**Baking** (a section above the comparison) lists the chosen course's bake entries (`findBakeEntries`). In each element
list (a Section's sprites or a repeat's elements), two or more placements holding nothing but what one baked
placement keeps (no body, no `tread`, which a tire reads, nothing else, and a palette whose name has no `+`, the
separator of a baked placement's combination) at the same `at` and laterals from the same line (the centreline, a Boundary or a lane's side) make a group. Groups with
the same pictures in the same order at the same offsets from the first piece (within 0.1 mm), their palettes free, are
one entry with its count of sites. While none is chosen ("— choose pieces to bake —", as when the section opens and
after a bake), nothing is read and Bake is disabled. Until a chosen entry's pictures are read, Bake is disabled and
nothing of the entry before is drawn or baked; a choice overtaken by a later one is dropped.

A chosen entry is drawn composed as its pieces look now (`composePieces`, at the first site's palettes). Each piece can
be kept or left out, and the chosen piece or the base point is moved a texel by the arrow keys on the picture.
**Align pieces** sets the kept pieces' moves to where their seams match best (`alignBakePieces`, in the import
worker), and says each piece's move and each seam's mean difference before and after, which piece had no matching
seam and was left in place, and which piece's best position lay on the edge of the widest search; K may move them on
from there.
**Reset moves** puts every piece's move back to 0. The base point keeps its own move through both. The name
defaults to `product-<the leftmost kept piece's original>-baked`, and K may change it (it starts `product-` and is not
taken). Bake is disabled, its reason beside it, while fewer than two pieces are kept (one piece alone is a picture
already) or the base point is moved off the picture. These choices stay while the entry stays chosen: a reading again of the course (another page's edit, a save, a
compile) finds the same arrangement again and keeps them; they start afresh when K chooses another entry or the entry
is gone. A piece may be an original, a product picture or a product picture's reflection (`-mirrored`), which stands for
its original's reflection. **Bake** takes the entry, its pictures, the pieces kept and moved, the composition and the
name at once, refuses before it writes when K chooses another entry ("Another entry was chosen") or the entry is read
again because the course or a piece's picture changed (saying which), finds the entry again in the course as it stands
and writes in one edit, saying "Baked" once it is written:

- the composition's PNG at master texels;
- its recipe:
  - its width and base point;
  - palettes chosen once and made for every site's combination (`alternatePiecePalettes`);
  - `basedOn` each kept piece with its original, that original's body digest, the transform from the PNG to that body,
    and its placement before baking;
- its images;
- the course: at every site the kept pieces give way to one placement of the baked picture (`bakeCoursePieces`), its
  palette the site's combination and its lateral and ground offset where the composition's texels fall on the pieces'.
  Each element list is rebuilt once from its elements as read, so no site's edit touches another placement.

A site whose kept pieces have another element between them in their list is refused before anything is made
(`bakeRefusal`), since Revert could not put them back in their order. A baked picture is listed `PRODUCT` with its own
marks:

- `REDRAWN`: its PNG's SHA-256 differs from the recipe's `bakedSha256`, the PNG baking wrote.
- `STALE`: any piece's original has changed.
- `LOW-RES` and `OUTLINE`: as any product's, against its pieces' bodies placed by its recipe (`placedOriginalPieces`).

Its pictures 2 and 3 are its pieces' originals composed through their transforms, each in the palette it was baked in. Its generation input is named by its own name less `product-`
(`enduror-110a4-baked-input.png` for one made when ENDURO RACER's banner was pieces, before NM-15b), and a PNG so
named goes to it. An imported PNG registers every piece's transform
anew, and its palettes are made again for the combinations it has (`alternatePiecePalettes`). Revert picture returns its
files to the build's. When this working state made it, the pieces stand again at every placement
(`unbakeCoursePieces`, from each piece's kept placement), its combination split back into the pieces' palettes, side by
side in their order where the baked placement stood, as they stood before baking: the same fields, order and place. A
baked placement given more since (a tread, a body), whose putting back would lose it, refuses the whole Revert, and
nothing is written.

**K's PNGs** come back by **Import PNG…**, or by dropping them on the page or on a picture of the list. A PNG dropped on
the page goes to the course's picture whose original its file name starts with (`enduror-10398…` or
`product-enduror-10398…`, the longest such name). Exported `-input` and `-guide` files and other names are said and
left. Each import is one edit through the controls (an original's first edit making its product picture):

- `registeredProductSource` registers the PNG to picture 3 and takes the crop of picture 3's extent (padding with
  transparency where it reaches past the PNG), its width and base point, and its piece's `transform` composed through the
  old recipe. It keeps the PNG at its saved size.
- The import chooses the colors once by the color rule, and `alternateSpritePalettes` makes the original's other
  palettes from them, written named.
- The page says the outline IoU and edge displacements, whether the outline differs (IoU below 0.9) and whether the
  PNG holds fewer than two pixels across each texel.

**Register again** registers the saved PNG once more, keeping the palettes. **Make alternate palettes** makes them again
from the default palette. A height change that enlarges a redrawn picture beyond its saved PNG asks for the PNG again.

Below them, a product picture is shown standing on flat road at four scales: each in a logical frame at the depth
where it is drawn at `40 / 2^k` pixels per metre (k from 0 to 3), drawn in a task of its own once the frames are on the
screen.
The picture is drawn by the product's sprite drawing (`drawScaledSprite`), and its shadow is cast by the
renderer's rules (`layOnGround` on the flat road at that size, each row's `groundShadowSpans`, half brightness). Beside the road are its
master in each named palette and, in the Dithers section once it is opened, its source imported with each dither
(`none`, `ordered`, `diffusion`).

The Sprites module edits course images through the [sprite operations](image-assets.md#sprite-operations), each edit one
step. Its import screen opens a source of `content/sprite-sources/` or adds one (a named PNG and a recipe over the whole
image); the source shows its crop, mask and anchor (across, and down at the ground row `anchor.y` or else on the crop's
bottom edge), and dragging on it with the crop, hide, show or anchor tool edits the recipe, as do its fields. The
master is imported as the build would and previewed with the product's sprite drawing at a chosen depth; it is
written as its named file under `images/`, replacing one of that name, and a recipe with `mirror` writes its reflection
too, both one step, imported in the edit's turn from the recipe and PNG as they stand then, never from an earlier
import. A name whose picture lies in the originals' place (found through `content-places`) is not
written. Imports run in a worker, which also reads the master once as a course image, so
the page never waits on the color rule: the worker hands the master and the image over as bytes, one slot a
byte (`sprite-import-bytes`), which the page makes its patterns of without reading them again. The last eight results
(of one source's bytes and recipe) are reused, a redraw or a change of depth only draws them. The import worker and the look worker share one rule (`createWorkerRequests`): a worker starts with its first
request, not with the page; one that fails is said, refuses what it was asked and starts again with the next request;
what a failure refused is not remembered, so choosing the picture, the bake entry or Original's ratio again asks again
(a picture's controls, a bake entry or Original's ratio that could not be read says why); after three failures with no answer between (a worker that cannot load), it
is not started again, K is told once and every request is refused (a look not given is marked unchecked, as above). The import worker (`tools/sprite-editor/sprite-import-worker.js`) and the look worker beside it are found from the build's
root, as the frame's compile worker is. The import worker also makes the course image files an edit writes
(`importedImageFiles`), so an edit makes no image on the page's thread. A second worker of the
import script decodes every source PNG the page opens and registers K's PNGs: the registration, the reduction to the
saved size, the encoding and the colors chosen once with the alternate palettes (`registerPng`), and Make alternate
palettes (`remadePalettes`), Bake's picture (its PNG, digest, colors with each site's palette, and course images:
`bakePicture`) and an original's first product source (`originalProduct`), and a third makes the generation input's
zip (`generationZip`), so the page only writes or saves what they give. The import screen draws the source by whole 32-bit words, only
the pixels the mask hides dimmed one by one. A second worker of the look script makes the
comparison's pictures 2, 3 and 5 (`comparisonPictures`: the originals read from their files' bytes, a few kept by
revision; the open source's product master, sent as its bytes once and after that named by its import's key
while the worker holds it, the last eight; the placed body, each picture painted once with no object
made per texel); the page draws
picture 1 from the ROM extract and picture 4 from the open source's crop, each by whole rows.

### Course editor

The course editor is the editing half of the course screen ([Course viewer](#course-viewer)), which holds its page
(`build/<commit>/tools/course-editor/course-editor.html`, locally `dist/tools/course-editor/course-editor.html`) in a
frame. The page is the editing frame started with the Course module alone, so it shows no tabs, and it shares the
build's working state with the workbench and the sprite editor. It opens at the screen's place and tells the screen each
place it moves to: the course, the Section open and the cursor's s. Beside the course it runs the open course as the
workbench's Run does (the same part). It lists and reads courses in
either place through the content places
(`courseIdOfPath`, `coursePathIn`). An original course is shown read-only and says so: no drag begins, and its
selection's numbers and operations and the plan's add and remove take no edit; Clean lists its candidates without
"Apply chosen".

The Course module shows a course document as written ([form](content-and-gameplay.md#course-authoring-operations)),
one Section at a time, with the Sections and their Links (entry, merges) beside it. Four views are seen
together and share one cursor (the Section and a station s) and one selection:

- the plan, north up, with the Strips, Boundaries, lanes, limits, centreline, gates, sprites, objects and
  plan joints, zoomed with the wheel and panned by dragging; each lane's centre (the centre lane's solid) with its name
  at the cursor, the lane and median edges and the roads' edges, all derived, and a width written as values at
  Positions as points at them;
- the profile, the road height across s, with the PVIs and the joint and gate stations;
- the cross section at the cursor, with the Boundaries, the Strips covering it in order with their materials,
  the lanes (edges, centres, names and widths), medians, roads and nearby objects;
- the game's frame at the cursor, at a chosen lateral and vehicle.

The plan, profile and cross section are drawn from the document through the course compiler's own functions, so they
follow every edit at once, and draw written points filled and derived points hollow; layers can be hidden, and
"Color by form" colours repeat originals, repeat copies, single elements by reference and absolute ones apart. The
game's frame is the compile worker's answer for the latest compile that succeeded, marked stale when that compile is
older than the document. A click on an element in any view selects it; "Open in Documents" shows its record in the
workbench's Documents module, as any document a page opens is shown; a click away from elements moves the cursor. A
selected repeat shows what it holds and every copy, a reference its line to the Boundary it reads, a Position the
centreline from its joint, and the compile's diagnostics show on the element their Pointer falls in.

The selected element is edited on the plan by the [edits that keep form](content-and-gameplay.md#course-authoring-operations):
dragging a plan element's joint moves it along the Section, the element before it and the element taking up the move;
dragging where a selected arc's tangents meet (drawn with the tangents) along the line to the arc's middle sets its
radius, its turning angle and that meeting point kept, offered for an arc of less than half a circle between straights
alone; dragging anything else moves its Positions and laterals along and across the
Section; a repeat copy drags its original, and every copy with it. On the profile, dragging a PVI moves its Position's
`offset` and its `y`, and dragging an end of its vertical curve sets its `curveLength`. While dragging, only the plan and
profile change: they are read again from the pending document through the product's functions, with what moves ringed
and the changed values listed, and the release replaces the document, one step (Escape drops it). The selection lists
each written number as a field, including each enclosing repeat's `every` and `count`; a redraw keeps the fields while
one of them is focused and draws the others again in place, and each value is set through `change`, so a value typed
after Tab builds on the one before. Changed values snap to a chosen
step (off, 0.01 to 10 m). A plan element's `length` and `radius` are also fields, an arc's turn a choice, and "Split
at cursor" splits the element where the cursor is, the two halves held until one changes. "Add plan element at cursor" inserts a straight, or an arc of the chosen radius and turn, of
the chosen length after the element the cursor is on, and "Remove selected plan element" removes one no Position
measures from. A selected lane or median moves along the order, is removed (a lane only when nothing names it), adds a
lane or median after it (3.5 m and 1 m wide, author values the author then edits), and tapers its width between two stations to a chosen width; its width, or each value of a
width written at Positions, is a field, and such a value moves on the plan and is removed by its own button. A lane that
is not the centre lane is made the centre lane by one button, with a note, before it is pressed, of how far the lanes
then move against the absolute laterals and how many those are. An edit is committed even when the course then fails
to compile; the diagnostics say why.

Under "Change form" the selection offers the [operations that change form](content-and-gameplay.md#course-authoring-operations)
that apply to it: explode the repeat it is or is in, bind an absolute lateral to a chosen Boundary or lane line or unbind a
reference, and combine the elements chosen together (the selection and those
shift-clicked on the plan) within a tolerance. Choosing one previews it on the plan and lists each changed Pointer with
its value before and after and the shift; Apply makes it one step, and Cancel or another selection drops it.

"Clean" runs the [cleaning operations](content-and-gameplay.md#course-authoring-operations) over the whole course,
the open Section or the selection: round values (a step and the kinds of value), remove unneeded knots (a tolerance),
join near things (a tolerance) or merge equal things (a colour tolerance). "Find candidates" lists each candidate
with what it changes and whether the driving changes (its shift), rings their elements on the plan, and selects one
when its row is clicked; applying any of them makes the measured products stale. "Preview chosen" draws the checked
candidates applied with their shift and each Section's centreline shift and length change, and "Apply chosen" makes
them one step. Candidates belong to the document they were found in: when the document changes (an edit, an undo, or
another course opened) they are discarded, while a change of selection keeps them. Below, what is written alike (colours with their uses, references and absolute laterals) is shown, read in a worker of its own (`sameValueGroups`) once for each document while the panel is open.
A search worker of the panel's own (`findings-worker.ts`, apart from the compile's and the findings') finds the
candidates off the page's thread, from the document as it stands, so neither the compile nor the findings wait for
it. Only the latest search shows: a newer search ends the one under way, and a change of the document ends it at once
and says "The document changed; find the candidates again." The worker ends with its answer, holding nothing.

The course's [findings](content-and-gameplay.md#course-authoring-operations), apart from its diagnostics, are counted
by kind in the **Findings** section above the views, while it is open (the browser keeps whether it is). A search
worker of their own (`findings-worker.ts`), apart from the compile, works them out shortly after each change of the
document or of the chosen step and tolerances, from the document as it stands, compiled or not, so a compile never
waits for them. A notification that changes neither (a compile, a selection, a save) asks nothing, so the document
and amounts asked last are worked out once. Only the latest version is worked out: a request overtaken by a newer one
(an edit here or in another page, or new amounts) is stopped by ending the worker, which starts again for the next,
and its answer never shows. While the section is closed nothing
is worked out and its counts are put away; opening it works them out once for the document as it stands. Findings that
cannot be worked out say why beside the counts. A kind lists its findings; choosing one
selects its element and shows, in the Clean panel, the candidate it was found as, alone and checked, with the
operation, scope (the whole course) and amount it was found with; nothing is searched again. A value off the step is
held as round's proposal and measured when shown, in the panel's search worker ("Measuring…"), since reading its
Section twice takes over 0.1 s. The candidate belongs to the document the findings were found in, so
a document changed since shows none. "Find candidates" then searches the chosen scope as before.

"Underlay" lays a PNG or JPEG opened in the browser under the open Section's plan, to trace a course from; the image
is never saved, in the store or an archive. It is scaled by picking two points on it and giving their distance in
metres (the first point stays where it lies), moved by dragging (with "Move by dragging"; Escape or a lost pointer
puts it back where the drag began) or by number, turned by
number and shown at a chosen opacity. "Save alignment" saves the numbers, one step, as the course's
[underlay alignments](content-and-gameplay.md#course-authoring-operations); opening the same image again lays it
where it was saved, and an image whose SHA-256 differs from the saved one is named as different and laid with the
saved numbers. Only the image chosen last is laid, its picture and its numbers together, whichever finishes opening
first; one that does not open leaves the one laid. A save edits the alignments as they were read when the image was
laid, at their revision: a write of them since refuses it.

### Course viewer

The course viewer shows a course in true perspective, from any angle, so its structure (a band repeating sideways, a
picture folding at its anchor, a road coming near itself) can be judged; it edits nothing. With the course editor it
is the course screen: one address, `course-viewer.html` at the site root (the game's DEV panel links to it as COURSE),
which opens the course viewer of the build `version.txt` names,
`build/<commit>/tools/course-viewer/course-viewer.html` (without `version.txt`,
`dist/tools/course-viewer/course-viewer.html`). The address names the screen's place, `?course=<id>&section=<id>&s=<m>`
(the Section and station of the view's focus, or of the editor's cursor), and `edit` while editing.

The view reads the build as published and starts no working state, history or compile. Edit starts the course editor
in a frame over the view, once, at the view's place; "3D view" shows the view again at the editor's place, in the
game's camera there. Once editing has begun, the view shows the editor's latest compile that succeeded (without the
measured products while only those are stale): the editor holds that compile's delivery for the view in the compile
worker and serves it on a port, as it serves a game ([Workbench](#workbench)'s Run), until the view asks again, with the
course's authored document while that compile is of the documents as they stand. The status says which build is
shown. Only the latest view asked for is shown; each later compile renews it, and it keeps its camera while the place
is the one editing began at.

The view offers every course its build's manifest delivers and loads only the chosen one, through the game's delivery
(`loadDeliveredCourse`); how a course's elements are written (a repeat's original and copies) it reads from the
authored document (the one the build publishes for the workbench, or the editor's), and it adds nothing to the
delivery. It lays the course out as the course map does (`courseMapRoute`: from the entry, one lap of a circuit,
each occurrence placed by its transform to the world).

Every position, height and direction comes from the functions physics and the game read: the plan (`toWorld`), the
profile, the occurrences' transforms, the resolved Strips (`readSlab`), the sprites' placement and their repeats'
expansion, a band's period, the camera definition and the compiler's clearance (`sampleClearance`). The viewer adds its
camera and the rules below. It draws with the GPU's perspective (or parallel) projection and a depth buffer, at true
scale in metres, in the game's colors (unlit, unless the light shades them: **Light** below): the ground in the
resolved Strips' colors; pictures by nearest texel at their full size, with palette index 0 cut away. Depth is written on a logarithmic scale of the distance, so
one buffer holds the whole course and the ground at one's feet; what lies on the ground draws with a bias toward the eye
that grows with its depth slope, so it never flickers against the ground. Curves and the profile's curves are drawn as
straight pieces within 1 cm.

A picture in the game is one base point and one flat picture on the screen; its rows below the anchor lie on the
ground only in how they overlap, neither shortened by perspective nor bent by a curve. The viewer places each picture as
one flat board that does not bend:

- **Base point.** Every picture stands at its base point: `toWorld(s, l)` carried by its occurrence's transform, at
  `Y(s) + groundOffset`. A master texel is 1/40 m across and down alike.
- **Which rows stand.** The picture's own data decide which rows stand and which lie, as the game reads them: the rows
  on and above its anchor stand and the rows below it lie, and an image that declares it all lies (`lies`) has no
  standing row. The viewer decides nothing.
- **The lying plane** is the road's plane at the anchor's station: tilted to the profile's grade there, level across.
  It is not bent to the ground. A lying picture's top faces +s, its bottom −s.
- **Standing rows** stand upright from the base point in the cross section at its station (the plane of its right
  normal and the vertical), facing the coming cars (−s). Seen from behind, a board shows its mirror image, darker.
- **Rows below the anchor** fold at the anchor toward −s and lie flat on the lying plane.
- **A picture that all lies** (`lies`) lies whole and flat on the lying plane, its anchor at the base point: its rows
  above the anchor toward +s, those below it toward −s, in the picture's colors.
- **A board reaching below the ground** (a negative `groundOffset`) is not treated apart: it passes through the ground,
  which hides what lies under it, and transparent ground shows it.
- **Shadows.** Whatever casts a shadow in the game casts one: every picture whose image has a shadow frame, fixed
  objects and movable ones alike. The shadow's anchor is the game's (`compileCourseSprite`'s): on the road beneath the base
  point, for a floating picture too, its frame flat on the
  lying plane; the ground within its outline is drawn at half brightness, as the
  game draws it, once however many shadows overlap.
- **Boards continuing sideways** (`extend`) continue within their plane toward each side they name, their outermost
  columns repeating, and stop at the edge of the ground drawn at their station (the outer edge of its opaque colors, or the
  display width where that cuts it). The picture itself is always drawn; each repetition folds as above.
- **Ground.** The resolved Strips are drawn as they are, as cross sections along s; transparent ones are not drawn.
  The ground within the course limits is always drawn, and beyond them out to the display width, which the page sets.
  Where ground from two parts of the course lies at one place and one height, the ground nearer its own course limit
  shows.
- **Color pairs.** Within a change of sky, the ground's color pairs are mixed as the game mixes them
  ([Image assets](image-assets.md#background-transitions)): a Section with pairs is cut every metre along s from the
  change's knot and across at the edges of both its new colors and its old, and each part takes the color the game's
  ground (`createRouteGroundSampler`) gives at its middle, with the share at the middle of its metre. The course map's
  terrain takes the pairs' new colors.
- **One-to-one.** The compiler's clearance (where a Section's plan stops being one-to-one) is shown as a line, and the
  colored ground beyond it can be marked. The viewer finds no overlap of its own.
- **Sky.** The sky lies on a sphere at infinity, by the game's mapping: a direction of yaw ψ shows image x
  `f · (ψ − yawOrigin) + centerX` (`backgroundYawX`), repeating at the image's width, and of elevation e image row
  `imageHorizonY − f · tan e`, edge rows repeating, at the camera definition's focal length `f`. The sky is the game's
  at the point of interest, as the game's is the one at the point its camera follows (`createRouteSkies`): ψ continued
  from the road's heading there within half a turn, each map at its own yaw origin, and within a change the frame's
  lines, as 240, by the game's ranks and share ([Image assets](image-assets.md#background-transitions)).

The **course map** (the Map button) draws the whole course on the land around it, a picture the game does not use.
Each placed Section is a ribbon: its road and ground out to its course limits, at its profile's height Y(s), level
across. The map's grid covers the ribbons' rectangle seen from above and a margin around it (100 m at first) with nodes
a spacing apart (2 m at first); a grid of more than 4,000,000 nodes is coarsened to the finest quarter metre that holds
no more. A node lies on each ribbon that covers it, edges included.

1. **Terrain.** The terrain's heights H at the nodes and its walls J minimise
   `E(H, J) = Σ [(1 − t) |∇²H|² + t |∇H|²] + λ Σ_ribbon n (Y − H) + μ Σ_sides ℓ |J|` under `H ≤ Y` on every ribbon
   node, where `∇²H` is the Hessian (a thin plate, free at the grid's edges), Y the lowest covering ribbon's height and
   n how many ribbons cover the node, each sum taken over the grid's area with differences between neighbouring nodes.
   A wall stands on each grid edge a ribbon's left or right edge crosses between a node it covers and one it does not,
   unless another ribbon covering the second carries the road on within 1 m of its height (as at a seam or a fork); ℓ
   is the length of side the edge stands for, `spacing / (|n_x| + |n_z|)` for the side's normal n. Its J is how far the
   ground beyond it stands above the ground before it carried across: each difference of E across the edge counts the
   far node's height less J, so the ground beyond continues the near side's surface shifted by J, and where J is 0 the
   ground runs on across the edge as without a wall (a difference along a line counts its nodes from its first node's
   side; a cell's twist counts each node across from that side by its own walls there, their mean, and any other as its
   neighbours). J may be either way: up, a cutting beside the road; down, the road on a wall above the ground. The
   tension t (0.3 at first) weighs the membrane against the plate; λ (1 per metre at first) is how hard each covering
   ribbon pulls the ground up to it; μ (1 at first) is each square metre of wall's cost, so a wall stands only where it
   saves more bending, stands upright and is as high as it must be. E is convex and has one minimum. Where ribbons
   overlap, the ground stays at or under the lower one: the lower road runs between walls under the higher one, which
   stays on the ground and bridges only the lower road's width, and roads close beside one another at different heights
   are parted by a wall. The terrain is solved off the page's thread, coarse to fine: at each spacing from the coarsest
   of 8 m or less down to the grid's own (a coarser edge has a side where an odd number of its finer edges have one;
   each finer wall starts from the nearest coarser one along its axis), the ribbon nodes the coarser solution held are held at Y, the walls it stood stand,
   and the free nodes and standing walls are solved together by conjugate gradients (to 0.1 mm), each standing wall
   pushing back by its cost `μ ℓ`; then a held node the ground pulls down harder than its ribbons pull it up is let go, a
   free node above its ribbon held, a wall whose J crossed zero laid down and a laid wall the ground pushes harder than
   `μ ℓ` stood, until neither set changes (the primal–dual active set method). The solve is preconditioned by a
   Galerkin multigrid V-cycle of the heights with each standing wall's J counted from the heights across it (so the
   ground beyond a wall moves with it) and each wall's own share. Ground that standing walls cut off from every held
   node, which nothing in E holds, is first moved to where it costs least, its ribbons' pull against its walls' costs,
   and the wall or node there laid down or held. The page shows the progress, the time and the terrain's range of
   heights; the same course and settings give the same terrain.
2. **Stripes.** The terrain is striped by a phase θ: bright where `cos θ > 0`. On each side of a ribbon, the outermost
   ground color's switches along s bound its bands: a band lies between two switches of one pair of colors (the colors
   before and after it the same, its own the other). On a band θ runs linearly in s by π, from `−π/2` on the brighter
   color's bands and from `π/2` on the darker's, so its switches are where `cos θ` changes sign; where the colors do not
   switch so, nothing holds θ. Off the bands θ follows a target gradient ω: the nearby road's direction, as a line
   field `e^{2iα}`, times `2π` over the nearby bands' period (twice a band's length along its outer edge), so the
   stripes keep their spacing. The direction (known on every ribbon node) and the period (on every band node) are
   carried over the grid as the membrane carries them (the terrain's energy with t = 1 and no pull, on a grid of 16 m
   or less), and `ψ = e^{iθ}` minimises `Σ_edges |ψ_j − ρ_ij ψ_i|²` over the grid's edges with ψ fixed on the bands,
   where `ρ_ij` turns by `ω · (x_j − x_i)` (ω averaged over the edge) and conjugates across an edge where the line
   field's chosen direction flips (Knöppel, Crane, Pinkall and Schröder, _Stripe Patterns on Surfaces_, 2015). Where the
   directions cannot close, ψ falls to zero: a small branch point. ψ is solved coarse to fine, every other node's
   solution carried to the next finer by ω, each by conjugate gradients with a symmetric Gauss–Seidel preconditioner to
   10⁻³. Within each triangle of the grid the phase is the paper's: from its first corner's `arg ψ` along each edge by
   ω and the turn left to the other corner's ψ, linear between them, so a stripe may be narrower than a cell.
3. **Colors.** Each band's pair is its two colors. Each pair's share (1 on its bands, 0 on the others) is carried over
   the grid as the period is, and every point takes the pair whose share is largest (a random walker's rule): each node
   keeps its two largest shares, and within a triangle each pair's share runs linearly between its corners (none where
   a corner does not keep it), so the boundaries between pairs are straight within a cell, not its edges. Without
   bands, the terrain is drawn in one color.

The course map draws the ribbons' ground as the viewer draws it, ending at the course limits (so boards repeating
sideways stop there), and the terrain beyond, which takes the place of the ground beyond the limits and the display
width. The terrain gives way to the ribbons where it meets them, as ground beyond its limit does, so the ribbons lie on
top and a bridge's ground shows beneath it. A wall stands upright where its side crosses the grid: each cell a wall
crosses is cut along the side (straight across where one side crosses it, else each corner's quarter about its centre),
each part drawn at its own side's heights, the ground beyond a wall carried on from its top or foot, and the wall
between them in the darker color of its ground's pair; the cut cells keep their triangles' stripes and pairs. Seen
whole, the terrain is drawn at every second node (or fourth, …) so that no more than about a million cells are drawn
(and the walls only at every node); where a stripe is narrower than a pixel its pair's colors blend to their mean. The
course map's settings are the grid's spacing and margin, t, λ, μ, the height scale and the stripes (on at first; off,
each pair's mean). The height scale (1 at first) stretches the heights of the ground, the ribbons and the terrain alone:
what stands on the ground (a wall, a standing board, a curtain) keeps its height above it and a picture its size, what
lies on it lies on the stretched ground, the lines are stretched whole, and the game's camera stands as high above the
stretched road as above the road.

**Light** is the viewer's own, read by every drawing it lights. Shading (off at first) lights the ground (in colors or
materials, beyond the limits too) and the course map's terrain and walls: each one's color times `a +
(1 − a) · max(n · l, 0)`, where n is its facet's normal (an upright facet's toward the eye, one seen from below turned
up), l the direction toward the sun and a the share the light gives everywhere (Ambient, 0.25 at first). The sun stands
at an azimuth, in degrees from +z (Top's up) toward +x (Top's right) as the camera's yaw turns, 315° at first, and an
elevation, 45° at first: from Top's upper left at 45°, as a map's relief is lit (lit from the lower left, relief reads
inverted). Changing the light only draws again. With Cast shadows (on at first, with Shading) the light reaching a
point, v from 0 to 1, multiplies the light's own share: `a + (1 − a) · max(n · l, 0) · v`. The ground (in colors or
materials, beyond the limits too) and the course map's terrain and walls cast shadows and receive
them, as they are drawn: the heights stretched, the terrain at the detail the view draws it and the course map's walls
only where it draws every node. Lines and marks, the translucent curtains (the ground beyond the clearance, the course
limits) and the sky neither cast nor receive. A picture is not lit by its board's facing: every
standing one faces −s, and lit so a tree with its back to the sun would be black. Standing or lying, it is lit as its
lying plane (the road's plane at its anchor's station), `a + (1 − a) · max(n · l, 0) · v` with n that plane's normal and
v found for each pixel (read off the maps from a texel and a half toward the sun, off its own board), so in sunlight it
is as bright as the road at its feet; a board seen from behind is darkened as before, under the light. The standing rows
(standing rows, boards repeating sideways, movable objects) cast shadows in the shape of the picture,
palette index 0 cut away: as flat as the board, broad toward the sun and thin edge-on. The lying rows (folds
and pictures that all lie among them) receive shadows but do not cast them. The shadow pictures stay apart from the
light's shadows. v is read from shadow maps the sun draws, each a depth map seen along its rays: four cascades (one in a
parallel view, whose scale is the same throughout) of 2048 texels a side, splitting the view's depth from its nearest to
its farthest shown ground, not its near and far planes, each split leaning toward geometric (0.8). Each map covers the
sphere about its piece of the view, its splits and radius held to steps and its centre to whole texels so that it holds
still as the view moves, and reaches toward the sun as far as anything that casts, so what lies outside the view casts
into it. A point is moved a texel and a half along its facet's normal and compared, half a texel toward the sun, with
the map over 3 by 3 texels, each a bilinear comparison; a cascade's last tenth blends into the next.

**Export PNG** draws the current view again as a picture of its own, of the screen's shape and the width the page sets
(4096 pixels at first, at most what the GPU draws), and saves it as a PNG file. It draws what the screen shows, by the
same layers and settings, with the lines and labels as wide against the picture as on the screen, before the sky (where
its layer is shown), a solid color or nothing (transparent), with shadow maps as fine against its pixels as the screen's
against the screen's (at most 4096 texels a side); the terrain may draw one cell for every two of its pixels. The same
course, view and settings give the same picture on one GPU.

Layers turn on and off one by one: the ground (colors or materials, beyond the limits, the clearance line, the ground
beyond it), the road (centreline and distances, lanes, Boundaries, the plan's straights and arcs with their radii, the
profile's PVIs, vertical curves and grades, whose colors step at ±20 % and ±25 %), the course limits (as translucent
curtains), the boards (standing rows, lying rows, pictures that all lie
among them, boards repeating sideways, movable objects, the contact lines, base points, and outlines and folds, which
show each repetition), the shadows (the shadow pictures, every shadow the game casts, apart from any other layer), the
marks (Section ends, start, checkpoints and finish, the grid), the sky, and the boards colored by how they are written
(a repeat's original or copy, one element by reference or by number). At first only what the game shows is on: the
ground, the boards, the shadow pictures and the sky.

The camera is a first-person one: it has a place and a direction (yaw and pitch) and no point it turns about; its pitch
stays within ±89° (straight down for Top), and it may go under the ground to see what is hidden. With a mouse, the first
button's drag turns it where it stands (across for yaw, up and down for pitch), and a double click on the view holds the
pointer, so the mouse turns it without a drag until Esc lets go; W and S move it along its view (rising or falling with
it), A and D sideways, E and Q straight up and down, five times as fast while Shift is held; the wheel sets the speed
(30 m/s at first, by 1.25 a notch, shown on the page), or in a parallel view the scale. On a touch screen, one finger
on the right half turns it, the left half is a stick whose direction and distance from where it touched move it (its
speed in proportion to the distance), and two fingers moving up or down together raise or lower it. A tap or click
that does not move shows the board under it.

A slider moves the camera along the Route: to its station, keeping where the camera stands relative to the road (along
it, across it from the centreline and above the road) and how it looks against the road's heading and grade; so does a
change of the height scale. Three views are offered, each then moved by hand as any other: Top looks straight down from
as high as shows the whole course; Side looks across at the road at the slider's station from 200 m to its right and
20 m above it; and the game's camera (the camera definition's place and field of view behind a car standing in the
drive's lane at that station, facing along it and pitched to the road's grade there, the lying plane's, the camera
fixed to the body as in the game); and the projection is perspective or parallel.

**Drive** sends one car along a lane of the Route with the camera on it, where the camera stood relative to the car
when it set out (the game's camera's place, D_cam behind and h above its base point, when it starts from the game's
camera); the car keeps to its lane's centre, along it and pitched to the road's grade, with no spring, and the camera
keeps its height above the road and its direction against the road. Its lane is one of those at the slider's station,
numbered from the left (the one nearest the centreline that has room for a car 1.8 m wide at first), carried along the
Route by the race's rule for a driver's lane (`createCourseLaneField`'s `carry` and `targetL`: across each seam the
lane continues); where its lane ends ahead (narrower than the
car, or at a seam it does not continue across) it moves to the lane beside it that continues, as a driver's path
offset moves, by a cosine blend over `max(30 m, speed × 1.5 s)` (`PATH_OFFSET`). Its speed is set in km/h (120 at
first, 0 to 400). A circuit's car laps on, any other stops at the Route's end; the slider and its station follow the
car. Looking round and moving by hand while it goes change the camera's place on the car, which it then keeps. In the
course map and under a height scale it rides the stretched road. A tap on a board shows its data (kind,
position, height, image and palette, its placement and repeat, its Section), and "Look here" puts it at the middle of
the view, the camera looking as it does, 20 m before it. The view is fitted to the game's 320 by 240 frame at its
focal length; touch selects no text and opens no menu.

### Pictures command

The pictures command generates one vehicle sprite set by the
[vehicle picture generator](image-assets.md#vehicle-picture-generator), printing one JSON result (or the diagnostics,
exiting 1):

```sh
npm run pictures -- golf-gti-16v
```

It reads `content/vehicle-picture-sources/<set>.json` (with a four-view recipe, the four views beside it), the
mechanics document the recipe names and the product camera definition, and writes `content/sprites/<set>.json`; a shape
recipe ([Shape solids](image-assets.md#shape-solids)) needs nothing more. A set made from a model
([Model solids](image-assets.md#model-solids)) takes its model from where its recipe says it is kept, a file at a fixed
commit of K's branch, which the command fetches from `origin` (git, network); `--model` gives a model file instead:

```sh
npm run pictures -- mclaren-m23-pp-spec replace
npm run pictures -- mclaren-m23-pp-spec replace --model ../mclaren-m23-pp-spec.glb
```

The command refuses a model whose SHA-256 is not the recipe's, and `--model` for a set not made from a model. A set already saved may be a finished
one ([Image assets](image-assets.md#vehicle-picture-generator)), so the command refuses to replace it unless `replace`
follows the set's name. It also writes a check
sheet, `dist/pictures/<set>.png`: every full-size picture over its shadow, eight directions a row, which nothing reads.
The build admits the saved set and generates nothing.

### HUD tiles command

The HUD tiles command writes the fonts, draws the HUD's drawn part tiles ([Image assets](image-assets.md#text-tiles)) and every HUD
picture by the [HUD picture generator](image-assets.md#hud-picture-generator), printing one JSON result (or the
diagnostics, exiting 1):

```sh
npm run hud-tiles
```

It reads the [HUD design sources](image-assets.md#hud-design-sources) and `content/hud-picture-sources/recipes.json`
with the sources beside it, writes the fonts, the part tiles (the tachometer's and the tire gauge's by their rules), the drawn named palettes, the pictures and their
palettes into `content/text-tiles/default.json`, keeping its authored named palettes, and
writes a check sheet of each
picture, `dist/hud-pictures/<name>.png`: its frames in order over a grey ground, which nothing reads. The build admits
the saved text tiles and draws nothing.

### Screen pictures command

The screen pictures command draws every [screen picture](image-assets.md#screen-pictures) from its source and recipe,
printing one JSON result (or the diagnostics, exiting 1):

```sh
npm run screen-pictures
```

It reads `content/screen-picture-sources/recipes.json` and the sources beside it, writes each picture as
`content/screen-pictures/<name>.json` and a check sheet of it, `dist/screen-pictures/<name>.png`, over a grey ground,
which nothing reads. The build admits the saved pictures and draws nothing.

### Road data commands

The road data tool raises the originals' courses from their program ROMs ([Original road data](original-road-data.md)).
It runs as `npm run road-data -- <command>`: each conversion's command, `<original>-course`, made from the register of
the originals (`originals-register`, each original's ROM source and conversion), `originals` and `account`
(`originals-commands`), and OUTRUN's local originals (`outrun-sounds`); what its commands share is
`road-data-commands`'. The research on the ROMs (dumps, tick runs, the grades' pieces solved, the research aids) is the
[research tool](#research-tools)'s, which reads the ROMs the same way. Both tools run on the Node version `package.json`'s `engines` names alone and otherwise stops before anything else, naming
both: another version may differ in a result's last digit and fail a check as if the ROMs differed. Each original's
`-rom` module names where its ROMs come from once (`RomSource`): MAME's sets it is read from and its directory under
`reference-media/`. One rule finds every zip: a set's zip is `<set>.zip` in `reference-media/<original>/rom/`
(`outrun.zip`, `shangon.zip`, `toutrun.zip`, `enduror.zip`, `endurobl.zip`, `polepos2.zip`, `finalap2.zip`,
`chasehq.zip`, `topspeed.zip`, `contcirc.zip`, `bigrun.zip` and `cischeat.zip`), unless its option, `--<set>-zip`, names another file,
in every command that reads that set
(`readSource`). A zip missing, unreadable or broken is refused naming the original, the set and the file. The tool
writes dumps under `rom-data/` beside the zips, which Git ignores, and what it raises from the ROMs under the
originals' place, `content/originals/` ([Geometry and reference records](content-and-gameplay.md#geometry-and-reference-records)).
Every command finds each ROM of a set by its CRC-32 and size, whatever the zip names it,
and refuses a set missing one ([Rules of the originals](original-road-data.md#rules-of-the-originals)). The ROM
reading takes bytes and reads no file: a zip's files (`readZip`, inflated by the platform's `DecompressionStream`, checked
by the one CRC-32), a set from its zips (`RomSet`), each original's programs and images (its `-rom` module) and
ENDURO RACER's sprite sizes and palettes (`enduro-racer-sprites`); it reaches no Node module, so a browser page runs it
too, as the dependency check holds. The commands alone read the zips' files (`readSource`). Each command
declares the options it takes, flags and options taking a value, and refuses, naming it, an option it does not take, one
given twice, an option's missing value and any other argument. As every tool's, its arguments are read
[one way](#typescript-tools): a number only in its domain (`numberOption`), and an option naming what a command checks or writes
(a table, a stage, a piece) only where it names at least one (`namedOption`, which names what it could): no check passes
on nothing. A check counts what it ran and of how many (`of`), so a part is told from the whole. A run that
cannot go on (a height table's hold not counted down at a speed, its gains repeating every `PHASE_SPEED` ticks) is
refused, never left to run without end. It prints its results, one line of JSON each, or its
diagnostics; a result whose `ok` is false or a diagnostic ends it with a failure. What it reads fails by kind
(`conversion-errors`): an input (an argument, a zip, a document) with `invalid_input`; the ROMs not as this tool reads
them, a table, an instruction or a picture unlike its description, with `rom_differs` (kind `rom`); and a part of the
conversion that cannot meet its contract for them with `contract_unmet` (kind `conversion`); the command names the
originals and sets whose ROMs it read on the last two. A broken internal invariant alone is an `Error`:

| Command                     | Purpose                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `outrun-course`             | Write OUTRUN's roads, raised from its zip, to `content/originals/courses/`, and the boards of the sprites its stages and start show, in the ROMs' pixels, and its stage skies to `content/originals/images/`, or with `--check` fail naming every file that differs or is missing                                                                                                                                                                                                  |
| `outrun-sounds`             | Write the local originals of the recordings the original plays from its PCM ROMs, from its zip, with ffmpeg                                                                                                                                                                                                                                                                                                                                                                        |
| `turbo-outrun-course`       | Write TURBO OUTRUN's four courses, a leg each, raised from its zip, to `content/originals/courses/`, and the pictures their objects show and the skies to `content/originals/images/`, or with `--check` fail naming every file that differs or is missing                                                                                                                                                                                                                         |
| `super-hang-on-course`      | Write SUPER HANG-ON's four courses, raised from its zip, to `content/originals/courses/`, and the pictures their objects show and their skies to `content/originals/images/`, or with `--check` fail naming every file that differs or is missing                                                                                                                                                                                                                                  |
| `enduro-racer-course`       | Write ENDURO RACER's course, raised from its two zips, to `content/originals/courses/`, and the pictures its objects show and its skies to `content/originals/images/`, or with `--check` fail naming every file that differs or is missing                                                                                                                                                                                                                                        |
| `pole-position-ii-course`   | Write POLE POSITION II's courses, raised from its zip, to `content/originals/courses/`, and its skies to `content/originals/images/`, or with `--check` fail naming every file that differs or is missing                                                                                                                                                                                                                                                                          |
| `final-lap-2-course`        | Write FINAL LAP 2's courses, raised from its zip, to `content/originals/courses/`, and its skies to `content/originals/images/`, or with `--check` fail naming every file that differs or is missing                                                                                                                                                                                                                                                                               |
| `chase-hq-course`           | Write CHASE H.Q.'s five courses, raised from its zip, to `content/originals/courses/`, and their skies to `content/originals/images/`, or with `--check` fail naming every file that differs or is missing                                                                                                                                                                                                                                                                         |
| `top-speed-course`          | Write TOP SPEED's four courses, raised from its zip, to `content/originals/courses/`, and their skies to `content/originals/images/`, or with `--check` fail naming every file that differs or is missing                                                                                                                                                                                                                                                                          |
| `continental-circus-course` | Write CONTINENTAL CIRCUS's eight courses, raised from its zip, to `content/originals/courses/`, and their skies to `content/originals/images/`, or with `--check` fail naming every file that differs or is missing                                                                                                                                                                                                                                                                |
| `big-run-course`            | Write BIG RUN's six courses, raised from its zip, to `content/originals/courses/`, and the pictures their objects show and their skies to `content/originals/images/`, or with `--check` fail naming every file that differs or is missing                                                                                                                                                                                                                                         |
| `cisco-heat-course`         | Write CISCO HEAT's five courses, raised from its zip, to `content/originals/courses/`, and the pictures their objects show and their skies to `content/originals/images/`, or with `--check` fail naming every file that differs or is missing                                                                                                                                                                                                                                     |
| `originals`                 | Raise every original again from its zips in its ROM directory, one line of JSON each, and once all have run unfailed write what differs and remove what no conversion writes from `content/originals/`, or with `--check` compare them all, name every file that differs, is missing or is written by none, and write nothing; a failure is reported, the rest still run and nothing is written ([Raising the originals again](original-road-data.md#raising-the-originals-again)) |
| `account`                   | Print every original's [read account](original-road-data.md#the-read-account), raised from its zips, a line of JSON a table with its original named; a line with records `unread` is not ok, so the command fails while any is                                                                                                                                                                                                                                                     |

### Local originals

A local build can play an original's own voices and effects, converted from its ROMs, in place of the published
recordings. They are for K's own runs only: they never reach Git, a PR or Pages.

- **Where.** A local original is a file under `reference-media/originals/` (which Git ignores) at the path, under
  `content/`, of the published file it replaces. A file with no published counterpart is left out.
- **Identity.** An original keeps the published file's name; only its sound differs, so nothing the course identity
  reads changes and the measured products saved for the published content stay valid.
- **Conversion.** The conversion is deterministic: `npm run road-data -- outrun-sounds` writes the originals of the recordings
  the original plays from its PCM ROMs, with ffmpeg ([Voices and effects](outrun-road-data.md#voices-and-effects)).
- **Build.** `npm run build:originals` runs `npm run build` with the originals in place of the published files of their
  paths. It writes `dist/originals.json` listing them, and DEV's toggle reads `LOCAL ORIGINALS`. The workbench's
  authored files carry the originals too. A build with `CI` set refuses it, so CI and Pages never use them.

To run them: put K's ROM zip in `reference-media/outrun/rom/`, run `npm run road-data -- outrun-sounds`, then
`npm run build:originals`, serve the repository root (`python3 -m http.server 8000`)
and open the game with `dev=1`.
`npm run build` returns to the published files.

### Research tools

The research tool, `npm run research -- <command>` (`tools/research/research.ts`), reads an original's ROMs for its
research and never for content the game ships, with the road data tool's ROM reading and command form
([Road data commands](#road-data-commands)): each original's dump and checks, the tick runs against each program, the
grades' pieces solved, and the research aids for an original's ROMs before the road data tool reads its tables
(`research-<name>`, `research-commands`, over the tool's own zip reading, `readZip`, each entry checked against its
CRC-32, and interleaving), their results one JSON line each. They are not authoring implementations: the build, the
lint, the tests and CI never run them, and of what they write only the grades' pieces (`screen-pieces`) are a table the
road data tool reads. A program image is written only under
`reference-media/<original>/`, as the dumps are. What they print or write (program images, strings, listing lines,
callers) is research output under the [rules of the originals](original-road-data.md#rules-of-the-originals): it never
enters Git, a PR body or a PR image. None of them decrypts a program, and a MAME driver source is read for its ROM lists
and set names alone. A listing has one instruction a line, `aaaaaa: bytes mnemonic operands`, whatever its CPU; the
Z80's and the Z8002's are `research-disassemble`'s, read as Zilog's manuals encode them. The one exception to
TypeScript is the 68000's disassembler, `tools/research/dis68.py` (K, 2026-10-29), which any disassembler may replace:
it needs Python 3.11 or later and capstone 5 (`python3 -m pip install -r tools/research/requirements.txt`) and runs as
`python3 -I tools/research/dis68.py <image> <start> <end>`, so that it imports nothing from the current directory. The
procedure they serve is [Raising an original from its ROMs](original-road-data.md#raising-an-original-from-its-roms).

| Command or script         | Use                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `outrun-read`             | Check OUTRUN's zip and write every stage's, the fork's and the goals' tables to the dump (`--out`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `outrun-hills`            | Write each stage's (or `--stage`'s) road top by the original's hills from the dump, the holds counted at `--kmh`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `turbo-outrun-read`       | Check TURBO OUTRUN's zip and write every table its course uses to the dump (`--out`), the tables described as OUTRUN's checked against OUTRUN's zip                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `super-hang-on-read`      | Check SUPER HANG-ON's zip and write its courses' tables to its dump                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `enduro-racer-read`       | Read ENDURO RACER's two zips, and write every table its course uses to its dump (`--out`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `pole-position-ii-read`   | Read POLE POSITION II's zip, and write its names, curve tables, road palettes and lap's interval to its dump (`--out`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `final-lap-2-read`        | Read FINAL LAP 2's zip, and write its names, curve tables, line, laps, GO and interval to its dump (`--out`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `screen-pieces`           | Solve the grades' pieces from the ROM zips (all, or those `--table`, `--kmh`, `--cycle`, `--hill`, `--laps`, `--course` and `--piece` name), writing `tools/road-data/shared/screen-pieces.json` as each is solved, or with `--check` fail naming each that differs and by how much; `--sensitivity` names those a ±1e-9 row shift moves; `--starts` solves each from two starts and stops where they differ; `--trace <dir>` leaves in `<dir>/<original>/<piece>/` a line a round and every 100 inner iterations (`trace.log`: its stage, time, look, violations, ∫ g²) and each stage's state at its last round's end, from which the same command continues a solve stopped, to the same piece; it prints each piece's cells, seconds, each start's best look and its two starts' differences; about 45 minutes |
| `positions-at-speed`      | Run OUTRUN's, TURBO OUTRUN's and SUPER HANG-ON's objects tick by tick at `--kmh` (15) as their programs do and compare each with the speed-0 limit ([Time made into position](original-road-data.md#time-made-into-position)): by road, stage or course, the pairs within a tick's advance, the most apart, the unpaired; it writes nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `height-ticks`            | Check the heights' procedure (`procedureTick`, its window smoothed) against each original's sub program run tick by tick by `cpu-68000`, from the ROM zips: every table the courses name at the original's top speed (or `--kmh`; `--table` one), failing at each table's first tick and line whose word differs; writes nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `chase-hq-read`           | Read CHASE H.Q.'s zip, and write its roads' records and next sections, the courses' sections, the road palettes its records name and its far sky layer's turn to its dump (`--out`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `top-speed-read`          | Read TOP SPEED's zip, and write its stages' sections, goal sections and paths and its courses' sections and skies to its dump (`--out`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `goal-ticks`              | Check CHASE H.Q.'s top speed against its main program's speed routine run tick by tick by `cpu-68000`, from its zip: its top speed and the tick it reaches it, failing where one differs from the conversion's value; writes nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `row-ticks`               | Check CISCO HEAT's road rows against its two road CPUs' frame run tick by tick by `cpu-68000`, from its zip, the car at its top speed (or `--kmh`) `--lateral` units (71) right of the second road's centre, every stage or `--stage`'s: the layers' palettes its main program loads (`stagePalettes`), the nearest row's line and entry (`nearestLine`, `rowEntry`), the second road's rows (`rowsAt`, and with its camera level under its level marks) and each other row's entry (`drawnEntry`), naming the first and the most unlike of each kind and what it does not read; `--draw <stage>:<position>,…` draws the road layers there under `reference-media/cisco-heat/research/`                                                                                                                            |
| `wec-le-mans-24-pictures` | Check that every size of WEC LE MANS 24's pictures lies within its sprite space, from its zip, naming those that do not; with `--draw`, draw each picture's first size in colour code `--colour` (0) at time `--time` (0) under `reference-media/wec-le-mans-24/research/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `research-zip`            | `--zip`: the zip's size and SHA-256, and each entry's name, size and CRC-32                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `research-set`            | `--driver` (files joined by commas), `--set`, `--zip` (and `--devices`, `--parent-zip`): the zip against the set's ROM list in the driver, with the ROMs of the devices named (a custom chip's own)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `research-image`          | `--zip`, `--pairs piece,…`, `--out`: a program image of pieces laid one after another, `even:odd` a 16-bit program's half (a 68000's, a Z8002's), `name` one ROM (a Z80's), written under `reference-media/<original>/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `dis68.py`                | A 68000 listing of an image's address range                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `research-disassemble`    | `--cpu z80\|z8002`, `--image`, `--from`, `--to`, `--out`: a Z80 or Z8002 listing of an image's address range, written under `reference-media/<original>/`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `research-listing`        | `--listing`, `--from`, `--to`: the lines of a listing in an address range                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `research-callers`        | `--listing`, `--cpu 68000\|z80\|z8002`, `--address` (and `--depth`): the routine holding an address and the calls and unconditional jumps reaching it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `research-strings`        | `--image` (and `--min`, `--match`): printable text in an image, with addresses                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

### Skies command

The skies command draws every course sky that has a source, `content/sky-sources/<name>.png` with its entry in that
directory's `recipes.json`, as a tile picture 80 tiles high and opaque, and writes it as the course image
`content/images/<name>.json`, printing one JSON result (or the diagnostics, exiting 1):

```sh
npm run skies
```

Skies without a source are left as they are; with no `recipes.json` it draws none.

### Screens smoke

`npm test` renders the front end's rows and screens headlessly through the same screens the page shows, from the
delivered content with `dev=1` (`tests/infrastructure/screens-smoke.test.mjs`), and saves each drawn frame to
`dist/screens/<name>.png` at twice the frame's size, as the reference mockups are drawn, for inspection by eye; no test
compares their pixels: `title`, `thinning` (halfway from TITLE to SELECT SERIES), `select-series`, `zoom` (halfway into
the series' world), `select-class`, `class-course` (its SELECT COURSE), `select-vehicle`, `prerace`, `result`,
`free-play` (its card on SELECT SERIES), `free-play-class`, `select-course`, `free-play-vehicle`, `settings` (opened
over it) and `clear-records`. A single file runs after `npm run build` with
`node --import tsx --test tests/infrastructure/screens-smoke.test.mjs`.

### Listening on devices

Sound settings are tuned by ear with `dev=1` in the game ([Browser](browser.md#sound-controls)).
On a device, check media volume and silent mode, then use SOUND START. Browser context state and audible
speaker output are separate observations. Record device/browser, scenario, settings and listening
findings with the change. [NEXT](NEXT.md) owns outstanding tuning and device work.

## Source-file conventions

Authored CourseDocuments and independent game assets live under `content/`. Reference videos,
extracted frames and pixel-bearing reference data stay in ignored `reference-media/` directories or
outside the checkout. Git ignores the name `reference-media` whatever it is, and the repository tracks no symbolic
link ([its check](../tests/infrastructure/tracked-files.test.mjs)): a link that shares `reference-media/` between
working trees stays uncommitted, so that a checkout never replaces the directory and its ignored files. This includes pixel arrays, masks and crops stored in JSON or other containers.
Only numeric observations, scalar calibration and source/edition descriptions are committed as
reference evidence. Product-renderer previews and reports are generated outputs.
An underlay image traced in the course module is such a source: it is opened in the browser and never stored, and only
its alignment numbers are committed, under `content/course-underlays/`.

## Build outputs

`dist/` contains the bundled game and the bundled browser graphics/audio tools, not Node build-script output.
`dist/delivery/` contains every delivered file listed below and the content manifest. The game build
([`build-game.ts`](../tools/build/build-game.ts)) bundles with esbuild, after `tsc --noEmit` has checked the sources,
two ESM files: `dist/shell/main-course.js`, the composition root with every module it imports, and
`dist/audio/vehicle-processor.js`, the AudioWorklet's module graph. The browser fetches these two however deep the
imports run. Each lies one directory under the build's root, as every module did before bundling, so `../delivery/` and
the worklet's `../audio/vehicle-processor.js` resolve from `import.meta.url` as before, and the page loads the whole
build from its commit directory (`build/<sha>/`) or the workbench's. Type checks, the layer check and the scenarios read
the sources, never the bundle. Delivered files stay under `dist/delivery/` so modules and data never share a directory.
Course JSON retains authored Strip constructs; the shared compiler expands them and resolves immutable slabs before
browser driving or headless rendering. Expanded Strips are in-memory compiler products, not committed files or an
additional delivered image format. Build also delivers the racing lines and game time budgets from the [measured
products](#measured-products) saved under `content/`; it runs no driving. Browsers load these products.

`dist/delivery/manifest.json` is the sole delivery index. Its own
`format: "superoutride.content-manifest", version: 2` identifies the index format; entries have only
`{kind, id, path, sha256, size}`, `size` the delivered file's length in bytes, which the build writes from the bytes it
digests and the progress of a reading counts by; the digest alone verifies the bytes. Every JSON file is delivered as compact JSON followed by a newline; vehicle
mechanics, vehicle listing, driving, material, surface-sound, puff, audio, engine-sound, music, series, screen picture and text tile documents are delivered exactly as authored in that
encoding, so the build knows their delivered digests before staging them. Recordings are not JSON: each is delivered
as the exact bytes its author placed under `content/`. Entries contain no payload
format/version. The compile delivers each kind and ID once: an image two courses show is one file, and a name compiled
twice with different bytes fails the compile. The delivery layout (`layoutDelivery` in
[`delivery-layout.ts`](../tools/authoring/delivery-layout.ts)) is the only authority for these kinds, IDs and paths under
`dist/delivery/`:

| Kind                   | ID                                                                   | Path                                      | Content                                                                                                                         |
| ---------------------- | -------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `outrun-course`        | Course file name stem (the course selection key)                     | `courses/<id>.course.json`                | Course document                                                                                                                 |
| `course-index`         | `courses`                                                            | `course-index.json`                       | Course index ([Content and gameplay](content-and-gameplay.md#course-index))                                                     |
| `series`               | Series file name stem                                                | `series/<id>.series.json`                 | Series document ([Content and gameplay](content-and-gameplay.md#series-documents))                                              |
| `screen-picture`       | Screen picture name                                                  | `screen-pictures/<id>.json`               | Screen picture, a tile picture ([Image assets](image-assets.md#screen-pictures))                                                |
| `image`                | Course image name, or `text-tiles` for the text tiles                | `images/<sha256>.json`                    | Compiled course images and the text tiles                                                                                       |
| `vehicle-sprite-set`   | Sprite set name                                                      | `sprites/<id>.json`                       | One vehicle sprite set as authored ([Image assets](image-assets.md#vehicle-sprite-sets))                                        |
| `vehicle-sprite-index` | `sprites`                                                            | `vehicle-sprite-index.json`               | Every sprite set's facts ([Image assets](image-assets.md#vehicle-sprite-index))                                                 |
| `vehicle`              | Mechanics ID                                                         | `vehicles/<id>.json`                      | Vehicle mechanics document                                                                                                      |
| `vehicle-listing`      | Vehicle ID                                                           | `vehicle-listings/<id>.json`              | Vehicle listing document                                                                                                        |
| `driving`              | `default`                                                            | `driving/<id>.json`                       | Game-wide driving definition                                                                                                    |
| `material`             | `surface`                                                            | `materials/<id>.json`                     | Surface-material document                                                                                                       |
| `engine-sound`         | Sound ID                                                             | `engine-sounds/<id>.json`                 | Engine-sound document ([Audio](audio.md#observations-and-engine-sounds))                                                        |
| `surface-sound`        | `default`                                                            | `surface-sounds/<id>.json`                | Surface-sound document ([Tire audio](tire-audio.md#surface-sounds))                                                             |
| `audio`                | `default`                                                            | `audio/<id>.json`                         | Game-wide sound settings ([Audio](audio.md#audio-document))                                                                     |
| `front-end`            | `selection`                                                          | `front-end/<id>.json`                     | Front end selection ([Content and gameplay](content-and-gameplay.md#front-end-selection-document))                              |
| `puffs`                | `default`                                                            | `puffs/<id>.json`                         | Puff document ([Puffs](puffs.md#puff-document)); the game bakes its pictures                                                    |
| `explosion`            | `polepos2-explosion`                                                 | `explosions/<id>.json`                    | The contact explosion's script ([Content and gameplay](content-and-gameplay.md#body-contact))                                   |
| `explosion-picture`    | Picture name                                                         | `explosion-pictures/<id>.json`            | A picture the explosion script names, as saved                                                                                  |
| `recording`            | `<group>/<name>`: `music/<id>`, `effects/<name>` or `impacts/<name>` | `recordings/<id>.m4a`                     | Recording, AAC-LC in MP4 ([Audio](audio.md#recordings-and-music-documents))                                                     |
| `music`                | Track ID                                                             | `music/<id>.json`                         | Music document ([Audio](audio.md#recordings-and-music-documents))                                                               |
| `reference-times`      | `<course>/<vehicle>`                                                 | `reference-times/<course>/<vehicle>.json` | Reference times before the series margin, from which a timed run derives its budgets (`superoutride.course-reference-times` v1) |
| `racing-line`          | Course ID                                                            | `racing-lines/<id>.json`                  | The course's racing lines (`superoutride.racing-line` v2)                                                                       |
| `engine-loudness`      | `default`                                                            | `engine-loudness/<id>.json`               | Each vehicle's engine loudness, as saved (`superoutride.engine-loudness` v6, [Audio](audio.md#engine-loudness))                 |

The manifest format ([`content-manifest.ts`](../src/content/content-manifest.ts)) admits the index through the
admission toolkit as document `manifest.json` (format and version first, exact fields, unique kind/id identities and
paths) and owns the delivered JSON encoding; it knows no transport. Delivery
([`content-delivery.ts`](../src/content/content-delivery.ts)) reads the index through it, resolves each logical
identity to its relative path, and verifies the exact downloaded/read bytes against SHA-256 before JSON decoding. A
catalog reads every file of its kind in one form, `documents(kind)`: the files are fetched at once, each verified
against its own digest, then decoded in manifest order, and the catalog admits them in that order; when several fail,
the first in manifest order is the failure, as if they were read one after another. The
delivery layout uses only the format. Missing entries
or digest mismatches stop loading. Loaders report expected content and build errors as one
`ContentLoadError` whose `diagnostics` keep their structure: the admission diagnostics of the loaded
documents, and for an absent manifest entry a `content_missing` diagnostic naming `manifest.json`, the
`contentKind` and the `id`. Its message is the diagnostics' JSON text. A digest mismatch means the
transported bytes are not the ones the build indexed, so it is an integrity failure thrown as `Error`;
transport and file-read failures propagate unchanged. Each composition loads the material catalog once
and passes it to the course and the run vehicle. The manifest itself is the bootstrap index inside the commit-versioned
build; it cannot contain its own digest. Browser course selection reads the course index.

Only the delivery layout owns output naming. Browsers, Node consumers, startup smoke and public-site
verification read indexed content through the shared reader, never by reconstructing output paths.
Authoring inputs under `content/` still use explicit source filenames and image directories.
The browser-tools build writes only `dist/tools`: the bundled workbench and course viewer, and the license of the PNG codec the workbench bundles. The content build writes `dist/delivery` with the authoring core ([Architecture](architecture.md#layer-boundaries)):
`deliverContent` reads `content/` through the Node content store and compiles every delivered file from authored
documents in one pass, in dependency order: what a run reads (the vehicle sprite sets, each admitted, and their index,
surface materials, audio settings, engine sounds, vehicle and driving definitions admitted against those sets and
engine-sound catalog, courses and their images admitted as they are saved), then text tiles, screen pictures, surface
sounds (resolved against those materials), puffs, the contact explosion, recordings and the music documents
(admitted against those recordings), the course index
(each course's name and description from the course texts, admitted against those courses; [Content and
gameplay](content-and-gameplay.md#course-texts)), then series (admitted against those courses and the vehicle
catalog), then the front end selection (admitted against the series, the screen pictures, the tracks and the courses).
Each stage receives earlier products directly, and a course and its images are delivered only after the course
compiles. Last, the core admits the saved measured products against this content and delivers each course's racing
lines and, for each course a class runs, once for each vehicle a
class runs there, its reference times (before any margin; a run applies its series' margin); only
courses a class runs are timed, since only RACE has the clock. A stale, absent or unowned saved product fails the build
([Measured products](content-and-gameplay.md#measured-products)). A document whose bytes are not UTF-8 JSON is an
input error of that document (`parse_failure` at its root), as for course documents. The build lays the returned files
out with the delivery layout and writes them, the manifest last.

| Output                         | Use                                                                           |
| ------------------------------ | ----------------------------------------------------------------------------- |
| `dist/delivery/manifest.json`  | Delivery index and digest authority                                           |
| `dist/delivery/<path>`         | Each manifest entry above                                                     |
| `dist/authored/index.json`     | Index of the build's authored files (`superoutride.authored-index` version 1) |
| `dist/authored/content/<path>` | Each authored file under `content/`, byte for byte                            |
| `_site/build/<commit>/`        | Complete commit-versioned Pages build                                         |
| `_site/version.txt`            | Published build identifier                                                    |
| `_site/build-entry.js`         | The root pages' one way to their build (`buildUrl`)                           |

The build also publishes the documents it was built from, for the workbench: every file under `content/` that belongs
to the repository (tracked, or new and not ignored, as `git ls-files --cached --others --exclude-standard` lists them)
is copied to `dist/authored/content/` at its path, beside `dist/authored/index.json`, which no authored file can take
(`superoutride.authored-index` version 1:
the build's `commit` and each file's `path` and `sha256`, in path order). Readers take paths from the index, never from
a directory listing, and verify each file's bytes against its digest. The game never reads them, and the delivery and
its manifest are unchanged by them.

Dependencies, caches, dist, previews and Pages staging are generated rather than committed source.
Pages serves one complete commit-versioned ESM build, including its relative module URLs.
After `npm ci`, `node --import tsx tools/build/verify-published-site.ts <Pages URL> <commit>` checks the public
version, verifies every indexed payload through the manifest and starts the served game in headless Chrome with a URL
naming the course index's first course, so its run starts directly, and `dev=1`, whose performance HUD only rendered
frames fill: the check passes once it has text, read over the DevTools protocol within 60 s of real time. It waits in
real time, not on a virtual-time budget: Chrome advances virtual time to the next timer whenever the page waits on real
I/O, so a budget's reach depends on the machine. The 60 s deadline ends every wait of the attempt: a protocol call
Chrome does not answer fails it, and Chrome, asked to exit, is killed if it has not exited by then. It then checks the
browser tools: each tool's address at the site root (`workbench.html`, `sprite-editor.html`, `course-viewer.html`),
that build's page and script (the course editor's page too, which the course screen holds), the stylesheets and the sprite editor's import, look and ROM
workers,
and the editing frame's compile worker and stylesheet found from the build's root, each served. It compiles the
build's published authored files over HTTP with the authoring core and the editing pages' own store once: the compile
must succeed and its products must be the published delivery both ways (`deliveryDifferences`): nothing compiled is
missing from the manifest, nothing in the manifest was not compiled, no kind and ID is named twice by either, and every
file's digest is its entry's (this part runs the core in Node). `CHROME_BIN`
selects a local Chromium executable.
The Pages workflow runs it twice: every build, a pull request's included, stages the site under its exact source
commit and checks it served locally (`http://127.0.0.1:8000/`) before anything is deployed, so a build whose site
cannot start never reaches main; a push to main checks the deployed site again.

## Vehicle validation

`npm run vehicle-validation` measures every catalog vehicle in selection order, or with IDs after `--` those vehicles
alone, through the ordinary solver on a flat 60 km dry straight: 240 s of full throttle from rest, the final speed range
and whether it has settled, the shifts, braking to a stop, an eight-second restart, a steering transient, the gearing at
the redline and a separate stop from exactly 100 km/h. It writes the conditions and each vehicle's traces to
`dist/vehicle-validation/measurements.json` and alters no vehicle data; a ledger's validation record is what it gave
then ([Racing vehicles](racing-vehicles.md), [Road motorcycles](road-bikes.md),
[Arcade car selections](chase-turbo-vehicles.md)). The racing vehicles' and road motorcycles' tests save game frames
to the same directory.
