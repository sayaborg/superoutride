# Cadillac Sedan deVille of 1980

K takes the Cadillac Sedan deVille of 1980 as a vehicle of its own and its police car as another (K, 2026-11-30 and
12-01): the police car after CISCO HEAT's Cadillac, the other of the original's two heroes' cars, and the car for
traffic still to be chosen; nothing here claims an original says so. `CADILLAC_SEDAN_DEVILLE_1980` is the 1980 US
(federal) Sedan deVille, four doors, with the 6.0 L (368 CID) V8, the THM-400 three-speed automatic and the 2.28 axle,
driven by its rear wheels. Its listing selects the 6.0 L V8, the 3AT and the 2.28 axle; its engine is shown as `V8`, its
name as `Sedan deVille`. FREE PLAY's classes offer it through catalog membership, as every vehicle. Its numbers follow
the [road cars' conventions](README.md#road-cars); the estimates among them add no formula or rule and no exception for
this car. Its selection order is 62. It is longer than 5 m, 5.614 m; K allows such a car to be the player's (K,
2026-11-30), and adding it changed no check.

The source column is the stage auditor's reading (2026-12-01), not read for the PR that wrote this page, of Cadillac's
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

## In the current model

- Its three forward gears are shifted by the existing automatic shifts, as every car's; its torque converter is not
  represented; its tire is the default tire.
- Its driving and its pictures keep the same tyre size: the rolling radius, 0.35175 m, is half the P215/75R15's 703.5
  mm.
- Its engine sound is written as the exhaust kernel reads it, its sources in its own note
  ([Audio](../specifications/audio.md#observations-and-engine-sounds)): the LTD Country Squire's form, the left bank's
  pipe crossing to the right's, then one pipe to the mouth behind the rear axle on the right, every value an estimate.
  The loudness measurement runs it to −44.4 LUFS, not heard.
- Its pictures are baked from K's model in eight Cadillac colors of body and roof, BORDEAUX RED the default, at a
  spacing of 0.004 m.

## On the flat

The existing solver on a flat, dry, windless straight with the automatic shifts, not compared with the real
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

## Pictures

Its set, `cadillac-sedan-deville-1980`, is baked from K's model of the 1980 US Cadillac Sedan deVille by the [LTD
Country Squire's recipe](FORD_LTD_COUNTRY_SQUIRE_1979.md#pictures) with two key colors (the stage auditor's): the body's
Bordeaux Red (80, 16, 32) and the cloth roof's (104, 52, 72), both the model's own colors, each within 8, of five and
two steps; the same light, reflections, glare, glass key (three steps), greys (four), spacing (0.004 m), 64 directions
and brake lamp colors, none moved for this car, fourteen steps in all. Each livery is a body color and a roof color, as
the real car's two (K). The magenta (255, 0, 255) is the brake lamp, the red of the tall rear lamps. The tyres' black
does not reach over the rear fenders, and the rear doors' glass is glass to its rear edge, the small window behind the
divider included (K). The front and rear fenders hang over the tyres, as K's model has them.

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.5425 and −1.5425, Cadillac's 3,085 mm wheelbase). K's model was 3.8 % too wide and 9.8 % too tall for
its length and its wheelbase 2.1 % short: its width is scaled by 0.963 and its height by 0.911, and the length between
the axles stretched by 2.7 %. It is 5,614 mm long and 1,932 mm across the body as measured (a secondary source's 1,941
mm), 1,966 mm across the mirrors. Its tyres are P215/75R15, drawn at 0.7035 m across, round, and its four wheels are
spun at that size: centres (±0.784, 0.35175, 1.5425) m front and (±0.771, 0.35175, −1.5425) m rear, Cadillac's 1,568
and 1,542 mm tracks, radius 0.35175 and width 0.215; the rims are 0.21, the wire wheel cover's edge (the white band is
the tyre's).

Its eight liveries are Cadillac colors of 1980 by name: STEEL BLUE (the catalogue's Sedan deVille, the roof the same
color), SAXONY RED (its Coupe deVille, a white roof), SABLE BLACK, COLONIAL YELLOW, TWILIGHT BLUE and DESERT SAND
FIREMIST (its other models' pictures), all from the catalogue (a primary source); BORDEAUX RED (a refinish list's "Dark
Claret (Bordeaux Red) Metallic") and COTILLION WHITE from a refinish paint list for 1980 (a secondary source). The
catalogue has no color page, and which body and roof pairs the Sedan deVille offered was not checked. The base colors
but BORDEAUX RED's are the stage auditor's estimates:

| Palette                | Name                 | Body          | Roof          |
| ---------------------- | -------------------- | ------------- | ------------- |
| `bordeaux-red`         | BORDEAUX RED         | 80, 16, 32    | 104, 52, 72   |
| `steel-blue`           | STEEL BLUE           | 122, 150, 182 | 100, 126, 158 |
| `saxony-red`           | SAXONY RED           | 168, 24, 30   | 236, 236, 230 |
| `cotillion-white`      | COTILLION WHITE      | 236, 236, 230 | 236, 236, 230 |
| `sable-black`          | SABLE BLACK          | 26, 26, 28    | 34, 34, 36    |
| `colonial-yellow`      | COLONIAL YELLOW      | 226, 208, 134 | 226, 208, 134 |
| `twilight-blue`        | TWILIGHT BLUE        | 28, 40, 78    | 36, 48, 88    |
| `desert-sand-firemist` | DESERT SAND FIREMIST | 178, 152, 120 | 160, 134, 104 |

The listing's default is `bordeaux-red`, the model's color, the keys' and the recipe's first livery, so SELECT VEHICLE
opens on BORDEAUX RED as 1/8. The model is K's `cadillac-sedan-deville-1980.glb` (SHA-256 `65649bf6…`), kept on K's
branch `codex/cadillac-sedan-deville-1980-glb-source`, never on main; it has no wheel nodes, and its front hub is (0,
0.35175, 1.5425).

## Sources

The stage auditor's reading (2026-12-01) of Cadillac's 1980 catalogue and of secondary sources for the width, power,
torque and the automatic's ratios, not read for these PRs. No primary source for the width, power, torque, ratios, axle
loads, Cd, frontal area or the exhaust was read. Not decided, for K
([NEXT](../NEXT.md#vehicles-what-k-has-yet-to-see-or-decide)): the estimates and secondary values above, the
colors' names and base colors, and the traffic the car joins.
