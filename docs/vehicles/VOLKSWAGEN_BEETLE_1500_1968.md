# Volkswagen Beetle 1500 of 1968

K takes OUT RUN's traffic Beetle for the Volkswagen Beetle 1500 of 1968 (K, 2026-11-24); nothing here claims the
original says so. `VOLKSWAGEN_BEETLE_1500_1968` is the 1968 model year's Type 1 / 113 Deluxe Sedan as sold in the US:
left-hand drive, the air-cooled 1,493 cc flat four, a four-speed manual and rear drive with the swing axle, without a
sunroof, with the upright "iron" tail lamps. Its listing selects the US car and the 4MT; its engine is shown as `F4`.
FREE PLAY's classes offer it through catalog membership, as every vehicle. Its numbers follow the [road cars'
conventions](README.md#road-cars); the estimates among them add no formula or rule and no exception for this car.

K's decisions (2026-11-24) are the year and the specification, that it replaces the Mini 850 in OUT RUN's traffic, the
rear indicators as the model has them and the torque curve from the DIN figures. The source column is the stage
auditor's reading (2026-11-24) of parts sellers', magazines' and enthusiasts' pages, not read for the PRs that wrote
this page. The primary source, the 1968 owner's manual's tables, was a PDF without text, which the auditor could not
read.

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

## In the current model

- Its four forward gears are shifted by the existing automatic shifts, as every car's. The swing axle's camber change
  and the rear engine's other effects beyond its mass share are not represented; its tire is the default tire.
- The torque curve is drawn from the DIN figures (K, 2026-11-24), not the US car's SAE gross ones.
- The valve's opening, 0.3174, is the cam's opening at 1 mm lift, so it is shorter than the other sounds' openings,
  which are taken seat to seat; the nominal opening was not found.
- Its pictures are baked from K's model in seven 1968 Beetle colors, SAVANNA BEIGE the default; the wheels drawn are the
  tyre's nominal size, 0.326 m, while its driving keeps 0.31 m. The rear indicators above the tail lamps are amber, as
  the model has them (K); the 1968 US car's were red, amber from 1973.

## On the flat

The existing solver on a flat, dry, windless straight with the automatic shifts, not compared with the real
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

## Pictures

Its set, `volkswagen-beetle-1500-1968`, is baked from K's model of the 1968 US car (Type 1 / 113 Deluxe Sedan, left-hand
drive, without a sunroof, the iron-tail lamps) by the [RX-7's recipe](RX_7_TURBO_II_1987.md#pictures) (K, 2026-11-24):
the same steps (seven paint steps, three glass steps and four greys), light, reflections, glare, spacing, 64 directions
and brake lamp colors, none moved for this car. What differs is the model's, which K looked at and accepted without
painting it: the body's red (231, 10, 14) is its one paint, within 8; the glass is (10, 10, 12), within 4 and of
roughness below 0.5, seven panes, all made flat; the magenta (255, 0, 255) is the brake lamp, the red part of each tail
lamp alone. Every black part is matt, (22, 22, 24) of roughness 0.90: the bumpers' bands, the running boards' tops, the
engine lid's vents, the gaps, the tyres and the underside, which is as the model came; it is a grey, never glass. The
chrome, the wheels, the headlamps, the front indicators and the tail lamps' amber top and white bottom keep the model's
colors and roughness, greys like every color neither paint, glass nor lamp; the amber rear indicators above the tail
lamps stay as the model has them (K), though the 1968 US car's were red. No other color lies within 8 of the paint nor
within 4 of the glass (the stage auditor counted). The body's faces are not smoothed, and an amber tinge of the original
model stays inside the headlamps. The model holds its roughness, 0.10 on the red, the glass and the brake lamp and 0.90
on the matt black. Its four wheels are spun on the 5.60-15 tyre's nominal size: centres (±0.6555, 0.326, 1.2) m front
and (±0.675, 0.326, −1.2) m rear, radius 0.326 and width 0.147; the rims are 0.208, the model's edge between wheel and
tyre measured (0.20–0.21 m; the stage auditor's). The model is in metres, +y up, +z forward and +x to the left, its
origin on the road, on the centreline, halfway between the axles (z +1.2 and −1.2). It is fitted to the car's
definition: 4,031 mm long, 1,549 mm wide (1,528 mm across the mirrors, inside the body's width) and 1,501 mm high, on
its 2,400 mm wheelbase and 1,311 / 1,350 mm tracks (the model's tyres measure 1,308–1,310 and 1,348–1,349 mm); its plan
is scaled to the length, its width by 0.946 and its height by 0.919 of that, the axles moved apart to the wheelbase and
the overhangs, 762 and 869 mm, shortened. The wheels drawn are the tyre's nominal size, not the 0.31 m its driving uses;
the tyres' lowest point stands 5 mm above the road, the radius being matched at the tread's ribs, and they clear the
fenders by 4–7 mm.

Its seven liveries are 1968 Beetle colors by their real names, the model's red first (the names, order, codes, keys and
base colors are the stage auditor's, which K left to the auditor, 2026-11-24; the base colors are provisional, not
measured from paint samples, and the codes are not read from the factory's color table). ROYAL RED's base color is the
other cars' red, a little brighter than the real paint:

| Palette         | Name          | Code | Base color    |
| --------------- | ------------- | ---- | ------------- |
| `royal-red`     | ROYAL RED     | L30A | 231, 10, 14   |
| `savanna-beige` | SAVANNA BEIGE | L620 | 222, 198, 152 |
| `vw-blue`       | VW BLUE       | L633 | 40, 72, 120   |
| `zenith-blue`   | ZENITH BLUE   | L639 | 150, 176, 198 |
| `delta-green`   | DELTA GREEN   | L610 | 150, 178, 150 |
| `lotus-white`   | LOTUS WHITE   | L282 | 236, 232, 218 |
| `black`         | BLACK         | L41  | 18, 18, 20    |

The listing's default is `savanna-beige` (the stage auditor's). The model is K's `volkswagen-beetle-1500-1968.glb`
(SHA-256 `400113de…`), kept on K's branch `codex/volkswagen-beetle-1500-1968-glb-source`, never on main; it has no wheel
nodes, and its front hub is (0, 0.326, 1.2).

## Sources

The stage auditor's reading (2026-11-24) of parts sellers', magazines' and enthusiasts' pages, not read for these PRs;
the pages are not listed here. The
1968 owner's manual's tables, the primary source for the mass and the axle loads, were not read. Not decided, for K
([NEXT](../NEXT.md#vehicles-what-k-has-yet-to-see-or-decide)): the estimates above and the valve's opening.
