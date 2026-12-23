# McLaren M23 ARCADE SPEC

K takes POLE POSITION II's car for the McLaren M23 of 1976 (K, 2026-11-16); nothing here claims the original says so.
The [racing vehicles' conventions](README.md#racing-vehicles) hold for it.

| Identity                            |                                                                                                                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fixed identity and body             | 1976 James Hunt M23 (M23D), low airbox after the Spanish GP; exposed wheels, front and rear wings; pictures baked from K's model in eight colors |
| Dry setup and historic transmission | Slicks, steel disc estimate; **two of its six gears**, 3rd shown `L` and 6th `H`, rear drive; contact explosion                                  |
| Fixed test mass                     | 587 kg official + 10 fluids + 30 fuel + 80 driver/equipment = **707 kg**                                                                         |

## Engine and chassis

| Item                           | M23 ARCADE SPEC                                                                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Cycle / layout                 | 4-stroke, 90° V8 NA, DFV                                                                                                       |
| Bore × stroke                  | 85.67 × 64.9 mm estimate, as the Lotus                                                                                         |
| Intake / exhaust control       | As the Lotus: DFV architecture assumptions; game torque curve fitted to 465 hp / 10,800                                        |
| Crank / timing                 | Flat-plane DFV basis assumed; the Lotus's sound, borrowed                                                                      |
| Compression                    | Estimated 11.5:1 geometric, as the Lotus                                                                                       |
| Clutch / differential          | Multi-plate race clutch / limited-slip differential estimate                                                                   |
| Suspension                     | Double wishbone/inboard spring-damper approximation                                                                            |
| Tire outside radii, front/rear | 0.254 / 0.3302 m, nominal 20/26 inches × 0.0254 / 2: the period's front and rear slick diameters, an estimate not sourced here |

## Historical reference versus ARCADE SPEC

It is the M23 of 1976 as built, but for two things (K, 2026-11-16): it has two of that car's
gears, shown as `L` and `H`, and whatever it touches, it explodes. Its pictures alone are to be in eight colors, each
channel off or on (K, 2026-11-16): a white body, a second color, a helmet, cyan for its windscreen and its machinery,
and black; its four liveries are white with blue, red, green and yellow.

| Item                 | Historical reference                                                            | Authored ARCADE SPEC                                                                                                 |
| -------------------- | ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Identity             | 1976 M23 (M23D), James Hunt's championship car, low airbox                      | Same identity; K's identification of POLE POSITION II's car, not a claim about the original                          |
| Envelope             | 4,191 × 2,083 × 914 mm, wheelbase 2,718 mm (McLaren's, from the search excerpt) | The same; tracks 1,654 / 1,592 mm and the axles' places from K's model (its wheels' centres)                         |
| Engine               | Cosworth DFV, 2,993 cc 90° V8, 465 hp at 10,800 rpm                             | **346.750 kW at 10,800 rpm** (465 mechanical hp), 330 N m at 9,000 rpm estimated; redline 11,200 rpm estimated       |
| Forward transmission | McLaren six-speed on the Hewland FGA; no ratio sheet located                    | Six estimated ratios 2.48, 1.94, 1.64, 1.44, 1.28, 1.18, final 31/8 = 3.875; **3rd and 6th kept, shown `L` and `H`** |
| Shift                | Historical manual H-gate                                                        | Existing automatic game aid; the shift from `L` to `H` at redline lands at 8,059 rpm with zero slip                  |
| Aero                 | Wings and an exposed-wheel body                                                 | Drag `q=0.55 kg/m`, equivalent `CdA=0.898 m²`, a 1976 high-drag body estimate; no downforce model                    |
| Mass                 | 587 kg (McLaren's); older sources 575 kg                                        | Fixed 707 kg including selected fuel and driver                                                                      |
| Contact              | No historical claim                                                             | Every qualifying solid contact begins explosion, as the Lotus's                                                      |

The six ratios are estimates made for 1976's speeds, not a sheet of any race: at 11,200 rpm on the 0.3302 m rear tire
they reach 145.08, 185.46, 219.39, 249.86, 281.09 and 304.91 km/h. Unlike the Lotus, nothing was designed around the
two-speed gap: the engine is the DFV's and the two kept ratios are two of the six. `L` is 3rd: its speed at redline is
72 % of `H`'s, the nearest of the six to POLE POSITION II's LO, which tops out at about 0.73 of HI's top ([its research
note](../originals/pole-position-ii/research.md#gears-lo-and-hi)). The other values follow the Lotus, the same era's DFV
car: CG height, wheel inertias and grip balance 0; its ride, damping, travel and tire are the four-wheel racing
vehicles' [common values](README.md#racing-vehicles); yaw and pitch inertias scale with its mass, its static front share
is the Lotus's 42.6 %, and its brake torques are the Lotus's scaled by its wheel radii (1,900 / 1,950 N m).

Whether McLaren's 587 kg is dry is not stated; adding the Lotus's allowances to it is an **assumption**. Its listing
opts into the contact explosion, as the Lotus's
([Contact](../specifications/content-and-gameplay.md#authored-contact-response)).

## On the flat

Measured after the brush tire ([validation](validation/racing-vehicles/README.md)), through the solver of that time:

| Terminal km/h | Gear / RPM at 240 s | 0–100 / 0–200 s | Stop from terminal: seconds / metres | Restart km/h |
| ------------- | ------------------- | --------------- | ------------------------------------ | ------------ |
| 291.652       | 2 / 11021.2         | 4.233 / 8.917   | 5.150 / 201.13                       | 184.44       |

## Pictures

Its pictures alone are in eight colors, each channel off or on (K, 2026-11-16): a white
body, a second color, a helmet, cyan for its windscreen and its machinery, and black; its four liveries are white with
blue, red, green and yellow, each helmet another car's second color (K, 2026-11-16):

| Palette        | Body  | Second color | Helmet | Windscreen and machinery | Shade and black |
| -------------- | ----- | ------------ | ------ | ------------------------ | --------------- |
| `white-blue`   | white | blue         | yellow | cyan                     | black           |
| `white-red`    | white | red          | blue   | cyan                     | black           |
| `white-green`  | white | green        | red    | cyan                     | black           |
| `white-yellow` | white | yellow       | green  | cyan                     | black           |

Its six roles, in order, read the model's paint: the second color (red the largest channel, saturation above 0.5,
value above 0.25, green below 0.45 of red), the body (saturation below 0.2, value above 0.88), the helmet (red above
0.7, green above 0.6, blue below 0.35), the windscreen (blue above 0.6, red below 0.5, green above 0.45), the
machinery (luma above 0.3) and black. The body's albedo is its luma times 1.05, the machinery's and black's their
luma, and the other roles' their color; their gloss is 0.35 for the body, the second color and the helmet, 0.5 for the
windscreen, 0.55 for the machinery and 0 for black. The light (K, 2026-11-16) has `main` (−0.40, 0.70, 0.59), `fill`
(0.60, 0.20, 0.50), weights 0.34, 0.18, 0.68 and 0.10 and shininess 36; the hollows are held at 6 cells a texel, with
widths 3.75 cm and 12.5 cm, depth 0.10 m, most 0.55 and weight 0.5. The step lines are on sizes 0 and 1, with reach
2.5 cm (6 cells at size 0, 3 at size 1), depth 0.12 m and share one half (K, 2026-11-16). The shade shares are the
stage's, 0.42, 0.30, 0.40 and 0.38 for the second color, the body, the helmet and the windscreen (K, 2026-11-16:
raising them blackened whole panels turned from the light and the rear wings, and the car seen from behind became a
black mass), and 0.30 for the machinery, which the stage set at 0.40, movable between 0.30 and 0.45: at 0.40 the
engine behind showed few cyan points. The helmet is kept to size 4 at 0.02. The model is K's
`mclaren_m23_1976_rev4.glb`, kept on K's branch `codex/m23-glb-source`, never on main.

## Evidence

Its source record is the [numeric ledger](MCLAREN_M23_PP_SPEC.csv): for each numeric mechanics and sound field but the
exhaust's diameter and tubes ([Audio](../specifications/audio.md#observations-and-engine-sounds)), its original value
and unit, source section, selected condition, conversion, confidence and uncertainty. Read on 2026-10-22:

| Reference                                                                                                                   | Observed evidence and limit                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Cosworth heritage](https://cosworth.com/news/cosworth-to-celebrate-more-than-six-decades-of-heritage-at-goodwood-revival/) | DFV 3 L / 90° V8 basis; not a 1978 Lotus power or gearing sheet.                                                                                                                                                                                                                                                                                                                                                                                                            |
| [McLaren Racing, Heritage cars](https://racing.mclaren.com/racing/heritage/cars/), M23                                      | Hunt, Mass, Villeneuve and Giacomelli's specification: **465 bhp, 4,191 × 2,083 × 914 mm, wheelbase 2,718 mm, 587 kg**, and for 1976 a six-speed gearbox based on the Hewland FGA. The auditor checked these in a search engine's excerpt of this list; the page itself was opened by neither the auditor nor the implementer (the site refuses automated reading). Older sources give 2,570 mm and 575 kg; K chose McLaren's. K's GLB model is built to the same envelope. |
| Ford-Cosworth DFV, 1976                                                                                                     | 2,993 cc 90° V8, naturally aspirated; **465 hp at 10,800 rpm** as the stage gives it, read as mechanical horsepower (346.750 kW). No rpm-by-rpm curve is sourced; the other four points are estimates.                                                                                                                                                                                                                                                                      |
