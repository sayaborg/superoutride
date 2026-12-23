# Suzuki SJ 410 Pick-up of 1983

K takes a small four-wheel-drive pick-up for OUT RUN's traffic, the Suzuki SJ 410 Pick-up of 1983 (K, 2026-11-30),
standing for the original's pick-up "like a Jimny", added to the others, not in place of one; nothing here claims the
original says so. OUT RUN's traffic is European, so `SUZUKI_SJ410_PICKUP_1983` is the West German market's
long-wheelbase pick-up (SJ410K, left-hand drive), not Japan's SJ40T, with the F10A 963 cc inline four and the four-speed
manual. 1983 is the earliest year a primary source confirms for it in Europe; whether it was sold there in 1982 was not
found. Its listing selects West Germany, the LWB pick-up and the 4MT; its engine is shown as `I4`, its identifier as
Suzuki's parts type `SJ410K`, its name as `SJ 410`. It is driven by its rear wheels alone: the selectable front drive is
not represented (the stage auditor's choice for road traffic). FREE PLAY's classes offer it through catalog membership,
as every vehicle. Its numbers follow the [road cars' conventions](README.md#road-cars); the
estimates among them add no formula or rule and no exception for this truck.

The source column is the stage auditor's reading (2026-11-30), not read for the PR that wrote this page, of:

- **A**, Suzuki Motor Handels GmbH Deutschland's catalogue of September 1983, "SJ 410 Pick-up", a primary source read as
  transcribed, not from the page
  ([archivodeautos.blogspot.com](https://archivodeautos.blogspot.com/2022/02/suzuki-sj-410-pick-up-1983.html));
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

## In the current model

- Its four forward gears are shifted by the existing automatic shifts, as every car's; its tire is the default tire. The
  transfer box's high ratio is folded into the final, the format having no field for it; its low range and the front
  drive are not represented.
- Its driving and its pictures keep the same tyre size: the rolling radius, 0.35 m, is the tyre's nominal half diameter,
  and its pictures draw 0.3505 m.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](../specifications/audio.md#observations-and-engine-sounds)): every exhaust value an estimate, no drawing or
  workshop data read, the single rear silencer counted once in the 3.0 m pipe. The loudness measurement runs it to −46.2
  LUFS, not heard.
- Its pictures are baked from K's model in three colors, APPLE RED the default, at a spacing of 0.004 m.

## On the flat

The existing solver on a flat, dry, windless straight with the automatic shifts, not compared with the real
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

## Pictures

Its set, `suzuki-sj-410-pick-up-1983`, is baked from K's model of Suzuki's long-wheelbase SJ 410 Pick-up (SJ410K) as
sold in West Germany in 1983, left-hand drive, by the [Econoline E-150's recipe](FORD_ECONOLINE_E_150_1983.md#pictures)
(the stage auditor's): the same one key color, the body's red (200, 20, 26) within 8, the same light, reflections,
glare, glass key, ramps (seven paint steps, three glass steps and four greys), spacing (0.004 m), 64 directions and
brake lamp colors, none moved for this truck. K (2026-11-30) asked for the height's proportion to be corrected, the
windows made glass, each one smooth surface, with the two upright bars behind the cab kept; the bump at the roof's front
centre levelled; the red parts of each rear lamp made the brake lamp and its garbled middle one grey; and the inside of
the bed all body colour, the bulkhead and its holes with it. The garbled letters on the bonnet's front and SUZUKI on the
tailgate are kept (K). The bump's trace stays at the windscreen's top edge, about 10 cm wide and 1.5 cm high, and a
sliver of red, about 7 mm, stays inside each rear lamp's frame without being brake lamp. The bumpers, grille, mirrors,
mud flaps and underside are matte black, the wheels, headlamps, indicators and reflectors as the model came; they fall
in the greys. The magenta (255, 0, 255) is the brake lamp.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.1875 and −1.1875, the catalogue's 2,375 mm wheelbase). K's model stood 83 mm (4.9 %) too tall for its
length, its plan right: its height alone is scaled by 0.953, to the cab's roof at 1,690 mm. It is 3,890 mm long, the
overhangs, 661 mm front and 854 mm rear, keeping the model's own share (the catalogue gives none), and 1,460 mm across
the painted body's widest point, the front wings, and 1,722 mm across the mirrors. Its tyres are 195 SR 15, drawn at
their nominal size (0.701 m across, as an 82 series, an estimate; 0.195 m wide), and its four wheels are spun at that
size: centres (±0.605, 0.3505, 1.1875) m front and (±0.61, 0.3505, −1.1875) m rear, the catalogue's 1,210 and 1,220 mm
tracks, radius 0.3505 and width 0.195; the rims are 0.209, the model's edge between wheel and tyre measured (0.206–0.210
m). Measured on the model, the tyres are 0.701–0.702 m across and their lowest points stand 0.1 to 0.9 mm above the road
(the stage auditor's).

Its three liveries, for the original's truck's three, take the names of a table of Suzuki colors of 1979 to 1986 on a
forum (13G, 01T and 04T; suzukiclubuk.co.uk, a secondary source); whether the 1983 West German pick-up was offered in
them was not checked, and no primary source for the names was found. The base colors are the stage auditor's,
provisional, not measured from paint samples:

| Palette          | Name           | Base color    |
| ---------------- | -------------- | ------------- |
| `apple-red`      | APPLE RED      | 200, 20, 26   |
| `francois-white` | FRANCOIS WHITE | 236, 232, 220 |
| `pastel-blue`    | PASTEL BLUE    | 150, 186, 214 |

The listing's default is `apple-red`, the model's red, the key's and the recipe's first livery, so SELECT VEHICLE opens
on APPLE RED as 1/3. The model is K's `suzuki-sj-410-pick-up-1983.glb` (SHA-256 `4c5fc577…`), kept on K's branch
`codex/suzuki-sj-410-pick-up-1983-glb-source`, never on main; it has no wheel nodes, and its front hub is (0, 0.3505,
1.1875).

## Sources

The stage auditor's reading (2026-11-30) of A, B, C and D above, not read for these PRs; A's printed pages were not
read. No axle loads, Cd, frontal area, compression, idle, drawing of the exhaust or workshop data was read. Not decided,
for K ([NEXT](../NEXT.md#vehicles-what-k-has-yet-to-see-or-decide)): the estimates and the secondary values
above, the colors and their names, and whether the pick-up was sold in Europe in 1982.
