# Chevrolet Nova of 1975

`CHEVROLET_NOVA_1975` is the 1975 US Chevrolet Nova 4-Door Sedan (1XX69) with the LM1 350 4-barrel V8, the Turbo
Hydra-Matic and a 3.08 axle (K, 2026-11-26), in the place of the 1977 Nova 250; nothing here claims the arcade original
says so. Its listing selects the LM1, the Turbo Hydra-Matic and the 3.08 axle; its engine is shown as `V8`. It keeps the
Nova 250's place in the selection order and in TURBO OUTRUN's traffic. Its numbers follow the [road cars'
conventions](README.md#road-cars); the estimates among them add no formula or rule and no exception for this car.

The source column is the stage auditor's reading (2026-11-26) of GM's 1975 Chevrolet Nova Vehicle Information Kit
(September 1974, GM Heritage Archive,
[PDF](https://www.gm.com/content/dam/company/no_search/heritage-archive-docs/vehicle-information-kits/chevrolet/1975-Chevrolet-Nova.pdf)),
not read for the PR that wrote this page.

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

## Identity

| Identity              |                                                                     |
| --------------------- | ------------------------------------------------------------------- |
| Chosen specification  | 1975 MY US Nova 4-Door Sedan, 1XX69                                 |
| Engine / transmission | LM1 5735 cc OHV V8, 4-bbl; Turbo Hydra-Matic, 3.08 axle             |
| Appearance anchor     | Red, K's model; four-door body, chrome bumpers, no plates or badges |

## In the current model

- Its three forward gears are shifted by the existing automatic shifts, as every car's; the torque converter is not
  represented, and its tire is the default tire. Its sound's note gives every exhaust number's basis; the tubes' lengths
  and the diameter are estimates.
- Its pictures are baked from K's model in eight GM colors, RED the default, at a spacing of 0.004 m; the number plates
  and badges are flat and blank.

## On the flat

The existing solver on a flat, dry, windless straight with the automatic shifts, not compared with the real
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

## Pictures

Its set, `chevrolet-nova-1975`, is baked from K's model of the 1975 Nova 4-Door Sedan by the [F-700's
recipe](FORD_F_700_1980.md#pictures) (K, 2026-11-26): the same light, reflections, glare, glass key, 64 directions and
brake lamp colors, none moved for this car. It differs in its one key color, the body's red (200, 20, 26) within 8, its
ramps (seven paint steps, three glass steps and four greys) and its spacing, 0.004 m as the F-150's and the F-700's: at
0.008 m pixels that no sample reached showed the dark inside, speckling the pictures (the stage auditor baked both). The
magenta (255, 0, 255) is the brake lamp. The number plates and badges are flat and blank (K).

The model is in metres, +y up, +z forward and +x to the left, its origin on the road, on the centreline, halfway between
the axles (z +1.4097 and −1.4097, GM's 111.0 in wheelbase). It is 4,996 mm long (GM's 196.7 in), 1,361 mm high (53.6
in) and 1,947 mm across the mirrors; the front overhang is 861 mm and the rear 1,316 mm. Its tyres are FR78-14 at 0.663
m across, and its four wheels are spun at that size: centres (±0.7785, 0.3316, 1.4097) m front and (±0.7495, 0.3316,
−1.4097) m rear, GM's 61.3 and 59.0 in tracks, radius 0.3316 and width 0.205; the rims are 0.19 (an estimate).

Its eight liveries are GM's 1975 colors by their names (codes 75, 11, 13, 24, 49, 50, 51 and 64), the model's red
first; the base colors are the stage auditor's, provisional, not measured from paint samples:

| Palette               | Name                | Base color    |
| --------------------- | ------------------- | ------------- |
| `red`                 | RED                 | 200, 20, 26   |
| `white`               | WHITE               | 236, 234, 226 |
| `silver-metallic`     | SILVER METALLIC     | 168, 172, 176 |
| `medium-blue`         | MEDIUM BLUE         | 70, 110, 170  |
| `dark-green-metallic` | DARK GREEN METALLIC | 36, 70, 52    |
| `cream-beige`         | CREAM-BEIGE         | 226, 212, 176 |
| `bright-yellow`       | BRIGHT YELLOW       | 236, 200, 50  |
| `persimmon-metallic`  | PERSIMMON METALLIC  | 190, 84, 40   |

The listing's default is `red`, the model's own. The model is K's `chevrolet-nova-1975.glb` (SHA-256 `46d411d3…`), kept
on K's branch `codex/chevrolet-nova-1975-glb-source`, never on main; it has no wheel nodes, and its front hub is (0,
0.3316, 1.4097).

## Evidence

Its source record is the [numeric ledger](CHEVROLET_NOVA_1975.csv): for each numerical mechanics and sound input but the
exhaust's diameter and tubes ([Audio](../specifications/audio.md#observations-and-engine-sounds)), its classification,
source and basis.
