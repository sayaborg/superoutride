# McLaren MP4/4 of 1988

`MCLAREN_MP4_4` is Ayrton Senna's car of 1988, one authored configuration. The [racing vehicles'
conventions](README.md#racing-vehicles) hold for it.

| Identity                            |                                                                                                                                              |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Fixed identity and body             | 1988 Ayrton Senna #12, Italian GP body target; low rear wing incidence approximated from team photographs, exact Monza dimensions unverified |
| Dry setup and historic transmission | Slicks; carbon discs; six manual forward gears, conventional clutch; low three-shaft layout is not three speeds                              |
| Fixed test mass                     | 540 kg secondary-source base + 10 operating allowance + 20 fuel + 75 driver/equipment = **645 kg**                                           |

## Engine and chassis

| Item                           | MP4/4                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------- |
| Cycle / layout                 | 4-stroke, 80° V6 twin turbo                                                     |
| Bore × stroke                  | 79 × 50.8 mm reported; calculated geometry gives 1494.03 cc, adopt nominal 1494 |
| Intake / exhaust control       | Fuel injection, two IHI turbos; static net torque only                          |
| Crank / timing                 | Evenly spaced acoustic events; crank-pin geometry/firing order unverified       |
| Compression                    | Verified 9.4:1 geometric                                                        |
| Clutch / differential          | Multi-plate race clutch / limited-slip differential estimate                    |
| Suspension                     | Double wishbone/inboard spring-damper approximation                             |
| Tire outside radii, front/rear | 0.305 / 0.322 m estimates                                                       |

McLaren's 540 kg source does not state its weighing condition; the extra 10 kg is an explicit conservative operating
allowance. The 2.5 bar is historical context: no pressure computation assumes absolute or gauge pressure. Its final
ratio is 4.0. Its front and rear wheel inertias, 1.2 and 2.0 kg m², are equivalent to about 12.9 and 19.3 kg of rotating
mass at its adopted radii; the estimate keeps the planner-versus-solver braking check within its 5 % tolerance and is
not a period wheel measurement.

## On the flat

Measured when it was added ([validation](validation/racing-vehicles/README.md)), through the solver of that time:

| Terminal km/h   | Gear / RPM at 240 s | 0–100 / 0–200 s | Stop from terminal: seconds / metres | Restart km/h |
| --------------- | ------------------- | --------------- | ------------------------------------ | ------------ |
| 321.318–321.630 | 6 / 13647.1         | 3.400 / 6.950   | 5.533 / 235.89                       | 224.87       |

It is limited by top-gear fuel-cut cycling: its instantaneous final acceleration is not zero, and the range above
records the cycle.

## Pictures

Drawn from its shape recipe ([Shape solids](../specifications/image-assets.md#shape-solids)), provisional: the shape is
a visual estimate, not a dimensioned historic drawing ([pictures of the racing vehicles](README.md#racing-vehicles)).

## Evidence

Its source record is the [numeric ledger](MCLAREN_MP4_4.csv): for each numeric mechanics and sound field but the
exhaust's diameter and tubes ([Audio](../specifications/audio.md#observations-and-engine-sounds)), its original value
and unit, source section, selected condition, conversion, confidence and uncertainty. Read on 2026-10-22, but for
Honda's WGP, RACERS, MP4/4 and RA168E pages, which returned HTTP 403, were **not read** and are not counted as
confirmation:

| Reference                                                                                                                                                                                | Observed evidence and limit                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [McLaren MP4/4 heritage](https://www.mclaren.com/racing/heritage/cars/1988-formula-1-mclaren-mp4-4/)                                                                                     | RA168E 1.5 L V6 turbo, 150 L, sometimes over **700 bhp**. Its **2.8 bar** conflicts with the period report's 2.5 bar; it is not silently accepted. Team image supplies low body, white/red colors and Senna's yellow helmet, not proof of an Italian-GP-specific photograph or sponsor lettering.                                                                                                                                                       |
| [David Hebb, “Formula for Success: The Honda RA168E”](https://www.motorsportmagazine.com/archive/article/july-1990/80/formula-for-success-the-honda-ra168e/), Motor Sport July 1990, p80 | Reports Honda technical work: **685 (metric) bhp at 12,500 rpm by the end of 1988**, 313 ft lb at 10,000 rpm, over 295 ft lb from 8,000 to 12,000; 79 × 50.8 mm, 9.4:1, 2.5 bar and 150 L, IHI turbochargers, cast-iron block/aluminium heads, four valves. The explicit “metric” resolves **685 PS = 503.816644 kW**. Season-end output is not verified Italian GP output. “Safe at 13,500” is not a specified race redline; 13,000 here is estimated. |
| [Ultimatecarpage MP4/4 specifications](https://www.ultimatecarpage.com/spec/343/McLaren-MP4-4-Honda.html), Dimensions/Chassis                                                            | 4394 × 2134 × 940 mm, wheelbase 2875 mm, tracks 1824/1670 mm, 540 kg, six manual forward speeds. Secondary evidence; its RA186-E typo, 900 bhp and aluminium-block claims are rejected against the period technical report. The 80° bank is also listed here; the low three-shaft gearbox architecture follows the selected design brief, with Honda's detailed page inaccessible. GP conditions and weight basis unspecified.                          |
