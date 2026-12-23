# Lotus 79 ARCADE SPEC

`LOTUS_79_SPECIAL` is the Lotus 79 of 1978 uprated for the game, with two forward gears and the contact explosion
([Contact](../specifications/content-and-gameplay.md#authored-contact-response)): the owner's game design, not a claim
that POLE POSITION I/II depicts a Lotus 79 or that its displayed speed equals real road speed. The [racing vehicles'
conventions](README.md#racing-vehicles) hold for it.

| Identity                            |                                                                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Fixed identity and body             | 1978 Mario Andretti #5, black/gold JPS, Dutch GP exterior **setup estimate**; long sidepods, skirts, exposed wheels, front/rear wings |
| Dry setup and historic transmission | Slicks, steel disc estimate; project **two actual forward gears**, rear drive; contact explosion                                      |
| Fixed test mass                     | 575 kg base + 10 fluids + 30 fuel + 80 driver/equipment = **695 kg**                                                                  |

## Engine and chassis

| Item                           | Lotus 79 ARCADE SPEC                                                                              |
| ------------------------------ | ------------------------------------------------------------------------------------------------- |
| Cycle / layout                 | 4-stroke, 90° V8 NA, DFV basis                                                                    |
| Bore × stroke                  | 85.67 × 64.9 mm estimate gives about 2993 cc                                                      |
| Intake / exhaust control       | Mechanical injection and four valves/cylinder are DFV architecture assumptions; game torque curve |
| Crank / timing                 | Flat-plane DFV basis assumed; even events, cylinder order unverified                              |
| Compression                    | Estimated 11.5:1 geometric                                                                        |
| Clutch / differential          | Multi-plate race clutch / limited-slip differential estimate                                      |
| Suspension                     | Double wishbone/inboard spring-damper approximation                                               |
| Tire outside radii, front/rear | 0.305 / 0.323 m estimates                                                                         |

## Historical reference versus project design

| Item                 | Historical reference                                                                                        | Authored SPECIAL                                                                                            |
| -------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Identity             | 1978 Type 79 / Andretti #5 / JPS                                                                            | Same provisional body identity; no claim about the original arcade car                                      |
| Engine               | DFV, about 3 L, 90° V8; supplied old official-page claim **480 bhp**, not reverified after redirect         | 2993 cc, **500 kW at 10,500 rpm**, 500 N m at 9000 rpm; game uprating                                       |
| Forward transmission | Supplied old-page reference **Getrag/Lotus five-speed or Hewland FGA 400**, exact chassis/GP fit unverified | **Two actual ratios: 1st 1.8, 2nd 1.0**; possible ratio teeth 36/20 and 30/30; final 36/10 = 3.6            |
| Shift                | Historical manual race gearbox                                                                              | Existing automatic game aid; 11,500 rpm nominal 1→2 shift → 6388.89 rpm with zero-slip ratio calculation    |
| Aero                 | Real ground-effect floor/skirts and wings                                                                   | Same silhouette; drag coefficient `q=0.445 kg/m`, equivalent `CdA=2q/1.225=0.726531 m²`; no downforce model |
| Mass                 | Exact GP weighing condition unverified                                                                      | Fixed 695 kg including selected fuel and driver                                                             |
| Contact              | No historical claim                                                                                         | Every qualifying solid contact begins explosion, even at zero speed                                         |

The 500 kW curve and final ratio were designed around the two-speed gap, not by deleting four gears from an existing
car. Second gear begins in the rising torque band. Strength, heat, wear and manufacturing feasibility of the
illustrative teeth counts are not assessed. The retained launch assist is sufficient; no clutch mechanism was added. The
standard numeric gear-position display is retained.

The drag choice represents a provisional low-drag wing/body setting. Because downforce is absent, no corresponding real
ground-effect downforce or high-speed cornering performance is claimed. The historical 480 bhp reference would be about
357.936 kW if mechanical hp; it is not the SPECIAL's output ceiling. See the
[validation](validation/racing-vehicles/README.md#lotus-feasibility)'s feasibility table and force/power/speed plots for
rolling radius, shift, terminal RPM, available power and losses.

Its front and rear wheel inertias, 1.2 and 2.0 kg m², are equivalent to about 12.9 and 19.2 kg of rotating mass at its
adopted radii; the estimate keeps the planner-versus-solver braking check within its 5 % tolerance and is not a period
wheel measurement.

## On the flat

Measured when it was added ([validation](validation/racing-vehicles/README.md)), through the solver of that time:

| Terminal km/h | Gear / RPM at 240 s | 0–100 / 0–200 s | Stop from terminal: seconds / metres | Restart km/h |
| ------------- | ------------------- | --------------- | ------------------------------------ | ------------ |
| 349.780       | 2 / 10983.3         | 3.317 / 6.567   | 6.067 / 281.82                       | 220.15       |

Its row predates the brush tire; it then reached 353.318 km/h, 0–100 / 0–200 in 3.317 / 6.567 s.

## Pictures

Drawn from its shape recipe ([Shape solids](../specifications/image-assets.md#shape-solids)), provisional: the shape is
a visual estimate, not a dimensioned historic drawing ([pictures of the racing vehicles](README.md#racing-vehicles)).

## Evidence

Its source record is the [numeric ledger](LOTUS_79_SPECIAL.csv): for each numeric mechanics and sound field but the
exhaust's diameter and tubes ([Audio](../specifications/audio.md#observations-and-engine-sounds)), its original value
and unit, source section, selected condition, conversion, confidence and uncertainty. Read on 2026-10-22:

| Reference                                                                                                                                                                                | Observed evidence and limit                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Lotus Type 79](https://www.lotuscars.com/en-US/lotus-story/race-cars/type-79) and [Classic Team Lotus register](https://classicteamlotus.co.uk/en/about/team-lotus-register-2/type-79/) | 1978 JPS identity, ground-effect history, longer venturis, side skirts, one inboard tank; current official side image shows Andretti #5 black/gold body. The former media.lotuscars.com technical URL redirects to this history page, which no longer exposes the supplied 480 bhp / gearbox table. Those old-page values remain **unverified historical reference**, not newly verified specifications. |
| [Cosworth heritage](https://cosworth.com/news/cosworth-to-celebrate-more-than-six-decades-of-heritage-at-goodwood-revival/)                                                              | DFV 3 L / 90° V8 basis; not a 1978 Lotus power or gearing sheet.                                                                                                                                                                                                                                                                                                                                         |

Of the arcade original, the supplied Namco interview redirected to maintenance, and the Atari II PDF mirror was a scan
without extractable text.
