# CHASE H.Q. and Turbo OutRun vehicle selections, the RX-7 Turbo II of 1987 and OUT RUN's traffic cars

This ledger owns ten of the fourteen additional vehicle definitions selected from the supplied arcade-vehicle
report, and the [Mazda RX-7 Turbo II of 1987](#mazda-rx-7-turbo-ii-of-1987-sources-versus-authored), and OUT RUN's
traffic cars, the [Volkswagen Beetle 1500 of 1968](#volkswagen-beetle-1500-of-1968-sources-versus-authored), the
[Ford F-150 of 1975](#ford-f-150-of-1975-sources-versus-authored), the
[Chevrolet Corvette Stingray of 1970](#chevrolet-corvette-stingray-of-1970-sources-versus-authored), the
[Ford F-700 of 1980](#ford-f-700-of-1980-sources-versus-authored), the
[BMW 325i Convertible of 1987](#bmw-325i-convertible-of-1987-sources-versus-authored), the
[Ford Econoline E-150 of 1983](#ford-econoline-e-150-of-1983-sources-versus-authored), the
[Ford Cargo CF6000 of 1986](#ford-cargo-cf6000-of-1986-sources-versus-authored), the
[Suzuki SJ 410 Pick-up of 1983](#suzuki-sj-410-pick-up-of-1983-sources-versus-authored) and the
[Mercedes-Benz 240D of 1977](#mercedes-benz-240d-of-1977-sources-versus-authored), the
[Jeep Wrangler of 1987](#jeep-wrangler-of-1987-sources-versus-authored), for TURBO OUTRUN's, ENDURO RACER's and TOP
SPEED's traffic, the [Ford LTD Country Squire of 1979](#ford-ltd-country-squire-of-1979-sources-versus-authored), for
TOP SPEED's and CHASE H.Q.'s traffic, the
[Toyota Supra Turbo of 1987](#toyota-supra-turbo-of-1987-sources-versus-authored), for TOP SPEED's traffic, the
[Nissan 300ZX Turbo of 1984](#nissan-300zx-turbo-of-1984-sources-versus-authored), for TOP SPEED's traffic, and
[its police car](#the-police-300zx-turbo-of-1984), and the
[Cadillac Sedan deVille of 1980](#cadillac-sedan-deville-of-1980-sources-versus-authored) and
[its police car](#the-police-sedan-deville-of-1980) and the
[Pontiac Firebird Trans Am of 1979](#pontiac-firebird-trans-am-of-1979-sources-versus-authored), which no series runs
yet, the [BMW M3 of 1987](#bmw-m3-of-1987-sources-versus-authored), for OUTRUN's traffic on the racing line, the
[Aston Martin V8 Vantage of 1987](#aston-martin-v8-vantage-of-1987-sources-versus-authored), which no series runs yet,
and the
[Morris 850 of 1960](#morris-850-of-1960-sources-versus-authored), for TURBO OUTRUN's traffic, authored by its
conventions.
The F40 among the fourteen is now [the 1988 European car](#ferrari-f40-of-1988-sources-versus-authored), and the
two Novas [the 1975 Nova 4-Door Sedan](#chevrolet-nova-of-1975-sources-versus-authored) and
[its police car](#the-police-nova-of-1975).
It records the chosen real-car specification, the limits of the evidence, the provisional authoring inputs and
validation. Shared physics, images, sound and selection behavior retain their existing owners.

The 1989 Corvette C4 has been removed, the 1984 car taking its place on TURBO OUTRUN's racing line (C4R-2, K
2026-12-01); the 1989 Porsche 930 has been removed, the 1986 car taking its place (MF-6c, K 2026-11-22).
The 1977 Nova 250 and police Nova have been removed, the 1975 Nova 4-Door Sedan and its police car taking their places
(NV-1, NV-2, K 2026-11-26).
The early-1964 Austin Mini 850 has been removed, the Morris 850 of 1960 taking its place in TURBO OUTRUN's traffic
(M850-3, K 2026-11-30). The 1995 Wrangler S YJ has been removed, the Wrangler of 1987 taking its place in TURBO
OUTRUN's and ENDURO RACER's traffic (YJ-3, K 2026-11-30). The 1980 Toyota pickup has been removed, no series running it
(ZT-4, K 2026-12-01). The 1984 928 S has been removed, OUT RUN's traffic no longer running it (TF-3b, K
2026-11-24, 2026-11-30 and 2026-12-01); the ten others remain. The 1984 300ZX 2+2 and its police car have been removed, the 1984 300ZX Turbo and its police car taking their places (ZT-3, K 2026-12-01).
The unidentified box truck is deferred. These fourteen additions bring the selectable catalog from 21 to 35.
They enter existing FREE PLAY car/all pools through catalog membership; no course, series, traffic policy,
pursuit behavior, HUD, gear label or physics mechanism is added. They use ordinary contact and recovery.

**These are provisional vehicle reconstructions, not fourteen fully verified factory simulations.** Published
power and dimension anchors are used where identified below; several gear ratios, masses and much of the
geometry and acoustics still require better primary evidence. The [numeric ledger](chase-turbo-vehicles/numeric-ledger.csv)
is the source record of the ten vehicles it names (the 928 S4, Turbo Esprit, Countach, 911 Turbo 3.3, GTO, F40, 959,
Corvette C4 and the two Novas; each later vehicle's evidence is its own section): for each numerical mechanics and
sound input but the exhaust's diameter and tubes ([Audio](audio.md#observations-and-engine-sounds)), its
classification, source and basis. The value adopted is the vehicle definition's alone. Do not interpret a precise
decimal as measurement precision.

## Fixed identities

| Runtime ID                 | Chosen specification                               | Engine / transmission                                           | Appearance anchor                                                       |
| -------------------------- | -------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------- |
| PORSCHE_928_S4_1987        | 1987 MY US 928 S4                                  | M28.41, 4957 cc DOHC 32-valve V8; G28.13 5MT                    | Black, later bumpers, large rear lamps and raised spoiler               |
| TURBO_ESPRIT_1984          | 1984 UK Turbo Esprit, Type 82                      | 910 low-compression 2174 cc carburetted turbo four; Citroen 5MT | White Giugiaro wedge, rear louvers; not the Stevens X180                |
| COUNTACH_5000_QV_1985      | 1985 European carburetted 5000 Quattrovalvole      | 5167 cc DOHC 48-valve V12; 5MT                                  | Yellow, rear wing and wide rear tires; not the 25th Anniversary body    |
| 911_TURBO_3_3_1986         | 1986 MY European 911 Turbo 3.3 Coupe               | 3299 cc air-cooled turbo flat six (930/66, 300 PS); 4MT         | Silver metallic, round headlights, wide rear fenders, black-rimmed tray |
| FERRARI_GTO_1984           | 1984 European GTO, Tipo F114                       | F114B, 2855.08 cc twin-turbo flat-plane V8; 5MT                 | Rosso Corsa or H.Q. BLUE, K's model; paired round rear lamps            |
| FERRARI_F40_1988           | 1988 European F40, non-catalyst, fixed ride height | F120-family 2936.25 cc twin-turbo flat-plane V8; 5MT            | Red, high fixed wing, round rear lamps, three exhaust outlets           |
| PORSCHE_959_1987           | 1987 European 959 Komfort, left-hand drive         | 2849 cc twin-turbo flat six; G59.01 G+5 MT, AWD                 | White, covered oval lamps and integrated rear wing                      |
| CORVETTE_C4_1984           | 1984 MY US Base Coupe, 1YY07                       | L83 5733 cc Cross-Fire V8; Doug Nash 4+3                        | Red, K's model; four round rear lamps, no high-mounted stop lamp        |
| CHEVROLET_NOVA_1975        | 1975 MY US Nova 4-Door Sedan, 1XX69                | LM1 5735 cc OHV V8, 4-bbl; Turbo Hydra-Matic, 3.08 axle         | Red, K's model; four-door body, chrome bumpers, no plates or badges     |
| CHEVROLET_NOVA_POLICE_1975 | The Nova of 1975 as a police car (1XX69, not 9C1)  | The Nova of 1975's, the same file's values                      | Black and white, K's model; door stars, a roof lamp                     |

The supplied report's year choices are selections, not new identifications of the arcade sprites. In particular, The
Countach's 1985 is K's choice (2026-11-22), not a claim about the arcade original; the GTO's 1984, its debut year, is
K's choice (2026-11-22) likewise. The F40 is K's 1988 choice. The 1984 C4 intentionally
substitutes a production-volume choice for an arcade appearance that may be 1986 or later. It drives TURBO OUTRUN's
racing line, in the 1989 C4's place (C4R-1, K 2026-12-01). No annual production count is
asserted by these runtime definitions.

K takes CHASE H.Q.'s rival for the Lotus Turbo Esprit of 1984, United Kingdom, Type 82 (K, 2026-11-22);
nothing here claims the original says so.

K takes the car chased in CHASE H.Q.'s second stage for the Lamborghini Countach 5000 QV of 1985, Europe
(K, 2026-11-23); nothing here claims the original says so.

K takes the car chased in CHASE H.Q.'s fourth stage for the Ferrari GTO of 1984, Europe
(K, 2026-11-23); nothing here claims the original says so.

Except the 959's, the 928 S4's, the F40's, the Turbo Esprit's, the Countach's, the 911 Turbo 3.3's, the GTO's and the
two Novas of 1975's, the four palettes are game colors, without verified period paint codes; the police car's four
liveries are K's, not claims of any department's colors. The stock-named palette key means the default game palette.
The GTO has two colors: ROSSO CORSA, the real car's, and H.Q. BLUE, the arcade original's blue, which is not a factory
color ([item 18](#evidence-actually-consulted)).

## Representation within the current model

- The C4 has the four base ratios of the 4+3 gearbox and, above them, fourth gear with overdrive (0.67) as a fifth
  gear the driver chooses, shown 1–4 and `o` by its listing's gear names. In the car the computer engages the
  overdrive when cruising and never at full throttle; a gear the driver chooses is a game's choice (K, 2026-12-02).
  The overdrives of second and third (1.28, 0.89), which lie between the base gears, are not represented.
- The 959's G position and five road gears are six ordinary forward gears, shown G and 1–5 by its listing's gear
  names ([below](#porsche-959-of-1987-sources-versus-authored)). Its front drive fraction is a fixed provisional 0.4.
  Dynamic PSK distribution, ride-height control and a separate low-range control are absent.
- Existing automatic shifts and launch assistance operate all these manually geared source vehicles. They
  are game behavior, not evidence that the original cars had automatic transmissions or modern traction aids.
- Wings and spoilers are visual geometry only. Turbo engines use steady full-throttle torque envelopes;
  boost transients, downforce, clutch simulation and new control displays are outside this vehicle addition.
- The police Nova's roof lamp is part of its pictures. It does not introduce flashing, sirens or pursuit AI.

## Numerical conventions and remaining uncertainty

Each run has one fixed 75 kg driver and no passengers or cargo. Published curb/ready masses are used as
qualified below; fuel and fluids already in those masses are not added again. For the GTO only,
Ferrari's dry mass is converted using 120 L fuel at an estimated 0.75 kg/L plus 15 kg of other fluids,
then the driver. The F40's 1,235 kg is K's base ([below](#ferrari-f40-of-1988-sources-versus-authored)). Consumption and changing fuel mass are not simulated.

Mass bases before the driver are S4 1590, Esprit 1220, Countach 1490, 930 1335, GTO 1265,
F40 1235, 959 Komfort 1600 (K's, [below](#porsche-959-of-1987-sources-versus-authored)), C4 1435 and the two Novas of 1975 1616 kg.
S4 is a factory-table curb anchor; C4 is the 1984 catalogue's curb weight with the manual
([below](#chevrolet-corvette-of-1984-sources-versus-authored)). Other non-Ferrari masses remain estimates or uncertain secondary-market
interpretations. They must not be relabelled as verified dry weights.

The five-point engine curve holds the adopted maximum-torque anchor at point 2 and maximum-power anchor
at point 3. Torque at rated power is `kW * 1000 / (rpm * 2*pi/60)`. Intermediate, idle and post-power points
are engineering estimates, not a recovered dynamometer trace. The descending last segment is chosen so the
piecewise-linear curve's maximum power remains at the stated power RPM. Mechanical horsepower uses
0.7457 kW/hp; metric horsepower uses 0.73549875 kW/PS; pound-foot uses 1.355817948 Nm/lb-ft.

Loaded axle distances use an estimated rear mass fraction times wheelbase for the front distance, and its
complement for the rear. Yaw/pitch inertia use the uniform-box estimates `mass*(length²+width²)/12` and
`mass*(length²+height²)/12`. CG heights, loaded tire radii and effective wheel inertias are provisional;
wheel inertias are `25*rFront²` and `27*rRear²`, rounded to 0.001 kg m². These include an assumed rotating
assembly and are not tire-only measured values. Aero uses `quadraticDrag = 0.5*1.225*CdA`, with estimated
CdA, including the Countach's chosen wing configuration. There is no separate aerodynamic lift input.

Suspension retains the existing provisional 1.5 Hz, 0.4 damping ratio and 0.3 m travel values. Brake capacities
are game calibration: total nominal brake force is loaded mass times 11.5 m/s², split 65% front/35% rear,
converted to station torque by its rolling radius and rounded to 25 Nm. Actual braking remains subject to the
unchanged tire, load and protection rules. This is not a reconstruction of period hydraulic brake pressure,
ABS, spring rates, bump travel, tire temperature, handling limits or stopping-distance tests.

The Esprit's ratios are Autocar's road-test tables, and the Countach's the period catalogue's (below). The F40 uses gear pairs 2.769/1.722/1.227/0.963/0.767 and the European effective final reduction
`(30/11)*(28/21)`; the transfer reduction is folded into the existing single final-drive field. The GTO manual's
published ratios already include its transfer gears and therefore must not receive that factor a second time.
The S4's final reduction is the US 2.20. Its gears are the 1987 US G28/13's
4.067/2.714/1.934/1.463/1.000 ([below](#porsche-928-s4-of-1987-sources-versus-authored)), which already include the
gearbox's 33/21 countershaft pair and must not receive it again. The 959's six ratios are its G59.01's tooth counts as the stage auditor read them
([below](#porsche-959-of-1987-sources-versus-authored)). The two Novas of 1975's three ratios and axle are GM's
([below](#chevrolet-nova-of-1975-sources-versus-authored)).

## Evidence actually consulted

Accessed 2026-10-23 UTC. Search snippets, blocked URLs and unread manuals are not treated as source verification.
The numeric ledger distinguishes `source verified`, `calculated`, `engineering estimate` and `game design`, and for
the 959, the 928 S4, the F40 of 1988 and the Novas of 1975 `source (auditor)`: the stage auditor's reading, not read for
the PR that wrote it ([959](#porsche-959-of-1987-sources-versus-authored),
[928 S4](#porsche-928-s4-of-1987-sources-versus-authored), [F40](#ferrari-f40-of-1988-sources-versus-authored),
[Nova](#chevrolet-nova-of-1975-sources-versus-authored)); the 911 Turbo 3.3's colors (item 17) and the GTO's (item 18)
are the auditor's reading likewise.
A source-verified secondary value means that page was read, not that it has primary-document authority.

1. **928 S4 factory-table transcription**, [general/engine](https://www.jenniskens.eu/Technical/TechSpecs/TechSpecs1.htm)
   and [dimensions/weights](https://www.jenniskens.eu/Technical/TechSpecs/TechSpecs7.htm). The 1987 US M28.41
   and G28.13 columns supply 4957 cc, 10:1, 235 kW at 6000, 430 Nm at 3000, 6600 rpm, 2500 mm wheelbase,
   4523/1836/1282 mm dimensions, 1551/1546 mm tracks and 1590 kg curb mass. This is an enthusiast-hosted
   transcription of factory data, not a newly authenticated original scan.
2. **1984 US Porsche 928 S owner's manual**, [p97](https://www.manualslib.com/manual/1374320/Porsche-928-S-1984.html?page=97),
   p98 and p99. M28.19/20, 4664 cc, 9.3:1, SAE J1349 174 kW at 5250, 357 Nm at 4000, maximum 6100 rpm;
   one overhead cam per bank and 225/50 VR16 tires. This resolves secondary pages that incorrectly say 4464 cc,
   DOHC or 5500 rpm. [928GT transmission chart](https://www.928gt.com/t-928trans.aspx) gives US 1983–84
   manual final ratio 2.36 and US 1987–88 manual 2.20. The 1984 928 S these supported has been removed (TF-3b);
   the chart's 2.20 still supports the S4's final drive.
3. **Ferrari official model specifications**, [GTO](https://www.ferrari.com/en-EN/auto/gto) and
   [F40](https://www.ferrari.com/en-EN/auto/f40). GTO: 294 kW at 7000, 496 Nm at 3800, 2855.08 cc, 7.6:1,
   1160 kg dry. F40: 351.5 kW at 7000, 577 Nm at 4000, 2936.25 cc, 7.7:1, 1100 kg dry. Both list dimensions,
   tracks, wheelbase, tires and 120 L tanks. The GTO's dimensions are the period owner's manual's
   (Cat. 345/85) 4225/1850/1150 mm, K's choice (2026-11-22); the FIA form B-273 gives 4280 mm long and 1850 mm wide,
   Ferrari's present page 4290/1910/1120 mm. The three are not reconciled. The manual's width was read here earlier as
   1880 mm; the scan could not be reached again to check it, and K's reading, 1850 mm, agrees with the FIA form.
4. **Ferrari GTO owner's manual**, [public scan index](https://manualzz.com/doc/html/5370470/ferrari-288-gto-owners-manual),
   actual PDF pp10–14, visually inspected p13. Upper engine speed 7700. Gear ratios including transfer gears
   are 3.692/2.296/1.636/1.284/1.022, final 29/10 = 2.9; printed total reductions approximately
   10.707/6.659/4.745/3.723/2.964. Do not multiply by 28/21 again.
5. **Toyota 1980 US early brochure**, [ImportArchive index and full-resolution archive](https://importarchive.com/brochure/toyotatruck1980_01),
   supported the 1980 Toyota pickup, removed in ZT-4; no value now rests on it.
6. **CorvSport 1984 specifications**, [1984 C4](https://www.corvsport.com/1984-corvette-specifications/).
   Secondary source for L83 205 SAE hp at 4300, 290 lb-ft at 2800, 9:1, manual axle 3.07,
   255/50 VR16 tires, 96.2 in wheelbase and approximately 3020 lb curb mass. The dimensions, mass, tyres and axle now
   rest on Chevrolet's 1984 catalogue ([below](#chevrolet-corvette-of-1984-sources-versus-authored)); the power's and
   torque's engine speeds and the torque on this source. Its narrative description of
   overdrive is incomplete; [C4 history](<https://en.wikipedia.org/wiki/Chevrolet_Corvette_(C4)>) distinguishes
   the four-speed gearbox plus overdrive on the upper three gears. Exact adopted base ratios remain provisional.
7. **1995 YJ S specifications**, [Carspecs exact S 2.5 manual entry](https://www.carspecs.us/cars/1995/jeep/wrangler/3598),
   supported the 1995 Wrangler S YJ, which the Wrangler of 1987 replaced (YJ-3); no value now rests on it.
8. **Secondary model histories**, [Esprit](https://en.wikipedia.org/wiki/Lotus_Esprit),
   [Countach](https://en.wikipedia.org/wiki/Lamborghini_Countach), [930](https://en.wikipedia.org/wiki/Porsche_930),
   [959](https://en.wikipedia.org/wiki/Porsche_959). These support engine families and headline anchors, with
   exact-year application still provisional where noted in the CSV. The 930's anchor is the European 930/66's 300 PS at 5500 and 430 Nm at 4000 (MF-6a), no longer the US 282 hp. The QV's carburetted 455 PS is distinct from
   the US injected 420 hp. The 959's mass is K's 1,600 kg ([below](#porsche-959-of-1987-sources-versus-authored)), no longer the 1450 kg Komfort curb mass first adopted.
9. **Mini secondary specifications**, [Mini 850](https://www.uniquecarsandparts.com/mini_850_technical_specifications.htm),
   supported the early-1964 Austin Mini 850, which the Morris 850 of 1960 replaced (M850-3); no value now rests on it.
10. **Nova production records**, [NovaResource](https://www.novaresource.org/production.htm), supported the supplied
    1977 family/engine selection of the two Novas of 1977, which the Novas of 1975 replaced (NV-1, NV-2); no value now
    rests on them.

11. **Turbo Esprit, UK, road tests and parts** (MF-4, 2026-11-22). Autocar's December 1984 road test of the UK
    Turbo Esprit ([text](https://www.lotusespritturbo.com/Lotus_Turbo_Esprit_Road_Test_1984.htm)): 210 bhp at 6,250,
    200 lb-ft at 4,500, 7.5:1, 8 psi, 22.7 mph per 1,000 rpm in fifth. Autocar's Turbo HC table
    ([text](https://www.lotusespritturbo.com/Lotus_Turbo_Esprit_HC_Road_Test.htm)): 2.92/1.94/1.32/0.97/0.76, final
    4.38, the same box (fifth's 22.7 mph agrees); the digits from the same box's 1983 listing
    ([motormatchup](https://www.motormatchup.com/catalog/Lotus/Esprit-Turbo/1983/2DR-Coupe)). Motor Sport, September
    1981 ([text](https://www.motorsportmagazine.com/archive/article/september-1981/48/lotus-esprit-turbo/)): over
    140 lb-ft at 2,500 rpm and a two-branch manifold straight to the turbo; about 100 lb-ft at 2,000 and the 4 into 2
    ([projectm71](https://www.projectm71.com/TurboEsprit.html)). UK mass and dimensions
    ([ultimatespecs](https://www.ultimatespecs.com/car-specs/Lotus/132269/Lotus-Esprit-Turbo-22i.html)). The sound's
    valve sources: the exhaust valves ([datasheet](https://lotusmarques.com/parts/datasheets/841-lotus-esprit-turbo-exhaust-valves))
    and the cam ([table](https://users.ox.ac.uk/~ohare/engine.htm)).

12. **Countach 5000 QV of 1985** (MF-5, 2026-11-22). K's note of the period catalogue gives the gears
    2.232/1.625/1.088/0.858/0.707 and final 4.091 (45/11); two specification pages agree
    ([tripod](https://lamborghinicars.tripod.com/countachlp500qv.html),
    [supercars.net](https://www.supercars.net/blog/1985%E2%86%921988-lamborghini-countach-lp5000-qv/)). Dimensions,
    overhangs and weight split ([lambocars](https://www.lambocars.com/countach-lp500-quattrovalvole-specs-performance/)):
    the catalogue and several sources give a 2,500 mm wheelbase, but their overhangs (933 and 757 mm) and length
    (4,140 mm) give 2,450 mm, which stays. No redline source was found (an ignition box's 7,800 rpm limit on a forum and
    the catalogue's top speed in fifth at 7,300 rpm); 7,500 rpm stays. The sound's valve sources: the
    valve sizes ([supercarnostalgia](https://supercarnostalgia.com/blog/lamborghini-countach-quattrovalvole)), the cam's
    lift and duration ([Web Cam](https://www.webcamshafts.com/pages_vehicles/automobile/lamborghini/2663.html)) and the
    cam timing and clearance on a forum
    ([thread](https://www.lamborghinichat.com/forum/threads/countach-technical-thread-questions.402160/page-13)).

13. **911 Turbo 3.3 of 1986, European** (MF-6, 2026-11-22). The year and the market are K's choices (the most
    numerous European and other-market coupé year, by chassis-number tallies at
    [turbosition](https://www.turbosition.com/en/porsche-930/chassis-numbers), not the maker's figures), not a claim
    about the arcade car. European figures, 300 PS at 5,500, 430 Nm at 4,000, 1,335 kg, 4,291 mm, 2,272 mm, 930/66
    ([auto-data](https://www.auto-data.net/en/porsche-911-coupe-type-930-3.3-turbo-300hp-manual-5-speed-6654),
    [ultimatespecs](<https://www.ultimatespecs.com/de/car-specs/Porsche/239048/Porsche-911-Coupe-(911-series)-33-Turbo-4-speed.html>));
    a 1986 European car with the M930/66 engine and the 930/36 box
    ([classic driver](https://www.classicdriver.com/de/car/porsche/911-turbo/1986/1085571)). The torque curve's 950,
    3,000 and 6,800 rpm points are estimates (owners' boost figures by speed; no curve was found).

14. **GTO of 1984** (MF-7, 2026-11-22). The owner's manual (Cat. 345/85, K's note): idle 950 ± 50 rpm warm, rear
    tyres 255/50 VR16 (Goodyear); a parts list correction of 22 October 1985 adds Pirelli P7 with 265/50 VR16 rear
    "upon request". The dry 1,160 kg ([SB Race Engineering](https://sbraceengineering.co.uk/ferrari-specialists/ferrari-models-1980-to-1989/ferrari-gto/),
    [Octane](https://www.octane-magazine.com/articles/features/ferrari-288-gto-driving-and-celebrating-the-legend/),
    "without fluids") stays the base; the manual's English column calls it curb weight. The torque curve's 950 and
    3,000 rpm points are estimates (no curve was found; Octane describes a flat low end and a dramatic rise from 4,000
    rpm). The sound's valve source: the F40's
    cam timing ([thread](https://www.ferrarichat.com/forum/threads/288-and-f40-cam-specs.473123/)).

15. **Turbo Esprit's colors** (E82-1, 2026-11-23), the stage auditor's reading; neither list was reachable from
    E82-1's environment. Lotus's paint codes, the A series being the two-pack paints from about 1977
    ([SELOC wiki](https://wiki.seloc.org/a/Paint_codes)): A02 Black, A21 Monaco White (earlier L25), A23 Calypso Red
    (earlier L42), A42 British Racing Green, a metallic. A paint seller's list by year
    ([chipfixx](https://www.chipfixx.ca/pages/lotus-paint-codes)): Black, Calypso Red and Monaco White 1980–1989, A42
    as "Racing Green" 1984–1987. Both lists are Lotus's for every model, not the colors offered on the Turbo Esprit.
    Cars of 1984 described for sale: two Calypso Red Turbos, and a Turbo bought new from the works in British Racing
    Green in December 1984. Other colors of about 1984 in the same lists, not taken: Silver Diamond (A03), Silver Frost
    (A45), Essex Blue (A34), Bermuda Blue (A06), Lotus Yellow (A22) and Jupiter Red (A30). The 1984 UK catalogue's
    color table, the primary source, was not read. The base colors are provisional, not measured from paint samples
    ([Model solids](image-assets.md#model-solids)).

16. **Countach 5000 QV of 1985's colors** (C5K, 2026-11-23), the stage auditor's reading, not read for the PR that
    wrote it. An owner's post quoting the 1986 Countach QV color chart lists Rosso Siviglia (PPG 2.464.022), Nero
    Tenebre (PPG 2.467.026) and Bianco Polo Park (PPG 2.461.025) among its standard colors
    ([post](https://www.ferrarichat.com/forum/posts/144283719)); the auditor did not see the chart itself. A sale's
    description gives a QV in Giallo Fly ([classic driver](https://www.classicdriver.com/en/node/1121057)), and Giallo
    Fly is said to have been rare on the QV; the yellow is K's choice (MF-5). The black is found written both Nero
    Tenebre and Nero Tenebra; the post quoting the chart writes Tenebre, which is taken. No 1985 European color chart, a
    primary source, was read, so whether all four were offered on the 1985 European car is not checked. The base colors
    are the auditor's, not measured from paint samples.

17. **911 Turbo 3.3 of 1986, colors** (Stage P930, the stage auditor's reading of 2026-11-23; the pages could not
    be reached from the environment of the PR that wrote this item). Porsche's 1986 paint lists name Guards Red, Black,
    Silver Metallic and Grand Prix White
    ([paintscratch](https://paintscratch.com/touch_up_paint/Porsche/1986-Porsche-All-Models.html),
    [Unique Cars and Parts](https://uniquecarsandparts.com.au/colour_swatch_porsche_1986): Grand Prix White 908 / P5).
    A 930 color table ([turbosition](https://www.turbosition.com/porsche-930/color-red)) gives 027, Indischrot, as
    Guards Red, 1976 to 1986; Black is 700 / A1. Silver Metallic's 1986 code differs between sources (L936 and 980) and
    is not fixed here; its name is the same. No 1986 European color list, the primary source, was read.

18. **GTO of 1984, colors** (Stage F114, the stage auditor's reading of 2026-11-24; the pages could not be reached from
    the environment of the PR that wrote this item). Most sources say every production GTO was painted Rosso Corsa
    ([Wikipedia](https://wikipedia.com/wiki/288_GTO),
    [Ferrari's magazine](https://ferrari.com/en-BY/magazine/articles/ferrari-colors-rosso-portofino-rosso-corsa-racing-red),
    which says the 288 GTO came in this red alone, and
    [Supercar Nostalgia](https://supercarnostalgia.com/blog/ferrari-288-gto)). Its paint is given as Rosso Corsa
    FER 300/6 for 1984 to 1989 in owners' posts, one by Marcel Massini and one quoting Keith Bluemel's book
    ([post](https://www.ferrarichat.com/forum/posts/146326817), [post](https://www.ferrarichat.com/forum/posts/146912517));
    the same posts say three cars (47647, 47649 and 47711) were Rosso Chiaro, and another says a book gives 300/9
    ([thread](https://www.ferrarichat.com/forum/threads/288-gto-color-code.563599)), so the code is not fixed here; the
    name is the same. The factory's color table, the primary source, was not read. H.Q. BLUE is not a real car's color
    and has no source: its base color is the earlier procedural set's blue. Both base colors are the auditor's,
    provisional, not measured from paint samples.

Conflicting secondary Countach pages mix incompatible bore, gearbox, power-unit and performance figures;
they are not blanket authorities for this data. An Esprit page labelled simply “Turbo” actually describes
the 1987 Stevens body and is not the 1984 geometry source. Unread F40 racing tables and a later owner's manual
are not evidence for the selected 1988 non-catalyst road specification.

## Pictures and sound

The 959's pictures are baked from K's model, in its four period colors, the 928 S4's in eight Porsche colors, the F40's
in one, ROSSO CORSA, the Turbo Esprit's in four Lotus colors, MONACO WHITE the default, the Countach's in its four real
colors, GIALLO FLY the default, the 911 TURBO 3.3 of 1986's in four Porsche colors
([below](#porsche-911-turbo-33-of-1986-the-third-stages-car)), the GTO's in two, ROSSO CORSA the default
([below](#ferrari-gto-of-1984-the-fourth-stages-car)), the Nova of 1975's in eight GM colors, RED the default, its
police car's in four, BLACK & WHITE the default ([below](#chevrolet-nova-of-1975-sources-versus-authored)), and the C4
of 1984's in eight Chevrolet colors, RED the default ([below](#chevrolet-corvette-of-1984-sources-versus-authored);
[Model solids](image-assets.md#model-solids)). No source photograph, ROM image or downloaded manual image is
redistributed.

Each car has its own sound with its cylinder count and evenly spaced firing phases. Ferrari flat-plane banks alternate;
the 928 S4 routes 1-3-7-2-6-5-4-8 by banks 1–4/5–8, while Chevy V8s route 1-8-4-3-6-5-7-2 by odd/even banks. Flat
sixes and V12 use alternating banks. Except the S4's, the F40's and the Novas of 1975's, whose sources are given below,
all valve openings and diameters are estimates. They are synthesized approximations, not recordings. No siren, turbo
sound process or physics is added.

The exhausts are written as the exhaust kernel reads them: one diameter and tubes that have only a length
([Audio](audio.md#observations-and-engine-sounds)). The exhausts as first written, and their sources, are in
`sayaborg/callcutter`, with this document as it stood at `f196885` (`origin/docs/chase-turbo-vehicles.md`).

## Reproduction and validation

```sh
npm run chase-turbo-validation
npm run measure -- generate
npm test
```

The [validation report](chase-turbo-vehicles/validation.md) is a record of the ten's measurements as last made with
the Corvette C4 of 1984's fourth gear (Stage C4O); the command writes today's to `dist/chase-turbo-validation/`.

The validation observer uses the existing solver for fixed-duration acceleration, shifts, braking and restart;
it does not create game reference times. Catalog-dependent non-series line-comparison products and engine
loudness are refreshed only because existing content admission requires current products. No new series,
series lap-time target or time limit is authored. Existing TSUKUBA series reference products remain unchanged.

## Porsche 959 of 1987: sources versus authored

K takes TURBO OUTRUN's rival for the Porsche 959 of 1987, European Komfort (K, 2026-11-19); nothing here claims the
original says so. `PORSCHE_959_1987` is the 959 Komfort of the 1987 model year as sold in Europe, left-hand drive: the
type 959.50 twin-turbo flat six with the G59.01 gearbox, G and five road gears, and four-wheel drive. K chose the year
as the earliest it could be, before the original's 1989, and its values as faithful to the real car as can be; where
there is no source they are estimated. Its other numbers follow this ledger's
[conventions](#numerical-conventions-and-remaining-uncertainty). It is the rival of ARCADE TRIBUTE - TURBO OUTRUN's
four classes, in GRAND PRIX WHITE ([Series documents](content-and-gameplay.md#series-documents)).

The source column is the stage auditor's reading (2026-11-20), not read for the PR that wrote this section: Porsche's
parts catalogue for the 959 of the 1987 and 1988 model years, as Porsche distributes it (**catalogue**), Porsche
Newsroom (**Porsche**), and articles and specification tables (**secondary**). The catalogue's hosts were not
reachable from the PR's environment. K's decisions are the year, the specification, the mass and the gear names.

| Item              | Source (auditor's reading)                                                                                                               | Authored `PORSCHE_959_1987`                                                                       | Class                         |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------- |
| Built             | 113 in 1987, 179 in 1988, 292 in all (Porsche)                                                                                           | The car of 1987 (K)                                                                               | source, K                     |
| Gearbox           | G59.01 with engine 959.50; G 42/12, 1st 35/17, 2nd 31/22, 3rd 29/28, 4th 26/32, 5th 23/36; final 33/8 (catalogue)                        | **3.5, 2.058823529, 1.409090909, 1.035714286, 0.8125, 0.638888889**; final 4.125; shown G and 1–5 | source, calculated            |
| Power             | 331 kW (450 PS) at 6,500 rpm (Porsche)                                                                                                   | Point 3: 486.24201 N m at 6,500 (450 PS)                                                          | source, calculated            |
| Greatest torque   | 500 N m at 5,500 rpm (German sources agree; some give 5,000)                                                                             | Point 2: 500 N m at **5,500**                                                                     | secondary                     |
| Low-speed torque  | About 401 N m at 2,500 and about 408 at 3,000, said to be read from Porsche's 1987 curve (an article; the curve itself not seen)         | Point 1: **401 N m at 2,500**; 3,000 is not a point (the curve gives 417.5 there)                 | secondary                     |
| Redline           | The tachometer's red from 7,300 rpm (evo, an article)                                                                                    | **7,300 rpm**; point 4 at 7,300: 398.718448 N m, 0.82 of point 3's torque                         | secondary, estimate           |
| Idle point        | —                                                                                                                                        | 160 N m at 900                                                                                    | estimate                      |
| Turbochargers     | A KKK K26 (turbine size 6) left and right; the second joins at 4,000 to 4,300 rpm (catalogue, articles)                                  | Steady full-throttle curve; the second turbo's onset is not represented (K)                       | catalogue, secondary          |
| Tires             | 235/45 VR17 front, 255/40 VR17 rear (catalogue)                                                                                          | Radii 0.315 / 0.311 m (this ledger's, unchanged)                                                  | source, estimate              |
| Front track       | 1,504 mm (specification tables)                                                                                                          | **1.504 m**                                                                                       | secondary                     |
| Mass              | 1,450 kg nominal (Porsche); about 1,530 to 1,630 kg weighed (AMS's 1,566 kg among them); nominal said 150 to 200 kg light (Frère, cited) | **1,675 kg**: K's 1,600 (nominal + 150) + the 75 kg driver                                        | K, calculated                 |
| Front : rear mass | 40 : 60 (specification tables, articles)                                                                                                 | Axles **1.3632 / 0.9088 m** from the CG (wheelbase 2.272 × 0.60, × 0.40)                          | secondary                     |
| Drag              | cW 0.31 (Porsche); frontal area 1.92 m² (a forum's transcription of Porsche's table)                                                     | `q = 0.5 × 1.225 × 0.31 × 1.92` = **0.36456 kg/m**                                                | source, secondary, calculated |
| Inertias          | —                                                                                                                                        | Box estimates **3,006 / 2,762 kg m²**                                                             | calculated                    |
| Brakes            | —                                                                                                                                        | 1,675 × 11.5 m/s², 65:35, × 0.315 / 0.311 m, to 25 N m: **3,950 / 2,100 N m**                     | game design                   |
| Unchanged         | Length, width, height, rear track, wheelbase 2,272 mm, 2,849 cc, compression ratio                                                       | As before; CG 0.47 m, suspension, front drive 0.4, idle 900                                       | as in the CSV                 |

The six ratios were 3.5, 2.059, 1.409, 1.074, 0.861 and 0.696; the upper three are a 911 G50's and fit no 959 tooth
count. Point 1 was 235 N m at 2,000 rpm and point 2 500 N m at 5,000 rpm, both estimates; the curve now gives about
326 N m at 2,000 rpm. Point 4 keeps this ledger's rule, 0.82 of point 3's torque, and moves to the new redline.

### Representation within the current model

- G and the five road gears are six forward gears like any car's; the listing names them `G`, `1` to `5`
  (`gearNames`), which the HUD's gear digit, the card's GEARS and DRIVETRAIN show, as they show the M23 ARCADE SPEC's `L`
  and `H`. Launch and the automatic shifts start in G and treat it as any first gear.
- The torque curve is the steady full-throttle envelope of five points, as every car's. The second turbocharger's
  onset, boost and its lag, PSK's varying split (the front share stays a fixed 0.4) and the ride-height control are
  not represented (K).
- The engine sound's two exhaust valves of each cylinder are one of their combined area: two of 33 mm (the 928
  four-valve head's, whose seat the 959 shares; the 959's own valve not confirmed) give 46.7 mm. The valve's opening
  (0.36 of the cycle, about 260 degrees) is an estimate.
- Its pictures are baked from K's model in four 1987 colors, GRAND PRIX WHITE the default
  ([Model solids](image-assets.md#model-solids)); the model's wheelbase is 2,301 mm against the 2,272 mm its driving
  uses, and its wheels are the tyres' nominal size, while its driving keeps this ledger's radii (K, 2026-11-20).

### Measured on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts
([validation](chase-turbo-vehicles/validation.md)), not compared with or tuned to the real car's figures:

| Measure                | Measured                                                          |
| ---------------------- | ----------------------------------------------------------------- |
| 0–100 km/h, 0–200 km/h | 3.75 s, 12.45 s                                                   |
| 0–400 m                | About 11.8 s, at about 197 km/h (between the run's 1 s samples)   |
| Top speed              | 320 km/h in 5 (the sixth forward gear) at 7,193 rpm, held by drag |
| Redline speeds, G to 5 | 59, 101, 147, 200, 255, 325 km/h                                  |
| Shifts                 | 60, 102, 148, 201 and 257 km/h, at 1.9, 3.8, 7.0, 12.6 and 22.7 s |
| Braking from 100 km/h  | 2.57 s, 36.1 m                                                    |

It launches in G, shifts from G to 1 and on through 5 as any car through its gears, stops from its top speed and
restarts from rest (158 km/h 8 s after stopping).

## Porsche 928 S4 of 1987: sources versus authored

K takes CHASE H.Q.'s car for the Porsche 928 S4 of 1987, United States, five-speed manual (K, 2026-11-20);
nothing here claims the original says so. `PORSCHE_928_S4_1987` is the 1987 model year's US 928 S4: left-hand drive,
the M28/41 32-valve V8, the G28/13 five-speed manual and rear drive. CHASE H.Q.'s series runs it as the player's car in
black and as the fifth stage's car in GUARDS RED, for now (Stage HQ; K, 2026-11-24 and 2026-11-28). Its numbers follow this ledger's
[conventions](#numerical-conventions-and-remaining-uncertainty); K asked for the real car's values (K, 2026-11-20),
and the rows below are those Stage P928 checked.

The source column is the stage auditor's reading (2026-11-20) of the pages listed [below](#the-928-s4s-sources),
except where it names item 1 of [Evidence actually consulted](#evidence-actually-consulted), read on 2026-10-23. The
environment of the PR that wrote this section could not reach the auditor's pages, so the numeric ledger classes their
values `source (auditor)`.

| Item           | Source (auditor's reading)                                                                                                                                                    | Authored `PORSCHE_928_S4_1987`                                                        | Class                        |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------- |
| Gearbox        | G28/13, the 1987–88 US five-speed manual (A, C); 4.067, 2.714, 1.934, 1.463, 1.000, R 3.570 (B)                                                                               | **4.067 / 2.714 / 1.934 / 1.463 / 1**; the ratios include the 33/21 countershaft pair | source (auditor)             |
| Final drive    | 2.200 (B)                                                                                                                                                                     | 2.2                                                                                   | source (auditor)             |
| Idle           | 675 ± 25 rpm (A, B)                                                                                                                                                           | **675 rpm**; the torque curve's first point moved to it, its 249.4 N m an estimate    | source (auditor)             |
| Tracks         | 1,549 / 1,546 mm, the rear on the 8J × 16 rim (B); a specification list gives 1,551 front                                                                                     | **1.549** / 1.546 m                                                                   | source (auditor)             |
| Engine         | 4,957 cc, 10.0:1, 235 kW at 6,000, 430 N m at 3,000, 6,600 rpm (item 1; A agrees: M28/41, 100 × 78.9 mm, 316 hp SAE net, the fuel cut at 6,600, firing order 1-3-7-2-6-5-4-8) | Unchanged                                                                             | source verified              |
| Body           | 4,523 / 1,836 / 1,282 mm, wheelbase 2,500 mm, 1,590 kg (item 1; B agrees; one list gives 1,580 kg); Cd 0.34 (secondary)                                                       | Unchanged; the CdA stays an estimate                                                  | source verified              |
| Tires          | 225/50 VR16 on 7J × 16, 245/45 VR16 on 8J × 16 (B); 631 and 627 mm across                                                                                                     | Radii 0.305 / 0.306 m, the ledger's convention (unchanged)                            | engineering estimate         |
| Exhaust valves | Two per cylinder, 33 mm (a parts vendor); 17° BBDC to 2° BTDC at 1 mm lift, 195° (A); about 240° seat to seat, 8.5 mm lift (a cam regrinder's figure on a forum)              | `valve` 46.7 mm (33 × √2), `open` 0.3333 (240° of 720°)                               | source (auditor), calculated |

### The 928 S4 in the current model

- The sound writes the two valves of a cylinder as one of their combined area.
- The wheel radii stay at the ledger's 0.305 and 0.306 m, about 3% under the tires' nominal 0.3157 and 0.3135 m.
- The 50:50 axle split, the CG height and the frontal area remain unverified estimates; the torque curve's points at
  675, 1,875 and 6,600 rpm remain estimates.
- No turbo, boost or pursuit control is added.

### The 928 S4 on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not tuned to the real
figures:

| Measure                        | Real car (US figures as quoted, not read in primary sources) | Measured                                                |
| ------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------- |
| 0–60 mph                       | 5.7 s (one list gives 5.1 s)                                 | 5.35 s (100 km/h in 5.62 s)                             |
| Quarter mile                   | 14.1 s                                                       | 13.83 s, 106.8 mph                                      |
| Top speed                      | 165 mph, about 266 km/h                                      | 271 km/h in fifth at 5,200 rpm, held by drag            |
| Redline speeds, first to fifth | —                                                            | 85, 128, 179, 237, 346 km/h                             |
| Shifts                         | —                                                            | 85, 128, 179 and 237 km/h, at 4.5, 8.1, 15.1 and 31.3 s |
| Braking from 100 km/h          | —                                                            | 2.52 s, 35.5 m                                          |

It launches, shifts through all five gears and restarts from rest (127 km/h 8 s after stopping). It is a little
quicker than the quoted figures and its top speed is slightly above the claim; the numbers are left as derived.

### The 928 S4's sources

The stage auditor's reading (2026-11-20), not reached by the PR that wrote this section:

- A: transcriptions of Porsche's Technical Specifications booklet, [928 S4 specifications](https://members.rennlist.com/pirtle/s4specs.htm)
  and [general/engine](https://www.jenniskens.eu/Technical/TechSpecs/TechSpecs1.htm).
- B: a transcription of the [1987 US owner's manual](https://members.rennlist.com/pirtle/87man22.htm); the
  countershaft pair is explained in [the S4 manual transmission](https://members.rennlist.com/pirtle/s4mtrans.htm).
- C: Porsche's [928 parts catalogue for the US, 1987–91](https://files.porsche.com/f/332100/1ff15ee75e/kat511-usa-928-91-katalog.pdf).
- Valves, owners' and vendors' figures: [the cams](https://rennlist.com/forums/928-forum/1287743-928-gt-cams-2.html) and
  [the exhaust valves](https://www.design911.com/porsche/928gt-5-0l-1989-91/porsche-engine-valves-guides-and-springs/).

## Ferrari F40 of 1988: sources versus authored

K takes TURBO OUTRUN's car for the Ferrari F40 of 1988, European specification (K, 2026-11-19); nothing here claims
the original says so. `FERRARI_F40_1988` is an ordinary European road car of 1988 without catalyst, with left-hand drive,
the fixed ride height and the five-speed manual; it mends the earlier 1990 entry rather than adding a second F40. Its
numbers follow this ledger's [conventions](#numerical-conventions-and-remaining-uncertainty).

The source column is the stage auditor's reading (2026-11-19 and 2026-11-20) of the pages listed [below](#f40-sources);
the PRs that wrote this section could not reach them, so none is marked as read here: their class is `source (auditor)`. K's decisions are the year and
market, the 1,235 kg base and the European gearing; the auditor's choice is the nominal wheel radii.

| Item                 | Source (auditor's reading)                                                                        | Authored `FERRARI_F40_1988`                                                           | Class               |
| -------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------- |
| Gears                | 36/13, 31/18, 27/22, 26/27, 23/30 (FIA form B-293's standard set)                                 | 2.769 / 1.722 / 1.227 / 0.963 / 0.767, unchanged                                      | source (auditor)    |
| Final reduction      | constant pair 28/21; European differential 30/11 (the US car's is 29/10)                          | `(30/11) × (28/21)` = **3.636363636**; overall 10.069 / 6.262 / 4.463 / 3.501 / 2.787 | source (auditor), K |
| Mass                 | 1,235 kg for the 1988 car (a specification table; a US/European list gives 2,717 lb); not primary | **1,310 kg**: 1,235 + the 75 kg driver                                                | K, calculated       |
| Tyres                | 245/40 ZR17 front, 335/35 ZR17 rear                                                               | Nominal radii **0.314 / 0.333 m**; inertias `25r²` / `27r²` = 2.465 / 2.994 kg m²     | calculated          |
| Inertias             | —                                                                                                 | Box estimates **2,497 / 2,211 kg m²**                                                 | calculated          |
| Brakes               | —                                                                                                 | 1,310 × 11.5 m/s², 65:35, × the radii, to 25 N m: **3,075 / 1,750 N m**               | game design         |
| Redline              | the tachometer's red from 7,750 rpm (a secondary description)                                     | 7,750 rpm, unchanged                                                                  | source (auditor)    |
| Dimensions, engine   | Ferrari's model page (read for the earlier entry)                                                 | unchanged                                                                             | source verified     |
| Idle, CG, mass split | —                                                                                                 | 1,000 rpm, 0.44 m, 58% rear, unchanged; no source found                               | estimate            |

- The FIA form took effect in December 1989; the 1988 European owner's manual is not read. The 1,235 kg is not a
  primary figure, and whether it holds fuel is not known.
- The radii are the tyres' nominal ones, as for every car here. A road test's 43.5 km/h per 1,000 rpm in fifth implies a
  rolling radius of about 0.322 m, so the game's gearing is about 3.5% longer than the car's.
- Boost onset and lag are not represented; the torque curve is the steady full-throttle envelope, unchanged.

### F40 sound

The engine sound's valve and firing, as the auditor read them:

| Part           | Written                                                                            | Class                        |
| -------------- | ---------------------------------------------------------------------------------- | ---------------------------- |
| Exhaust valves | Two of 26 mm a cylinder (FIA form): equal-area 36.8 mm; lift taken ≥ 6.5 mm        | source (auditor), calculated |
| Valve timing   | 54° BBDC / 10° ATDC at 0.5 mm, read as the Testarossa's: about 280°, `open` 0.3889 | source (auditor), calculated |
| Firing order   | 1-5-3-7-4-8-2-6, the banks alternating: phases unchanged                           | source (auditor)             |

### F40 measured on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not tuned to any real
figure:

| Measure                        | Measured                                                |
| ------------------------------ | ------------------------------------------------------- |
| 0–100 km/h, 0–200 km/h         | 3.10 s, 9.50 s                                          |
| 0–400 m, 0–1,000 m             | 10.9 s, 19.6 s (between 1 s samples)                    |
| Top speed                      | 332.6 km/h in fifth at 7,465 rpm, held by drag          |
| Redline speeds, first to fifth | 97, 155, 218, 278, 349 km/h                             |
| Shifts                         | 97, 156, 218 and 278 km/h, at 3.0, 6.0, 11.4 and 21.2 s |
| Braking from 100 km/h          | 2.55 s, 36.1 m                                          |

It launches, shifts through all five gears and restarts from rest (182 km/h 8 s after stopping).

### F40 sources

The stage auditor's reading (2026-11-19 and 2026-11-20), not read for these PRs:
[FIA homologation form B-293](https://historicdb.fia.com/sites/default/files/car_attachment/1601077201/homologation_form_number_293_group_b.pdf),
[a US/European specification list](https://www.ferrarichat.com/forum/posts/139741571),
and [a road test's figures as quoted](https://www.gtplanet.net/forum/threads/difficult-car-ferrari-f40.310621/); the
1,235 kg is from a
specification table of the 1988 car (cars-data).

## Porsche 911 Turbo 3.3 of 1986: the third stage's car

K takes the car chased in CHASE H.Q.'s third stage for the Porsche 911 Turbo 3.3 of 1986, Europe
(K, 2026-11-23); nothing here claims the original says so. It is the existing `911_TURBO_3_3_1986`, the 1986 European
car with the 4MT (MF-6, [item 13](#evidence-actually-consulted)), not a vehicle added again; its driving and sound are
unchanged.

- Its pictures are baked from K's model ([Model solids](image-assets.md#model-solids)), no longer generated from four
  views. The model was made to this ledger's dimensions (4,291 × 1,775 × 1,310 mm, 2,272 mm wheelbase, 1,432 / 1,501 mm
  tracks); its overhangs, 936 and 1,084 mm, not fitted, are within 4 mm of auto-data's 932 and 1,087 mm. Its wheels are
  the tires' nominal size (205/55 VR16 and 245/45 VR16: 0.316 and 0.3135 m), while its driving keeps 0.304 and 0.306 m.
- Its four colors keep their keys and the silver default; their names are Porsche's: SILVER METALLIC, BLACK, GUARDS
  RED and GRAND PRIX WHITE ([item 17](#evidence-actually-consulted)). Their base colors are provisional, the 928 S4's of
  the same names, not measured from paint samples; whether all four were offered on the 1986 European car is not
  checked against a primary source.
- The rear track: 1,501 mm is auto-data's four-speed entry; carsales and auto-data's five-speed entry give the 1986 car
  1,492 mm. The definition keeps 1,501 mm.
- The rear band is a dark grey where the real car has a red reflector; the turbo script and the band's lettering are
  rough, as the model has them.

## Ferrari GTO of 1984: the fourth stage's car

K takes the car chased in CHASE H.Q.'s fourth stage for the Ferrari GTO of 1984, Europe (K, 2026-11-23); nothing here
claims the original says so. It is the existing `FERRARI_GTO_1984`, the 1984 European car with the 5MT (MF-7,
[item 14](#evidence-actually-consulted)), not a vehicle added again; its driving and sound are unchanged.

- Its pictures are baked from K's model ([Model solids](image-assets.md#model-solids)), no longer drawn by shape
  authoring (removed in C4M-2). The model was made to this ledger's dimensions (4,225 × 1,850 × 1,150 mm, 2,450 mm
  wheelbase, 1,559 / 1,562 mm tracks); its overhangs, 1,021 and 754 mm, were not fitted nor compared with a source. Its
  wheels are the tires' nominal size (225/50 VR16 and 255/50 VR16: 0.3157 and 0.3307 m), while its driving keeps 0.305
  and 0.319 m. - Its two colors (K, 2026-11-24) are ROSSO CORSA, the real car's red and the default, and H.Q. BLUE, the
  arcade original's blue, not a factory color; the four game colors are gone ([item 18](#evidence-actually-consulted)).
  Their base colors are the auditor's, provisional. - The outer tail lamps' amber is drawn grey, as every color that is
  neither paint, glass nor brake lamp; the grille's horse is rough, as the model has it.

## Chevrolet Nova of 1975: sources versus authored

`CHEVROLET_NOVA_1975` is the 1975 US Chevrolet Nova 4-Door Sedan (1XX69) with the LM1 350 4-barrel V8, the Turbo
Hydra-Matic and a 3.08 axle (K, 2026-11-26), in the place of the 1977 Nova 250; nothing here claims the arcade
original says so. Its listing selects the LM1, the Turbo Hydra-Matic and the 3.08 axle; its engine is shown as `V8`. It
keeps the Nova 250's place in the selection order and in TURBO OUTRUN's traffic. Its numbers follow this ledger's
[conventions](#numerical-conventions-and-remaining-uncertainty); the estimates among them add no formula or rule and no
exception for this car.

The source column is the stage auditor's reading (2026-11-26) of GM's 1975 Chevrolet Nova Vehicle Information Kit
(September 1974, GM Heritage Archive, [PDF](https://www.gm.com/content/dam/company/no_search/heritage-archive-docs/vehicle-information-kits/chevrolet/1975-Chevrolet-Nova.pdf)),
not read for the PR that wrote this section.

| Item                  | Source (auditor's reading)                                                    | Authored `CHEVROLET_NOVA_1975`                                                                 | Class       |
| --------------------- | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------- |
| Length, width, height | 196.7 / 72.2 / 53.6 in (L103, W103, H101; four-door)                          | 4.996 / 1.834 / 1.361 m                                                                        | source      |
| Tracks, wheelbase     | 61.3 / 59.0 in (W101, W102); 111.0 in (L101)                                  | 1.557 / 1.499 m; 2.8194 m                                                                      | source      |
| Mass                  | 1XX69 curb 3,416 lb (1,810 front, 1,606 rear); LM1 and Turbo Hydra-Matic +147 | **1,691 kg**: 3,563 lb (1,616 kg) + the driver                                                 | source      |
| Axles                 | —                                                                             | **1.2882 / 1.5312 m** from the CG: front share 0.543, the 147 lb taken 85 % on the front       | estimate    |
| Engine                | 350 cu in (5,735 cc), 4.00 × 3.48 in, 8.5:1; idle 600 rpm in D                | 5,735 cc, `cycle` 4, 8.5, idle 600 rpm                                                         | source      |
| Power, torque         | 155 hp at 3,800, 250 lb-ft at 2,400 (SAE net)                                 | Point 2: 338.954487 N m at 2,400; point 3: 290.451884 N m at 3,800                             | source      |
| Curve's other points  | —                                                                             | 196.593602 at 600 and 288.111314 at 1,500 (0.58 and 0.85 of point 2's), 238.170545 at 4,400    | estimate    |
| Redline               | —                                                                             | **4,400 rpm**: at 4,500 the curve's greatest power would not fall at 3,800 rpm                 | estimate    |
| Transmission          | Turbo Hydra-Matic 2.52 / 1.52 / 1.00; axle 3.08 (MVMA p. 19; Power Trains)    | The same three ratios and final, shifted by the existing automatic shifts                      | source      |
| Tires                 | FR78-14                                                                       | Radii **0.3316 m** (0.663 m across, as a 205/75-14); inertias `25r²` / `27r²` = 2.749 / 2.969  | estimate    |
| Drag, CG height       | —                                                                             | `q = 0.5 × 1.225 × 1.0 m²` = 0.6125 kg/m; 0.55 m, as the Nova 250's                            | estimate    |
| Inertias              | —                                                                             | Box estimates 3,991 / 3,778 kg m²                                                              | calculated  |
| Brakes                | —                                                                             | 1,691 × 11.5 m/s², 65:35, × 0.3316 m, to 25 N m: 4,200 / 2,250 N m                             | game design |
| Suspension            | —                                                                             | 1.5 Hz, 0.4, 0.3 m                                                                             | game design |
| Firing                | 1-8-4-3-6-5-7-2; left bank 1-3-5-7, right 2-4-6-8                             | `firingPhases` by eighths; the left bank to junction 0, the right to 1                         | source      |
| `exhaust.valve`       | 1.495–1.505 in, lift 0.4100 in; 78 BBDC / 30 ATDC (MVMA p. 9)                 | 0.0381 m, `open` 0.4 (288 / 720)                                                               | source      |
| `exhaust.diameter`    | Crossover 2.00 in, the pipes behind it 2.25 in, outside                       | **0.043 m**: the cast manifold's branch, about 38 mm inside, × 1.14                            | estimate    |
| `exhaust.tubes`       | Single exhaust, crossover, one converter, a reverse-flow silencer, two tails  | Each bank 0.20 / 0.10 / 0.10 / 0.20 m; crossover 1.0 m; one of **5.03 m**; two tails of 0.35 m | estimate    |

### The Nova of 1975 in the current model

- Its three forward gears are shifted by the existing automatic shifts, as every car's; the torque converter is not
  represented, and its tire is the default tire. Its sound's note gives every exhaust number's basis; the tubes' lengths
  and the diameter are estimates.
- Its pictures are baked from K's model in eight GM colors, RED the default, at a spacing of 0.004 m
  ([Model solids](image-assets.md#model-solids)); the number plates and badges are flat and blank.

### The Nova of 1975 on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                        | Measured                                                   |
| ------------------------------ | ---------------------------------------------------------- |
| 0–100 km/h                     | 10.25 s (60 mph in 9 to 10 s)                              |
| 0–400 m, 0–1,000 m             | 17.6 s, 32.0 s (between 1 s samples)                       |
| Speed after 240 s              | 185.2 km/h in third at 4,589 rpm, above the 4,400 rpm line |
| Redline speeds, first to third | 71, 117, 179 km/h                                          |
| Shifts                         | 71 and 118 km/h, at 5.9 and 13.7 s                         |
| Braking from 100 km/h          | 2.48 s, 35.0 m                                             |

It launches, shifts through all three gears and restarts from rest (86 km/h 8 s after stopping).

### The police Nova of 1975

`CHEVROLET_NOVA_POLICE_1975` is the Nova of 1975 as a police car (K, 2026-11-26), in the place of the police Nova of
1977: its definition is a second file of the same values, which a test holds equal, its listing names the Nova's sound,
and it keeps its predecessor's place in the selection order (45). 9C1's equipment, tyres, brakes and added mass are not
followed (K), so on the flat it measures as the Nova. It differs in its pictures alone: baked from K's second model, the
Nova's body with five boxes of roof lamp, in four liveries, BLACK & WHITE the default
([Model solids](image-assets.md#model-solids)). No series runs it yet.

## Mazda RX-7 Turbo II of 1987: sources versus authored

K takes TOP SPEED's car for the Mazda RX-7 Turbo II of 1987 (K, 2026-11-19); nothing here claims the original says so.
`RX_7_TURBO_II_1987` is the 1987 model year's FC Series 4 Turbo II as sold in the US: left-hand drive, the 13B
two-rotor engine with an intercooled single turbocharger, a five-speed manual and rear drive. Its listing selects the
5MT, the hood scoop and the 16-inch wheels; its engine is shown as `R2T`, a two-rotor turbo. FREE PLAY's classes offer
it through catalog membership, as every vehicle, and TOP SPEED's series runs it as the player's car, alone (K,
2026-11-27). Its numbers follow this ledger's [conventions](#numerical-conventions-and-remaining-uncertainty).

The source column has two kinds of reading, both the stage auditor's on 2026-11-19, none made for the PRs that
wrote this section. Rows of class **source (T)** were read by the auditor in K's copy of Mazda's Turbo II training
material (`S4T2training.pdf`, 75 pages, not in the repository), on the pages given. Rows of class **source** are the
auditor's reading of the other pages listed [below](#sources), not read for these PRs. K's decisions are the width, the
US mass and length, and the power and torque anchors.

| Item                  | Source (auditor's reading)                                                                                         | Authored `RX_7_TURBO_II_1987`                                                            | Class                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- | ----------------------- |
| Length, width, height | 168.9 / 66.5 / 49.8 in (US); width 1,690 mm in other sources                                                       | **4.29 / 1.695 / 1.265 m**; the width is K's                                             | source, K               |
| Wheelbase             | 2,430 mm, 95.7 in (two sources agree)                                                                              | Axles **1.215 / 1.215 m** from the CG: 50:50 (a press description, not a primary source) | source, estimate        |
| Tracks                | 1,450 / 1,440 mm (two sources agree)                                                                               | 1.45 / 1.44 m                                                                            | source                  |
| Mass                  | 2,845 lb (1,290 kg) US Turbo curb; 2,851 lb elsewhere                                                              | **1,365 kg**: 1,290 + the 75 kg driver                                                   | source, calculated      |
| Engine                | 13B, two rotors, 2 × 654 cc; 8.5:1 (9.4 without turbo); 4 intake ports (6); idle 750 ± 25 rpm (pp. 1, 4B-3, 4B-45) | 1,308 cc, `cycle` 2 (below), 8.5, idle 750                                               | source (T)              |
| Power, torque         | 182 hp SAE net at 6,500 rpm; 183 lb-ft at 3,500 rpm (K's anchors)                                                  | Point 2: 248.114684 N m at 3,500; point 3: 199.385493 N m at 6,500 (135.7 kW)            | K, calculated           |
| Curve's other points  | —                                                                                                                  | 110 N m at 750, 180 at 2,000, 180 at 7,000 (power stays greatest at 6,500)               | estimate                |
| Redline               | —                                                                                                                  | **7,000 rpm**, the tachometer's red (K, 2026-11-20)                                      | game design             |
| Transmission          | 3.483, 2.015, 1.391, 1.000, 0.762; final 4.100, clutch-type LSD (two sources)                                      | As the source; the LSD is not represented                                                | source                  |
| Tires                 | 205/55VR16 on 16 × 7J, 632 mm outside diameter                                                                     | Radii 0.316 m; inertias `25r²` / `27r²` = 2.496 / 2.696 kg m²; the default tire          | source, calculated      |
| Drag                  | Cd 0.31 at launch (press); 0.29 is the aero package's and is not adopted                                           | `q = 0.5 × 1.225 × 0.31 × 1.79 m²` = **0.34 kg/m**; the frontal area is an estimate      | source, estimate        |
| CG height             | —                                                                                                                  | 0.48 m                                                                                   | estimate                |
| Inertias              | —                                                                                                                  | Box estimates **2,420 / 2,275 kg m²**                                                    | calculated              |
| Brakes                | —                                                                                                                  | 1,365 × 11.5 m/s², 65:35, × 0.316 m, to 25 N m: **3,225 / 1,725 N m**                    | game design             |
| Suspension            | —                                                                                                                  | 1.5 Hz, 0.4, 0.3 m                                                                       | game design             |
| Exhaust port          | Opens 75° BBDC, closes 48° ATDC (p. 1)                                                                             | `valve.open` 0.95 (below)                                                                | source (T), game design |

### Representation within the current model

- K adopted this representation, the redline and the eight paints (K, 2026-11-20): no engine kind is added.
- An engine's `cycle` is 2 or 4, and friction is FMEP × displacement over 2π × the cycle's revolutions
  ([Vehicle physics](vehicle-physics.md)). The 13B's two rotors burn twice in each output-shaft revolution and together
  discharge 1,308 cc in it, the same as a 1,308 cc two-stroke, so it is written as `cycle` 2; no third cycle is added.
- The sound fires twice in one revolution (`cycleRevolutions` 1, `firingPhases` [0, 0.5]), the interval of a
  four-stroke four; a rotor's three chambers firing over three revolutions are not represented. Each rotor's port is
  open 75 + 270 + 48 = 393 output-shaft degrees, more than the revolution, so `valve.open` is 0.95, near the format's
  limit below 1.
- Boost onset and lag, the LSD and the clutch are not represented, as for the other cars. The training material gives
  the greatest boost as 340 mmHg (13.4 inHg, about 45 kPa or 6.6 psi; p. 4B-45); it is not used. The training material
  gives neither the rev limit nor the redline.
- The twin-scroll turbine's switch (only the primary passage below 2,700 rpm, both above; p. 4B-17), the wastegate
  built into the turbocharger and the air-cooled intercooler under the hood scoop (pp. 4B-18, 4B-45) are not
  represented; the torque curve's point at 2,000 rpm (180 N m) stays an estimate.
- Its pictures are baked from K's model in eight 1987 paints ([Model solids](image-assets.md#model-solids)); the
  model's wheelbase is 2,393 mm against the 2,430 mm its driving uses, a difference K allowed.

### Measured on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not tuned to the real
figures:

| Measure                        | Real car                                          | Measured                                                |
| ------------------------------ | ------------------------------------------------- | ------------------------------------------------------- |
| 0–60 mph                       | 6.7 s (claimed); 7.2 s (a period television test) | 6.13 s (100 km/h in 6.50 s)                             |
| Quarter mile                   | 15.2 to 15.3 s, about 91 mph                      | 14.80 s, 95.3 mph                                       |
| Top speed                      | 230 km/h (claimed)                                | 246 km/h in fifth at 6,490 rpm, held by drag            |
| Redline speeds, first to fifth | —                                                 | 58, 101, 146, 203, 267 km/h                             |
| Shifts                         | —                                                 | 59, 101, 146 and 203 km/h, at 2.9, 6.6, 13.2 and 30.3 s |
| Braking from 100 km/h          | —                                                 | 2.48 s, 35.1 m                                          |

It launches, shifts through all five gears and restarts from rest (112 km/h 8 s after stopping). It is quicker than
the real car's tests and its top speed is above the claim; the numbers are left as derived, not tuned to them.

### Sources

[Mazda's Turbo II training material](http://foxed.ca/rx7manual/manuals/S4T2training.pdf): K's copy, 75 pages, read
by the stage auditor (2026-11-19) on the pages cited above; it is not in the repository. It gives no power, torque or
torque curve, redline or rev limit, gear ratios, mass, dimensions, tires, or port areas.

The stage auditor's other starting points (2026-11-19), not read for these PRs:
[1987 North American specifications](https://www.automobile-catalog.com/car/1987/1639295/mazda_rx-7_turbo_ii.html),
[a transcription of the US specifications and ratios](https://www.rotarycarclub.com/rotary_forum/showthread.php?p=44127),
[the launch drag coefficient](https://features.csmonitor.com/1985/1107/hmazda.html) and
[1987 Mazda paint codes](https://paintref.com/cgi-bin/colorcodedisplay.cgi?manuf=Mazda&model=&year=1987).

## Volkswagen Beetle 1500 of 1968: sources versus authored

K takes OUT RUN's traffic Beetle for the Volkswagen Beetle 1500 of 1968 (K, 2026-11-24); nothing here claims the
original says so. `VOLKSWAGEN_BEETLE_1500_1968` is the 1968 model year's Type 1 / 113 Deluxe Sedan as sold in the US:
left-hand drive, the air-cooled 1,493 cc flat four, a four-speed manual and rear drive with the swing axle, without a
sunroof, with the upright "iron" tail lamps. Its listing selects the US car and the 4MT; its engine is shown as `F4`.
FREE PLAY's classes offer it through catalog membership, as every vehicle. Its numbers follow this ledger's
[conventions](#numerical-conventions-and-remaining-uncertainty); the estimates among them add no formula or rule and no
exception for this car.

K's decisions (2026-11-24) are the year and the specification, that it replaces the Mini 850 in OUT RUN's traffic, the
rear indicators as the model has them and the torque curve from the DIN figures. The source
column is the stage auditor's reading (2026-11-24) of parts sellers', magazines' and enthusiasts' pages, not read for
the PRs that wrote this section. The primary source, the 1968 owner's manual's tables, was a PDF without text, which the
auditor could not read.

| Item                  | Source (auditor's reading)                                                                     | Authored `VOLKSWAGEN_BEETLE_1500_1968`                                                         | Class                 |
| --------------------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | --------------------- |
| Length, width, height | 4,031 / 1,549 / 1,501 mm                                                                       | 4.031 / 1.549 / 1.501 m                                                                        | source                |
| Wheelbase             | 2,400 mm                                                                                       | Axles **1.392 / 1.008 m** from the CG: a rear share of 0.58 (no axle loads were read)          | source, estimate      |
| Tracks                | 1,311 / 1,350 mm                                                                               | 1.311 / 1.35 m                                                                                 | source                |
| Mass                  | 820 kg (792 to 821 kg by source)                                                               | **895 kg**: 820 + the 75 kg driver                                                             | source, calculated    |
| Engine                | Air-cooled flat four, OHV, 1,493 cc (83 × 69 mm), 7.5:1; idle 800 to 950 rpm                   | 1,493 cc, `cycle` 4, 7.5, idle 850                                                             | source                |
| Power, torque         | 44 PS DIN at 4,000 rpm, 100 N m at 2,000 rpm (K: DIN); 53 bhp SAE at 4,200, 78 lb-ft at 2,600  | Point 2: 100 N m at 2,000; point 3: 77.258453 N m at 4,000 (44 PS); the SAE figures not used   | source, K, calculated |
| Curve's other points  | —                                                                                              | 58 N m at 850 and 85 at 1,425 (0.58 and 0.85 of point 2's), 63.351931 at 4,500 (0.82 of 3's)   | estimate              |
| Redline               | No tachometer                                                                                  | **4,500 rpm**, a little above the power's                                                      | estimate              |
| Transmission          | 3.80, 2.06, 1.26, 0.89; final 4.125 (8:33)                                                     | As the source                                                                                  | source                |
| Tires                 | 5.60-15 on 4J × 15                                                                             | Radii 0.31 m (nominal 0.326, less the load's squash); inertias `25r²` / `27r²` = 2.403 / 2.595 | source, estimate      |
| Drag                  | —                                                                                              | `q = 0.5 × 1.225 × 0.48 × 1.80 m²` = **0.5292 kg/m**; Cd and the frontal area are estimates    | estimate              |
| CG height             | —                                                                                              | 0.53 m                                                                                         | estimate              |
| Inertias              | —                                                                                              | Box estimates **1,391 / 1,380 kg m²**                                                          | calculated            |
| Brakes                | —                                                                                              | 895 × 11.5 m/s², 65:35, × 0.31 m, to 25 N m: **2,075 / 1,125 N m**                             | game design           |
| Suspension            | Swing axle at the rear                                                                         | 1.5 Hz, 0.4, 0.3 m; the swing axle is not represented                                          | game design           |
| Valves                | Intake 35.5 mm, exhaust 32 mm, one each a cylinder; exhaust 44.5° BBDC to 4° ATDC at 1 mm lift | `valve` 0.032 m, `open` 0.3174 (228.5 / 720)                                                   | source                |
| Firing                | 1-4-3-2, at even intervals                                                                     | `firingPhases` 0, 0.25, 0.5, 0.75                                                              | source                |

### Representation in the current model

- Its four forward gears are shifted by the existing automatic shifts, as every car's. The swing axle's camber change
  and the rear engine's other effects beyond its mass share are not represented; its tire is the default tire.
- The torque curve is drawn from the DIN figures (K, 2026-11-24), not the US car's SAE gross ones.
- The valve's opening, 0.3174, is the cam's opening at 1 mm lift, so it is shorter than the other sounds' openings, which
  are taken seat to seat; the nominal opening was not found.
- Its pictures are baked from K's model in seven 1968 Beetle colors, SAVANNA BEIGE the default
  ([Model solids](image-assets.md#model-solids)); the wheels drawn are the tyre's nominal size, 0.326 m, while its
  driving keeps 0.31 m. The rear indicators above the tail lamps are amber, as the model has them (K); the 1968 US car's
  were red, amber from 1973.

### The Beetle on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures, which were not looked up, and not tuned:

| Measure                         | Measured                                                        |
| ------------------------------- | --------------------------------------------------------------- |
| 0–100 km/h                      | 20.3 s (60 mph in about 18.4 s)                                 |
| Quarter mile                    | About 21.1 s, at about 101 km/h (between the run's 1 s samples) |
| Speed after 240 s               | 129 km/h in fourth at 4,070 rpm, below the redline              |
| Redline speeds, first to fourth | 34, 62, 101, 143 km/h                                           |
| Shifts                          | 34, 62 and 101 km/h, at 2.7, 7.1 and 21.1 s                     |
| Braking from 100 km/h           | 2.57 s, 36.0 m                                                  |

It launches, shifts through all four gears and restarts from rest (65 km/h 8 s after stopping).

### The Beetle's sources

The stage auditor's reading (2026-11-24) of parts sellers', magazines' and enthusiasts' pages, not read for these PRs;
the pages are not listed here. The
1968 owner's manual's tables, the primary source for the mass and the axle loads, were not read. Not decided, for K
([NEXT](NEXT.md#stage-vw113--the-beetle-1500-of-1968-in-out-runs-traffic)): the estimates above and the valve's opening.

## Ford F-150 of 1975: sources versus authored

K takes OUT RUN's traffic pickup for the Ford F-150 of 1975 (K, 2026-11-25); nothing here claims the original says so.
`FORD_F_150_1975` is the 1975 Custom Regular Cab Styleside 4×2 on the 133 in wheelbase, the sixth-generation F-Series'
first F-150 in its first year: the 300 cu in inline six, the three-speed column manual and rear drive. Its listing
selects the 300 Six, the Regular Cab Styleside 4x2 and the 133 in wheelbase with the 3MT; its engine is shown as `I6`.
FREE PLAY's classes offer it through catalog membership, as every vehicle. Its numbers follow this ledger's
[conventions](#numerical-conventions-and-remaining-uncertainty); the estimates among them add no formula or rule and no
exception for this car.

K's decisions (2026-11-25) are the year and the specification, that it replaces the TOYOTA PICKUP in OUT RUN's traffic,
the dimensions as the sources give them, the model's large mirrors and rear step bumper (both options) kept, the
tailgate's outer face and both bumpers made smooth (the FORD lettering's relief and color gone), the box's inside in
the body's color, the rear bumper moved to the drawing's 25 mm behind the box, the tyres round and on the road, the
pictures' spacing (0.004 m) and the run after the manifold written as one tube. The source column is the stage
auditor's reading (2026-11-25), not read for the PRs that wrote this section, of Ford's 1975 pickup catalogue (**C**:
Ford Pickups '75, FDT-7510, July 1974, K's copy), Ford's 1976 Truck Body Builder's Layout Book of the same body (**D**,
the drawing named) and web pages (**W**).

| Item                 | Source (auditor's reading)                                                                                      | Authored `FORD_F_150_1975`                                                                                                                                  | Class              |
| -------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Length               | 215.58 in (5,476 mm) with the step bumper: 31.73 + 133.0 + 50.85 (D); 214.60 in (5,451 mm) to the box (76BB908) | **5.476 m**, with the step bumper                                                                                                                           | source             |
| Width                | Cab 79.08–79.16 in, box 79.06 in, front bumper 79.62 in (2,022 mm) (D)                                          | **2.022 m**, the front bumper                                                                                                                               | source             |
| Height               | 71.6 in (1,819 mm): an owner's post about a 1979 F-100, no support                                              | 1.819 m                                                                                                                                                     | unsupported        |
| Wheelbase, overhangs | 133.0 in (3,378 mm) (C, D); 31.73 / 49.87 in to the box's end (806 / 1,267 mm) (D)                              | Axles **1.4525 / 1.9255 m** from the CG: a rear share of 0.43 (an empty pickup)                                                                             | source, estimate   |
| Tracks               | 64.4 / 64.8 in (1,636 / 1,646 mm) (C)                                                                           | 1.636 / 1.646 m                                                                                                                                             | source             |
| Mass                 | GVW 6,050 lb less a payload of 2,275 lb with the driver (C): 3,775 lb (1,712 kg)                                | **1,787 kg**: 1,712 + the 75 kg driver                                                                                                                      | source, calculated |
| Engine               | 300 cu in (4,917 cc) OHV six, 4.00 × 3.98 in, 8.0:1 (C, W)                                                      | 4,917 cc, `cycle` 4, 8.0, idle 650 (an estimate)                                                                                                            | source, estimate   |
| Power, torque        | 120 hp net at 3,400 rpm, 223 lb-ft (302 N m) at 1,600 rpm (W); a 101 hp version is listed for the year          | Point 2: 302.347402 N m at 1,600; point 3: 251.326208 N m at 3,400 (120 hp)                                                                                 | source, calculated |
| Curve's other points | —                                                                                                               | 175.361493 N m at 650 and 256.995292 at 1,125 (0.58 and 0.85 of point 2's), 206.08749 at 4,000 (0.82 of 3's)                                                | estimate           |
| Redline              | No tachometer                                                                                                   | **4,000 rpm**, a little above the power's                                                                                                                   | estimate           |
| Transmission         | Three-speed, fully synchronized, column shift, 2.99 / 1.75 / 1.00 (C, parts tables); Ford 9 in axle (C)         | As the source; final **3.50** (only 3.25 or 3.50 could be narrowed to)                                                                                      | source, estimate   |
| Tires                | L78-15D on 5.5 in rims (C)                                                                                      | Radii 0.355 m (nominal 0.371, less the load's squash); inertias `25r²` / `27r²` = 3.151 / 3.403                                                             | source, estimate   |
| Drag                 | —                                                                                                               | `q = 0.5 × 1.225 × 0.55 × 3.0 m²` = **1.0106 kg/m**; Cd and the frontal area are estimates                                                                  | estimate           |
| CG height            | —                                                                                                               | 0.70 m                                                                                                                                                      | estimate           |
| Inertias             | —                                                                                                               | Box estimates **5,074 / 4,958 kg m²**                                                                                                                       | calculated         |
| Brakes               | —                                                                                                               | 1,787 × 11.5 m/s², 65:35, × 0.355 m, to 25 N m: **4,750 / 2,550 N m**                                                                                       | game design        |
| Suspension           | —                                                                                                               | 1.5 Hz, 0.4, 0.3 m                                                                                                                                          | game design        |
| Valves               | Intake 1.78 in, exhaust 1.56 in (39.6 mm), a later year's (W); exhaust 54° BBDC to 34° ATDC at 0.006 in (W)     | `valve` 0.0396 m, `open` 0.3722 (268 / 720)                                                                                                                 | source, estimate   |
| Firing               | 1-5-3-6-2-4, at even intervals (W)                                                                              | `firingPhases` 0 to 5/6 by sixths                                                                                                                           | source             |
| `exhaust.diameter`   | —                                                                                                               | **0.04 m**: the manifold's branch, about 35 mm, × 1.14                                                                                                      | estimate           |
| `exhaust.tubes`      | One outlet; 2.00 in pipe; silencer 6.00 in across, 27.00 in long; no catalyst on the F-150 (D, 76BB002)         | Six from the valves to junction 0, 0.32 / 0.20 / 0.10 / 0.32 / 0.20 / 0.10 m in firing order; one of **4.84 m** to the open (the drawing's layout, ±0.15 m) | source, estimate   |

The 205.28 in length in some tables is the chassis cab's, without the box, and is not used. 120 hp is taken because
the F-150, the heavier rating without a catalyst, is that version.

### The F-150 in the current model

- Its three forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](audio.md#observations-and-engine-sounds)): no expansion chamber, the log manifold's six tubes, the nearer its
  outlet the shorter, and the run after the manifold one tube (K, 2026-11-25).
- Its pictures are baked from K's model in eight 1975 Ford colors, WIND BLUE the default, at a spacing of 0.004 m
  ([Model solids](image-assets.md#model-solids)); the wheels drawn are the tyre's nominal size, 0.371 m, while its
  driving keeps 0.355 m. The large mirrors and the rear step bumper are options; the Custom's standard were small
  mirrors and no rear bumper.

### The F-150 on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures, which were not looked up, and not tuned:

| Measure                        | Measured                                                        |
| ------------------------------ | --------------------------------------------------------------- |
| 0–100 km/h                     | 14.4 s (60 mph in about 13.2 s)                                 |
| Quarter mile                   | About 19.3 s, at about 112 km/h (between the run's 1 s samples) |
| Speed after 240 s              | 147 km/h in third at 3,860 rpm, below the redline               |
| Redline speeds, first to third | 51, 87, 153 km/h                                                |
| Shifts                         | 51 and 87 km/h, at 4.2 and 10.2 s                               |
| Braking from 100 km/h          | 2.48 s, 35.2 m                                                  |

It launches, shifts through all three gears and restarts from rest (76 km/h 8 s after stopping).

### The F-150's sources

The stage auditor's reading (2026-11-25), not read for these PRs: Ford's 1975 pickup catalogue (FDT-7510, K's copy),
[Ford's 1976 Truck Body Builder's Layout Book](https://www.fordification.net/tech/bodybuilder76.htm) (drawings 76BB002
and 76BB908; the 1976 edition, of the same body) and web pages for the engine's power, torque, firing order, valves
and cam. The service manual's tables, the primary source for the engine, and the height table 76BB060 were not read.
Not decided, for K ([NEXT](NEXT.md#stage-f150--the-f-150-of-1975-in-out-runs-traffic)): the height, the estimates
above, the power (120 or 101 hp), the valves and cam (a later year's and an enthusiast's) and the exhaust's lengths.

## Chevrolet Corvette Stingray of 1970: sources versus authored

K takes OUT RUN's traffic Corvette for the Chevrolet Corvette Stingray of 1970 (K, 2026-11-25); nothing here claims the
original says so. `CORVETTE_C3_1970` is the 1970 model year's C3 Sport Coupe, Model 19437, as sold in the US: the ZQ3
Turbo-Fire 350 V8 (300 hp SAE gross), the Muncie M20 wide-ratio four-speed manual and rear drive. Its listing selects
the ZQ3 350, the M20 4-speed and the Sport Coupe; its engine is shown as `V8`. FREE PLAY's classes offer it through
catalog membership, as every vehicle. Its numbers follow this ledger's
[conventions](#numerical-conventions-and-remaining-uncertainty); the estimates among them add no formula or rule and no
exception for this car.

K's decisions (2026-11-25) are the year and the specification, that it replaces the CORVETTE C4 1984 in OUT RUN's
traffic (the C4 1984 stays, in no series), the shape as the model has it, the outer two rear lamps alone as brake
lamps, the power taken net as every car's and the eight colors. The source column is the stage auditor's reading
(2026-11-25), not read for the PRs that wrote this section, of GM Heritage Center's 1970 Chevrolet Corvette Vehicle
Information Kit (an image PDF of 159 pages: the February 1970 specifications and the AMA specifications; the pages in
brackets), and for the net power of GM's 1971 catalogue (K's copy).

| Item                  | Source (auditor's reading)                                                                                      | Authored `CORVETTE_C3_1970`                                                                                                                                                                                                                     | Class               |
| --------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| Length, width, height | 182.5 in (4,636 mm); widest 69.2 in (1,758 mm), front fender 69.0, rear 68.8 in; coupe 47.8 in (1,214 mm) (118) | 4.636 / 1.758 / 1.214 m                                                                                                                                                                                                                         | source              |
| Wheelbase, overhangs  | 98.0 in (2,489 mm); 40.6 / 43.9 in (1,031 / 1,115 mm) (118)                                                     | Axles **1.3028 / 1.1862 m** from the CG: rear share 0.5234 (below)                                                                                                                                                                              | source, calculated  |
| Tracks                | 58.7 / 59.4 in (1,491 / 1,509 mm) (118)                                                                         | 1.491 / 1.509 m                                                                                                                                                                                                                                 | source              |
| Mass                  | Coupe 1,598 front + 1,687 rear = 3,285 lb (1,490 kg); occupants' weight 28 % front, 72 % rear (155)             | **1,565 kg**: 1,490 + the 75 kg driver, the driver 28 % front; rear share 0.5234                                                                                                                                                                | source, calculated  |
| Engine                | 350 cu in OHV V8, 4.00 × 3.48 in, 10.25:1 (92, 134); idle 700 rpm, manual in neutral (92, 140)                  | 5,733 cc, `cycle` 4, 10.25, idle 700                                                                                                                                                                                                            | source              |
| Power, torque         | 300 hp gross at 4,800 rpm, 380 lb-ft at 3,200 rpm (92); 1971: 270 hp gross, 210 hp SAE net (catalogue)          | Net estimated by 210 / 270: point 2 400.719527 N m at 3,200; point 3 346.15537 N m at 4,800                                                                                                                                                     | source, K, estimate |
| Curve's other points  | —                                                                                                               | 232.417326 at 700 and 340.611598 at 1,950 (0.58 and 0.85 of point 2's), 283.847403 at 5,300 (0.82 of 3's)                                                                                                                                       | estimate            |
| Redline               | Not found                                                                                                       | **5,300 rpm** (the auditor's recollection, not checked)                                                                                                                                                                                         | estimate            |
| Transmission          | 2.52 / 1.88 / 1.46 / 1.00; final 3.36 standard (133, 92)                                                        | As the source                                                                                                                                                                                                                                   | source              |
| Tires                 | F70-15B on 15 × 8.00; loaded radius 12.6 in, 772 revolutions a mile at 45 mph (110)                             | Radii **0.332 m** (1,609.344 m / 772 / 2π); inertias `25r²` / `27r²` = 2.756 / 2.976                                                                                                                                                            | source, calculated  |
| Drag                  | —                                                                                                               | `q = 0.5 × 1.225 × 0.47 × 1.75 m²` = **0.5038 kg/m**; Cd and the frontal area are estimates                                                                                                                                                     | estimate            |
| CG height             | —                                                                                                               | 0.46 m, as the C4 1984's                                                                                                                                                                                                                        | estimate            |
| Inertias              | —                                                                                                               | Box estimates **3,206 / 2,995 kg m²**                                                                                                                                                                                                           | calculated          |
| Brakes                | —                                                                                                               | 1,565 × 11.5 m/s², 65:35, × 0.332 m, to 25 N m: **3,875 / 2,100 N m**                                                                                                                                                                           | game design         |
| Suspension            | —                                                                                                               | 1.5 Hz, 0.4, 0.3 m                                                                                                                                                                                                                              | game design         |
| Valves                | Exhaust head 1.495–1.505 in, lift 0.4100 in; exhaust 78° BBDC to 30° ATDC (288°) (137)                          | `valve` 0.0381 m, `open` 0.4 (288 / 720)                                                                                                                                                                                                        | source              |
| Firing                | 1-8-4-3-6-5-7-2; left bank 1-3-5-7, right 2-4-6-8 (134)                                                         | `firingPhases` by eighths; left bank to junction 0, right to 1                                                                                                                                                                                  | source              |
| `exhaust.diameter`    | GM gives the pipes 2.00 in outside (100, 138)                                                                   | **0.043 m**: the cast manifold's branch, about 38 mm, × 1.14                                                                                                                                                                                    | estimate            |
| `exhaust.tubes`       | Dual; two reverse-flow silencers (body 17.00 × 9.25 × 5.00 in); pipes 2.00 in outside; 2 in tails (100, 138)    | Each bank four from the valves to its junction, 0.10 m for the middle two and 0.20 m for the end two; one of **4.44 m** from each junction to the open (about 3.0 m of pipe, 1.30 m within the silencer, 0.14 m of tail, measured on the model) | source, estimate    |

### The Corvette Stingray in the current model

- Its four forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire.
- Its power is net, as every car's (K): the 1970 car has only gross figures, so the 1971 catalogue's ratio for the same
  basic engine (8.5:1), 210 hp net to 270 hp gross, is laid on the 1970 gross power and torque at GM's speeds: 233.3 hp
  (174.0 kW) at 4,800 rpm and 295.6 lb-ft (400.7 N m) at 3,200 rpm. It is an estimate.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](audio.md#observations-and-engine-sounds)): two banks apart (GM: dual, without a crossover), no expansion
  chamber, each bank's centre-outlet manifold's four tubes and the run after it one tube; the run within the
  reverse-flow silencer is counted in its length, as for the Beetle (K).
- Its pictures are baked from K's model in eight 1970 colors, MONZA RED the default
  ([Model solids](image-assets.md#model-solids)); its wheels are drawn at the radius its driving uses, 0.332 m.

### The Corvette Stingray on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures, which were not looked up, and not tuned:

| Measure                         | Measured                                                                            |
| ------------------------------- | ----------------------------------------------------------------------------------- |
| 0–100 km/h, 0–200 km/h          | 6.58 s (60 mph in about 6.3 s), 29.1 s                                              |
| Quarter mile                    | About 14.9 s, at about 156 km/h (between the run's 1 s samples)                     |
| Speed after 240 s               | 205 km/h in fourth at 5,530 rpm, above the 5,300 rpm redline, short of the fuel cut |
| Redline speeds, first to fourth | 78, 105, 135, 197 km/h                                                              |
| Shifts                          | 78, 105 and 135 km/h, at 4.7, 7.1 and 11.0 s                                        |
| Braking from 100 km/h           | 2.48 s, 35.0 m                                                                      |

It launches, shifts through all four gears and restarts from rest (113 km/h 8 s after stopping).

### The Corvette Stingray's sources

[GM Heritage Center's 1970 Chevrolet Corvette Vehicle Information Kit](https://www.gm.com/content/dam/company/no_search/heritage-archive-docs/vehicle-information-kits/chevrolet/1970-Chevrolet-Corvette.pdf)
(an image PDF, 159 pages) and GM's 1971 catalogue (K's copy), read by the stage auditor (2026-11-25) on the pages
cited above, not for these PRs. Not decided, for K
([NEXT](NEXT.md#stage-c3--the-corvette-stingray-of-1970-in-out-runs-traffic)): the net power's estimate, the redline,
the estimates above and the exhaust's lengths.

## Ford F-700 of 1980: sources versus authored

K takes a medium van truck for OUT RUN's traffic, the Ford F-700 of 1980 (K, 2026-11-25), added to the six, not in
place of one; nothing here claims the original says so. `FORD_F_700_1980` is the 1980 US F-700 (F70) 4×2 Regular Cab
on the 171 in wheelbase, the 370-4V gasoline V8 (gasoline for its sound, K), a five-speed manual and a two-speed rear
axle, with a 14 ft × 96 in dry van body. Its listing selects the 370-4V, the 4x2 / 171 in / 5MT and the 14 ft van
body; its engine is shown as `V8`. FREE PLAY's classes offer it through catalog membership, as every vehicle. Its
numbers follow this ledger's [conventions](#numerical-conventions-and-remaining-uncertainty); the estimates among them
add no formula or rule and no exception for this car, and its paired rear wheels add none to the wheels' inertia.
Since K's decision of 2026-11-30 the [Cargo CF6000 of 1986](#ford-cargo-cf6000-of-1986-sources-versus-authored) takes
its place in OUT RUN's traffic, and it runs in no series (K plans it for CISCO HEAT).

K's decisions (2026-11-25) are the year and the specification, that it is added to OUT RUN's traffic, the four key
colors (since 2026-11-30 the box's sides white with the SAYA BORG logo and the grille matte black, K), the wheels' grey discs, the eight colors and
the two-speed axle written as its high range alone (five forward gears). The source column is the stage auditor's
reading (2026-11-25), not read for the PRs that wrote this section: Ford's 1980 Revised Broadcast Booklet (**F**), a
1980 F-700 sold at auction, Purple Wave EA2806 (**P**, its listing and photographs), Commercial Car Journal of October
1980, p. 236, listing the 1981 trucks (**J**), Morgan's dry freight aluminum bodies (**M**, July 2013), the TTI crash
test report 404311-6, Figure 12, measuring a 1986 F700 van truck on a 5,245 mm wheelbase (**T**), and owners' forums
(**W**). The box's frame height, 1,099 mm, is K's source's value, which the auditor could not check.

| Item                  | Source (auditor's reading)                                                                                                       | Authored `FORD_F_700_1980`                                                                                                                                                    | Class              |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Identity              | F70, the F-700 gasoline (F); 370, eight cylinders, gasoline, manual "5, plus 2", GVWR 27,500 lb, 9-20 tyres (P)                  | The 370-4V, 5MT, the high range                                                                                                                                               | source, K          |
| Length, width, height | Wheelbase 171 in (P); BBC 102 in, front axle to cab back 69 in (J); box 4,410 × 2,438 × 2,169 mm, 959 kg (M)                     | **7.182 / 2.457 / 3.377 m**, the model measured (3.1 in image assets); the width the front fender                                                                             | source, calculated |
| Tracks                | 2,000 / 1,840 mm (T, the 1986 truck)                                                                                             | 2.0 / 1.823 m: the front as T, the rear the model's paired wheels' centre                                                                                                     | source, estimate   |
| Mass                  | 5,135 kg empty, 2,309 front, 2,726 rear (T, the 1986 truck with a longer box and frame)                                          | **4,955 kg**: about 4,880 empty (T less about 190 for the box and 65 for the frame) + the driver                                                                              | estimate           |
| Axles                 | Rear share 0.53 (T)                                                                                                              | **2.2149 / 2.1281 m** from the CG: a rear share of 0.51                                                                                                                       | estimate           |
| Engine                | 370 cu in (6,063 cc) OHV V8, 4.05 × 3.59 in (W, reading Ford's 1990 specifications)                                              | 6,063 cc, `cycle` 4; compression 8.0, idle 650 and redline 4,000 rpm estimates                                                                                                | source, estimate   |
| Power, torque         | 1990: 180 hp gross at 3,600, 286 lb-ft at 2,800; 163 hp, 270 lb-ft net (W); the 1980 370-4V's not found, J reads as 197 hp gross | Point 2: 366.070846 N m at 2,800; point 3: 322.419002 N m at 3,600 (163 hp, the 1990 net)                                                                                     | source, estimate   |
| Curve's other points  | —                                                                                                                                | 212.321091 at 650 and 311.160219 at 1,725 (0.58 and 0.85 of point 2's), 264.383581 at 4,000 (0.82 of 3's)                                                                     | estimate           |
| Transmission          | Five speeds, direct top, plus a two-speed axle (P); ratios not found                                                             | 6.99, 4.09, 2.24, 1.47, 1.00 (a forum's Clark 285V, "probably"); final 6.50, an Eaton two-speed's high range (6.50 / 9.04, another 1980 F-700); the low range not written (K) | estimate, K        |
| Tires                 | 9.00-20, about 1,019 mm across                                                                                                   | Radii 0.488 m (nominal 0.5095 less the F-150's share of squash); inertias `25r²` / `27r²` = 5.954 / 6.43                                                                      | estimate           |
| Drag                  | —                                                                                                                                | `q = 0.5 × 1.225 × 0.8 × 6.25 m²` = **3.0625 kg/m** (CdA 5.0 m²)                                                                                                              | estimate           |
| CG height             | —                                                                                                                                | 1.25 m                                                                                                                                                                        | estimate           |
| Inertias              | —                                                                                                                                | Box estimates **23,791 / 26,008 kg m²**                                                                                                                                       | calculated         |
| Brakes                | Hydraulic (P)                                                                                                                    | 4,955 × 11.5 m/s², 65:35, × 0.488 m, to 25 N m: **18,075 / 9,725 N m**                                                                                                        | game design        |
| Suspension            | Leaf springs (P)                                                                                                                 | 1.5 Hz, 0.4, 0.3 m                                                                                                                                                            | game design        |
| Firing                | 1-5-4-2-6-3-7-8; right bank 1-2-3-4, left 5-6-7-8 (W)                                                                            | `firingPhases` by eighths; the right bank to junction 0, the left to 1                                                                                                        | source             |
| `exhaust.valve`       | —                                                                                                                                | 0.042 m (the 385 family's exhaust valve, about 1.66 in), `open` 0.375 (270 / 720)                                                                                             | estimate           |
| `exhaust.diameter`    | —                                                                                                                                | **0.049 m**: the manifold's branch, about 43 mm, × 1.14                                                                                                                       | estimate           |
| `exhaust.tubes`       | No exhaust drawing of the 370 was read                                                                                           | Each bank 0.44 / 0.32 / 0.20 / 0.08 m to a rear outlet; 1.0 m (right) and 1.5 m (left) to junction 2; one of **2.7 m** to the open                                            | estimate           |

### The F-700 in the current model

- Its five forward gears, the two-speed axle's high range (K), are shifted by the existing automatic shifts, as every
  car's; its tire is the default tire. Its redline speed in fifth is about 113 km/h; at 90 km/h it runs at about 3,180
  rpm in fifth.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](audio.md#observations-and-engine-sounds)): the two banks' tubes meet in one tube to a single outlet, no
  expansion chamber, every number an estimate.
- Its pictures are baked from K's model in four key colors and eight colors, WHITE the default, at a spacing of
  0.004 m ([Model solids](image-assets.md#model-solids)); the wheels drawn are the tyre's nominal size, 0.5095 m, while
  its driving keeps 0.488 m. It is the first vehicle taller than the camera (3.377 m against 2 m), so its pictures are
  framed from its nearest point (F700-0).

### The F-700 on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures, which were not looked up, and not tuned:

| Measure                        | Measured                                                       |
| ------------------------------ | -------------------------------------------------------------- |
| 0–100 km/h                     | 37.5 s (60 mph in about 32.5 s)                                |
| Quarter mile                   | About 23.7 s, at about 88 km/h (between the run's 1 s samples) |
| Speed after 240 s              | 108 km/h in fifth at 3,840 rpm, below the redline              |
| Redline speeds, first to fifth | 16, 28, 51, 77, 113 km/h                                       |
| Shifts                         | 16, 28, 51 and 77 km/h, at 1.2, 2.4, 6.7 and 16.0 s            |
| Braking from 100 km/h          | 2.55 s, 35.4 m                                                 |

It launches, shifts through all five gears and restarts from rest (55 km/h 8 s after stopping).

### The F-700's sources

The stage auditor's reading (2026-11-25), not read for these PRs: Ford's 1980 Revised Broadcast Booklet, the Purple
Wave auction EA2806, Commercial Car Journal of October 1980, Morgan's dry freight bodies, the TTI report 404311-6 and
owners' forums, as above. No primary source for the 1980 370-4V's power, the gear and axle ratios, or the exhaust was
read. Not decided, for K ([NEXT](NEXT.md#stage-f700--the-f-700-of-1980-in-out-runs-traffic)): the estimates above.

## BMW 325i Convertible of 1987: sources versus authored

K takes a convertible for OUT RUN's traffic, the BMW 325i Convertible of 1987 (K, 2026-11-27), added to the others,
not in place of one; nothing here claims the original says so. `BMW_325I_CONVERTIBLE_1987` is the 1987 US E30 325i
Convertible, left-hand drive, with the M20B25 in-line six and a five-speed manual, its top folded and a driver in the
left seat. Its listing selects the M20B25, the 5MT and the 3.73 axle; its engine is shown as `I6`, its name as `325i`
(`325i Convertible` passes the 20-character limit of the year, two spaces and the name by two). FREE PLAY's classes
offer it through catalog membership, as every vehicle. Its numbers follow this ledger's
[conventions](#numerical-conventions-and-remaining-uncertainty); the estimates among them add no formula or rule and no
exception for this car.

The source column is the stage auditor's reading (2026-11-27) of BMW of North America's 1987 325i Convertible
catalogue ([PDF](https://www.auto-brochures.com/makes/BMW/3%20Series/BMW_US%203SeriesConvertible_1987.pdf)), BMW's
technical data for the M20 B 25 and a specification site (**S**), not read for the PR that wrote this section.

| Item                  | Source (auditor's reading)                                                   | Authored `BMW_325I_CONVERTIBLE_1987`                                                                                                                 | Class            |
| --------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| Length, width, height | 176.8 / 64.8 / 53.9 in (the height with the top raised)                      | 4.491 / 1.646 / 1.369 m                                                                                                                              | source           |
| Tracks, wheelbase     | 55.4 / 55.7 in; 101.2 in                                                     | 1.407 / 1.415 m; 2.5705 m                                                                                                                            | source           |
| Mass                  | 3,015 lb unladen                                                             | **1,443 kg**: 1,368 kg + the driver                                                                                                                  | source           |
| Axles                 | —                                                                            | **1.2595 / 1.311 m** from the CG: a front share of 0.51                                                                                              | estimate         |
| Engine                | 152.2 cu in (2,494 cc), 84 × 75 mm, 8.8:1                                    | 2,494 cc, `cycle` 4, 8.8; idle 760 and redline 6,400 rpm estimates                                                                                   | source, estimate |
| Power, torque         | 168 hp at 5,800, 164 lb-ft at 4,300 (SAE net)                                | Point 2: 222.354143 N m at 4,300; point 3: 206.256377 N m at 5,800                                                                                   | source           |
| Curve's other points  | —                                                                            | 128.965403 at 760 and 189.001022 at 2,530 (0.58 and 0.85 of point 2's), 169.130229 at 6,400 (0.82 of 3's)                                            | estimate         |
| Transmission          | 3.83 / 2.20 / 1.40 / 1.00 / 0.81; axle 3.73                                  | The same five ratios and final, shifted by the existing automatic shifts                                                                             | source           |
| Tires                 | 195/65 VR14                                                                  | Radii 0.3046 m (0.6092 m across); inertias `25r²` / `27r²` = 2.32 / 2.505                                                                            | calculated       |
| Drag                  | Cd 0.40                                                                      | `q = 0.5 × 1.225 × 0.40 × 1.86 m²` = 0.4557 kg/m; the frontal area **1.86 m²**                                                                       | source, estimate |
| CG height             | —                                                                            | 0.5 m                                                                                                                                                | estimate         |
| Inertias              | —                                                                            | Box estimates 2,751 / 2,651 kg m²                                                                                                                    | calculated       |
| Brakes                | —                                                                            | 1,443 × 11.5 m/s², 65:35, × 0.3046 m, to 25 N m: 3,275 / 1,775 N m                                                                                   | game design      |
| Suspension            | —                                                                            | 1.5 Hz, 0.4, 0.3 m                                                                                                                                   | game design      |
| Firing                | 1-5-3-6-2-4                                                                  | `firingPhases` by sixths; cylinders 1–3 to junction 0, 4–6 to junction 1                                                                             | source           |
| `exhaust.valve`       | 36 mm (BMW); lift 10.1 mm, 256° (S)                                          | 0.036 m, `open` 0.3556 (256 / 720)                                                                                                                   | source           |
| `exhaust.diameter`    | Pipes 45 mm (an owners' site)                                                | **0.041 m**: the manifold's branch, the valve's 36 mm, × 1.14                                                                                        | estimate         |
| `exhaust.tubes`       | "Twin-tube exhaust with twin tailpipes, catalytic converter" (the catalogue) | Each bank 0.25 / 0.17 / 0.10 m; two down pipes of 0.75 m to the converter; two parallel tubes of **4.1 m** to the rear silencer; two tails of 0.25 m | estimate         |

### The 325i Convertible in the current model

- Its five forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](audio.md#observations-and-engine-sounds)): the two pipes from the converter to the rear silencer are two
  tubes between the same two junctions, the first exhaust so written; every length is an estimate.
- Its pictures are baked from K's model in eight BMW colors, ALPINE WHITE the default, at a spacing of 0.004 m
  ([Model solids](image-assets.md#model-solids)). Its height is the catalogue's with the top raised, 1.369 m; the
  pictures show the top folded, the windscreen's frame at 1.366 m.

### The 325i Convertible on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                        | Measured                                               |
| ------------------------------ | ------------------------------------------------------ |
| 0–100 km/h, 0–200 km/h         | 8.03 s (60 mph in 7 to 8 s), 46.8 s                    |
| 0–400 m, 0–1,000 m             | 15.9 s, 29.1 s (between 1 s samples)                   |
| Speed after 240 s              | 216.6 km/h in fifth at 5,734 rpm, below the redline    |
| Redline speeds, first to fifth | 51, 90, 141, 197, 243 km/h                             |
| Shifts                         | 52, 90, 141 and 197 km/h, at 2.9, 6.5, 15.3 and 42.8 s |
| Braking from 100 km/h          | 2.57 s, 36.0 m                                         |

It launches, shifts through all five gears and restarts from rest (100 km/h 8 s after stopping).

### The 325i Convertible's sources

The stage auditor's reading (2026-11-27), not read for these PRs: BMW of North America's 1987 325i Convertible
catalogue, BMW's technical data for the M20 B 25, a specification site for the cam's lift and duration, a parts seller
and an owners' site for the exhaust, and refinish color charts for the colors
([Model solids](image-assets.md#model-solids)). No exhaust drawing was read. Not decided, for K
([NEXT](NEXT.md#stage-e30--the-325i-convertible-of-1987-in-out-runs-traffic)): the estimates above.

## Nissan 300ZX Turbo of 1984: sources versus authored

K takes the Nissan 300ZX Turbo of 1984, the two-seater, in the 300ZX 2+2 of 1984's place (K, 2026-11-30 and 12-01):
for TOP SPEED's traffic, and its police car beside it; nothing here claims an original says so.
`NISSAN_300ZX_TURBO_1984` is the 1984 US 300ZX Turbo (Z31, Nissan's `HL-JTU`): the car for the US but California, with
the standard roof, two seats, GL trim, the VG30ET V6 with one turbocharger and the five-speed manual. Its listing
selects the VG30ET, the 5MT and the 3.545 axle; its engine is shown as `V6T`, its name as `300ZX Turbo`. FREE PLAY's
classes offer it through catalog membership, as every vehicle. Its numbers follow this ledger's
[conventions](#numerical-conventions-and-remaining-uncertainty); the estimates among them add no formula or rule and no
exception for this car. Its selection order is 52, the 2+2's.

The source column is the stage auditor's reading (2026-12-01) of Nissan's 1984 300ZX service manual (the copy at
[xenonzcar.com](https://xenonzcar.com/z31/FSM/1984/GI.pdf), by its page codes) and of secondary sources (**S**), not read
for the PR that wrote this section.

| Item                  | Source (auditor's reading)                                                                       | Authored `NISSAN_300ZX_TURBO_1984`                                                                        | Class            |
| --------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | ---------------- |
| Model                 | `HL-JTU`: standard roof, US except California, 2-seater, GL, VG30ET, BW T-5, R200 (GI-8)         | The same car                                                                                              | source           |
| Length, width, height | 4,335 / 1,725 (with the side molding) / 1,295 mm, 2-seater (GI-13)                               | 4.335 / 1.725 / 1.295 m                                                                                   | source           |
| Tracks, wheelbase     | 1,415 / 1,435 mm; 2,320 mm (GI-13)                                                               | 1.415 / 1.435 m; 2.32 m                                                                                   | source           |
| Mass                  | 3,050 lb (1,383 kg) (**S**, Hemmings; Car and Driver's road test 3,120 lb)                       | **1,458 kg**: 1,383 kg + the 75 kg driver                                                                 | source, estimate |
| Axles                 | —                                                                                                | **1.1136 / 1.2064 m** from the CG: a rear share of 0.48, the 2+2's                                        | estimate         |
| Engine                | 2,960 cc, 87 × 83 mm, 7.8:1 (EM-38); idle 700 rpm (MA-14, the page titled VG30E)                 | 2,960 cc, `cycle` 4, 7.8; idle 700                                                                        | source           |
| Power, torque         | 200 hp at 5,200, 227 lb-ft at 3,600 (**S**, xenonzcar.com's specifications)                      | Point 3: 307.770674 N m at 3,600; point 4: 273.881125 N m at 5,200                                        | source           |
| Curve's other points  | —                                                                                                | 178.506991 at 700 and 261.605073 at 2,150 (0.58 and 0.85 of point 3's), 224.582522 at 6,000 (0.82 of 4's) | estimate         |
| Redline               | —                                                                                                | **6,000 rpm**; the check holds ((1 − 0.82) × 5,200 / (6,000 − 5,200) = 1.17 ≥ 1)                          | estimate         |
| Transmission          | 3.350 / 2.056 / 1.376 / 1.000 / 0.779 (MT-30); axle 3.545 (PD-11)                                | The same five ratios and final, shifted by the existing automatic shifts                                  | source           |
| Tires                 | P215/60R15 (GI-8)                                                                                | Radii **0.3195 m**, half the nominal 639 mm; inertias `25r²` / `27r²` = 2.552 / 2.756                     | estimate         |
| Drag                  | —                                                                                                | 0.3418 kg/m, the 2+2's                                                                                    | estimate         |
| CG height             | —                                                                                                | 0.5 m, the 2+2's                                                                                          | estimate         |
| Inertias              | —                                                                                                | Box estimates 2,645 / 2,487 kg m²                                                                         | calculated       |
| Brakes                | —                                                                                                | 1,458 × 11.5 m/s², 65:35, × 0.3195 m, to 25 N m: 3,475 / 1,875 N m                                        | game design      |
| Suspension            | —                                                                                                | 1.5 Hz, 0.4, 0.3 m                                                                                        | game design      |
| Firing                | 1-2-3-4-5-6; the right bank 1-3-5, the left 2-4-6 (EM-38)                                        | `firingPhases` by sixths; the right bank to junction 0, the left to junction 1                            | source           |
| `exhaust.valve`       | Head 35.0–35.2 mm; open from 62° BBDC to 10° ATDC (EM-38, EM-40)                                 | 0.0351 m, `open` 0.35 (252 / 720), as the 2+2's                                                           | source           |
| `exhaust.diameter`    | —                                                                                                | **0.040 m**: the valve's 35.1 mm × 1.14                                                                   | estimate         |
| `exhaust.tubes`       | The turbocharger on the right bank's manifold, a pipe from the left's to it (**S**; FE not read) | Each bank 0.30 / 0.19 / 0.08 m; the crossing pipe **0.6 m**; one tube of **4.45 m**; two tails of 0.25 m  | estimate         |

Its reach, half the diagonal of its length and width, is 2.33 m, under the 4 m limit.

### The 300ZX Turbo in the current model

- Its five forward gears are shifted by the existing automatic shifts, as every car's; its turbocharger is not
  represented apart from the published torque curve; its tire is the default tire.
- Its driving and its pictures keep the same tyre size: the rolling radius, 0.3195 m, is half the P215/60R15's 639 mm.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](audio.md#observations-and-engine-sounds)): the left bank's pipe crossing to the right's, where the
  turbocharger stands, one tube to the muffler, then two tails; the turbine is not modelled, and every length is an
  estimate. The loudness measurement runs it to −42.0 LUFS, not heard.
- Its pictures are baked from K's model in the 2+2's eight Nissan colors, REGATTA RED the default, at a spacing of
  0.004 m ([Model solids](image-assets.md#model-solids)).

### The 300ZX Turbo on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                        | Measured                                               |
| ------------------------------ | ------------------------------------------------------ |
| 0–100 km/h, 0–200 km/h         | 6.45 s (60 mph in 6.1 s), 27.0 s                       |
| 0–400 m, 0–1,000 m             | 14.7 s, 26.7 s (between 1 s samples)                   |
| Speed after 240 s              | 250.4 km/h in fifth at 5,777 rpm, below the redline    |
| Redline speeds, first to fifth | 61, 99, 148, 204, 262 km/h                             |
| Shifts                         | 61, 99, 148 and 204 km/h, at 3.1, 6.4, 13.3 and 28.7 s |
| Braking from 100 km/h          | 2.55 s, 35.9 m                                         |

It launches, shifts through all five gears and restarts from rest (113 km/h 8 s after stopping).

### The police 300ZX Turbo of 1984

`NISSAN_300ZX_TURBO_POLICE_1984` is the 300ZX Turbo of 1984 as a police car (K, 2026-11-30 and 12-01), in the police
300ZX 2+2's place: its definition is a second file of the same values, which a test holds equal, its listing names the
300ZX Turbo's sound, and on the flat it measures as the 300ZX Turbo; its selection order is 53, the police 2+2's. It differs in its
pictures alone: baked from K's second model, the 300ZX Turbo's body with a roof lamp, after CISCO HEAT's sedans (white
doors, the roof the body's color), in four liveries, RED & WHITE the default ([Model solids](image-assets.md#model-solids)).
It is a police car that never was. Its roof lamp is part of its pictures; it does not introduce flashing, sirens or
pursuit AI. No series runs it yet.

### The 300ZX Turbo's sources

The stage auditor's reading (2026-12-01), not read for these PRs: Nissan's 1984 300ZX service manual (GI-8, GI-13,
EM-38, EM-40, MA-14, MT-30, PD-11), Hemmings and Car and Driver for the mass, xenonzcar.com's specifications for the
power and torque, and a refinish paint list for the colors ([Model solids](image-assets.md#model-solids)). The manual's
turbo exhaust (the FE chapter) was not read. Not decided, for K
([NEXT](NEXT.md#stage-zt--the-300zx-turbo-of-1984-and-its-police-car-in-the-22s-place)): the estimates and secondary
values above. The 2+2's values, which some of them keep, were the stage auditor's reading of the same manual (2026-11-27).

## Ford Econoline E-150 of 1983: sources versus authored

K takes a van for OUT RUN's traffic, the Ford Econoline E-150 Regular Van of 1983 (K, 2026-11-27), added to the others,
not in place of one; nothing here claims the original says so. `FORD_ECONOLINE_E_150_1983` is the 1983 US E-150 Regular
Van on the 138 in wheelbase with the 4.9 L (300 cu in) inline six and the four-speed overdrive manual. Its listing
selects the 4.9L I-6, the Regular Van on 138 in and the 4-speed overdrive MT; its engine is shown as `I6`, its name as
`E-150` (`Econoline E-150` with the year passes the 20-character limit, as the F-150's). FREE PLAY's classes offer it
through catalog membership, as every vehicle. Its numbers follow this ledger's
[conventions](#numerical-conventions-and-remaining-uncertainty); the estimates among them add no formula or rule and no
exception for this van.

The source column is the stage auditor's reading (2026-11-27) of Ford's 1983 Econoline catalogue (**C**, pages 12 and
13, [PDF](https://xr793.com/wp-content/uploads/2022/10/1983-Ford-Econoline.pdf)) and of web pages (**W**: carweek.com,
bullnosegarage.com, fordgarage.com's table from Ford's 1983 TOD and SROD manuals, automobile-catalog.com), not read for
the PR that wrote this section. No Ford source of 1983 for the engine, the gears or the axle was read.

| Item                  | Source (auditor's reading)                                                                                                          | Authored `FORD_ECONOLINE_E_150_1983`                                                                                  | Class              |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Length, width, height | 206.8 in (5,253 mm) bumper to bumper, 79.9 in (2,029 mm), 81.0 in (2,057 mm) empty, E-150 on 138 in (C)                             | 5.253 / 2.03 / 2.057 m                                                                                                | source             |
| Tracks, wheelbase     | 69.4 / 67.0 in (1,763 / 1,702 mm); 138 in (3,505 mm) (C)                                                                            | 1.763 / 1.702 m; 3.5052 m                                                                                             | source             |
| Mass                  | GVWR 5,850 lb less a payload of 1,940 lb (C): 3,910 lb (1,774 kg); 3,736 lb for a 124 in cargo van (W)                              | **1,849 kg**: 1,774 + the 75 kg driver; the engine and gearbox chosen are not allowed for                             | source, estimate   |
| Axles                 | —                                                                                                                                   | **1.5773 / 1.9279 m** from the CG: a front share of 0.55 (the engine over the front axle, empty)                      | estimate           |
| Engine                | 4.00 × 3.98 in six (W), 4,917 cc, 8.0:1 (W), the F-150 of 1975's engine                                                             | 4,917 cc, `cycle` 4, 8.0; idle **650** (the F-150's)                                                                  | source, estimate   |
| Power, torque         | 115 hp at 3,000, 223 lb-ft at 1,600 (W, the 1983 E-150 and F-150); 117 hp at 3,400 and 122 hp at 3,000 with 255 lb-ft elsewhere (W) | Point 3: 302.347402 N m at 1,600; point 4: 272.968187 N m at 3,000 (115 hp)                                           | source             |
| Curve's other points  | —                                                                                                                                   | 175.361493 at 650 and 256.995292 at 1,125 (0.58 and 0.85 of point 3's), 223.833914 at 3,500 (0.82 of 4's)             | estimate           |
| Redline               | —                                                                                                                                   | **3,500 rpm**: the curve's check needs 3,540 or below for the power to peak at 3,000 rpm                              | estimate           |
| Transmission          | 3.25 / 1.92 / 1.00 and 0.7837 or 0.7087 (W, Ford's TOD and SROD tables; 0.7087 the F-150 4.9L's usual)                              | 3.25 / 1.92 / 1.00 / **0.71**, shifted by the existing automatic shifts; final **3.50** (the F-150's; no source)      | source, estimate   |
| Tires                 | P225/75R15SL, standard on the 5,850 lb GVWR (C)                                                                                     | Radii 0.3593 m (0.7185 m across); inertias `25r²` / `27r²` = 3.227 / 3.486                                            | source, calculated |
| Drag                  | —                                                                                                                                   | `q = 0.5 × 1.225 × 0.50 × 3.4 m²` = **1.0413 kg/m**; Cd and the frontal area are estimates                            | estimate           |
| CG height             | —                                                                                                                                   | **0.75 m**, above the F-150's 0.70                                                                                    | estimate           |
| Inertias              | —                                                                                                                                   | Box estimates 4,887 / 4,904 kg m²                                                                                     | calculated         |
| Brakes                | —                                                                                                                                   | 1,849 × 11.5 m/s², 65:35, × 0.3593 m, to 25 N m: 4,975 / 2,675 N m                                                    | game design        |
| Suspension            | —                                                                                                                                   | 1.5 Hz, 0.4, 0.3 m                                                                                                    | game design        |
| Valves, firing        | The F-150 of 1975's: exhaust 1.56 in, 54° BBDC to 34° ATDC; 1-5-3-6-2-4 (W)                                                         | `valve` 0.0396 m, `open` 0.3722; `firingPhases` by sixths                                                             | source, estimate   |
| `exhaust.diameter`    | —                                                                                                                                   | **0.04 m**, the F-150's                                                                                               | estimate           |
| `exhaust.tubes`       | —                                                                                                                                   | The F-150's six along the log manifold to junction 0; one of **5 m** to the open behind the right rear wheel (±0.3 m) | estimate           |

### The Econoline E-150 in the current model

- Its four forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](audio.md#observations-and-engine-sounds)): the F-150's manifold, then one tube of 5 m, the catalyst and
  silencer counted in its length; no drawing was read. The loudness measurement runs it to −46.2 LUFS (the F-150's is
  −45.9), not heard.
- Its pictures are baked from K's model, a converted van, in eight Ford colors, LIGHT DESERT TAN the default, at a
  spacing of 0.004 m ([Model solids](image-assets.md#model-solids)). Its length is Ford's bumper to bumper, 5.253 m; the
  front guard and the rear spare tyre stand outside it.

### The Econoline E-150 on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
van's figures and not tuned:

| Measure                         | Measured                                             |
| ------------------------------- | ---------------------------------------------------- |
| 0–100 km/h                      | 16.55 s (60 mph in 15.3 s); 200 km/h not reached     |
| 0–400 m, 0–1,000 m              | 19.8 s, 37.4 s (between 1 s samples)                 |
| Speed after 240 s               | 137.0 km/h in fourth at 2,525 rpm, below the redline |
| Redline speeds, first to fourth | 42, 71, 135, 191 km/h                                |
| Shifts                          | 42, 71 and 135 km/h, at 3.2, 7.2 and 43.0 s          |
| Braking from 100 km/h           | 2.48 s, 35.1 m                                       |

It launches, shifts through all four gears and restarts from rest (73 km/h 8 s after stopping).

### The Econoline E-150's sources

The stage auditor's reading (2026-11-27), not read for these PRs: Ford's 1983 Econoline catalogue, web pages for the
engine's bore, stroke, compression, power and torque and for the overdrive's ratios, and refinish color charts for the
colors ([Model solids](image-assets.md#model-solids)). No Ford source of 1983 for the engine, the gears, the axle or the
exhaust, and no drawing of the exhaust, was read. Not decided, for K
([NEXT](NEXT.md#stage-e150--the-econoline-e-150-of-1983-in-out-runs-traffic)): the estimates above.

## Morris 850 of 1960: sources versus authored

K takes a Morris 850 of 1960 for TURBO OUTRUN's traffic (K, 2026-11-30), to replace the Austin Mini 850 of 1964 there;
nothing here claims the original says so. `MORRIS_850_1960` is BMC's ADO15 (Mark I) as BMC sold it in the United States
in 1960 under the name Morris 850: left-hand drive, the 848 cc A-series inline four across the front, a four-speed
manual and front drive on rubber springs. The name is the stage auditor's choice: K's model has the Morris grille and
badges, and BMC's US sheet of 1960 offers the car both as the Austin 850 and as the Morris 850. Its listing selects the
US car and the 4MT; its engine is shown as `I4`, its identifier as BMC's project code `ADO15`. FREE PLAY's classes
offer it through catalog membership, as every vehicle. Its numbers follow this ledger's
[conventions](#numerical-conventions-and-remaining-uncertainty); the estimates among them add no formula or rule and no
exception for this car.

The source column is the stage auditor's reading (2026-11-30), not read for the PR that wrote this section, of:

- **A**, BMC's US dealer sheet "Austin 850 / Morris 850" (#1124-J/BW, 1,200M-2/60), a primary source, read from a
  seller's photograph ([tulipstuff.com](https://tulipstuff.com/products/austin-850-morris-850-dealer-sales-specification-sheet-1960));
- **B**, the General Data of BMC's workshop manual AKD 4935, a primary source read through OCR, whose table of
  dimensions has its columns shifted ([manuals.online](https://manuals.online/bmw/automobile/mini-cooper-1968/instruction-manual/v1jz));
- **C**, a transcription of a Morris Mini handbook's Technical Information, a **secondary** source of no stated edition
  or year ([komunikacjatechnicznavistula.github.io](https://komunikacjatechnicznavistula.github.io/morris-mini/docs/technical-information.html));
- **D**, Motor Sport of September 1959, "Revolutionary New British Small Cars"
  ([motorsportmagazine.com](https://www.motorsportmagazine.com/archive/article/september-1959/28/revolutionary-new-british-small-cars/)).

| Item                  | Source (auditor's reading)                                                                        | Authored `MORRIS_850_1960`                                                                                       | Class              |
| --------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------ |
| Length, width, height | 10 ft 0¼ in (3,054 mm), 4 ft 7½ in (1,410 mm), 4 ft 5 in (1,346 mm) empty (C; D 10 ft, 4 ft 7 in) | 3.054 / 1.41 / 1.346 m                                                                                           | secondary source   |
| Tracks, wheelbase     | 3 ft 11¾ in / 3 ft 9⅞ in (1,213 / 1,165 mm) (A, D; later B and C 1,205 mm front); 2,036 mm (B, C) | 1.213 / 1.165 m, the 1960 car's; 2.036 m                                                                         | source             |
| Mass                  | 1,294 lb (587 kg), the rubber-sprung car empty (B, C); about 11½ cwt (584 kg) (D)                 | **662 kg**: 587 + the 75 kg driver                                                                               | source, calculated |
| Axles                 | —                                                                                                 | **0.8144 / 1.2216 m** from the CG: a rear share of 0.40, the Mini 850's (no axle loads were read)                | estimate           |
| Engine                | 848 cc, 8.3:1 (A, B); idle about 500 rpm (B, an OCR reading whose row is unclear)                 | 848 cc, `cycle` 4, 8.3; idle **500**                                                                             | source, estimate   |
| Power, torque         | 34 bhp net at 5,500 rpm (D; 38 gross); 44 lb-ft at 2,900 rpm (B); A and B give no power           | Point 3: 59.65599 N m at 2,900; point 4: 44.020174 N m at 5,500 (34 bhp)                                         | source             |
| Curve's other points  | —                                                                                                 | 34.600474 at 500 and 50.707591 at 1,700 (0.58 and 0.85 of point 3's), 36.096543 at 6,000 (0.82 of 4's)           | estimate           |
| Redline               | —                                                                                                 | **6,000 rpm**, the Mini 850's; the curve's check holds ((1 − 0.82) × 5,500 / (6,000 − 5,500) = 1.98 ≥ 1)         | estimate           |
| Transmission          | 3.627 / 2.172 / 1.412 / 1.000 (B); overall 13.657 / 8.176 / 5.317 / 3.765 (A); final 3.765 (A, B) | As the source, shifted by the existing automatic shifts                                                          | source             |
| Tires                 | Dunlop 5.20-10 (A); 1,073 revolutions a mile (D)                                                  | Radii **0.239 m**, rolling (0.2387 from D); inertias `25r²` / `27r²` = 1.428 / 1.542                             | source, calculated |
| Drag                  | —                                                                                                 | **0.5145 kg/m**, the Mini 850's; no Cd or frontal area was read                                                  | estimate           |
| CG height             | —                                                                                                 | **0.52 m**, the Mini 850's                                                                                       | estimate           |
| Inertias              | —                                                                                                 | Box estimates 624 / 614 kg m²                                                                                    | calculated         |
| Brakes                | —                                                                                                 | 662 × 11.5 m/s², 65:35, × 0.239 m, to 25 N m: 1,175 / 625 N m                                                    | game design        |
| Suspension            | Rubber cones (not represented)                                                                    | 1.5 Hz, 0.4, 0.3 m                                                                                               | game design        |
| Valves, firing        | Exhaust valve head 1.000 in, lift 0.285 in; opens 40° BBDC, closes 10° ATDC (B); 1-3-4-2          | `valve` 0.0254 m (π d lift exceeds the head's area), `open` 0.3194 (230 / 720); `firingPhases` by quarters       | source             |
| `exhaust.diameter`    | —                                                                                                 | **0.035 m**, the Mini 850's                                                                                      | estimate           |
| `exhaust.tubes`       | —                                                                                                 | Four branches of **0.2 m** in the cast manifold to junction 0; one pipe of **2.5 m** along K's model to the open | estimate           |

### The Morris 850 in the current model

- Its four forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire,
  and its rubber springs are the ledger's springs.
- Its driving keeps the rolling radius, 0.239 m, while its pictures draw the tyre's nominal size, 0.250 m, as the
  Beetle's do. The Mini 850's first gear was 3.765, the final's number; the 1960 car's, read in B, is 3.627.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](audio.md#observations-and-engine-sounds)): the valve and its opening from B, the tubes estimates with no
  drawing read, the single rear silencer counted once in the 2.5 m pipe. The loudness measurement runs it to
  −45.3 LUFS (the Mini 850's is −46.1), not heard.
- Its pictures are baked from K's model in three colors, CHERRY RED the default, at a spacing of 0.004 m
  ([Model solids](image-assets.md#model-solids)).

### The Morris 850 on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                         | Measured                                             |
| ------------------------------- | ---------------------------------------------------- |
| 0–100 km/h                      | 21.2 s (60 mph in 18.9 s); 200 km/h not reached      |
| 0–400 m, 0–1,000 m              | 21.2 s, 41.1 s (between 1 s samples)                 |
| Speed after 240 s               | 120.1 km/h in fourth at 5,039 rpm, below the redline |
| Redline speeds, first to fourth | 40, 66, 102, 144 km/h                                |
| Shifts                          | 40, 66 and 102 km/h, at 3.6, 8.1 and 22.7 s          |
| Braking from 100 km/h           | 2.82 s, 39.6 m                                       |

It launches, shifts through all four gears and restarts from rest (65 km/h 8 s after stopping). The Mini 850, measured
the same way, reaches 100 km/h in 22.6 s and 119.7 km/h after 240 s.

### The Morris 850's sources

The stage auditor's reading (2026-11-30) of A, B, C and D above, not read for these PRs; B's original pages, as
pictures, could not be opened. No axle loads, Cd, frontal area or drawing of the exhaust was read. Not decided, for K
([NEXT](NEXT.md#stage-m850--the-morris-850-of-1960-in-turbo-outruns-traffic)): the estimates and the secondary values
above, the idle's reading, the colors and their names.

## Ford Cargo CF6000 of 1986: sources versus authored

K takes a cab-over van truck for OUT RUN's and TURBO OUTRUN's traffic, the Ford Cargo CF6000 of 1986 (K, 2026-11-30);
nothing here claims either original says so. `FORD_CARGO_CF_6000_1986` is the 1986 US Cargo CF6000 on the 153 in
wheelbase, the shortest of the three, with Ford's 6.6 L turbocharged direct-injection diesel inline six, a five-speed
manual with a direct top and a single-speed 4.88 axle, and a 16 ft × 96 in Morgan dry van body, the F-700's of 1980
lengthened by 2 ft. Its listing selects the 6.6L turbo diesel, the 153 in / 5MT and the 16 ft van body; its engine is
shown as `I6`, its name as `Cargo CF6000`. FREE PLAY's classes offer it through catalog membership, as every vehicle.
Its numbers follow this ledger's [conventions](#numerical-conventions-and-remaining-uncertainty); the estimates among
them add no formula or rule and no exception for this truck.

The source column is the stage auditor's reading (2026-11-30) of Ford's 1986 Cargo catalogue (**C**,
[PDF](https://xr793.com/wp-content/uploads/2022/09/1986-Ford-Cargo-Trucks.pdf)), not read for the PR that wrote this
section. No CF6000 with a 16 ft body was found on record (a 20 ft one of 1986 and of 1988 were, in secondary sources),
nor whether Morgan sold a 16 ft × 96 in body in 1986; K took a real CF6000 with a real 16 ft body. A 20 ft or 18 ft body
would put the truck's reach, half the diagonal of its length and painted width, over the 4 m limit; this one's is
3.874 m.

| Item                  | Source (auditor's reading)                                                                            | Authored `FORD_CARGO_CF_6000_1986`                                                                                              | Class              |
| --------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Length, width, height | Wheelbase 153 in (3,886 mm); bumper to front axle 52.7 in (BBC 82.7 less 30) (C); the box an estimate | **7.306 / 2.581 / 3.414 m**, the model measured; the width its widest painted part, the cab (2.718 m with the mirrors)          | source, calculated |
| Tracks                | Front 80.4 in (2,042 mm) (C)                                                                          | 2.042 / 1.872 m: the front as C, the rear the model's paired wheels' centre                                                     | source, calculated |
| Mass                  | GVW 26,500 lb (C); no empty weight found                                                              | **5,425 kg**: the chassis, the box and the driver                                                                               | estimate           |
| Axles                 | —                                                                                                     | 2.0208 / 1.8654 m from the CG, the model measured                                                                               | estimate           |
| Engine                | 6.6 L (401 cu in) turbo diesel six, 4.4 × 4.4 in, 17.0:1, governed at 2,600 rpm (C)                   | 6,578 cc, `cycle` 4, 17.0; idle **700** and redline **2,850 rpm**, above the governor                                           | source, estimate   |
| Power, torque         | 165 bhp gross at 2,600, 388 lb-ft at 1,600, 49 states (C)                                             | Point 3: 526.057364 N m at 1,600; point 4: 451.903855 N m at 2,600 (165 bhp)                                                    | source             |
| Curve's other points  | —                                                                                                     | 305.113271 at 700 and 447.148759 at 1,150 (0.58 and 0.85 of point 3's), 370.561161 at 2,850 (0.82 of 4's)                       | estimate           |
| Transmission          | Five-speed manual, direct top; axle 4.88, the CF6000's standard (C); ratios not given                 | **6.99 / 4.09 / 2.24 / 1.47 / 1.00**, the F-700's (the Clark five-speed's not read); final 4.88                                 | estimate, source   |
| Tires                 | 10R22.5 (C)                                                                                           | Radii 0.488 m (1.019 m across, an estimate, less the F-150's share of squash); inertias `25r²` / `27r²` = 5.954 / 6.43          | source, estimate   |
| Drag                  | —                                                                                                     | `q = 0.5 × 1.225 × 0.8 × 6.25 m²` = **3.0625 kg/m**, the F-700's                                                                | estimate           |
| CG height             | —                                                                                                     | 1.25 m, the F-700's                                                                                                             | estimate           |
| Inertias              | —                                                                                                     | Box estimates 27,143 / 29,400 kg m²                                                                                             | calculated         |
| Brakes                | —                                                                                                     | 5,425 × 11.5 m/s², 65:35, × 0.488 m, to 25 N m: 19,800 / 10,650 N m                                                             | game design        |
| Suspension            | —                                                                                                     | 1.5 Hz, 0.4, 0.3 m                                                                                                              | game design        |
| Firing                | An inline six, 1-5-3-6-2-4                                                                            | `firingPhases` by sixths                                                                                                        | estimate           |
| `exhaust.valve`       | —                                                                                                     | **0.041 m**, `open` 0.3611 (260 / 720)                                                                                          | estimate           |
| `exhaust.diameter`    | —                                                                                                     | **0.047 m**: the valve × 1.14                                                                                                   | estimate           |
| `exhaust.tubes`       | No drawing read                                                                                       | A log manifold to the turbocharger at its middle, 0.34 / 0.21 / 0.07 m from a 137 mm bore spacing; one of **3.5 m** to the open | estimate           |

### The Cargo CF6000 in the current model

- Its five forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire.
  OUT RUN's traffic at 90 km/h runs it in fifth at about 2,390 rpm.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](audio.md#observations-and-engine-sounds)): it sounds as a petrol inline six; the kernel has no form for a
  diesel's combustion or a turbine, and none is added. The loudness measurement runs it to −45.6 LUFS, not heard.
- Its pictures are baked from K's model in the F-700's eight colors, WHITE the default, the SUPER OUTRIDE logo in the
  keys' colors, at a spacing of 0.004 m ([Model solids](image-assets.md#model-solids)).

### The Cargo CF6000 on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
truck's figures and not tuned:

| Measure                        | Measured                                            |
| ------------------------------ | --------------------------------------------------- |
| 0–100 km/h                     | 41.0 s (60 mph in 35.6 s)                           |
| 0–400 m, 0–1,000 m             | 24.0 s, 46.6 s (between 1 s samples)                |
| Speed after 240 s              | 106.2 km/h in fifth at 2,825 rpm, below the redline |
| Redline speeds, first to fifth | 15, 26, 48, 73, 107 km/h                            |
| Shifts                         | 16, 26, 48 and 73 km/h, at 1.1, 2.2, 6.2 and 15.1 s |
| Braking from 100 km/h          | 2.55 s, 36.4 m                                      |

It launches, shifts through all five gears and restarts from rest (54 km/h 8 s after stopping).

### The Cargo CF6000's sources

The stage auditor's reading (2026-11-30), not read for these PRs: Ford's 1986 Cargo catalogue, secondary records of a
1986 and a 1988 CF6000 with 20 ft bodies, and Morgan's present dry van bodies. No Ford source for the gear ratios, the
empty weight or the exhaust, and no valve data, was read. Not decided, for K
([NEXT](NEXT.md#stage-cf--the-cargo-cf6000-of-1986-and-the-f-700-repainted)): the estimates above.

## Suzuki SJ 410 Pick-up of 1983: sources versus authored

K takes a small four-wheel-drive pick-up for OUT RUN's traffic, the Suzuki SJ 410 Pick-up of 1983 (K, 2026-11-30),
standing for the original's pick-up "like a Jimny", added to the others, not in place of one; nothing here claims the
original says so. OUT RUN's traffic is European, so `SUZUKI_SJ410_PICKUP_1983` is the West German market's
long-wheelbase pick-up (SJ410K, left-hand drive), not Japan's SJ40T, with the F10A 963 cc inline four and the four-speed
manual. 1983 is the earliest year a primary source confirms for it in Europe; whether it was sold there in 1982 was not
found. Its listing selects West Germany, the LWB pick-up and the 4MT; its engine is shown as `I4`, its identifier as
Suzuki's parts type `SJ410K`, its name as `SJ 410`. It is driven by its rear wheels alone: the selectable front drive is
not represented (the stage auditor's choice for road traffic). FREE PLAY's classes offer it through catalog membership,
as every vehicle. Its numbers follow this ledger's [conventions](#numerical-conventions-and-remaining-uncertainty); the
estimates among them add no formula or rule and no exception for this truck.

The source column is the stage auditor's reading (2026-11-30), not read for the PR that wrote this section, of:

- **A**, Suzuki Motor Handels GmbH Deutschland's catalogue of September 1983, "SJ 410 Pick-up", a primary source read
  as transcribed, not from the page ([archivodeautos.blogspot.com](https://archivodeautos.blogspot.com/2022/02/suzuki-sj-410-pick-up-1983.html));
- **B**, the ADAC Autokatalog's SJ 410 Van 410 (03/82–03/84), which lists no pick-up
  ([adac.de](https://www.adac.de/rund-ums-fahrzeug/autokatalog/marken-modelle/suzuki/sj/2generation/294645));
- **C**, a **secondary** forum post of transmission ratios, of no stated author or source
  ([suzukiclubuk.co.uk](https://suzukiclubuk.co.uk/forum/phpBB3/viewtopic.php?p=19926));
- **D**, a **secondary** forum post copying a 1984 car's West German registration (type SJ 40 T, trade name SJ 410 K,
  HSN 7102, TSN 501; about 200 imported, of unknown source)
  ([suzuki-offroad.net](https://suzuki-offroad.net/viewtopic.php?f=7&t=37189)).

| Item                  | Source (auditor's reading)                                                                   | Authored `SUZUKI_SJ410_PICKUP_1983`                                                                               | Class               |
| --------------------- | -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------- |
| Length, width, height | 3,890 / 1,460 / 1,690 mm (A)                                                                 | 3.89 / 1.46 / 1.69 m                                                                                              | source              |
| Tracks, wheelbase     | 1,210 / 1,220 mm; 2,375 mm (A)                                                               | 1.21 / 1.22 m; 2.375 m                                                                                            | source              |
| Mass                  | 945 kg empty (A)                                                                             | **1,020 kg**: 945 + the 75 kg driver                                                                              | source, calculated  |
| Axles                 | —                                                                                            | **0.95 / 1.425 m** from the CG: a rear share of 0.40 (no axle loads were read)                                    | estimate            |
| Engine                | 963 cc as homologated (A, B; 65.5 × 72 mm gives 970 cc, the British figure)                  | 963 cc, `cycle` 4; compression **8.8** and idle **800** (no source)                                               | source, estimate    |
| Power, torque         | 33 kW / 45 PS DIN at 5,500 rpm (A, B); 71 N m at 3,250 rpm (A; B 74 N m at 3,000)            | Point 3: 71 N m at 3,250; point 4: 57.29578 N m at 5,500 (33 kW)                                                  | source              |
| Curve's other points  | —                                                                                            | 41.18 at 800 and 60.35 at 2,025 (0.58 and 0.85 of point 3's), 46.982539 at 6,000 (0.82 of 4's)                    | estimate            |
| Redline               | —                                                                                            | **6,000 rpm**; the curve's check holds ((1 − 0.82) × 5,500 / (6,000 − 5,500) = 1.98 ≥ 1)                          | estimate            |
| Transmission          | 3.163 / 1.945 / 1.421 / 1.000; axle 4.111; transfer high 1.590 early, 1.580 after 7/1983 (C) | As C, shifted by the existing automatic shifts; final **6.5365** (4.111 × the early 1.590; no transfer field)     | secondary, estimate |
| Drive                 | Rear drive, front drive selectable (A)                                                       | `frontDriveTorqueFraction` 0, two-wheel drive alone                                                               | source, estimate    |
| Tires                 | 195 SR 15 (A); top speed 112 km/h (A)                                                        | Radii **0.35 m**, half the nominal 701 mm (as 82-series; 111 km/h at 5,500 rpm in fourth); inertias 3.063 / 3.308 | source, estimate    |
| Drag                  | —                                                                                            | `q = 0.5 × 1.225 × 0.50 × 2.10 m²` = **0.6431 kg/m**; Cd and the frontal area are estimates                       | estimate            |
| CG height             | —                                                                                            | **0.65 m**, between the Morris 850's 0.52 and the Econoline's 0.75                                                | estimate            |
| Inertias              | —                                                                                            | Box estimates 1,467 / 1,529 kg m²                                                                                 | calculated          |
| Brakes                | —                                                                                            | 1,020 × 11.5 m/s², 65:35, × 0.35 m, to 25 N m: 2,675 / 1,425 N m                                                  | game design         |
| Suspension            | —                                                                                            | 1.5 Hz, 0.4, 0.3 m                                                                                                | game design         |
| Valves, firing        | —                                                                                            | **`valve` 0.025 m, `open` 0.3194** (the Morris 850's opening); `firingPhases` by quarters                         | estimate            |
| `exhaust.diameter`    | —                                                                                            | **0.035 m**, the Morris 850's                                                                                     | estimate            |
| `exhaust.tubes`       | —                                                                                            | Four branches of **0.2 m** to junction 0; one pipe of **3.0 m** to the open under the bed                         | estimate            |

Its reach, half the diagonal of its length and width, is 2.08 m, under the 4 m limit.

### The SJ 410 Pick-up in the current model

- Its four forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire.
  The transfer box's high ratio is folded into the final, the format having no field for it; its low range and the
  front drive are not represented.
- Its driving and its pictures keep the same tyre size: the rolling radius, 0.35 m, is the tyre's nominal half
  diameter, and its pictures draw 0.3505 m.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](audio.md#observations-and-engine-sounds)): every exhaust value an estimate, no drawing or workshop data read,
  the single rear silencer counted once in the 3.0 m pipe. The loudness measurement runs it to −46.2 LUFS, not heard.
- Its pictures are baked from K's model in three colors, APPLE RED the default, at a spacing of 0.004 m
  ([Model solids](image-assets.md#model-solids)).

### The SJ 410 Pick-up on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
truck's figures and not tuned:

| Measure                         | Measured                                             |
| ------------------------------- | ---------------------------------------------------- |
| 0–100 km/h                      | 25.3 s (60 mph in 22.7 s); 200 km/h not reached      |
| 0–400 m, 0–1,000 m              | 22.2 s, 42.5 s (between 1 s samples)                 |
| Speed after 240 s               | 118.1 km/h in fourth at 5,878 rpm, below the redline |
| Redline speeds, first to fourth | 38, 62, 85, 121 km/h                                 |
| Shifts                          | 38, 62 and 85 km/h, at 4.0, 8.5 and 16.0 s           |
| Braking from 100 km/h           | 2.83 s, 40.2 m                                       |

It launches, shifts through all four gears and restarts from rest (60 km/h 8 s after stopping). Catalogue A gives
112 km/h at the top.

### The SJ 410 Pick-up's sources

The stage auditor's reading (2026-11-30) of A, B, C and D above, not read for these PRs; A's printed pages were not
read. No axle loads, Cd, frontal area, compression, idle, drawing of the exhaust or workshop data was read. Not decided,
for K ([NEXT](NEXT.md#stage-sj--the-sj-410-pick-up-of-1983-in-out-runs-traffic)): the estimates and the secondary values
above, the colors and their names, and whether the pick-up was sold in Europe in 1982.

## Mercedes-Benz 240D of 1977: sources versus authored

K takes a W123 for the traffic, the Mercedes-Benz 240D of 1977 (K, 2026-11-30), the US car of the first US model year
with its large bumpers and round lamps, placed as the 325i Convertible of 1987 is, one US car in both OUT RUN's
(European) traffic and TOP SPEED's (American), added to the others; nothing here claims either original says so.
`MERCEDES_BENZ_240D_1977` is the 240D (W 123 D 24) with the OM 616 2,404 cc indirect-injection diesel inline four and
the four-speed manual, driven by its rear wheels. Its listing selects the US car, the 2.4L diesel and the 4MT; its
engine is shown as `I4`, its identifier as `W123`, its name as `240D`. FREE PLAY's classes offer it through catalog
membership, as every vehicle. Its numbers follow this ledger's
[conventions](#numerical-conventions-and-remaining-uncertainty); the estimates among them add no formula or rule and no
exception for this car.

The source column is the stage auditor's reading (2026-11-30), not read for the PR that wrote this section, of:

- **A**, Mercedes-Benz Classic's archive, "240 D (W 123 D 24) 1976 - 1985", the maker's values, mostly European, with no
  word of the US car's differences
  ([mercedes-benz-publicarchive.com](https://mercedes-benz-publicarchive.com/marsClassic/en/instance/ko/240-D--W-123-D-24-1976---1985.xhtml?oid=5094));
- **B**, Hagerty's and automobile-catalog's 1977 240D (North America), **secondary** sources
  ([hagerty.com](https://www.hagerty.com/valuation-tools/mercedes~benz/240d/1977/1977-mercedes~benz-240d),
  [automobile-catalog.com](https://www.automobile-catalog.com/car/1977/1473950/mercedes-benz_240_d_automatic.html));
- **C**, a forum's quotation of the workshop manual for the OM 615/616/617's idle (700 to 800 rpm) and no-load
  maximum (4,900 to 5,200 rpm), a **secondary** source
  ([peachparts.com](https://www.peachparts.com/shopforum/diesel-discussion/305016-diy-adjust-base-idle-om615-616-617-a.html));
- **D**, paint sellers' lists of 1977 Mercedes-Benz colors, **secondary**
  ([paintscratch.com](https://www.paintscratch.com/touch_up_paint/Mercedes-Benz/1977-Mercedes-Benz-All-Models.html)).

No US catalogue of 1977 was read (its dimensions, weight, power, manual ratios or colors).

| Item                  | Source (auditor's reading)                                                                        | Authored `MERCEDES_BENZ_240D_1977`                                                                            | Class              |
| --------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------ |
| Length, width, height | 4,849 mm (190.9 in) with the US bumpers (B; A gives Europe's 4,725 mm); 1,786 / 1,438 mm (A, B)   | 4.849 / 1.786 / 1.438 m                                                                                       | secondary, source  |
| Tracks, wheelbase     | 1,488 / 1,446 mm; 2,795 mm (A)                                                                    | 1.488 / 1.446 m; 2.795 m                                                                                      | source             |
| Mass                  | 1,395 kg DIN empty (A, European, without the US bumpers); 3,080 lb (1,397 kg) shipping (B)        | **1,470 kg**: 1,395 + the 75 kg driver                                                                        | source, calculated |
| Axles                 | —                                                                                                 | **1.3137 / 1.4813 m** from the CG: a rear share of 0.47 (no axle loads were read)                             | estimate           |
| Engine                | OM 616, 91.0 × 92.4 mm, 2,404 cc (2,399 cc from 8/1978), 21.5:1 (A)                               | 2,404 cc, `cycle` 4, 21.5                                                                                     | source             |
| Power, torque         | 48 kW (65 PS) at 4,200, 137 N m at 2,400 (A, K's choice); US 62 hp SAE net at 4,000, 97 lb-ft (B) | Point 3: 137 N m at 2,400; point 4: 109.134818 N m at 4,200 (48 kW)                                           | source, K          |
| Curve's other points  | —                                                                                                 | 79.46 at 750 and 116.45 at 1,575 (0.58 and 0.85 of point 3's), 89.490551 at 4,900 (0.82 of 4's)               | estimate           |
| Idle, redline         | Idle 700 to 800 rpm; no-load maximum 4,900 to 5,200 rpm (C)                                       | **750 rpm**; **4,900 rpm**, the check holds ((1 − 0.82) × 4,200 / (4,900 − 4,200) = 1.08 ≥ 1; 4,956 or below) | secondary          |
| Transmission          | 3.90 / 2.30 / 1.41 / 1.00, the four-speed manual to 9/1980; final 3.69 (A)                        | As A, shifted by the existing automatic shifts; whether the US manual had these ratios was not checked        | source             |
| Tires                 | 175 SR 14 on 5½J × 14 (A); top speed 138 km/h (A)                                                 | Radii **0.321 m**, half the nominal 643 mm (as 82-series; 137.7 km/h at 4,200 rpm in fourth); 2.576 / 2.782   | source, estimate   |
| Drag                  | —                                                                                                 | `q = 0.5 × 1.225 × 0.44 × 2.05 m²` = **0.5525 kg/m**; Cd and the frontal area are estimates                   | estimate           |
| CG height             | —                                                                                                 | **0.55 m**                                                                                                    | estimate           |
| Inertias              | —                                                                                                 | Box estimates 3,271 / 3,134 kg m²                                                                             | calculated         |
| Brakes                | —                                                                                                 | 1,470 × 11.5 m/s², 65:35, × 0.321 m, to 25 N m: 3,525 / 1,900 N m                                             | game design        |
| Suspension            | —                                                                                                 | 1.5 Hz, 0.4, 0.3 m                                                                                            | game design        |
| Valves, firing        | —                                                                                                 | **`valve` 0.034 m, `open` 0.3194** (the Morris 850's opening); `firingPhases` by quarters                     | estimate           |
| `exhaust.diameter`    | —                                                                                                 | **0.045 m**                                                                                                   | estimate           |
| `exhaust.tubes`       | —                                                                                                 | Four branches of **0.25 m** to junction 0; one pipe of **4.0 m** to the open under the rear bumper            | estimate           |

Its reach, half the diagonal of its length and width, is 2.58 m, under the 4 m limit.

### The 240D in the current model

- Its four forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire.
- Its driving and its pictures keep the same tyre size: the rolling radius, 0.321 m, is the tyre's nominal half
  diameter, and its pictures draw 0.3213 m.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](audio.md#observations-and-engine-sounds)): every exhaust value an estimate, the silencers counted in the
  4.0 m pipe. Nothing of a diesel's own sound is made (as the Cargo CF6000's). The loudness measurement runs it to
  −44.6 LUFS, not heard.
- Its pictures are baked from K's model in eight Mercedes-Benz colors, SIGNAL RED the default, at a spacing of 0.004 m
  ([Model solids](image-assets.md#model-solids)).

### The 240D on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                         | Measured                                             |
| ------------------------------- | ---------------------------------------------------- |
| 0–100 km/h                      | 20.8 s (60 mph in 19.2 s); 200 km/h not reached      |
| 0–400 m, 0–1,000 m              | 21.6 s, 40.4 s (between 1 s samples)                 |
| Speed after 240 s               | 143.2 km/h in fourth at 4,383 rpm, below the redline |
| Redline speeds, first to fourth | 41, 70, 114, 161 km/h                                |
| Shifts                          | 41, 70 and 114 km/h, at 4.2, 9.8 and 29.2 s          |
| Braking from 100 km/h           | 2.53 s, 35.7 m                                       |

It launches, shifts through all four gears and restarts from rest (62 km/h 8 s after stopping). A gives 138 km/h at the
top.

### The 240D's sources

The stage auditor's reading (2026-11-30) of A, B, C and D above, not read for these PRs. No US catalogue of 1977, axle
loads, Cd, frontal area, drawing of the exhaust or workshop data was read. Not decided, for K
([NEXT](NEXT.md#stage-w123--the-240d-of-1977-in-out-runs-and-top-speeds-traffic)): the estimates and the secondary
values above, and the colors.

## Jeep Wrangler of 1987: sources versus authored

K takes the Jeep Wrangler YJ of 1987, its first year, for the Jeep of three series' traffic (K, 2026-11-30): TOP SPEED's
four-wheel drive, added there; TURBO OUTRUN's Jeep and ENDURO RACER's, in place of the 1995 Wrangler S YJ, the hand-drawn
provisional car this one replaces; nothing here claims the originals say so. `JEEP_WRANGLER_1987` is the standard car:
the AMC 2.5 L four, the Aisin M-5 five-speed manual and P215/75R15 tyres, with a bikini top over the front seats alone,
the rear open, its driver kept and no spare tyre on the rear (K). It is driven by its rear wheels: the part-time
four-wheel drive's front axle is not represented, the paved road's two-wheel drive alone. Its listing selects the US
car, the 2.5L / 5MT and the bikini top; its engine is shown as `I4`, its identifier and name as `YJ`. FREE PLAY's
classes offer it through catalog membership, as every vehicle. Its numbers follow this ledger's
[conventions](#numerical-conventions-and-remaining-uncertainty); the estimates among them add no formula or rule and no
exception for this car.

The source column is the stage auditor's reading (2026-11-30), not read for the PR that wrote this section, of:

- **A**, AMC's 1987 Jeep Wrangler press kit (13 May 1986), "TECHNICAL SPECIFICATIONS 1987 WRANGLER", a primary source
  read from its page's picture ([page](https://images-stag.jazelc.com/uploads/theautopian-m2en/scan0006-Large-790x1024.jpeg),
  [kit](https://images-stag.jazelc.com/uploads/theautopian-m2en/1987JeepPressKit.pdf));
- **B**, the same kit's "1987 JEEP WRANGLER HORSEPOWER, TORQUE AND ESTIMATED FUEL ECONOMY RATINGS", a primary source
  ([page](https://images-stag.jazelc.com/uploads/theautopian-m2en/scan0007-Large-790x1024.jpeg));
- **C**, paint charts of 1987 AMC and Jeep colors, **secondary**
  ([uniquecarsandparts.com.au](https://uniquecarsandparts.com.au/colour_swatch_amc_1987A),
  [paintscratch.com](https://www.paintscratch.com/touch_up_paint/Jeep/1987.html)).

| Item                 | Source (auditor's reading)                                                                      | Authored `JEEP_WRANGLER_1987`                                                                               | Class              |
| -------------------- | ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ------------------ |
| Length               | 3,862 mm with the spare tyre, overhangs 607 mm front and 882 mm rear to the spare (A)           | **3.808 m**: 607 mm + the wheelbase + 828 mm, the model's rear without a spare (K) at the width's scale     | source, estimate   |
| Width, height        | 1,676 mm (A); 1,744 mm open body, 1,828 mm with the soft top (A)                                | 1.676 m; **1.744 m**, the bikini top laid at the open body's height, on the screen's frame and the roll bar | source, estimate   |
| Tracks, wheelbase    | 1,473 / 1,473 mm; 2,373 mm (A)                                                                  | 1.473 / 1.473 m; 2.373 m                                                                                    | source             |
| Mass                 | 1,301 kg (2,868 lb) empty, the four (A)                                                         | **1,376 kg**: 1,301 + the 75 kg driver                                                                      | source, calculated |
| Axles                | —                                                                                               | **1.1153 / 1.2577 m** from the CG: a rear share of 0.47, the 1995 Wrangler's (no axle loads were read)      | estimate           |
| Engine               | AMC 2.5 L four, OHV, 98.4 × 81.0 mm, 2,466 cc, 9.2:1 (A)                                        | 2,466 cc, `cycle` 4, 9.2; idle **750** (no source)                                                          | source, estimate   |
| Power, torque        | 117 hp at 5,000 rpm, 135 lb-ft at 3,500 rpm (B)                                                 | Point 3: 183.035423 N m at 3,500; point 4: 166.629276 N m at 5,000 (117 hp)                                 | source             |
| Curve's other points | —                                                                                               | 106.16 at 750 and 155.58 at 2,125 (0.58 and 0.85 of point 3's), 136.636006 at 5,500 (0.82 of 4's)           | estimate           |
| Redline              | —                                                                                               | **5,500 rpm**, the 1995 Wrangler's; the check holds ((1 − 0.82) × 5,000 / (5,500 − 5,000) = 1.8 ≥ 1)        | estimate           |
| Transmission         | Aisin M-5: 3.93 / 2.33 / 1.45 / 1.00 / 0.84; axle 4.11, the four's only; transfer high 1.00 (A) | As A, shifted by the existing automatic shifts                                                              | source             |
| Drive                | Part-time four-wheel drive, the front axle disconnected (A)                                     | `frontDriveTorqueFraction` 0, two-wheel drive alone                                                         | source, estimate   |
| Tires                | P215/75R15 on 15 × 7.0JJ (A)                                                                    | Radii **0.352 m**, half the nominal 703.5 mm; inertias 3.098 / 3.345                                        | source, estimate   |
| Drag                 | —                                                                                               | **0.735 kg/m**, the 1995 Wrangler's; no Cd or frontal area was read                                         | estimate           |
| CG height            | —                                                                                               | **0.67 m**, the 1995 Wrangler's                                                                             | estimate           |
| Inertias             | —                                                                                               | Box estimates 1,985 / 2,012 kg m² (on 3.808 m)                                                              | calculated         |
| Brakes               | —                                                                                               | 1,376 × 11.5 m/s², 65:35, × 0.352 m, to 25 N m: 3,625 / 1,950 N m                                           | game design        |
| Suspension           | Spring rates and travel (A, not used)                                                           | 1.5 Hz, 0.4, 0.3 m                                                                                          | game design        |
| Exhaust              | —                                                                                               | the 1995 Wrangler's, value for value (the same AMC 2.5 L family); nothing read for the 1987 car             | estimate           |

Its reach, half the diagonal of its length and width, is 2.08 m, under the 4 m limit.

### The Wrangler of 1987 in the current model

- Its five forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire.
  The transfer box's high range (1.00) changes nothing; its low range and the front drive are not represented.
- Its driving and its pictures keep the same tyre size: the rolling radius, 0.352 m, is the tyre's nominal half
  diameter, and its pictures draw 0.35175 m.
- Its engine sound is the 1995 Wrangler's exhaust, value for value, its sources in its own note
  ([Audio](audio.md#observations-and-engine-sounds)); that note points to the first-written exhaust kept in
  `sayaborg/callcutter`. The loudness measurement runs it to −43.5 LUFS (the 1995 Wrangler's was −43.4), not
  heard.
- Its pictures are baked from K's model in eight colors, COLORADO RED the default, at a spacing of 0.004 m
  ([Model solids](image-assets.md#model-solids)). Its driver is the first person seen in the traffic.

### The Wrangler of 1987 on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                        | Measured                                                       |
| ------------------------------ | -------------------------------------------------------------- |
| 0–100 km/h                     | 11.2 s (60 mph in 10.5 s); 200 km/h not reached                |
| 0–400 m, 0–1,000 m             | 17.8 s, 33.6 s (between 1 s samples)                           |
| Speed after 240 s              | 163.1 km/h in fourth at 5,084 rpm, below the redline; no fifth |
| Redline speeds, first to fifth | 45, 76, 122, 178, 211 km/h                                     |
| Shifts                         | 45, 76 and 122 km/h, at 3.0, 6.5 and 17.3 s                    |
| Braking from 100 km/h          | 2.62 s, 37.3 m                                                 |

It launches, shifts through four of its five gears and restarts from rest (84 km/h 8 s after stopping); as
the 1995 Wrangler, it settles in fourth under the existing automatic-shift rule. The 1995 Wrangler, measured the same
way, reached 100 km/h in 11.0 s and 163.4 km/h after 240 s.

### The Wrangler of 1987's sources

The stage auditor's reading (2026-11-30) of A, B and C above, not read for these PRs. No axle loads, Cd, frontal area,
idle, redline or exhaust of the 1987 car was read. Not decided, for K
([NEXT](NEXT.md#stage-yj--the-wrangler-of-1987-in-three-series-traffic)): the estimates above, the exhaust taken from the
1995 car, and the colors.

## Ford LTD Country Squire of 1979: sources versus authored

K takes a woodgrain family wagon for TOP SPEED's and CHASE H.Q.'s traffic, the Ford LTD Country Squire of 1979 (K,
2026-11-30), added to the others; nothing here claims either original says so. `FORD_LTD_COUNTRY_SQUIRE_1979` is the
1979 US LTD Country Squire with the 5.0 L (302 CID) V8 and the SelectShift three-speed automatic, driven by its rear
wheels. Its listing selects the US car, the 5.0L V8 and the 3AT; its engine is shown as `V8`, its identifier as `Country
Squire` (`LTD Country Squire` with the year passes the 20-character limit by four) and its name as `SQUIRE`. FREE PLAY's
classes offer it through catalog membership, as every vehicle. Its numbers follow this ledger's
[conventions](#numerical-conventions-and-remaining-uncertainty); the estimates among them add no formula or rule and no
exception for this car. It is longer than 5 m, as the F-150 of 1975; whether such a car may be the player's awaits K.

The source column is the stage auditor's reading (2026-11-30; D and E 2026-12-16), not read for the PRs that wrote this
section, of:

- **A**, Ford's 1979 LTD catalogue (printing 164 8/78), a primary source, pages 8–9 and 12–16
  ([oldcarbrochures.org](https://oldcarbrochures.org/United%20States/Ford/1979_Ford/1979-Ford-LTD-Brochure/index.html));
- **B**, Ford's 1979 Wagons catalogue (199-Rev. 1/79), a primary source, pages 4 and 16
  ([oldcarbrochures.org](https://oldcarbrochures.org/United%20States/Ford/1979_Ford/1979-Ford-Wagons-Brochure/index.html));
- **C**, automobile-catalog's 1979 LTD Country Squire 5.0L V-8 (aut. 3) and Unique Cars and Parts' 1979 LTD Sedan
  4.9 litre, **secondary** sources
  ([automobile-catalog.com](https://www.automobile-catalog.com/car/1979/863255/ford_ltd_country_squire_5_0l_v-8.html),
  [uniquecarsandparts.com.au](https://www.uniquecarsandparts.com.au/specifications/ford_usa/1979_ford_ltd_sedan_4.9_litre));
- **D**, the US EPA's 1979 Fuel Economy Program 49 State Test Car List, Passenger Cars (V.I. Report, 1979-02-02), its
  file `79tcl.zip` (`79TCL.RPT`), a primary source
  ([epa.gov](https://www.epa.gov/compliance-and-fuel-economy-data/reports-cars-used-testing-fuel-economy)). It records
  the cars submitted for testing, not a table of standard equipment: its one `FORD LTD WAGON` row with the 302 CID engine
  (`9A1-5.0-F-181`, two-barrel, 8.4:1, `A3`, 4,500 lb inertia weight) gives 135 hp and an axle ratio of 2.73 (N/V 35.0);
  its 302 `FORD LTD` sedans give 2.26, its 351 LTD wagons 2.26 and 3.08, its 351 Marquis wagon 2.73. That 2.73 is this
  car's ratio is the stage auditor's reading of the one row;
- **E**, period road tests as reproduced by Curbside Classic: Car and Driver of September 1978 (the LTD sedan, 351,
  final 2.26, gears 2.46 / 1.46 / 1.00), Consumer Guide's Auto Test 1979 (the LTD, 351, 2.26) and Motor Trend of
  December 1978 and February 1979 (351 cars with trailer-towing equipment, 3.08), secondary sources
  ([LTD](https://www.curbsideclassic.com/curbside-classics-american/vintage-review-1979-ford-ltd-corpulence-condensed),
  [Caprice and LTD](https://curbsideclassic.com/curbside-classics-american/vintage-review-1979-caprice-versus-1979-ltd-downsized-duo-duke-it-out),
  [Country Squire](https://www.curbsideclassic.com/curbside-classics-american/vintage-review-1979-ford-country-squire-the-wagonmaster-goes-to-weight-watchers)).

A's pages 14–15 name an optional axle ratio and a trailer-towing axle without their numbers.

| Item                  | Source (auditor's reading)                                                           | Authored `FORD_LTD_COUNTRY_SQUIRE_1979`                                                                  | Class               |
| --------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- | ------------------- |
| Length, width, height | 214.7 / 79.3 / 56.8 in (5,453 / 2,014 / 1,443 mm), the wagon, to the roof panel (A)  | 5.453 / 2.014 / 1.443 m; the optional roof rack's top is 1.451 m on the model                            | source              |
| Tracks, wheelbase     | 62.2 / 62.0 in (1,580 / 1,575 mm); 114.4 in (2,906 mm) (A; B 114.3 in)               | 1.58 / 1.575 m; 2.906 m                                                                                  | source              |
| Mass                  | 3,850 lb (1,746 kg), the wagon's one row, LTD Wagon and Country Squire together (A)  | **1,821 kg**: 1,746 + the 75 kg driver                                                                   | source, calculated  |
| Axles                 | —                                                                                    | **1.3368 / 1.5692 m** from the CG: a rear share of 0.46 (no axle loads were read)                        | estimate            |
| Engine                | 5.0 L (302 CID) V8 (A); 4.00 × 3.00 in, 4,942 cc, 8.4:1 (C)                          | 4,942 cc, `cycle` 4, 8.4; idle **650** (the Econoline's)                                                 | source, secondary   |
| Power, torque         | 135 hp (D); 129 hp SAE net at 3,600 rpm, 223 lb-ft at 2,600 rpm (C)                  | Point 3: 302.347402 N m at 2,600; point 4: 267.034097 N m at 3,600 (D's 135 hp at C's speed)             | source, secondary   |
| Curve's other points  | —                                                                                    | 175.36 at 650 and 257 at 1,625 (0.58 and 0.85 of point 3's), 218.967959 at 4,200 (0.82 of 4's)           | estimate            |
| Redline               | —                                                                                    | **4,200 rpm**; the check holds ((1 − 0.82) × 3,600 / (4,200 − 3,600) = 1.08 ≥ 1; 4,248 or below)         | estimate            |
| Transmission          | SelectShift three-speed automatic (A, D); 2.46 / 1.46 / 1.00, Ford C4's usual (C, E) | The three ratios, shifted by the existing automatic shifts; the format has no automatic's field          | secondary           |
| Final                 | 2.73, the 302 wagon's one row (D)                                                    | **2.73** (K, 2026-12-16)                                                                                 | source              |
| Tires                 | GR78-14, 685 mm across (C, and a 1979 dealer's advertisement)                        | Radii **0.3425 m**, half the 685 mm; inertias 2.933 / 3.167                                              | secondary, estimate |
| Drag                  | Cd about 0.55 (C, an estimate)                                                       | `q = 0.5 × 1.225 × 0.55 × (2.014 × 1.443 × 0.85)` = **0.832 kg/m**                                       | estimate            |
| CG height             | —                                                                                    | **0.60 m**                                                                                               | estimate            |
| Inertias              | —                                                                                    | Box estimates 5,128 / 4,828 kg m²                                                                        | calculated          |
| Brakes                | —                                                                                    | 1,821 × 11.5 m/s², 65:35, × 0.3425 m, to 25 N m: 4,650 / 2,500 N m                                       | game design         |
| Suspension            | —                                                                                    | 1.5 Hz, 0.4, 0.3 m                                                                                       | game design         |
| Valves, firing        | 1-5-4-2-6-3-7-8; exhaust valve 1.45 in, common on the web for the 302                | `valve` **0.0368 m**, `open` **0.4** (the Nova of 1975's); `firingPhases` by eighths                     | estimate            |
| `exhaust.diameter`    | —                                                                                    | **0.043 m**, the Nova of 1975's                                                                          | estimate            |
| `exhaust.tubes`       | —                                                                                    | Each bank's cast manifold (0.20 m ends, 0.10 m middles); a crossover of **0.8 m**; one pipe of **4.5 m** | estimate            |

Its reach, half the diagonal of its length and width, is 2.91 m, under the 4 m limit.

### The LTD Country Squire in the current model

- Its three forward gears are shifted by the existing automatic shifts, as every car's; its torque converter is not
  represented; its tire is the default tire.
- Its driving and its pictures keep the same tyre size: the rolling radius, 0.3425 m, is half the GR78-14's 685 mm.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](audio.md#observations-and-engine-sounds)): the Nova of 1975's form, the left bank's pipe crossing to the
  right's, then one pipe to the open behind the rear axle, every value an estimate. The loudness measurement runs it to
  −44.9 LUFS, not heard.
- Its pictures are baked from K's model in its two catalogue colors, PASTEL CHAMOIS the default, the woodgrain the same
  brown on both, at a spacing of 0.004 m ([Model solids](image-assets.md#model-solids)).

### The LTD Country Squire on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                        | Measured                                            |
| ------------------------------ | --------------------------------------------------- |
| 0–100 km/h                     | 14.0 s (60 mph in 13.1 s); 200 km/h not reached     |
| 0–400 m, 0–1,000 m             | 19.7 s, 35.7 s (between 1 s samples)                |
| Speed after 240 s              | 162.8 km/h in third at 3,461 rpm, below the redline |
| Redline speeds, first to third | 81, 136, 199 km/h                                   |
| Shifts                         | 81 and 136 km/h, at 9.5 and 27.2 s                  |
| Braking from 100 km/h          | 2.48 s, 35.2 m                                      |

It launches, shifts through its three gears and restarts from rest (71 km/h 8 s after stopping). On its final of 2.73
the existing automatic-shift rule takes third: second runs it to 136.1 km/h, its redline, 27.2 s after the start, and
third then holds 162.8 km/h. No shift rule or value was changed for it.

### The LTD Country Squire's sources

The stage auditor's reading of A, B and C (2026-11-30) and of D and E (2026-12-16) above, not read for these PRs; D
gives the final and the power (K, 2026-12-16). No primary source for the ratios, the torque, the axle loads, Cd,
frontal area or the exhaust was read. Not decided, for K
([NEXT](NEXT.md#stage-sq--the-ltd-country-squire-of-1979-in-top-speeds-and-chase-hqs-traffic)): the estimates and
secondary values above, the second color's base color, and the traffic it joins.

## Toyota Supra Turbo of 1987: sources versus authored

K takes the Toyota Supra Turbo of 1987 for TOP SPEED's traffic (K, 2026-11-30 to 2026-12-01), beside the RX-7 and the Z
as SUPER OUTRIDE's Japanese sports cars, added to the others; nothing here claims the original says so.
`TOYOTA_SUPRA_TURBO_1987` is the US A70 Supra Turbo of 1987 with the fixed roof, the 7M-GTE 3.0 L turbocharged in-line
six and the R154 five-speed manual, driven by its rear wheels. Its listing selects the 7M-GTE 3.0 L, the 5MT and the
3.91 axle; its engine is shown as `I6T`, its identifier as `Supra Turbo` and its name as `SUPRA`. FREE PLAY's classes
offer it through catalog membership, as every vehicle. Its numbers follow this ledger's
[conventions](#numerical-conventions-and-remaining-uncertainty); the estimates among them add no formula or rule and no
exception for this car. K left the rest to the stage auditor (2026-12-01).

The source column is the stage auditor's reading (2026-12-01), not read for the PR that wrote this section, of:

- **A**, Toyota's 1987 US Supra catalogue (© 1986 Toyota Motor Sales, U.S.A.), its DATA page, a primary source, read by
  another stage auditor; the page is a picture
  ([PDF](https://xr793.com/wp-content/uploads/2024/12/1987-Toyota-Supra.pdf));
- **B**, Toyota's announcement of 1986-02-06 of the Japanese 7M-GTEU, a primary source
  ([global.toyota](https://global.toyota/en/detail/7776580));
- **C**, Toyota's workshop manual of the 1990 car (the 1987 car's not read);
- **D**, forum and parts sellers' pages, **secondary** sources.

| Item                  | Source (auditor's reading)                                                        | Authored `TOYOTA_SUPRA_TURBO_1987`                                                                               | Class               |
| --------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------- |
| Length, width, height | 181.9 / 68.7 / 51.6 in (4,620 / 1,745 / 1,311 mm) (A)                             | 4.62 / 1.745 / 1.311 m                                                                                           | source              |
| Tracks, wheelbase     | 58.5 / 58.5 in (1,486 mm); 102.2 in (2,596 mm) (A)                                | 1.486 / 1.486 m; 2.596 m                                                                                         | source              |
| Mass                  | 3,529 lb (1,601 kg) with the 5MT (A)                                              | **1,676 kg**: 1,601 + the 75 kg driver                                                                           | source, calculated  |
| Axles                 | —                                                                                 | **1.2201 / 1.3759 m** from the CG: a rear share of 0.47 (no axle loads were read)                                | estimate            |
| Engine                | 7M-GTE, 83.0 × 91.0 mm, 2,954 cc, 8.4:1 (B, the Japanese 7M-GTEU)                 | 2,954 cc, `cycle` 4, 8.4; idle **650** (C, the 1990 car's)                                                       | source, estimate    |
| Power, torque         | 230 hp SAE net at 5,600 rpm, 246 lb-ft at 4,000 rpm (A)                           | Point 3: 333.531215 N m at 4,000; point 4: 292.465915 N m at 5,600 (230 hp)                                      | source              |
| Curve's other points  | —                                                                                 | 193.45 at 650 and 283.5 at 2,325 (0.58 and 0.85 of point 3's), 239.82205 at 6,500 (0.82 of 4's)                  | estimate            |
| Redline               | 6,500 rpm (D)                                                                     | **6,500 rpm**; the check holds ((1 − 0.82) × 5,600 / (6,500 − 5,600) = 1.12 ≥ 1)                                 | secondary           |
| Transmission          | R154: 3.251 / 1.955 / 1.310 / 1.000 / 0.753; final 3.909, 3.727 from mid-1988 (D) | As D, shifted by the existing automatic shifts                                                                   | secondary           |
| Tires                 | 225/50VR16 (A)                                                                    | Radii **0.3157 m**, half the nominal 631.4 mm; inertias 2.492 / 2.691                                            | source, estimate    |
| Drag                  | Cd 0.33 (A)                                                                       | `q = 0.5 × 1.225 × 0.33 × (1.745 × 1.311 × 0.85)` = **0.393 kg/m**; the frontal area an estimate                 | source, estimate    |
| CG height             | —                                                                                 | **0.50 m**                                                                                                       | estimate            |
| Inertias              | —                                                                                 | Box estimates 3,406 / 3,221 kg m²                                                                                | calculated          |
| Brakes                | —                                                                                 | 1,676 × 11.5 m/s², 65:35, × 0.3157 m, to 25 N m: 3,950 / 2,125 N m                                               | game design         |
| Suspension            | —                                                                                 | 1.5 Hz, 0.4, 0.3 m                                                                                               | game design         |
| Valves, firing        | 1-5-3-6-2-4; two exhaust valves a cylinder of 27.5 mm (D, parts sellers')         | `valve` **0.0389 m**, their combined area (27.5 × √2, as the 959's), `open` **0.3333**; `firingPhases` by sixths | secondary, estimate |
| `exhaust.diameter`    | —                                                                                 | **0.044 m**, the valve × 1.14                                                                                    | estimate            |
| `exhaust.tubes`       | Dual chrome tips (A)                                                              | A log manifold to the turbocharger (0.25, 0.16, 0.07 m); one tube of **4.9 m**; two tail pipes of **0.25 m**     | estimate            |

Its reach, half the diagonal of its length and width, is 2.47 m, under the 4 m limit.

### The Supra Turbo in the current model

- Its five forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire.
  Its turbocharger is in its torque curve alone; no turbine or boost is in its sound or its powertrain.
- Its driving and its pictures keep the same tyre size: the rolling radius, 0.3157 m, is the tyre's nominal half
  diameter.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](audio.md#observations-and-engine-sounds)): the manifold, the pipe and the two tail pipes are estimates, the
  silencer counted in the pipe's length as the 300ZX's. The loudness measurement runs it to −42.7 LUFS, not heard.
- Its pictures are baked from K's model in seven catalogue colors, RED PEARL the default, at a spacing of 0.004 m
  ([Model solids](image-assets.md#model-solids)).

### The Supra Turbo on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                        | Measured                                                |
| ------------------------------ | ------------------------------------------------------- |
| 0–100 km/h                     | 6.35 s (60 mph in 6.0 s); 0–200 km/h 26.7 s             |
| 0–400 m, 0–1,000 m             | 14.6 s, 26.6 s (between 1 s samples)                    |
| Speed after 240 s              | 250.8 km/h in fifth at 6,244 rpm, below the redline     |
| Redline speeds, first to fifth | 61, 101, 151, 198, 263 km/h                             |
| Shifts                         | 61, 101, 151 and 198 km/h, at 3.1, 6.5, 13.6 and 25.8 s |
| Braking from 100 km/h          | 2.55 s, 35.9 m                                          |

It launches, shifts through all five gears and restarts from rest (114 km/h 8 s after stopping).

### The Supra Turbo's sources

The stage auditor's reading (2026-12-01) of A to D above, not read for these PRs; A's DATA page is a picture this
stage's auditor could not read. No 1987 workshop manual, cam figure, axle load, frontal area or exhaust drawing was read.
Not decided, for K ([NEXT](NEXT.md#stage-a70--the-supra-turbo-of-1987-in-top-speeds-traffic)): the estimates and the
secondary values above, the six colors' base colors and the colors' names' spelling.

## Cadillac Sedan deVille of 1980: sources versus authored

K takes the Cadillac Sedan deVille of 1980 as a vehicle of its own and its police car as another (K, 2026-11-30 and
12-01): the police car after CISCO HEAT's Cadillac, the other of the original's two heroes' cars, and the car for
traffic still to be chosen; nothing here claims an original says so. `CADILLAC_SEDAN_DEVILLE_1980` is the 1980 US
(federal) Sedan deVille, four doors, with the 6.0 L (368 CID) V8, the THM-400 three-speed automatic and the 2.28 axle,
driven by its rear wheels. Its listing selects the 6.0 L V8, the 3AT and the 2.28 axle; its engine is shown as `V8`, its
name as `Sedan deVille`. FREE PLAY's classes offer it through catalog membership, as every vehicle. Its numbers follow
this ledger's [conventions](#numerical-conventions-and-remaining-uncertainty); the estimates among them add no formula or
rule and no exception for this car. Its selection order is 62. It is longer than 5 m, 5.614 m; K allows such a car to
be the player's (K, 2026-11-30), and adding it changed no check.

The source column is the stage auditor's reading (2026-12-01), not read for the PR that wrote this section, of Cadillac's
1980 catalogue (Prestige), page 32, "1980 Specifications", a primary source
([xr793.com](https://xr793.com/wp-content/uploads/2017/03/1980-Cadillac-Prestige.pdf)), and of secondary sources
(**S**).

| Item                  | Source (auditor's reading)                                                                       | Authored `CADILLAC_SEDAN_DEVILLE_1980`                                                                    | Class              |
| --------------------- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- | ------------------ |
| Length, width, height | 221.0 / — / 55.6 in (5,614 / — / 1,411 mm); width 76.4 in (1,941 mm) (**S**; the table has none) | 5.614 / 1.941 / 1.411 m                                                                                   | source, secondary  |
| Tracks, wheelbase     | 61.7 / 60.7 in (1,568 / 1,542 mm); 121.4 in (3,085 mm)                                           | 1.568 / 1.542 m; 3.085 m                                                                                  | source             |
| Mass                  | Shipping weight 4,084 lb (1,852 kg)                                                              | **1,927 kg**: 1,852 + the 75 kg driver, the shipping weight taken as the empty car                        | source, calculated |
| Axles                 | —                                                                                                | **1.3882 / 1.6968 m** from the CG: a rear share of 0.45                                                   | estimate           |
| Engine                | 6.0 L (368 CID) V8, 3.80 × 4.06 in (96.52 × 103.12 mm), 8.2:1                                    | 6,036 cc (calculated), `cycle` 4, 8.2; idle **600**                                                       | source, estimate   |
| Power, torque         | 150 hp at 3,800 rpm, 265 lb-ft at 1,600 rpm (**S**)                                              | Point 3: 359.291756 N m at 1,600; point 4: 281.088523 N m at 3,800                                        | secondary          |
| Curve's other points  | —                                                                                                | 208.389219 at 600 and 305.397993 at 1,100 (0.58 and 0.85 of point 3's), 230.492588 at 4,400 (0.82 of 4's) | estimate           |
| Redline               | —                                                                                                | **4,400 rpm**; the check holds ((1 − 0.82) × 3,800 / (4,400 − 3,800) = 1.14 ≥ 1)                          | estimate           |
| Transmission          | THM-400, 2.48 / 1.48 / 1.00 (**S**)                                                              | The three ratios, shifted by the existing automatic shifts; the format has no automatic's field           | secondary          |
| Final, tires          | 2.28 (federal); P215/75R15                                                                       | 2.28; radii **0.35175 m**, half the nominal 703.5 mm; inertias 3.093 / 3.341                              | source, estimate   |
| Drag                  | —                                                                                                | `q = 0.5 × 1.225 × 0.50 × (1.941 × 1.411 × 0.85)` = **0.713 kg/m**                                        | estimate           |
| CG height             | —                                                                                                | **0.58 m**                                                                                                | estimate           |
| Inertias              | —                                                                                                | Box estimates 5,666 / 5,381 kg m²                                                                         | calculated         |
| Brakes                | —                                                                                                | 1,927 × 11.5 m/s², 65:35, × 0.35175 m, to 25 N m: 5,075 / 2,725 N m                                       | game design        |
| Suspension            | —                                                                                                | 1.5 Hz, 0.4, 0.3 m                                                                                        | game design        |
| Firing                | 1-5-6-3-4-2-7-8                                                                                  | `firingPhases` by eighths; the left bank (1-3-5-7) to junction 0, the right (2-4-6-8) to junction 1       | source             |
| `exhaust.valve`       | —                                                                                                | **0.0381 m** (1.50 in), `open` **0.4** (the Nova of 1975's)                                               | estimate           |
| `exhaust.diameter`    | —                                                                                                | **0.043 m**, the Nova of 1975's                                                                           | estimate           |
| `exhaust.tubes`       | —                                                                                                | Each bank's cast manifold (0.20 m ends, 0.10 m middles); a crossover of **1.0 m**; one pipe of **5.0 m**  | estimate           |

Its reach, half the diagonal of its length and width, is 2.97 m, under the 4 m limit.

### The Sedan deVille in the current model

- Its three forward gears are shifted by the existing automatic shifts, as every car's; its torque converter is not
  represented; its tire is the default tire.
- Its driving and its pictures keep the same tyre size: the rolling radius, 0.35175 m, is half the P215/75R15's
  703.5 mm.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](audio.md#observations-and-engine-sounds)): the LTD Country Squire's form, the left bank's pipe crossing to the
  right's, then one pipe to the mouth behind the rear axle on the right, every value an estimate. The loudness
  measurement runs it to −44.4 LUFS, not heard.
- Its pictures are baked from K's model in eight Cadillac colors of body and roof, BORDEAUX RED the default, at a
  spacing of 0.004 m ([Model solids](image-assets.md#model-solids)).

### The Sedan deVille on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                        | Measured                                            |
| ------------------------------ | --------------------------------------------------- |
| 0–100 km/h                     | 13.7 s (60 mph in 13.0 s); 200 km/h not reached     |
| 0–400 m, 0–1,000 m             | 20.0 s, 35.5 s (between 1 s samples)                |
| Speed after 240 s              | 168.4 km/h in third at 2,910 rpm, below the redline |
| Redline speeds, first to third | 103, 173, 256 km/h                                  |
| Shifts                         | 103 and 173 km/h, at 14.4 and 73.4 s                |
| Braking from 100 km/h          | 2.47 s, 34.8 m                                      |

It launches, shifts through its three gears and restarts from rest (65 km/h 8 s after stopping). It takes third under
the existing automatic-shift rule on its 2.28: second runs it up to 172.9 km/h, its redline, 73 s after the start, and
third then holds 168.4 km/h. No shift rule or value was changed for it.

### The police Sedan deVille of 1980

`CADILLAC_SEDAN_DEVILLE_POLICE_1980` is the Sedan deVille of 1980 as a police car (K, 2026-11-30 and 12-01), after CISCO
HEAT's Cadillac, added beside it: its definition is a second file of the same values, which a test holds equal, its
listing names the Sedan deVille's sound, and on the flat it measures as the Sedan deVille; its selection order is 63. It
differs in its pictures alone: baked from K's second model, the Sedan deVille's body with a roof lamp, its four doors,
roof and pillars white, in four liveries, RED & WHITE the default ([Model solids](image-assets.md#model-solids)). Its
roof lamp is part of its pictures; it does not introduce flashing, sirens or pursuit AI. No series runs it yet.

### The Sedan deVille's sources

The stage auditor's reading (2026-12-01) of Cadillac's 1980 catalogue and of secondary sources for the width, power,
torque and the automatic's ratios, not read for these PRs. No primary source for the width, power, torque, ratios, axle
loads, Cd, frontal area or the exhaust was read. Not decided, for K
([NEXT](NEXT.md#stage-cd--the-sedan-deville-of-1980-and-its-police-car)): the estimates and secondary values above, the
colors' names and base colors, and the traffic the car joins.

## Pontiac Firebird Trans Am of 1979: sources versus authored

K takes the Pontiac Firebird Trans Am of 1979 in its fastest form as a vehicle of its own (K, 2026-12-01), for TURBO
OUTRUN's hard-driving traffic and CISCO HEAT's traffic once traffic is of two kinds; nothing here claims an original says
so. `PONTIAC_FIREBIRD_TRANS_AM_1979` is the 1979 US Trans Am with the T/A 6.6 (the Pontiac 400), the four-speed manual,
the 3.23 axle, the WS6 handling package and the standard roof, driven by its rear wheels. Its listing selects the US
car, the T/A 6.6 V8 and the 4MT; its engine is shown as `V8`, its identifier as `Trans Am` and its name as `TRANS AM`.
FREE PLAY's classes offer it through catalog membership, as every vehicle. Its numbers follow this ledger's
[conventions](#numerical-conventions-and-remaining-uncertainty); the estimates among them add no formula or rule and no
exception for this car. Its selection order is 64. It is longer than 5 m, by 32 mm.

The source column is the stage auditor's reading (2026-12-01), not read for the PR that wrote this section, of:

- **A**, Pontiac's 1979 Buyer's Guide (Facts & Figures, the Firebird's pages), a primary source
  ([xr793.com](https://xr793.com/wp-content/uploads/2017/02/1979-Pontiac-Fact-Sheet.pdf));
- **B**, Pontiac's 1979 Full Line catalogue (page 27, colors) and 1979 Colors and Interiors (page 6, Firebird), primary
  sources (xr793.com);
- **C**, pontiacv8.com's "1979 Pontiac Trans Am – Discovering Atlantis", a **secondary** source
  ([pontiacv8.com](https://www.pontiacv8.com/articles/2018/2/27/1979-pontiac-trans-am-discovering-atlantis-over-and-over-again));
- **D**, automobile-catalog's 1979 Firebird Trans Am T/A 6.6-litre V8 4-speed, tran-zam.com's 1979 page and 78ta.com,
  **secondary** sources, read in search excerpts and summaries.

| Item                  | Source (auditor's reading)                                                            | Authored `PONTIAC_FIREBIRD_TRANS_AM_1979`                                                             | Class             |
| --------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------- |
| Length, width, height | 198.1 / 73.0 in (5,032 / 1,854 mm) (A); 49.3 in (1,252 mm) (**S**; 49.4 in elsewhere) | 5.032 / 1.854 / 1.252 m                                                                               | source, secondary |
| Tracks, wheelbase     | 61.3 / 60.0 in (1,557 / 1,524 mm); 108.2 in (2,748 mm) (A)                            | 1.557 / 1.524 m; 2.748 m                                                                              | source            |
| Mass                  | 3,662 lb (1,661 kg), the T/A 6.6 4-speed (D; 3,635 lb elsewhere)                      | **1,736 kg**: 1,661 + the 75 kg driver                                                                | secondary         |
| Axles                 | 57.6 % front, 42.4 % rear, given for the 1979 Tenth Anniversary car (**S**)           | **1.1652 / 1.5828 m** from the CG                                                                     | secondary         |
| Engine                | 400 CID (A); 4.12 × 3.75 in, 8.0:1 (C)                                                | 6,558 cc, `cycle` 4, 8.0; idle **750**                                                                | source, estimate  |
| Power, torque         | 220 hp SAE net at 4,000 rpm, 320 lb-ft at 2,800 rpm (C, D)                            | Point 3: 433.861743 N m at 2,800; point 4: 391.650008 N m at 4,000                                    | secondary         |
| Curve's other points  | —                                                                                     | 251.639811 at 750 and 368.78 at 1,775 (0.58 and 0.85 of point 3's), 321.153007 at 4,700 (0.82 of 4's) | estimate          |
| Redline               | —                                                                                     | **4,700 rpm**; the check holds ((1 − 0.82) × 4,000 / (4,700 − 4,000) = 1.03 ≥ 1; 4,720 or below)      | estimate          |
| Transmission          | Borg-Warner Super T-10; first 2.43 (C); 1.61 / 1.23 / 1.00, its 2.43 set's usual (D)  | The four ratios, shifted by the existing automatic shifts                                             | secondary         |
| Final                 | 3.23, the T/A 6.6 4-speed's only axle (A)                                             | 3.23                                                                                                  | source            |
| Tires                 | 225/70R15 on WS6's 15 × 8 wheels (A)                                                  | Radii **0.348 m**, (381 + 2 × 0.70 × 225) / 2; inertias 3.028 / 3.27                                  | source, estimate  |
| Drag                  | —                                                                                     | `q = 0.5 × 1.225 × 0.45 × (1.854 × 1.252 × 0.85)` = **0.5438 kg/m**                                   | estimate          |
| CG height             | —                                                                                     | **0.50 m**, between the Corvette Stingray's 0.46 and the Nova's 0.55                                  | estimate          |
| Inertias              | —                                                                                     | Box estimates 4,160 / 3,890 kg m²                                                                     | calculated        |
| Brakes                | —                                                                                     | 1,736 × 11.5 m/s², 65:35, × 0.348 m, to 25 N m: 4,525 / 2,425 N m                                     | game design       |
| Suspension            | —                                                                                     | 1.5 Hz, 0.4, 0.3 m                                                                                    | game design       |
| Valves, firing        | 1-8-4-3-6-5-7-2; exhaust valve head 1.66 in (42.2 mm) (C)                             | `valve` 0.0422 m, `open` **0.4** (the Nova of 1975's); `firingPhases` by eighths                      | secondary         |
| `exhaust.diameter`    | —                                                                                     | **0.043 m**, the Nova of 1975's                                                                       | estimate          |
| `exhaust.tubes`       | Two log manifolds, a Y pipe, one converter, two silencers, two splitter tails (C)     | Each manifold 0.20 m ends, 0.10 m middles; a crossover of **1.0 m**; **2.8 m**; two of **1.6 m**      | estimate          |

Its reach, half the diagonal of its length and width, is 2.68 m, under the 4 m limit.

### The Trans Am in the current model

- Its four forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire.
- Its driving and its pictures keep the same tyre size: the rolling radius, 0.348 m, is the 225/70R15's nominal.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](audio.md#observations-and-engine-sounds)): the Nova of 1975's form, the left bank's pipe crossing to the
  right's, one tube through the converter, then two to the tails, every length an estimate. The loudness measurement
  runs it to −41.0 LUFS, not heard.
- Its pictures are baked from K's model in eight Pontiac colors, the bird and TRANS AM gold in all, STARLIGHT BLACK the
  default, at a spacing of 0.004 m ([Model solids](image-assets.md#model-solids)).

### The Trans Am on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                         | Measured                                                                               |
| ------------------------------- | -------------------------------------------------------------------------------------- |
| 0–100 km/h                      | 7.6 s (60 mph in 7.2 s); 200 km/h not reached                                          |
| 0–400 m, 0–1,000 m              | 15.6 s, 28.2 s (between 1 s samples)                                                   |
| Speed after 240 s               | 197.5–198.8 km/h in fourth, on the fuel cut (4,918 rpm when sampled; it cuts at 4,935) |
| Redline speeds, first to fourth | 79, 119, 155, 191 km/h                                                                 |
| Shifts                          | 79, 119 and 155 km/h, at 5.4, 10.0 and 16.9 s                                          |
| Braking from 100 km/h           | 2.48 s, 35.1 m                                                                         |

It launches, shifts through its four gears and restarts from rest (103 km/h 8 s after stopping). In fourth, its top
gear, it passes the 4,700 rpm redline at 191 km/h and runs on to the existing fuel cut (1.05 × the redline, 4,935 rpm),
where it stays: the redline, an estimate, not the drag, sets its top speed. No shift rule or value was changed for it.

### The Trans Am's sources

The stage auditor's reading (2026-12-01) of A to D above, not read for these PRs. No primary source for the height,
mass, axle loads, power, torque, the second to fourth ratios, Cd, frontal area or the exhaust was read. Not decided, for
K ([NEXT](NEXT.md#stage-fb--the-firebird-trans-am-of-1979)): the estimates and secondary values above, the colors' base
colors, and the traffic it joins.

## Chevrolet Corvette of 1984: sources versus authored

`CORVETTE_C4_1984` is one of the ledger's selections, the 1984 US Corvette Base Coupe (1YY07), its debut year, with the
L83 Cross-Fire V8 and the Doug Nash 4+3 manual, of which the four base gears and fourth with overdrive are represented,
the overdrive as a fifth gear the driver chooses, `o` (K, 2026-12-02; in the car it does not engage at full throttle);
it drives TURBO OUTRUN's racing line ([Stage
C4R](NEXT.md#stage-c4r--the-corvette-c4-of-1984-on-turbo-outruns-racing-line)). K had it made from K's model (K,
2026-12-01 and 2026-12-02): its pictures are baked from the model, no longer drawn by shape authoring, and its
definition was set again from Chevrolet's 1984 catalogue and the ledger's conventions; its ID, name, sound, selection
order (41) and traffic are unchanged. The dimensions, colors, estimates and the tools' removal are the stage auditor's,
which K accepted.

The source column is the stage auditor's reading (2026-12-02), not read for the PR that wrote this section, of
Chevrolet's 1984 Corvette dealer catalogue (**A**, a primary source,
[PDF](https://xr793.com/wp-content/uploads/2017/07/1984-Chevrolet-Corvette.pdf)) and of secondary sources (**B**,
CorvSport's 1984 specifications and others, the evidence's item 6) and, for the overdrive, of the Corvette Action
Center's [1984 specifications](https://www.corvetteactioncenter.com/specs/c4/1984/84specs.html) and Corvette Story's
[1984 specifications](https://corvettestory.com/specs/1984-Corvette-specs-options.php) (**C**, secondary; an
overdrive of 0.60 told of in forums is held to be another car's, and no shop manual was read).

| Item                  | Source (auditor's reading)                                       | Authored `CORVETTE_C4_1984`                                                                                | Class              |
| --------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------ |
| Length, width, height | 176.5 / 71.0 / 46.7 in (4,483 / 1,803 / 1,186 mm) (A, p. 17)     | 4.483 / 1.803 / 1.186 m                                                                                    | source             |
| Tracks, wheelbase     | 59.6 / 60.4 in (1,514 / 1,534 mm); 96.2 in (2,443 mm) (A, p. 17) | 1.514 / 1.534 m; axles 1.19707 / 1.24593 m (51:49, a 1989 car's figure, B; unchanged)                      | source, secondary  |
| Mass                  | 3,164 lb (1,435 kg) with the manual (A, p. 17)                   | **1,510 kg**: 1,435 + the 75 kg driver (was 1,445)                                                         | source, calculated |
| Inertias              | —                                                                | Box estimates 2,938 / 2,706 kg m² (were 2,812 / 2,589)                                                     | calculated         |
| Tires                 | P215/65R15 (A, p. 2)                                             | Radii **0.33 m**, half the nominal 660.5 mm (were 0.324); inertias 2.7225 / 2.9403 (25r², 27r², unrounded) | source, estimate   |
| Brakes                | —                                                                | 1,510 × 11.5 m/s², 65:35, × 0.33 m, to 25 N m: 3,725 / 2,000 N m (were 3,500 / 1,875)                      | game design        |
| Final                 | 3.07 (A, p. 16)                                                  | 3.07                                                                                                       | source             |
| Power, torque         | 205 hp (A, p. 16); at 4,300 rpm, 290 lb-ft at 2,800 rpm (B)      | Points 3 and 4 unchanged: 393.187205 N m at 2,800, 339.485266 N m at 4,300                                 | source, secondary  |
| Redline               | —                                                                | **5,000 rpm** (was 5,200, which failed the curve's check): (1 − 0.82) × 4,300 / (5,000 − 4,300) = 1.11 ≥ 1 | estimate           |
| Curve's fifth point   | —                                                                | 278.377918 N m at 5,000 (0.82 of point 4's; was 261.640505 at 5,200)                                       | estimate           |
| Transmission          | 2.88 / 1.91 / 1.33 / 1.00 (B); fourth with overdrive 0.67 (C)    | The base four and **0.67**, a fifth gear shown `o`; second's and third's overdrives not represented        | secondary          |
| Idle, CG, drag        | —                                                                | 700 rpm, 0.46 m, 0.410375 kg/m, unchanged; their sources not established                                   | estimate           |
| Sound                 | —                                                                | Unchanged                                                                                                  | —                  |

Its reach, half the diagonal of its length and width, is 2.42 m, under the 4 m limit.

### The C4 of 1984 on the flat

The ledger's validation run ([validation](chase-turbo-vehicles/validation.md)), the existing solver on the flat, dry,
windless straight with the automatic shifts, not compared with the real car's figures and not tuned:

| Measure                      | Measured                                                                                                                      |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 0–100 km/h, 0–200 km/h       | 6.73 s, 29.00 s, unchanged by the fifth gear                                                                                  |
| Speed after 240 s            | 236.5 km/h in `o` at 3,935 rpm, below the redline and off the fuel cut (209.5 km/h in fourth on the fuel cut with four gears) |
| Redline speeds, first to `o` | 70, 106, 152, 203, 302 km/h                                                                                                   |
| Shifts                       | 70, 106, 152 and 203 km/h, at 4.0, 7.4, 14.6 and 30.4 s; fourth to `o` from 5,037 to 3,375 rpm                                |
| Braking from 100 km/h        | 2.50 s, 35.2 m                                                                                                                |

It launches, shifts through its five gears and restarts from rest (111 km/h 8 s after stopping). In `o` its top speed is
set by its power against drag, not by the redline.

### The C4 of 1984's pictures and sources

Its pictures are baked from K's model in eight colors of the catalogue's page 21, RED the default
([Model solids](image-assets.md#model-solids)). The overhangs (0.990 and 1.050 m) are the model's own share, A giving
none (a secondary source gives 40.5 and 39.7 in, 1.029 and 1.008 m). Not decided, for K
([NEXT](NEXT.md#stage-c4m--the-corvette-c4-of-1984-from-ks-model)): the estimates and secondary values above and the
colors' base colors.

## BMW M3 of 1987: sources versus authored

K takes the BMW M3 of 1987, the E30 coupe, for OUTRUN's traffic driven hard on the racing line, beside the 911 Turbo 3.3
of 1986, and later for CANNONBALL in TOP SPEED (K, 2026-12-02 and 2026-12-03); nothing here claims an original says so.
`BMW_M3_1987` is the 1987 European M3 with the S14B23 2.3 L in-line four without a catalytic converter (200 PS), the
Getrag 265 five-speed manual with its dog-leg first and the 3.25 final, driven by its rear wheels. Its listing selects
the S14B23 2.3 L, the 5MT and the 3.25 axle; its engine is shown as `I4`, its identifier as `E30 M3` and its name as
`M3`. FREE PLAY's classes offer it through catalog membership, as every vehicle. Its numbers follow this ledger's
[conventions](#numerical-conventions-and-remaining-uncertainty); the estimates among them add no formula or rule and no
exception for this car. Its selection order is 65.

The source column is the stage auditor's reading (2026-12-03), not read for the PR that wrote this section, of:

- **A**, the E30 M3's specification table in the BMW Group's press material, a later compilation, read in a search
  excerpt, the original not opened
  ([press.bmwgroup.com](https://press.bmwgroup.com/deutschland/article/attachment/T0082243DE/125133));
- **B**, BMW's German sales brochure of 1987, "M3 Faszination", a primary source;
- **C**, BMW's workshop data (TIS), "TD Engine in General, S14, M3";
- **D**, BMW's US catalogue of 1987, "M3";
- **E**, auto motor und sport's figures, a **secondary** source, its axle loads those of a test car of 1988–89 with the
  catalytic converter;
- **F**, BMW's parts catalogue (ETK), the European car without a converter built 03/1987;
- **G**, a parts seller's camshaft figure, a **secondary** source.

| Item                  | Source (auditor's reading)                                                                                                | Authored `BMW_M3_1987`                                                                                 | Class              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------ |
| Length, width, height | 4,345 / 1,680 / 1,370 mm (A, E agreeing)                                                                                  | 4.345 / 1.68 / 1.37 m                                                                                  | source             |
| Tracks, wheelbase     | 1,412 / 1,424 mm; 2,562 mm (A, E)                                                                                         | 1.412 / 1.424 m; 2.562 m                                                                               | source             |
| Mass                  | 1,200 kg (A, E)                                                                                                           | **1,275 kg**: 1,200 + the 75 kg driver                                                                 | source, calculated |
| Axles                 | 52.1 % front (E)                                                                                                          | **1.2272 / 1.3348 m** from the CG                                                                      | secondary          |
| Engine                | 93.4 × 84.0 mm, 2,302 cc, 10.5:1 (C); 2,302 cm³ (B)                                                                       | 2,302 cc, `cycle` 4, 10.5; idle **880**                                                                | source, estimate   |
| Power, torque         | 200 PS, 240 N m at 4,750 rpm (B); 200 PS (147 kW) at 6,750 rpm (A); C's line without a converter 147 kW at 6,900, 245 N m | Point 3: 240 N m at 4,750; point 4: 207.962459 N m at 6,750 (147 kW); B and A taken, not C             | source             |
| Curve's other points  | —                                                                                                                         | 139.2 at 880 and 204.0 at 2,815 (0.58 and 0.85 of point 3's), 170.529216 at 7,250 (0.82 of 4's)        | estimate           |
| Redline               | 7,250 rpm, C's highest permitted speed for the car with a converter (none given without)                                  | **7,250 rpm**; the check holds ((1 − 0.82) × 6,750 / (7,250 − 6,750) = 2.43 ≥ 1)                       | source             |
| Transmission          | Getrag 265, dog-leg first: 3.72 / 2.40 / 1.77 / 1.26 / 1.00; final 3.25 (A)                                               | The five ratios and the final, shifted by the existing automatic shifts                                | source             |
| Tires                 | 205/55 VR 15 (D, A)                                                                                                       | Radii **0.30325 m**, half the nominal 606.5 mm; inertias 2.299 / 2.483                                 | source, estimate   |
| Drag                  | Cd 0.33 (D, A)                                                                                                            | `q = 0.5 × 1.225 × 0.33 × (1.68 × 1.37 × 0.85)` = **0.395 kg/m**; the frontal area an estimate         | source, estimate   |
| CG height             | —                                                                                                                         | **0.50 m**                                                                                             | estimate           |
| Inertias              | —                                                                                                                         | Box estimates 2,306 / 2,205 kg m²                                                                      | calculated         |
| Brakes                | —                                                                                                                         | 1,275 × 11.5 m/s², 65:35, × 0.30325 m, to 25 N m: 2,900 / 1,550 N m                                    | game design        |
| Suspension            | —                                                                                                                         | 1.5 Hz, 0.4, 0.3 m                                                                                     | game design        |
| Valves, firing        | 1-3-4-2; two exhaust valves a cylinder of 32 mm (C); 246° for the standard inlet cam (G)                                  | `valve` **0.0453 m**, their combined area (32 × √2, as the Supra's), `open` **0.3417**, G's 246° / 720 | source, estimate   |
| `exhaust.diameter`    | The manifold without a converter, pipe 50 × 2 mm (F)                                                                      | **0.046 m**                                                                                            | source             |
| `exhaust.tubes`       | Two outlets, two pipes side by side through a front and a rear silencer to two tail pipes (F; D's "twin-tube exhaust")    | Branches of 0.45 (1, 4) and 0.35 m (3, 2) to two junctions; from each one tube of **5.5 m**            | estimate           |

Its reach, half the diagonal of its length and width, is 2.33 m, under the 4 m limit.

### The M3 in the current model

- Its five forward gears are shifted by the existing automatic shifts, as every car's; its dog-leg first changes
  nothing there. Its tire is the default tire.
- Its driving and its pictures keep the same tyre size: the rolling radius, 0.30325 m, is the tyre's nominal half
  diameter.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](audio.md#observations-and-engine-sounds)): F's two runs kept apart, the silencers counted in each tube's
  length as the Beetle's (K), every length an estimate, F's drawing having no dimensions. The loudness measurement
  runs it to −39.9 LUFS, not heard.
- Its pictures are baked from K's model in four BMW colors, HENNA RED the default, at a spacing of 0.004 m
  ([Model solids](image-assets.md#model-solids)).

### The M3 on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                        | Measured                                                |
| ------------------------------ | ------------------------------------------------------- |
| 0–100 km/h                     | 6.22 s (60 mph in 5.9 s); 0–200 km/h 26.75 s            |
| 0–400 m, 0–1,000 m             | 14.5 s, 26.4 s                                          |
| Speed after 240 s              | 239.6 km/h in fifth at 6,863 rpm, below the redline     |
| Redline speeds, first to fifth | 69, 106, 144, 202, 255 km/h                             |
| Shifts                         | 69, 106, 144 and 202 km/h, at 3.7, 6.9, 11.9 and 28.1 s |
| Braking from 100 km/h          | 2.57 s, 36.2 m                                          |

It launches, shifts through all five gears and restarts from rest (116 km/h 8 s after stopping). In fifth its top
speed is set by its power against drag, not by the redline.

### The M3's sources

The stage auditor's reading (2026-12-03) of A to G above, not read for these PRs. A and E agree on the dimensions; C's
power and torque without a converter (147 kW at 6,900 rpm, 245 N m) disagree with B and A, which match the model year
and were taken (the stage auditor's choice). No idle speed, frontal area or exhaust length was read. Not decided, for
K ([NEXT](NEXT.md#stage-mv--the-m3-and-the-v8-vantage-of-1987)): the estimates and secondary values above, the three
colors' base colors but the key's, and the colors' names, from secondary sources.

## Aston Martin V8 Vantage of 1987: sources versus authored

K takes the Aston Martin V8 Vantage of 1987, the X-Pack, for CANNONBALL in TOP SPEED in the Jaguar XJ-S's place (K,
2026-12-02 and 2026-12-03); nothing here claims an original says so. CANNONBALL in TOP SPEED is not made, and no series
runs it yet. `ASTON_MARTIN_V8_VANTAGE_1987` is the 1987 V8 Vantage saloon with the X-Pack engine (V580X, 5,340 cc, four
Weber 48 IDF carburettors, 410 bhp), the ZF five-speed manual and the 3.54 final, on 255/50VR16 tyres, driven by its
rear wheels. Its listing selects the X-Pack 5.3 L, the 5MT and the 3.54 axle; its engine is shown as `V8`, its
identifier as `V8 Vantage` and its name as `V8 VANTAGE`. FREE PLAY's classes offer it through catalog membership, as
every vehicle. Its numbers follow this ledger's [conventions](#numerical-conventions-and-remaining-uncertainty); the
estimates among them add no formula or rule and no exception for this car. Its selection order is 66.

The source column is the stage auditor's reading (2026-12-03), not read for the PR that wrote this section, of:

- **A**, Aston Martin Lagonda's 1980 catalogue, its technical page, a primary source; the X-Pack has the same body
  ([astonmartins.com](https://astonmartins.com/wp-content/uploads/2013/02/aston-martin-1980-brochure.pdf));
- **B**, astonmartins.com's record of the X-Pack, a **secondary** source ([astonmartins.com](https://astonmartins.com/?p=1293));
- **C**, Aston Martin's page of its past cars, "AMV8" (the saloon);
- **D**, an owners' forum, a **secondary** source.

| Item                 | Source (auditor's reading)                                                                   | Authored `ASTON_MARTIN_V8_VANTAGE_1987`                                                           | Class               |
| -------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------- |
| Length, height       | 466.7 / 132.7 cm; wheelbase 261 cm (A)                                                       | 4.667 / 1.327 m; 2.61 m                                                                           | source              |
| Width, tracks        | 1,892 mm over the flared arches; 1,554 / 1,586 mm (B)                                        | 1.892 m; 1.554 / 1.586 m                                                                          | secondary           |
| Mass                 | 1,818 kg (C, B)                                                                              | **1,893 kg**: 1,818 + the 75 kg driver                                                            | source, calculated  |
| Axles                | —                                                                                            | **1.2528 / 1.3572 m** from the CG: 52 % front                                                     | estimate            |
| Engine               | 100 × 85 mm, 5,340 cc (A); 10.2:1 (B, the X-Pack)                                            | 5,340 cc, `cycle` 4, 10.2; idle **800**                                                           | source, secondary   |
| Power, torque        | 410 bhp at 6,000 rpm, 395 lb-ft (535.5 N m) at 5,100 rpm (B; elsewhere 403 bhp, ADAC 375 PS) | Point 3: 535.54809 N m at 5,100; point 4: 486.595465 N m at 6,000 (410 bhp)                       | secondary           |
| Curve's other points | —                                                                                            | 310.62 at 800 and 455.22 at 2,950 (0.58 and 0.85 of point 3's), 399.008281 at 6,500 (0.82 of 4's) | estimate            |
| Redline              | —                                                                                            | **6,500 rpm**; the check holds ((1 − 0.82) × 6,000 / (6,500 − 6,000) = 2.16 ≥ 1)                  | estimate            |
| Transmission         | ZF five-speed: 2.90 / 1.78 / 1.22 / 1.00 / 0.845; final 3.54 (A)                             | The five ratios and the final, shifted by the existing automatic shifts                           | source              |
| Tires                | 255/50VR16 (B)                                                                               | Radii **0.3307 m**, half the nominal 661.4 mm; inertias 2.734 / 2.953                             | secondary, estimate |
| Drag                 | Cd 0.36 (B)                                                                                  | `q = 0.5 × 1.225 × 0.36 × (1.892 × 1.327 × 0.85)` = **0.471 kg/m**; the frontal area an estimate  | secondary, estimate |
| CG height            | —                                                                                            | **0.50 m**                                                                                        | estimate            |
| Inertias             | —                                                                                            | Box estimates 4,001 / 3,714 kg m²                                                                 | calculated          |
| Brakes               | —                                                                                            | 1,893 × 11.5 m/s², 65:35, × 0.3307 m, to 25 N m: 4,675 / 2,525 N m                                | game design         |
| Suspension           | —                                                                                            | 1.5 Hz, 0.4, 0.3 m                                                                                | game design         |
| Valves, firing       | 1-5-4-2-6-3-7-8, a two-plane 90° V8, one exhaust valve a cylinder (D)                        | `valve` **0.041 m**, `open` **0.4**; `firingPhases` by eighths                                    | secondary, estimate |
| `exhaust.diameter`   | —                                                                                            | **0.045 m**                                                                                       | estimate            |
| `exhaust.tubes`      | Two tail pipes, one a side (K's model)                                                       | Each bank's manifold, end tubes 0.40 m and middle 0.30 m; from each one tube of **5.6 m**         | estimate            |

Its reach, half the diagonal of its length and width, is 2.52 m, under the 4 m limit.

### The V8 Vantage in the current model

- Its five forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire.
- Its driving and its pictures keep the same tyre size: the rolling radius, 0.3307 m, is the tyre's nominal half
  diameter.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](audio.md#observations-and-engine-sounds)): each bank to its own tail pipe, the two runs kept apart, the
  silencers counted in each tube's length as the Beetle's (K); D's firing order gives each bank its uneven run of
  pulses, and every size and length is an estimate. The loudness measurement runs it to −42.1 LUFS, not heard.
- Its pictures are baked from K's model in four Aston Martin colors, SUFFOLK RED the default, at a spacing of 0.004 m
  ([Model solids](image-assets.md#model-solids)).

### The V8 Vantage on the flat

The existing solver on this ledger's flat, dry, windless straight with the automatic shifts, not compared with the real
car's figures and not tuned:

| Measure                        | Measured                                                               |
| ------------------------------ | ---------------------------------------------------------------------- |
| 0–100 km/h                     | 4.90 s (60 mph in 4.67 s); 0–200 km/h 16.37 s                          |
| 0–400 m, 0–1,000 m             | 13.1 s, 23.4 s                                                         |
| Speed after 240 s              | 275.4 km/h in fifth at 6,662 rpm, past the redline, below the fuel cut |
| Redline speeds, first to fifth | 79, 129, 188, 229, 271 km/h                                            |
| Shifts                         | 79, 129, 188 and 229 km/h, at 3.5, 7.1, 14.3 and 23.1 s                |
| Braking from 100 km/h          | 2.52 s, 35.5 m                                                         |

It launches, shifts through all five gears and restarts from rest (137 km/h 8 s after stopping). In fifth it passes
the 6,500 rpm redline at 271 km/h and settles at 6,662 rpm, below the existing fuel cut (1.05 × the redline, 6,825
rpm), where its power meets its drag. No shift rule or value was changed for it.

### The V8 Vantage's sources

The stage auditor's reading (2026-12-03) of A to D above, not read for these PRs. The power is a secondary source's,
the sources disagreeing (403 bhp; ADAC's 375 PS). No axle load, idle or redline speed, camshaft timing, valve size or
exhaust drawing was read. Not decided, for K ([NEXT](NEXT.md#stage-mv--the-m3-and-the-v8-vantage-of-1987)): the
estimates and secondary values above, the three colors' base colors but the key's, and the colors' names, from
secondary sources.
