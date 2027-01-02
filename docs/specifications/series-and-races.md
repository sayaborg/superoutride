# Series and races

This document owns what is raced and how a race is counted: the series and their classes, the setup of a run, race
progress, time and events, and the reference times and racing lines measured for them. [Courses](courses.md) owns the
course documents, [Driving and contact](driving-and-contact.md) what the vehicles do on them;
[Browser](browser.md) owns operation and URL settings.

## Series documents

A series document (`superoutride.series`) is the one owner of its classes, the races it runs. A series
holds no rule values but whose racing lines it drives: every other rule is a class's, and classes of one series may
repeat the same values. It is saved
as `content/series/<id>.series.json`; `id` equals that file name stem, which is also its manifest ID. For example:

```json
{
  "format": "superoutride.series",
  "version": …,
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
          "start": { "from": "grid", "slot": 14 },
          "messages": null
        }
      ],
      "playerSlot": "last",
      "chase": null,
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
by ID, which plays on its SELECT SERIES card and in its world; a run's race tracks are its course's ([Course
sounds](courses.md#course-sounds); K, 2026-11-11). `dev: true` marks a development series: front ends show it only with DEV; it
is visibility, not a rule. `racingLines` says whose racing lines its classes drive (K, 2026-12-02): `own`, its
vehicles time the lines of the courses it runs ([Racing lines](#racing-lines)); `borrowed`, a series set on another's
courses (the game's own series, a way of playing on the originals' roads) drives the lines that course's own series
time and times none, so it never moves their lines, reference times or clocks. FREE PLAY, which offers every course,
borrows. `classes` lists at least one class in selection order. A class is one set of
rules and the courses it runs (K, 2026-12-19): its `id`, unique within the series, its display name `title` in full
(at most a course name's 40 of the text tiles' characters, which break at the last space that fits into one or two
lines of at most 23: the PRE-RACE card writes it from column 17 of the 40), `courses`, its `laps` (1 through 99), its
RACE vehicle candidates `vehicles` (at least one, unique and in the catalog, in selection order), `entries`,
`playerSlot`, `chase`, `traffic` (null, or one or two traffic groups whose vehicles are catalog
vehicles; see [Traffic](driving-and-contact.md#traffic)), `timeMargin`, the clock's margin (positive, finite and at most 10), one for every
lap or a list of each lap's, or null for a RACE without a clock (K, 2026-11-10: for a course whose reference run cannot finish): it needs no
reference times, and `fixedColors`, whether the player drives in its entry's color rather than its own chosen color.
`entries` lists the whole field, 1 through 16 entries, each a catalog vehicle, a color its sprite set declares, its
`start` and its `messages`. A `start` is one of four forms, named by its `from`, each with its own fields alone:

- `{ "from": "grid", "slot" }`, from GO for the whole run: its grid `slot` index (0 through 15), grid entries in grid order with
  strictly increasing slots.
- `{ "from": "road", "stages", "appears" }`, on the road in the first of its `stages` (K, 2026-12-07; every entry coming
  in on a lane, K 2026-12-21): `appears` is `{section, at, lane, offset}`, the ID of the Section, the point in it, `at`
  metres (0 or more) into it, from which the entry's place is where that lane first holds it, the ID of a lane of that
  Section, and its distance from the player in metres along the road, ahead positive and behind negative, never 0 and
  within the live window (`RUN_RULE_LIMITS.liveWindow`), which every run keeps loaded. The Section begins in that stage
  on a run of the course, and its point falls short of the stage's next race gate.
- `{ "from": "course", "course" }`, from the road of its own course, whose ID it names (K, 2026-12-21: at a fork it
  always says goodbye, at a merge always hello): on the course a run takes it comes in at each
  [`joining`](courses.md#section-gates-and-run-settings) naming that course, on the joining's lane from its `at`, 50 m ahead of
  the player as an appearing entry is, once the lane has room there; and it leaves at the parting the next such joining
  names, a fork between the two joinings, one with none there refused; after the last it drives to the end
  (`ownRoadEntries`). Each such stretch is the field's entry of its stages and appearance, its `join` message as it
  comes in and its `fork` message where it leaves; it has no `onward`. Its first joining names no parting: it never
  stands on the grid.
- `{ "from": "chase" }`: a CHASE class's rival, its second entry of two, after the player's on the grid.

`stages` is `{first, last, fork}` with `last` at least `first` and no later than the stage count of a run of each course
it is the field of: the run's race lines; `fork` is the fork of its last stage it leaves at, counting from 1, no more
than the forks that stage holds on that run and beyond the place it appears at, or null where it drives through that
stage (K, 2026-12-20). `messages` (K, 2026-12-07) are null, or what
the entry says at its own events, `{ "join": <message>, "fork": { "ahead": <message>, "behind": <message> }, "onward":
{ "ahead": <message>, "behind": <message> } }`, each of the three null for nothing and one at least not null. `join`
shows as an entry appearing on the road appears, so only such an entry has one: a grid entry never joins. `fork` shows
as the entry reaches a fork ([Race time and events](#race-time-and-events); K, 2026-12-08) it leaves at, `onward` as
it reaches each other fork, where it goes on with the player (K, 2026-12-20), each with `ahead` where it passes there
first and `behind` where the player does, each null for nothing and one at least not null; only an entry with `stages`
has `onward`, and only one whose `stages` name a fork has `fork`. A message is `{ "speaker": <name>, "text": <line>
}`: the speaker, or null for the entry's vehicle by its listing's manufacturer and model (`LOTUS TURBO ESPRIT`), is at
most 39 of the text tiles' characters, which every vehicle's name is too, so that the line it stands on with its colon
after fits the text grid's 40 columns ([`TEXT_FIELDS`](../../src/image/text-fields.ts)); the text, written as it shows, is at most 40. The run shows them as the HUD [shows
messages](browser.md#hud); a player's entry says nothing. Every candidate vehicle of the class has at least one grid
entry, which the player can take; an entry whose `vehicle` and `color` are null is the player's own vehicle, whichever
candidate it chooses, in its own color, and so a grid entry of every candidate (SUNDAY DRIVERS' player alone).
`playerSlot` is `own` (the player stands in its own entry's slot), `last` (in the rearmost of the grid entries' slots,
the other grid entries in order in the slots in front of it) or `first` (in the frontmost, the others in order in the
slots behind it; K, 2026-11-10, for ENDURO RACER's player in the middle of its five); the player's entry, whose color
it takes, is the rearmost grid entry of its vehicle either way. `chase` is a CHASE start (K, 2026-11-20), or null for
the field together from the grid at GO: `{ "seconds": <n> }`, GO coming `n` seconds after its rival passes the player
at its top speed, `n` at least `READY_SECONDS` (3) so that the lamps count, and at most 60, what a player waits
([race time and
events](#race-time-and-events)). A `chase` class has two entries: the player's in a grid slot and its rival's, which
starts from `chase` and takes part to the end, standing on no grid; the road
beside the player's slot has room for it. Like any race it is won by being ahead at the goal.

`courses` lists the courses the class runs, at least one and each once, in SELECT COURSE's order (K, 2026-12-19): each `{ "course": <ID> }`, a delivered course, which may also give, for its road alone,
the three values a road decides: `entries` (its field, as a CHASE H.Q. stage's car to chase or a RENDEZVOUS stage's
rival), `traffic` (its density, a whole traffic value) and `timeMargin` (its clock, as OUTRUN A's none). A value a
course leaves out is the class's, and the class gives it unless every course gives its own, in which case it gives
none; every other rule is the class's alone. A class's offer of one course is its `CourseOffer` (`courseOffer`), which a run's plan
resolves ([Run setup](#run-setup)). For example, ARCADE TRIBUTE - OUTRUN's one class OUTRUN has the margin 1.35 and OUTRUN A
`"timeMargin": null`, and each of its six courses its own traffic.

A class may leave its course and vehicle to the player (K, 2026-11-19: FREE PLAY's six classes). `courses: null` is any
course the front end offers; such a class has no clock (`timeMargin: null`) and no `stages`, its laps
are cut to the course's lap maximum, and a course's grid takes as many of its grid entries as it holds, from the front.
`vehicles: null` is any catalog vehicle; such a class names no vehicle and fixes no colors: each entry's `vehicle` and
`color` are null, the player's own vehicle in a color the run's seed draws among its colors, apart from the player's
while it has others, and its traffic's one candidate is `{ "vehicle": null, "weight": 1 }`, the player's vehicle. A
class of any course or vehicle is admitted against its course when a run is planned on it (`planRun`), and the attract
demo shows only classes of their own course and vehicles. FREE PLAY's classes (`content/series/free-play.series.json`)
run 3 laps, SOLO and TRAFFIC one grid entry (`playerSlot: first`), RACE and RACE + TRAFFIC sixteen (`last`), and CHASE
and CHASE + TRAFFIC two (`chase: { "seconds": 3 }`, the player's entry in the first slot); their traffic is on lanes at
80 km/h (K, 2026-11-19), 11.6, 8.7 and 10.6 vehicles per kilometre for TRAFFIC, RACE + TRAFFIC and CHASE + TRAFFIC,
as OUTRUN A shows them.
Admission checks each document once, from the build's files or the delivery manifest alike, against the delivered course
IDs, the vehicle catalog, the screen pictures and the tracks. A course may be run by several classes of one or several
series. A class is admitted against its compiled course: `laps` within `maxLaps`, every entry's slot within the slots
its field uses of the grid it starts from (the bike grid when every entry is a bike and the course has one), no bike
among the candidate vehicles of a field that is not all bikes on a course with a bike grid (below, [Measured
products](#measured-products)), every appearing entry having its place in its first stage for its vehicle
(`appearancePlace`, [Race time and events](#race-time-and-events)). The
build plans every run the selection offers as run assembly plans a request (`planRun`): each class on each course it
offers (its own, or every course), with each vehicle it offers (`classVehicles`: its candidates, or every vehicle
standing on a grid); the player's color does not change a
plan's admission, so it is drawn or chosen after. A run plans the run it drives. The measured products serve the same
set: each class on each course with every vehicle it offers there.

The game's own series are one series a way of playing (K, 2026-12-19; [Product](product.md#the-games-own-series)),
each named by it, its ID the name in lower case. The first product series is CLUBMAN; its
document holds its classes, with their fields. It has the title track
`placeholder-one` until K delivers its own. CLUBMAN runs TSUKUBA in PRODUCTION 750 (VFR750R),
GTI CUP (GOLF GTI 16V) and 911 CUP (911 TURBO 3.3), 5 laps each with a margin of 1.35, without traffic: sixteen grid entries of the
class's vehicle in its four colors in turn, the player last.

GHOST RIDERS (`ghost-riders`) is the game's own series too, not an ARCADE TRIBUTE:
one class, SUPERBIKES (ID `turbo-outrun`), on the roads of four originals (K, 2026-12-19): TURBO OUTRUN STAGE 1 to
4, OUTRUN A, B, C LEFT, C RIGHT, D and E, TOP SPEED A to D and CHASE H.Q. 1 to 5, in that order, each run once on its road's racing lines (`racingLines: borrowed`; K, 2026-12-02), without a clock (K, 2026-12-20: places alone, as CANNONBALL;
`timeMargin: null`), so its bikes have no reference times. Its sixteen entries are road
motorcycles, four each of the GSX-R750 of 1985, the GPZ900R, the GSX1100S KATANA and the VFR750R (K, 2026-12-02: the
VMAX1200 of 1985 left out), the four in turn from the front of the bike grid (`playerSlot: last`), each vehicle's
entries in its sprite set's four colors in order; the player rides any of the four, taking the rearmost entry of its
bike, in its own chosen color, and the other fifteen are its rivals. Its traffic is one group in the lanes, each road's own: its
original's ARCADE TRIBUTE lane vehicles, of equal weight, at 6.5 to 20.9 a kilometre by road and up to 90 km/h; nothing drives the racing line. It
stands on its own picture (K, 2026-12-20) and plays TURBO OUTRUN's title track.
The bikes and their numbers and the density are for now.

CANNONBALL (`cannonball`; K, 2026-12-02/03 and 2026-12-19) is the game's own series of sixteen sports cars of the
1980s, one of each, across the open road: its one class, SPORTS CARS (ID `sports-cars`), runs TURBO OUTRUN STAGE 1
to 4, then TOP SPEED A to D, each once without a clock (places alone, `timeMargin: null`), on its
road's racing lines (`borrowed`). Its sixteen entries, one a vehicle in its listing's own color, stand on the grid by
power to weight, the lowest in front (the curve's peak power over the mass: the FIREBIRD TRANS AM, RX-7 TURBO II,
CORVETTE C4, 300ZX TURBO, SUPRA TURBO, CORVETTE C3, M3, TURBO ESPRIT, 928 S4, 911 TURBO, V8 VANTAGE, TESTAROSSA,
959, COUNTACH 5000 QV, GTO and F40); the player drives any of the sixteen, taking its car's entry to the rearmost slot
(`playerSlot: last`), and the other fifteen, in grid order, are its rivals. Its traffic is each road's ARCADE TRIBUTE
lane group, its vehicles and 90 km/h, at 1.9 to 8.5 a kilometre by road; its racing-line traffic is left out. It stands on a provisional
picture, TURBO OUTRUN's drawn again under its name, and plays TURBO OUTRUN's title track.

SIDEWAYS (`sideways`) is the game's own series in which every car drifts: its one class, DRIFT SPEC (ID
`drift`), runs TSUKUBA, then POLE POSITION II FUJI, TEST, SUZUKA and SEASIDE (K, 2026-12-19), 3 laps without a clock, eight DRIFT SPEC cars on the grid (the RX-7, the 300ZX
and the Supra in turn), the player last. It borrows the racing lines and stands on a provisional picture, CLUBMAN's drawn again under its name (K, 2026-12-20).

SUNDAY DRIVERS (`sunday-drivers`; K, 2026-12-19) is the game's own series of an everyday car among
traffic that drifts in earnest: its one class, FAMILY CARS (ID `family-cars`), runs OUTRUN A, B, C LEFT, C RIGHT, D and
E, one run each on their racing lines (`borrowed`), without a clock (`timeMargin: null`; K, 2026-12-29), since
at its traffic's density no vehicle its run driver drove kept OUTRUN's. The player drives the VOLKSWAGEN BEETLE 1500 of 1968, the NOVA of 1975 or the LTD COUNTRY SQUIRE of 1979,
or, on trial (K, 2026-12-29), the TESTAROSSA or the F40 of 1988, alone: its one entry names no vehicle, the player's own in its own color, in the grid's first slot (`own`). Its
traffic is OUTRUN's lane cars and the TESTAROSSA at 30 a kilometre (K, 2026-12-29: as dense as it goes; the most cars slide at once near 30,
and denser traffic queues and slides less), on the racing line (K, 2026-12-20: the
traffic may aim at the racing line too, which is simpler than its lanes) at full speed (no traffic speed; K,
2026-12-20: every one of them flat out, drifting), every vehicle in its DRIFT SPEC (the BEETLE, C3, CARGO, E30, SJ410,
W123, MORRIS and TESTAROSSA DRIFT SPEC), which drift as their drivers drive the line; OUTRUN's racing-line traffic is left out. It stands on its own picture (K, 2026-12-21) and plays OUTRUN's title track.

ARCADE TRIBUTE - POLE POSITION II is delivered too (K, 2026-11-09), to try an ARCADE TRIBUTE's play before the card UI
is updated. An ARCADE TRIBUTE series has one class, titled as its courses' official names begin (POLE POSITION II, its
courses POLE POSITION II FUJI and the others; K, 2026-11-11: names are written in full; K, 2026-12-19). It plays its reference game's race without the qualifying lap, which is not made for now: FUJI, TEST,
SUZUKA and SEASIDE, in the reference game's order, 4 laps each (the original's factory setting). Its clock
gives the laps what the original's does: a margin of 1.6 on the first, 1.15 on the second and 1.3 on the last two (K, 2027-01-02),
which is 1.35 over the race dealt out as the original's [lap times](../originals/pole-position-ii/research.md#the-clock-and-the-cars-on-the-road) are, 75, 49, 56 and 56.
Its field is the original's eight, every car the McLaren M23 ARCADE SPEC (K, 2026-11-16): seven
rivals driving the racing line in its four liveries in turn, ahead of the player, who starts last in its entry's
WHITE/BLUE (`fixedColors`). The cars the player laps are traffic (K, 2027-01-02: as many around the player on every lap
as [the original's](../originals/pole-position-ii/research.md#the-clock-and-the-cars-on-the-road)): M23 ARCADE SPECs at 20 a kilometre on every course, driving their lanes at up to 180 km/h and slowing for the corners as every driver does. It runs POLE POSITION II's [product
courses](courses.md#pole-position-iis-product-courses) (K, 2026-12-30), as SIDEWAYS does. Its title track is K's recording.

ARCADE TRIBUTE - ENDURO RACER is delivered on the same terms (K, 2026-11-10), on its [product
course](courses.md#enduro-racers-product-course) (K, 2026-12-30). Its one class, ENDURO RACER, is one run of the five stages with a margin of 1.35. It is ridden on
the Honda XR600R of 1985 (K, 2026-11-18; [Road
motorcycles](../vehicles/XR600R_1985.md)): its field is the original's five XR600Rs on
the bike grid, the player in the middle (`playerSlot: first`, the original's own place) in the machine's own RED/YELLOW
(`fixedColors`) and four rivals on either side, in BLUE/WHITE, WHITE/RED, YELLOW/BLUE and BLACK/LIME from the grid's
first slot. The riders and cars the player passes are traffic of two groups (K, 2026-12-01): XR600Rs driven hard on
the racing line at 9 a kilometre, and Wranglers of 1987 in their lanes at 3, in place of the original's buggies until the
Mitsubishi Pajero 2600 is delivered (K, 2027-01-02). All drive at up to 100 km/h, 0.8 of the player's top speed, and about
two stand within 150 m ahead, as in the [original](../originals/enduro-racer/research.md#the-clock-and-the-riders-on-the-road).
Their shares are provisional.

ARCADE TRIBUTE - SUPER HANG-ON is delivered on the same terms too (K, 2026-11-10), on its [product
courses](courses.md#super-hang-ons-product-courses) (K, 2026-12-30): AFRICA, ASIA, AMERICA and EUROPE, in the original's order, each one run of its stages with a margin of 1.35, without rank
limits. It is a one-make of the Honda NSR500 of 1984 (K, 2026-11-18; [its page](../vehicles/NSR500_1984.md)): its
field is the original's eight NSR500s, the player last, in the bike grid's rearmost slot, in the machine's own RED/BLUE
(`fixedColors`), with the original's seven rivals in front of it in its seven other liveries, YELLOW/BLACK,
GREEN/YELLOW, BLACK/RED, SKY/PINK, NAVY/ORANGE, LIME/PURPLE and WHITE/GREEN from the front; and the riders the player
passes are traffic of one group, NSR500s driven hard on the racing line (`path: line`) in any of its liveries, at 0.2
to 2.1 a kilometre by course and up to 150 km/h (provisional). The original's turbo is not made.

ARCADE TRIBUTE - OUTRUN is delivered on the same terms (K, 2026-11-10), on its [product
courses](courses.md#outruns-product-courses) A, B, C LEFT, C RIGHT, D
and E, each one run. The player drives the TESTAROSSA alone, in ROSSO CORSA, from the grid's first slot (`own`), without
rivals. Its traffic is of two groups, after the original's (K, 2026-12-01). In the lanes, seven vehicles of equal
weight: the Beetle 1500 of 1968, the Corvette Stingray of 1970, the Cargo CF6000 of 1986, the 325i Convertible of 1986,
the SJ 410 Pick-up of 1983, the 240D of 1977 and the Morris 850 of 1960, at 8.8 to 10.9 a kilometre by road and up to 90 km/h; on the racing line, European sports cars driven hard, the 911 Turbo 3.3 of 1986 and the M3 of
1987 (K, 2026-12-03), of equal weight, at 0.5 to 2.3 a kilometre by road and up to 150 km/h. The
GOLF GTI 16V, the F-150 of 1975, the Nova of 1975 and the Econoline E-150 of 1983 left it, and the 928 S of 1984 has
gone from the catalog (K, 2026-11-24, 2026-11-30 and 2026-12-01). The densities and speeds are for now. B to E have a
margin of 1.35; A has no clock for now ([open](../NEXT.md#courses-of-the-originals)). The reference runs recover 9 to 16 times a road, so the clocks are generous until the driving is
mended.

ARCADE TRIBUTE - TOP SPEED is delivered on OUTRUN's terms (K, 2026-11-27), on its [product
courses](courses.md#top-speeds-product-courses), A to D REJOINED (K, 2027-01-02), each one run without a clock. The player drives the RX-7 Turbo II of 1987 alone, in SUNRISE RED (`fixedColors`), from the grid's
first slot (`own`), without rivals; the original's nitro is not made. Its traffic is of two groups (K, 2026-12-01). In
the lanes, US vehicles alone, seven of equal weight: the Nova of 1975, the F-150 of 1975, the Wrangler of 1987, the LTD
Country Squire of 1979, the Econoline E-150 of 1983, the F-700 of 1980 and the Sedan deVille of 1980, at 13.3 to 14.1 a
kilometre by road and up to 90 km/h; on the racing line, Japanese sports cars driven hard, the 300ZX Turbo
of 1986 and the Supra Turbo of 1987, of equal weight, at 1.5 to 2.3 a kilometre by road and up to 150 km/h. The 325i Convertible of 1986 and the 240D of 1977 left it
(K, 2026-12-01). The densities and speeds are OUTRUN's, for now.

ARCADE TRIBUTE - CHASE H.Q. is made for now, provisional (K, 2026-11-27 and 2026-11-28), of CHASE classes alone and
nothing new, on its [product courses](courses.md#chase-hqs-product-courses) STAGE 1 to 5 (K, 2026-12-31),
each one run without a clock. The player drives the 928 S4 of 1987, in BLACK (`fixedColors`), from the
grid's first slot, and each stage's car passes it from behind as every CHASE's rival does, GO coming 3 seconds after it
passes in every class for now (`chase: { "seconds": 3 }`; K, 2026-11-28, each class's to be set): the Turbo Esprit of
1984 in MONACO WHITE, the Countach 5000 QV of 1985 in GIALLO FLY, the 911 Turbo 3.3 of 1986 in SILVER, the GTO of 1984
in H.Q. BLUE and the 928 S4 of 1987 in GUARDS RED (K, 2026-11-24: the player's own car in red; K's choice, not a reading
of the original). It is won by being ahead of the car at the goal. Its traffic is one group, in the lanes, for now six
vehicles of equal weight: the F-150 of 1975, the Nova of 1975 (K, 2026-11-26 and 2026-11-28), the LTD Country Squire of
1979, a woodgrain family wagon (K, 2026-11-30), the Econoline E-150 of 1983, the F-700 of 1980 and the Sedan deVille of
1980 (K, 2026-12-01), at 9.4 to 12.4 a kilometre by stage and up to 90 km/h; none drives the racing line. The original's clock, its time
extensions, turbo, beacon and siren, and stopping the car by ramming are not made.

ARCADE TRIBUTE - TURBO OUTRUN is delivered on the same terms (K, 2026-11-10), on its [product
courses](courses.md#turbo-outruns-product-courses) STAGE 1 to 4 (K, 2026-12-31), each one
run with a margin of 1.35. The player drives the F40, in ROSSO CORSA, beside its one rival, the Porsche 959 of 1987 in
GRAND PRIX WHITE (K's choice of the original's Porsche, 2026-11-19), both on the grid's first two slots (`own`). Its
traffic is of two groups (K, 2026-12-01). In the lanes, seven vehicles of equal weight: the Nova of 1975, the Morris 850
of 1960, the Wrangler of 1987, the 911 Turbo 3.3 of 1986, the F-700 of 1980 (K, 2026-12-26), the F-150 of 1975 and the
Beetle 1500 of 1968, at 9 to 11.4 a kilometre by section and up to 90 km/h; on the racing line, US sports cars driven
hard, the Corvette C4 of 1984 (K, 2026-12-01) and the Firebird Trans Am of 1979, of equal weight, at 0.2 to 1.2 a
kilometre by section and up to 150 km/h. The densities and speeds are for now. The police Nova of 1975 is to chase the
player (K, 2026-12-01); no vehicle chases the player in main, and the rules of a chasing car are not designed. On the
original courses the F40's reference runs recover 4 to 10 times a section.

ARCADE TRIBUTE - FINAL LAP 2 is delivered on the same terms (K, 2026-11-10), on its [product
courses](courses.md#final-lap-2s-product-courses) JAPAN, MONACO, ITALY and USA (K, 2026-12-31), 4 laps each with a margin of 1.35. The player drives the MP4/4, for now, from the last of
eight slots, with seven rivals in front of it, FERRARI 640s and MP4/4s in turn; the cars the player laps are
traffic LOTUS 79 ARCADE SPECs of `path: line`, at 2.1 to 3.9 a kilometre by course and up to 150 km/h
(provisional).

ARCADE TRIBUTE - WEC LE MANS 24 is delivered on its [product
course](courses.md#wec-le-mans-24s-product-course), its cars for now (K, 2026-12-31): no Group C car is in the catalog, so
each part is played by one Formula One car, to be replaced by name in its document: the player's by the MP4/4
(`fixedColors`), its rivals' by the FERRARI 640 and its traffic's by the LOTUS 79 ARCADE SPEC. It is one run of the
original's four laps, laid end to end, with a margin of 1.35. Its field is the original's twelve at GO, read from its
running program: the player third, in the grid's slot 2 (`own`), as the original's own car is behind the two on either
side of it. Its traffic is of one group, on the racing line, at 5.5 a kilometre and up to 270 km/h, as the original's
other cars ran in one drive of it. Its title track is its original's own.

ARCADE TRIBUTE - CISCO HEAT is not made yet; K's decisions of 2026-12-01 for it: the player drives the police 300ZX
Turbo of 1986 or the police Sedan deVille of 1980, its rivals are police cars of the same two, and so is its traffic,
of one group, on the racing line; no traffic drives the lanes. Cars stand parked on its streets: the Firebird Trans Am
of 1979, the LTD Country Squire of 1979, the Econoline E-150 of 1983, the F-700 of 1980, the 240D of 1977 and the Sedan
deVille of 1980. Nothing places a parked car yet, and its rules are not designed.

RENDEZVOUS (`rendezvous`) is the game's own series, no ARCADE TRIBUTE: roads fork and join without end, a rival met
where two roads join drives with the player until a fork parts them, and all of them drive the last stage together. Its
one class, SUPERCARS (ID `outrun`), runs [OUTRUN's six roads](../originals/outrun/road-data.md#outruns-roads) themselves,
on their racing lines (`borrowed`), from COCONUT BEACH's GO (K, 2026-12-07), one run each, timed as OUTRUN's: B to E
with a margin of 1.35, A without a clock. The player drives the TESTAROSSA in ROSSO CORSA from the grid's first slot
(`own`). Each of stages 1 to 4 has its rival, in its own color, from that stage to the next: the Turbo Esprit of 1984,
the 911 Turbo 3.3 of 1986, the Countach 5000 QV of 1985 and the GTO of 1984, each appearing on the road 8 m/s faster
than the player ([Race time and events](#race-time-and-events)). Stage 1's appears on COCONUT BEACH's right road, lane
e, 1180 m into the Section, 50 m ahead of the player, 68 m before the median closes (1248 m in), and so is seen ahead on
that road before the roads become one (K, 2026-12-08). Each later one appears where its stage's road comes in, 50 m
ahead of the player, in the fork Section on the side the road comes in by (`*-left-2` or `*-right-2`, 362), on the road
coming in's centre lane, h or k, where that lane, widening from nothing, first holds it (53 to 55 m into the Section),
and is seen ahead of the player joining its road before the roads become one, about 120 m in (K, 2026-12-07). Stages 1
to 3's rivals part at their stage's fork, whichever of it and the player passes there first: first, it turns into the
road not taken and is seen to go off along its picture (K, 2026-12-02); second, it leaves the run there. The GTO drives
on from stage 4 to the GOAL (K, 2026-12-08). At stage 5's head the other three come back by the same rule, written as
three more entries of the same vehicles, from stage 5 to the GOAL: one behind another on the road coming in's centre
lane at the car grid's 12 m, from the front the Countach, the 911 Turbo and the Turbo Esprit (74, 62 and 50 m ahead of
the player), each appearing as its place first holds it, and they drive to the goal with the GTO. On every road each
rival of stages 1 to 4, named by its vehicle, says a line as it joins (K, 2026-12-07) and, at its stage's fork, one
where it passes there first and another where the player does (K, 2026-12-08), the GTO's at each fork it goes on at
(`onward`) and the others' at the fork they leave at, the first of their last stage (`fork`): the Turbo Esprit "Hey
there! Mind if I tag along?", "This is me. Better luck next time, mate!" and "Fair play, mate. You had me there."; the
911 Turbo "Nice car. Let's see what it can do.", "Good drive. Not quite enough, though." and "Impressive. Until next
time."; the Countach "Ciao, bello! Room for one more?", "Arrivederci! Don't miss me too much!" and "Mamma mia, you're
fast! Arrivederci!"; the GTO, which drives on from its fork, "Some roads are too good to drive alone.", "Same way? Then
follow me into the sun." and "Going my way? Lead on, I'm right behind.". At stage 5, which ends at the GOAL with no
fork, the Countach's entry alone says one, as it joins, as ALL: "Miss us?". Its traffic is one group, in the lanes, at
10.7 to 13.2 a kilometre by road and up to 90 km/h: OUTRUN's seven cars weighing 3 each and, for European motorcycles on
its roads (K, 2026-12-01), the PX 200 E Arcobaleno, the R 80 G/S Paris-Dakar and the CB900F of 1981 weighing 1 each, one
vehicle in eight a motorcycle; none drives the racing line. It stands on its own picture (K, 2026-12-20) and plays
OUTRUN's title track for now.

Its second class, SPORTS CARS (ID `top-speed`, K 2026-12-20), runs [TOP SPEED A to D
REJOINED](../originals/top-speed/road-data.md#top-speed-rejoined)'s [product courses](courses.md#top-speeds-product-courses)
(K, 2027-01-01), whose four roads meet just after GO, part at each fork
and merge again before each CHECK POINT, with no clock, by one rule (K, 2026-12-21: at a fork always goodbye, at a merge
always hello): four cars drive A to D, one each, every rival running its own course's road ([Series
documents](#series-documents)). The player drives TOP SPEED's RX-7 Turbo II of 1987 in SUNRISE RED from the grid's first
slot (`own`), alone at GO. TOP SPEED is American, so are its rivals, who drive the other three courses in their order, A
to D: the Corvette C3 of 1970 in DAYTONA YELLOW the first, the Corvette C4 of 1984 in WHITE the second and the Firebird
Trans Am of 1979 in STARLIGHT BLACK the third (on A: B, C and D). So every fork parts the player from the rivals whose
road goes the other way, and every merge brings them back on its own lanes, all four driving stage 5 to the GOAL. Each
says a line as it comes in and, as it leaves, one where it passes the fork first and another where the player does: the
C3 "Howdy, partner! Mind the company?", "Trail splits here, partner. Adios!" and "Easy there, cowboy. Till the next
merge."; the C4 "Coming through! Room for one more?", "Splitting off. See you down the line!" and "You lead, I turn. See
you at the merge."; the Trans Am "Hey, rotary! Let's see what you got.", "My road goes this way. Catch ya later!" and
"Not bad, rotary. See ya at the merge!". Its traffic is ARCADE TRIBUTE - TOP SPEED's lane group on the same road.

## Front end selection document

`content/front-end/selection.json` is the one `superoutride.front-end-selection` document (manifest kind
`front-end`, ID `selection`): what the selection offers beyond the series documents, in its order (K, 2026-11-09).

```text
FrontEndSelection {
  format: "superoutride.front-end-selection", version,
  series: [<series ID> | {id, music, title, description, image}]
}
```

`series` are SELECT SERIES' series in order, ARCADE TRIBUTE's in the reference games' order and the game's own after
them (K, 2026-11-09), in K's order of the ways of playing: RENDEZVOUS, GHOST RIDERS, CANNONBALL, SUNDAY DRIVERS, SIDEWAYS
and CLUBMAN, then FREE PLAY. The reference games' order is that of their first arcade operation in Japan (K, 2026-11-18):
POLE POSITION II (1983), ENDURO RACER and OUTRUN (July and September 1986), WEC LE MANS 24 (1986, after OUTRUN until
its month is confirmed), SUPER HANG-ON, TOP SPEED and CONTINENTAL
CIRCUS (1987), CHASE H.Q. (1988), TURBO OUTRUN and BIG RUN (February and autumn 1989), FINAL LAP 2 and CISCO HEAT
(August and October 1990); the [course texts](courses.md#course-texts) and the series' title tracks' `selectionOrder` follow it.
A series with a document is listed by its ID alone. One without a document yet is a teaser, which names what its
document will hold: a delivered track, its title, its description and its picture, the
[screen picture](image-assets.md#screen-pictures) of that name, 40×30 tiles and opaque, as a series document's `image`
(`seriesImage`). A series is listed once it has a document or a whole teaser. SELECT SERIES shows a teaser and denies its
CONFIRM. Every series document but a DEV one is listed, and no DEV one is: with `dev=1` every DEV series follows the
list, in document order. FREE PLAY lists its courses in the
[course index's](courses.md#course-index) order, apart from any series (K, 2026-11-11). Admission checks the document once,
against the series, the screen pictures and the tracks, from the build's file or the delivery manifest alike.

## Run setup

A run is planned once (`planRun`, [run plan](../../src/race/run-plan.ts)): a choice, a class's offer on one course
(`CourseOffer`) and the player's vehicle and color, becomes an immutable `RunPlan`,
and nothing after it resolves the choice again. The build plans every choice the selection offers, and the browser, the driving scenarios and the tools plan theirs, with the same function, so each choice has one
field, one grid and one set of diagnostics. A choice the class does not offer is a `RangeError`: a course it does not
run, a vehicle that is not its candidate, or a color its vehicle lacks. What the
series writes wrong for the course is a diagnostic at the place its series document writes it (each entry and class
carries its JSON pointer, `source`): an entry expanded at several joinings, or a field cut to a grid, never moves it.

The plan's field is its offer's entries, a class of any course's cut to the slots its grid holds; an entry naming no
vehicle is the player's. An entry running its own course's road (`course`) comes in at each joining of the course that
names its course, `OWN_ROAD_OFFSET` (50 m) ahead of the player on the joining's lane, and leaves at the parting the
next such joining names: the fork its last stage reaches there; its
stages are the run's, as the race counts them (`stageAt`). The run is laid once, to its laps' finish, and places
every stage, fork and appearance as the race places them. The grid is the course's bike grid when every competitor
rides a bike, else its grid. The plan also lists every vehicle the run may drive (`vehicleIds`: the player's, the
field's, its traffic's and its course's [crossing cars](courses.md#crossing-cars)), which the browser loads, and the clock's
margin, whose time budgets a timed plan needs.

Three starts, each one rule. RACE starts the class's field: the player takes the rearmost grid entry of its vehicle in
grid order; with `own` it stands in that entry's slot and every other grid entry in its own; with `last` it stands in
the rearmost of the grid entries' slots and the other grid entries, in order, take the slots in front; with `first` it
stands in the frontmost and they take the slots behind. Each other entry is a rival with its own vehicle, color and
stage interval; one appearing on the road has no slot, and a CHASE rival passes on the road free beside the player's. TIME
ATTACK stands the player alone in the first slot of the grid its vehicle starts from, without rivals, traffic
or clock: on a LINEAR course to the class's laps, on a CIRCUIT without a lap count (`laps` null), a run without a
finish, whose finish lines count laps and never finish it ([race time and events](#race-time-and-events)); DEV's
rebuilt run stands the player alone the same way, to the plan's laps (`alonePlan`). A reference run stands the vehicle
alone in the grid's last slot, a plan of no class (`referencePlan`). The player's color, in every start, is its
entry's when the class fixes colors, otherwise the player's chosen color (the player record's color for the vehicle
when its sprite set declares it), otherwise the vehicle's default color.
Only a vehicle that stands on a grid, no longer and no wider than its form's grid body (`GRID_BODIES`: a car
6 × 2.15 m, a bike 2.4 × 0.9 m, K, 2026-12-02; [the grid](../originals/README.md#the-grid)), is a class's: series
admission refuses a class whose candidates or entries name another (its traffic may), FREE PLAY's SELECT VEHICLE offers
no other, and a plan of a class of any vehicle in another (a URL's) is refused. The F-700 of 1980 and the Cargo CF6000
of 1986 stand on no grid. RACE takes its offer's traffic, and the other starts have none.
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
once per group: the traffic role's utilization with that speed as its speed cap ([Driver roles](driving-and-contact.md#driver-roles)), so a vehicle
whose own speed cap is lower keeps its own, and without a traffic speed its own speed cap alone; curve speeds and following are any driver's. A plan with a clock needs its delivered time budgets; resolving one without them fails. A run binds the immutable
plan, its course, entries, lap target, start speed and timing references. Its entries list the player first, then the
rivals: each has a run ID (`PLAYER`, then `RIVAL_01`, `RIVAL_02`, …; an entry coming in at another joining is
another rival with its own), apart from its vehicle's catalog ID, and the race's present vehicle takes that run ID. At
resolution each entry takes its run vehicle; one without a color (a class of any vehicle's) takes one the run seed
draws among its vehicle's colors: a seeded shuffle of the colors other than the player's, reused in the same order
only after every one has been drawn, so the player's color is drawn only when its vehicle has no other. Each rival
drives its own vehicle by the rival role. Resolving a run with rivals, traffic or crossing cars requires their run
vehicles; a missing one is a `RangeError`, never the player's vehicle. A crossing whose palette its vehicle's sprite
set does not declare is refused (`RangeError`).
The start speed is a resolved run setting: every competitor spawns at its grid slot moving at it along the
road tangent. It is finite and may be negative; product runs and reference runs use 0. The run seed is a
32-bit unsigned integer that run resolution takes with the plan and checks; traffic derives from it. The
browser picks a new seed for every run assembly ([Browser](browser.md#display-and-scheduling)); reference runs use 0,
and scenarios and tests fix theirs. The race builds each
competitor's mechanics and each rival's driver from its entry's vehicle; the player's composition supplies input only.
A course need not leave every vehicle room to stop past its FINISH (K, 2026-10-24): the road's end is a course limit
across the road ([Barrier lines](driving-and-contact.md#barrier-lines)), which holds a vehicle that cannot stop before it.
A circuit FINISH is not a terminal stopping point.

A run's start begins a standing run. PAUSE/hidden-page time consumes no simulation time. GOAL or GAME OVER
stops judging and the race clock, preserving final rank and precise event time; the vehicles and traffic keep moving
([race time and events](#race-time-and-events)).
Recovery consumes simulation time and grants no crossing credit. Results are run-local.

## Route cross sections and progress

`createRouteCrossSections` gives a run's race lines in order: its Sections' checkpoints and FINISH from the entry on at
their route s, a circuit's again on each lap ([Architecture](architecture.md#route-cross-sections)). The Section a circuit's start runs before the entry places none: the first FINISH crossed after GO is no
lap, and its checkpoints none either. Every line after the (k-1)-th FINISH
through and including the k-th FINISH belongs to lap k. Reverse travel does not renumber lines. The configured final lap's FINISH,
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

## Race time and events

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
count (`READY_SECONDS`), GO on the step boundary nearest its end. Where the course has a [start
jingle](courses.md#course-sounds) a played run's standing start sounds it as READY begins, and the count, lamps and all,
begins when it has ended (K, 2026-12-31): READY is longer by the recording's own duration, sound on or off. A CHASE's
rival approaches meanwhile, and its READY is no longer. READY holds the grid, every
competitor with a slot, in place: the player's
vehicle takes the player's input, and every driver waits at full throttle, its clutch open and its engine running up
to the fuel cut as the player's does, and leaves at full throttle on GO (K, 2026-11-12): the rivals, and the player's
vehicle while its standard driver drives it (a step without the player's input), the reference runs included. A
`chase` class's run ([Series documents](#series-documents); K, 2026-11-20) holds the player alone through READY, its
input revving the engine and nothing else, and its rival, which stands on no grid, comes from behind at its top speed
(`RunMechanics.speedCap`, the steady speed on a level straight that its drivers' plans are capped at): READY's
`READY_SECONDS` after READY begins it draws level with the player, in
the middle of the wider part of the road free beside the player there; a run whose road has no room for it
there is refused before it starts. Its vehicle is made once, at that place; until it draws level the rule places it at
each step, at that speed along the road at the share across it that place lies at, whatever the road's width
(`placeVehicle`), from where it would be once the Route reaches so far back: on a road too short
behind the player it appears at the Route's start as late as that needs, and its distance (`approachGap`) is where it
would be. From the step it draws level its driver drives it from its top speed, touching
nothing before GO as no vehicle does, with nothing to keep it on the road at the first corner, and READY counts the class's `chase.seconds`, the lamps lit
through their last `READY_SECONDS`. At GO the rival joins the race's progress from where it stands, as an entry
appearing on the road does, its crossings before GO being outside race time, and every run starts at GO with the race
clock. Traffic runs from GO: none is on the road before it, in a standing start or a CHASE. The run
outcome has one owner from GO: RUNNING, then GOAL or GAME_OVER, as the clock's deadline
expires. Moving the field and deciding what
happened are separate: each running step first moves every vehicle, then takes every competitor's crossing candidates
of the step in race-time order (the player before rivals at equal times) and decides them one at a time up to the
earliest ending among the player's finish and expiry. Nothing after that ending is decided: no
crossing, lap, finish, extension, departure or appearance; race time stops at the ending, and the race
publishes the ending's race time. A step without an ending ends with departures and appearances. The player's own
crossing wins an exact tie with expiry; another competitor's crossing exactly at the deadline is not decided.

After the ending the race keeps moving the field: every present competitor advances each step with recovery and
Route loading, while race time, progress, events and judging hold, and no rival joins or parts; one that has finished
still leaves outside the live window. The player's rank is
therefore fixed at the ending: competitors unfinished at that moment rank behind a finished player. Rivals keep
their last utilization. After GOAL the player's input no longer reaches its vehicle: its vehicle's standard driver
([Driver roles](driving-and-contact.md#driver-roles)) drives it on the racing line, its way starting where
the vehicle is at the end of the step the run ended in, unless it was driving already, and plans a stop at its
station then plus the distance it stops in from its speed then (`stoppingDistance`), within any Route terminal; at a finish that
sees the player off (`seesOff`) it drives on as a finished rival does. At a finish with a `crowd`, which runs in round the player once it stands,
and at one with a `handbrake`, where it stands across the road, everyone behind the player stops 30 m short of the player's stop, out of the camera's sight. After GAME OVER the player's throttle is released: its steering and brake still
apply and the vehicle coasts.

The race and clock publish facts only, never display text or display durations. The race exposes one run status (WAITING
and READY from the start phase, then RUNNING, GOAL or GAME_OVER from the run outcome)
and the countdown to GO: the seconds until GO (3 while WAITING, 0 from GO) and the signal lamps lit: one as READY begins
and one more each second (1, 2, 3), none while WAITING or from GO, which the product HUD draws; the clock exposes race
time, the deadline in race time (null without a time limit) and the last extension: its awarded amount and the race time
of the checkpoint that earned it. The race exposes each competitor's progress (route s, accepted finish count, status
and next race line), finish time and, on a CIRCUIT, the race time its current lap began, its latest lap and its best lap
(its fastest complete lap); the laps are null until it completes one. A lap runs from GO (for a competitor on the grid)
or from a FINISH line crossing to the next FINISH line crossing, both at their event times; a competitor that appeared
on the road completes its first lap at its second FINISH line crossing. The race also exposes the Route, the lap count
and the course type. One race function gives a competitor's clock: its finish time, else race time. The race also
publishes the player's standing, its rank among the competitors present by `rankRaceProgress` and their count, which
every display reads; and, when the
only present rival takes part in a stage interval holding the player's stage (one rival per stage), that rival's
progress less the player's, positive while it is ahead. The race time of every race line crossed is its event's. The run's other identities already
exist: the compiled course's build identity and the run vehicle's identity (`runVehicleSha256`), which time budgets also
carry. The race also counts simulation seconds, every advanced fixed step (READY and after the ending included), the
time base for displays timed across the ending, and stamps each competitor observation's latest shift with it. The shell
derives the HUD and RESULT from these facts ([Browser](browser.md#hud)).

Stages count race gates: the player's stage is one more than the race gates (checkpoints and FINISH lines) the player
has crossed since GO, continuing across laps and counted by number whichever branch the route takes. Stage k runs from
the (k−1)-th gate to the k-th; stage 1 runs from GO to the first gate. The HUD's
SECTION is that stage's number in its lap, from 1 again each lap, and stays the last at the run's finish. A competitor whose entry has a stage interval
is present in the run until the player has crossed its last stage's closing gate and the competitor is out of view:
behind the camera, or farther from it than the farthest rendered depth, both read from the camera window in the Route
runtime's loading coverage, or until it leaves by a road not taken. Leaving is final. A competitor whose stages name a
fork to leave at, the `fork`-th parting of its last stage (K,
2026-12-20), leaves there, whichever of it and the player passes there first (K, 2026-12-07); one naming none drives
through its last stage. When the player passes first, the competitor, behind it, leaves the run in that step wherever
it is. When it comes first (K, 2026-12-02): once it is in the Section that ends at the parting, with the parting
within its driver's lookahead (480 m), it keeps the lane of that Section where the road not taken's middle begins (of the
lanes at the Section's end there for its vehicle, `roomy`, on the side not taken of their middle, the nearest to it:
on a narrow road the outer one) as traffic keeps its lane, its lane held to the parting (`until`: where it ends beyond
is not its concern). At the parting, still on the side taken of the road's middle, it leaves the run there; otherwise
it leaves its physics and goes on along the road not taken's middle, halfway between its outermost edges, its lateral off the
middle at the parting closing evenly to none at that road's end, at the speed it had there, heading along its way
(`placeVehicle`: placed on the plan and profile, no tire, recovery or powertrain law), out of every driver's sight and
of contact but with the objects it knocks down (K, 2026-12-31), and leaves when that road ends (where its first edge ends) or when it is out of view,
whichever is first. Whether it leaves is decided in the step the parting lies between where it or the player was and is,
the event and the leaving together, however late it appeared or little of the way to that lane it had gone. Its edges are the Boundaries the parting names (`roadNotTaken`, [Section
gates](courses.md#section-gates-and-run-settings)). Reaching a fork is an
event of its own, apart from leaving (K, 2026-12-08): a competitor with a stage interval reaches each fork ahead of it
while it is present, a parting, once, in the step in which it or the player first
passes there (the parting's station, as leaving reads it), `ahead` where it does (in one step, also where the player
has passed too but it stands at or beyond the player); a stage ending at the GOAL has none. Whether it leaves there is
its `stages`' alone: at the fork they name it leaves as above (`leaves`), at any other it drives on. The race
publishes each step's joins and forks, in order (`presenceEvents`).

A run's places are resolved one way, for content compilation and the race alike (`course-run.ts`). A run's Route starts in the start's Section (the entry, or a circuit's Section returning to it). Route
station s lies in stage 1 + the number of the run's race lines at or before it (`stageAt`; a circuit's Section run
before its entry places none, so a lap's first stage begins at its FINISH line). A fork is a Section that begins at a
`parting`, in the stage its start lies in. The plan
settles these places as route stations (`placeOnRun`), and the race reads them alone: where a competitor appears and
the parting it leaves at (`leavesAt`) never depend on how the run went. An
appearance's place (`appearancePlace`) lies on the first occurrence of its Section that begins in the entry's first
stage, on its lane, where that lane first has room for the entry's vehicle (`roomy` for its footprint) `at` metres or
more into the Section and before its end, short of that stage's next race line; on a circuit that occurrence may be a
later lap's. `at` lies within its Section, from its start up to its end, which is the next Section's (as at a seam): one
outside it, or any in a Section of no length, has no place and is refused.

On a circuit a rival's station names its place on the lap where it lies nearest the player, never more than half a lap
away, so one a lap ahead or behind is seen, avoided, hit and drawn as any other; how far it has come, lap after lap, is
its progress alone (route s), by which it is ranked, paced and timed. A circuit's lap is no shorter than the live
window (`COURSE_DOCUMENT_LIMITS.lapMeters`), so only one running as a point is ever moved to another lap.

At every step a rival stands in one of these ways; what follows and what is above say when it goes on:

| It stands          | Its vehicle                                       | It goes on to                                                                                                       |
| ------------------ | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Waiting            | None                                              | Driving, where it appears; gone, once it or the player has come to where its part ends; a CHASE rival, coming       |
| Coming (CHASE)     | Placed along the road                             | Driving, in the step it draws level with the player                                                                 |
| Driving, a vehicle | Its own mechanics and driver                      | A point, outside the live window; the road not taken or gone, at its fork; gone, out of view after its last stage   |
| Driving, a point   | Placed on its line; no contact, no driver's sight | A vehicle, at the live window's end with room for it; gone, once finished; the road not taken or gone, as a vehicle |
| Road not taken     | Placed on that road; knocks objects down alone    | Gone, at that road's end or out of view                                                                             |
| Gone               | None                                              | Nothing: it is final                                                                                                |

A rival drives its vehicle only inside the live window ([Traffic](driving-and-contact.md#traffic); K, 2026-12-16). Outside it, at the start of a step, it runs as a point: in each step it
moves along the Route at the speed its driver's plan asks for where it is (its pace's utilization, its speed cap, no
acceleration limit), on its driver's line, placed as one going on along a road not taken's picture is
(`placeVehicle`), out of contact and of every driver's sight, with no recovery or safety net. It plans no stop at the
Route's end, since its finish takes it out of the run before that. Its progress, crossings,
rank, pace, forks and leaving read its route station as ever. Having no contact, it goes among no vehicles: it comes no
farther than the window's end, so the window, and with it all the view shows, holds vehicles alone. There it enters as it
goes, at the point's place, lateral and speed, unless that overlaps another vehicle's footprint, one on its way holds
its plan back, it could not keep behind one ahead on its way, or a driver behind could not keep behind it; then it
drives its vehicle. Until it can enter it waits at the window's end, going along with it (it never goes backward: after a
recovery of the player it stands until the end has come to it), and tries again at every step; it never leaves for it. Over the window's end, either way, it is made
anew from its place and speed, as traffic is where it appears (`createVehicleActor`), its driver with it: an explosion,
its protection, a gear or a driver's memory ends there, and the point goes along its driver's line. One
going on along a picture, and a CHASE rival until it draws level with the player, keep their own placing. A competitor
that is not present is not moved, ranked, observed, drawn or voiced; the race exposes each
competitor's presence and the player's stage. A competitor appearing on the road (K, 2026-12-07: where a road comes in;
K, 2026-12-21: where the road's lane first holds it) appears, in the entry's first stage, at its place
(`appearancePlace`, above): in the first step it can once the player is its `offset` behind that place, at the player's
route station plus its `offset`, ahead or behind it, on that lane (along its lane line), moving at the player's speed
then and `APPEARANCE_CLOSING` (8 m/s, the same for every appearance) more, no faster than its driver plans to pass there, and awaits only the race gates after that
station. An appearance reads the drivers' sightings, refreshed as the vehicles stand when it is decided, and the
drivers' rules ([Drivers](driving-and-contact.md#drivers)): the appearing vehicle, at its lane's centre, in line with the road and at that
speed, is one ahead to those behind it. A rival appearing on the road drivers drive takes the racing line from its
lane's centre ([The way](driving-and-contact.md#the-way)); one appearing on another road, a road coming in, keeps its lane as traffic does
until that lane is a lane of the road drivers drive, and then takes the racing line from where it is (the racing line's
edge margin is that road's, which a road coming in lies beyond). It waits for a later step while its lane there leaves
its vehicle no room (narrower than its footprint: a road coming in widens its lanes from nothing) or its lane line is on the way over to
another lane, between the two, while its place is
not clear (as traffic's, [Traffic](driving-and-contact.md#traffic)) or overlaps another vehicle's footprint, or while a driver behind whose
way comes to where it is could not keep behind it (one moving backward can): its speed now is above the one its plan may
have now before the end the appearing vehicle makes of it, as any it met on its way would ([Drivers](driving-and-contact.md#drivers)). The
player avoids it, so it holds no appearance back, however close. One still waiting never comes
once the player, or the place it would appear at, has come to where its part ends: the parting it leaves at, else its
last stage's closing gate.

Ranking is one race-layer function (`rankRaceProgress`). Finished actors rank first by finish time. Unfinished
actors rank by descending progress, which includes lap separation. Equal finish times or equal unfinished stations
share a rank. Rival positions and audio observations already use the same route coordinates as the player. Rankings count the
competitors present and those who left the run finished: a rival that has finished drives on while it is inside the live
window, and outside it leaves the run, its result alone kept, so the road held about the field ends with its race.

## Reference times and clock

The authoring core owns reference generation, its policy and report-to-budget admission
([`reference-run.ts`](../../tools/authoring/reference-run.ts), [`procedure.ts`](../../tools/authoring/procedure.ts)); `npm run measure` runs it. The product
reads completed racing lines and time budgets and owns live run driving policy.
The measurement tool's continuous reference runs are each a RACE of a class of its own, the vehicle alone without
rivals, traffic or clock, from the last slot of the grid its vehicle starts from: product physics and finite routes/laps, with the
standard driver alone, waiting at full throttle through READY, and no clock. It drives by its own plan along the
racing line (`racingLineLane`), without the race's sightings of other vehicles and standing objects, so that a run's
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
results, and one identity: the SHA-256 of the record's JSON ([procedure](../../tools/authoring/procedure.ts)), as the course
compiler's record is part of a course build identity. A code change that changes a procedure's results raises that
procedure's version. The reference run (`REFERENCE_RUN`,
`superoutride.reference-driving`) records the race's fixed step, the run seed and the driver policy
`PLANNED_DRIVER` the standard driver drives by (its utilization is the driving definition's, part of each vehicle's
digest). The lines it drives are an input of their own, held by their identity, not by the procedure that solved
them. Authored values belong to the per-vehicle digest, so editing one vehicle does not invalidate unchanged
vehicles' products. The saved measured products, report admission and the traces (`superoutride.reference-run`)
record these identities as `procedureSha256`; the reference run's record is in its trace
(`npm run measure -- trace`). For a budget state, reference duration is the maximum upcoming interval among
continuous histories sharing that state and its legal next checkpoint/finish alternatives.

```text
budgetMs(state) = ceil(1000*timeMargin(class, lap)*referenceSeconds(state))
```

Reference times are keyed by course, vehicle and route state, and time budgets by class as well, through its margin.
Each delivered reference-times file (`superoutride.course-reference-times`: `courseBuildSha256`,
`vehicleSha256`, `initialSeconds` and `after`, in seconds before any margin) belongs to one course and vehicle
(`<course>/<vehicle>`), and each of its values belongs to one route state, a gate and lap. A value is the longest legal
upcoming interval from that state along the course's route. A timed run admits its course's file for its vehicle
(`readCourseTimeBudgets`) and derives each budget
with its class's margin on the lap the interval is driven on as above, so every class running that course and vehicle reads the same file.

The margin and duration are positive finite values. START receives the initial budget. Each newly
earned non-finish checkpoint adds the next budget once, carrying unused time without a cap. FINISH
adds none. Precise event times determine ordering; awarded budgets alone round to integer milliseconds.
All consecutive gates crossed in one step retain their race times. Earlier expiry ends the
run; a valid checkpoint or FINISH wins an exact expiry tie ([race time and events](#race-time-and-events)). Rejected late crossings earn no line or lap credit.

## Measured products

The measurement tool (`npm run measure`, [Development](../guide/development.md#course-commands)) saves the measured products
under `content/measured/` in the saved JSON layout; nothing else writes them, and they hold no run traces. Each course a class with a clock
runs has `content/measured/reference-times/<course>.json`, and every course has its [racing lines](#racing-lines), `content/measured/racing-lines/<course>.json`.
The catalog's engine loudness, `content/measured/engine-loudness/default.json`, is the one measured product of no course; its
procedure, format and identities are [Audio](audio.md#engine-loudness)'s.

A reference run depends on the course, the vehicle and the procedure alone: it drives the course's `maxLaps` and a
Run reads the laps it runs, so no series or class value enters it, and classes running the same course and
vehicle share one measurement. It starts, alone, from the last slot of the grid its vehicle starts from: a bike's from
the course's bike grid, when it has one. A class whose player could start from the other grid (a bike candidate in a
field with a car, on a course with a bike grid) would need a second measurement, so series admission refuses it and the
grid needs no place in the identities. A class whose player starts from another slot shares that measurement until a
reference run starts from its class's player's slot ([Series values](../NEXT.md#series-values)). Reference times
(`superoutride.reference-times`) have `courseBuildSha256`, `procedureSha256` (the reference run's identity),
`racingLinesSha256` (the identity of the racing lines its runs drove: the `dataDigest` of the saved lines' `spacing`
and `lines`, each Section's laterals, and not of their timing vehicles' seconds or chosen weight, so lines of another
shape make the times stale and the lines timed again do not; `racingLinesSha256`), `crossings` and `vehicles`: one entry per vehicle some class runs on the course, each once, in catalog order. An entry
has `vehicleId`, `vehicleSha256`, `initialSeconds` (from START to the first gate), `after` (for
each budget landmark in the course's order, `[gate, seconds]` with the interval to the next gate on each lap, as a time
reference times' `after`). The
times are seconds before any class margin, as the reference runs measured them, and are delivered so; only a
Run's budget rounds, once, after its margin is applied.

Each measured product holds the identities of what its measurement reads, and is current while they equal the current
ones, whatever else changed: racing lines their course, procedure and timing vehicles; reference times their course,
procedure, the racing lines their runs drove, the crossing cars' vehicles and each vehicle; the engine loudness its
procedure and each vehicle's inputs ([Audio](audio.md#engine-loudness)). A record compares a course's and a vehicle's
run identities, and a build its files' digests: three questions, each answered by its own identities.

One plan ([`planMeasurement`](../../tools/authoring/measurement-plan.ts)) gives each saved file one answer with its reason,
the first field that is not current:

| Answer    | When                                                                                                      |
| --------- | --------------------------------------------------------------------------------------------------------- |
| `keep`    | It is exactly the file its current values are saved as                                                    |
| `rebuild` | Every value it should hold is current, but it holds more, in another order or in another form             |
| `measure` | It is absent, is not JSON, or something in it is malformed or not current: named vehicles, or lines whole |
| `remove`  | Nothing measured owns it                                                                                  |

The reference times and the engine loudness are read alike: the file's own identities first, then each vehicle's entry
alone, so what is wrong with one entry measures that vehicle and no other, and a vehicle with two entries has none. A
saved time or loudness is compared with the one measured only when its entry reads as one. Which vehicles time each course's lines and which run its reference times is one table of all courses
(`measuringVehicles`). Reference times are judged by the lines their runs will drive, so where lines are to be solved
again their times are to be measured until the lines are solved. A plan writes nothing and measures nothing of its own:
the measurement tool gives it what solves the lines, which it calls where it measures them, so one plan, reading each
saved file once, answers for every product.

Builds take only what the plan keeps (`deliverableProducts`, [`deliverContent`](../../tools/authoring/compile-content.ts)) and derive the
delivered racing lines, reference times and schedules from it, each once; every other saved product fails the build
with a `measurement_stale` diagnostic of the plan's field and reason, naming `npm run measure -- generate`. Changing a class's `timeMargin` changes only the series document
and needs no measurement. Tools that produce the measured products, or need none, compile the content short of
them (`compileContent`), and a measurement job only what a run of its courses reads (`compileRunInputs`), from the
very files the plan read: one changed since ends the measurement.

Measurement is reproducible within one JavaScript engine. `Math.sin` and `Math.cos` differ between engines in their
last bits, so the Node tool alone measures.

## Racing lines

A course's racing lines are a lateral `l(s)` for each Section, over the whole Section ([`racing-line.ts`](../../tools/authoring/racing-line.ts)). Every vehicle drives the same lines. They depend on the
course and on the vehicles that time them, every vehicle a class of a series with its own lines (`racingLines: own`)
runs on the course (`measuringVehicles`). A series that borrows them times none (K, 2026-12-02): its vehicles'
reference runs drive the lines the course's own series time. A course no class of such a series runs is timed by no
vehicle (K, 2026-10-23): its lines are the minimum-curvature lines, the only ones solved.

- **Shape.** For a length weight `λ` they minimise `J_λ = Σ m κ² + λ Σ len`. The first sum is the squared path
  curvature, measured as the planned driver reads a smooth path's curvature ([Drivers](driving-and-contact.md#drivers)): at each station the
  heading change from the chord before it to the chord after it, between the world points of the line's laterals, over
  the two chords' mean length `m`, which also weights it. The second is the lines' length, the sum of their chords.
- **Flight.** A vehicle in the air cannot turn, so the lines run straight where the timing vehicles fly: a curvature
  term beside a flown chord weighs 100 times over (`flightWeight`, an author value: the lines are straight there as
  nearly as the bounds leave room). What is flown is read once, before the first solve, from each timing vehicle's own
  speed plan along the lanes' centres (`flownChords`): the vehicle leaves the road where the road falls away from the arc
  gravity gives it at its planned speed, and flies that arc until the road comes up to it again. The stretch begins a
  driver's response (`responseSeconds`) before the vehicle leaves, when it must already point where it will land.
- **Choice of `λ`.** The lines are solved for each length weight of the procedure in turn, ascending from 0 (the
  minimum-curvature lines), each from the lines of the one before: 0 and four weights to a decade from 10⁻⁵ to 10⁻¹
  per square metre. These are author values: the length term weighs as much as the squared curvature of a turn of
  radius `1/√λ`, from 316 m, gentler than any turn that limits speed, to 3.2 m, tighter than any road, where the lines
  are all but the shortest. Each solution is timed by each timing vehicle's standard driver (the planned driver at the
  standard utilization, 0.90): its own speed plan along the lines, stepping from each node of the plan to the next at
  the speeds the plan allows (`plannedLineSeconds`, the plan's forward and backward passes, no second speed model),
  from rest at the last slot of the vehicle's grid. The plan is timed at the race's own lines of a run of two laps on
  a CIRCUIT and one elsewhere (`createRouteCrossSections`, so a start before the line crosses none until the line
  ends its first lap), and its time is that run's last lap as the race times a lap: from the FINISH line ending the
  lap before (from rest, on a run of one lap) to the completing FINISH. The weight whose summed time is least is
  chosen, the smaller on a tie.
- **Bounds.** The lines are solved for a vehicle 2 m wide on every course (K's constant, 2026-10-26): a line keeps
  half of it plus 0.3 m (1.3 m) from the edges of the road it drives and half of it plus 0.5 m (1.5 m) from a fixed
  body's footprint, on that road or beside it, so a body moved a little moves the bounds as little. That road is the one the line's lane belongs to: the lane
  its Link leaves by (the centre lane at a terminal), or the road nearest that lane's centre where the lane has no
  width.
  A line runs straight from one station to the next, so a body between two stations bounds both, across a seam too. The
  bodies there leave gaps across the road, between its edges and their footprints. Of every way through the gaps that
  keep the margins, a line takes the one that swerves least from its lane's centre: the sum, from station to station, of
  the change in how far the gap's nearest lateral lies from that centre. So its gap holds the lane where the bodies
  leave it clear, however wide the road beyond them, unless coming back to it between two bodies swerves more, and
  bodies on the lane are passed on one side together. The lines meeting at a seam take one gap there, the nearest to
  the lane of the Section it begins. Where no gap keeps its margins, the widest within them bounds the line to the
  middle between them; a road the bodies close fails the solve, and so, told apart, does a road of no width. A movable
  object is knocked aside and bounds no line.
- **Continuity.** Every seam has one lateral that the lines ending there and the lines beginning there share, in each
  Link's frame (its cut lane's centre on the next Section's centre lane's centre), and a CIRCUIT closes on itself.
  Curvature terms span each seam, so the slope carries across it; each Section's plan coordinates are its own frame, so
  a seam's term reads the next Section's points through the Link's rigid motion.
- **Solve.** The lines of the whole course graph are one sparse problem over the laterals at the schedule stations,
  solved from their lanes' centres.
  Each pass linearises every term's residual `√m κ` at the current laterals (a point moves along its plan normal as its
  lateral changes) and solves the resulting box-constrained quadratic by a primal–dual interior-point method; each
  Newton step eliminates every line's inner laterals, a band of width two, leaving a small dense system over the laterals
  at and beside seams. Each chord's length enters the quadratic to second order: it is convex in the laterals, so its
  model adds a constant gradient and a positive semidefinite term on the chord's two laterals, within the band. The
  laterals then move toward that solution by the longest step of 1, 1/2, 1/4, … (at most 20 halvings) that lowers
  `J_λ`. Lines one of which turns by a right angle or more at a station total infinity, so no step leads to them: a
  line doubling back across a wide road turns seldom over long chords, and would sum to less than a smooth one. The
  passes, at most 50, stop once one moves no lateral by more than the saved resolution (1 mm), or once no step lowers
  the total: they have converged. Lines at the most passes, or at the most iterations of one, are the best found, and
  the solution says at which weights. Two samples standing at one point, a line turning back from its first step, or a
  system whose matrix is not positive and finite, have no solution: the measurement stops, naming the course, the
  weight and the pass. The result is deterministic in Node.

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

The saved product (`superoutride.racing-line`) has `courseBuildSha256`, `procedureSha256` (the racing line
procedure's identity, whose record holds the vehicle width and clearances, the length weights, the flight weight and the timing driver), `spacing` (the schedule spacing, 5 m), `lengthWeight` (the `λ` chosen), `vehicles`
(each timing vehicle in catalog order: its `vehicleId`, `vehicleSha256`, `seconds` on the lines and
`minimumCurvatureSeconds` on the lines of `λ = 0`, to the millisecond, so the product records what the choice gained)
and `lines`: for each Section in course order, its `section` and `laterals`, one at each of the Section's schedule
stations (every 5 m from its start, then its end), rounded to the millimetre. It is delivered as saved
(`racing-line`, by course ID). Admission (`readRacingLines`) checks the course identity, the spacing and one line of
the right length for every Section, and the shape of `lengthWeight` and `vehicles`. The measurement tool's lines just
solved and the lines saved are admitted by one more rule alike: they pass through no fixed body of the course (their
centre; the clearances are the solve's). The measurement plan also checks the procedure identity and that `vehicles` are
the timing vehicles with their current identities, and a build delivers only what it keeps. Reference runs drive the lines, so the measurement tool measures a
course's reference times again whenever it solves its lines again. The admitted lines read a Section's lateral at a
native station, interpolated linearly between stations. A run admits its course's lines with its other measured
products; rivals, reference runs and the player's run driver drive them ([Drivers](driving-and-contact.md#drivers)).
