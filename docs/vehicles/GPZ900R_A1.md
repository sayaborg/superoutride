# Kawasaki GPZ900R of 1984

`GPZ900R_A1` is the 1984 United Kingdom ZX900-A1/ZX900A. The [road motorcycles' conventions](README.md#road-motorcycles)
hold for it.

Research access date: 2026-10-23 JST. The adopted vehicle is the standard first-year UK GPZ900R, frame family ZX900A,
with the original 16-inch front wheel, 18-inch rear wheel, six-speed chain transmission and twin stock silencers. It is
not an A7 with later fork, brakes or wheels. The engine is Kawasaki's liquid-cooled 908 cc DOHC 16-valve inline four;
ZX900AE is the engine prefix recorded by the specialist model page and the UK auction vehicle. Its verified firing order
is 1-2-4-3. All four cylinders fire at even 180-degree crank intervals over the four-stroke cycle.

| Identity                                   |                                                |
| ------------------------------------------ | ---------------------------------------------- |
| Model year / market                        | 1984 UK                                        |
| Sales model / frame or manufacturer family | ZX900-A1 / ZX900A                              |
| Engine                                     | 908 cc liquid-cooled DOHC inline four, ZX900AE |
| Forward gears / drive                      | 6 / chain                                      |
| Adopted engine output / rpm                | 84.6 kW / 9500                                 |
| Peak torque / rpm                          | 85.3 Nm / 8500                                 |
| Runtime upper point rpm                    | 10500                                          |
| Comparison mass kg                         | 320                                            |
| Effective front / rear radius m            | 0.293216 / 0.325948                            |

## Adopted mechanics

The manual's default output is **84.6 kW (115 PS) at 9500 rpm**, with **85.3 Nm at 8500 rpm**. These are manufacturer
engine-output declarations; the manual does not identify a DIN/SAE/JIS test procedure or rear-wheel measurement. The
US/Canada 110 PS and Swiss 69 PS exceptions are excluded. The kW declaration owns the power conversion rather than
reconverting the rounded 115 PS number. Compression 11.0:1, displacement 908 cc and four-stroke operation are direct
manual specifications.

Primary reduction 97/56 and final chain 49/17 are multiplied once into `finalDriveRatio` 4.99264705882353. The six
internal gearbox ratios are 42/15, 38/19, 35/22, 32/24, 30/26, 29/28. US/Canada 50/17 final sprockets are not adopted.
These reductions apply independently of the existing common transmission efficiency; authored engine torque is
crankshaft torque and is not pre-discounted to rear-wheel torque.

The torque curve points, in rpm/Nm, are A 1000/25, B 5000/62, C 8500/85.3, D 9500/85.0389990668 and E 10500/72. A/B/E
are estimates; idle 1000 rpm is an estimate, not inferred as a factory idle setting solely from the manual's ignition
timing reference at 1000 rpm. D is exactly 84600/(9500 × 2π/60). Analytic segment-interior extrema and all five knots
establish the global maximum at D, 84.6 kW. The quoted 10500 rpm redline is the model's adopted operating limit;
existing shared fuel-cut behavior is not represented as a factory limiter specification.

Dimensions 2200 × 750 × 1215 mm and wheelbase 1495 mm come from the A1/A2 manual. Width 750 mm is adopted as body width
excluding mirrors under the existing geometry contract; the manual does not explicitly state whether its measurement
includes mirrors, so that interpretation remains uncertain. Tire codes 120/80V16 and 130/80V18 give nominal unloaded
radii 0.2992 m and 0.3326 m. A common estimated 0.98 rolling-radius factor gives 0.293216 m and 0.325948 m. No measured
tire rollout or original tire construction is claimed.

The comparison mass is **320 kg**: manual curb mass, front 123 kg + rear 126 kg = 249 kg, minus 12 L fuel at 0.75 kg/L
to reach 10 L, plus 75 kg rider and 5 kg clothing/helmet/equipment. The curb declaration is assumed to include a full 22
L tank and operating fluids; no oil/coolant is added again. The manual separately declares 228 kg dry, which is not used
as the mass anchor. A 48% front/52% rear laden split is estimated, giving front axle distance 0.7774 m and rear 0.7176 m
from the center of mass. The source curb split 123/249 = 49.4% front is not silently treated as a laden split. Yaw and
pitch inertia use assumed gyration radii 0.80 m and 0.86 m respectively: 204.8 and 236.672 kg·m².

Common existing calibration is preserved: CG height 0.30 × wheelbase = 0.4485 m, both ride frequencies 1.5 Hz, damping
ratios 0.4, Q travel 0.3 m. Those are game calibration, not the real 140 mm front/115 mm rear suspension stroke. Wheel
inertias 0.65/0.90 kg·m² and quadratic drag 0.26 kg/m are engineering estimates. Brake capacities 800/350 Nm use the
[game-design calibration](README.md#road-motorcycles). The drag corresponds to CdA 0.42449 m² at air density 1.225 kg/m³
with a crouched rider, not a measured wind-tunnel or coast-down result. No tire-law overrides are present.

## Sound

Equal-area valve diameter is sqrt(2) × 24.7 mm; manual exhaust timing 65 BBDC + 180 + 45 ATDC gives 290/720 open
fraction. No recorded engine sound is claimed.

The selected stock palette is red/gray, combining primary F.RED tank identification, period red/gray body appearance and
the specialist Firecracker Red/Metallic Graystone name. Mirrors, rectangular headlamp, indicators, road seat, road-width
tires and both stock silencers belong to the vehicle. Alternative red/blue/black palettes are game-design recolors, not
assertions of UK factory paint options.

## Remaining uncertainty

No read UK test establishes a directly comparable maximum speed or acceleration time with rider/fuel/wind conditions.
Secondary reproduced performance claims are not validation targets. The manual directly supports the main
power/torque/gearing/dimensions, but laden mass conversion, body-width interpretation, axle split, inertia, effective
wheel radii, drag, low/high-rpm curve and acoustic geometry remain estimated. Brake capacities use the explicit
[game-design calibration](README.md#road-motorcycles). The shared physics model and its existing aids remain unchanged.

## Documentary identification

The following details describe the 1984 UK ZX900-A1 reference. They do not introduce additional simulated mechanisms.
Sources were accessed on 2026-10-23 JST.

| Item                                    | Reference specification                                                                                                                                                                                                      | Evidence and qualification                                                                                                                                                                                                                                                                                                              |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bore, stroke and geometric displacement | Four cylinders, 72.5 × 55.0 mm; calculated swept volume **908.214801 cm³**. Manufacturer declaration: **908 cm³**.                                                                                                           | Kawasaki manual, printed p. 1-6: bore, stroke, cylinder count and declared displacement. Calculation: `(π/4) × 72.5² × 55.0 × 4 / 1000`. The authored displacement retains the manufacturer's nominal 908 cc; rounded dimensions do not justify additional claimed precision.                                                           |
| Carburetion                             | Four Keihin **CVK34** constant-vacuum carburetors, nominal **34 mm** bore.                                                                                                                                                   | Manual p. 1-6 names `Keihin CVK34 × 4`; MotorcycleSpecs' A1 specification table explicitly gives four 34 mm carburetors. The carburetor model is primary-source verified; the explicit diameter and constant-vacuum interpretation are secondary corroboration.                                                                         |
| Front brakes                            | Two discs; secondary diameter **280 mm each**, with single-piston sliding calipers.                                                                                                                                          | Manual p. 1-8 verifies dual discs. The A1 secondary table supplies diameter and piston count; its reproduced _Motorcyclist_ 1984 review independently describes single-piston, single-action calipers. Exact UK disc dimensions were not verified in the read primary manual pages.                                                     |
| Rear brake                              | One disc; secondary diameter **270 mm**, with a single-piston caliper.                                                                                                                                                       | Manual p. 1-8 verifies a single disc. Diameter and piston count come from the A1 secondary table and remain qualified as secondary specifications.                                                                                                                                                                                      |
| Front fork                              | Conventional air-assisted telescopic fork; **140 mm** wheel travel. Fork stanchion diameter is **unresolved** in the read sources.                                                                                           | Manual p. 1-8 verifies pneumatic telescopic construction and travel. The secondary table says **39 mm**, while its reproduced _Motorcyclist_ 1984 review says **38 mm**; neither diameter is promoted to a verified UK specification. The review describes AVDS anti-dive hardware, which is documentary identification only.           |
| Rear suspension and swingarm            | Swingarm with **Uni-Trak** rising-rate linkage and a single shock; **115 mm** wheel travel. Aluminum swingarm and eccentric rear-axle carriers are secondary descriptions. Exact swingarm length is unknown.                 | Manual p. 1-8 verifies swingarm/Uni-Trak and travel. The reproduced _Motorcyclist_ 1984 review describes the aluminum arm, single shock, air-pressure/rebound adjustment and eccentric axle carriers. The reviewed bike is not unequivocally the UK-market variant.                                                                     |
| Clutch construction and operation       | **Wet multi-disc clutch, hydraulically operated**.                                                                                                                                                                           | Manual p. 1-7 directly verifies wet multi-disc construction. The reproduced _Motorcyclist_ 1984 review explicitly describes hydraulic operation and hand-lever engagement. No clutch-slip model or hydraulic-actuation simulation is added.                                                                                             |
| Crank and firing arrangement            | Transverse inline four; conventional **180-degree crank arrangement inferred** from even firing. **1-2-4-3** firing order is verified; four even events imply **180 crank degrees** between firings over a 720-degree cycle. | Manual p. 1-7 verifies cylinder numbering and firing order. The reproduced _Motorcyclist_ 1984 review explicitly attributes evenly spaced power strokes to this engine. The exact crankpin geometry was not independently read from a primary crankshaft drawing; distinguish the inferred crank layout from the verified firing order. |

Sources: [Kawasaki A1/A2 service-manual sample, printed pp.
1-6–1-8](https://manualplace.com/lib/kawasaki-gpz900r-1984-1990-workshop-manual-sample.pdf); [MotorcycleSpecs GPZ900R A1
table and reproduced _Motorcyclist_ 1984
review](https://www.motorcyclespecs.co.za/model/kawasaki/kawasaki_gpz900r_84.htm). The review's market limitations and
the secondary table's conflicting dimensions remain as documented here.

## On the flat

Measured when it was added ([validation](validation/road-motorcycles/README.md#gpz900r_a1), with its gears and shifts),
through the solver of that time:

| Measure                                    | Measured        |
| ------------------------------------------ | --------------- |
| 0–100 s                                    | 3.983           |
| 0–100 distance m                           | 49.754          |
| Speed at 240 s km/h                        | 232.516         |
| Travel m                                   | 15043.530       |
| Final rpm / gear                           | 9961.6 / 6      |
| 100–stop s                                 | 2.567           |
| 100–stop m                                 | 36.004          |
| End km/h                                   | 0.070           |
| Restart after 8 s km/h                     | 160.715         |
| Left/right lateral acceleration range m/s² | -4.653 to 4.681 |
| Full-speed brake s / m                     | 5.350 / 166.257 |
| Final brake km/h                           | 0.087           |

## Pictures

Drawn from its shape recipe ([Shape solids](../specifications/image-assets.md#shape-solids)), provisional ([pictures of
the road motorcycles](README.md#road-motorcycles)). It has a red/gray full fairing and rectangular light, the visual
single-shock layout and two stock-style silencers. Its front and rear brake discs use the provisional 280/270 mm
secondary-source diameters, and it retains the provisional 38 mm fork diameter despite conflicting secondary 39 mm
reports: a visual authoring choice, not a suspension-data change.

Source image actually inspected: Kawasaki ZX900-A1 manufacturer manual model-identification left/right views, printed
1-5, PDF page 12 in `https://manualplace.com/lib/kawasaki-gpz900r-1984-1990-workshop-manual-sample.pdf`.

## Evidence

Its source record is the [numeric ledger](GPZ900R_A1.csv): for each numeric mechanics and sound field but the exhaust's
diameter and tubes ([Audio](../specifications/audio.md#observations-and-engine-sounds)), its original value, source and
conversion.

| Source                                                                                                                                                | Pages or section read                                                       | What it establishes and limits                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Kawasaki GPZ900R workshop manual sample](https://manualplace.com/lib/kawasaki-gpz900r-1984-1990-workshop-manual-sample.pdf)                          | Printed 1-5 to 1-8; PDF 12-15, ZX900-A1/A2 views and general specifications | Manufacturer manual scan. Default specifications and country exceptions are distinguished. Printed 1-8 defines C/Cal/I/S/SA/U; the UK is not a reduced-output exception. Both A1 and A2 appear in the base specification heading; A1 parts catalog fixes the authored variant. |
| [CMSNL A1 Europe/UK catalog](https://www.cmsnl.com/kawasaki-zx900a1-1984-europe-uk-fr-gr-it-nr-sd_model12932/partslist/)                              | F12 fuel tank, diagram and item descriptions                                | Correct 1984 A1 catalog includes UK. F.RED tank 510015442B1; Alternative tank L.P.BL exists; only the selected red/gray stock scheme is authored.                                                                                                                              |
| [MotorcycleSpecs A1 page](https://www.motorcyclespecs.co.za/model/kawasaki/kawasaki_gpz900r_84.htm)                                                   | Reproduced period review, engine discussion                                 | Secondary reproduction gives 10500 rpm redline and two 24.7 mm exhaust valves per cylinder. Review market is not unequivocally UK. Its metadata wheelbase 1425 mm, seat 760 mm and trail 91 mm conflict with the manufacturer manual and are rejected.                         |
| [Zedder 1984 ZX900-A1](http://www.zedder.com/Info/84%20ZX900-A1%20Ninja.htm)                                                                          | Model/paint/serial identification                                           | US/Canada specialist reference: Firecracker Red/Metallic Graystone and ZX900AE prefix. Used only as paint-name/engine-prefix corroboration, not UK power or gearing.                                                                                                           |
| [Bonhams UK 1984 GPZ900R-A1](https://cars.bonhams.com/auction/32374/lot/515/1984-kawasaki-gpz900r-a1-frame-no-zx900a-002710-engine-no-zx900ae003218/) | UK registration, frame/engine serial and vehicle description                | A UK machine registered 21 May 1984, ZX900A-002710/ZX900AE003218, corroborates identity. It is a restoration project, so its present condition is not proof of untouched factory paint or performance.                                                                         |
