# Suzuki GSX1100SZ Katana of 1982

`GSX1100SZ` is the 1982 United Kingdom Katana/GS110X. The [road motorcycles' conventions](README.md#road-motorcycles)
hold for it.

| Identity                        |                                                                                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Model year and market           | 1982 UK standard cast-wheel Katana                                                                                                                     |
| Sales model / frame series      | GSX1100SZ / GS110X                                                                                                                                     |
| Engine identity                 | GSX1100S air-cooled DOHC 16-valve TSCC inline four; stamped engine-code prefix not verified                                                            |
| Stock appearance anchor         | Silver body, black trim and two-tone seat; 1982 brochure and manufacturer service-manual photographs. Exact 1982 UK paint name/code remains unverified |
| Adopted engine output / rpm     | 82.7727 kW / 8500                                                                                                                                      |
| Peak torque / rpm               | 96.1052 Nm / 6500                                                                                                                                      |
| Runtime upper point rpm         | 9500                                                                                                                                                   |
| Comparison mass kg              | 324                                                                                                                                                    |
| Effective front / rear radius m | 0.3203 / 0.3203                                                                                                                                        |

## Engine

| Item                              | GSX1100SZ                                                                                                              |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Cycle / layout                    | Four-stroke inline four, air cooled, DOHC, four valves per cylinder, TSCC                                              |
| Bore × stroke                     | 72.0 × 66.0 mm                                                                                                         |
| Manufacturer nominal displacement | 1074 cc                                                                                                                |
| Geometric displacement            | pi/4 × 72² × 66 × 4 /1000 = 1074.8770769 cc                                                                            |
| Rounding interpretation           | Retain manufacturer's nominal 1074; geometry rounds to 1075, but do not describe the source's 1074 as nearest rounding |
| Compression                       | 9.5:1                                                                                                                  |
| Carburetors                       | Four Mikuni BS34SS, 34 mm; source service IDs 49250/49260, country-specific ID mapping not resolved                    |
| Nominal idle                      | 1050 ±100 rpm                                                                                                          |
| Source torque                     | 9.8 kgm at 6500 rpm, specialist general-1982 specification                                                             |
| Adopted torque                    | 96.10517 Nm at 6500 rpm; UK applicability estimated                                                                    |
| Source output                     | 111 hp/bhp at 8500 rpm; UK-specific test basis unverified                                                              |
| Adopted output                    | 82.77268575 kW at 8500 rpm, interpreting hp/bhp as mechanical hp; engineering estimate                                 |
| Runtime upper operating point     | 9500 rpm, engineering estimate                                                                                         |
| Historical tachometer red zone    | Not verified; runtime limit is not claimed to be an OEM limiter                                                        |
| Firing order                      | Manufacturer: 1-2-4-3                                                                                                  |

No source supplies an applicable complete measured crankshaft torque trace. Rated output is treated as engine output,
not a rear-wheel dyno trace. The conversion is 1 mechanical hp = 745.6998715822702 W and 1 kgf m = 9.80665 Nm. Suzuki's
specialist label does not state its test standard; it is not called verified metric PS or corrected rear-wheel power.

| Point                    | GSX1100SZ             |
| ------------------------ | --------------------- |
| A, idle                  | (1050, 35)            |
| B, low/mid-range         | (4000, 74)            |
| C, maximum torque        | (6500, 96.10517)      |
| D, maximum power         | (8500, 92.9906971017) |
| E, upper operating point | (9500, 79)            |

A/B/E torque and B/E rpm are estimates, not dynamometer samples. D torque is `P*60/(2*pi*rpm)`. Every interval uses the
existing linear torque interpolation. Power inside a segment is proportional to `a*rpm² + b*rpm`; its possible
stationary point `-b/(2*a)` is checked as well as endpoints. The existing compiler admitted the curve and reported C as
peak torque and D as peak power. Extra decimal digits in converted points preserve unit conversion, not measurement
precision.

## Transmission

| Reduction                | GSX1100SZ                            |
| ------------------------ | ------------------------------------ |
| Primary stages in manual | 87/49 = 1.7755102041 (printed 1.775) |
| Chain final              | Rear 42 / front 15 = 2.800           |
| Runtime finalDriveRatio  | (87/49) × (42/15) = 4.9714285714     |
| First                    | 35/14 = 2.500                        |
| Second                   | 32/18 = 1.7777777778                 |
| Third                    | 29/21 = 1.3809523810                 |
| Fourth                   | 27/24 = 1.125                        |
| Fifth                    | 25/26 = 0.9615384615                 |

A stock five-speed constant-mesh, wet multiplate-clutch motorcycle with rear chain drive and no extra subtransmission.
Historical cable operation is an implementation assumption consistent with the standard architecture; its detailed
mechanism is not simulated. Each `gearRatios[i]` is the gearbox stage alone; `finalDriveRatio` combines the primary and
chain stages once. Suzuki's printed tooth counts yield exact ratios, rather than
repeated rounding of the decimal table.

## Chassis

| Item                                      | GSX1100SZ                                                                         |
| ----------------------------------------- | --------------------------------------------------------------------------------- |
| Length × width × height                   | 2260 × 715 × 1205 mm                                                              |
| Wheelbase                                 | 1520 mm                                                                           |
| Seat / ground clearance, documentary only | 775 /175 mm; specialist's 790 mm seat figure not used                             |
| Front tire / rim                          | 3.50V19 /19 inches                                                                |
| Rear tire / rim                           | 4.50V17 /17 inches                                                                |
| Brakes                                    | Twin front discs, single rear disc                                                |
| Exact disc diameter                       | Not established in the consulted target sheets; not invented                      |
| Front suspension                          | Telescopic anti-dive fork, four-way spring adjustment, 150 mm travel              |
| Rear suspension                           | Swingarm, twin shocks, four-way damping/five-way spring adjustment, 109 mm travel |
| Caster / trail, documentary only          | 61 degrees 50 minutes from horizontal /118 mm                                     |
| Published dry / curb mass                 | 232 kg dry; no comparable curb value verified                                     |
| Tank / reserve                            | 22 /5 L                                                                           |
| Engine oil                                | 3.2 L change, 3.6 L with filter, 4.0 L total                                      |
| Fork oil                                  | 227 cc each                                                                       |
| Adopted fixed loaded mass                 | 232 +4.5 operating-fluid allowance +10×0.75 +75+5 = 324 kg                        |

Suzuki's 4.5 kg operating-fluid allowance is an estimate: 4.0 L total engine oil at an assumed 0.86 kg/L gives about
3.44 kg; both forks add about 0.39 kg; the balance covers brake/battery fluid and dry-weight convention uncertainty. It
is not a source-verified wet mass. The engine is air cooled, so no liquid-cooling charge is fabricated. All mass and
load-distribution uncertainty persists in inertia and performance calculations.

The width is the manufacturer's overall dimension. The consulted specifications do not explicitly define mirror
inclusion; using it as handlebar/body width without mirror projections is a documented estimate under the existing
footprint contract. Both tracks are zero.

No applicable measured rolling circumference was found. For these old inch designations, the geometric estimate assumes
rounded section height equal to nominal width, computes `(rim_inches/2 + section_inches)*0.0254`, then applies an
assumed 0.97 effective-rolling factor. This does **not** claim that the old tires have a verified modern 100%
aspect-ratio marking. Both estimated unloaded radii are 0.3302 m and both adopted rolling radii 0.3203 m.

The old SZ really has a 17-inch rear rim in the primary specification. This is not a modern front/rear 17-inch
conversion. Older SX 3.25V19/4.00V18 entries, GSX750S dimensions and later wide tires are not substituted.

Estimated static front load is 49% with the common comparison load: contact distances from CG 0.7752/0.7448 m. Front
load is rear distance divided by wheelbase. Desired CG is `wheelbase*0.3`, 0.456 m. Yaw/pitch inertia estimates are
180/205 kg m²; station wheel inertias 0.6/0.8 kg m²; brake station capacity estimates 800/350 Nm, for the
twin-front/single-rear layout without a per-bike friction bonus. Quadratic drag is estimated at 0.245 kg/m, CdA about
0.400 m² at 1.225 kg/m³, a road rider's posture; no wind-tunnel test or period top-speed target proves it.

## Sound

Two crank revolutions per cycle, with evenly spaced events at 0, 0.25, 0.5 and 0.75 in the source firing order 1-2-4-3:
the conventional four-stroke inline-four timing interpretation. The equivalent valve diameter is `sqrt(2)*23 mm`, from
two source-verified 23 mm exhaust valves; the 288/720 open fraction is estimated. Constant effective valve opening
simplifies the source hardware; none of these acoustic values modifies engine power.

## On the flat

Measured when it was added ([validation](validation/road-motorcycles/README.md#gsx1100sz), with its gears and shifts),
through the solver of that time:

| Measure                                    | Measured        |
| ------------------------------------------ | --------------- |
| 0–100 s                                    | 3.833           |
| 0–100 distance m                           | 50.270          |
| Speed at 240 s km/h                        | 233.742         |
| Travel m                                   | 15138.834       |
| Final rpm / gear                           | 9415.2 / 5      |
| 100–stop s                                 | 2.683           |
| 100–stop m                                 | 37.531          |
| End km/h                                   | 0.019           |
| Restart after 8 s km/h                     | 162.180         |
| Left/right lateral acceleration range m/s² | -4.660 to 4.713 |
| Full-speed brake s / m                     | 5.617 / 175.359 |
| Final brake km/h                           | 0.174           |

## Pictures

Drawn from its shape recipe ([Shape solids](../specifications/image-assets.md#shape-solids)), provisional ([pictures of
the road motorcycles](README.md#road-motorcycles)). The baseline is the 1982 silver production bike: angular small front
fairing with rectangular headlamp and short screen, rectangular mirrors, shaped tank/knee area, two-tone black/gray
seat, silver engine, period star-pattern cast wheels, twin rear shocks, left chain and black-chrome stock mufflers on
both sides. Later orange paint, black engine, different cast wheels, wire wheels and aftermarket pipes are excluded.
Exact UK-specific lamp/indicator details and silver paint code remain uncertain, so the generated geometry is explicitly
provisional. RED, BLUE and BLACK are game recolors, without historical paint codes; later Bright Silver Metallic 13L
evidence is not sufficient to claim that code here.

Source image actually inspected: the 1982 brochure and service model-identification references [below](#evidence).

## Evidence

Its source record is the [numeric ledger](GSX1100SZ.csv): for each numeric mechanics and sound field but the exhaust's
diameter and tubes ([Audio](../specifications/audio.md#observations-and-engine-sounds)), its original value, source and
conversion. Read on 2026-10-23:

1. **Suzuki GSX1000/1100 Service Manual 99500-39011-01E**, section 11, GSX1000SZ/GSX1100SZ. [Manufacturer scan hosted by
   Didier Clergue](http://didier.clergue.free.fr/gsx/GSX1000-1100S_1980-1982_Katana_Service_manual_99500-39011-01E.pdf).
   The supplied HTTPS endpoint returned 503; the public HTTP endpoint delivered the actual 345-page scan, not search
   snippets. Read pp11-1–11-3 and pp11-45–11-46 (PDF pages 288–290, 332–333), including the separate GSX1100S column.
   Model photographs and the specification/tooth-count sheet were visually checked. General SZ specifications are used
   where no market exception is listed; a UK-specific power test is not supplied by these pages.
2. **Suzuki GSX-S Supplementary Service Manual 99501-37000-01E**, September 1981. [KATANA Club scan
   index](https://katanaclub.nl/techniek/service_manual.php). Read the individual page scans, particularly GSX1100S
   service data: [printed p52, valves](https://katanaclub.nl/techniek/-workshop_manual/GB---GSXS_0067.jpg), [p56,
   transmission](https://katanaclub.nl/techniek/-workshop_manual/GB---GSXS_0071.jpg), p58 ignition, p59 tires and p60
   fluids. The p52 sheet visibly gives 23.0 mm exhaust valve diameter. The old GSX1100SX/E27 exceptions are distinct
   from the SZ target. The archive warns that the first eight scans are cropped; the uncropped section-11 specifications
   above supply the complete size/weight table instead.
3. **Suzuki 1982 GSX1100SZ English eight-page brochure**, scanned on [SuzukiCycles brochure
   archive](https://www.suzukicycles.org/GSX-series/GSX1100S-Katana_brochures.shtml). Downloaded the eight actual 1982
   scans and visually inspected the cover, rear/right, front/right and engineering illustrations.
   [Cover](https://www.suzukicycles.org/photos/Katana/GSX1100S-Katana-brochures/1982-GSX1100SZ-Katana-8-pages/GSX1100SZ_broch1_01_L.jpg),
   [rear/right](https://www.suzukicycles.org/photos/Katana/GSX1100S-Katana-brochures/1982-GSX1100SZ-Katana-8-pages/GSX1100SZ_broch1_02_L.jpg),
   [front/right](https://www.suzukicycles.org/photos/Katana/GSX1100S-Katana-brochures/1982-GSX1100SZ-Katana-8-pages/GSX1100SZ_broch1_03_L.jpg).
   Archive image access requires its ordinary page Referer header. These show the silver production body and standard
   cast wheels. The archive's separate 1980/1981 UK preproduction brochures and later orange/black-engine pictures are
   not the baseline. The brochure confirms appearance; exact UK paint code remains unconfirmed.
4. **SuzukiCycles, GSX1100S Katana model history**, Jarmo Haapamaki. [1982 year-code Z
   section](https://www.suzukicycles.org/GSX-series/GSX1100S_Katana_a.shtml). Read the page and its market-difference
   discussion: 111 hp at 8500 rpm and 9.8 kgm at 6500 rpm for the general 1982 model, with different reported German and
   Italian powers. This is a specialist source, not a UK homologation or measured dynamometer curve. The adopted UK
   power/torque anchors therefore remain engineering estimates. The page alternates hp and bhp, so the mechanical-hp
   interpretation is also explicit.

GS110X is the user-specified Suzuki frame series, not a verified engine prefix.

The MotorcycleSpecs Katana page mixes 83.9 kW/111 hp with 9500 rpm, gives a first-gear tooth-count typo 35/15, and
includes a later US 1000/1100 comparison article. Those values are not averaged into the selected 1982 UK bike: the
factory's 35/14 first gear and SZ-specific tire rows take precedence.

The copied scans and reference photographs remain research material outside the repository. Failed/blocked dealer
endpoints, unread downloaded base chapters and irrelevant search results are not supporting sources.
